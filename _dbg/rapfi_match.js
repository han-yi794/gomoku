// _dbg/rapfi_match.js - 本机古典引擎 vs Rapfi（外部参照）对局 harness
// 用法: node _dbg/rapfi_match.js [--games N] [--budget MS] [--tag NAME]
// 引擎: D:\refs\rapfi\build1sse\pbrain-rapfi.exe（单线程 + SSE 构建；AVX2/BMI2 在
//       winlibs g++ 下搜索崩溃——mix10nnue 内核错误码生成。classical 模型 model220723）
// 公平性约定:
//   - 双方同一每手预算: 本机 --level 2 --budget MS; Rapfi INFO timeout_turn MS
//   - 双方 TT 都不跨手保留: 本机每手新进程(天然); Rapfi 每手前 YXHASHCLEAR
//   - 规则: freestyle (INFO rule 0); 棋盘 15
//   - 换先: 第 i 局本机执黑 iff i%2==0
//   - 交互流: Rapfi 执黑用 BEGIN，之后每手 TURN x,y（BOARD 命令在此构建必崩，勿用）
const { spawn } = require('child_process');
const { execSync } = require('child_process');
const fs = require('fs');

const args = process.argv.slice(2);
function arg(name, dflt) { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : dflt; }
function argS(name, dflt) { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; }

const GAMES = arg('games', 8);
const BUDGET = arg('budget', 15000);
const TAG = argS('tag', 'baseline');
const NNUE_BIN = argS('nnue', '');   // 可选：NNUE 权重路径（空 = 古典路径）
const CLI = 'D:/gomoku/native/gomoku_cli.exe';
const RAPFI = 'D:/refs/rapfi/build1sse/pbrain-rapfi.exe';
const RAPFI_CWD = 'D:/refs/rapfi/build1sse';
const LOG = `D:/gomoku/_dbg/rapfi_match_${TAG}.jsonl`;

const SIZE = 15;
function idx(x, y) { return y * SIZE + x; }
function fiveInRow(b, x, y, c) {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1;
    for (let i = 1; i < 5; i++) { const nx = x + dx * i, ny = y + dy * i; if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || b[idx(nx, ny)] !== c) break; n++; }
    for (let i = 1; i < 5; i++) { const nx = x - dx * i, ny = y - dy * i; if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || b[idx(nx, ny)] !== c) break; n++; }
    if (n >= 5) return true;
  }
  return false;
}
function boardFull(b) { return b.every((v) => v !== 0); }

function ourMove(history) {
  const moves = history.map((m) => `${m.x},${m.y}`).join(' ');
  const nnueFlag = NNUE_BIN ? `--nnue "${NNUE_BIN}" ` : '';
  const out = execSync(`"${CLI}" search --level 2 --budget ${BUDGET} ${nnueFlag}${moves}`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const m = out.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  if (!m) throw new Error('our engine parse failed: ' + out);
  return { x: Number(m[1]), y: Number(m[2]), score: Number(m[3]), depth: Number(m[4]), ms: Number(m[6]) };
}

let rapfiBuf = '';
function waitForRapfi(proc, re, timeoutMs) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { cleanup(); reject(new Error('rapfi timeout; buf=' + JSON.stringify(rapfiBuf.slice(-300)))); }, timeoutMs);
    function onData(d) {
      rapfiBuf += d.toString();
      const m = rapfiBuf.match(re);
      if (m) { cleanup(); resolve(m); }
    }
    function onExit(c) { cleanup(); reject(new Error('rapfi exited ' + c + ' buf=' + JSON.stringify(rapfiBuf.slice(-300)))); }
    function cleanup() { clearTimeout(t); proc.stdout.off('data', onData); proc.off('exit', onExit); }
    proc.stdout.on('data', onData);
    proc.once('exit', onExit);
  });
}

async function rapfiCommand(proc, cmd, timeoutMs) {
  proc.stdin.write('YXHASHCLEAR\n');
  rapfiBuf = '';
  proc.stdin.write(cmd);
  return waitForRapfi(proc, /^(\d+),(\d+)\s*$/m, timeoutMs);
}

async function main() {
  const proc = spawn(RAPFI, [], { cwd: RAPFI_CWD, env: { ...process.env, PATH: 'D:/mingw/mingw64/bin;' + (process.env.PATH || '') } });
  proc.on('exit', (c) => { if (c !== null && c !== 0) console.error('[rapfi exited]', c); });
  await new Promise((r) => setTimeout(r, 400));
  proc.stdin.write('START 15\n');
  proc.stdin.write('INFO rule 0\n');
  proc.stdin.write('INFO timeout_match 86400000\n');
  proc.stdin.write(`INFO timeout_turn ${BUDGET}\n`);
  proc.stdin.write('INFO max_memory 268435456\n');
  await new Promise((r) => setTimeout(r, 800));

  let oursWin = 0, rapfiWin = 0, draws = 0;
  for (let g = 0; g < GAMES; g++) {
    const oursBlack = g % 2 === 0;
    // 新局：RESTART 复位棋盘
    proc.stdin.write('RESTART\n');
    await new Promise((r) => setTimeout(r, 300));

    const board = new Array(SIZE * SIZE).fill(0);
    const history = [];
    let result = null;
    const oursColor = oursBlack ? 1 : 2;
    const rapfiColor = oursBlack ? 2 : 1;

    if (!oursBlack) {
      const m = await rapfiCommand(proc, 'BEGIN\n', BUDGET + 25000);
      const mv = { x: Number(m[1]), y: Number(m[2]), color: 1 };
      history.push(mv); board[idx(mv.x, mv.y)] = 1;
      if (fiveInRow(board, mv.x, mv.y, 1)) result = 'rapfi';
    }

    while (!result && !boardFull(board)) {
      const sideToMove = history.length % 2 === 0 ? 1 : 2;
      const oursTurn = sideToMove === oursColor;
      let mv;
      if (oursTurn) {
        mv = ourMove(history); mv.color = sideToMove;
      } else {
        const m = await rapfiCommand(proc, `TURN ${mv0(history[history.length - 1])}\n`, BUDGET + 25000);
        mv = { x: Number(m[1]), y: Number(m[2]), color: sideToMove };
      }
      if (history.some((h) => h.x === mv.x && h.y === mv.y)) { result = 'illegal-repeat'; break; }
      history.push(mv); board[idx(mv.x, mv.y)] = mv.color;
      if (fiveInRow(board, mv.x, mv.y, mv.color)) result = oursTurn ? 'ours' : 'rapfi';
      if (!result && boardFull(board)) result = 'draw';
    }
    if (result === 'ours') oursWin++;
    else if (result === 'rapfi') rapfiWin++;
    else draws++;
    fs.appendFileSync(LOG, JSON.stringify({ tag: TAG, game: g + 1, oursBlack, budget: BUDGET, result, plies: history.length, moves: history }) + '\n');
    console.log(`game ${g + 1}/${GAMES} (oursBlack=${oursBlack}): ${result} in ${history.length} plies`);
  }
  console.log(`=== match ${TAG} @${BUDGET}ms: ours=${oursWin} rapfi=${rapfiWin} draws=${draws} (of ${GAMES}) ===`);
  proc.stdin.write('END\n');
  setTimeout(() => proc.kill(), 500);
}
function mv0(m) { return `${m.x},${m.y}`; }
main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });