// _dbg/test_sed.js - 本地模拟 CI 的 sed 重定向，验证产物可解析
const fs = require('fs');
const GWS = '/home/runner/work/gomoku/gomoku';
let s = fs.readFileSync('D:/gomoku/_dbg/rapfi_collect.js', 'utf8');
s = s.split('D:/gomoku/native/gomoku_cli.exe').join(GWS + '/_dbg/gomoku_cli_ci');
s = s.split('D:/refs/rapfi/build1sse').join(GWS + '/_ci_rapfi/Rapfi/build');
s = s.split('pbrain-rapfi.exe').join('pbrain-rapfi');
s = s.split('D:/gomoku').join(GWS);
s = s.split("'D:/mingw/mingw64/bin;' + (process.env.PATH || '')").join("process.env.PATH || ''");
fs.writeFileSync('D:/gomoku/_dbg/_ci_collect_test.js', s);
const checks = [
  [GWS + '/_ci_rapfi/Rapfi/build/pbrain-rapfi', 'rapfi exe path'],
  [GWS + '/_dbg/gomoku_cli_ci', 'cli path'],
  ["RAPFI_DIR = '" + GWS + "/_ci_rapfi/Rapfi/build'", 'RAPFI_DIR rewrite'],
  ["RAPFI_EXE = '" + GWS + "/_ci_rapfi/Rapfi/build/pbrain-rapfi'", 'RAPFI_EXE rewrite'],
  ['cwd: RAPFI_DIR', 'cwd uses the constant'],
  ['D:/gomoku', 'STALE D:/gomoku (must be absent!)'],
  ['mingw64', 'STALE mingw path (must be absent!)'],
  ['.exe', 'STALE .exe (must be absent!)'],
];
let ok = true;
for (const [needle, label] of checks) {
  const present = s.includes(needle);
  const shouldBePresent = !label.includes('absent');
  const pass = present === shouldBePresent;
  if (!pass) ok = false;
  console.log((pass ? 'OK   ' : 'FAIL ') + label);
}
console.log(ok ? '=== sed simulation all good ===' : '=== PROBLEMS FOUND ===');
process.exit(ok ? 0 : 1);