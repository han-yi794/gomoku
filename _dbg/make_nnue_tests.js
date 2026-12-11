// _dbg/make_nnue_tests.js - once: build NNUE-enabled measurement variants of the 4 suites
const fs = require('fs');
const nn = 'D:/gomoku/native/nnue/';

const tests = ['test_engine.js', 'test_session_state.js', 'test_loss_claims.js', 'test_diagonal_defense.js'];

for (const t of tests) {
  let s = fs.readFileSync('D:/gomoku/' + t, 'utf8');
  // 副本位于 _dbg/，require 路径要指向仓库根的 build/
  s = s.replace("require('./build/gomoku.js')", "require('../build/gomoku.js')");
  const anchorM = "const Module = require('../build/gomoku.js');";
  const anchorVar = "const M = require('../build/gomoku.js');";
  if (s.includes(anchorM)) {
    s = s.replace(
      anchorM,
      anchorM + '\nModule.onRuntimeInitialized = function () { Module._wasmNnueEnableEmbedded(); console.log("[nnue] embedded weights enabled"); };'
    );
  } else if (s.includes(anchorVar)) {
    s = s.replace(
      anchorVar,
      anchorVar + '\nM.onRuntimeInitialized = function () { M._wasmNnueEnableEmbedded(); console.log("[nnue] embedded weights enabled"); };'
    );
  } else {
    throw new Error('anchor not found in ' + t);
  }
  const out = '_dbg/nnue_' + t;
  fs.writeFileSync(out, s);
  console.log(out, 'written');
}
console.log('done');