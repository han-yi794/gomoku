// _dbg/ab_paired_verdict.js - 配对 A/B 裁定：按配对聚合 + 颜色均衡确认 + 简单显著性
// 用法: node _dbg/ab_paired_verdict.js [logfile]
const fs = require('fs');
const LOG = process.argv[2] || 'D:/gomoku/_dbg/ab_paired_run.jsonl';
const recs = fs.readFileSync(LOG, 'utf8').split(/\r?\n/).filter(Boolean)
  .map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
const games = recs.filter((r) => r.type === 'game');
const starts = recs.filter((r) => r.type === 'start');
const finals = recs.filter((r) => r.type === 'final');
console.log('runs: ' + starts.length + '  finals: ' + finals.length + '  games: ' + games.length);
if (!games.length) { console.log('no games yet'); process.exit(0); }

// 按配对聚合
const pairs = new Map();
for (const g of games) {
  const key = g.pair + '/' + g.of;
  if (!pairs.has(key)) pairs.set(key, []);
  pairs.get(key).push(g);
}
let p1Total = 0, baseTotal = 0, pairsWon = 0, pairsLost = 0, pairsTied = 0;
const detail = [];
for (const [key, gs] of pairs) {
  const ps = gs.reduce((s, g) => s + (g.result === 'p1' ? 1 : g.result === 'draw' ? 0.5 : 0), 0);
  const bs = gs.length - ps;
  p1Total += ps; baseTotal += bs;
  const tag = key + '(' + gs.map((g) => g.p1Black ? 'H2黑' : 'H2白').join('+') + ')';
  if (ps > bs) { pairsWon++; detail.push(tag + ' p1 2:0'); }
  else if (ps < bs) { pairsLost++; detail.push(tag + ' base 0:2'); }
  else { pairsTied++; detail.push(tag + ' tied 1:1'); }
}
console.log('\n--- 配对聚合（' + pairs.size + ' 配对 / ' + games.length + ' 局） ---');
console.log('p1 = ' + p1Total.toFixed(1) + ' : ' + baseTotal.toFixed(1) + ' base');
console.log('配对胜负: p1 赢 ' + pairsWon + ' / 输 ' + pairsLost + ' / 平 ' + pairsTied);
detail.forEach((d) => console.log('  ' + d));
// 颜色均衡确认（配对设计下 p1 执黑/执白的局数应各半）
const asBlack = games.filter((g) => g.p1Black);
const asWhite = games.filter((g) => !g.p1Black);
console.log('\n--- 颜色均衡 ---');
console.log('p1 执黑 ' + asBlack.length + ' 局: ' + asBlack.filter((g) => g.result === 'p1').length + 'W ' + asBlack.filter((g) => g.result === 'base').length + 'L ' + asBlack.filter((g) => g.result === 'draw').length + 'D');
console.log('p1 执白 ' + asWhite.length + ' 局: ' + asWhite.filter((g) => g.result === 'p1').length + 'W ' + asWhite.filter((g) => g.result === 'base').length + 'L ' + asWhite.filter((g) => g.result === 'draw').length + 'D');
// 每手均时
const msPerPly = games.map((g) => Math.round(g.ms / g.plies)).sort((a, b) => a - b);
const mean = Math.round(msPerPly.reduce((s, x) => s + x, 0) / msPerPly.length);
console.log('\n每手均时: mean=' + mean + 'ms  median=' + msPerPly[Math.floor(msPerPly.length / 2)] + 'ms');
console.log('\nverdict-so-far: ' + (games.length < PAIRS_TOTAL() ? 'INCOMPLETE (' + games.length + '/' + PAIRS_TOTAL() * 2 + ')' : p1Total > baseTotal ? 'p1 ahead (paired)' : p1Total === baseTotal ? 'even' : 'base ahead'));
function PAIRS_TOTAL() { const st = starts[starts.length - 1]; return st ? st.pairs * 2 : games.length; }