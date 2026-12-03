// _dbg/rapfi_labels.js - Rapfi 教师标签采集（可行性探针/正式采集两用）
// 用法: node _dbg/rapfi_labels.js <输出文件> <预算ms/位置> [日志文件...]
// 输入棋谱来自 rapfi_match_*.jsonl（[标签, 前N手, 新, 旧] 的完整对局记录）；
// 每个局面：Rapfi BOARD 深搜（解析最后一条 Eval）+ 本机 CLI feat（62 维特征）。
// Rapfi Value 量纲：|v|<=6000 常规评估；|v|>=29500 为 mate（mate-distance 编码）。
const { spawn } = require('child_process');
const { execSync } = require('child_process');
const fs = require('fs');

const OUT = process.argv[2];
const BUDGET = Number(process.argv[3] || 1500);
const LOGS = process.argv.slice(4);
if (!OUT || LOGS.length === 0) { console.error('usage: node rapfi_labels.js <out> <budgetMs> <log...>'); process.exit(1); }
const CLI = 'D:/gomoku/native/gomoku_cli.exe';

// 收集所有（去重前）局面
const positions = [];
for (const log of LOGS) {
  for (const line of fs.readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const g = JSON.parse(line);
    const plies = g.plies;
    for (let n = 4; n <= plies; n++) {   // 从第 4 手起（开局太短无意义）
      positions.push(g.moves.slice(0, n));
    }
  }
}
console.log(`positions to label: ${positions.length}`);

// 去重（同一局面只标一次）
const seen = new Set();
const uniq = [];
for (const p of positions) {
  const key = p.map((m) => `${m.x},${m.y}`).join(' ');
  if (seen.has(key)) continue;
  seen.add(key);
  uniq.push(p);
}
console.log(`unique positions: ${uniq.length}`);

function rapfiEval(proc, buf, moves) {
  return new Promise((resolve, reject) => {
    let local = '';
    proc.stdin.write('YXHASHCLEAR\n');
    let cmd = 'BOARD\n';
    moves.forEach(([x, y], i) => { cmd += `${x},${y},${i % 2 === 0 ? 1 : 2}\n`; });
    cmd += 'DONE\n';
    proc.stdin.write(cmd);
    const timer = setTimeout(() => { cleanup(); reject(new Error('rapfi timeout: ' + local.slice(-200))); }, BUDGET + 25000);
    function onData(d) {
      local += d.toString();
      const mv = local.match(/^(\d+),(\d+)\s*$/m);
      if (mv) {
        // 取最后一条 Eval（多行 MESSAGE 里的最后一次报告）
        const evs = [...local.matchAll(/Eval\s+([+-]?(?:M)?\d+(?:\.\d+)?)/g)];
        if (evs.length === 0) { cleanup(); reject(new Error('no eval in: ' + local.slice(-200))); return; }
        cleanup();
        resolve(evs[evs.length - 1][1]);
      }
    }
    function onExit(c) { cleanup(); reject(new Error('rapfi exited ' + c)); }
    function cleanup() { clearTimeout(timer); proc.stdout.off('data', onData); proc.off('exit', onExit); }
    proc.stdout.on('data', onData);
    proc.once('exit', onExit);
  });
}

function ourFeats(moves) {
  const cmd = moves.map(([x, y]) => `${x},${y}`).join(' ');
  const out = execSync(`"${CLI}" feat ${cmd}`, { encoding: 'utf8' });
  const m = out.match(/feat:(.*)/);
  if (!m) throw new Error('feat parse failed: ' + out);
  return m[1].trim();
}

function mapLabel(v) {
  // Rapfi Value -> 我方量纲：mate 用 k*8 距离编码（与古典败带同口径，k 越大越晚死），
  // 常规评估 ±6000 -> ±180 万（保留 |mate|>|normal| 的全序）
  const mate = v.match(/^([+-]?)M(\d+)$/);
  if (mate) {
    const k = Number(mate[2]);
    const sign = mate[1] === '-' ? -1 : 1;
    return sign * (9999999 - k * 8);
  }
  const x = Number(v);
  if (Number.isFinite(x)) return x * 300;   // ±6000 -> ±180 万
  return null;
}

async function main() {
  const proc = spawn('D:/refs/rapfi/build1sse/pbrain-rapfi.exe', [], {
    cwd: 'D:/refs/rapfi/build1sse',
    env: { ...process.env, PATH: 'D:/mingw/mingw64/bin;' + (process.env.PATH || '') },
  });
  proc.on('exit', (c) => { if (c !== null && c !== 0) console.error('[rapfi exited]', c); });
  await new Promise((r) => setTimeout(r, 400));
  proc.stdin.write('START 15\n');
  proc.stdin.write('INFO rule 0\n');
  proc.stdin.write('INFO timeout_match 86400000\n');
  proc.stdin.write(`INFO timeout_turn ${BUDGET}\n`);
  proc.stdin.write('INFO max_memory 268435456\n');
  await new Promise((r) => setTimeout(r, 800));

  const out = fs.createWriteStream(OUT);
  let done = 0, failed = 0;
  for (const p of uniq) {
    const moves = p.map((m) => [m.x, m.y]);
    try {
      const ev = await rapfiEval(proc, null, moves);
      const label = mapLabel(ev);
      if (label === null) { failed++; continue; }
      const feats = ourFeats(moves);
      out.write(`${label}\t${feats.split(/\s+/).join(' ')}\n`);
      done++;
      if (done % 100 === 0) console.log(`  labeled ${done}/${uniq.length}`);
    } catch (e) {
      failed++;
      console.error(`  FAIL @ ply ${p.length}: ${e.message}`);
      if (failed > 20) { console.error('too many failures, aborting'); break; }
    }
  }
  out.end();
  proc.stdin.write('END\n');
  setTimeout(() => proc.kill(), 500);
  console.log(`=== done: labeled=${done} failed=${failed} -> ${OUT} ===`);
}
main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });