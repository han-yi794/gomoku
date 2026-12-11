// _dbg/mix_v5.js - 一次性：构造 v5 训练混合集（浅 + 800ms 中 + 3s 深×3 加权）
const fs = require('fs');
const nn = 'D:/gomoku/native/nnue/';

function dataLines(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
}

const shallow = dataLines(nn + 'dump_v2.txt');   // 12621 浅标签（300ms）
const mid = dataLines(nn + 'dump_v4.txt');       // 2927 中标签（800ms）
let deep;
try {
  deep = dataLines(nn + 'dump_v5.txt');          // 新采深标签（3s）
} catch (e) {
  console.error('dump_v5.txt not ready:', e.message);
  process.exit(1);
}
if (deep.length < 100) {
  console.error(`dump_v5.txt too small (${deep.length} lines) -- collection still running?`);
  process.exit(1);
}

const out = [...shallow, ...mid, ...deep, ...deep, ...deep];
fs.writeFileSync('D:/gomoku/_dbg/mix_v5.txt', out.join('\n') + '\n');
console.log(`mix_v5: shallow=${shallow.length} mid=${mid.length} deep=${deep.length}x3 total=${out.length}`);