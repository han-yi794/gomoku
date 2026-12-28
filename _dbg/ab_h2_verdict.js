// _dbg/ab_h2_verdict.js - H2 A/B 裁定：累计多轮运行的对局（含被重启打断的），输出记分/颜色分布/每手均时
// 用法: node _dbg/ab_h2_verdict.js [logfile]
const fs = require('fs');
const LOG = process.argv[2] || 'D:/gomoku/_dbg/ab_p1_run.jsonl';
const lines = fs.readFileSync(LOG, 'utf8').split(/\r?\n/).filter(Boolean);
const recs = lines.map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
const games = recs.filter((r) => r.type === 'game');
const starts = recs.filter((r) => r.type === 'start');
const finals = recs.filter((r) => r.type === 'final');
console.log('runs: ' + starts.length + '   completed finals: ' + finals.length + '   game records: ' + games.length);
if (!games.length) { console.log('no games'); process.exit(0); }
let p1 = 0, base = 0, draw = 0;
const byColor = { p1Black: { w: 0, l: 0, d: 0 }, p1White: { w: 0, l: 0, d: 0 } };
const times = [];
const isP1Win = (g) => g.result === 'p1' || g.result === 's2';
for (const g of games) {
  if (g.result === 'draw') { draw++; } else if (isP1Win(g)) { p1++; } else { base++; }
  const b = (g.p1Black || g.s2Black) ? byColor.p1Black : byColor.p1White;
  if (g.result === 'draw') b.d++; else if (isP1Win(g)) b.w++; else b.l++;
  if (g.plies > 0) times.push({ g: g.game + (g.of ? '/' + g.of : ''), msPerPly: Math.round(g.ms / g.plies), plies: g.plies, res: g.result, p1Black: !!g.p1Black });
}
times.sort((a, b) => a.msPerPly - b.msPerPly);
const med = times.length % 2 ? times[(times.length - 1) / 2].msPerPly : Math.round((times[times.length / 2 - 1].msPerPly + times[times.length / 2].msPerPly) / 2);
const mean = Math.round(times.reduce((s, t) => s + t.msPerPly, 0) / times.length);
console.log('\n--- cumulative (all runs, ' + games.length + ' games) ---');
console.log('H2(p1) = ' + p1 + 'W  ' + base + 'L  ' + draw + 'D   ->  ' + (p1 + draw * 0.5).toFixed(1) + ' : ' + (base + draw * 0.5).toFixed(1));
console.log('H2 as black: ' + byColor.p1Black.w + 'W ' + byColor.p1Black.l + 'L ' + byColor.p1Black.d + 'D    H2 as white: ' + byColor.p1White.w + 'W ' + byColor.p1White.l + 'L ' + byColor.p1White.d + 'D');
console.log('\n--- per-move cost (ms/ply, both sides combined) ---');
console.log('mean=' + mean + 'ms  median=' + med + 'ms  range=' + times[0].msPerPly + '~' + times[times.length - 1].msPerPly + 'ms');
console.log(times.map((t) => t.g + ':' + t.msPerPly + 'ms/' + t.plies + 'ply(' + t.res + (t.p1Black ? ',H2黑' : ',H2白') + ')').join('  '));
console.log('\nverdict-so-far: ' + (games.length < 20 ? 'INCOMPLETE (' + games.length + '/20)' : p1 + draw * 0.5 > base + draw * 0.5 ? 'H2 ahead' : p1 + draw * 0.5 === base + draw * 0.5 ? 'even' : 'baseline ahead'));