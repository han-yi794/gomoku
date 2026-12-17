# PLAN_T4 — alpha-beta 剪枝族移植（下一阶段设计，2026-12-16）

> 立项依据：PLAN_T3 §8（候选生成线的两个负结果已归档，剩余墙钟大头在 negamax 遍历）+
> AGENTS.md 决策记录「下一批候选：Rapfi 的 futility/move-count 剪枝 ~121+107 elo」。
> 本文只做设计与门禁方案；**20s 决胜 A/B 跑完之前不动代码**（计时测量不可并行）。

## 1. 为什么是这条线

- PLAN_T3 实测：候选生成只占墙钟 ~28%，且其中可省的只剩 5-8%（低于门禁，已收手）。
- 真正量级差在**节点数**：Rapfi d38/3.8M 节点/7.5s vs 我方 d10（裁判位）。我方每节点更贵，
  剪枝带来的边际深度收益比 Rapfi 更大。
- 我方 `negamax` 的结构（engine.cpp L1816 起）恰好是剪枝的最佳宿主：
  **根层 L2060-2076 就是纯 null-window（`-negamax(-WIN-1, -best-1, ...)`）——每个内部节点都是
  cut node**，Rapfi 里 `!PvNode` 的条件在我方几乎恒成立。

## 2. Rapfi 的精确公式（freestyle 规则 = RULE_NB[0]，`D:/refs/rapfi/Rapfi/search/ab/`）

| 剪枝 | elo（Rapfi 自注） | 条件与公式 |
|---|---|---|
| **Step 8 子节点 futility** | ~121 | `!PvNode && eval < MATE_IN_MAX_PLY && beta > MATED_IN_MAX_PLY && eval - futilityMargin(depth-1, cutNode&&!ttHit, improving) >= beta && !(双方双 block4 模式)` → `return eval` |
| **Step 12 move-count** | ~107 | `!RootNode && !db.checkChild && bestValue > MATED_IN_MAX_PLY` → `if (moveCount >= futilityMoveCount(depth, improving)) continue` |
| **Step 7 razoring + VCF** | ~68 | `!PvNode && (alpha < MATE_IN_MAX_PLY \|\| !ttHit) && eval + razorMargin(depth) < alpha` → `return vcfsearch(alpha, alpha+1)` |
| trivial 剪枝 | ~2 | `mt.trivial && depth < TRIVIAL_PRUN_DEPTH` → `continue` |
| null move | ~3 | `!PvNode && !oppo4 && !skipMove && eval >= beta && staticEval >= beta + nullMoveMargin(depth)` |

参数（`parameter.h`，freestyle 列）：

```
FutilityScale[0]=68, FutilityNoTTPenalty[0]=16
futilityMargin(d, noTT, imp) = max((68 - 16*noTT) * (d - imp), 0)          // d 为 Depth（float）
futilityMoveCount(d, imp)     = (3 + int(pow(max(d,0), 1.30))) / (2 - imp) // 整数 depth
razorMargin(d)                = d < 2.6 ? max(0.17*d*d + 15*d + 11, 0) : INFINITE
NMM: NMMDepth=6, NMMSlope=24, NMMFloor=277, NMMHeadroom=38                // null move, d>=6 才启用
```

（`Depth` 在 Rapfi 里是 float；`futilityMargin` 的 `d - improving` 即"剩余 depth 打折 1 ply"。）

## 3. 我方引擎的挂钩点与语义映射（src/engine.cpp）

| Rapfi 概念 | 我方对应 | 位置 |
|---|---|---|
| `!PvNode`（内部 cut 节点） | `depth < g_maxDepth`（与 `generateCandidates(..., isRoot)` 同源） | negamax L1186/L1219 |
| `bestValue > MATED_IN_MAX_PLY`（已找到非败着） | `bestScore > LOSS_SCORE_CEIL`（L719 的败带上界） | move 循环 L1240 起 |
| 根节点 | `depth >= g_maxDepth`（根层单独在 findBestMove 里，**不剪**） | L2060-2076 |
| `eval`（子节点静态评估） | **NNUE 路径**：累加器 push/pop 已增量维护 → 前传可得；**古典路径**：`evaluatePosition` 全盘扫描太贵 → 不启用 futility | L1245/L1260 push/pop；L1205 叶子评估 |
| VCF（razoring 的兜底） | 已有 `vcfSearch`（L1382），限小预算复用 | — |
| TT hit 的 `cutNode && !ttHit` | 我方 TT probe L1209-1216 已能给出 `tt.hit` | — |
| `improving` | 我方无静态 eval 栈 → **先用 `improving=0`（更保守的 margin）**，不新增状态 | — |
| post-scan / 深证复用 negamax | 用 `ctx().inPostScan` 守卫（与现有时序逻辑同源），探针路径不剪 | L126、L2294 |

