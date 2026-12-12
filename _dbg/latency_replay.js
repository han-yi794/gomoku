// _dbg/latency_replay.js - measure the real per-move latency of the shipped engine
// (v8 default path, 困难 20s) by replaying the 2026-12-11 game move by move.
// Output: each white (AI) move's wall time, pick, score; the tail distribution
// (>25s/>30s/>40s counts) answers "how long does an ordinary move actually take".
// usage: node _dbg/latency_replay.js [budgetMs]
const { spawnSync } = require('child_process');

const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const NNUE = '_dbg/nnue_v8.bin';                       // the shipped default engine
const budget = +(process.argv[2] || 20000);             // 困难 20s

// the user's 2026-12-11 game (black wins, 31 plies), pairs = (x,y)
const GAME = [
  [7,7],[6,8],[5,7],[8,7],[8,8],[6,6],[6,7],[4,7],[5,8],[5,6],
  [7,6],[4,9],[8,5],[9,4],[7,5],[7,8],[7,4],[7,3],[9,6],[6,3],
  [10,7],[11,8],[10,5],[6,5],[10,6],[6,4],[6,2],[7,9],[10,4],[10,3],[10,8],
];

const times = [];
for (let i = 1; i < GAME.length; i += 2) {              // white (AI) moves: plies 2,4,...,30
  const prefix = GAME.slice(0, i).map(m => m.join(',')).join(' ');
  const t0 = Date.now();
  const r = spawnSync(CLI, ['search', '--level', '2', '--budget', String(budget), '--nnue', NNUE, ...prefix.split(' ')], { encoding: 'utf8' });
  const wall = Date.now() - t0;
  const line = (r.stdout || '').split('\n').find(s => s.includes('move=(')) || '';
  const m = line.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  const gated = m && +m[6] > budget * 1.5;
  times.push(+m[6]);
  console.log(`ply ${i + 1} (white): ${m ? `(${m[1]},${m[2]}) score=${m[3]} depth=${m[4]} engineMs=${m[6]}` : line.trim()} wall=${wall}ms${gated ? '  <-- GATE FIRED (>1.5x budget)' : ''}`);
}
const over = (t) => times.filter(x => x > t).length;
console.log(`\n=== latency distribution (engineMs, budget=${budget}) ===`);
console.log(`moves=${times.length} min=${Math.min(...times)} median=${times.sort((a, b) => a - b)[Math.floor(times.length / 2)]} max=${Math.max(...times)}`);
console.log(`>25s: ${over(25000)}  >30s: ${over(30000)}  >35s: ${over(35000)}  >40s: ${over(40000)}`);
console.log(`UI declared envelope: ~48s ceiling (困难 20s + gate)`);