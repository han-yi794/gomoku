// _dbg/rapfi_collect.js - Rapfi 自我对播 + 标签采集（正式 NNUE 蒸馏数据）
// 用法: node _dbg/rapfi_collect.js <worker名> <局数> <每手预算ms>
// 对局双方都由 Rapfi 走（强对局覆盖）；每手 = 一次 Rapfi 搜索（其 eval 即标签）
// + 一次本机 CLI feat（我方 62 特征）。输出 native/nnue/dump_rapfi_<worker>.txt。
// 注释行记录谱序；数据行 = label TAB 62特征。
const { spawn } = require('child_process');
const fs = require('fs');

const WORKER = process.argv[2] || 'w0';
const GAMES = Number(process.argv[3] || 10);
const BUDGET = Number(process.argv[4] || 800);
const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const OUT = `D:/gomoku/native/nnue/dump_rapfi_${WORKER}.txt`;
const SIZE = 15;
// Rapfi 可执行文件（本地路径；CI 由 nnue-collect 工作流的 sed 重定向到 runner 路径）
const RAPFI_DIR = 'D:/refs/rapfi/build1sse';
const RAPFI_EXE = 'D:/refs/rapfi/build1sse/pbrain-rapfi.exe';

let proc = null;
let buf = '';
let ebuf = '';
let waiter = null;
let hardKills = 0;
const HARD_MS = +(process.env.COLLECT_HARD_MS || 120 * 1000);   // 单 think 硬超时

function spawnRapfi() {
  proc = spawn(RAPFI_EXE, [], {
    cwd: RAPFI_DIR,
    env: { ...process.env, PATH: (process.env.PATH || '') },
  });
  proc.stdout.on('data', (d) => { buf += d.toString(); onBuf(); });
  proc.stderr.on('data', (d) => { ebuf += d.toString(); onBuf(); });
  proc.on('exit', (c) => {
    // 硬杀路径的退出是预期的；END 后的 code 0 也是正常退出
    if (c !== 0 && c !== null && hardKills === 0) {
      console.error(`[rapfi exited ${c}] stdout=${JSON.stringify(buf.slice(-200))} stderr=${JSON.stringify(ebuf.slice(-200))}`);
      process.exit(1);
    }
  });
  proc.stdin.write('START 15\nINFO rule 0\nINFO timeout_match 86400000\n');
}

function onBuf() {
  if (!waiter) return;
  const mv = buf.match(/^(\d+),(\d+)\s*$/m);
  if (mv) {
    const evs = [...buf.matchAll(/Eval\s+([+-]?(?:M)?\d+(?:\.\d+)?)/g)];
    const w = waiter; waiter = null;
    w({ move: [Number(mv[1]), Number(mv[2])], eval: evs.length ? evs[evs.length - 1][1] : null });
    buf = '';
  }
}

