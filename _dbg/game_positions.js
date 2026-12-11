// _dbg/game_positions.js - 全部 Rapfi 对局日志的全部局面（v9 标签深度实验的局面集）
const fs = require('fs');
const LOGS = ['rapfi_match_hard_base.jsonl', 'rapfi_match_b4fix.jsonl', 'rapfi_match_fused.jsonl',
  'rapfi_match_threat.jsonl', 'rapfi_match_v8.jsonl', 'rapfi_match_v8b4x.jsonl', 'rapfi_match_v8smoke.jsonl'];
const seen = new Set();
const norm = (arr) => arr.map((m) => [m.x, m.y]);
for (const log of LOGS) {
  const p = 'D:/gomoku/_dbg/' + log;
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const g = JSON.parse(line);
    for (let n = 4; n <= g.plies; n++) {
      const seq = norm(g.moves.slice(0, n));
      seen.add(seq.map((m) => `${m[0]},${m[1]}`).join(' '));
    }
  }
}
fs.writeFileSync('D:/gomoku/_dbg/game_positions.jsonl', [...seen].map((k) => JSON.stringify(k.split(' ').map((m) => m.split(',').map(Number)))).join('\n') + '\n');
console.log('game positions (all plies, 6 logs): ' + seen.size);