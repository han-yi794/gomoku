// _dbg/fixtures_replay.js — 回归夹具复现（AGENTS.md「回归夹具」节的脚本化）
// 跑法：_playerMove 依次播前 N 手（双方手顺固定），然后 _aiMove()，记录白方落点与评分。
// 期望值来自 AGENTS.md 2026-11-14 的 20s 档基线；本机时间自适应允许小抖动，
// 但着法结论必须一致，n17 必须落在败带。
// 用法： node _dbg/fixtures_replay.js            （困难档 20s）
//       node _dbg/fixtures_replay.js 15000       （自定义预算 ms，校准用）

const Module = require('../build/gomoku.js');
Module.onRuntimeInitialized = function () { Module._wasmNnueEnableEmbedded(); console.log("[nnue] embedded weights enabled"); };

const BUDGET_MS = (process.argv[2] ? parseInt(process.argv[2], 10) : 20000);
const HARD = 2;

// 期望：[标签, 行, 前N手, 期望着法(可多选一/谓词), 备注]
const LOSS_BAND_LO = -(10000000 + 999);
const LOSS_BAND_HI = -(10000000 - 999);

const FIXTURES = [
  // 电池线（白方应手）
  { tag: 'battery-n1',  line: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]], n: 1,  expect: [[7,8]],       note: 'n1' },
  { tag: 'battery-n13', line: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]], n: 13, expect: [[4,10]],      note: 'n13' },
  { tag: 'battery-n15', line: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]], n: 15, expect: [[5,10]],      note: 'n15 b3 保护生效点：不得选 (4,6)' },
  { tag: 'battery-n17', line: [[7,7],[7,6],[6,6],[8,8],[6,7],[8,7],[6,8],[6,9],[6,5],[6,4],[8,6],[9,5],[5,9],[4,10],[5,7],[4,6],[4,8]], n: 17, expect: [[3,9]],       note: 'n17 全证败，评分须落败带', lossBand: true },
  // 第 11 局线
  { tag: 'game11-m8',  line: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7],[7,9],[7,5],[8,4]], n: 7,  expect: [[9,5]],  note: 'm8' },
  { tag: 'game11-m10', line: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7],[7,9],[7,5],[8,4]], n: 9,  expect: [[6,5]],  note: 'm10' },
  { tag: 'game11-m12', line: [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7],[6,9],[5,7],[7,9],[7,5],[8,4]], n: 11, expect: [[6,5]],  note: 'm12（旧选 (9,8) 被黑 6.1s 证杀）' },
  // 第 12 局关键点
  { tag: 'game12-m13', line: [[7,7],[7,8],[8,6],[6,8],[8,8],[9,9],[9,7],[8,7],[9,6],[10,6],[9,5],[9,4],[7,5]], n: 13, expect: [[6,4]],  note: '20s 必须选 (6,4)；10s/15s 会错选 (10,8)' },
  // 第 13 局关键点（不得选的手 + b3 换手里的幸存方向）
  { tag: 'game13-m11', line: [[7,7],[7,8],[6,8],[5,9],[8,6],[5,10],[9,5],[10,4],[9,7],[10,8],[10,6]], n: 11, expect: [[5,11],[6,11],[5,12],[7,11],[4,11]], note: '不得选 (8,8)（黑 43ms 证杀）；b3 应换到幸存手', forbid: [[8,8]] },
];

function changedCell() {
  const before = [];
  for (let y = 0; y < 15; y += 1) {
    const row = [];
    for (let x = 0; x < 15; x += 1) row.push(Module._getCell(x, y));
    before.push(row);
  }
  Module._aiMove();
  for (let y = 0; y < 15; y += 1) {
    for (let x = 0; x < 15; x += 1) {
      if (Module._getCell(x, y) !== before[y][x]) return [x, y];
    }
  }
  return null;
}

function runFixture(fx) {
  Module._initGame();
  Module._setDifficultyLevel(HARD);
  Module._setTimeLimit(BUDGET_MS);
  for (let i = 0; i < fx.n; i += 1) {
    const r = Module._playerMove(fx.line[i][0], fx.line[i][1]);
    if (r !== 0) {
      console.log(`${fx.tag}: ILLEGAL replay move #${i + 1} (${fx.line[i]}) r=${r}`);
      return null;
    }
  }
  const mv = changedCell();
  const score = Module._wasmGetLastSearchScore();
  const depth = Module._wasmGetLastSearchDepth();
  const nodes = Module._wasmGetLastSearchNodes();
  const ms = Module._wasmGetLastSearchTimeMs();
  return { mv, score, depth, nodes, ms };
}

function verdict(fx, r) {
  if (!r || !r.mv) return 'NO-MOVE';
  if (fx.forbid && fx.forbid.some(([x, y]) => r.mv[0] === x && r.mv[1] === y)) return 'FAIL(forbidden)';
  if (fx.expect.some(([x, y]) => r.mv[0] === x && r.mv[1] === y)) {
    if (fx.lossBand && !(r.score >= LOSS_BAND_LO && r.score <= LOSS_BAND_HI)) return 'FAIL(not in loss band)';
    return 'MATCH';
  }
  return 'DIFF';
}

setTimeout(() => {
  console.log(`=== fixtures replay @ budget ${BUDGET_MS}ms (hard) ===`);
  let mismatch = 0;
  for (const fx of FIXTURES) {
    const r = runFixture(fx);
    const v = verdict(fx, r);
    if (v !== 'MATCH') mismatch += 1;
    console.log(
      `${v.padEnd(16)} ${fx.tag.padEnd(13)} move=(${r && r.mv ? r.mv.join(',') : '--'})` +
      ` score=${r ? r.score : '--'} depth=${r ? r.depth : '--'} nodes=${r ? r.nodes : '--'} ms=${r ? r.ms : '--'}  [${fx.note}]`
    );
  }
  console.log(`=== done: ${FIXTURES.length - mismatch}/${FIXTURES.length} match ===`);
}, 500);