// think：软超时（budget+25s）之外再挂硬超时。软超时救不了事件环阻塞型死寂，
// 硬超时直接杀进程重生——该局面由调用方重试（进程重生后棋盘状态由 BOARD 重建）。
function rapfiThink(cmd, softMs) {
  return new Promise((resolve, reject) => {
    buf = ''; ebuf = '';
    waiter = resolve;
    proc.stdin.write(`INFO timeout_turn ${BUDGET}\n`);
    proc.stdin.write(cmd);
    const soft = setTimeout(() => {
      if (!waiter) return;
      // 2027-01-02: 进程死亡检测——rapfi 中途崩溃（exitCode 非空/已 killed）时，
      // 软超时重试会对着死进程无限循环（local9 game1 僵 4h：心跳活着、线数冻结、
      // pbrain-rapfi 进程消失）。死亡走 hardKilled 契约 = 杀掉重生 + BOARD 重建重试。
      if (proc.exitCode !== null || proc.killed) {
        waiter = null;
        clearTimeout(soft);
        hardKills++;
        console.error(`  ${WORKER}: rapfi died (exit=${proc.exitCode}) - respawning`);
        try { proc.kill(); } catch (e) {}
        resolve({ hardKilled: true });
        setTimeout(spawnRapfi, 1500);
        return;
      }
      waiter = null;
      reject(new Error('rapfi soft timeout: ' + buf.slice(-120)));
    }, softMs);
    setTimeout(() => {
      if (!waiter) { clearTimeout(soft); return; }
      console.error(`  ${WORKER}: hard-kill after ${Math.round(HARD_MS / 1000)}s silence - respawning`);
      waiter = null;
      hardKills++;
      try { proc.kill(); } catch (e) {}
      clearTimeout(soft);
      resolve({ hardKilled: true });
      setTimeout(spawnRapfi, 1500);
    }, HARD_MS);
  });
}
function mapLabel(v) {
  const mate = v.match(/^([+-]?)M(\d+)$/);
  if (mate) { const k = Number(mate[2]); return (mate[1] === '-' ? -1 : 1) * (9999999 - k * 8); }
  const x = Number(v);
  if (Number.isFinite(x)) return x * 300;
  return null;
}
// 2027-01-02: execSync → spawn 直调。execSync 的 timeout 在 Windows 上杀的是
// cmd.exe 外壳，孙进程 gomoku_cli.exe 继承 stdout 管道不退出 → 管道读永久阻塞 →
// 事件环冻结 → 所有 setTimeout（120s 硬杀/45min 局上限/心跳）全部停摆——白天
// local4 批第一局僵 8 小时的根因（pid 11248 从 09:17 僵到强杀）。spawn 直调无
// 外壳，超时 child.kill() = TerminateProcess 真杀；参数逐个传无引号问题。
function ourFeats(history) {
  return new Promise((resolve, reject) => {
    const args = ['feat', ...history.map(([x, y]) => `${x},${y}`)];
    const child = spawn(CLI, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const t = setTimeout(() => {
      try { child.kill(); } catch (e) {}
      setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} }, 500);
      reject(new Error('feat hard timeout 60s'));
    }, 60000);
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.on('error', (e) => { clearTimeout(t); reject(e); });
    child.on('exit', () => {
      clearTimeout(t);
      const m = out.match(/feat:(.*)/);
      if (m) resolve(m[1].trim());
      else reject(new Error('feat parse failed: ' + out.slice(-80)));
    });
  });
}
function fiveRow(board, x, y, c) {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1;
    for (let i = 1; i < 5; i++) { const nx = x + dx * i, ny = y + dy * i; if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || board[ny * SIZE + nx] !== c) break; n++; }
    for (let i = 1; i < 5; i++) { const nx = x - dx * i, ny = y - dy * i; if (nx < 0 || ny < 0 || ny >= SIZE || nx >= SIZE || board[ny * SIZE + nx] !== c) break; n++; }
    if (n >= 5) return true;
  }
  return false;
}

