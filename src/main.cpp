// main.cpp - Emscripten 绑定层
// 将 C++ 引擎暴露给 JavaScript (WASM)

#include <emscripten/emscripten.h>
#include "engine.h"
#include "nnue.h"
#include <cstdio>

// 全局棋盘实例
static Board g_board;
static Difficulty g_currentDifficulty = Difficulty::MEDIUM;

// ============= WASM 导出函数 =============

extern "C" {

// 初始化游戏
EMSCRIPTEN_KEEPALIVE
void initGame() {
    g_board.reset();
    setDifficulty(g_currentDifficulty);
    resetStats();
    clearSearchTables();   // 新开一局：清空置换表，上一局的残留不得影响本局
#ifdef GOMOKU_WITH_NNUE
    // NNUE 默认启用（2026-12-08 用户拍板：全档位默认开；内嵌 v8 蒸馏权重）。
    // 三档趋势门已过（2s 8:1、5s 6:0、20s 23 局 13:6+4D），夹具 NNUE 路径 8/9。
    // 加载失败时静默保持古典路径（编译期不含权重时同样走古典）。
    if (!Nnue::nnueLoaded()) (void)Nnue::nnueLoadEmbedded();
    Nnue::nnueSetEnabled(Nnue::nnueLoaded());
#endif
    printf("Game initialized\n");
}

// 设置难度
EMSCRIPTEN_KEEPALIVE
void setDifficultyLevel(int level) {
    g_currentDifficulty = (Difficulty)level;
    setDifficulty(g_currentDifficulty);
    printf("Difficulty set to %d\n", level);
}

// 设置时间预算（毫秒）
EMSCRIPTEN_KEEPALIVE
void setTimeLimit(int ms) {
    setTimeBudget(ms);
    printf("Time budget set to %dms\n", ms);
}

// 玩家落子
// 返回: 0=正常, 1=黑棋胜, 2=白棋胜, 3=平局, -1=无效位置
EMSCRIPTEN_KEEPALIVE
int playerMove(int x, int y) {
    if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) {
        return -1;
    }
    if (g_board.get(x, y) != EMPTY) {
        return -1;
    }
    
    int player = g_board.getPlayer();
    g_board.makeMove(x, y);
    
    int winner = g_board.checkWin(x, y);
    if (winner == BLACK) return 1;
    if (winner == WHITE) return 2;
    if (g_board.isFull()) return 3;
    
    return 0;
}

// AI 思考并落子
// 返回: 0=正常, 1=黑棋胜, 2=白棋胜, 3=平局
EMSCRIPTEN_KEEPALIVE
int aiMove() {
    if (g_board.isFull()) return 3;
    
    SearchResult result = findBestMove(g_board);
    
    if (result.bestX < 0 || result.bestY < 0) {
        printf("AI failed to find a move\n");
        return -1;
    }
    
    int x = result.bestX;
    int y = result.bestY;
    int player = g_board.getPlayer();
    
    g_board.makeMove(x, y);
    
    printf("AI move: (%d,%d) for player %d, depth=%d, nodes=%lld, time=%lldms, score=%lld\n",
           x, y, player, result.searchDepth,
           (long long)result.nodesVisited,
           (long long)result.elapsedMs,
           (long long)result.bestScore);
    
    int winner = g_board.checkWin(x, y);
    if (winner == BLACK) return 1;
    if (winner == WHITE) return 2;
    if (g_board.isFull()) return 3;
    
    return 0;
}

// 悔棋
EMSCRIPTEN_KEEPALIVE
void undo() {
    if (g_board.moveCount() > 0) {
        g_board.undo();
        clearSearchTables();   // 悔棋：清空置换表，重下时与第一次保持一致的判断基准
        printf("Undo: move count now %d\n", g_board.moveCount());
    }
}

// 悔棋 n 步
EMSCRIPTEN_KEEPALIVE
void undoN(int n) {
    for (int i = 0; i < n && g_board.moveCount() > 0; i++) {
        g_board.undo();
    }
    clearSearchTables();   // 悔棋：清空置换表，重下时与第一次保持一致的判断基准
    printf("Undo %d: move count now %d\n", n, g_board.moveCount());
}

// 获取棋盘数据（复制到 JS 缓冲区）
EMSCRIPTEN_KEEPALIVE
void getBoardData(uint8_t* out) {
    memcpy(out, g_board.data(), TOTAL_CELLS);
}

