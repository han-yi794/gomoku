// ab_drive2.js — paired A/B v2: full move logging + dual-probe divergence detection.
// usage: node _dbg/ab_drive2.js <exeOld> <exeNew> <budgetMs> <pairs> <seed> <outPrefix>
// Every ply: BOTH engines are queried at the same position (actor's move is used,
// the other engine's choice is logged). Divergences = candidate sources of the
// game-level strength difference; adjudicate later at 60s.
const { execFileSync } = require('child_process');
const fs = require('fs');
const [,, exeOld, exeNew, budgetMs, pairs, seed, outPrefix] = process.argv;
const BUDGET = +budgetMs || 5000;
const PAIRS = +pairs || 2;
const SEED = +seed || 20270101;
const CAP = 100;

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
function engineSearch(exe, moves) {
  const args = ['search', '--budget', String(BUDGET), '--threads', '1', ...moves.map(([x, y]) => `${x},${y}`)];
  const out = execFileSync(exe, args, { encoding: 'utf8', timeout: BUDGET * 6 + 60000 });
  const m = out.match(/move=\((-?\d+),(-?\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+)/);
  if (!m) throw new Error('no move: ' + out.slice(0, 160));
  return { x: +m[1], y: +m[2], score: +m[3], depth: +m[4], nodes: +m[5] };
}
const log = [];
function playGame(exeBlack, exeWhite, opening, tag, blackIsNew) {
  const moves = opening.slice();
  for (let ply = opening.length; ply < CAP; ply++) {
    const black = ply % 2 === 0;
    const actorIsNew = black ? blackIsNew : !blackIsNew;
    const sB = engineSearch(exeBlack, moves);
    const sW = engineSearch(exeWhite, moves);
    const actor = actorIsNew ? (black ? sB : sW) : (black ? sW : sB);
    const other = actorIsNew ? (black ? sW : sB) : (black ? sB : sW);
    const agree = (actor.x === other.x && actor.y === other.y);
    moves.push([actor.x, actor.y]);
    log.push({ tag, ply, actorNew: actorIsNew, black, agree, actor: [actor.x, actor.y, actor.score, actor.depth, actor.nodes], other: [other.x, other.y, other.score, other.depth, other.nodes], moves: moves.map(m => `${m[0]},${m[1]}`).join(' ') });
    if (!agree) console.log(`  DIVERGE ${tag} ply${ply} actorNew=${actorIsNew}: actor(${actor.x},${actor.y}|${actor.score}) other(${other.x},${other.y}|${other.score})`);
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
  const r1 = playGame(exeNew, exeOld, opening, `p${p}g1`, true);
  const r2 = playGame(exeOld, exeNew, opening, `p${p}g2`, false);
  sNew += pts(r1.winner, 1) + pts(r2.winner, 2);
  sOld += pts(r1.winner, 2) + pts(r2.winner, 1);
  games += 2;
  console.log(`pair${p}: g1 NEW(black) w=${r1.winner} plies=${r1.plies} | g2 OLD(black) w=${r2.winner} plies=${r2.plies} | NEW ${sNew} : OLD ${sOld}`);
  fs.writeFileSync(outPrefix + '_moves.json', JSON.stringify(log, null, 1));
}
console.log(`=== A/B v2 result: NEW ${sNew} : OLD ${sOld} over ${games} games (budget ${BUDGET}ms, ${PAIRS} pairs, seed ${SEED}) ===`);
fs.writeFileSync(outPrefix + '_moves.json', JSON.stringify(log, null, 1));
console.log(`=== logged ${log.length} plies -> ${outPrefix}_moves.json; elapsed ${Math.round((Date.now() - t0) / 1000)}s ===`);