**尺度重标定（关键）**：Rapfi 的 eval 是百级（margin 68×depth），我方是百万级。
先测我方 eval 的「每 ply 典型分差」分布（`eval` 子命令在 8 个基准位各采 200 个叶子），
以 `FutilityScale_ours = round(68 × typical_swing_ours / typical_swing_rapfi 同量级)` 起步，
再用深度量尺回归——**margin 设太小会把"略优"当"必胜"到处剪，深度虚高但棋力掉**。

## 4. 分片与门禁（每片独立可回退；全部在安静机器、A/B 出结果之后）

| 片 | 内容 | 预期 | 风险 |
|---|---|---|---|
| **P1** | move-count 剪枝：move 循环里 `moveCount >= (3 + d^1.3)/(2-imp)` 且 `bestScore > LOSS_SCORE_CEIL` 且该手 `score < FORCING_FLOOR`（只剪安静手，与威胁收缩同源）时 `continue` | 安静节点 40-60 候选 → ~10-18，节点数 −5~15% | 中（可能藏 refutation） |
| **P2** | razoring-with-VCF：null-window 节点上 `eval + razorMargin(d) < alpha` 且非败带 → `vcfSearch` 小预算证杀，证不出再按 eval 返回 | 大（我方 VCF 现成、语义保守） | 中（VCF 预算吃 Depth） |
| **P3** | 子节点 futility（仅 NNUE 路径）：需要 per-node 静态 eval + TT hit 判据 + 尺度标定 | 大（~121 elo 族） | 高（假胜风险最直接） |
| **P4** | trivial 剪枝 + LMR（需要 reduction LUT：`r = LUT[d] * LUT[moveCount]`） | 中 | 高 |

**每片测量门（顺序固定）**：
1. `gen-check`/`qms-check` 不适用（不动生成），但必须跑一遍确认无副作用（回归不变量）；
2. `depth_bench`（8 位 × 10s）相对**同机器状态基线**：深度总量 ≥ +3% 才继续，≤0 直接回退；
3. `nps` 1×10s 记录；
4. 18 夹具 + offense 9 项 + `test_loss_claims` / `test_diagonal_defense` 语义测试
   （假胜/假败的直接探针——**任一红即回退，不许"先记下再说"**）；
5. 漂移项按 AGENTS.md 协议逐项对手侧深核验（两个评估器一致才算真值）；
6. 过完 1-5 才谈小样本对局（每片 ≥20 局 20s 或复用 A/B 框架）。

**止损规则**：任一片达到第 4 步红、或第 2 步 ≤0、或第 6 步对局不占优 → 该片整体回退并归档负结果（同 PLAN_T3 的留痕格式）。

## 5. 执行前置（现在缺的东西）

1. **A/B 结果**（20s 决胜，~9h）：v8 默认启用是否正确的前提，也是"发布态不应再动"的边界；
2. **基线数据**：A/B 结束后，同机器状态跑 `depth_bench` 8 位 × 10s + `nps` 作为 P1 的对照基线
   （机器计时态必须记录，§20.2 的教训）；
3. **败带回归集（已就位）**：`_dbg/scoreband_check.js`（commit dfd7323）——给 bench 18 个
   夹具加「分数带」断言（MATE_W/MATE_L ≥ 9999743，与 engine.cpp 的 WIN_SCORE_FLOOR 同源；
   ADV_W/ADV_L 评估级；EVEN ±0.1M），期望表与 bench 记录分数逐一核对过，`--selftest` 零 CPU
   自检分类逻辑。原 `test_loss_claims` 的两条语义测试之外，这就是假胜/假败的探针：
   **P1-P4 每片过完第 4 步就要跑一次**（20s 预算），带漂移即回退。

## 6. 风险

1. **假胜/假败直穿 loss-claim 语义**：剪枝在 refutation 之前命中 → 引擎把败局报成和棋。
   P3 风险最高，放最后并配第 5.3 项的败带回归集。
2. **null-window 放大 futility 触发面**：我方内部节点窗口极窄（beta≈alpha），
   `eval - margin >= beta` 比 Rapfi 的 PV 节点更常成立——收益更大，误剪也更快。
