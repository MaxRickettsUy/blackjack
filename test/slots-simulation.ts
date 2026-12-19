/** Run with node test/slots-simulation.ts [rounds]. The seed is only for reproducible tests.
 * Live draws use crypto.randomInt in server/slots/room.ts. */
import { spin, symbol } from '../server/slots/spin.ts';

const rounds = Number(process.argv[2] ?? 10_000_000);
if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('Enter a positive number of rounds.');
let seed = 32342;
function draw(initial: boolean) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return symbol(Math.floor(seed / 2 ** 32 * 10000), initial);
}

let returned = 0, squares = 0, bonuses = 0, buffets = 0;
for (let i = 0; i < rounds; i++) {
  let result = spin(1, null, draw);
  if (result.bonus) bonuses++;
  if (result.grand) buffets++;
  while (result.bonus) result = spin(1, result.bonus, draw);
  returned += result.total;
  squares += result.total ** 2;
}
const mean = returned / rounds;
console.log({ rounds, bonuses, buffets, returnPerDollar: mean, standardError: Math.sqrt((squares / rounds - mean ** 2) / rounds) });
