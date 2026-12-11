// _dbg/kill_offense_scan.js - measure the OFFENSE axis: does each tier FIND its forced win?
// usage: node _dbg/kill_offense_scan.js 2000 10000 20000
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const ROOT = 'D:/gomoku';
const MATE_OK = 10000000 - 1000;

// NNUE path selector: set NNUE_BIN env (e.g. _dbg/nnue_v8.bin) to measure the shipped
// default (v8) engine; unset = classical regression baseline.
const NNUE = process.env.NNUE_BIN || '';

// level 2 = 困难 (the user's tier). TRAP: level 3 changes search internals.
function search(moves, budget) {
  const args = ['search', '--level', '2', '--budget', String(budget)];
  if (NNUE) args.push('--nnue', NNUE);
  for (const [x, y] of moves) args.push(`${x},${y}`);
  const r = spawnSync(CLI, args, { encoding: 'utf8' });
  const line = (r.stdout || '').split('\n').find(s => s.includes('move=(')) || '';
  const m = line.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  return m ? { x: +m[1], y: +m[2], score: +m[3], depth: +m[4], nodes: +m[5], ms: +m[6] } : null;
}

const battery = JSON.parse(fs.readFileSync(path.join(ROOT, '_dbg/kill_offense.json'), 'utf8'));
if (!battery.length) { console.log('empty battery - run kill_gen.js first'); process.exit(1); }
console.log(`offense battery: ${battery.length} positions`);

const budgets = process.argv.slice(2).map(Number);
const results = {};
for (const b of budgets) {
  results[b] = [];
  battery.forEach((p, i) => {
    const r = search(p.moves, b);
    const hit = r && r.score >= MATE_OK;
    const same = r && r.x === p.detectorPick[0] && r.y === p.detectorPick[1];
    results[b].push({ tag: p.tag, hit: !!hit, same: !!same, score: r && r.score, ms: r && r.ms, dist: p.distanceToGameEnd });
    console.log(`[${b}ms] ${p.tag} (dist=${p.distanceToGameEnd}): ${r ? `(${r.x},${r.y}) score=${r.score} ms=${r.ms}` + (hit ? '  HIT' : '  miss') + (same ? ' ==det' : ' !=det') : 'ERROR'}`);
  });
}
fs.writeFileSync(path.join(ROOT, '_dbg/kill_offense_tiers.json'), JSON.stringify(results, null, 1));

// report: hit rate by distance bucket per tier
const buckets = [[2, 4], [5, 8], [9, 99]];
console.log('\n== offense hit rate (score >= mate) by distance-to-game-end ==');
for (const [lo, hi] of buckets) {
  const rows = budgets.map(b => {
    const sel = results[b].filter(r => r.dist >= lo && r.dist <= hi);
    const hits = sel.filter(r => r.hit).length;
    return `${b}ms: ${hits}/${sel.length}`;
  });
  console.log(`  dist ${lo}-${hi >= 99 ? '+' : hi}: ${rows.join('  ')}`);
}
for (const b of budgets) {
  const sel = results[b];
  const hits = sel.filter(r => r.hit).length;
  const same = sel.filter(r => r.same).length;
  console.log(`  overall ${b}ms: mate-found ${hits}/${sel.length}, pick==detector ${same}/${sel.length}`);
}