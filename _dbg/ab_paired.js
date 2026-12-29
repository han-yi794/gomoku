// _dbg/ab_paired.js - 配对开局 A/B：每个开局黑白各下一次（颜色效应在配对内抵消）。
// 用法: node _dbg/ab_paired.js [--budget MS] [--pairs N] [--openings FILE]
//   BASE_CLI = native/gomoku_cli.exe（对照）
//   P1_CLI   = 被测二进制
// 记分：每局胜=1 和=0.5；配对内两局求和比较。日志 JSONL 直写（重启不丢已完成局）。
const { spawnSync } = require('child_process');
const fs = require('fs');

const args = process.argv.slice(2);
function arg(name, dflt) { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? (isNaN(Number(args[i + 1])) ? args[i + 1] : Number(args[i + 1])) : dflt; }
const PAIRS = arg('pairs', 10);
const BUDGET = arg('budget', 20000);
const OPENINGS_FILE = arg('openings', 'D:/gomoku/_dbg/paired_openings.txt');
const BASE_CLI = arg('base', 'D:/gomoku/native/gomoku_cli.exe');
const P1_CLI = arg('p1', 'D:/gomoku/_dbg/cli_s2f.exe');
const LOG = arg('log', 'D:/gomoku/_dbg/ab_paired_run.jsonl');

const openings = fs.readFileSync(OPENINGS_FILE, 'utf8').split(/\r?\n/)
  .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => l.split(/\s+/).map((m) => { const [x, y] = m.split(',').map(Number); return { x, y }; }));
if (openings.length < PAIRS) throw new Error('need ' + PAIRS + ' openings, have ' + openings.length);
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
log({ type: 'start', at: new Date().toISOString(), pairs: PAIRS, budget: BUDGET, base: BASE_CLI, p1: P1_CLI, openings: openings.length });

let p1Score = 0, baseScore = 0;
let done = 0;
outer:
for (let pi = 0; pi < PAIRS; pi++) {
  const opening = openings[pi % openings.length];
  for (let half = 0; half < 2; half++) {
    const p1IsBlack = half === 0;   // 第一局 p1 执黑，第二局换先
    const board = new Array(SIZE * SIZE).fill(0);
    const history = [];
    let winner = 0;
    const t0 = Date.now();
    for (const m of opening) {
      const player = history.length % 2 === 0 ? 1 : 2;
      board[idx(m.x, m.y)] = player;
      history.push({ x: m.x, y: m.y, p: player });
    }
    while (history.length < SIZE * SIZE) {
      const player = history.length % 2 === 0 ? 1 : 2;
      const useP1 = (player === 1) === p1IsBlack;
      const mv = moveOf(useP1 ? P1_CLI : BASE_CLI, history);
      if (board[idx(mv.x, mv.y)] !== 0) throw new Error('illegal move ' + JSON.stringify(mv) + ' pair ' + pi);
      board[idx(mv.x, mv.y)] = player;
      history.push({ x: mv.x, y: mv.y, p: player });
      if (fiveInRow(board, mv.x, mv.y, player)) { winner = player; break; }
      if (board.every((v) => v !== 0)) break;
    }
    const p1Won = (winner === 1) === p1IsBlack && winner !== 0;
    const draw = winner === 0;
    const s = draw ? 0.5 : (p1Won ? 1 : 0);
    p1Score += s; baseScore += 1 - s;
    done++;
    const rec = { type: 'game', pair: pi + 1, of: PAIRS, half, openingIdx: pi, p1Black: p1IsBlack, winner, result: draw ? 'draw' : p1Won ? 'p1' : 'base', plies: history.length, ms: Date.now() - t0, p1Score: +p1Score.toFixed(1), baseScore: +baseScore.toFixed(1) };
    log(rec);
    console.log(`pair ${pi + 1}/${PAIRS} half${half + 1}: ${rec.winnerSide} wins (p1 black=${p1IsBlack ? 1 : 0}) -> ${rec.result}   running: p1 ${p1Score.toFixed(1)} : ${baseScore.toFixed(1)} base [${history.length} plies, ${Math.round(rec.ms / 1000)}s]`);
  }
}
log({ type: 'final', at: new Date().toISOString(), pairs: PAIRS, base: +baseScore.toFixed(1), p1: +p1Score.toFixed(1) });
console.log(`[ab_paired] FINAL: p1 ${p1Score.toFixed(1)} : ${baseScore.toFixed(1)} base (of ${PAIRS} pairs / ${done} games)`);
process.exit(0);