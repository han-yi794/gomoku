// _dbg/bump_buildid.js - 一次性：index.html 构建号升级（默认 NNUE 发布）
const fs = require('fs');
const p = 'D:/gomoku/index.html';
let s = fs.readFileSync(p, 'utf8');
const before = s;
s = s.replace(/__GOMOKU_BUILD__\s*=\s*'[^']+'/, "__GOMOKU_BUILD__ = '20261210a'");
s = s.replace(/gomoku\.js\?v=[^'"]+/, 'gomoku.js?v=20261210a');
if (s === before) { console.error('no change made'); process.exit(1); }
fs.writeFileSync(p, s);
const m = s.match(/__GOMOKU_BUILD__\s*=\s*'([^']+)'/);
const v = s.match(/gomoku\.js\?v=([^'"]+)/);
console.log('build id now: ' + m[1] + ' | asset v: ' + v[1]);