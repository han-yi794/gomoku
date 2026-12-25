// _dbg/preship_check.js - 发货前三靶权重门禁（2026-12-16 立，防「测试一套/发货另一套」再犯）
//
// 背景（HANDOFF §21.2）：20261210a/20261212a 的 wasm 实际内嵌 v6，而发布记录写的是 v8——
// 根因是所有 -DGOMOKU_WITH_NNUE 构建共用的 src/nnue_weights.h 从 c9e8d31 起就是 v6，
// v8 只在原生 CLI 显式 --nnue 的路径上被验证过。
//
// 检查（按成本从低到高，前三项零 CPU/纯文件，第四项需要跑搜索）：
//   1. native/nnue/SHIPPING.json 指定的 bin 存在且 sha256 吻合；
//   2. src/nnue_weights.h 的内嵌数组与钉住 bin 逐位一致（**这条就是当年能抓住 v6 事故的检查**）；
//   3. index.html 与 docs/index.html 的构建号一致（发布流程要求同步）；
//   4. [--fingerprint] 行为指纹：build/gomoku.js 与 docs/gomoku.js 的自评分必须落在
//      「钉住 bin」的原生搜索指纹集内，且不得等于上一版发布网络（v6）的指纹——防回退。
//
// 用法：
//   node _dbg/preship_check.js            # 第 1-3 项（零 CPU，可随时跑）
//   node _dbg/preship_check.js --fingerprint   # 全量（含第 4 项，需安静机器）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// 仓库根 = 本脚本（_dbg/）的上一级；CI 与本地通用（勿写死绝对路径）
const R = path.join(__dirname, '..') + path.sep;

let fails = 0;
const ok = (m) => console.log('  PASS  ' + m);
const bad = (m) => { console.log('  FAIL  ' + m); fails++; };

// ---------- 1) 钉住 bin（portable：无钉住文件的分支跳过，只做自一致性） ----------
console.log('[1] shipping pin (native/nnue/SHIPPING.json)');
const pinPath = R + 'native/nnue/SHIPPING.json';
const pin = fs.existsSync(pinPath) ? JSON.parse(fs.readFileSync(pinPath, 'utf8')) : null;
if (!pin) {
  console.log('  SKIP  no SHIPPING.json on this branch (portable mode: self-consistency only)');
} else {
  const binPath = R + 'native/nnue/' + pin.weights;
  if (!fs.existsSync(binPath)) {
    bad('pinned weights missing: ' + pin.weights);
  } else {
    const b = fs.readFileSync(binPath);
    const h = sha(b);
    if (h === pin.sha256 && b.length === pin.bytes) ok(pin.weights + ' sha256==pin (' + h.slice(0, 16) + '…, ' + b.length + ' B)');
    else bad(pin.weights + ' sha256 mismatch: pin=' + pin.sha256.slice(0, 16) + ' actual=' + h.slice(0, 16));
  }
}

// ---------- 2) 头文件 == 它 source 行声明的 bin（必做，portable）；== 钉住 bin（有钉住时） ----------
console.log('[2] src/nnue_weights.h == the bin its source line names (self-consistency) [+ == pinned bin]');
const hdr = fs.readFileSync(R + 'src/nnue_weights.h', 'utf8');
const binPathPin = pin ? R + 'native/nnue/' + pin.weights : '';
const srcLine = (hdr.match(/\/\/ source: (.*)/) || ['', '(no source line)'])[1].trim();
const arrM = hdr.match(/NNUE_WEIGHTS\[\]\s*=\s*\{([\s\S]*?)\};/);
if (!arrM) {
  bad('NNUE_WEIGHTS array not found in src/nnue_weights.h');
} else {
  const arr = Buffer.from(arrM[1].split(',').map((s) => s.trim()).filter(Boolean).map(Number));
  const named = (srcLine.match(/^\s*(\S+)/) || [])[1] || '';
  const namedPath = R + 'native/nnue/' + named;
  if (named && fs.existsSync(namedPath)) {
    const nb = fs.readFileSync(namedPath);
    if (arr.equals(nb)) ok('embedded array byte-identical to the bin its source line names (' + named + ')');
    else bad('embedded array != the bin its source line names (' + named + ') — the header/bin pair drifted!');
  } else {
    bad('source line names ' + named + ' but native/nnue/' + named + ' is missing');
  }
  if (pin && fs.existsSync(binPathPin)) {
    const pb = fs.readFileSync(binPathPin);
    if (arr.equals(pb)) ok('embedded array byte-identical to the pinned ' + pin.weights);
    else bad('embedded array != the pinned ' + pin.weights + ' — the build targets would embed the wrong weights!');
  }
}

