// engine.h - 五子棋核心引擎
// C++17 + Emscripten (WASM)
// 参考: algorithms.md 调研文档

#ifndef GOMOKU_ENGINE_H
#define GOMOKU_ENGINE_H

#include <cstdint>
#include <cstring>
#include <vector>
#include <array>
#include <algorithm>
#include <chrono>
#include <cfloat>

// ============= 常量 =============
constexpr int BOARD_SIZE = 15;
constexpr int TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

// 棋子
constexpr int EMPTY = 0;
constexpr int BLACK = 1;  // 先手
constexpr int WHITE = 2;  // 后手

// 方向向量（水平、垂直、两条对角线）
static constexpr int DX[4] = {0, 1, 1, 1};
static constexpr int DY[4] = {1, 0, 1, -1};

// 棋型分数（优化后，增强威胁识别）
constexpr int64_t FIVE           = 10000000;
constexpr int64_t OPEN_FOUR      = 5000000;
constexpr int64_t CLOSED_FOUR    = 200000;
constexpr int64_t DOUBLE_FOUR    = 8000000;
constexpr int64_t FOUR_THREE     = 3000000;
constexpr int64_t DOUBLE_THREE   = 2000000;
constexpr int64_t OPEN_THREE     = 100000;
constexpr int64_t JUMP_THREE     = 80000;
constexpr int64_t SLEEP_THREE    = 5000;
constexpr int64_t OPEN_TWO       = 10000;
constexpr int64_t SLEEP_TWO      = 2000;
constexpr int64_t OPEN_ONE       = 200;

// 搜索参数（增强搜索深度）
constexpr int NEIGHBOR_RADIUS = 2;
constexpr int ROOT_CANDIDATE_LIMIT = 24;
constexpr int CHILD_CANDIDATE_LIMIT = 16;
constexpr int MAX_SEARCH_DEPTH = 12;
constexpr double DEFENSE_WEIGHT = 1.15;
constexpr int WIN_THRESHOLD = 10000000;

// 难度级别对应的搜索参数
enum class Difficulty {
    EASY   = 0,  // depth 4-5
    MEDIUM = 1,  // depth 7-8
    HARD   = 2,  // depth 10-12
    LONG   = 3   // depth 16, 30s 预算（诊断/研究档，供关键局面深看）
};

// ============= 数据结构 =============

struct Point {
    int x, y;
    Point() : x(-1), y(-1) {}
    Point(int x, int y) : x(x), y(y) {}
    bool valid() const { return x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE; }
    bool operator==(const Point& o) const { return x == o.x && y == o.y; }
};

struct Move {
    Point pos;
    int player;
    int64_t score;  // 排序用缓存分数
    int64_t tactical_adjustment = 0;  // 根节点战术调整
    int64_t lastRawScore = INT64_MIN; // 最近一次完整迭代的该候选原始搜索分（选定手核杀保护用）
};

// ============= 棋盘类 =============

// ============= 逐线增量表（2026-12-14 架构改造 S5 第一步） =============
// 88 条线（横 15 + 竖 15 + ↘ 29 + ↗ 29），每格 4 个 (线, 偏移) 引用。
// Board 内 lineCell[88][15] 与 cells 双轨同步维护（set/makeMove/undo/reset 全经手），
// 差分测试（--gen-check 不变式 c）证明逐位一致后才允许威胁枚举切到查表版。
// 设计动机：Rapfi 式威胁点 O(1) 枚举的地基（当前逐格扫描是候选生成 26.6% 成本的主因）。
struct LineRef { uint8_t line; uint8_t offset; };
inline const LineRef* cellLinesTable() {
    static LineRef t[TOTAL_CELLS][4];
    static bool init = false;
    if (!init) {
        for (int y = 0; y < BOARD_SIZE; y++)
            for (int x = 0; x < BOARD_SIZE; x++) {
                LineRef* r = t[y * BOARD_SIZE + x];
                r[0] = {(uint8_t)y, (uint8_t)x};                                    // 横：id=y, off=x
                r[1] = {(uint8_t)(15 + x), (uint8_t)y};                             // 竖：id=15+x, off=y
                r[2] = {(uint8_t)(30 + (x - y + 14)), (uint8_t)((x < y) ? x : y)};  // ↘：id=30+(x-y+14), off=min(x,y)
                r[3] = {(uint8_t)(59 + (x + y)), (uint8_t)((x < 14 - y) ? x : (14 - y))}; // ↗：id=59+(x+y), off=min(x,14-y)
            }
        init = true;
    }
    return &t[0][0];
}
inline const uint8_t* lineLenTable() {
    static uint8_t t[88];
    static bool init = false;
    if (!init) {
        for (int i = 0; i < 15; i++) { t[i] = 15; t[15 + i] = 15; }             // 横/竖全 15
        for (int k = 0; k < 29; k++) t[30 + k] = (uint8_t)((k < 14) ? (k + 1) : (29 - k));  // ↘
        for (int k = 0; k < 29; k++) t[59 + k] = (uint8_t)((k < 14) ? (k + 1) : (29 - k));  // ↗
        init = true;
    }
    return t;
}

