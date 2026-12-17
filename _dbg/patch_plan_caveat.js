// _dbg/patch_plan_caveat.js - PLAN_T4 §7 补 n15 时序不稳定性的 caveat（F5/G 的假胜证据强度修正）
const fs = require('fs');
const p = 'D:/gomoku/PLAN_T4.md';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('n15 时序不稳定性')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const add = [
  '- **证据强度修正（同日稍后）**：n15 处于「加深边界」（20s 只到 depth 12/13，完整败局要 25-30s），',
  '  **分数带本身随时序态翻转**——同一基线二进制实测既可以 4/4 次 -126.4 万，也在另一轮给出 +258 万。',
  '  故 F5/G 的「n15 假胜」单条证据**弱于原文所述**（窗口内 3/3 确定性成立，但基线自己也会翻）。',
  '  **P1 的否决主证据是变体 E 的确定性战术失败**（EASY 档 10/10 走空强制挡点、真值核验两评估器',
  '  不一致），n15 只是辅证。`_dbg/scoreband_check.js` 已把 n15 降级为 NOMATE（只禁伪造 mate 带）。',
  '',
].join(NL);
const anchor = '- **根因**：本引擎把「输得多慢」编进分值';
if (!s.includes(anchor)) throw new Error('anchor missing');
s = s.replace(anchor, add + anchor);
fs.writeFileSync(p, s);
console.log('PLAN_T4 §7: n15 timing-instability caveat added');