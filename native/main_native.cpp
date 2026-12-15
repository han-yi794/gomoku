// native/main_native.cpp — 本机原生 CLI（无 Emscripten 依赖）
// 用途：多线程研究平台 + 本机基准（交接文档：多线程先做原生 CLI，浏览器 WASM 受
// Pages 的 COOP/COEP 限制暂不支持 SharedArrayBuffer）。
//
// 命令：
//   gomoku_cli bench [threads]                      — AGENTS.md 夹具 20s 档复现 + 期望校验
//   gomoku_cli search [--threads N] [--budget MS] x,y x,y ...
//                                                    — 播棋后搜索（坐标 0..14，(列,行)）
//   gomoku_cli selfplay [--threads N] [--budget MS] — 机机对局到终局（打印棋谱）
//   gomoku_cli nps [threads] [budget]               — 单步纯节点吞吐测量
//   gomoku_cli eval x,y x,y ...                     — 静态评估对照（古典 vs NNUE 原始分）
//   gomoku_cli dump [--games N] [--budget MS] [--threads T] [--out FILE]
//                                                    — 自对弈采集 NNUE 蒸馏数据
//                                                     （每行：score TAB 特征向量）
#include "engine.h"
#include "nnue.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <random>
#include <string>
#include <vector>

namespace {

struct Fixture {
    const char* tag;
    std::vector<std::pair<int, int>> line;
    int n;
    int expectX, expectY;
    int altX = -1, altY = -1;   // 可选替代期望（m8 持平局：两手皆可，见 AGENTS.md）
};

// AGENTS.md「回归夹具」节的 20s 档期望（game11-m8 为已记录的持平局，(5,9)/(9,5) 皆可；
// battery-n1 的 (7,8)/(8,8) 是同一个对角应手的对称等价点，对手侧 20s 深搜黑分
// -19075 vs -23429（近似平局），2026-12-05 按协议第 3 步确认非劣后开放替代期望）
const std::vector<Fixture>& fixtures() {
    static const std::vector<Fixture> f = {
        {"battery-n1",  {{7,7},{7,6},{6,6},{8,8},{6,7},{8,7},{6,8},{6,9},{6,5},{6,4},{8,6},{9,5},{5,9},{4,10},{5,7},{4,6},{4,8}}, 1, 7, 8, 8, 8},
        {"battery-n13", {{7,7},{7,6},{6,6},{8,8},{6,7},{8,7},{6,8},{6,9},{6,5},{6,4},{8,6},{9,5},{5,9},{4,10},{5,7},{4,6},{4,8}}, 13, 4, 10},
        {"battery-n15", {{7,7},{7,6},{6,6},{8,8},{6,7},{8,7},{6,8},{6,9},{6,5},{6,4},{8,6},{9,5},{5,9},{4,10},{5,7},{4,6},{4,8}}, 15, 5, 10},
        {"battery-n17", {{7,7},{7,6},{6,6},{8,8},{6,7},{8,7},{6,8},{6,9},{6,5},{6,4},{8,6},{9,5},{5,9},{4,10},{5,7},{4,6},{4,8}}, 17, 3, 9},
        {"game11-m8",   {{7,7},{8,7},{8,6},{7,6},{6,6},{8,8},{6,8},{9,5},{6,7},{6,9},{5,7},{7,9},{7,5},{8,4}}, 7, 5, 9, 9, 5},
        {"game11-m10",  {{7,7},{8,7},{8,6},{7,6},{6,6},{8,8},{6,8},{9,5},{6,7},{6,9},{5,7},{7,9},{7,5},{8,4}}, 9, 6, 5, 6, 9},
        {"game11-m12",  {{7,7},{8,7},{8,6},{7,6},{6,6},{8,8},{6,8},{9,5},{6,7},{6,9},{5,7},{7,9},{7,5},{8,4}}, 11, 6, 5, 9, 6},
        {"game12-m13",  {{7,7},{7,8},{8,6},{6,8},{8,8},{9,9},{9,7},{8,7},{9,6},{10,6},{9,5},{9,4},{7,5}}, 13, 6, 4},
        {"game13-m11",  {{7,7},{7,8},{6,8},{5,9},{8,6},{5,10},{9,5},{10,4},{9,7},{10,8},{10,6}}, 11, 5, 11},
        // 进攻夹具（2026-12-11 夜新增）：自对弈电池产出、20s 古典路径复核 9/9 的
        // 「自己绝杀」位——各杀距档位（1/3/7/9/13/15/19）都有代表，引擎必须找到必胜手
        //（mate 分）。回归套件此前只有防守夹具，这两个轴必须都有永久把关。
        {"offense-g1@72",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{9,9},{6,6},{7,6},{7,9},{4,5},{5,7},{5,8},{7,10},{4,8},{6,10},{5,11},{3,8},{6,5},{5,4},{5,10},{7,5},{8,4},{5,3},{5,5},{3,5},{8,6},{8,5},{4,4},{4,6},{3,6},{10,4},{7,11},{6,11},{8,10},{2,4},{1,3},{10,8},{10,9},{8,8},{9,8},{8,7},{10,6},{9,6},{7,4},{9,5},{11,5},{9,7},{9,4},{4,7},{10,5},{8,3},{11,8},{3,7},{2,7},{11,9},{12,7},{13,6},{11,6},{13,8},{6,12},{5,13},{13,7},{11,7},{2,9},{4,10},{12,10},{2,8},{12,5},{10,7}}, 72, 13, 5},
        {"offense-g1@84",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{9,9},{6,6},{7,6},{7,9},{4,5},{5,7},{5,8},{7,10},{4,8},{6,10},{5,11},{3,8},{6,5},{5,4},{5,10},{7,5},{8,4},{5,3},{5,5},{3,5},{8,6},{8,5},{4,4},{4,6},{3,6},{10,4},{7,11},{6,11},{8,10},{2,4},{1,3},{10,8},{10,9},{8,8},{9,8},{8,7},{10,6},{9,6},{7,4},{9,5},{11,5},{9,7},{9,4},{4,7},{10,5},{8,3},{11,8},{3,7},{2,7},{11,9},{12,7},{13,6},{11,6},{13,8},{6,12},{5,13},{13,7},{11,7},{2,9},{4,10},{12,10},{2,8},{12,5},{10,7},{13,5},{14,5},{1,8},{0,9},{9,10},{8,11},{11,10},{10,10},{12,11},{13,12},{12,9},{12,8}}, 84, 12, 13},
        {"offense-g1@90",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{9,9},{6,6},{7,6},{7,9},{4,5},{5,7},{5,8},{7,10},{4,8},{6,10},{5,11},{3,8},{6,5},{5,4},{5,10},{7,5},{8,4},{5,3},{5,5},{3,5},{8,6},{8,5},{4,4},{4,6},{3,6},{10,4},{7,11},{6,11},{8,10},{2,4},{1,3},{10,8},{10,9},{8,8},{9,8},{8,7},{10,6},{9,6},{7,4},{9,5},{11,5},{9,7},{9,4},{4,7},{10,5},{8,3},{11,8},{3,7},{2,7},{11,9},{12,7},{13,6},{11,6},{13,8},{6,12},{5,13},{13,7},{11,7},{2,9},{4,10},{12,10},{2,8},{12,5},{10,7},{13,5},{14,5},{1,8},{0,9},{9,10},{8,11},{11,10},{10,10},{12,11},{13,12},{12,9},{12,8},{12,13},{12,12},{10,11},{11,12},{9,12},{8,13}}, 90, 9, 11},
        {"offense-g2@87",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{4,5},{4,9},{7,6},{8,7},{9,9},{6,6},{7,9},{10,9},{7,10},{5,7},{5,8},{8,11},{4,8},{9,8},{9,10},{8,10},{6,10},{8,8},{11,10},{4,7},{3,8},{2,8},{7,5},{7,4},{6,5},{5,5},{6,11},{6,12},{3,7},{3,9},{4,10},{5,10},{5,4},{3,6},{4,6},{4,3},{10,11},{12,9},{2,9},{11,8},{10,8},{5,12},{13,10},{12,10},{4,12},{11,12},{12,8},{5,11},{5,13},{3,11},{11,7},{10,6},{8,6},{9,7},{11,9},{13,7},{11,5},{9,5},{9,6},{10,3},{9,11},{9,12},{10,12},{10,10},{8,3},{12,6},{10,7},{8,4},{9,4},{10,5},{2,6},{1,5},{7,3},{6,3},{5,2},{13,6},{11,6},{11,3},{13,5}}, 87, 12, 7},
        {"offense-g3@21",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{9,9},{6,6},{7,6},{7,9},{4,5},{4,8},{7,5},{7,4},{6,10},{6,5},{6,11},{6,12},{8,3}}, 21, 4, 10},
        {"offense-g3@27",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{9,9},{6,6},{7,6},{7,9},{4,5},{4,8},{7,5},{7,4},{6,10},{6,5},{6,11},{6,12},{8,3},{4,10},{4,7},{5,7},{8,5},{6,3},{6,4}}, 27, 5, 5},
        {"offense-g3@33",  {{7,7},{7,8},{6,9},{6,7},{8,9},{5,9},{6,8},{5,6},{9,9},{6,6},{7,6},{7,9},{4,5},{4,8},{7,5},{7,4},{6,10},{6,5},{6,11},{6,12},{8,3},{4,10},{4,7},{5,7},{8,5},{6,3},{6,4},{5,5},{5,8},{5,3},{5,4},{3,9},{2,10}}, 33, 5, 11},
        {"offense-g6@118", {{7,7},{6,6},{5,7},{6,7},{6,8},{5,9},{8,6},{4,6},{5,6},{5,5},{6,4},{9,7},{7,9},{7,6},{8,5},{8,4},{5,4},{4,4},{4,7},{6,5},{4,5},{6,3},{3,3},{9,5},{10,6},{8,10},{9,6},{10,7},{8,7},{7,8},{5,8},{3,6},{8,9},{8,8},{10,5},{9,9},{7,11},{9,8},{9,10},{7,3},{5,3},{7,5},{9,3},{11,6},{6,2},{11,7},{10,8},{11,4},{11,5},{10,4},{9,4},{3,7},{6,10},{12,5},{13,4},{3,8},{3,9},{6,9},{10,3},{8,3},{3,4},{3,5},{12,7},{2,3},{2,8},{1,7},{2,6},{2,7},{4,9},{11,8},{11,9},{8,2},{7,4},{11,2},{8,1},{12,2},{10,2},{12,4},{12,3},{2,4},{11,3},{13,3},{2,2},{7,2},{11,1},{4,8},{1,3},{3,1},{5,11},{4,11},{5,10},{4,10},{7,10},{7,12},{4,3},{2,5},{4,2},{3,2},{1,4},{1,5},{10,10},{9,11},{12,9},{12,6},{9,2},{9,1},{12,10},{12,11},{11,10},{13,10},{10,11},{9,12},{14,7},{13,8},{13,11},{14,12},{4,12},{3,13}}, 118, 10, 12},
        {"offense-g6@124", {{7,7},{6,6},{5,7},{6,7},{6,8},{5,9},{8,6},{4,6},{5,6},{5,5},{6,4},{9,7},{7,9},{7,6},{8,5},{8,4},{5,4},{4,4},{4,7},{6,5},{4,5},{6,3},{3,3},{9,5},{10,6},{8,10},{9,6},{10,7},{8,7},{7,8},{5,8},{3,6},{8,9},{8,8},{10,5},{9,9},{7,11},{9,8},{9,10},{7,3},{5,3},{7,5},{9,3},{11,6},{6,2},{11,7},{10,8},{11,4},{11,5},{10,4},{9,4},{3,7},{6,10},{12,5},{13,4},{3,8},{3,9},{6,9},{10,3},{8,3},{3,4},{3,5},{12,7},{2,3},{2,8},{1,7},{2,6},{2,7},{4,9},{11,8},{11,9},{8,2},{7,4},{11,2},{8,1},{12,2},{10,2},{12,4},{12,3},{2,4},{11,3},{13,3},{2,2},{7,2},{11,1},{4,8},{1,3},{3,1},{5,11},{4,11},{5,10},{4,10},{7,10},{7,12},{4,3},{2,5},{4,2},{3,2},{1,4},{1,5},{10,10},{9,11},{12,9},{12,6},{9,2},{9,1},{12,10},{12,11},{11,10},{13,10},{10,11},{9,12},{14,7},{13,8},{13,11},{14,12},{4,12},{3,13},{10,12},{10,9},{11,12},{12,13},{11,11},{11,13}}, 124, 14, 8},
    };
    return f;
}

