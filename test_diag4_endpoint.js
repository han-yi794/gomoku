// test_diag4_endpoint.js — 对角开四端点防守（独立进程版，2027-01-02）
// 背景：与 test_diag3_block.js 同因——多段序列里的跨段状态污染抖率
//（EASY/500ms 下 ~10-30%），独立进程零污染。取证过程见 HANDOFF §22.7。
const assert = require('assert');
const Module = require('./build/gomoku.js');

setTimeout(() => {
  Module._initGame();
  Module._setDifficultyLevel(0);
  Module._setTimeLimit(500);
  const diagonalFourSetup = [
    [7, 7], [7, 5], [8, 8], [6, 6], [5, 7], [8, 7], [6, 8], [8, 6],
    [7, 9], [4, 6], [7, 8], [7, 6], [5, 6], [5, 8], [8, 10], [9, 11],
    [6, 10],
  ];
  for (const [x, y] of diagonalFourSetup) {
    assert.strictEqual(Module._playerMove(x, y), 0, `diagonal four setup move (${x},${y}) should be legal`);
  }
  Module._aiMove();
  assert(
    Module._getCell(9, 7) === 2 || Module._getCell(5, 11) === 2,
    'AI must block an endpoint before black completes the diagonal five'
  );
  console.log('PASS: AI blocks the diagonal open-four endpoint');
  process.exit(0);
}, 400);
