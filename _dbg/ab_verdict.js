// _dbg/ab_verdict.js - A/B 裁定：解析 ab20_run.log，输出对局明细 / 颜色分布 / 趋势门判定
// 用法: node _dbg/ab_verdict.js [logfile]
const fs = require('fs');
const LOG = process.argv[2] || 'D:/gomoku/_dbg/ab20_run.log';
const t = fs.readFileSync(LOG, 'utf8');
const starts = [...t.matchAll(/A\/B run start (.*)/g)].map((m) => m[1]);
const games = [...t.matchAll(/game (\d+)\/(\d+): (white wins|black wins|draw) \(classical black=(\d)\)/g)];
const totals = [...t.matchAll(/match: classical=(-?\d+) nnue=(-?\d+) draws=(-?\d+) \(of (\d+)\)/g)];
console.log('run starts: ' + starts.join(' | '));
console.log('games logged: ' + games.length + ' (latest run: ' + (games.length ? games[games.length - 1][2] + '/' + games[games.length - 1][1] : '0') + ')');
if (!games.length) { console.log('no games yet'); process.exit(0); }
// 只统计最后一次 run 的局（从最后一个 start 之后）
const lastStart = t.lastIndexOf('A/B run start');
const gamesThisRun = [...t.slice(lastStart).matchAll(/game (\d+)\/(\d+): (white wins|black wins|draw) \(classical black=(\d)\)/g)];
let classical = 0, nnue = 0, draws = 0;
const byColor = { classicalBlack: { w: 0, l: 0, d: 0 }, classicalWhite: { w: 0, l: 0, d: 0 } };
for (const m of gamesThisRun) {
  const [, g, of, res, clBlack] = m;
  const clB = clBlack === '1';
  const winnerIsClassical = res === 'black wins' ? clB : res === 'white wins' ? !clB : null;
  const bucket = clB ? byColor.classicalBlack : byColor.classicalWhite;
  if (winnerIsClassical === null) { draws++; bucket.d++; }
  else if (winnerIsClassical) { classical++; bucket.w++; }
  else { nnue++; bucket.l++; }
}
console.log('\n--- this run: ' + gamesThisRun.length + ' games ---');
console.log('classical(v8 的对手)=' + classical + '  nnue(v8)=' + nnue + '  draws=' + draws);
console.log('as black  : v8 classical-side=' + byColor.classicalBlack.w + 'W ' + byColor.classicalBlack.l + 'L ' + byColor.classicalBlack.d + 'D');
console.log('as white  : v8 classical-side=' + byColor.classicalWhite.w + 'W ' + byColor.classicalWhite.l + 'L ' + byColor.classicalWhite.d + 'D');
// 趋势门（沿用 §14.1 的口径：v8 视角的胜+平不低于负，且两色不一边倒）
const v8Score = nnue + draws * 0.5;
const clScore = classical + draws * 0.5;
console.log('\nv8=' + v8Score.toFixed(1) + ' vs classical=' + clScore.toFixed(1) + ' (of ' + gamesThisRun.length + ')');
const balanced = Math.abs(byColor.classicalBlack.w - byColor.classicalBlack.l) <= 2 && Math.abs(byColor.classicalWhite.w - byColor.classicalWhite.l) <= 2;
if (totals.length) console.log('engine-reported totals: ' + totals[totals.length - 1][0]);
console.log('verdict-so-far: ' + (gamesThisRun.length < 20 ? 'INCOMPLETE (' + gamesThisRun.length + '/20)' : v8Score > clScore ? 'v8 ahead' : v8Score === clScore ? 'even' : 'classical ahead') + (balanced ? ' (color-balanced)' : ' (color skew: ' + JSON.stringify(byColor) + ')'));