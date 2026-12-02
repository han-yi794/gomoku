// _dbg/rapfi_consult.js - 单局面 Rapfi 裁判：YXBOARD 设局 + TURN 触发思考
// 用法: node _dbg/rapfi_consult.js <budgetMs> <x,y> <x,y> ...  （给出完整棋谱，最后一手为对方刚走的）
const { spawn } = require('child_process');
const budget = Number(process.argv[2] || 20000);
const moves = process.argv.slice(3).map((s) => s.split(',').map(Number));
const proc = spawn('D:/refs/rapfi/build1sse/pbrain-rapfi.exe', [], {
  cwd: 'D:/refs/rapfi/build1sse',
  env: { ...process.env, PATH: 'D:/mingw/mingw64/bin;' + (process.env.PATH || '') },
});
let out = '';
proc.stdout.on('data', (d) => { out += d.toString(); });
proc.on('exit', (c) => { out += `[exit ${c}]\n`; });
const step = (t, fn) => setTimeout(fn, t);
step(400, () => proc.stdin.write('START 15\n'));
step(1200, () => {
  proc.stdin.write('INFO rule 0\n');
  proc.stdin.write('INFO timeout_match 86400000\n');
  proc.stdin.write(`INFO timeout_turn ${budget}\n`);
  proc.stdin.write('INFO max_memory 268435456\n');
});
step(2000, () => {
  // YXBOARD：绝对色 1=黑 2=白，完整棋谱，DONE 结束（不自动思考）
  let cmd = 'YXBOARD\n';
  moves.forEach(([x, y], i) => { cmd += `${x},${y},${i % 2 === 0 ? 1 : 2}\n`; });
  cmd += 'DONE\n';
  proc.stdin.write(cmd);
});
step(2800, () => {
  // TURN：对方最后一手，触发 Rapfi（后手方）思考
  const last = moves[moves.length - 1];
  proc.stdin.write(`TURN ${last[0]},${last[1]}\n`);
});
step(2800 + budget + 12000, () => {
  proc.kill();
  console.log(`--- rapfi consult (${moves.length} plies, ${budget}ms) ---`);
  console.log(out.trim());
});