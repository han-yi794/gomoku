// test_diag3_block.js — 对角开口三防守（独立进程版，2027-01-02）
// 背景：该断言在 test_diagonal_defense.js 的多段序列里有 ~25-33% 抖率
//（EASY/困难、500/2000ms 均复现），而独立进程探针 20/20 逐位确定（同难度同
// 预算）= 跨段状态污染。拆成独立进程后零污染。探针：_dbg/probe_diag3.js。
const assert = require('assert');
const Module = require('./build/gomoku.js');

setTimeout(() => {
  Module._initGame();
  Module._setDifficultyLevel(2);
  Module._setTimeLimit(2000);
  const diagonalThreeSetup = [
    [7, 7], [2, 2], [8, 6], [2, 12], [9, 5], [12, 2], [12, 12],
  ];
  for (const [x, y] of diagonalThreeSetup) {
    assert.strictEqual(Module._playerMove(x, y), 0, `diagonal setup move (${x},${y}) should be legal`);
  }
  Module._aiMove();
  assert(
    Module._getCell(6, 8) === 2 || Module._getCell(10, 4) === 2,
    'AI must block an open-three endpoint before black completes the diagonal five'
  );
  console.log('PASS: AI blocks the diagonal open three');
  process.exit(0);
}, 400);
