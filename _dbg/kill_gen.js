// _dbg/kill_gen.js - generate the OFFENSE battery (positions where the side to move has a forced win)
//
// usage: node _dbg/kill_gen.js [games=6] [selfplayBudget=5000] [detectBudget=20000] [tailPlies=14]
//
// 1) selfplay N games -> move lists
// 2) sweep the last `tailPlies` prefixes (step 2) of each game with a detect search
// 3) keep prefixes where the detector proves a forced win (score >= WIN_THRESHOLD-1000)
// 4) write _dbg/kill_offense.json: { tag, moves, detectorPick, distanceToGameEnd }
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const ROOT = 'D:/gomoku';
const MATE_OK = 10000000 - 1000;

const games = +(process.argv[2] || 6);
const spBudget = +(process.argv[3] || 5000);
const detBudget = +(process.argv[4] || 20000);
const tail = +(process.argv[5] || 14);

// NNUE path selector: set NNUE_BIN env (e.g. _dbg/nnue_v8.bin) to measure the shipped
// default (v8) engine; unset = classical regression baseline.
const NNUE = process.env.NNUE_BIN || '';

function selfplayOne() {
  // level 2 = 困难 (the user's tier). TRAP: level 3 changes search internals.
  const args = ['selfplay', '--budget', String(spBudget), '--level', '2'];
  if (NNUE) args.push('--nnue', NNUE);
  const r = spawnSync(CLI, args, { encoding: 'utf8' });
  const moves = [];
  let winner = 0;
  for (const line of (r.stdout || '').split('\n')) {
    const m = line.match(/^(\d+),(\d+) (\d+) (\d+) (-?\d+) (\d+)/);
    if (m) moves.push([+m[1], +m[2]]);
    const g = line.match(/# game over: player (\d+)/);
    if (g) winner = +g[1];
  }
  return { moves, winner, status: r.status };
}

function search(moves, budget) {
  const args = ['search', '--level', '2', '--budget', String(budget)];
  if (NNUE) args.push('--nnue', NNUE);
  for (const [x, y] of moves) args.push(`${x},${y}`);
  const r = spawnSync(CLI, args, { encoding: 'utf8' });
  const line = (r.stdout || '').split('\n').find(s => s.includes('move=(')) || '';
  const m = line.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  return m ? { x: +m[1], y: +m[2], score: +m[3], depth: +m[4], nodes: +m[5], ms: +m[6] } : null;
}

const battery = [];
for (let g = 0; g < games; g++) {
  const game = selfplayOne();
  if (game.status !== 0) {
    // engine child crashed (0xC0000378 = heap corruption seen 2026-11-29) - keep the
    // partial line for deterministic replay diagnosis, then stop the sweep
    const line = game.moves.map(m => m.join(',')).join(' ');
    console.log(`game ${g + 1}: ** ENGINE CRASH status=${game.status} ** after ${game.moves.length} plies`);
    console.log(`  partial line: ${line}`);
    break;
  }
  if (game.moves.length < 6) { console.log(`game ${g + 1}: too short (${game.moves.length}), skip`); continue; }
  const len = game.moves.length;
  console.log(`game ${g + 1}: ${len} plies, winner=${game.winner}`);
  const from = Math.max(3, len - tail);
  for (let n = from; n < len; n += 2) {
    const prefix = game.moves.slice(0, n);
    const det = search(prefix, detBudget);
    if (det && det.score >= MATE_OK) {
      battery.push({
        tag: `g${g + 1}@${n}`, moves: prefix,
        detectorPick: [det.x, det.y], detectorMs: det.ms,
        distanceToGameEnd: len - n,
      });
      console.log(`  KILL-POS g${g + 1}@${n}: side-to-move wins, detector pick (${det.x},${det.y}) ${det.ms}ms, dist=${len - n}`);
    }
  }
}
fs.writeFileSync(path.join(ROOT, '_dbg/kill_offense.json'), JSON.stringify(battery, null, 1));
console.log(`offense battery: ${battery.length} positions -> _dbg/kill_offense.json`);