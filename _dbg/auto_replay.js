// auto_replay.js — 实战复盘自动化（2027-01-02）
// 用法: node _dbg/auto_replay.js <record.txt> [oracleBudgetMs]
// 输入 = 游戏导出记录（含 [深度N 节点M 用时Ss 评分X] 注释的格式）。
// 流程：解析 → 找引擎侧（带注释的一方）→ 按评分摆动选关键决策点 →
//       每点跑 60s Oracle（native/gomoku_cli.exe search）→ 真值阶梯报告。
// 输出: _dbg/replay_auto_<时间戳>.md + 控制台摘要。
const { execFileSync } = require('child_process');
const fs = require('fs');

const recPath = process.argv[2];
if (!recPath) { console.error('usage: node _dbg/auto_replay.js <record.txt> [budgetMs]'); process.exit(1); }
const BUDGET = Number(process.argv[3] || 60000);
const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const ORACLE_BUDGET = BUDGET;

const raw = fs.readFileSync(recPath, 'utf8');
const moves = [];   // {no, side, x, y, depth, nodes, ms, score}  score/depth = 引擎注释（仅引擎手有）
for (const line of raw.split(/\r?\n/)) {
  if (line.startsWith('——') || line.startsWith('=') || !line.trim()) continue;
  const m = line.match(/^(\d+)\.\s*(黑棋|白棋)\s+\S+\s+\(x:(\d+),\s*y:(\d+)\)(?:\s+\[深度(\d+)\s+节点(\d+)\s+用时([\d.]+)s\s+评分(-?\d+)\])?/);
  if (!m) continue;
  moves.push({
    no: +m[1], side: m[2], x: +m[3], y: +m[4],
    depth: m[5] ? +m[5] : null, nodes: m[6] ? +m[6] : null,
    ms: m[7] ? Math.round(parseFloat(m[7]) * 1000) : null, score: m[8] ? +m[8] : null,
  });
}
if (moves.length < 10) { console.error('parsed too few moves: ' + moves.length); process.exit(1); }
const engineSide = moves.find(v => v.score !== null).side;
const engineMoves = moves.filter(v => v.side === engineSide && v.score !== null);
console.log(`parsed ${moves.length} moves; engine = ${engineSide} (${engineMoves.length} annotated decisions)`);

// 关键决策点选择：评分摆动 |Δ| top4 + 首个 + 末个引擎决策，去重，上限 6
const idxs = engineMoves.map((_, i) => i);
const swings = [];
for (let i = 1; i < engineMoves.length; i++) {
  swings.push({ i, d: Math.abs(engineMoves[i].score - engineMoves[i - 1].score) });
}
swings.sort((a, b) => b.d - a.d);
const picked = new Set();
picked.add(0);
picked.add(engineMoves.length - 1);
for (const s of swings.slice(0, 4)) picked.add(s.i);
const sel = [...picked].sort((a, b) => a - b).slice(0, 6);

function oracle(mvList) {
  const args = ['search', '--budget', String(ORACLE_BUDGET), '--threads', '1', ...mvList.map(v => `${v.x},${v.y}`)];
  const out = execFileSync(CLI, args, { encoding: 'utf8', timeout: ORACLE_BUDGET * 6 + 60000 });
  const m = out.match(/move=\((-?\d+),(-?\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+)/);
  if (!m) throw new Error('oracle no move: ' + out.slice(0, 120));
  return { x: +m[1], y: +m[2], score: +m[3], depth: +m[4], nodes: +m[5] };
}

const rows = [];
for (const i of sel) {
  const em = engineMoves[i];
  const upto = moves.filter(v => v.no < em.no);   // 该引擎决策前的全部着法
  const gameScore = em.score, gameDepth = em.depth;
  let truth = null, err = null;
  try { truth = oracle(upto); } catch (e) { err = e.message; }
  rows.push({ no: em.no, gameScore, gameDepth, truth, err });
  console.log(`move ${em.no}: game=${gameScore} (d${gameDepth})  oracle=${truth ? truth.score + ' (d' + truth.depth + ', ' + truth.nodes + 'n)' : 'ERR ' + err}`);
}

// 报告
const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const outFile = `_dbg/replay_auto_${stamp}_${Math.floor(Date.now() / 1000) % 100000}.md`;
const lines = [];
lines.push(`# 自动复盘 ${stamp}（${moves.length} 手，引擎=${engineSide}，Oracle @${ORACLE_BUDGET / 1000}s）`);
lines.push('');
lines.push('| 引擎决策点 | 实战评分(深度) | 60s 真值(深度) | 偏差 |');
lines.push('|---|---|---|---|');
for (const r of rows) {
  if (r.err) { lines.push(`| 第${r.no}手 | ${r.gameScore} (d${r.gameDepth}) | ERR ${r.err} | — |`); continue; }
  const div = r.truth.score - r.gameScore;
  lines.push(`| 第${r.no}手 | ${r.gameScore} (d${r.gameDepth}) | ${r.truth.score} (d${r.truth.depth}, ${r.truth.nodes}n) | ${div > 0 ? '+' : ''}${div} |`);
}
lines.push('');
lines.push('偏差最大的决策点 = 评估盲区候选；配合 60s 选点判断是否转化/防守失败。');
fs.writeFileSync(outFile, lines.join('\n'));
console.log(`report -> ${outFile}`);
// 摘要：最大偏差
let worst = null;
for (const r of rows) {
  if (!r.truth) continue;
  const d = Math.abs(r.truth.score - r.gameScore);
  if (!worst || d > worst.d) worst = { no: r.no, d, gs: r.gameScore, ts: r.truth.score };
}
if (worst) console.log(`worst divergence: move ${worst.no}  |${worst.ts} - ${worst.gs}| = ${worst.d}`);