bool parsePair(const char* s, int& x, int& y) {
    return std::sscanf(s, "%d,%d", &x, &y) == 2;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc < 2) {
        std::printf(
            "usage:\n"
            "  gomoku_cli bench [threads]\n"
            "  gomoku_cli search [--threads N] [--budget MS] x,y x,y ...\n"
            "  gomoku_cli selfplay [--threads N] [--budget MS]\n"
            "  gomoku_cli nps [threads] [budget]\n");
        return 1;
    }
    const std::string cmd = argv[1];
    int level = 2;  // 难度档：--level 0..3（3=超长考）

    // --nnue <path>：所有命令通用的权重加载（先于各解析；默认启用网络路径）
    for (int i = 2; i < argc; i++) {
        const std::string a = argv[i];
        const char* path = nullptr;
        if (a == "--nnue" && i + 1 < argc) path = argv[++i];
        else if (a.rfind("--nnue=", 0) == 0) path = a.c_str() + 7;
        if (path) {
            if (!Nnue::nnueLoad(path)) return 1;
            Nnue::nnueSetEnabled(true);
            std::fprintf(stderr, "[cli] nnue enabled\n");
        }
    }

    // bench [threads]：位置参数，先于通用解析处理
    // nps [threads] [budget]：位置参数，先于通用解析处理
    if (cmd == "nps") {
        const int t = (argc > 2 && std::isdigit((unsigned char)argv[2][0])) ? std::atoi(argv[2]) : 1;
        const int b = (argc > 3 && std::isdigit((unsigned char)argv[3][0])) ? std::atoi(argv[3]) : 20000;
        Board board;
        board.reset();
        setDifficulty(level == 0 ? Difficulty::EASY : level == 1 ? Difficulty::MEDIUM : level == 3 ? Difficulty::LONG : Difficulty::HARD);
        setTimeBudget(b);
        board.makeMove(7, 7);
        board.makeMove(8, 8);
        const SearchResult r = findBestMoveParallel(board, t);
        const double nps = r.elapsedMs > 0 ? 1000.0 * (double)r.nodesVisited / r.elapsedMs : 0.0;
        const int merge = getParallelMergeInfo();
        std::printf("nps threads=%d nodes=%lld ms=%lld -> %.0f nodes/s\n",
                    t, (long long)r.nodesVisited, (long long)r.elapsedMs, nps, merge);
        return 0;
    }

    // match：古典 vs NNUE 同时限对局（换先各半），A/B 判定「不劣于旧」
    if (cmd == "match") {
        int games = 10;
        int matchBudget = 20000;
        int matchThreads = 1;
        std::string nnuePath;
        for (int i = 2; i < argc; i++) {
            const std::string a = argv[i];
            if (a == "--games" && i + 1 < argc) games = std::atoi(argv[++i]);
            else if (a.rfind("--games=", 0) == 0) games = std::atoi(a.c_str() + 8);
            else if (a == "--budget" && i + 1 < argc) matchBudget = std::atoi(argv[++i]);
            else if (a == "--threads" && i + 1 < argc) matchThreads = std::atoi(argv[++i]);
            else if (a == "--nnue" && i + 1 < argc) nnuePath = argv[++i];
            else if (a.rfind("--budget=", 0) == 0) matchBudget = std::atoi(a.c_str() + 9);
            else if (a.rfind("--threads=", 0) == 0) matchThreads = std::atoi(a.c_str() + 10);
            else if (a.rfind("--nnue=", 0) == 0) nnuePath = a.c_str() + 7;
            else { std::fprintf(stderr, "bad argument: %s\n", a.c_str()); return 1; }
        }
        if (nnuePath.empty()) { std::fprintf(stderr, "match needs --nnue <file>\n"); return 1; }

        int classicalWins = 0, nnueWins = 0, draws = 0;
        for (int g = 0; g < games; g++) {
            const bool classicalIsBlack = (g % 2 == 0);
            Board board;
            board.reset();
            clearSearchTables();
            setDifficulty(level == 0 ? Difficulty::EASY : level == 1 ? Difficulty::MEDIUM : level == 3 ? Difficulty::LONG : Difficulty::HARD);
            setTimeBudget(matchBudget);
            int winner = 0;
            while (board.moveCount() < TOTAL_CELLS) {
                const int player = board.getPlayer();
                const bool useNnue = (player == BLACK) != classicalIsBlack;  // 异或：黑方持古典?
                Nnue::nnueSetEnabled(useNnue);
                const SearchResult r = findBestMoveParallel(board, matchThreads);
                if (r.bestX < 0) break;
                board.makeMove(r.bestX, r.bestY);
                if (board.checkWin(r.bestX, r.bestY) != 0) { winner = player; break; }
            }
            Nnue::nnueSetEnabled(false);
            if (winner == 0) draws++;
            else if ((winner == BLACK) == classicalIsBlack) classicalWins++;
            else nnueWins++;
            std::fprintf(stderr, "game %d/%d: %s (classical black=%d)\n", g + 1, games,
                         winner == 0 ? "draw" : (winner == BLACK ? "black wins" : "white wins"),
                         classicalIsBlack ? 1 : 0);
        }
        std::printf("match: classical=%d nnue=%d draws=%d (of %d)\n",
                    classicalWins, nnueWins, draws, games);
        return 0;
    }

    // probe：replay 后对指定候选做对手核杀（返回杀距 ply，0 = 证不出杀）
    if (cmd == "probe") {
        int probeBudget = 5000;
        int px = -1, py = -1;
        std::vector<std::pair<int, int>> mv;
        for (int i = 2; i < argc; i++) {
            const std::string a = argv[i];
            int x, y;
            if (std::sscanf(a.c_str(), "%d,%d", &x, &y) == 2 && a.find(",") != std::string::npos) mv.emplace_back(x, y);
            else { std::fprintf(stderr, "bad argument: %s\n", a.c_str()); return 1; }
        }
        if (mv.size() < 1) { std::fprintf(stderr, "usage: probe x,y [moves...]\n"); return 1; }
        px = mv[0].first; py = mv[0].second;
        Board board;
        board.reset();
        for (size_t i = 1; i < mv.size(); i++) board.makeMove(mv[i].first, mv[i].second);
        const int plies = probeOpponentKill(board, px, py, probeBudget);
        std::printf("probe (%d,%d): killPlies=%d (budget=%dms)\n", px, py, plies, probeBudget);
        return 0;
    }

    // nnue-check：增量累加器差分测试（累加器 vs 全量提取，逐 push/pop 比对）
    // qms-check：候选排序分融合扫描 vs 旧函数链的差分测试（仅插桩构建）
