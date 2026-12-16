import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { backUp, loadSave, writeSave } from '../server/savefile.ts';

/** The save file can't be lost: never half-written, backed up, never started over by accident. */

const folder = () => mkdtempSync(path.join(tmpdir(), 'save-'));
const quiet = () => {};
const HOUR = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 16, 9, 30);

test('a save replaces the last one whole, leaving no temporary file', () => {
  const file = path.join(folder(), 'rooms.json');
  writeSave(file, '{"v":1}');
  writeSave(file, '{"v":2}');
  assert.equal(readFileSync(file, 'utf8'), '{"v":2}');
  assert.deepEqual(readdirSync(path.dirname(file)), ['rooms.json']);
});

test('a brand new server has no save and no backups: it starts fresh', () => {
  assert.equal(loadSave(path.join(folder(), 'rooms.json'), T0, quiet), null);
});

test('backups: one an hour for a day, one a day for a week', () => {
  const file = path.join(folder(), 'rooms.json');
  // Ten days of saves, every half hour.
  for (let t = T0; t < T0 + 10 * 24 * HOUR; t += HOUR / 2) {
    writeSave(file, JSON.stringify({ t }));
    backUp(file, t);
  }
  const names = readdirSync(path.join(path.dirname(file), 'backups')).sort();
  assert.equal(names.filter((n) => n.startsWith('rooms-hourly-')).length, 24);
  assert.equal(names.filter((n) => n.startsWith('rooms-daily-')).length, 7);
  // The first save of each hour is the one kept for it.
  const lastHour = names.filter((n) => n.startsWith('rooms-hourly-')).at(-1)!;
  assert.equal(lastHour, 'rooms-hourly-2026-12-26T09.json');
  assert.equal(JSON.parse(readFileSync(path.join(path.dirname(file), 'backups', lastHour), 'utf8')).t, Date.UTC(2026, 11, 26, 9, 0));
});

test('an unreadable save is kept aside, and the newest good backup is used', () => {
  const file = path.join(folder(), 'rooms.json');
  writeSave(file, '{"v":"an hour ago"}');
  backUp(file, T0);
  writeSave(file, '{"v":"now"}');
  // The save cut off mid-write by something outside our control.
  writeFileSync(file, '{"v":"no');
  const logs: string[] = [];
  const got = loadSave(file, T0 + HOUR, (m) => logs.push(m));
  assert.deepEqual(got?.data, { v: 'an hour ago' });
  assert.equal(got?.from, 'backup');
  // The broken save is still there to look at, and the backup is the save again.
  const kept = readdirSync(path.dirname(file)).find((n) => n.startsWith('rooms.unreadable-'))!;
  assert.equal(readFileSync(path.join(path.dirname(file), kept), 'utf8'), '{"v":"no');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { v: 'an hour ago' });
  assert.ok(logs.some((m) => m.includes("can't be read")));
});

test('the newest backup that reads is used, skipping broken ones', () => {
  const file = path.join(folder(), 'rooms.json');
  const dir = path.join(path.dirname(file), 'backups');
  writeSave(file, '{"v":"good"}');
  backUp(file, T0);
  writeFileSync(path.join(dir, 'rooms-hourly-2026-12-16T10.json'), 'broken');
  // The broken backup is the newest.
  utimesSync(path.join(dir, 'rooms-hourly-2026-12-16T10.json'), new Date(T0 + HOUR), new Date(T0 + HOUR));
  for (const n of readdirSync(dir)) if (n !== 'rooms-hourly-2026-12-16T10.json') utimesSync(path.join(dir, n), new Date(T0), new Date(T0));
  writeFileSync(file, '');
  assert.deepEqual(loadSave(file, T0 + 2 * HOUR, quiet)?.data, { v: 'good' });
});

test('a missing save with backups beside it uses the backups, not a fresh start', () => {
  const file = path.join(folder(), 'rooms.json');
  writeSave(file, '{"v":"backed up"}');
  backUp(file, T0);
  unlinkSync(file);
  assert.deepEqual(loadSave(file, T0, quiet)?.data, { v: 'backed up' });
});

test('with nothing readable, the server refuses to start and leaves the files alone', () => {
  const file = path.join(folder(), 'rooms.json');
  writeSave(file, '{"v":1}');
  backUp(file, T0);
  const dir = path.join(path.dirname(file), 'backups');
  for (const n of readdirSync(dir)) writeFileSync(path.join(dir, n), 'broken');
  writeFileSync(file, 'broken too');
  assert.throws(() => loadSave(file, T0, quiet), /Not starting/);
  // Nothing was moved or written over, so the next start (Railway restarts it) refuses too.
  assert.equal(readFileSync(file, 'utf8'), 'broken too');
  assert.equal(readdirSync(dir).length, 2);
  assert.throws(() => loadSave(file, T0, quiet), /Not starting/);
});

test('an unreadable save with no backups at all refuses every time, never starting fresh', () => {
  const file = path.join(folder(), 'rooms.json');
  writeFileSync(file, '{"cut off');
  assert.throws(() => loadSave(file, T0, quiet), /Not starting/);
  assert.throws(() => loadSave(file, T0, quiet), /Not starting/);
  assert.ok(existsSync(file));
});
