// _dbg/s2_patch.js - 幸存者路径升级 S2（§21.8 立项项）：探针通过后加对手侧全引擎深检
// 动机：m12 实测（H1 运行）——探针（VCF/VCT，射程受 VCF_DEFENSE_FOURS/VCT_MAX_MOVES 限制）
// 放过了 (10,5)，对手侧深搜 17.3s 证出黑 +999.98 万 mate，白直接送杀。探针射程外的 mate
// 只能靠全引擎深搜兜底。成本受幸存者窗口约束（剩余 ≥6s 才做，单次 ≤12s）。
// 锚点用 H2 闸门行（b3 探针路径没有该行，避免打错位置——上一版就是这么打错的）。
const fs = require('fs');
const p = 'D:/gomoku/src/engine.cpp';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('S2 幸存者深检')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const toNl = (t) => t.split('\n').join(NL);
const n = (oldS, newS) => { const o = toNl(oldS), w = toNl(newS); if (!s.includes(o)) throw new Error('anchor missing: ' + o.slice(0, 70)); s = s.replace(o, w); };

n(`                    && killedRaw - c.lastRawScore > SURVIVOR_MAX_DROP) continue;   // H2 闸门
                ctx().vcfNodes = 0; ctx().vctNodes = 0;
                board.set(c.pos.x, c.pos.y, rootPlayer);
                bool oppWin = vcfSearch(board, rootOpponent, rootPlayer, VCF_DEFENSE_FOURS, survivorDeadline, nullptr, nullptr);
                if (!oppWin) {
                    oppWin = vctSearch(board, rootOpponent, rootPlayer, VCT_MAX_MOVES, survivorDeadline, nullptr, nullptr);
                }
                board.set(c.pos.x, c.pos.y, EMPTY);
                probed++;
                if (!oppWin) {`,
`                    && killedRaw - c.lastRawScore > SURVIVOR_MAX_DROP) continue;   // H2 闸门
                ctx().vcfNodes = 0; ctx().vctNodes = 0;
                board.set(c.pos.x, c.pos.y, rootPlayer);
                bool oppWin = vcfSearch(board, rootOpponent, rootPlayer, VCF_DEFENSE_FOURS, survivorDeadline, nullptr, nullptr);
                if (!oppWin) {
                    oppWin = vctSearch(board, rootOpponent, rootPlayer, VCT_MAX_MOVES, survivorDeadline, nullptr, nullptr);
                }
                board.set(c.pos.x, c.pos.y, EMPTY);
                probed++;
                // S2 幸存者深检（2026-12-26）：探针射程外的 mate 用对手侧全引擎深搜兜底。
                // 剩余窗口 ≥6s 才做，单次 ≤12s（与深证同法：清 TT 防残条目漏证、
                // inPostScan 防递归互套）；被深检证杀 → 视同探针抓到，继续下一个幸存者。
                // 全部被杀则循环自然结束，保留被拒手（慢败优于送杀）。
                const int64_t remainingSurv = survivorDeadline - getElapsedMs();
                if (!oppWin && remainingSurv >= 6000) {
                    const bool savedInPost = ctx().inPostScan;
                    const int64_t savedBudget2 = g_timeBudgetMs;
                    const int64_t savedNodes2 = ctx().nodesVisited;
                    const bool savedTimedOut2 = ctx().timedOut;
                    ctx().inPostScan = true;
                    g_timeBudgetMs = std::min<int64_t>(remainingSurv - 500, 12000);
                    clearSearchTables();
                    board.makeMove(c.pos.x, c.pos.y);
                    const SearchResult r3 = findBestMove(board);
                    board.undo();
                    ctx().inPostScan = savedInPost;
                    g_timeBudgetMs = savedBudget2;
                    ctx().nodesVisited = savedNodes2;
                    ctx().timedOut = savedTimedOut2;
#ifdef GOMOKU_B4_TRACE
                    std::fprintf(stderr, "[survivor-deep] cand=(%d,%d) oppScore=%lld budget=%lld killed=%d\\n",
                                 c.pos.x, c.pos.y, (long long)r3.bestScore, (long long)g_timeBudgetMs,
                                 (int)(r3.bestX >= 0 && r3.bestScore > VERIFY_CLEAR_WIN));
#endif
                    if (r3.bestX >= 0 && r3.bestScore > VERIFY_CLEAR_WIN) {
                        oppWin = true;   // 该幸存者也被证杀 → 视同探针抓到，继续下一个
                    }
                }
                if (!oppWin) {`);
fs.writeFileSync(p, s);
console.log('S2 survivor deep-check wired (correct location: the b4 survivor path)');