#ifdef GOMOKU_QMS_CHECK
    if (cmd == "qms-check") {
        int games = 200;
        int seed = 1;
        for (int i = 2; i < argc; i++) {
            const std::string a = argv[i];
            if (a == "--games" && i + 1 < argc) games = std::atoi(argv[++i]);
            else if (a == "--seed" && i + 1 < argc) seed = std::atoi(argv[++i]);
            else { std::fprintf(stderr, "bad argument: %s\n", a.c_str()); return 1; }
        }
        const int mismatches = qmsVerify(games, seed);
        std::printf("qms-check: games=%d seed=%d mismatches=%d\n", games, seed, mismatches);
        return mismatches == 0 ? 0 : 2;
    }
#endif

// gen-check：候选过滤差分（occ 双轨 + 位运算膨胀近子集，仅插桩构建）
#ifdef GOMOKU_GEN_CHECK
    if (cmd == "gen-check") {
        int games = 300;
        int seed = 1;
        for (int i = 2; i < argc; i++) {
            const std::string a = argv[i];
            if (a == "--games" && i + 1 < argc) games = std::atoi(argv[++i]);
            else if (a == "--seed" && i + 1 < argc) seed = std::atoi(argv[++i]);
            else { std::fprintf(stderr, "bad argument: %s\n", a.c_str()); return 1; }
        }
        const int mismatches = genVerify(games, seed);
        std::printf("gen-check: games=%d seed=%d mismatches=%d\n", games, seed, mismatches);
        return mismatches == 0 ? 0 : 2;
    }
