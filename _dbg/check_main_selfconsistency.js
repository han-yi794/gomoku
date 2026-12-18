// _dbg/check_main_selfconsistency.js - 校验任意分支上「header 数组 == 它 source 行声明的 bin」
const { execSync } = require('child_process');
const ref = process.argv[2] || 'origin/main';
const R = 'D:/gomoku/';
const hdrPath = 'src/nnue_weights.h';
const h = execSync(`git cat-file blob ${ref}:${hdrPath}`, { cwd: R, encoding: 'buffer', maxBuffer: 1e7 }).toString('utf8');
const srcM = h.match(/\/\/ source:\s*(\S+)/);
if (!srcM) { console.log(ref + ': no source line'); process.exit(1); }
const binName = srcM[1];
const arrM = h.match(/NNUE_WEIGHTS\[\]\s*=\s*\{([\s\S]*?)\};/);
const arr = Buffer.from(arrM[1].split(',').map((s) => s.trim()).filter(Boolean).map(Number));
let bin;
try {
  bin = execSync(`git cat-file blob ${ref}:native/nnue/${binName}`, { cwd: R, encoding: 'buffer', maxBuffer: 1e7 });
} catch (e) { console.log(ref + ': source line names ' + binName + ' but that bin does not exist on the branch'); process.exit(1); }
console.log(ref + ': header array ' + arr.length + ' B, named bin ' + bin.length + ' B (' + binName + ')');
console.log('SELF-CONSISTENT: ' + arr.equals(bin));
process.exit(arr.equals(bin) ? 0 : 1);