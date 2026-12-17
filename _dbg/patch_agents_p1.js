// _dbg/patch_agents_p1.js - AGENTS.md 决策记录：P1（move-count 剪枝）负结果 + 此线关闭
const fs = require('fs');
const p = 'D:/gomoku/AGENTS.md';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('move-count 剪枝（P1）负结果')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const add = [
  '- **move-count 剪枝（P1）负结果与此线关闭（2026-12-17）**：Rapfi 的 futilityMoveCount',
  '  （(3+d^1.3)/2）移植到 negamax 走子循环，**深度量尺 82→93（+13.4%）收益真实**，但三个变体全部',
  '  撞红线后回退（E：EASY 档浅层崩塌 + 对手侧核验古典/v8 不一致；F5：n15 稳定假胜 +365 万 vs',
  '  基线 -126 万；G：仅剪「已判定优势」节点仍假胜 +150 万）。**根因：丢弃候选式剪枝伪造的正是',
  '  它自己的豁免条件（分值）**——本引擎把 mate 距离编进分值，安静手的 subtree 承载证败宽度，',
  '  剪掉后 hopeful 线的 refutation 消失、候选分数虚高，而「非败/优势」守卫依赖的恰是被伪造的分值。',
  '  → **move-count / trivial 这类丢弃式剪枝与本引擎不兼容，后续不要重试**；PLAN_T4 的 P2/P4',
  '  （razoring-with-VCF、LMR）理论上只剩「省搜索量不丢候选」一条路，且 P2 依赖静态评估、同样有',
  '  伪造分值的风险，动手前先读 PLAN_T4 §7。',
  '',
].join(NL);
const anchor = '## 发布流程（GitHub Pages）';
if (!s.includes(anchor)) throw new Error('anchor missing');
s = s.replace(anchor, add + NL + anchor);
fs.writeFileSync(p, s);
console.log('AGENTS.md: P1 negative result recorded');