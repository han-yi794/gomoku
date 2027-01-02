// probe_diag3.js — 复刻测试段序验证跨段污染：先 fork 段，再对角三段 × 10
const Module = require('D:/gomoku/build/gomoku.js');
const dist = {};
setTimeout(() => {
for (let i = 0; i < 10; i++) {
  // --- 前段：fork 段（与 test 相同：500ms/EASY）---
  Module._initGame();
  Module._setDifficultyLevel(0);
  Module._setTimeLimit(500);
  const forkSetup = [
    [7, 7], [8, 6], [8, 8], [7, 6], [6, 6], [5, 5], [9, 9], [10, 10],
    [9, 7], [6, 7], [10, 8], [8, 5], [9, 4], [7, 5], [6, 5], [8, 4],
    [8, 7], [5, 8], [4, 9], [8, 3], [8, 2],
  ];
  for (const [x, y] of forkSetup) Module._playerMove(x, y);
  Module._aiMove();
  // --- 对角三段（difficulty 2 / 2000ms，与修复后的 test 相同）---
  Module._initGame();
  Module._setDifficultyLevel(2);
  Module._setTimeLimit(2000);
  const setup = [[7,7],[2,2],[8,6],[2,12],[9,5],[12,2],[12,12]];
  for (const [x, y] of setup) Module._playerMove(x, y);
  const before = [];
  for (let y = 0; y < 15; y++) { const r = []; for (let x = 0; x < 15; x++) r.push(Module._getCell(x, y)); before.push(r); }
  Module._aiMove();
  let mv = null;
  for (let y = 0; y < 15 && !mv; y++) for (let x = 0; x < 15 && !mv; x++) if (before[y][x] === 0 && Module._getCell(x, y) === 2) mv = [x, y];
  const key = mv ? `${mv[0]},${mv[1]}` : 'none';
  const verdict = (mv && ((mv[0] === 6 && mv[1] === 8) || (mv[0] === 10 && mv[1] === 4))) ? 'BLOCK' : 'OTHER';
  dist[key] = (dist[key] || 0) + 1;
  console.log(`iter${i}: (${key}) ${verdict}`);
}
console.log('--- distribution (after fork section) ---');
for (const [k, v] of Object.entries(dist)) console.log(`  ${k}: ${v}`);
}, 400);