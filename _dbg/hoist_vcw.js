// _dbg/hoist_vcw.js - VERIFY_CLEAR_WIN 从验证块提升到 b4 块级（幸存者深检需要它）
const fs = require('fs');
const p = 'D:/gomoku/src/engine.cpp';
let s = fs.readFileSync(p, 'utf8');
if (!s.includes('constexpr int64_t VERIFY_CLEAR_WIN = 3000000;')) throw new Error('decl missing');
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const toNl = (t) => t.split('\n').join(NL);
const n = (oldS, newS) => { const o = toNl(oldS), w = toNl(newS); if (!s.includes(o)) throw new Error('anchor missing: ' + o.slice(0, 60)); s = s.replace(o, w); };
// 1) 从验证块内删除
n(`            constexpr int64_t VERIFY_CLEAR_WIN = 3000000;
            if (r2.bestX >= 0 && r2.bestScore > VERIFY_CLEAR_WIN) deepKilled = true;`,
`            if (r2.bestX >= 0 && r2.bestScore > VERIFY_CLEAR_WIN) deepKilled = true;`);
// 2) 提升到 b4 块级（验证块的 if 之前）
n(`        if (deepPickIdx >= 0 && getElapsedMs() < g_timeBudgetMs * 5 / 2) {   // H2：2× → 2.5× 总时长信封`,
`        constexpr int64_t VERIFY_CLEAR_WIN = 3000000;   // b4 块级：深证与幸存者深检共用（S2）
        if (deepPickIdx >= 0 && getElapsedMs() < g_timeBudgetMs * 5 / 2) {   // H2：2× → 2.5× 总时长信封`);
fs.writeFileSync(p, s);
console.log('VERIFY_CLEAR_WIN hoisted to the b4-block level');