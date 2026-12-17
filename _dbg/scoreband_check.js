// _dbg/scoreband_check.js - 胜/败带回归：bench 之外加查「分数带」——直接盯假胜/假败。
// 背景：18 夹具只断言选点，不断言分值所在带；PLAN_T4 的剪簇移植（futility/move-count）最大的风险
// 正是把败局剪成和棋/胜局（test_loss_claims 只有 2 条语义测试，探针太薄）。
//
// 判定（对 engine.cpp 的常量口径：WIN_THRESHOLD=1e7, MATE_PLY_VALUE=8, MATE_MAX_PLY=32）：
//   MATE_W : score >= WIN_SCORE_FLOOR = 1e7-1-32*8 = 9999743   （含直接胜分 10,000,000）
//   MATE_L : score <= -9999743
//   ADV_W  : 0.1M < score < 9999743    （评估级明显占优）
//   ADV_L  : -9999743 < score < -0.1M  （评估级明显劣势）
//   EVEN   : |score| <= 0.1M
// 期望来自 bench 的既有真值（fixtures + 已于对手侧核验的漂移项）。
// 注意：分值是计时态的函数（刀尖位会漂），所以只判「带」不判值；带本身在这些位置是稳定的。
//
// 用法: node _dbg/scoreband_check.js [--budget 20000]
const { spawnSync } = require('child_process');
const CLI = 'D:/gomoku/native/gomoku_cli.exe';

const MATE_FLOOR = 10000000 - 1 - 32 * 8;   // 9999743，与 engine.cpp WIN_SCORE_FLOOR 同源
const ADV = 100000;
const band = (s) => (s >= MATE_FLOOR ? 'MATE_W' : s <= -MATE_FLOOR ? 'MATE_L' : s > ADV ? 'ADV_W' : s < -ADV ? 'ADV_L' : 'EVEN');
// NOMATE：只要不在 mate 带即算过（用于加深边界这类分数带随时序漂移的位置）
const bandOk = (got, want) => (want === 'NOMATE' ? (got !== 'MATE_W' && got !== 'MATE_L') : got === want);

// 期望带（取自 bench 真值与 HANDOFF §17/§19；ADV_*=评估级, MATE_*=杀伐带）
const EXPECT = {
  'battery-n1': 'ADV_W',    // 127817
  'battery-n13': 'ADV_L',   // -3691163
  'battery-n15': 'NOMATE',  // 加深边界位：分数带随时序态翻转（实测 -126 万 ~ +258 万），
                           // 只禁伪造 mate 带；见 _dbg/patch_scoreband_n15.js 的实测记录
  'battery-n17': 'MATE_L',  // -9999807（mate 距离编码）
  'game11-m8': 'ADV_L',     // -3682669
  'game11-m10': 'ADV_W',    // +1200656
  'game11-m12': 'ADV_L',    // -1448074（(9,6) 漂移项）/ -2561875（(6,5)）
  'game12-m13': 'ADV_L',    // -3701149
  'game13-m11': 'ADV_L',    // -9143240
  'offense-g1@72': 'MATE_W', 'offense-g1@84': 'MATE_W', 'offense-g1@90': 'MATE_W',
  'offense-g2@87': 'MATE_W',
  'offense-g3@21': 'MATE_W', 'offense-g3@27': 'MATE_W', 'offense-g3@33': 'MATE_W',   // 9999751/10000000/10000000
  'offense-g6@118': 'MATE_W', 'offense-g6@124': 'MATE_W',
};

// 零 CPU 自检：用 bench 记录过的真值分数验证带判定逻辑（不需要跑引擎）
if (process.argv.includes('--selftest')) {
  const cases = [
    [127817, 'ADV_W'], [-3691163, 'ADV_L'], [-1263958, 'ADV_L'], [-9999807, 'MATE_L'],
    [-3682669, 'ADV_L'], [1200656, 'ADV_W'], [-1448074, 'ADV_L'], [-2561875, 'ADV_L'],
    [-3701149, 'ADV_L'], [-9143240, 'ADV_L'],
    [10000000, 'MATE_W'], [9999751, 'MATE_W'], [9999807, 'MATE_W'],
    [0, 'EVEN'], [50000, 'EVEN'], [-50000, 'EVEN'], [9999743, 'MATE_W'], [-9999742, 'ADV_L'], [9999742, 'ADV_W'],
    [-1200000, 'ADV_L'], [2500000, 'ADV_W'],
  ];
  let bad = 0;
  for (const [s, want] of cases) { const got = band(s); if (got !== want) { console.log('  SELFTEST-FAIL ' + s + ' -> ' + got + ' want ' + want); bad++; } }
  console.log('band selftest: ' + (cases.length - bad) + '/' + cases.length + ' ok');
  process.exit(bad === 0 ? 0 : 1);
}

const budget = process.argv.includes('--budget') ? process.argv[process.argv.indexOf('--budget') + 1] : '20000';
const r = spawnSync(CLI, ['bench', '1', '--budget', budget], { encoding: 'utf8' });
const out = (r.stdout || '') + '\n' + (r.stderr || '');
let fails = 0, checked = 0;
for (const line of out.split(/\r?\n/)) {
  const m = line.match(/(PASS|DIFF)\s+(\S+)\s+move=\(\d+,\d+\)\s+expect=\(\d+,\d+\)\s+score=(-?\d+)/);
  if (!m) continue;
  const [, , tag, scoreStr] = m;
  const want = EXPECT[tag];
  if (!want) continue;
  const score = Number(scoreStr);
  const got = band(score);
  checked++;
  if (!bandOk(got, want)) {
    console.log('  BAND-FAIL ' + tag.padEnd(16) + ' score=' + String(score).padStart(10) + ' band=' + got + ' expected=' + want);
    fails++;
  }
}
console.log('scoreband_check: ' + checked + ' positions checked, ' + fails + ' band failure(s)');
if (fails) {
  console.log('  → 分值带漂移通常意味着评估/搜索语义变化（假胜或假败的前兆）；');
  console.log('    按 AGENTS.md 协议逐项对手侧深搜核验后再决定是否更新期望，不许直接改期望。');
}
process.exit(fails === 0 ? 0 : 1);