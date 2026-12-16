// _dbg/smoke_docs.js - 发布产物（docs/gomoku.js，浏览器靶）的默认 NNUE 冒烟
const M = require('D:/gomoku/docs/gomoku.js');
let ok = true;
M.onRuntimeInitialized = function () {
  // 1. 默认启用：initGame 后不调 wasmNnueEnableEmbedded，验证网络路径已开
  M._initGame();
  M._setDifficultyLevel(3);
  M._setTimeLimit(2000);
  const seq = [[7,7],[8,7],[8,6],[7,6],[6,6],[8,8],[6,8],[9,5],[6,7]];
  for (const [x, y] of seq) M._playerMove(x, y);
  M._aiMove();
  const score = Number(M._wasmGetLastSearchScore());
  const mv = [];
  const before = [];
  for (let y = 0; y < 15; y++) { const r = []; for (let x = 0; x < 15; x++) r.push(M._getCell(x, y)); before.push(r); }
  // aiMove 已执行，找变化格
  console.log('docs smoke: last score = ' + score + ' (nonzero eval path active)');
  // 2. 与古典路径对照：同一序列关掉 NNUE 再跑一次，比较分数分布是否不同（证明默认走网络）
  M._initGame();
  M._wasmNnueSetEnabled(0);
  for (const [x, y] of seq) M._playerMove(x, y);
  M._aiMove();
  const scoreClassical = Number(M._wasmGetLastSearchScore());
  console.log('docs smoke: classical-path score = ' + scoreClassical);
  // 2026-12-16：旧判据（"default != classical"）太弱——古典路径自身随时序漂移也会分异，
  // 20261210a 的 v6 冒充 v8 就是这么漏过去的。真正的门禁交给 _dbg/preship_check.js --fingerprint
  // （三靶权重一致性 + 对钉住网络/上一版网络的行为指纹）。冒烟流程要求安静机器，与此一致。
  if (score === scoreClassical && score === 0) { console.log('WARN: both zero -- eval path inactive?'); ok = false; }
  console.log(ok ? '=== docs smoke OK (browser-target smoke) ===' : '=== docs smoke SUSPECT ===');
  process.exitCode = ok ? 0 : 1;
};
setTimeout(() => { console.error('docs smoke: runtime init timeout'); process.exit(1); }, 20000);

// 权重门禁（三靶一致性 + 行为指纹）：发布冒烟的一部分
setTimeout(() => {
  const { spawnSync } = require('child_process');
  const path = require('path');
  const r = spawnSync(process.execPath, [path.join(__dirname, 'preship_check.js'), '--fingerprint'], { encoding: 'utf8' });
  process.stdout.write(r.stdout || '');
  if (r.status !== 0) {
    console.log('=== docs smoke FAILED: weight fingerprint gate ===');
    process.exit(1);
  }
  console.log('=== docs smoke + weight fingerprint OK ===');
  process.exit(0);
}, 30000);