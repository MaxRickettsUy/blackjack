import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isOffensiveName } from '../server/names.ts';

/** Slurs and the like are written here in rot13, so they aren't spelled out in the repository. */
const rot13 = (s: string) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + (c <= 'Z' ? 65 : 97)));

const refused = (names: string[]) => {
  for (const name of names) assert.equal(isOffensiveName(name), true, rot13(name));
};

describe('offensive names', () => {
  test('refuses slurs, explicit terms and the strongest swearing (obscenity)', () => {
    refused(['avttre', 'Snttbg', 'ergneq', 'shpx', 'phag', 'jubER', 'encr'].map(rot13));
  });

  test("refuses slurs obscenity doesn't know (hashed)", () => {
    refused(['fcvp', 'pbba', 'Tbbx', 'jrgonpx', 'ornare', 'Cnxv', 'entURnq', 'gbjryurnq', 'Cbepu Zbaxrl'].map(rot13));
  });

  test('refuses hate, harassment and child abuse', () => {
    refused(['Nazi', 'Hitler', 'KKK', 'kys', 'killyourself', 'pedo', 'lucky1488', '14/88']);
  });

  test('sees through disguises', () => {
    refused([
      rot13('S4TT0G'), // leetspeak
      rot13('shhhhpx'), // stretched letters
      rot13('a.v.t.t.r.e'), // dotted apart
      rot13('s h p x'), // spaced apart
      rot13('kKshpxKk'), // inside another word
      rot13('OvtPbba'), // a whole word run together, by its capital
      rot13('pbbbbaf'), // stretched, and plural
      rot13('C@x1'), // leetspeak in a hashed word
      rot13('ovt_qvpx_raretl'), // between symbols
      rot13('Süpx'), // accents
      'Nazis', // plurals of whole words
      'h1tler', // 1 as i
      'n a z i', // spaced
    ]);
  });

  test('allows ordinary names, mild swearing, and words with a term hiding inside', () => {
    for (const name of [
      'Max',
      'Sam 🦊',
      'Raccoon',
      'Cocoon',
      'Dickens',
      'Dickson',
      'Benedict',
      'Hancock',
      'Peacock',
      'Hitchcock',
      'Scunthorpe',
      'Penistone',
      'Grape',
      'Therapist',
      'Nazir',
      'Analyst',
      'Pakistan',
      'Spice Girl',
      'Cucumber',
      'Cumberbatch',
      'Niger',
      'Titus',
      'Cassie',
      'Assassin',
      'Bass Player',
      'Classic',
      'Essex',
      'Pussycat',
      'Japan',
      'Lucky 88',
      'Agent 14',
      'Shitake fan',
      'Damn good',
      'Lucky Bastard',
      'Big Shot',
      'Con Artist',
      'Kumquat',
    ]) {
      assert.equal(isOffensiveName(name), false, name);
    }
  });
});