3. **与威胁收缩/b3/b4 探针的耦合**：探针依赖完整候选集做杀距比较；剪枝只发生在内部节点，
   但 post-scan/深证复用 negamax → `ctx().inPostScan` 必须守卫。
4. **工时**：P1 ~1h（含门禁）、P2 ~2h、P3 ~3h、P4 ~2h；总计约一个夜班，失败任一片即缩范围。
## 7. P1 实验结果（2026-12-17：**负结果——move-count 剪枝与本引擎的 mate 距离语义不兼容**）

- **做法**（已实现并回退，代码可依 §3 复现）：negamax 走子循环加 move 计数，
  `moveCount >= futilityMoveCount(depth)`（Rapfi `3 + d^1.3` 的 /2 形式）+ 安静手 + 内部节点时剪尾部。
- **收益是真的**：深度量尺（8 位 × 10s，安静机器同状态）**82 → 93（+13.4%）**，节点 −39%。
- **但两个变体都撞红线**：
  - **变体 E**（加「明显败势不剪」守卫 bestScore > -100 万）：夹具 17/18→补 n1 替代后 18/18，
    m13 还顺带修正（自评 -370 万 → -1.1 万，更接近真值 +0.9 万）；
    **但 19 项发布底线红**：EASY 档（maxDepth=4）阈值仅 2-4，浅层每节点只搜 2-3 手，
    「挡竖直活三」改走 (8,8)。对手侧核验：古典认为近似平局（黑 -24.7k vs -23.4k），
    **v8 认定劣 9.7 万**——两个评估器不一致 → 按规程不接受漂移 → 该变体否。
  - **变体 F5**（再加最小深度守卫 depth>=5，护住 EASY/MEDIUM 浅层）：深度 82 → 86（+4.9%），
    **n15 出现稳定假胜**：基线 (5,10) **-126.4 万**（败带）→ F5 (9,6) **+365.3 万**（胜带），
    3/3 次完全确定性复现，不是刀尖混沌。scoreband 门禁（本夜新立的假胜探针）当场抓住。
- **证据强度修正（同日稍后）**：n15 处于「加深边界」（20s 只到 depth 12/13，完整败局要 25-30s），
  **分数带本身随时序态翻转**——同一基线二进制实测既可以 4/4 次 -126.4 万，也在另一轮给出 +258 万。
  故 F5/G 的「n15 假胜」单条证据**弱于原文所述**（窗口内 3/3 确定性成立，但基线自己也会翻）。
  **P1 的否决主证据是变体 E 的确定性战术失败**（EASY 档 10/10 走空强制挡点、真值核验两评估器
  不一致），n15 只是辅证。`_dbg/scoreband_check.js` 已把 n15 降级为 NOMATE（只禁伪造 mate 带）。
- **根因**：本引擎把「输得多慢」编进分值（mate 距离 × 8），必败局面的着法质量全靠安静手的
  subtree 精确比较；move-count 剪枝整条丢弃候选，直接摧毁证败宽度——正是 generateCandidates
  威胁收缩注释里的旧记载（「全剪时 n15/n17 掉出败带」）在 negamax 层的重演。
  「已找到非败着才剪」的守卫救不了：败意要到深层才显现，浅层/中层的剪枝先把树污染了。
- **变体 G（只在明显优势节点剪，bestScore > +50 万）**：深度 82 → **87（+6.1%）**、节点 −36%，
  m13 也正常（(6,4)，-370 万）；**但 n15 仍是假胜**（(9,6) **+149.9 万** vs 基线 (5,10) -126.4 万）。
  **关键认识：守卫是循环的**——要靠「已判定优势」来豁免剪枝，而这个优势判定本身就是被剪枝
  伪造出来的（ hopeful 线的前几层看似优势，剪掉安静尾手后 refutation 消失，候选分数虚高）。
  → 任何以当前分值为条件的豁免都救不了丢弃式剪枝；**P1 三个变体（E/F5/G）同一根因，此线确定性关闭**。
- **结论**：**丢弃候选式的剪枝（move-count / trivial）与本引擎的 mate 距离编码不兼容，此线关闭**。
  对 P2/P3/P4 的教训：优先「省搜索量」而非「丢候选」——razoring-with-VCF（P2，用现成
  vcfSearch 做兜底，语义保守）与 LMR（P4，降深度而非删手）不这类冲突；
  若再试丢弃式剪枝，必须先解决「败带局面零剪枝」的**可判定性**（目前只能靠 bestScore 事后守卫）。
