// _dbg/read_buildid.js - 读 index.html 的构建号与资源版本号
const fs = require('fs');
const s = fs.readFileSync('D:/gomoku/index.html', 'utf8');
const m = s.match(/__GOMOKU_BUILD__\s*=\s*'([^']+)'/);
const v = s.match(/gomoku\.js\?v=([^'"]+)/);
console.log('build id: ' + (m ? m[1] : '(not found)') + ' | asset v: ' + (v ? v[1] : '(none)'));