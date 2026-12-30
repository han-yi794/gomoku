// _dbg/add_depth_trace.js - 当前源码的验证判决处加 trace（含 searchDepth，为最小可信深度规则收集数据）
const fs = require('fs');
const p = 'D:/gomoku/src/engine.cpp';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('[b4-verify]')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const toNl = (t) => t.split('\n').join(NL);
const n = (oldS, newS) => { const o = toNl(oldS), w = toNl(newS); if (!s.includes(o)) throw new Error('anchor missing: ' + o.slice(0, 60)); s = s.replace(o, w); };
n(`if (r2.bestX >= 0 && r2.bestScore > VERIFY_CLEAR_WIN) deepKilled = true;`,
`#ifdef GOMOKU_B4_TRACE
            std::fprintf(stderr, "[b4-verify] pick=(%d,%d) opp=(%d,%d) oppScore=%lld verifyDepth=%d killed=%d elapsed=%lldms budget=%lld\\n",
                         result.bestX, result.bestY, r2.bestX, r2.bestY, (long long)r2.bestScore, r2.searchDepth,
                         (int)(r2.bestX >= 0 && r2.bestScore > VERIFY_CLEAR_WIN), (long long)getElapsedMs(), (long long)g_timeBudgetMs);
#endif
            if (r2.bestX >= 0 && r2.bestScore > VERIFY_CLEAR_WIN) deepKilled = true;`);
fs.writeFileSync(p, s);
console.log('verify verdict trace added (with searchDepth)');