// ---------- 3) 构建号一致（portable：无 docs/index.html 的分支跳过） ----------
console.log('[3] build id: index.html == docs/index.html');
const bid = (p) => { const s = fs.readFileSync(p, 'utf8'); const m = s.match(/__GOMOKU_BUILD__ = '(.*?)'/); return m ? m[1] : null; };
const b1 = fs.existsSync(R + 'index.html') ? bid(R + 'index.html') : null;
const b2 = fs.existsSync(R + 'docs/index.html') ? bid(R + 'docs/index.html') : null;
if (b1 === null || b2 === null) console.log('  SKIP  index.html/docs/index.html absent on this branch');
else if (b1 && b2 && b1 === b2) ok('both ' + b1);
else bad('build id mismatch: index.html=' + b1 + ' docs/index.html=' + b2);

// ---------- 4) 行为指纹 ----------
const wantFp = process.argv.includes('--fingerprint');
async function runFingerprint() {
  console.log('[4] behavioral fingerprint (needs a quiet machine)');
  const CLI = R + 'native/gomoku_cli.exe';
  const POS = [
    { name: 'm10-base', moves: '7,7 8,7 8,6 7,6 6,6 8,8 6,8 9,5 6,7' },
    { name: 'n15-base', moves: '7,7 7,6 6,6 8,8 6,7 8,7 6,8 6,9 6,5 6,4 8,6 9,5 5,9 4,10' },
    { name: 'ply7-g2', moves: '7,7 7,8 6,8 5,9 8,6 5,10 8,7' },
    { name: 'ply8-g2', moves: '7,7 7,8 6,8 5,9 8,6 5,10 8,7 8,5' },
  ];
  const BUDGET = 2000;
  // 原生参考：钉住 bin 与上一版发布网络各跑一遍（取两种已观测值集合，容忍计时波动）
  const nativeScores = (nnue) => {
    const out = [];
    for (const p of POS) {
      const args = ['search', '--level', '3', '--budget', String(BUDGET)];
      if (nnue) args.push('--nnue', binPathPin || R + 'native/nnue/' + pin.weights);
      const r = spawnSync(CLI, [...args, ...p.moves.split(' ')], { encoding: 'utf8' });
      const m = ((r.stdout || '') + (r.stderr || '')).match(/move=\(\d+,\d+\) score=(-?\d+)/);
      out.push(m ? Number(m[1]) : null);
    }
    return out;
  };
  const ship = nativeScores(true);
  // 「上一版发布网络」从钉住文件读（勿写死：下次发布会变成 v8）
  const prevName = (pin.previous_weights_file || '').trim();
  const prevPath = prevName ? R + 'native/nnue/' + prevName : '';
  const prev = fs.existsSync(prevPath) ? nativeScores(prevPath) : null;
  console.log('  reference (pinned ' + pin.weights + '): [' + ship.join(', ') + ']');
  if (prev) console.log('  reference (previous v6)      : [' + prev.join(', ') + ']');
  for (const target of ['build/gomoku.js', 'docs/gomoku.js']) {
    if (!fs.existsSync(R + target)) { bad(target + ' missing'); continue; }
    let M;
    try { M = require(R + target); } catch (e) { bad(target + ' require failed: ' + String(e.message).slice(0, 80)); continue; }
    await new Promise((res) => { if (M.calledRun) return res(); const t = setTimeout(res, 20000); M.onRuntimeInitialized = () => { clearTimeout(t); res(); }; });
    if (typeof M._initGame !== 'function') { bad(target + ' runtime not initialized (no _initGame export)'); continue; }
    const scores = [];
    for (const p of POS) {
      M._initGame(); M._setDifficultyLevel(3); M._setTimeLimit(BUDGET);
      for (const mv of p.moves.split(' ')) { const [x, y] = mv.split(',').map(Number); M._playerMove(x, y); }
      M._aiMove();
      scores.push(Number(M._wasmGetLastSearchScore()));
    }
    const hitShip = scores.filter((s, i) => s === ship[i]).length;
    const hitPrev = prev ? scores.filter((s, i) => s === prev[i]).length : 0;
    if (hitShip === POS.length) ok(target + ' fingerprint == pinned net on all ' + POS.length + ' positions [' + scores.join(', ') + ']');
    else if (hitPrev >= POS.length) bad(target + ' fingerprint == PREVIOUS net (v6) on all positions — 发货靶嵌错了权重！');
    else bad(target + ' fingerprint: ' + hitShip + '/' + POS.length + ' match pinned, ' + hitPrev + '/' + POS.length + ' match previous — 计时波动或权重漂移，需人工核对 [' + scores.join(', ') + ']');
    delete require.cache[require.resolve(R + target)];
  }
}

if (wantFp) {
  runFingerprint().then(() => {
    console.log('');
    console.log(fails === 0 ? '=== preship_check: PASS ===' : '=== preship_check: ' + fails + ' FAILURE(S) ===');
    process.exit(fails === 0 ? 0 : 1);
  });
} else {
  console.log('[4] fingerprint skipped (pass --fingerprint to run; timing-sensitive → quiet machine)');
  console.log('');
  console.log(fails === 0 ? '=== preship_check: PASS ===' : '=== preship_check: ' + fails + ' FAILURE(S) ===');
  process.exit(fails === 0 ? 0 : 1);
}