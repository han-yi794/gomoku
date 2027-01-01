// ab_drive.js — paired-openings A/B between two engine binaries (§21.13 method).
// usage: node _dbg/ab_drive.js <exeA> <exeB> <budgetMs> <pairs> <seed>
// Each pair plays 2 games on the SAME deterministic opening with colors swapped,
// cancelling first-move advantage and order effects. Points: win=1 draw=0.5.
// A = old engine, B = new engine (report as NEW : OLD).
const { execFileSync } = require('child_process');
const [,, exeOld, exeNew, budgetMs, pairs, seed] = process.argv;
const BUDGET = +budgetMs || 5000;
const PAIRS = +pairs || 8;
const SEED = +seed || 20270101;
const CAP = 100; // ply cap -> draw

function rng(s) { let a = s >>> 0; return function() { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SIZE = 15;
function makeOpening(rnd, plies) {
  const occ = new Set(); const mv = [[7, 7]]; occ.add(7 * SIZE + 7);
  while (mv.length < plies) {
    const [lx, ly] = mv[mv.length - 1]; const cands = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = lx + dx, y = ly + dy;
      if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) continue;
      if (occ.has(y * SIZE + x)) continue;
      cands.push([x, y]);
    }
    if (!cands.length) break;
    const c = cands[Math.floor(rnd() * cands.length)];
    mv.push(c); occ.add(c[1] * SIZE + c[0]);
  }
  return mv;
}

function checkWin(moves) {
  const g = new Int8Array(SIZE * SIZE);
  moves.forEach(([x, y], i) => { g[y * SIZE + x] = (i % 2) + 1; });
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]])
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const v = g[y * SIZE + x]; if (!v) continue;
      let c = 1, cx = x + dx, cy = y + dy;
      while (cx >= 0 && cx < SIZE && cy >= 0 && cy < SIZE && g[cy * SIZE + cx] === v) { c++; cx += dx; cy += dy; }
      if (c >= 5) return v;
    }
  return 0;
}

function engineMove(exe, moves) {
  const args = ['search', '--budget', String(BUDGET), '--threads', '1', ...moves.map(([x, y]) => `${x},${y}`)];
  const out = execFileSync(exe, args, { encoding: 'utf8', timeout: BUDGET * 6 + 60000 });
  const m = out.match(/move=\((-?\d+),(-?\d+)\)/);
  if (!m) throw new Error('no move: ' + out.slice(0, 160));
  return [+m[1], +m[2]];
}

function playGame(exeBlack, exeWhite, opening) {
  const moves = opening.slice();
  for (let ply = opening.length; ply < CAP; ply++) {
    const black = ply % 2 === 0;
    const [x, y] = engineMove(black ? exeBlack : exeWhite, moves);
    if (moves.some(([mx, my]) => mx === x && my === y)) throw new Error(`occupied (${x},${y})`);
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) throw new Error(`off-board (${x},${y})`);
    moves.push([x, y]);
    const w = checkWin(moves);
    if (w) return { winner: w, plies: moves.length };
  }
  return { winner: 0, plies: moves.length };
}

const pts = (w, myColor) => (w === 0 ? 0.5 : (w === myColor ? 1 : 0));
const rnd = rng(SEED);
let sNew = 0, sOld = 0, games = 0;
const t0 = Date.now();
for (let p = 0; p < PAIRS; p++) {
  const opening = makeOpening(rng(SEED + 1000 + p), 4);
  let r1, r2;
  try { r1 = playGame(exeNew, exeOld, opening); } catch (e) { console.log(`pair${p} g1 ERROR: ${e.message} -> 0.5 each`); r1 = { winner: -1 }; }
  try { r2 = playGame(exeOld, exeNew, opening); } catch (e) { console.log(`pair${p} g2 ERROR: ${e.message} -> 0.5 each`); r2 = { winner: -1 }; }
  const w1 = r1.winner === -1 ? 0 : pts(r1.winner, 1), o1 = r1.winner === -1 ? 0 : pts(r1.winner, 2);
  const w2 = r2.winner === -1 ? 0 : pts(r2.winner, 2), o2 = r2.winner === -1 ? 0 : pts(r2.winner, 1);
  if (r1.winner !== -1 && r2.winner !== -1) { sNew += w1 + w2; sOld += o1 + o2; games += 2; }
  console.log(`pair${p}: g1 NEW(black) w=${r1.winner} plies=${r1.plies ?? '-'} | g2 OLD(black) w=${r2.winner} plies=${r2.plies ?? '-'} | NEW ${sNew} : OLD ${sOld} (${games}g)`);
}
console.log(`=== A/B result: NEW ${sNew} : OLD ${sOld} over ${games} games (budget ${BUDGET}ms/move, ${PAIRS} pairs, seed ${SEED}) ===`);
console.log(`=== elapsed ${Math.round((Date.now() - t0) / 1000)}s ===`);
