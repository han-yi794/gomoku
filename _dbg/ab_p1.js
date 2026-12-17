// _dbg/ab_p1.js - P1（move-count 剪枝）vs 基线引擎 的同机 A/B：两个二进制轮流走子，换先、同时预算。
// 用法: node _dbg/ab_p1.js [--games N] [--budget MS]
//
// 设计（与 rapfi_match.js / ab20.js 一致的纪律）：
//   - 双方同一每手预算（--level 2 = HARD = 20s 档）；每手新进程（TT 不跨手，天然公平）
//   - 换先：第 i 局 P1 执黑 iff i%2==0
//   - 日志直写 JSONL（进程被杀也不丢）；结束时打印裁定
const { spawnSync } = require('child_process');
const fs = require('fs');

const args = process.argv.slice(2);
function arg(name, dflt) { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : dflt; }
const GAMES = arg('games', 20);
const BUDGET = arg('budget', 20000);
const BASE_CLI = 'D:/gomoku/_dbg/cli_baseline.exe';   // 无 P1（HEAD 的 engine.cpp 编出）
const P1_CLI = 'D:/gomoku/native/gomoku_cli.exe';     // 生产二进制（含 P1 变体 E）
const LOG = 'D:/gomoku/_dbg/ab_p1_run.jsonl';

for (const p of [BASE_CLI, P1_CLI]) if (!fs.existsSync(p)) { console.error('missing binary: ' + p); process.exit(1); }
const SIZE = 15;
const idx = (x, y) => y * SIZE + x;
function fiveInRow(b, x, y, c) {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1;
    for (let i = 1; i < 5; i++) { const nx = x + dx * i, ny = y + dy * i; if (nx < 0 || ny >= SIZE || ny < 0 || b[idx(nx, ny)] !== c) break; n++; }
    for (let i = 1; i < 5; i++) { const nx = x - dx * i, ny = y - dy * i; if (nx < 0 || ny >= SIZE || ny < 0 || b[idx(nx, ny)] !== c) break; n++; }
    if (n >= 5) return true;
  }
  return false;
}
function moveOf(cli, history) {
  const moves = history.map((m) => `${m.x},${m.y}`).join(' ');
  const r = spawnSync(cli, ['search', '--level', '2', '--budget', String(BUDGET), ...(moves ? moves.split(' ') : [])], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/move=\((\d+),(\d+)\) score=(-?\d+) depth=(\d+) nodes=(\d+) ms=(\d+)/);
  if (!m) throw new Error('parse failed from ' + cli + ': ' + out.slice(-200));
  return { x: Number(m[1]), y: Number(m[2]), score: Number(m[3]), depth: Number(m[4]), nodes: Number(m[5]), ms: Number(m[6]) };
}

const log = (o) => fs.appendFileSync(LOG, JSON.stringify(o) + '\n');
log({ type: 'start', at: new Date().toISOString(), games: GAMES, budget: BUDGET, base: BASE_CLI, p1: P1_CLI });

let baseWins = 0, p1Wins = 0, draws = 0;
for (let g = 0; g < GAMES; g++) {
  const p1IsBlack = g % 2 === 0;
  const board = new Array(SIZE * SIZE).fill(0);
  const history = [];
  let winner = 0;
  const t0 = Date.now();
  while (history.length < SIZE * SIZE) {
    const player = history.length % 2 === 0 ? 1 : 2;
    const useP1 = (player === 1) === p1IsBlack;
    const mv = moveOf(useP1 ? P1_CLI : BASE_CLI, history);
    if (board[idx(mv.x, mv.y)] !== 0) throw new Error('illegal move ' + JSON.stringify(mv) + ' in game ' + g);
    board[idx(mv.x, mv.y)] = player;
    history.push({ x: mv.x, y: mv.y, p: player, score: mv.score, depth: mv.depth, nodes: mv.nodes, ms: mv.ms });
    if (fiveInRow(board, mv.x, mv.y, player)) { winner = player; break; }
    if (board.every((v) => v !== 0)) break;
  }
  const p1Won = (winner === 1) === p1IsBlack && winner !== 0;
  const draw = winner === 0;
  if (draw) draws++; else if (p1Won) p1Wins++; else baseWins++;
  const rec = { type: 'game', game: g + 1, of: GAMES, p1Black: p1IsBlack, winner, winnerSide: winner === 0 ? 'draw' : (winner === 1 ? 'black' : 'white'), result: draw ? 'draw' : p1Won ? 'p1' : 'base', plies: history.length, ms: Date.now() - t0 };
  log(rec);
  console.log(`game ${g + 1}/${GAMES}: ${rec.winnerSide} wins (p1 black=${p1IsBlack ? 1 : 0}) -> ${rec.result} [${history.length} plies, ${Math.round(rec.ms / 1000)}s]`);
}
const summary = { type: 'final', at: new Date().toISOString(), base: baseWins, p1: p1Wins, draws, games: GAMES, p1Score: p1Wins + draws * 0.5, baseScore: baseWins + draws * 0.5 };
log(summary);
console.log(`[ab_p1] FINAL: base=${baseWins} p1=${p1Wins} draws=${draws} (of ${GAMES})  → p1 ${summary.p1Score.toFixed(1)} : ${summary.baseScore.toFixed(1)} base`);
process.exit(0);