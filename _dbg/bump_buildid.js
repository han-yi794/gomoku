// _dbg/bump_buildid.js - 升构建号 20261212a -> 20261216a（index.html 的 __GOMOKU_BUILD__ 与 script?v=）
const fs = require('fs');
const p = 'D:/gomoku/index.html';
let s = fs.readFileSync(p, 'utf8');
const before = s;
s = s.replace("window.__GOMOKU_BUILD__ = '20261212a'", "window.__GOMOKU_BUILD__ = '20261216a'");
s = s.replace('build/gomoku.js?v=20261212a', 'build/gomoku.js?v=20261216a');
if (s === before) throw new Error('buildid not bumped');
fs.writeFileSync(p, s);
const out = fs.readFileSync(p, 'utf8').split(/\r?\n/).filter((l) => /__GOMOKU_BUILD__ = |gomoku\.js\?v=/.test(l));
console.log(out.map((l) => l.trim()).join('\n'));