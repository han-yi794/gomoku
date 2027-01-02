// check_embedded_wasm.js — verify the wasm embedded in a dist/gomoku.js equals a reference .wasm
// usage: node _dbg/check_embedded_wasm.js [distJs] [refWasm]
const fs = require('fs');
const crypto = require('crypto');
const distJs = process.argv[2] || 'dist/gomoku.js';
const refWasm = process.argv[3] || 'build/gomoku.wasm';
const js = fs.readFileSync(distJs, 'utf8');
const ref = fs.readFileSync(refWasm);
let buf = null;
// format 1: base64 blob starting with \0asm
const b64 = (js.match(/[A-Za-z0-9+/=]{5000,}/g) || []).find(b => b.startsWith('AGFzbQ'));
if (b64) { buf = Buffer.from(b64, 'base64'); console.log('format: base64'); }
// format 2: byte-array literal new Uint8Array([0,97,115,109,...])
if (!buf) {
  const m = js.match(/new Uint8Array\(\[(\d{1,3}(?:\s*,\s*\d{1,3}){5000,})\]\)/);
  if (m) { buf = Buffer.from(m[1].split(/\s*,\s*/).map(Number)); console.log('format: byte-array'); }
}
// format 3: data URI
if (!buf) {
  const m = js.match(/data:application\/octet-stream;base64,([A-Za-z0-9+/=]{5000,})/);
  if (m) { buf = Buffer.from(m[1], 'base64'); console.log('format: data-uri'); }
}
if (!buf) { console.log('embedded wasm NOT found in any known format'); process.exit(2); }
console.log('embedded bytes:', buf.length, ' reference bytes:', ref.length);
const ok = buf.equals(ref);
console.log('identical to reference:', ok);
console.log('embedded sha256:', crypto.createHash('sha256').update(buf).digest('hex'));
console.log('reference sha256:', crypto.createHash('sha256').update(ref).digest('hex'));
if (!ok) process.exit(1);
console.log('EMBEDDED WASM VERIFIED');