async function main() {
  await new Promise((r) => setTimeout(r, 400));
  spawnRapfi();
  await new Promise((r) => setTimeout(r, 800));

  // 2026-12-11: timeout-safe writes. run #2 lost 5.5h of work to the job timeout
// because everything sat in the write-stream buffer and the commit only ran at
// the very end. Now every label lands on disk immediately (appendFileSync) and
// CI checkpoints (commit+push, rebase-retry) every 5 games - a timeout costs at
// most the current game. The file opens with flags 'a' (cumulative across runs).
let totalLines = 0, games = 0;
const rng = require('crypto');
// 2026-12-14: 心跳——run 52453713205 在 ply 220 后静默挂死 5.5h（软/硬超时都没触发
// = 事件循环被同步阻塞），死批日志里看不出挂在哪。每 5 分钟打一行心跳（局/手/已产
// 标签），死批日志就能精确定位挂点（哪个 ply、哪个调用之后）。
setInterval(() => {
  console.log(`  ${WORKER}: heartbeat ${Math.round((Date.now() - T0) / 60000)}min, game ${games + 1}, lines=${totalLines}`);
}, 5 * 60 * 1000).unref();

function checkpointCommit() {
  if (process.env.GITHUB_ACTIONS !== 'true') return;   // 只在 CI  checkpoint，本地跑不动 git
  // 身份必须内联：工作流的 git config 在后面的步骤里，采集步骤内执行 git 会
  // "Author identity unknown" 抛错——2026-12-11 首跑因此全程静默无 checkpoint。
  const git = (args) => execSync(`git -c user.name='nnue-ci[bot]' -c user.email='nnue-ci@users.noreply.github.com' ${args}`, { stdio: 'ignore' });
  // 2026-12-12 血泪：run 49006279861 三个 worker 各写了 ~100 行标签，但 artifact 里
  // 全是旧版——checkpoint 的 `git pull --rebase` 在冲突/失败时把工作区文件回退成远端
  // 版本，采集成果被自己的 git 操作毁掉（比推送失败更严重）。对策：**git 之前先备份、
  // git 之后无条件还原**，artifact 永远携带真实标签；rebase 失败立即 abort。
  const BAK = OUT + '.ckpt.bak';
  try { fs.copyFileSync(OUT, BAK); } catch (e) { /* 首局前文件可能不存在 */ }
  try {
    git(`add -f "${OUT}"`);
    git(`commit -m "ci: rapfi checkpoint w=${WORKER} games=${games}"`);
    for (let i = 0; i < 3; i++) {
      try {
        execSync('git pull --rebase -q origin HEAD', { stdio: 'ignore' });
        // 标签永远回研究分支：从任何 ref 点火（含 main 的并行批次）都推 handoff/nnue-v7，
        // 不随 GITHUB_REF_NAME 漂移（避免污染 main 发布树）
        execSync('git push -q origin HEAD:handoff/nnue-v7', { stdio: 'ignore' });
        console.log(`  ${WORKER}: checkpoint pushed (games=${games}, lines=${totalLines})`);
        return;
      } catch (e) {
        try { execSync('git rebase --abort', { stdio: 'ignore' }); } catch (e2) { /* 无 rebase 在进行 */ }
        if (i === 2) console.log(`  ${WORKER}: push attempt ${i + 1} failed: ${(e.stderr ? String(e.stderr).split('\n')[0] : e.message.split('\n')[0])}`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);   // 同步退避 3s（非 async 上下文）
      }
    }
    console.log(`  ${WORKER}: checkpoint push failed after retries (artifact still carries the labels)`);
  } catch (e) {
    const detail = (e.stderr ? String(e.stderr).split('\n').slice(0, 3).join(' | ') : e.message.split('\n')[0]);
    console.log(`  ${WORKER}: checkpoint commit failed: ${detail}`);
  } finally {
    // 无论 git 成败，还原真实标签文件（防 rebase 回退毁了 artifact）
    try { fs.copyFileSync(BAK, OUT); } catch (e) { /* 无备份 */ }
  }
}
  // 2026-12-12: 墙钟自限——慢 runner 上 3 局 × 1500ms 可能跑满 330 分钟仍不完，
  // 到点被 GitHub 割断 = 全丢（今天阵亡 3 个 worker）。到 cap 不再开新局（但必打完
  // 当前局并干净退出，让 artifact 上传）。CI job 上限 330 分钟 → 留 130 分钟余量。
  const T0 = Date.now();
  const CAP_MS = +(process.env.COLLECT_CAP_MS || 200 * 60 * 1000);   // T0 必须先于心跳引用
  for (let g = 0; g < GAMES; g++) {
    if (games >= 1 && Date.now() - T0 > CAP_MS) {
      console.log(`  ${WORKER}: wall-clock cap reached after ${games} games (${Math.round((Date.now() - T0) / 60000)}min) - stopping cleanly`);
      break;
    }
    const board = new Array(SIZE * SIZE).fill(0);
    const history = [];
    // 随机开局前缀（3-5 手）：打破 Rapfi 确定性——否则每局同形、看门狗重启后
    // 重放的还是同一批局面（实测去重率 5:1）。前缀局面不标标签。
    const prefixLen = 3 + (rng.randomInt(3));
    for (let pi = 0; pi < prefixLen; pi++) {
      const cells = [];
      for (let y = 4; y <= 10; y++) for (let x = 4; x <= 10; x++) {
        if (board[y * SIZE + x] !== 0) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && board[ny * SIZE + nx] !== 0) near = true;
        }
        if (near || pi === 0) cells.push([x, y]);
      }
      const c = cells[rng.randomInt(cells.length)];
      history.push(c);
      board[c[1] * SIZE + c[0]] = pi % 2 === 0 ? 1 : 2;
    }
    let result = null;
    let guard = 0;
    // 2026-12-12: 单局时间上限——极慢 runner 上一局满盘 1500ms 都跑不完（schedule run
    // 49061497188 三个 worker 全在 330 分钟内没下完第 1 局、零产出）。到点中断本局：
    // 标签是逐 ply appendFileSync 落盘的，中断也保留已采集部分，artifact 不再是空的。
    const GAME_T0 = Date.now();
    const GAME_CAP_MS = +(process.env.GAME_CAP_MS || 45 * 60 * 1000);
    while (!result && guard++ < 250) {
      if (Date.now() - GAME_T0 > GAME_CAP_MS) {
        console.log(`  ${WORKER}: game ${g + 1} exceeded ${Math.round(GAME_CAP_MS / 60000)}min at ply ${history.length} - keeping partial labels and stopping`);
        result = 0;   // 中断本局（非终局）：保留已写标签
        break;
      }
      const color = history.length % 2 === 0 ? 1 : 2;
      // 全量 BOARD 设局（单进程自我对播不能靠 TURN——那会把己方着法回发成非法坐标）
      let cmd = 'BOARD\n';
      for (const [x, y] of history) cmd += `${x},${y},${history.indexOf([x, y]) % 2 === 0 ? 1 : 2}\n`;
      // 上面 indexOf 对重复元素不稳——直接按序生成
      cmd = 'BOARD\n';
      history.forEach(([x, y], i) => { cmd += `${x},${y},${i % 2 === 0 ? 1 : 2}\n`; });
      cmd += 'DONE\n';
      const r = await rapfiThink(cmd, BUDGET + 25000);
      if (r.hardKilled) {
        if (hardKills >= 3) { console.log(`  ${WORKER}: 3 hard-kills - abandoning game ${g + 1} at ply ${history.length} (partial labels kept)`); result = 0; break; }
        continue;   // 新进程重试同一 BOARD
      }
      // 标签：该局面（行棋方视角）的 Rapfi 评估
      const label = r.eval !== null ? mapLabel(r.eval) : null;
      if (label !== null) {
        try {
          const feats = await ourFeats(history);
          fs.appendFileSync(OUT, `${label}\t${feats.split(/\s+/).join(' ')}\n`);
          totalLines++;
        } catch (e) { /* feat 失败跳过该手 */ }
      }
      history.push(r.move);
      board[r.move[1] * SIZE + r.move[0]] = color;
      if (fiveRow(board, r.move[0], r.move[1], color)) result = color;
      if (history.length % 20 === 0) console.log(`  ${WORKER} game ${g + 1}: ply ${history.length}, lines=${totalLines}`);
    }
    games++;
    // 2026-12-12: 5 局间隔在慢 runner 上等于没有（run 48881038397 的 b/c 跑 5.75h
    // 没到第 5 局，全丢）。改每 2 局 + 尾巴必落——慢机上也能留住成果。
    if (games % 2 === 0) console.log(`  ${WORKER}: ${games}/${GAMES} games, lines=${totalLines}`);
    if (games % 2 === 0) checkpointCommit();
    else if (games === GAMES) checkpointCommit();   // 奇数局数的尾巴
  }
  if (GAMES % 2 === 1) checkpointCommit();   // 奇数总量的最后一局
  proc.stdin.write('END\n');
  setTimeout(() => proc.kill(), 500);
  console.log(`=== collect ${WORKER}: games=${games} lines=${totalLines} -> ${OUT} ===`);
}
main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });