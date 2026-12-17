// _dbg/depth_bench.js - 固定预算下的「完成深度 + 节点数」对照（搜索效率的量尺）
// 用法: node _dbg/depth_bench.js [budgetMs] [cliPath]
const { execSync } = require('child_process');
const CLI = process.argv[3] || 'D:/gomoku/native/gomoku_cli.exe';
const BUDGET = Number(process.argv[2] || 10000);
const POSITIONS = {
  'g2-ply7': '7,7 7,8 6,8 5,9 8,6 5,10 8,7',
  'g2-ply8': '7,7 7,8 6,8 5,9 8,6 5,10 8,7 8,5',
  'g2-ply11': '7,7 7,8 6,8 5,9 8,6 5,10 8,7 8,5 9,7 10,7 9,6',
  'm12': '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7 6,9 5,7',
  'm10': '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7',
  'g1-ply13': '7,7 7,8 6,8 6,6 8,8 6,7 8,7 8,5 9,7 10,7 9,6 9,8 5,7',
  'n15': '7,7 7,6 6,6 8,8 6,7 8,7 6,8 6,9 6,5 6,4 8,6 9,5 5,9 4,10 5,7 4,6 4,8',
  'n17': '7,7 7,6 6,6 8,8 6,7 8,7 6,8 6,9 6,5 6,4 8,6 9,5 5,9 4,10 5,7 4,6 4,8',
};
let totalNodes = 0, totalDepth = 0, n = 0;
for (const [name, moves] of Object.entries(POSITIONS)) {
  const out = execSync(`"${CLI}" search --level 2 --budget ${BUDGET} ${moves}`, { encoding: 'utf8' });
  const m = out.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  if (!m) { console.log(`${name}: PARSE FAIL`); continue; }
  totalNodes += Number(m[5]); totalDepth += Number(m[4]); n++;
  console.log(`${name.padEnd(9)} depth=${m[4]} nodes=${m[5]} ms=${m[6]} move=(${m[1]},${m[2]})`);
}
console.log(`=== depth_bench @${BUDGET}ms: positions=${n} totalNodes=${totalNodes} totalDepth=${totalDepth} ===`);