class Board {
public:
    Board() { reset(); }

    // 位棋盘掩码（2026-12-14 架构改造 Slice 1）：每行 15 bit（x=0..14 → bit 0..14），
    // 与 cells 数组双轨同步维护（set/makeMove/undo/reset 全部经手）。差分测试
    // （--gen-check）证明两条路径逐位一致后才允许搜索主路径切到位运算版。
    static constexpr uint16_t ROW_MASK = 0x7FFF;   // 15 位列掩码

    void reset() {
        memset(cells, 0, sizeof(cells));
        memset(occ_, 0, sizeof(occ_));
        memset(lineCell, 0, sizeof(lineCell));
        memset(lineMask, 0, sizeof(lineMask));
        move_count = 0;
        memset(history, 0, sizeof(history));
        current_player = BLACK;
    }

    int get(int x, int y) const {
        if (!inBounds(x, y)) return -1;
        return cells[y * BOARD_SIZE + x];
    }

    void set(int x, int y, int val) {
        if (!inBounds(x, y)) return;
        cells[y * BOARD_SIZE + x] = val;
        if (val == EMPTY) occ_[y] &= (uint16_t)~(1u << x);
        else occ_[y] |= (uint16_t)(1u << x);
        updateLines(x, y, (uint8_t)val);
    }

    const uint16_t* occMask() const { return occ_; }
    const uint8_t* lineCells() const { return &lineCell[0][0]; }
    const uint16_t* lineColorMasks() const { return &lineMask[0][0]; }  // [color-1][line]
    static int lineCount() { return 88; }
    static int lineLen(int line) { return lineLenTable()[line]; }
    
    bool inBounds(int x, int y) const {
        return x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;
    }
    
    int getPlayer() const { return current_player; }
    
    bool makeMove(int x, int y) {
        if (!inBounds(x, y) || cells[y * BOARD_SIZE + x] != EMPTY) return false;
        cells[y * BOARD_SIZE + x] = current_player;
        occ_[y] |= (uint16_t)(1u << x);
        updateLines(x, y, (uint8_t)current_player);
        history[move_count].pos = Point(x, y);
        history[move_count].player = current_player;
        move_count++;
        current_player = (current_player == BLACK) ? WHITE : BLACK;
        return true;
    }

    void undo() {
        if (move_count == 0) return;
        move_count--;
        const Move& last = history[move_count];
        cells[last.pos.y * BOARD_SIZE + last.pos.x] = EMPTY;
        occ_[last.pos.y] &= (uint16_t)~(1u << last.pos.x);
        updateLines(last.pos.x, last.pos.y, 0);
        current_player = last.player;
    }
    
    int moveCount() const { return move_count; }
    const Move& getHistory(int i) const { return history[i]; }
    
    // 判断胜负：返回获胜玩家，0=未结束
    int checkWin(int x, int y) const {
        int player = cells[y * BOARD_SIZE + x];
        if (player == EMPTY) return 0;
        for (int d = 0; d < 4; d++) {
            int count = 1;
            // 正向
            int cx = x + DX[d], cy = y + DY[d];
            while (inBounds(cx, cy) && cells[cy * BOARD_SIZE + cx] == player) {
                count++; cx += DX[d]; cy += DY[d];
            }
            // 反向
            cx = x - DX[d]; cy = y - DY[d];
            while (inBounds(cx, cy) && cells[cy * BOARD_SIZE + cx] == player) {
                count++; cx -= DX[d]; cy -= DY[d];
            }
            if (count >= 5) return player;
        }
        return 0;
    }
    
    bool isFull() const { return move_count >= TOTAL_CELLS; }

private:
    // 逐线表更新（S5 第一步）：把 (x,y) 的 4 条线上的该格写为 val。仅由
    // set/makeMove/undo/reset 调用；差分测试（--gen-check 不变式 c）保证与
    // cells 数组逐位一致。
    void updateLines(int x, int y, uint8_t val) {
        const LineRef* r = cellLinesTable() + (y * BOARD_SIZE + x) * 4;
        for (int k = 0; k < 4; k++) {
            const int ln = r[k].line;
            const int off = r[k].offset;
            lineCell[ln][off] = val;
            // 逐线颜色掩码（S5 第三步）：bit off = 该线上 off 格被 color 占据。
            // O(1) 维护（先清双色再置位），供位运算连段提取（ctz/clz）用。
            const uint16_t clr = (uint16_t)~(1u << off);
            lineMask[0][ln] &= clr;
            lineMask[1][ln] &= clr;
            if (val) lineMask[val - 1][ln] |= (uint16_t)(1u << off);
        }
    }

public:
    
    // 获取棋盘数据指针（用于 JS 访问）
    const uint8_t* data() const { return cells; }
    
private:
    uint8_t cells[TOTAL_CELLS];
    uint16_t occ_[BOARD_SIZE] = {0};   // 位棋盘掩码（与 cells 同步；见顶部注释）
    uint8_t lineCell[88][15] = {};     // 逐线增量表（S5 第一步：与 cells 双轨；见顶部注释）
    uint16_t lineMask[2][88] = {};     // 逐线颜色掩码（S5 第三步）：lineMask[c][line] 的 bit off
    Move history[TOTAL_CELLS];
    int move_count;
    int current_player;
};

// ============= 评估函数 =============

// 计算单个玩家的棋型总分
int64_t evaluatePatterns(const Board& board, int player, int* outFour = nullptr, int* outOpen3 = nullptr, int* outClosed3 = nullptr);

// 完整评估（当前视角的分数）
int64_t evaluatePosition(const Board& board);

#ifdef GOMOKU_QMS_CHECK
// 候选排序分融合版 vs 旧函数链的逐位差分测试（0 = 一致）
int qmsVerify(int games, int seed);
#endif

#ifdef GOMOKU_GEN_CHECK
// 候选过滤差分：occ 双轨一致 + 位运算膨胀近子集 vs 旧逐格扫描（0 = 一致）
int genVerify(int games, int seed);
#endif

// ============= 候选点生成 =============

std::vector<Move> generateCandidates(Board& board, int maxCandidates, bool isRoot = false);

// ============= 搜索 =============

struct SearchResult {
    int bestX = -1;
    int bestY = -1;
    int64_t bestScore = 0;
    int searchDepth = 0;
    int64_t nodesVisited = 0;
    int64_t elapsedMs = 0;
    bool timedOut = false;
};

// 设置搜索参数
void setDifficulty(Difficulty level);
void setTimeBudget(int ms);

// 获取当前参数
int getMaxDepth();
int getTimeBudgetMs();

// AI 主入口
SearchResult findBestMove(Board& board);

// AI 并行入口（lazy SMP；仅原生构建有效，wasm 下沉到单线程）
// 每线程一份私有 SearchContext（威胁 TT/计数器独立）+ Board 副本，共享无锁主 TT；
// 合并规则：分高 > 深度深 > 节点多 > 主线(0) 优先。numThreads<=1 时等同 findBestMove。
SearchResult findBestMoveParallel(Board& board, int numThreads);

// 上一次并行搜索的合并决策：0 = 参照线程（线程 0）胜出；否则 = 线程数*100 + 贡献
// 「严格更优」结果的辅助线程 id。供并行质量测量（辅助线程增益率）。
int getParallelMergeInfo();

// ============= 调试 =============
int64_t getNodesVisited();
void resetStats();
// 清空置换表（新局 / 悔棋时调用，保证同一局面在干净状态下可复现）
void clearSearchTables();

// 获取最后一次搜索的统计信息
int getLastSearchDepth();
int64_t getLastSearchNodes();
int64_t getLastSearchTimeMs();
// 上一次搜索的根节点评分：处于 [-WIN_THRESHOLD, -(WIN_THRESHOLD-999)] 区间
// 表示「所有着法都已证败」（该结论只在候选完整扫描后才成立）
int64_t getLastSearchScore();
// 当前局面轮走方是否存在连续冲四必胜（VCF），供自检/测试
bool hasVcfWin(Board& board);

// 对「我方走 (x,y) 之后」的局面做对手 VCF/VCT 核杀（b3 同档射程），
// 返回杀距 ply；0 = 预算内证不出杀。供 NNUE 数据标签消毒等取证用途，
// 纯查询 API，不改变搜索行为（内部用棋盘副本，不动调用方局面）。
int probeOpponentKill(const Board& board, int x, int y, int64_t budgetMs);

#endif // GOMOKU_ENGINE_H