// 获取棋盘某个点的值
EMSCRIPTEN_KEEPALIVE
int getCell(int x, int y) {
    if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) return -1;
    return g_board.get(x, y);
}

// 获取当前玩家 (1=黑, 2=白)
EMSCRIPTEN_KEEPALIVE
int getCurrentPlayer() {
    return g_board.getPlayer();
}

// 获取已落子数
EMSCRIPTEN_KEEPALIVE
int getMoveCount() {
    return g_board.moveCount();
}

// 获取游戏状态
// 0=进行中, 1=黑棋胜, 2=白棋胜, 3=平局
EMSCRIPTEN_KEEPALIVE
int getGameStatus() {
    if (g_board.moveCount() == 0) return 0;
    
    // 检查最后一个落子是否获胜
    const Move& last = g_board.getHistory(g_board.moveCount() - 1);
    int winner = g_board.checkWin(last.pos.x, last.pos.y);
    if (winner == BLACK) return 1;
    if (winner == WHITE) return 2;
    
    if (g_board.isFull()) return 3;
    return 0;
}

// 获取棋盘大小
EMSCRIPTEN_KEEPALIVE
int getBoardSize() {
    return BOARD_SIZE;
}

// 获取搜索统计（简化版）
EMSCRIPTEN_KEEPALIVE
int wasmGetLastSearchDepth() {
    return ::getLastSearchDepth();
}

EMSCRIPTEN_KEEPALIVE
long long wasmGetLastSearchNodes() {
    return (long long)::getLastSearchNodes();
}

EMSCRIPTEN_KEEPALIVE
long long wasmGetLastSearchTimeMs() {
    return (long long)::getLastSearchTimeMs();
}

// 当前局面轮走方是否存在连续冲四必胜（1=是，0=否）
EMSCRIPTEN_KEEPALIVE
int wasmHasVcfWin() {
    return hasVcfWin(g_board) ? 1 : 0;
}

// 获取上一次搜索的根节点评分（用于自检：是否给出「全部已证败」结论）
EMSCRIPTEN_KEEPALIVE
long long wasmGetLastSearchScore() {
    return (long long)::getLastSearchScore();
}

// 评估当前局面（调试用）
EMSCRIPTEN_KEEPALIVE
long long evaluateBoard() {
    return (long long)evaluatePosition(g_board);
}

// ---- NNUE spike（默认关闭；页面/测试脚本可显式开启） ----
// 是否编入了 NNUE（含内嵌权重）
EMSCRIPTEN_KEEPALIVE
int wasmNnueAvailable() {
#ifdef GOMOKU_WITH_NNUE
    return Nnue::nnueLoaded() || true;   // 编译期即含内嵌权重
#else
    return 0;
#endif
}

// 加载内嵌权重并开启网络评估（initGame 已默认开启；本函数供显式重开/研究用）
EMSCRIPTEN_KEEPALIVE
int wasmNnueEnableEmbedded() {
#ifdef GOMOKU_WITH_NNUE
    if (!Nnue::nnueLoaded() && !Nnue::nnueLoadEmbedded()) return 0;
    Nnue::nnueSetEnabled(true);
    return 1;
#else
    return 0;
#endif
}

EMSCRIPTEN_KEEPALIVE
void wasmNnueSetEnabled(int on) {
#ifdef GOMOKU_WITH_NNUE
    Nnue::nnueSetEnabled(on != 0);
#else
    (void)on;
#endif
}

// 获取候选点数量（调试用）
EMSCRIPTEN_KEEPALIVE
int getCandidateCount(int limit) {
    auto candidates = generateCandidates(g_board, limit, true);
    return (int)candidates.size();
}

// 设置当前难度级别字符串
EMSCRIPTEN_KEEPALIVE
void printInfo() {
    printf("=== Gomoku Engine Info ===\n");
    printf("Board size: %d x %d\n", BOARD_SIZE, BOARD_SIZE);
    printf("Difficulty: %d\n", (int)g_currentDifficulty);
    printf("Max depth: %d\n", getMaxDepth());
    printf("Time budget: %dms\n", getTimeBudgetMs());
    printf("Move count: %d\n", g_board.moveCount());
    printf("Current player: %d\n", g_board.getPlayer());
    printf("===========================\n");
}

} // extern "C"
