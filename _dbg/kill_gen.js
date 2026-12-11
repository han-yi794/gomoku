// _dbg/kill_gen.js - generate the OFFENSE battery (positions where the side to move has a forced win)
//
// usage: node _dbg/kill_gen.js [games=6] [selfplayBudget=5000] [detectBudget=12000] [tailPlies=40] [step=3]
// env:   NNUE_BIN (e.g. _dbg/nnue_v8.bin) to measure the shipped default engine
//
// 1) selfplay N games (lines saved to _dbg/kill_games/)
// 2) sweep prefixes (every `step`th, within `tailPlies` of the end) with a detect search
// 3) keep prefixes where the detector proves a forced win (score >= WIN_THRESHOLD-1000)
// 4) APPEND each find immediately to _dbg/kill_offense.jsonl (timeout-safe), fold into
//    _dbg/kill_offense.json at the end
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const ROOT = 'D:/gomoku';
const MATE_OK = 10000000 - 1000;
const NNUE = process.env.NNUE_BIN || '';

const games = +(process.argv[2] || 6);
const spBudget = +(process.argv[3] || 5000);
const detBudget = +(process.argv[4] || 12000);
const tail = +(process.argv[5] || 40);
const step = +(process.argv[6] || 3);

const jsonl = path.join(ROOT, '_dbg/kill_offense.jsonl');
const gamesDir = path.join(ROOT, '_dbg/kill_games');
fs.mkdirSync(gamesDir, { recursive: true });
// fresh run: clear the incremental file
fs.writeFileSync(jsonl, '');

function selfplayOne() {
  const args = ['selfplay', '--budget', String(spBudget), '--level', '2'];  // level 2 = 困难 (user tier)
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

for (let g = 0; g < games; g++) {
  const game = selfplayOne();
  if (game.status !== 0) {
    const line = game.moves.map(m => m.join(',')).join(' ');
    console.log(`game ${g + 1}: ** ENGINE CRASH status=${game.status} ** after ${game.moves.length} plies`);
    console.log(`  partial line: ${line}`);
    break;
  }
  if (game.moves.length < 8) { console.log(`game ${g + 1}: too short (${game.moves.length}), skip`); continue; }
  const len = game.moves.length;
  console.log(`game ${g + 1}: ${len} plies, winner=${game.winner}`);
  fs.writeFileSync(path.join(gamesDir, `g${g + 1}.txt`), game.moves.map(m => m.join(',')).join(' ') + `\n# winner=${game.winner} plies=${len}\n`);
  const from = Math.max(3, len - tail);
  for (let n = from; n < len; n += step) {
    const prefix = game.moves.slice(0, n);
    const det = search(prefix, detBudget);
    if (det && det.score >= MATE_OK) {
      const rec = {
        tag: `g${g + 1}@${n}`, moves: prefix,
        detectorPick: [det.x, det.y], detectorMs: det.ms,
        distanceToGameEnd: len - n,
      };
      fs.appendFileSync(jsonl, JSON.stringify(rec) + '\n');
      console.log(`  KILL-POS g${g + 1}@${n}: side-to-move wins, detector pick (${det.x},${det.y}) ${det.ms}ms, dist=${len - n}`);
    }
  }
}

// fold jsonl -> json
const battery = fs.readFileSync(jsonl, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
fs.writeFileSync(path.join(ROOT, '_dbg/kill_offense.json'), JSON.stringify(battery, null, 1));
console.log(`offense battery: ${battery.length} positions -> _dbg/kill_offense.json`);