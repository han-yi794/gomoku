// _dbg/label_critical.js - 关键位打标（进程级看门狗版）
// Rapfi 在个别局面会进入不顾 timeout_turn 的长搜索（实测 26s+ CPU 不止），node 的
// 定时器等不到事件环——直接杀进程重生，跳过该位。已标位置写 [_dbg/label_done.txt]
// 断点续跑。
const { spawn } = require('child_process');
const { execSync } = require('child_process');
const fs = require('fs');

const OUT = process.argv[2] || 'D:/gomoku/_dbg/dump_critical.txt';
const BUDGET = Number(process.argv[3] || 1500);
const HARD_KILL_MS = 12000;   // 单位置无响应即杀进程
const DONE = 'D:/gomoku/_dbg/label_done.txt';

const positions = fs.readFileSync('D:/gomoku/_dbg/critical_positions.jsonl', 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const doneSet = new Set(fs.existsSync(DONE) ? fs.readFileSync(DONE, 'utf8').split(/\r?\n/).filter(Boolean) : []);
const CLI = 'D:/gomoku/native/gomoku_cli.exe';

function mapLabel(v) {
  const mate = v.match(/^([+-]?)M(\d+)$/);
  if (mate) { const k = Number(mate[2]); return (mate[1] === '-' ? -1 : 1) * (9999999 - k * 8); }
  const x = Number(v);
  if (Number.isFinite(x)) return x * 300;
  return null;
}
function key(seq) { return seq.map((m) => `${m[0]},${m[1]}`).join(' '); }
function ourFeats(seq) {
  const out = execSync(`"${CLI}" feat ${key(seq)}`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const m = out.match(/feat:(.*)/);
  if (!m) throw new Error('feat parse failed');
  return m[1].trim();
}

let proc = null, buf = '', waiter = null, hardTimer = null;
function spawnRapfi() {
  proc = spawn('D:/refs/rapfi/build1sse/pbrain-rapfi.exe', [], {
    cwd: 'D:/refs/rapfi/build1sse',
    env: { ...process.env, PATH: 'D:/mingw/mingw64/bin;' + (process.env.PATH || '') },
  });
  proc.stdout.on('data', (d) => {
    buf += d.toString();
    if (!waiter) return;
    const mv = buf.match(/^(\d+),(\d+)\s*$/m);
    if (mv) {
      const evs = [...buf.matchAll(/Eval\s+([+-]?(?:M)?\d+(?:\.\d+)?)/g)];
      const w = waiter; waiter = null;
      if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
      w({ move: [Number(mv[1]), Number(mv[2])], eval: evs.length ? evs[evs.length - 1][1] : null });
      buf = '';
    }
  });
  proc.on('exit', () => { proc = null; });
}
function hardKill(reason) {
  if (proc) { try { proc.kill(); } catch (e) {} }
  if (waiter) { const w = waiter; waiter = null; if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; } w(null); }
  setTimeout(() => spawnRapfi(), 1000);
}

async function main() {
  const out = fs.createWriteStream(OUT, { flags: 'a' });
  spawnRapfi();
  await new Promise((r) => setTimeout(r, 600));
  proc.stdin.write('START 15\nINFO rule 0\nINFO timeout_match 86400000\n');
  await new Promise((r) => setTimeout(r, 900));

  let done = 0, failed = 0;
  for (let pi = 0; pi < positions.length; pi++) {
    const seq = positions[pi];
    const k = key(seq);
    if (doneSet.has(k)) continue;
    proc.stdin.write(`INFO timeout_turn ${BUDGET}\nYXHASHCLEAR\n`);
    let cmd = 'BOARD\n';
    seq.forEach(([x, y], i) => { cmd += `${x},${y},${i % 2 === 0 ? 1 : 2}\n`; });
    cmd += 'DONE\n';
    buf = '';
    const r = await new Promise((resolve, reject) => {
      waiter = resolve;
      proc.stdin.write(cmd);
      hardTimer = setTimeout(() => { hardKill('timeout'); }, HARD_KILL_MS);
    }).catch(() => null);
    if (!r || r.eval === null) { failed++; fs.appendFileSync(DONE, k + '\n'); continue; }
    const label = mapLabel(r.eval);
    if (label === null) { failed++; fs.appendFileSync(DONE, k + '\n'); continue; }
    try {
      out.write(`${label}\t${ourFeats(seq).split(/\s+/).join(' ')}\n`);
      done++;
    } catch (e) { failed++; }
    fs.appendFileSync(DONE, k + '\n');
    if (pi % 50 === 0) console.log(`  ${pi + 1}/${positions.length} done=${done} failed=${failed}`);
  }
  out.end();
  console.log(`=== labeled=${done} failed=${failed} -> ${OUT} ===`);
  process.exit(0);
}
main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });