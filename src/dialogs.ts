/**
 * The pop-ups that greet you take turns, so they never stack: the welcome first (it holds its turn
 * while it finds out whether you're new), then the secret tables' introduction, then the weekly
 * game's offer. A pop-up takes the turn with `claim` and gives it back with `release`; `whenFree`
 * runs once nothing holds it, one waiter at a time, in the order they asked.
 */

let holder: string | null = null;
const waiting: { name: string; go: () => void }[] = [];

/** Takes the turn now, whether or not someone else holds it (the welcome, which comes first). */
export function claim(name: string) {
  holder = name;
}

/** Gives the turn back, if `name` holds it, and hands it to the next pop-up waiting. */
export function release(name: string) {
  if (holder !== name) return;
  holder = null;
  next();
}

/** Takes the turn as soon as nothing holds it, then calls `go`. Returns a way to stop waiting. */
export function whenFree(name: string, go: () => void): () => void {
  const entry = { name, go };
  waiting.push(entry);
  // Later in this tick, so a pop-up mounting alongside (the welcome) can claim first.
  queueMicrotask(next);
  return () => {
    const i = waiting.indexOf(entry);
    if (i >= 0) waiting.splice(i, 1);
  };
}

function next() {
  if (holder || waiting.length === 0) return;
  const { name, go } = waiting.shift()!;
  holder = name;
  go();
}