#endif

    if (cmd == "nnue-check") {
        int moves = 200;
        int seed = 1;
        int open = 0;
        const char* fromMoves = nullptr;
        for (int i = 2; i < argc; i++) {
            const std::string a = argv[i];
            if (a == "--moves" && i + 1 < argc) moves = std::atoi(argv[++i]);
            else if (a == "--seed" && i + 1 < argc) seed = std::atoi(argv[++i]);
            else if (a == "--open" && i + 1 < argc) open = std::atoi(argv[++i]);
            else if (a == "--from" && i + 1 < argc) fromMoves = argv[++i];
            // 2026-12-12: --nnue 已被 main() 顶部的通用预扫描消费（加载权重），
            // 这里必须跳过该对参数，否则 nnue-check 永远无法带权 run——而空载的
            // nnueVerifyAccumulator 是空转（mismatches 恒 0），"差分 0 失配"会变成假门禁。
            else if (a == "--nnue" && i + 1 < argc) { ++i; continue; }
            else if (a.rfind("--nnue=", 0) == 0) { continue; }
            else { std::fprintf(stderr, "bad argument: %s\n", a.c_str()); return 1; }
        }
        Board board;
        board.reset();
        if (fromMoves) {
            const char* p = fromMoves;
            while (*p) {
                int fx, fy;
                int n = 0;
                if (std::sscanf(p, "%d,%d%n", &fx, &fy, &n) != 2) break;
                board.makeMove(fx, fy);
                p += n;
                while (*p == ' ') p++;
            }
        }
        // 可选：先随机走 open 手（覆盖中局局面），确定性 RNG
        std::mt19937 rng((unsigned)seed * 747796405u + 2891336453u);
        for (int om = 0; om < open; om++) {
            std::vector<std::pair<int, int>> cells;
            for (int y = 0; y < BOARD_SIZE; y++) {
                for (int x = 0; x < BOARD_SIZE; x++) {
                    if (board.get(x, y) != 0) continue;
                    for (int dy = -2; dy <= 2; dy++) {
                        for (int dx = -2; dx <= 2; dx++) {
                            if (dx == 0 && dy == 0) continue;
                            if (board.inBounds(x + dx, y + dy) && board.get(x + dx, y + dy) != 0) { cells.emplace_back(x, y); dx = 99; break; }
                        }
                    }
                }
            }
            if (cells.empty()) break;
            const auto& c = cells[rng() % cells.size()];
            board.makeMove(c.first, c.second);
        }
        int detail = -1;
        const int mismatches = Nnue::nnueVerifyAccumulator(board, moves, seed, &detail);
        std::printf("nnue-check: moves=%d seed=%d open=%d mismatches=%d firstIdx=%d\n",
                    moves, seed, open, mismatches, detail);
        return mismatches == 0 ? 0 : 2;
    }

    // dump：自对弈采集 NNUE 蒸馏数据（每步：局面特征 + 该局面引擎根评分）
    if (cmd == "dump") {
        int games = 10;
        int dumpBudget = 20000;
        int dumpThreads = 1;
        int openMoves = 0;
        bool sanitize = false;
        std::string outPath = "nnue_dump.txt";
        for (int i = 2; i < argc; i++) {
            const std::string a = argv[i];
            if (a == "--games" && i + 1 < argc) games = std::atoi(argv[++i]);
            else if (a.rfind("--games=", 0) == 0) games = std::atoi(a.c_str() + 8);
            else if (a == "--budget" && i + 1 < argc) dumpBudget = std::atoi(argv[++i]);
            else if (a == "--threads" && i + 1 < argc) dumpThreads = std::atoi(argv[++i]);
            else if (a == "--out" && i + 1 < argc) outPath = argv[++i];
            else if (a == "--open" && i + 1 < argc) openMoves = std::atoi(argv[++i]);
            else if (a == "--sanitize") sanitize = true;
            else if (a == "--nnue") { ++i; }        // 已被预扫描处理
            else if (a.rfind("--nnue=", 0) == 0) {}
            else if (a.rfind("--budget=", 0) == 0) dumpBudget = std::atoi(a.c_str() + 9);
            else if (a.rfind("--threads=", 0) == 0) dumpThreads = std::atoi(a.c_str() + 10);
            else if (a.rfind("--out=", 0) == 0) outPath = a.c_str() + 6;
            else {
                std::fprintf(stderr, "bad argument: %s\n", a.c_str());
                return 1;
            }
        }
        std::FILE* f = std::fopen(outPath.c_str(), "w");
        if (!f) {
            std::fprintf(stderr, "cannot open %s\n", outPath.c_str());
            return 1;
        }
        std::fprintf(f, "# NNUE dump v0: label=root search score (side-to-move perspective)\n");
        std::fprintf(f, "# features: [us 8 pattern types x 3 zones][opp 8x3][stm_white=1][move_count]\n");
        std::fprintf(f, "# dim=%d score<TAB>f0 f1 ... f%d\n", Nnue::FEATURE_DIM, Nnue::FEATURE_DIM - 1);

        int feats[Nnue::FEATURE_DIM];
        long long lines = 0;
        long long sanitizedL1 = 0, sanitizedL2 = 0;   // 标签消毒计数（L1 探针 / L2 深验）
        for (int g = 0; g < games; g++) {
            Board board;
            board.reset();
            clearSearchTables();
            setDifficulty(level == 0 ? Difficulty::EASY : level == 1 ? Difficulty::MEDIUM : level == 3 ? Difficulty::LONG : Difficulty::HARD);
            setTimeBudget(dumpBudget);
            // 随机开局（--open N）：每局先随机走 N 手再进入自对弈——修正深标签
            // 对局过短的分布偏移。确定性 RNG（同种子同数据）。
            std::mt19937 rng((unsigned)g * 2654435761u + 12345u);
            for (int om = 0; om < openMoves; om++) {
                const int player = board.getPlayer();
                const int opp = (player == 1) ? 2 : 1;
                std::vector<std::pair<int, int>> cells;
                for (int y = 0; y < BOARD_SIZE; y++) {
                    for (int x = 0; x < BOARD_SIZE; x++) {
                        if (board.get(x, y) != 0) continue;
                        bool near = false;
                        for (int dy = -2; dy <= 2 && !near; dy++) {
                            for (int dx = -2; dx <= 2; dx++) {
                                if (dx == 0 && dy == 0) continue;
                                if (board.inBounds(x + dx, y + dy) && board.get(x + dx, y + dy) != 0) { near = true; break; }
                            }
                        }
                        if (near) cells.emplace_back(x, y);
                    }
                }
                if (cells.empty()) break;
                const auto& cell = cells[rng() % cells.size()];
                board.makeMove(cell.first, cell.second);
                (void)opp;
                if (board.checkWin(cell.first, cell.second) != 0) break;
            }
            while (board.moveCount() < TOTAL_CELLS) {
                Nnue::extractFeatures(board, feats);
                const SearchResult r = findBestMoveParallel(board, dumpThreads);
                if (r.bestX < 0) break;
                // 标签行：当前局面的根评分（走子方视角）；终局分可能是 mate 分，训练端处理
            // 标签消毒（--sanitize）：
            //   L1（原有）教师挑出的着法被对手 VCF/VCT 探针证杀（b3 同档射程）→ 标签
            //     封顶到该杀距的 mate 分值——消除「过自信送杀」的训练噪声。
            //   L2（2026-11-28 B 档）：L1 盖不住的深杀（m12 (7,5) 类——需对手 13.5s
            //     全引擎深搜才证）。对「标签偏乐观 + 对手盘面有威胁结构」的局面做一次
            //     对手侧全引擎深搜复核：证杀则封顶。教师自己看不见的杀会把过自信标签
            //     蒸馏进网络（m12 就是这么坏的），这是标签治理。
            int64_t label = r.bestScore;
            if (sanitize && r.bestX >= 0) {
                const int plies = probeOpponentKill(board, r.bestX, r.bestY, dumpBudget > 2000 ? 3000 : 1000);
                if (plies > 0) {
                    const int k = plies < 32 ? plies : 32;
                    const int64_t killValue = -(WIN_THRESHOLD - 1 - (int64_t)k * 8);
                    if (killValue < label) label = killValue;
                    sanitizedL1++;
                } else if (label > -3000000) {
                    // 闸门：标签已经够负（教师看得见危险）就不花深验预算；对手盘面必须
                    // 有实质威胁结构（活四/冲四/活三/下一手可成的四威胁）才值得复核。
                    const int* oppFeat = feats + Nnue::PATTERN_NB * Nnue::ZONE_NB;
                    int threat = 0;
                    for (int z = 0; z < Nnue::ZONE_NB; z++) {
                        threat += oppFeat[Nnue::OPEN4 * Nnue::ZONE_NB + z]
                                + oppFeat[Nnue::CLOSED4 * Nnue::ZONE_NB + z]
                                + oppFeat[Nnue::OPEN3 * Nnue::ZONE_NB + z]
                                + oppFeat[Nnue::O4THREAT * Nnue::ZONE_NB + z]
                                + oppFeat[Nnue::C4THREAT * Nnue::ZONE_NB + z];
                    }
                    if (threat > 0) {
                        board.makeMove(r.bestX, r.bestY);
                        const int64_t savedBudget = getTimeBudgetMs();
                        int verifyBudget = dumpBudget * 3 / 2;
                        if (verifyBudget > 20000) verifyBudget = 20000;
                        setTimeBudget(verifyBudget);
                        const SearchResult r2 = findBestMoveParallel(board, 1);
                        setTimeBudget(savedBudget);
                        board.undo();
                        // 证杀判别：mate 分恒 > WIN_THRESHOLD-1000（古典评估被 clamp 在下方）
                        if (r2.bestX >= 0 && r2.bestScore > WIN_THRESHOLD - 1000) {
                            const int64_t cap = -r2.bestScore;   // 走子方视角的负 mate 值
                            if (cap < label) { label = cap; sanitizedL2++; }
                        }
                    }
                }
            }
            std::fprintf(f, "%lld\t", (long long)label);
                for (int i = 0; i < Nnue::FEATURE_DIM; i++) {
                    std::fprintf(f, "%s%d", i ? " " : "", feats[i]);
                }
                std::fprintf(f, "\n");
                lines++;
                board.makeMove(r.bestX, r.bestY);
                if (board.checkWin(r.bestX, r.bestY) != 0) break;   // 分出了胜负即止
            }
            std::fprintf(stderr, "game %d/%d done (%d moves, %lld lines total)\n",
                         g + 1, games, board.moveCount(), lines);
        }
        std::fclose(f);
        std::printf("dump done: %s (%lld lines, dim=%d, sanitized L1=%lld L2=%lld)\n",
                    outPath.c_str(), lines, Nnue::FEATURE_DIM, sanitizedL1, sanitizedL2);
        return 0;
    }

    
    // 公共参数解析
    int threads = 1;
    int budget = 20000;
    std::vector<std::pair<int, int>> moves;
    for (int i = 2; i < argc; i++) {
        const std::string a = argv[i];
        // bench 的位置线程参数已被快路消费，通用解析跳过它
        if (cmd == "bench" && i == 2 && std::isdigit((unsigned char)a[0])) continue;
        if (a == "--nnue") { ++i; continue; }       // 已被预扫描处理
        if (a.rfind("--nnue=", 0) == 0) continue;
        if (a == "--level" && i + 1 < argc) { level = std::atoi(argv[++i]); continue; }
        if (a == "--threads" && i + 1 < argc) threads = std::atoi(argv[++i]);
        else if (a == "--budget" && i + 1 < argc) budget = std::atoi(argv[++i]);
        else if (a.rfind("--threads=", 0) == 0) threads = std::atoi(a.c_str() + 10);
        else if (a.rfind("--budget=", 0) == 0) budget = std::atoi(a.c_str() + 10);
        else {
            int x, y;
            if (!parsePair(a.c_str(), x, y)) {
                std::fprintf(stderr, "bad argument: %s\n", a.c_str());
                return 1;
            }
            moves.emplace_back(x, y);
        }
    }
    if (cmd == "bench" && argc > 2 && std::isdigit((unsigned char)argv[2][0])) {
        threads = std::atoi(argv[2]);
    }

    // feat：输出局面的 62 维 NNUE 特征（标签采集用；与 extractFeatures 逐位一致）
    if (cmd == "feat") {
        Board board;
        board.reset();
        for (const auto& m : moves) {
            if (!board.makeMove(m.first, m.second)) {
                std::fprintf(stderr, "illegal move (%d,%d)\n", m.first, m.second);
                return 1;
            }
        }
        int feats[Nnue::FEATURE_DIM];
        Nnue::extractFeatures(board, feats);
        std::printf("feat:");
        for (int i = 0; i < Nnue::FEATURE_DIM; i++) std::printf(" %d", feats[i]);
        std::printf("\n");
        return 0;
    }

    // eval：静态评估对照（古典 evaluatePosition vs NNUE 原始分，同行棋方视角）
    // 评估轴测量工具：不经过搜索直接比较两套评估对同一局面的给分。
    // 注意：evaluatePosition 是统一入口，NNUE 开启时会走累加器路径（读到未 reset 的
    // 默认累加器 = 垃圾值），故古典读数必须先临时关网。
    if (cmd == "eval") {
        Board board;
        board.reset();
        for (const auto& m : moves) {
            if (!board.makeMove(m.first, m.second)) {
                std::fprintf(stderr, "illegal move (%d,%d)\n", m.first, m.second);
                return 1;
            }
        }
        const bool nnueWas = Nnue::nnueEnabled();
        if (nnueWas) Nnue::nnueSetEnabled(false);
        const int64_t ce = evaluatePosition(board);
        if (nnueWas) Nnue::nnueSetEnabled(true);
        std::printf("eval: classical=%lld", (long long)ce);
        if (nnueWas) std::printf(" nnue=%lld", (long long)Nnue::nnueEvaluate(board));
        std::printf(" side=%d moves=%d\n", board.getPlayer(), board.moveCount());
        return 0;
    }

    if (cmd == "bench") {
        std::printf("=== bench (threads=%d, budget=20000ms) ===\n", threads);
        int pass = 0;
        for (const Fixture& fx : fixtures()) {
            Board board;
            board.reset();
            clearSearchTables();   // 与 wasm 测试的 initGame 对齐：夹具间 TT 不互渗
            setDifficulty(level == 0 ? Difficulty::EASY : level == 1 ? Difficulty::MEDIUM : level == 3 ? Difficulty::LONG : Difficulty::HARD);
            setTimeBudget(20000);
            for (int i = 0; i < fx.n; i++) board.makeMove(fx.line[i].first, fx.line[i].second);
            SearchResult r = findBestMoveParallel(board, threads);
            const bool ok = (r.bestX == fx.expectX && r.bestY == fx.expectY) ||
                           (fx.altX >= 0 && r.bestX == fx.altX && r.bestY == fx.altY);
            if (ok) pass++;
            const double nps = r.elapsedMs > 0 ? 1000.0 * (double)r.nodesVisited / r.elapsedMs : 0.0;
            const int merge = getParallelMergeInfo();
            std::printf("%-6s %-12s move=(%d,%d) expect=(%d,%d) score=%lld depth=%d nodes=%lld ms=%lld nps=%.0f merge=%d\n",
                        ok ? "PASS" : "DIFF", fx.tag, r.bestX, r.bestY, fx.expectX, fx.expectY,
                        (long long)r.bestScore, r.searchDepth, (long long)r.nodesVisited,
                        (long long)r.elapsedMs, nps, merge);
        }
        std::printf("=== bench: %d/%d pass ===\n", pass, (int)fixtures().size());
        return pass == (int)fixtures().size() ? 0 : 2;
    }

    if (cmd == "search") {
        Board board;
        board.reset();
        setDifficulty(level == 0 ? Difficulty::EASY : level == 1 ? Difficulty::MEDIUM : level == 3 ? Difficulty::LONG : Difficulty::HARD);
        setTimeBudget(budget);
        for (const auto& m : moves) {
            if (!board.makeMove(m.first, m.second)) {
                std::fprintf(stderr, "illegal move (%d,%d)\n", m.first, m.second);
                return 1;
            }
        }
        SearchResult r = findBestMoveParallel(board, threads);
        std::printf("move=(%d,%d) score=%lld depth=%d nodes=%lld ms=%lld timedOut=%d\n",
                    r.bestX, r.bestY, (long long)r.bestScore, r.searchDepth,
                    (long long)r.nodesVisited, (long long)r.elapsedMs, r.timedOut ? 1 : 0);
        return 0;
    }

    if (cmd == "selfplay") {
        Board board;
        board.reset();
        setDifficulty(level == 0 ? Difficulty::EASY : level == 1 ? Difficulty::MEDIUM : level == 3 ? Difficulty::LONG : Difficulty::HARD);
        setTimeBudget(budget);
        std::printf("# selfplay threads=%d budget=%dms\n", threads, budget);
        int ply = 0;
        while (board.moveCount() < TOTAL_CELLS) {
            SearchResult r = findBestMoveParallel(board, threads);
            if (r.bestX < 0) break;
            const int player = board.getPlayer();
            board.makeMove(r.bestX, r.bestY);
            std::printf("%d,%d %d %d %lld %d\n", r.bestX, r.bestY, player,
                        r.searchDepth, (long long)r.bestScore, (int)r.nodesVisited);
            if (board.checkWin(r.bestX, r.bestY) != 0) {
                std::printf("# game over: player %d wins at ply %d\n", player, ply + 1);
                return 0;
            }
            ply++;
        }
        std::printf("# game over: draw\n");
        return 0;
    }

std::fprintf(stderr, "unknown command: %s\n", cmd.c_str());
    return 1;
}