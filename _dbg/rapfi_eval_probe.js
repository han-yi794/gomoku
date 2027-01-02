// rapfi_eval_probe.js — 问 Rapfi 教师对指定局面的原始评估（Gomocup 协议）
// 用法: node _dbg/rapfi_eval_probe.js "7,7 6,6 ..." [预算ms]
const { spawn } = require('child_process');
const mvStr = process.argv[2] || '';
const BUDGET = Number(process.argv[3] || 1500);
const moves = mvStr.trim() ? mvStr.trim().split(/\s+/).map(s => s.split(',').map(Number)) : [];
const proc = spawn('D:/refs/rapfi/build1sse/pbrain-rapfi.exe', [], { stdio: ['pipe', 'pipe', 'pipe'] });
let buf = '';
proc.stdout.on('data', d => { buf += d.toString(); });
proc.stderr.on('data', d => { buf += d.toString(); });
proc.on('exit', c => { console.log(`[rapfi exited ${c}]`); });

setTimeout(() => {
  proc.stdin.write('START 15\nINFO rule 0\nINFO timeout_match 86400000\n');
  setTimeout(() => {
    let cmd = 'BOARD\n';
    moves.forEach(([x, y], i) => { cmd += `${x},${y},${i % 2 === 0 ? 1 : 2}\n`; });
    cmd += 'DONE\n';
    proc.stdin.write(`INFO timeout_turn ${BUDGET}\n`);
    proc.stdin.write(cmd);
    setTimeout(() => {
      const evs = [...buf.matchAll(/Eval\s+([+-]?(?:M)?\d+(?:\.\d+)?)/g)];
      const mv = buf.match(/^(\d+),(\d+)\s*$/m);
      console.log(`rapfi move: ${mv ? mv[0].trim() : 'none'}`);
      console.log(`rapfi evals: ${evs.length ? evs.map(e => e[1]).join(' -> ') : 'NONE'}`);
      if (evs.length) console.log(`mapped to label scale (x300): ${Math.round(Number(evs[evs.length - 1][1]) * 300)}`);
      try { proc.kill(); } catch (e) {}
      process.exit(0);
    }, BUDGET + 6000);
  }, 600);
}, 400);