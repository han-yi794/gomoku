// _dbg/verify_fixtures_v8.js - verify the bench fixtures on the v8 (default) path too
// The fixtures gate future engine changes; the user plays the v8 default path, so both
// paths must find the same answers. Also runs the 2s-tier defense misses through a
// black-side protocol check (hard loss vs merely worse).
// usage: node _dbg/verify_fixtures_v8.js
const { spawnSync } = require('child_process');
const fs = require('fs');
const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const NNUE = process.env.NNUE_BIN || '_dbg/nnue_v8.bin';   // 可测任意候选权重

function search(moves, budget) {
  const args = ['search', '--level', '2', '--budget', String(budget), '--nnue', NNUE];
  for (const [x, y] of moves) args.push(`${x},${y}`);
  const r = spawnSync(CLI, args, { encoding: 'utf8' });
  const line = (r.stdout || '').split('\n').find(s => s.includes('move=(')) || '';
  const m = line.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  return m ? { x: +m[1], y: +m[2], score: +m[3], ms: +m[6] } : null;
}

// 1) the 9 offense fixtures on the v8 path
const battery = JSON.parse(fs.readFileSync('D:/gomoku/_dbg/kill_offense.json', 'utf8'));
const want = ['g1@72', 'g1@84', 'g1@90', 'g2@87', 'g3@21', 'g3@27', 'g3@33', 'g6@118', 'g6@124'];
let ok = 0;
console.log('--- offense fixtures on the v8 path @20s ---');
for (const p of battery.filter(p => want.includes(p.tag))) {
  const r = search(p.moves, 20000);
  const hit = r && r.score >= 10000000 - 1000 && r.x === p.detectorPick[0] && r.y === p.detectorPick[1];
  if (hit) ok++;
  console.log(`${hit ? 'HIT ' : 'MISS'} ${p.tag}: ${r ? `(${r.x},${r.y}) score=${r.score} ms=${r.ms}` : 'ERROR'} (want (${p.detectorPick[0]},${p.detectorPick[1]}))`);
}
console.log(`offense fixtures v8: ${ok}/9`);

// 2) 2s-tier defense misses -> protocol (black 20s after the 2s pick vs after the expected move)
const cases = [
  { tag: 'named-m12@2s',   line: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7]], pick: [4, 6], expect: [6, 5] },
  { tag: 'named-n15@2s',   line: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7]], pick: [9, 6], expect: [5, 10] },
  { tag: 'named-g13m11@2s', line: [[7,7],[7,8],[6,8],[5,9],[8,6],[5,10],[9,5],[10,4],[9,7],[10,8],[10,6]], pick: [8, 8], expect: [5, 11] },
];
console.log('--- 2s-tier defense misses: protocol (black 20s after each) ---');
for (const c of cases) {
  const a = search([...c.line, c.pick], 20000);
  const b = search([...c.line, c.expect], 20000);
  console.log(`${c.tag}: after pick (${c.pick}) black=${a ? a.score : 'ERR'}; after expected (${c.expect}) black=${b ? b.score : 'ERR'}`);
}