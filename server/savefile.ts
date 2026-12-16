import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import path from 'node:path';

/**
 * Writing the save file (rooms.json: every wallet and table) so that it can't be lost:
 *
 * - **Never half-written.** A save goes to a temporary file beside it, is flushed to disk, and
 *   then takes the real file's place in one step, so a crash mid-save leaves the last good save.
 * - **Backed up.** Copies of the save, one an hour for the last day and one a day for the last
 *   week, kept in `backups/` beside it.
 * - **Never started over by accident.** A save that can't be read is replaced by the newest
 *   backup that can be, and kept aside. With no good backup either, the server refuses to start
 *   (`loadSave` throws) and touches nothing, rather than starting empty and saving over everyone.
 */

const HOURLY = 24;
const DAILY = 7;

/** Writes `text` to `file` so that `file` is always either the old save or the new one, whole. */
export function writeSave(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
  // The rename itself, flushed too, where the system allows it.
  try {
    const dir = openSync(path.dirname(file), 'r');
    fsyncSync(dir);
    closeSync(dir);
  } catch {
    /* not every system can flush a folder */
  }
}

const backupDir = (file: string) => path.join(path.dirname(file), 'backups');
const stamp = (at: number) => new Date(at).toISOString().replace(/[:.]/g, '-');

/**
 * Copies the save into `backups/` if this hour (or day) has no copy yet, and drops the ones past
 * keeping. Called after each save; does nothing most of the time.
 */
export function backUp(file: string, now = Date.now()) {
  if (!existsSync(file)) return;
  const dir = backupDir(file);
  mkdirSync(dir, { recursive: true });
  const iso = new Date(now).toISOString();
  const hour = `rooms-hourly-${iso.slice(0, 13)}.json`; // rooms-hourly-2026-12-16T09.json
  const day = `rooms-daily-${iso.slice(0, 10)}.json`; // rooms-daily-2026-12-16.json
  const names = new Set(readdirSync(dir));
  for (const name of [hour, day]) if (!names.has(name)) copyFileSync(file, path.join(dir, name));
  prune(dir, 'rooms-hourly-', HOURLY);
  prune(dir, 'rooms-daily-', DAILY);
}

function prune(dir: string, prefix: string, keep: number) {
  // The names sort by time, oldest first.
  const old = readdirSync(dir)
    .filter((n) => n.startsWith(prefix))
    .sort();
  for (const name of old.slice(0, Math.max(0, old.length - keep))) unlinkSync(path.join(dir, name));
}

/** Every backup, newest first. */
function backups(file: string): string[] {
  const dir = backupDir(file);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.startsWith('rooms-') && n.endsWith('.json'))
    .map((n) => path.join(dir, n))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
}

function parse(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export type Loaded = { data: unknown; from: 'save' | 'backup'; file: string } | null;

/**
 * Reads the save: null if there's none and never has been (a brand new server). A save that
 * can't be read is replaced by the newest readable backup, and kept as rooms.unreadable-<time>.json
 * to look at. A missing save with backups beside it is treated the same way, since a server that
 * has saved once always has one. With nothing good to start from it throws, leaving every file
 * where it was, so each restart refuses again until someone looks.
 */
export function loadSave(file: string, now = Date.now(), log: (m: string) => void = console.error): Loaded {
  const there = existsSync(file);
  if (there) {
    try {
      return { data: parse(file), from: 'save', file };
    } catch (e) {
      log(`The save ${file} can't be read (${(e as Error).message}).`);
    }
  } else if (backups(file).length === 0) {
    return null;
  } else {
    log(`The save ${file} is missing, but there are backups.`);
  }
  for (const b of backups(file)) {
    let text: string;
    let data: unknown;
    try {
      text = readFileSync(b, 'utf8');
      data = JSON.parse(text);
    } catch {
      log(`The backup ${b} can't be read either.`);
      continue;
    }
    if (there) {
      const aside = path.join(path.dirname(file), `rooms.unreadable-${stamp(now)}.json`);
      renameSync(file, aside);
      log(`The unreadable save is kept as ${aside}.`);
    }
    log(`Starting from the backup ${b}. Anything since it was made is lost.`);
    // Put it back as the save, so the next start doesn't need the backup again.
    writeSave(file, text);
    return { data, from: 'backup', file: b };
  }
  throw new Error(`No readable save or backup in ${path.dirname(file)}. Not starting, so nothing is saved over them. Fix or remove the files there, then start again.`);
}
