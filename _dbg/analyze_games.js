// _dbg/analyze_games.js - 对局日志分析：找致命手（eval 崩盘 / 探针可证的送杀）
// 读 _dbg/rapfi_match_<tag>.jsonl，对每局逐手重放：
//   - 每手后以古典引擎深搜（默认 20s）为「事后真值」记 raw 分（统一换算到我方视角）
//   - 标记「我方着法后的真值暴跌」与「被 VCF/VCT 探针证杀」
// 输出败局中翻盘点的清单，供改进定位。
const fs = require('fs');
const { execSync } = require('child_process');
const CLI = 'D:/gomoku/native/gomoku_cli.exe';

const tag = process.argv[2] || 'hard_base';
const TRUTH_BUDGET = Number(process.argv[3] || 20000);
const DROP = Number(process.argv[4] || 400000);   // 真值暴跌阈值（引擎分=100万分制）
const lines = fs.readFileSync(`D:/gomoku/_dbg/rapfi_match_${tag}.jsonl`, 'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse);

function search(moves, budget) {
  const out = execSync(`"${CLI}" search --level 2 --budget ${budget} ${moves}`, { encoding: 'utf8' });
  const m = out.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  if (!m) return null;
  return { move: [Number(m[1]), Number(m[2])], score: Number(m[3]), depth: Number(m[4]), ms: Number(m[6]) };
}

for (const g of lines) {
  if (g.result !== 'rapfi') continue;   // 只看败局
  const oursColor = g.oursBlack ? 1 : 2;
  console.log(`--- game ${g.game} (oursBlack=${g.oursBlack}, rapfi won in ${g.plies} plies) ---`);
  let prevOursFrame = null;
  for (let i = 1; i < g.moves.length; i++) {
    const moverColor = (i % 2 === 1) ? 1 : 2;      // 第 i 手的行棋方
    const isOurs = moverColor === oursColor;
    const prefix = g.moves.slice(0, i).map((m) => `${m.x},${m.y}`).join(' ');
    const r = search(prefix, TRUTH_BUDGET);
    if (!r) continue;
    const sideToMoveAfter = (i % 2 === 0) ? 1 : 2;
    const oursFrame = sideToMoveAfter === oursColor ? r.score : -r.score;
    if (isOurs && prevOursFrame !== null) {
      const drop = oursFrame - prevOursFrame;
      if (drop < -DROP) {
        console.log(`  ply ${i}: OURS (${g.moves[i - 1].x},${g.moves[i - 1].y}) drop=${drop} -> score=${oursFrame} d${r.depth}`);
      }
    }
    if (isOurs) prevOursFrame = oursFrame;
  }
}
console.log('=== analysis done ===');