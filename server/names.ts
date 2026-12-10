import { createHash } from 'node:crypto';
import { DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

/**
 * Keeping overly offensive names off the tables and the leaderboard: slurs, hate, explicit sex,
 * the strongest swearing, and telling people to kill themselves. Mild swearing is left alone.
 * Names are checked on the server only, on sitting down and on saving a name from the profile.
 *
 * Three checks, so that no slur is ever written out in this repository:
 * 1. obscenity's English list (from npm), which sees through leetspeak, look-alike letters and
 *    stretched letters, and knows innocent words like "grape" and "Scunthorpe". Its mildest words
 *    are taken off it (MILD), and a few more innocent words added (INNOCENT).
 * 2. Slurs it doesn't know, kept only as hashes (SLUR_HASHES): each word of a name, and each pair
 *    of words run together, is tidied (leetspeak, stretched letters, a plural s) and hashed.
 * 3. Terms that aren't slurs but have no place in a name: hate (nazi, 1488), telling people to
 *    kill themselves, and child abuse, written out (ANYWHERE and WHOLE_WORD).
 * Letters spaced or dotted apart ("f u c k") are joined up before any of them.
 *
 * test/names.test.ts has names that must be refused and names that must be allowed; its slurs
 * are written in rot13.
 */

/** obscenity's words that are only mild swearing, allowed in names. */
const MILD = ['arse', 'ass', 'bastard', 'bitch', 'bollocks', 'boob', 'piss', 'shit', 'turd'];

/** Innocent names obscenity would otherwise catch. */
const INNOCENT = ['dickson', 'penistone', 'pussycat'];

const matcher = new RegExpMatcher({
  ...(() => {
    // A copy: removePhrasesIf would change obscenity's shared englishDataset otherwise.
    const built = new DataSet<{ originalWord: string }>()
      .addAll(englishDataset)
      .removePhrasesIf((p) => MILD.includes(p.metadata!.originalWord))
      .build();
    return { ...built, whitelistedTerms: [...(built.whitelistedTerms ?? []), ...INNOCENT] };
  })(),
  ...englishRecommendedTransformers,
});

/**
 * Slurs obscenity's list doesn't have, as the first 16 hex digits of SHA-256 of
 * "buddies.casino name <slur>", the slur in lowercase letters with no spaces. To add one, hash it
 * that way (in a scratch script, not a file in the repo) and add the hash here.
 */
const SLUR_HASHES = new Set([
  'f0c9fed22c6663e2', '906039bf0e9804be', '9b65432f37354c4e', 'a505fa979887f1c0', '74bd6e14d5347fb0',
  'fff9dcc989b802bd', '783d2d0c4ec60fe4', 'b18bb38e57976add', '45bf5115358369d7', '4710b6334a294b49',
  '420217123e627b48', 'd6327f3f28cda9d0', 'be954ad6dd6a32c1', 'eefdfcaf8ac6c763', 'a715ea461193742a',
  'e909dffac5c7538f', '1b3689eef593aede', '65f0459adec3945c', '13d72e2c137be3eb', '15d6e3835f696c4e',
  '83acb44415652de7', '10daa6494c6960f1', 'f61beab0ffc03330', 'ab768e8174775256', 'b816cc27e25b4a9f',
  '9031acb629979af8', '83d929c7f5571edf',
]);

const slurHash = (word: string) => createHash('sha256').update(`buddies.casino name ${word}`).digest('hex').slice(0, 16);

/** Hate, harassment and child abuse, caught anywhere in a name, letters stretched or not. */
const ANYWHERE = ['hitler', 'siegheil', 'whitepower', 'gaschamber', 'kukluxklan', 'killyourself', 'killurself', 'hangyourself', 'pedophile', 'paedophile', 'molester'];
/** The same, too short to catch inside other words (nazi in Nazir): caught as words of their own. */
const WHOLE_WORD = ['nazi', 'kkk', 'kys', 'pedo', 'paedo', 'nonce'];

/** Hate numbers, on the name as typed: 1488 and 14/88 (and 14 88, 14-88). */
const NUMBERS = /14\W?88/;

/** A term as a pattern: each letter may be stretched ("naaazi"), as the name may be. */
const stretchy = (term: string) => [...term].map((c) => `${c}+`).join('');
const ANYWHERE_RE = new RegExp(ANYWHERE.map(stretchy).join('|'));
const WHOLE_WORD_RE = new RegExp(`^(?:${WHOLE_WORD.map(stretchy).join('|')})s*$`);

/** Leetspeak and look-alikes, to letters. 1 and | could be i or l: the checks try both. */
const LEET: Record<string, string> = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', $: 's', '!': 'i', '+': 't' };

/** Lowercase letters only, accents dropped and leetspeak read as letters. */
function letters(text: string, one: 'i' | 'l'): string {
  return [...text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()]
    .map((c) => (c === '1' || c === '|' ? one : (LEET[c] ?? c)))
    .join('')
    .replace(/[^a-z]/g, '');
}

/** "f u c k" and "n.a.z.i": three or more single characters set apart, joined back into a word. */
const joinSpaced = (name: string) =>
  name.replace(/(?<![\p{L}\p{N}])(?:[\p{L}\p{N}@$!|+][\s.\-_*·,]+){2,}[\p{L}\p{N}@$!|+](?![\p{L}\p{N}])/gu, (m) => m.replace(/[\s.\-_*·,]/g, ''));

/** The words in a name: split at spaces and symbols, and where a capital starts a new word. */
const words = (name: string) =>
  name
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}@$!|+]+/u)
    .filter(Boolean);

/** A tidied word's spellings to hash: as written, stretched letters squeezed to two and to one, each without a plural s. */
function spellings(word: string): string[] {
  const forms = new Set([word, word.replace(/(.)\1{2,}/g, '$1$1'), word.replace(/(.)\1+/g, '$1')]);
  for (const f of [...forms]) forms.add(f.replace(/s+$/, ''));
  return [...forms].filter(Boolean);
}

/** True if a name is one the tables shouldn't show. */
export function isOffensiveName(raw: string): boolean {
  if (NUMBERS.test(raw)) return true;
  const name = joinSpaced(raw);
  if (matcher.hasMatch(name)) return true;
  const ws = words(name);
  for (const one of ['i', 'l'] as const) {
    if (ANYWHERE_RE.test(letters(name, one))) return true;
    const tidy = ws.map((w) => letters(w, one));
    if (tidy.some((w) => WHOLE_WORD_RE.test(w))) return true;
    // Each word, and each pair run together ("porch monkey" as one), against the hashed slurs.
    const candidates = [...tidy, ...tidy.slice(1).map((w, i) => tidy[i] + w)];
    if (candidates.some((w) => spellings(w).some((s) => SLUR_HASHES.has(slurHash(s))))) return true;
  }
  return false;
}

/** What to tell someone whose name is refused: not which word, so it can't be worked around by trial. */
export const OFFENSIVE_NAME = "That name isn't allowed here. Pick a different one.";
