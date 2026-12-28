// _dbg/s2_fix_start.js - S2 深检保存/恢复 searchStartTime（findBestMove 会重置它；
// 不恢复则 getElapsedMs() 从深检起点起算 → 幸存者窗口失去时限、上报 ms 失真、
// m13 实测选回历史败着 (10,8)）
const fs = require('fs');
const p = 'D:/gomoku/src/engine.cpp';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('savedStart2')) { console.log('already patched'); process.exit(0); }
const NL = s.includes('\r\n') ? '\r\n' : '\n';
const toNl = (t) => t.split('\n').join(NL);
const n = (oldS, newS) => { const o = toNl(oldS), w = toNl(newS); if (!s.includes(o)) throw new Error('anchor missing: ' + o.slice(0, 60)); s = s.replace(o, w); };
n(`                    const bool savedInPost = ctx().inPostScan;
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
                    ctx().timedOut = savedTimedOut2;`,
`                    const bool savedInPost = ctx().inPostScan;
                    const int64_t savedBudget2 = g_timeBudgetMs;
                    const int64_t savedNodes2 = ctx().nodesVisited;
                    const bool savedTimedOut2 = ctx().timedOut;
                    const auto savedStart2 = ctx().searchStartTime;   // S2：findBestMove 会重置，必须恢复
                    ctx().inPostScan = true;
                    g_timeBudgetMs = std::min<int64_t>(remainingSurv - 500, 12000);
                    clearSearchTables();
                    board.makeMove(c.pos.x, c.pos.y);
                    const SearchResult r3 = findBestMove(board);
                    board.undo();
                    ctx().inPostScan = savedInPost;
                    ctx().searchStartTime = savedStart2;
                    g_timeBudgetMs = savedBudget2;
                    ctx().nodesVisited = savedNodes2;
                    ctx().timedOut = savedTimedOut2;`);
fs.writeFileSync(p, s);
console.log('S2: searchStartTime save/restore added');