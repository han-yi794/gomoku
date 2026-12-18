// _dbg/patch_preship_portable.js - preship_check.js 可移植化：自一致性检查必做；钉住/构建号检查在文件缺失时跳过
const fs = require('fs');
const p = 'D:/gomoku/_dbg/preship_check.js';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('portable')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const toNl = (t) => t.split('\n').join(NL);
const n = (oldS, newS) => { const o = toNl(oldS), w = toNl(newS); if (!s.includes(o)) throw new Error('anchor missing: ' + o.slice(0, 70)); s = s.replace(o, w); };

// 1) 钉住块改为可选（portable：main 分支没有 SHIPPING.json）
n(`// ---------- 1) 钉住 bin ----------
console.log('[1] shipping pin (native/nnue/SHIPPING.json)');
const pin = JSON.parse(fs.readFileSync(R + 'native/nnue/SHIPPING.json', 'utf8'));
const binPath = R + 'native/nnue/' + pin.weights;
if (!fs.existsSync(binPath)) {
  bad('pinned weights missing: ' + pin.weights);
} else {
  const b = fs.readFileSync(binPath);
  const h = sha(b);
  if (h === pin.sha256 && b.length === pin.bytes) ok(pin.weights + ' sha256==pin (' + h.slice(0, 16) + '…, ' + b.length + ' B)');
  else bad(pin.weights + ' sha256 mismatch: pin=' + pin.sha256.slice(0, 16) + ' actual=' + h.slice(0, 16));
}`,
`// ---------- 1) 钉住 bin（portable：无钉住文件的分支跳过，只做自一致性） ----------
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
}`);

// 2) 头文件 == 钉住 bin  → 改为：先自一致性（必做），再比钉住（有钉住时）
n(`// ---------- 2) 头文件 == 钉住 bin ----------
console.log('[2] src/nnue_weights.h == pinned bin');
const hdr = fs.readFileSync(R + 'src/nnue_weights.h', 'utf8');`,
`// ---------- 2) 头文件 == 它 source 行声明的 bin（必做，portable）；== 钉住 bin（有钉住时） ----------
console.log('[2] src/nnue_weights.h == the bin its source line names (self-consistency) [+ == pinned bin]');
const hdr = fs.readFileSync(R + 'src/nnue_weights.h', 'utf8');`);
n(`  if (arr.equals(bin)) ok('embedded array byte-identical to ' + pin.weights + ' (source line: ' + srcLine + ')');
  else bad('embedded array != ' + pin.weights + ' (source line says: ' + srcLine + ') — 三靶会内嵌错误的权重！');`,
`  const named = (srcLine.match(/^\\s*(\\S+)/) || [])[1] || '';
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
  }`);
// binPathPin 常量（portable 下未定义 binPath 时的兜底）
n(`const hdr = fs.readFileSync(R + 'src/nnue_weights.h', 'utf8');`,
`const hdr = fs.readFileSync(R + 'src/nnue_weights.h', 'utf8');
const binPathPin = pin ? R + 'native/nnue/' + pin.weights : '';`);

// 3) 构建号检查改为可选
n(`// ---------- 3) 构建号一致 ----------
console.log('[3] build id: index.html == docs/index.html');
const bid = (p) => { const s = fs.readFileSync(p, 'utf8'); const m = s.match(/__GOMOKU_BUILD__ = '(.*?)'/); return m ? m[1] : null; };
const b1 = bid(R + 'index.html'), b2 = bid(R + 'docs/index.html');
if (b1 && b2 && b1 === b2) ok('both ' + b1);
else bad('build id mismatch: index.html=' + b1 + ' docs/index.html=' + b2);`,
`// ---------- 3) 构建号一致（portable：无 docs/index.html 的分支跳过） ----------
console.log('[3] build id: index.html == docs/index.html');
const bid = (p) => { const s = fs.readFileSync(p, 'utf8'); const m = s.match(/__GOMOKU_BUILD__ = '(.*?)'/); return m ? m[1] : null; };
const b1 = fs.existsSync(R + 'index.html') ? bid(R + 'index.html') : null;
const b2 = fs.existsSync(R + 'docs/index.html') ? bid(R + 'docs/index.html') : null;
if (b1 === null || b2 === null) console.log('  SKIP  index.html/docs/index.html absent on this branch');
else if (b1 && b2 && b1 === b2) ok('both ' + b1);
else bad('build id mismatch: index.html=' + b1 + ' docs/index.html=' + b2);`);
fs.writeFileSync(p, s);
console.log('preship_check.js is now portable (self-consistency mandatory; pin/build-id conditional)');