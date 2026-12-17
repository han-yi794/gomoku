# HANDOFF V7 — NNUE v7 攻坚交接（2026-11-27）

> 用途：换一台电脑后按本文档原地续跑。**先读 AGENTS.md「NNUE 决策记录 / A1 三个阶段」**（决策与理由是唯一权威源），本文档只讲「现在在哪、下一步怎么点鼠标」。

## 0. 一句话现状

NNUE v7（30s 教师深标签）**探针已验证立论成功**：2s 档零败占优（0:3+7D）、5s 档 3:5+2D 占优、**m12 夹具（v4 以来挡默认启用的硬败着）已修复**。当前后台有 3 路 30s 续采（v7d/e/f）+ 1 个探针 20s 档 A/B 在跑；数据到量后训练正式 v7 → 完整判定链 → 协议发布。

## 1. 新电脑环境准备（照做，全绿后再动代码）

```powershell
git clone <repo-url> D:\gomoku; cd D:\gomoku
git checkout handoff/nnue-v7          # 本分支：含 v7 采集数据与探针产物（见 §3）
git config user.name han-yi794; git config user.email han-yi794@users.noreply.github.com
# 工具链（若已在本机装好则跳过；新机装法见 §6.7）：
#   - Emscripten：emsdk zip 解压到 D:\emsdk，emsdk_env.ps1 拷进 D:\emsdk\
#   - MinGW：winlibs 便携 zip，解压到 D:\mingw（见 §6.7 完整配方）
pwsh -ExecutionPolicy Bypass -File native\build_native.ps1   # 原生 CLI（先于一切测量）
pwsh -ExecutionPolicy Bypass -File build.ps1                 # wasm（node 测试用）
node test_engine.js; node test_session_state.js; node test_loss_claims.js   # 各 <1min，须 exit 0
node test_diagonal_defense.js                                 # ~10min，19 项全 PASS
node _dbg/fixtures_replay.js 20000                            # 古典夹具，须 8/9（m8 (5,9) 为已知平局差异）
```

## 2. 代码状态（全部已提交、已推送）

- main = 7657b8b 之后的 0fc4bc9：优化后的累加器（快照恢复 + 威胁差分精确化）+ v6 内嵌权重 + 已验证 wasm。4 套古典测试全 exit 0、古典夹具 8/9 = b1-B 以来既定基线。
- **速度轴已闭合**：NNUE 吞吐达古典 97%（77k vs 74-80k nps，原 59%）；差分测试（`gomoku_cli.exe nnue-check --moves 150 --seed 7 --open 9`）零失配。
- 提交链要义：c9e8d31（v6 权重）→ afd1b8b（威胁差分精确化）→ 635e5a7（快照恢复，m12 达深度 10）→ ffcbcaa/eab376f（分层确诊 + A/B 重测）→ 7657b8b（v7 探针立论）。

## 3. 本分支强制入库的产物（平时 gitignored，仅供交接，**勿合并回 main**）

- `native/nnue/dump_v7.txt / dump_v7b.txt / dump_v7c.txt`：30s 消毒标签共 1286 行（服务重启中断幸存；后续局在 v7d/e/f 继续采，完成后再推）。
- `native/nnue/nnue_v7p.bin`：v7 探针权重（1283 行 30s 标签训练，val_mse 0.139）。
- `_dbg/mix_v7.js`：混合集生成器（读全部 dump_v7*，输出 `_dbg/mix_v7.txt`；mix_v7.txt 不入库，新机器上重跑一次生成）。`_dbg/native_fixtures_replay.js`、`_dbg/verify_drift.js`：原生夹具复现 + 协议核验（均支持 `--nnue` 任意权重路径）。
- `_dbg/fixtures_replay.js`：古典（wasm，NNUE 关）夹具复现——§1 引用的那个，此前漏提交（新机上手会 file not found），2026-11-27 补入库。`node _dbg/fixtures_replay.js 20000`：电池 n1/n13/n15/n17 + 第 11 局 m8/m10/m12 + 第 13 局 m12；本机实测 6/8 命中、m8 `(5,9)` 为 §7 已知平局差异（文档口径 8/9）。
- `_dbg/mix_v7.js`：2026-11-28 改为拼入 v7e/v7f，基础档缺失时跳过（配合降量重采）。
- **线上体验 NNUE（2026-11-28）**：Pages 已切到本分支；wasm 单文件已带 NNUE（`package.ps1` 修好 flag，默认关、古典路径实测逐位不变）。体验法：控制台 `Module._wasmNnueEnableEmbedded()` 返回 `1` 后点"新游戏"；关闭 `Module._wasmNnueSetEnabled(0)` 或刷新。当前内嵌权重 = v6。

## 4. 后台任务（换机后按需重启）

```powershell
# 30s 续采（三路并行，4 核机）：
native\gomoku_cli.exe dump --games 12 --budget 30000 --open 8 --sanitize --out native/nnue/dump_v7d.txt
native\gomoku_cli.exe dump --games 12 --budget 30000 --open 8 --sanitize --out native/nnue/dump_v7e.txt
native\gomoku_cli.exe dump --games 12 --budget 30000 --open 8 --sanitize --out native/nnue/dump_v7f.txt
# 探针 20s 档 A/B（无人值守 ~3-4h，与采集并行会互相拖慢）：
native\gomoku_cli.exe match --games 10 --budget 20000 --nnue _dbg/nnue_v7p.bin
```
> dump 按局落盘，重启最多丢当前一局；数据文件 `native/nnue/*.txt` 是 gitignored，续采完记得补推本分支。

## 5. v7 正式训练与判定链（数据到 ~3000 行后执行）

```powershell
cd D:\gomoku
node _dbg/mix_v7.js                                   # 生成 _dbg/mix_v7.txt
python native/nnue/train.py --data _dbg/mix_v7.txt --out _dbg/nnue_v7.bin --iters 6000
# 快速体检（5 分钟）：
native\gomoku_cli.exe nnue-check --moves 150 --seed 7 --open 9        # mismatches 必须 0
native\gomoku_cli.exe nps 1 10000; native\gomoku_cli.exe nps 1 10000 --nnue _dbg/nnue_v7.bin
$env:NNUE_BIN="D:/gomoku/_dbg/nnue_v7.bin"; node _dbg/native_fixtures_replay.js 20000
# → 看 m12 是否仍选 (6,5)、n15  drift、m10/m11 已知轻漂移；更新 _dbg/verify_drift.js 的 CASES 新选点后跑协议核验
node _dbg/verify_drift.js
```
**通过标准（沿用协议）**：m12 必须选 (6,5) 或其新选点经黑方 20s 深搜不劣于 (6,5)；每个新漂移点都要有对手侧真值；n17 仍落败带。

然后换嵌权重并重跑 A/B 三档（2s ~20min、5s ~2h、20s ~3h，机器空闲时串行）：
```powershell
python native/nnue/export_weights_header.py --bin _dbg/nnue_v7.bin --out src/nnue_weights.h
pwsh -ExecutionPolicy Bypass -File build.ps1; pwsh -ExecutionPolicy Bypass -File native\build_native.ps1
native\gomoku_cli.exe match --games 10 --budget 2000  --nnue _dbg/nnue_v7.bin
native\gomoku_cli.exe match --games 10 --budget 5000  --nnue _dbg/nnue_v7.bin
native\gomoku_cli.exe match --games 10 --budget 20000 --nnue _dbg/nnue_v7.bin
```
全过 → 按 AGENTS.md「发布流程」升构建号 + CI + Pages；把 nnue_v7.bin 提交到 `native/nnue/`（上一版权重都在那里）。

## 6. 陷阱清单（都是血泪，逐条照做）

1. **PowerShell 变量不拆 argv**：`$H="7,7 8,7 ..."` 后 `cmd $H` 会整串当一个参数——CLI 只解析到第一对坐标，测量静默作废。含棋谱的测量**只准**字面量或 node 脚本（execSync 整串交 cmd.exe 正确分词）。
2. **`_dbg/` 与 `native/nnue/*.txt` 是 gitignored**：探针权重/数据在 `_dbg/`，正式权重才进 `native/nnue/*.bin`。
3. **wasm / native 双轨**：改了 `src/` 必须两个都重建（`build.ps1` + `native\build_native.ps1`）；夹具复现走 wasm（`nnue_fixtures_replay.js` 启用内嵌权重），原生选点用 `native_fixtures_replay.js`（`--nnue` 指定 bin）——**两者选点可能因时序/nps 差异而不同，以原生为准核验，wasm 用于发布前全链**。
4. **原生 eval 命令**：`gomoku_cli.exe eval --nnue <bin> x,y ...`（静态对照；evaluatePosition 是统一入口，NNUE 开启时读未 reset 的默认累加器出垃圾值——CLI 已处理，勿再「修」）。
5. **别边采集边跑计时敏感的夹具复现**：CPU 争抢会改选点。
6. AGENTS.md「引擎行为契约」「回归夹具」两节是硬规矩——改引擎/换评估必跑。
7. **计时敏感测量的负载敏感性（2026-11-28 新发现，血泪）**：同一搜索（m12 后白 `(6,5)`、黑古典 20s）在两路采集并行时得 +253 万、单路时得 -148 万——±400 万摆动。后果：① **对手侧漂移核验（黑方分对比）必须在安静机器上跑**（采集全完之后），今天忙时跑出的非 mate 分数一律作废重测；② mate 证杀类结论鲁棒（`(7,5)` → +9999751 两次一致），可作数；③ 安静环境下每个漂移点复跑两次取稳定值再判定。
7. **新机工具链装法（2026-11-28 本机实测）**：**别再试 winlibs**——这台机器的网络把 GitHub release 资产 CDN 拉黑了（100 秒 0 字节，浏览器和 `gh release download` 同样卡死）。已验证可行路线是 MSYS2：
   - 下载 `msys2-base-x86_64-*.tar.xz`（repo.msys2.org/distrib/x86_64/，列表面页可看）：`curl.exe --ssl-no-revoke -C - --max-time 240 -sS -o D:\msys2-base.tar.xz <url>`——本网络每 ~35MB 断一次，`-C -` 续传循环约 15~20 次拿全（`.zst` 版同理，但见下一步）；
   - **Windows 自带 tar 解不了 zst/xz**（外挂 `zstd`/`xz` 程序不存在）——用 Python（本机有 3.12）：`python -c "import tarfile; tarfile.open(r'D:\msys2-base.tar.xz','r:xz').extractall(r'D:\msys2')"`；
   - 解压得到 `D:\msys2\msys64\`（msys2 的根，**别拍平**）；首跑 `& D:\msys2\msys64\usr\bin\bash.exe -lc "pacman -Sy --noconfirm mingw-w64-ucrt-x86_64-gcc"`（首跑自动初始化 keyring；包都小，断了重跑就行）；
   - `native\build_native.ps1` 已能自动找到 `D:\msys2\msys64\ucrt64\bin\g++.exe`；emsdk 仍走 zip 解压 `D:\emsdk`。
   - 两个坑：(a) g++ 的子进程 `cc1plus` 在 `lib/gcc/…` 下，依赖 DLL 靠 PATH 找——构建脚本已自动把该 bin 前置 PATH（手动编译时同样要加）；(b) `native\gomoku_cli.exe` 全静态链接、**不依赖 PATH**，可直接后台跑。

## 9. 过夜自主计划（2026-11-28 深夜 → 次日；用户睡觉中，质量优先）

**数据缺口（已确认）**：mix 的基础档 `native/nnue/dump_v2/4/6/v6deep.txt` 从未入库（gitignored，只 force-add 过 v7 探针产物），原机不可达，`mix_v7.js` 原样跑不了。适配：按 AGENTS.md 决策记录里各档的采集命令**降量重采**（`_dbg/regen_base_tiers.ps1`：v2 40 局 300ms、v4 12 局 800ms、v6 25 局 3s 消毒、v6deep 10 局 10s 消毒）——**结构不变**（浅/中/深三档齐全、深档 ×3 加权、消毒与随机开局标志与原采集一致），仅总量约为原设计的 1/2；判证质量由门禁保证，不由数据量保证。

**执行序**：① v7d/e/f 采集 + 探针 20s A/B 跑完（后台）→ ② `regen_base_tiers.ps1` 四路并行 → ③ `node _dbg/mix_v7.js` → `python native/nnue/train.py --iters 6000` → ④ `nnue-check`（mismatches 必须 0）→ nps 对比 → ⑤ 原生夹具（**m12 必须选 `(6,5)`**）→ ⑥ `verify_drift.js` 三处漂移点**对手侧古典真值**核验 → ⑦ 2s / 5s 三档 A/B（每档 10 局换先）。

**质量红线（用户指示：质量优先，逐条遵守）**：
1. 门禁一道不减：差分 0 失配、m12 夹具、漂移点逐项对手侧核验，缺一即判不过；
2. **边缘结果一律判不过**（打平/轻劣都算不过，不做"差不多"解释；每处漂移必须有黑方古典 20s 深搜分数对比）；
3. A/B 样本不缩水：每档 10 局换先；若 12h 窗口装不下 20s 档，就留到早上并如实记"20s 门未测"，**不拿 2-3 局充当门禁**；
4. 默认启用（`wasmNnueEnableEmbedded` 自动开）**绝不擅自决定**——协议第 6 步明属用户决策点；全过也只交方案；
5. 不回滚、不切回 Pages（用户正在体验本分支）、不干扰在跑的计时机作业。

**进度（2026-11-28 10:53）**：
- ✅ 采集完成：v7d/e/f = 1890/1145/1493 行 → **30s 标签总计 5814 行**（原目标 ~3000，超近 2 倍；mix 的 30s 权重因此高于原设计，结构不变）；
- ✅ 探针 20s A/B（10 局换先）：**古典 4 : 4 NNUE + 2 和**——按红线判「打平=不过」：**探针 20s 趋势门未过**（2s 档 0:3+7D 过、5s 档 3:5+2D 过；探针训练集仅 1283 行，正式 v7 用 ~5814 行重训后三档须全量重测，探针结论不作最终判定）；
- ⏭ 基础档重采（数据缺口适配）四路并行发车中。

**存档纪律（用户指示：及时存档）**：
- 每完成一段立即 `commit + push`；采集数据按现状 force-add 增量归档（本机服务曾重启中断过采集），跑满再补推完整版；
- `_dbg` 工具脚本随批次 force-add 进分支（既有惯例），本文档 §7 漂移表随手更新；
- 训练出的权重先落 `_dbg/nnue_v7.bin`，判定有结论再进 `native/nnue/` 并提交。

| 夹具 | v7 探针选点 | 期望 | 真值（黑方 20s 古典深搜，低分=白方更好） | 结论 |
|---|---|---|---|---|
| n1 | (7,8) | (7,8) | — | MATCH |
| n13 | (4,10) | (4,10) | — | MATCH |
| n15 | (9,6) | (5,10) | NEW +128.7 万 vs OLD +126.4 万 | 近似平局，非硬败；新漂移点待正式 v7 复核 |
| n17 | (3,9) | 败带 | 评分 -9999783 | MATCH |
| m8 | (5,9) | (9,5) | 同分平局（与古典基线同） | 已知差异 |
| m10 | (6,9) | (6,5) | NEW -11.9 万 vs OLD -127.7 万 | 旧略好，已知轻漂移 |
| m12 | **(6,5)** | (6,5) | 选点即期望 | **已修复** |
| m13 | (6,4) | (6,4) | — | MATCH |
| m11 | (5,8) | (5,11) | NEW +90.9 万 vs OLD -75.1 万 | 旧略好，已知轻漂移 |

**趋势门（探针，10 局换先）**：2s 0:3+7D 占优 / 5s 3:5+2D 占优 / 20s 测量中。v6+快照构建对照：2s 3:3+4 和、5s 4:3+3D。

## 8. v7 之后的路线图（v7 正式版判定通过后）

- 若趋势门三档全占优 + 单点门通过 → 默认启用协议（AGENTS.md 检查单 6 步）+ 发布。
- 若仍差一点：下一杠杆是**特征工程**（当前 62 维是「我方/对方 8 棋型 ×3 区 + 行棋方 + 手数」，可加「对手潜在威胁」类——古典根级 `potentialThreatScore` 正是它缺的信号）或换更宽的网络；**再堆标签深度的边际收益已递减一次**（10s→30s 修好了关键点但 m10/m11 未动），先测再加。

## 10. b4 落子深证（2026-11-28；用户选定主线「① 落子深证」）

**动机**：v7 判定链的结论——防「对手绝杀」的正路是经典搜索的深度/射程，不是 NNUE（NNUE 各配置在 m12 全错、古典 20s 全对）。第 11/12/13 局主败类 = b3 探针层（VCF6/VCT8）盖不住的**远距将杀**（m12 类杀手需对手 13.5s 全引擎深搜才证）。

**机制**（`src/engine.cpp`，接在 b3 块之后）：终局选定一手后，若**自评仍乐观（>-300 万）且对手盘面有实质威胁（`potentialThreatScore(对手) >= CLOSED_FOUR`）**，对选中着做一次**对手侧全引擎深搜**（预算 3/4、封顶 20s；`makeMove` 翻手番 → `findBestMove` → `undo`，按 post-scan 同法保存/恢复 `searchStartTime`/预算/节点/超时）；证出 mate（分 > WIN_THRESHOLD-1000）即拒选，走 b3 同形幸存者路径（按最近完整迭代原始分降序，取第一个 VCF/VCT 探不死的候选）。预算 <8s 跳过（探针开销占比过大，500ms 级回归天然隔离）。闸门哲学与 dump 侧标签治理 L2（`native/main_native.cpp`，ebee2c1）一致。

**实测（安静机器、古典路径、1 线程）**：

| 位置/档 | 无 b4 | 有 b4 | 判定 |
|---|---|---|---|
| game11-m12 @10s | (6,5) ms=11140 | (6,5) ms=18722 | 选点同；闸门触发 +7.6s |
| game11-m12 @20s | (6,5) ms=18105 | (6,5) ms=26871 | 选点同；闸门触发 +8.8s |
| game11-m10 @20s | (6,5) ms=32529（b3 既有成本） | (6,5) ms=48013 | 选点同；b3+b4 叠加 +15.5s |
| game12-m13 @20s | (6,4) ms=29466 | (6,4) ms=29031 | 深证跑过但无 mate，正确弃权 |
| game12-m12 @10s | (9,8) 自评 -370 万 ms=18849 | (9,8) ms=18635 | **闸门正确跳过**（自评已过 -300 万线），零开销 |
| battery-n15 @20s | — | 闸门 SKIP | 自评 -9999.8 万（引擎已见全败），正确跳过 |
| **m12verify**（白走败着 (7,5) 后黑方 15s = b4 深证预算） | — | **+9999751（mate）11.4s** | **谓词证明**：15s 深证恰好抓得住 m12 类杀手（与地面真值 +9999751 一致） |

**插桩实测（2026-11-28，诊断后已移除；方法留档 `_dbg/b4_trace.js`）**——闸门不是在"猜"，每个条件都当场看过：m12 PASS raw=-127 万 threat=460 万；m13 PASS raw=-3468 threat=1120 万；NNUE-m12 PASS raw=+60 万 threat=460 万；n15/深负视角正确 SKIP。

**⭐ 端到端拒选（NNUE v7 的 m12 盲点，7/7 复现）**：NNUE 在第 12 手自评 +60 万选**败着 (7,5)** → b4 深证 **score=10000000 KILLED** → 幸存者路径改选**正解 (6,5)**。这是 b4 立项要防的那类杀第一次被现场抓住（此前 NNUE 各配置在该点全错）。注意：NNUE 主搜极快（~4s，nodes=302117），"main+verify=18.6s"里已包含拒选——勿被平直的 ms 误读为未触发。

**成本模型（订正）**：仅「自评乐观 + 对手威胁 ≥ 冲四 + 预算 ≥8s」触发；平凡局面零成本。古典闸门位 = 主搜 + b3 探针 + 深证叠加，实测 27~48s（m10 最坏）；NNUE 闸门位 ~19s（主搜快）。困难 20s 档单步至多 ~48s，UI「关键局面更久」已声明。

**超长考 30s 档（2026-11-28 补测）**：选点全对（m10 (6,5) 53.2s / m12 (6,5) 37.8s / m13 (6,4) 31.5s）；g12-m12 闸门正确跳过 37.6s。闸门位 38~53s，非闸门位 = 主搜+b3 原样（31~37s）。

**m13 刀锋**：分数显示随 ID 截断在 -3468/-9093332 间抖动（偶层视界），选点稳定 (6,4)；`bench`×3 全 9/9。

**修过的 bug（2026-11-28）**：幸存者窗口原用 b3 的「原始起点 +1.5 倍预算」，但深证后已耗时可达 2 倍预算（m10 实测 35s > 30s 窗口）→ 循环开局即过期、拒选静默失败（白烧 15s）。已改为**从当前已耗时再给半个预算**（`getElapsedMs() + g_timeBudgetMs/2`）。

**成本口径（发布承诺）**：仅「乐观+对手有威胁+预算≥8s」的局面触发；平凡局面零成本；实测触发器 +5~9s，最坏叠加 ~+15s（困难 20s 档单步至多 ~48s，UI「关键局面更久」已声明）。NNUE 关时古典路径 `nnue-check` 0 失配；`bench` 9/9（含全部败带夹具）。

**当前状态（2026-11-28 验证完毕，存档 `8a0e9b0`）**：双构建通过；`nnue-check` 0 失配；`bench`×3 全 9/9；4 套 node 测试全 exit 0；端到端拒选 7/7。插桩已移除、`engine.cpp` 与提交版逐位一致。发布：构建号升 `20261128a` → `package.ps1` → `docs/` 同步 → push → curl 核对线上。

## 11. 发布记录（2026-11-28）

- **Release v1.1.0**：https://github.com/han-yi794/gomoku/releases/tag/v1.1.0
  资产 `gomoku_portable_1.1.0.zip`（219,848 字节，SHA256 `8c1044c4…a95a69`；含 README + 字体 + .nojekyll）。
- **坑**：`gh release create` 默认把标签打在 **default 分支（main=7657b8b）**上，与产物源码不符；已删除 release+tag 后带 `--target 910ac94` 重建——发布标签必须指向产出该构建的那个提交。
- **线上 Pages**（本分支 docs）：https://han-yi794.github.io/gomoku/ 构建 `20261128a`，gomoku.js 94693 字节，与 dist 产物 SHA256 逐位一致。
- **待办**：用户体验完后把 Pages 切回 `main:/docs`（红线：切回前必须经用户确认）。

## 15. 两轴重测 + m13 闸门修正（2026-12-11）

**起因**：用户要求继续提升「防绝杀 / 做绝杀」两轴能力。11-29 的旧测量早于 12 月引擎改进（威胁收缩 +17% 深度、b4 证劣扩展、v8 默认启用），作废重测。

**陷阱记录（教训）**：测量探针一直用 `--level 3`（超长考），而 fixtures/UI「困难」是 `--level 2`——难度会改搜索内部参数，m13/n1 这类刀锋夹具在 level 3 下会翻转，**与夹具表对比时严禁混用档位**。所有 `_dbg/kill_*.js` 已改为 level 2。

**发现并修复的回归**：新引擎古典 bench 8/9——**game12-m13 选 (10,8)（期望 (6,4)）**。协议核验：白方 (10,8) 后黑方 20s 深搜 **+9093332**，而 (6,4) 后仅 **+3704761**——(10,8) 确是败着，引擎主搜却把它评为 -370 万（"半察觉"区）。根因：b4 闸门的「主搜 > -300 万」假设"引擎已看见危险就不会走错"在该区失效（这正是 §13.2 证劣扩展想拦、但条件把它放过的点）。**修正：闸门改为只跳过「已证全败」的深败带（≤ -900 万），半察觉区照常深验**。修复后 bench **9/9**（m13 回 (6,4)，单步 47.8s = 已声明的至多 ~48s 封顶内）；差分 0、4 套 node 测试全绿。

**ncue-collect #1 失败（用户询问，已定位）**：`rapfi_collect.js` 的 Rapfi 退出回调曾无条件 `process.exit(1)`，END 后的正常退出（code 0）被误判 → 采集成功（171 标签）但步骤 exit 1。修复 = aac16a0（12:25，已在 HEAD），重跑 8 worker 中 7 个 completed success。

**下一步**：修正后重测两轴——防守具名电池（9 夹具 × 2s/10s/20s × 古典 + v8 双路径，level 2）+ v8 自对弈进攻杀位电池；之后按数据动刀（首要嫌疑：进攻 VCT 预扫 60 万节点墙）。

### 15.1 两轴实测结论（2026-12-11，新引擎、level 2）

- **防守轴**（9 个历史绝杀手指）：古典 2s 5/9 → 10s 6/9 → **20s 9/9**；v8 默认路径 2s 5/9（含 m12 (7,5) 盲点）→ 10s 8/9 → 20s 6/9（其中 n1 (7,8) 为 §14.2 已记录可接受、m10 (6,9) 与 n15 (9,6) 经当日协议核验：m10 的 (6,9) 实为更优（期望已开放）、n15 的 (9,6) 是真·进攻漏杀样本）。
- **进攻轴**（v8 自对弈产 17 个杀位）：2s 15/17（仅漏 dist=15 最深杀类，需 ~10s 才能证、0.5s 配额先天不可能）→ **10s 17/17 → 20s 17/17**。「进攻 VCT 60 万节点墙」假说被数据否决（证明工程时间是主约束），**不做该改动**（无收益的成本）。
- **实战复盘（用户 12-11 18:03 棋谱，v8 路径逐点复测）**：AI 每一手都是引擎当时最佳（14/20/22/24/26 手位全部复核），败因是用户第 21 手 (10,7) 的**双威胁杀**（K 列梯阵 + 大斜线，第 22 手位已证两头堵不住）——非引擎 bug，是对手好棋；同时记录该位引擎自评仍 +52.6 万的「后知后觉」现象。
- **沉淀**：9 个进攻夹具进 `bench`（18/18 一把过，5 轮复跑 90/90，最慢单步 48.4s = 声明上限内；v8 路径复核同样 9/9——双路径有效）；m13 闸门修复后古典 20s 恢复 9/9。
- **2s 档漏点协议定性**（4 个漏点逐一手剥）：m12 的 (4,6) 与 g13m11 的 (8,8) 均为**真·硬败**（黑方 20s 证杀 +10000000；期望手分别剩 +54 万/+157 万）——b4 因预算 <8s 按设计跳过，属"标准档"固有边界（用户实战档 20s 不受影响）；n15 的 (9,6) 经核验反而优于期望手（黑 -68 万 vs -91 万）——并非所有低档 MISS 都是败着。

## 16. v9 深轴首测 + n15 计时不稳定（2026-12-12）

- **v9 薄样本候选判不过**（深档 206×2 仅占 2.3% 份额）：val_mse 0.223；v9 路径 9 夹具 **7/9**——**m13 金丝雀倒回 (10,8)**、n1 差一手 (8,7)。按纪律记负结果、不动冠军（v8 仍默认启用）。教训：2.3% 的深档扰动足以掀翻刀锋位——真正的深轴实验要等 b/c 的 ~600 标签（~13% 份额）到位。

### 16.2 深轴真实验（1078 标签，份额 11.7%）：**仍是负结果**

- **数据**：本地 Rapfi（当日从源码重建：克隆+Networks 模型/配置精准下载+cmake/ninja 便携构建，`D:\refs\rapfi\build1sse`）采集两批共 845 个新标签（343+502，全有效全去重），连 CI 零星收割共 **深档 1078**；本地 ~290 标签/分钟，彻底摆脱 CI runner 波动。
- **训练**：mix_v9（基础档 + 深档 1078×2，份额 ~11.7%，总量 18,018）→ `nnue-check --nnue` **150 手 mismatches=0**（真差分，见 §16.1）。
- **判定**：v9 路径 9 夹具 **6/9**——**m13 金丝雀倒回 (10,8)**、n1 (6,7)、n15 (9,6)；对照 v8 的 7/9。**深教师轴在有效份额上同样被否**——与 §13.3"v8 的甜点是游戏位标签、调数据路线到头"的记录第三次吻合。v8 保持冠军、线上不动。
- **结论**：NNUE 数据/教师轴已三个方向（标签量↑、关键位×3/×6、教师深度↑）全部走完，均为负；剩余唯一量级路是搜索架构（§13.4/§14.6 已列）。`mix_rapfi_v9.js` 的深档配方留档但标记为已测负，勿再重复。

## 17. 困难档真实耗时分布（2026-12-12 实测）

- 方法：`_dbg/latency_replay.js`——v8 默认路径、困难 20s，复盘 2026-12-11 那局 31 手的全部 15 个白方手位（安静机器）。
- 结果：**中位 17.2s、最长 45.0s**；>25s 有 6/15、>30s 有 5/15、>40s 有 3/15。
- 判读：5 个 34-45s 的慢手自评全部在乐观区（-70 万~+51 万）——**旧闸门条件同样触发**，即该耗时画像是 b4 上线以来的既有成本，**不是 12-11 放宽闸门引入的新增**（放宽只影响 -300 万~-900 万半察觉区，本局无样本）。
- 口径更新：11 月记录的“至多 ~35s”实际观测为 **~45s**（仍在 §11 的 48s 声明封顶内）。若要收窄，方向是把闸门的威胁条件从“潜在威胁 ≥ 冲四”提高到“活四结构或双威胁交叉点”，代价是可能放过部分浅杀——未做，留用户决策。

## 18. 采集链路终态（2026-12-12/13 夜班实证）

### 18.1 产出

| 批次 | 结果 | 深档增量 |
|---|---|---|
| 48926182877（旧代码） | 3 worker 全成功但**标签被 rebase 毁** | 0（学费） |
| 49023205779（首批全修复） | b 胜出落分支（`6e3d8a8`）+a/c artifact | +395 → 1,629 |
| 49039519125 | b 胜出（`bbb6d61`）+a/c artifact | +288 → 1,917 |
| 49061497188（定时，慢机） | 3 worker 跑满 330min 没下完第 1 局，**零产出** | 0 |
| 49127885180（全保险首跑） | a 胜出（`db69fcd`，job 末尾 commit=success）+b/c artifact | +370 → **2,287** |

### 18.2 四个修复及其实证状态（全部入库）

1. **逐标签落盘 + 每 2 局 checkpoint**（`3c671e7`/`afcc81b`）——超时最多丢当前局；
2. **git 前备份、git 后无条件还原 + rebase 失败即 abort**（`d83556c`）——修"checkpoint 的 pull --rebase 把工作区文件回退成远端版、毁掉采集成果"（血泪：48926182877 三个 worker 各 ~100 行全毁）；
3. **布尔真值判断**（`eb302d5`/`773b800`）——修 "Commit labels back" 因 `== 'true'` 字符串比较永假而从未执行；
4. **单局 45 分钟上限**（`be750d4`）——极慢机上保部分标签（标签逐 ply append，中断也留货）；叠加 **200 分钟墙钟自限**（`e603828`）。

### 18.3 运行模型（换机必读）

- **主通道 = GitHub cron**（main 工作流 `0 */3`，实测会触发、无需本机）；检出 `handoff/nnue-v7`、跑采集；每 3h 一批、默认 3 worker × 6 局；
- **次通道 = 本机会话的 dispatch 自动化**（165 分钟一发，补空窗；**关机即停**，无损失）；
- **收割 = watch+harvest 自动化**（45 分钟一轮：artifact 与分支 checkpoint 双路合并进 `_dbg/dump_rapfi_ci.txt`；**关机即停**，最多延迟）；
- **推送竞赛**：3 worker 同时 checkpoint，只有一个 push 成功（落分支 `ci: rapfi checkpoint w=<x>`），其余 job 报 failure（**响亮失败是设计**，标签走 artifact）；
- 关机场景：cron 照点、采集照跑、赢家标签自动落分支；落败方标签在 artifact 里等开机收割（30 天有效期）。

### 18.4 换机后恢复本链路

```powershell
gh auth refresh -h github.com -s workflow        # CI 派发/工作流推送需要（本机 token 已带）
# 三个自动化（dispatch / watch+harvest / 晨报）是本机会话侧的，换机后按需重建：
#   dispatch：每 165 分钟，gh workflow run nnue-collect.yml --ref handoff/nnue-v7 -f workers=3 -f games_per_worker=2 -f budget_ms=1500 -f commit_data=true（先查在跑防叠堆）
#   watch+harvest：每 45 分钟，artifact（per-worker 基准取 => 侧）+ 分支 checkpoint 双路，node _dbg/merge_labels.js 合并进 _dbg/dump_rapfi_ci.txt
# 本地采集（可选，机器空闲时 ~290 标签/分钟）：node _dbg/rapfi_collect.js localN 6 1500（需 D:\refs\rapfi\build1sse\pbrain-rapfi.exe，重建法见 §13.1 + cmake/ninja 便携件）
```

### 18.5 已知边界

- 慢机（>10x 降频）上，6 局批次（定时默认）仍可能整批零产出——**已由单局 45 分钟上限把下限兜住**（此后观测值为证）；
- GitHub 调度有 10 分钟~2 小时的延迟（实测），cron 列表可能短暂"看不到"在跑 run，勿重复点火；
- 深档标签（2,287）当前定位 = 未来搜索架构改造的预留弹药；**NNUE 数据轴已三次判负结案**（§16.2），勿再自动训练。
- **n15 的 v8 选点是计时敏感刀锋位（非确定性漏杀）**：同位置同权重，ms≈28s 时给必胜手 (5,10)（与古典同分同节点），ms≈35s 时给 (9,6)。晨报中"进攻漏杀样本"的定性据此**下调为计时不稳定**——它不构成稳定的進攻缺口，不值得为它加机制。
- **工具教训（人肉复制探针的坑）**：手工抄 15 手棋谱时多喂一手 {4,6} → 探针变成黑方走的第 16 位，(7,5) 的"秒证 mate"惊了一场，复核确认引擎无任何问题。**夹具位探针一律程序化生成**（kill_scan.js 的 LINES 切片），禁止手抄。

### 16.1 差分门禁空转事故（2026-12-12，重要）

- **发现**：`nnue-check` 自己的参数循环拒绝 `--nnue`（权重只由 main() 顶部预扫描加载）→ **历次"差分 0 失配"全部是在 NNUE 禁用态下跑的空转**（`nnueVerifyAccumulator` 无可比对）。影响面：v6/v7/v8 各发布记录的"差分零失配"证据是空的。
- **修复**（`374c0a2`）：① nnue-check 跳过预扫描消费的 `--nnue` 对；② CI train 工作流的两个 nnue-check 改为加载 `_dbg/nnue_ci.bin`。
- **补救验证**：带权重重测 150 手——**v6 / v8 / v9 全部 mismatches=0**（累加器增量 vs 全量提取逐 push/pop 比对真实通过）。结论：线上状态不受影响（v8 的发布另有夹具/冒烟/smoke_docs 等真门禁把关），但**记录在案的方法是错的**，今后一切"差分 0"必须带 `--nnue <候选>`。
- **同夜另一静默失败**：collector 的 checkpoint 在 CI 里因 git 身份未配置（工作流身份在后续步骤才设）全程静默失败——已修（身份内联 + 失败打印，`b1901be`）。

### 15.2 CI 采集链路事故与修复（2026-12-11 夜）

- **run 48784080936 终局：completed/cancelled，4 个 worker（a/b/c/d）全部在 330 分钟硬期限被割断，artifact = 0，零标签**。该轮 12:37 UTC 点火、12:38 起采集，每个 worker 连续跑 5.5 小时仍未完成 10 局×1500ms 深标签（满盘长局 + 共享 runner 慢机）。**这是修复前 collector 的最后一笔损失**。
- **此前两次误判记录**：① 我曾把 7 个 inactive 秒跳的 worker 读成"completed success"；② 几次 push 失败我误判为网络抖动，实为 token 缺 `workflow` scope。均已向用户纠正。
- **修复三件套（全部入库）**：采集器逐标签落盘 + CI 每 5 局 checkpoint（`3c671e7`）；工作流 `contents: write` + 回推失败硬错（`b3d2605`，需用户 `gh auth refresh -s workflow` 授权后推上）；cron 每晚一次改**每 3 小时一轮**、默认批量 60→6 局/worker（`afb52b7`）。下一轮（21:00 UTC）起超时最多丢 1 局、标签可直接落分支。
- **v9 管线就绪**：`_dbg/mix_rapfi_v9.js`（v8 冠军结构 + 1500ms 深档新轴，深档文件不存在时会报 too small 而非空训）；收割后一条链：mix → train 6000 iters → nnue-check 0 失配 → bench 18/18 → 记档。
- **main 侧移植（12-11 夜，关键补刀）**：GitHub 定时只从**默认分支注册**——研究分支的 cron 永不触发，而 main 上是旧的每晚 cron + 无权限 + 旧 collector。已在 main（`74b2422`）把工作流改为：**每 3h 定时 + 检出 `handoff/nnue-v7` 跑采集 + 标签回推研究分支 + contents:write + 失败硬错**；main 保持干净发布树。
- **GitHub cron 对本仓库从不触发（新坑，实测）**：main 上的 19:00 每夜 cron 与新的 0 */3 cron 均**未产生过任何 schedule 触发的 run**（run 列表史上只有 workflow_dispatch）。工作流注册正常（state=active），原因未明（疑仓库级调度限制）。**解法：弃用 GitHub cron，改用本地调度器**——自动化任务每 165 分钟 `gh workflow run` 派发一次（先查 in_progress 防叠堆），首轮 run 48881038397 于 21:37 UTC 手动点火验证。main 工作流里的 cron 保留（若哪天恢复触发只是排队加成，无害）。
- **订正（2026-12-12 14:00）**：main 侧工作流修好（`74b2422`：3h cron + contents:write + 检出研究分支）后，**定时触发恢复**——run `48965184926`（event=**schedule**，10:49 UTC）是史上第一个 schedule run（相对 09:00 UTC 边界迟 ~2h，符合 GitHub 调度延迟记录）。此后采集有"定时（ GitHub 侧、不依赖本机）+ 本机派发补空窗"双保险；`e603828` 的 200 分钟墙钟自限让慢机也必落至少 1 局。checkpoint 推送失败诊断：pull-rebase-push 全序列本地一次通过（exit 0）→ CI 侧失败为环境特定（疑 3 worker 并发非快进冲突或 fetch-depth:1 浅克隆摩擦），下一批带 stderr 诊断的采集会给出 git 真实报错。
- **浏览器引擎交叉验证**（wasm 复现 25 位）：进攻 17/17 全中；防守 8 位中 n1→(6,8)、g11-m12→(9,6) 为 §14.2 已核验可接受的 wasm/原生双轨偏移（协议核验同分/更优），原生 bench（18 夹具）仍是判定门禁。
## 12. v7 安静机器终判（2026-12-01；用户指示：完成训练 → 对比远端 v6 → 决定取舍）

**测量纪律（本轮新增铁律，推翻 §9 部分档位数字）**：tier A/B 与夹具复现对 CPU 负载极度敏感——3 路采集并行时同一套 v7 权重 2s 档跑出「0:3+7D 占优」，安静机器同权重复测是「**2:6+2D 惨败**」。§9 记录的探针 2s 0:3+7D / 5s 3:5+2D 均为有负载数字，**作废**；下表全部为安静机器（无采集、无并行作业）数据。

**对比表（10 局换先 A/B；夹具 = 原生 20s 9 项；v6 = main 现状远端最新）**：

| 权重 | 2s | 5s | 夹具 | m12 |
|---|---|---|---|---|
| **v6（main 现状）** | 3:3+4D 和 | **4:3+3D NNUE 胜** | 4/9 | 硬败着 |
| **v7 clean（1286 行 30s ×3）** | 2:6+2D 负 | 3:4+3D 负 | 5/9 | **修复：选 (6,5)（安静机器确认，非争抢假象）** |
| v7 mix（2460 行，30s 份额 14.8%） | 4:2+4D 胜 | 1:8+1D 大负 | 6/9 | 修复 |

**取舍结论：不采用 v7，main 保持 v6 不动**（与 §9 探针 20s 4:4+2D「打平=不过」一致，且安静机器数据更差）。30s 深标签修复关键局面的能力确认（m12 从硬败着 → 正确选点；静态排名差距 27 万 → 51 万），但不转化为档位棋力。mix 版崩坏已排除标签污染（v7d/e/f 与干净集标签分布统计一致：extreme 占比 60.6% vs 58.8%），主因是 30s 份额 8.5%→14.8% 稀释浅/中数据。

**下一轮（不重采数据，先扫权重）**：30s 集只 ×1（份额 ~3%）→ 训练 → 安静机器 2s/5s A/B + 9 夹具；m12 修复保住且档位回 v6 水平 → 扩 20s A/B + 漂移协议；m12 丢了 → 试 20s 标签档或深集 fine-tune。素材已齐：本分支 `native/nnue/dump_v7*.txt`（30s 标签）、`_dbg/nnue_v7.bin`（clean）、`_dbg/nnue_v7mix.bin`（mix 版留档）、`_dbg/mix_v7.js`。

**与主线的分工**：v7 修 m12 的评估轴暂搁置；**b4 落子深证（§10）已用搜索轴解决同一类杀手且对古典/NNUE 都生效（端到端拒选 7/7）**——默认启用协议重新以 b4 为基准评估。

## 13. 困难档攻坚收官 + Rapfi 蒸馏计划（2026-12-02 → 12-07；用户指示「要能真正变强的方法 / 提升困难档」）

### 13.1 外部参照栈（已建成，AGENTS.md「外部参照引擎 Rapfi」节有完整配方）

- Rapfi 构建：`D:\refs\rapfi` + `build1sse`（**单线程 + SSE**：默认 AVX2/BMI2 构建在该 g++ 下搜索必崩）。权重+配置必须放 exe 同目录。
- **⚠ 环境注意**：采集期 `config.toml` 已被换成 `config_labels.toml`（mate_iter=0/max_depth=14，防 90s 级慢标签）；当前是 `config_critical.toml`（mate_iter=0/不限深）。**跑对局/裁判前先 `Copy-Item config_backup.toml config.toml` 还原**（backup 在 exe 同目录）。
- 对局 harness：`node _dbg/rapfi_match.js --games N --budget MS --tag NAME [--nnue <bin>]`（换先同预算、双方 TT 都不跨手、BOARD 全量设局、Rapfi 执黑用 BEGIN）。
- 裁判/分析：`_dbg/rapfi_consult.js`（单局面）、`_dbg/analyze_games.js <tag> [真值预算ms] [阈值]`（逐手 12s 真值找翻盘手）。

### 13.2 古典困难档改进（全部入库、全绿）

| 提交 | 改进 | 实测 |
|---|---|---|
| 89224b4 | b4 深证前清 TT（修父视角残条目早剪漏证） | 同局面独立搜索 7.1s 即证、引擎内漏证 → 修复即拒选 |
| 1c4cb75 | 候选打分融合扫描（quickMoveScore ~18 遍四线扫描 → 一色一遍，qms-check 600 局面 0 失配） | 生成开销 33%→26.6% 墙钟；目标位从「误判全灭」变为找到必胜 |
| be8cd2b | 威胁驱动候选收缩（内部节点存在四/五级强制手时只留强制手+前 8 安静手） | 10s 深度量尺 64→75（+17%），夹具 9/9（forced-only 与 +4 都会打挂夹具，勿回退） |
| 3237148 | b4「证劣」扩展（验证分 >300 万且主搜 >−300 万即拒选走幸存者路径）+ n1 期望开放 (8,8) | 安静机器夹具 7/9→**9/9**（m13 修复：d11 部分深度选 (10,8) 被深证 +909 万拒掉） |

**负结果记录（勿重做）**：history 启发式无收益（75→76 噪声）；move-count 剪枝打挂 m13；根循环「部分深度不采纳」修好 m13 但翻掉 m10 同分平局且对次序混沌敏感；节点级 futility 在 gomoku 无从的安全边际（单手摆动 ±1000 万）。

**已定性结论**：与 Rapfi 的差距是量级差（决胜位 Rapfi d38/3.8M 节点/7.5s vs 我方 d10/1.1M/31s），非 bug。速度提升会让 ID 型引擎的夹具期望漂移（m13 期望记录于有 CPU 争抢时段）——**任何提速后必须在安静机器重跑全部 20s 夹具**。

### 13.3 v8 Rapfi 蒸馏 NNUE（当前冠军，native/nnue/nnue_v8.bin + _dbg/nnue_v8.bin）

- **设计**：教师 = Rapfi（我们的 v6/v7 教师是自己，天花板就是自己）。标签栈：CLI `feat` 命令 + `_dbg/rapfi_collect.js`（自我对播、随机开局前缀防确定性重放、BOARD 全量设局每手打标）+ `_dbg/rapfi_watchdog.ps1`（停滞 3 分钟杀重启）+ `_dbg/mix_rapfi.js`（按特征串去重——重启会重放同批局面）+ 映射（±6000×300；mate 用 k*8 距离编码）。
- **数据现状**：`native/nnue/dump_rapfi_a/b/c.txt` 共 **42173 个唯一标签**（原 1605 的游戏位子集训出了 v8）；`_dbg/dump_critical.txt` 593 个关键位标签（1500ms 不限深）。
- **v8 成绩**：夹具 **8/9**（原生 20s，m12/m10/m11 全修，仅 m8 平局漂移）；2s **8:1+1D**、5s **6:0+4D**、20s 势均力敌（两样本 5:3 / 4:6）；vs Rapfi @20s 8 局 0:8 → 20 局 **0:20**（外部鸿沟未动，但手数 +11%）。
- **数据微调路线已到头（负结果全家）**：v8.1（8008×3，56% 份额）m12 回退；v8s1（42173×1，71%）7/9；v8.2a/b（关键位 ×3/×6）6-7/9（m13 均错）。**v8 的 1605 游戏位标签 ×3（20% 份额）就是甜点**；刀尖夹具每次重训重新洗牌，稳定六项（n13/n15/n17/m10/m12/m11）不变。

### 13.4 下一步菜单（按优先级，都可直接发车）

1. **决胜样本（推荐，~9h 无人值守）**：`native\gomoku_cli.exe match --games 20 --budget 20000 --nnue _dbg/nnue_v8.bin`（v8 vs 古典 20s 档定「占优 vs 打平」）→ 过则走默认启用协议（全量或 ≤5s 分层，见 AGENTS.md），不过则维持现状。**注意 `match` 只支持 classical-vs-NNUE；跑之前确认没有其它计时机作业。**
2. 攻外部鸿沟的唯一剩余量级路：搜索架构改造（Rapfi 的 d38 来自 bitboard + 其 MovePicker 的威胁生成 + 剪枝族，是数周级工程；单项移植已试遍——history/move-count/futility 全负，threat-driven 生成是我方自研且已入库）。
3. 发布当前状态：古典 9/9 全绿（安静机器）+ v8 候选齐备。发布前：`pwsh -File build.ps1` 重建 wasm（自 b4 扩展后未重建过！）→ 4 套 node 测试 + `_dbg/fixtures_replay.js` → 按 AGENTS.md 发布流程升构建号。

### 13.5 数据文件位置速查

- 40k 级 Rapfi 标签：`native/nnue/dump_rapfi_{a,b,c}.txt`（42k 去重后）；关键位标签 `_dbg/dump_critical.txt`（593）
- 我方教师标签：`native/nnue/dump_v{2,4,6,6deep}.txt`（**注意**：这些基础档 2026-12-02 被另一台电脑重采版覆盖过，行数比原始小）
- 权重：`native/nnue/nnue_v8.bin`（冠军）、`_dbg/nnue_v82{a,b}.bin`、`_dbg/nnue_v8s1.bin`、`_dbg/nnue_v7.bin`、`_dbg/nnue_v7mix.bin`（历史候选，均留档）
- 混合生成：`_dbg/mix_rapfi.js`（v8 结构）、`_dbg/mix_v82.js`、`_dbg/mix_sweep.js`；训练：`python native/nnue/train.py --data <mix> --out <bin> --iters 6000`

## 14. 收官四件套（2026-12-08 → 12-11：定论 → 默认启用 → 发布 → CI 卸载）

### 14.1 趋势门定论（12-08）

v8 vs 当前古典（含 b4 证劣扩展），20s 档分块累积 23 局：**NNUE 13 : 6 古典 + 4 和**（两段：6:4+0D 与 7:2+4D；期间一次服务重启打断 20 局长跑，改用「分块累积」策略——`match` CLI 每局结果实时进 stdout 日志，中断不丢已完成局）。**一个月前「深档 NNUE 必负（3:5）」的结论作废**：古典经融合扫描+威胁收缩变快后，蒸馏评估的优势在深档也兑现。三档趋势门全过：2s 8:1+1D / 5s 6:0+4D / 20s 上条。

### 14.2 全档位默认启用 + 发布 20261210a（12-10，用户拍板「1」）

- 实现：`initGame()` 自动加载内嵌 v8 权重并 `nnueSetEnabled`（失败静默回退古典；`src/main.cpp`）；`wasmNnueEnableEmbedded` 改为显式重开用。
- 门禁核验（NNUE 默认路径下）：4 套 node 测试全绿（**diagonal 19/19**——v5 时代第 7 项漂移在 v8 消失）；原生 9 夹具 8/9（m8 为已记录同分类漂移）；wasm 复现两处漂移均协议核验非劣：**m12 (9,6) 与期望同分**（黑 −256 万 both）、**n1 (6,8) 反而最优**（黑 −2.3 万 vs 期望 (7,8) 的 +1267 万——期望值本身挑了较差的手，与 2026-11-25 的 (8,8) 核验同族）。AGENTS.md 夹具表已加「NNUE 默认路径行」。
- 发布：构建号 20261210a（`_dbg/bump_buildid.js`）→ `package.ps1` → dist 同步 docs/ → push → Pages built；线上 gomoku.js **SHA256 逐字节一致**。
- **双靶陷阱（重要）**：`build/gomoku.js`（node 测试靶 ~10KB）与 `docs/gomoku.js`（浏览器靶 ~93KB，发布的是它）不是同一文件！4 套测试只覆盖前者；后者必须补 `node _dbg/smoke_docs.js`（默认 NNUE 开启、着法正常、与古典分异）+ Playwright 真浏览器冒烟（点击落子→AI 应手→步数/深度/节点正常）。

### 14.3 v8 外战与数据调优的终结（12-07 ~ 12-11）

- v8 vs Rapfi @20s 8 局 0:8 → 20 局 **0:20**（外部鸿沟确证为量级差：决胜位 Rapfi d38/3.8M 节点/7.5s vs 我方 d10）。
- 数据微调全家负结果（**结论：路线到头，勿再调数据**）：v8.1（8008×3）m12 回退；v8s1（42k×1）7/9；v8.2a/b（关键位 ×3/×6）6-7/9（m13 均错）。v8 的 1605 游戏位标签 ×3（20% 份额）就是甜点；刀尖夹具每次重训重新洗牌，稳定六项不变。
- 深标签轴（1500ms/不限深）未测完：本地深采集卡死（Rapfi 无界搜索，本地无看门狗），已移交 CI。

### 14.4 CI 卸载（12-11，本轮）

- `.github/workflows/nnue-collect.yml`：8 worker 矩阵（只起前 N 个）、构建原生引擎 + Linux Rapfi（SSE 单线程 + 标签配置 mate_iter=0/d14）、路径 sed 重定向跑 `_dbg/rapfi_collect.js`（`_dbg/test_sed.js` 本地模拟）、artifact + 按需回填。**2026-12-11 起：定时从每晚一次改为每 3 小时一轮，默认批量 60→6 局/worker**（原 60 局会跑 5.5h 撞 330min 超时且全丢；现在高频小批 + 追加式 dump + 每 5 局 checkpoint，丢失有界、标签直接落分支）。首验 171 标签/分钟/worker；共享 runner 速率波动大（同为 3 局见过 35 分钟慢局）。
- `.github/workflows/nnue-train.yml`：重建基础档（40/12/25/10 局）→ `mix_rapfi.js` → 训练 → 导权重头 → `nnue-check` 差分自检 → 候选提交（NOT published）。
- 坑：① 工作流触发解析只在默认分支注册表——**两个 yml 在 main 也有一份**；② Rapfi 正常退出（END 后 code 0）曾被误判错误（已修 aac16a0：只对非零退出 exit 1）。
- 纪律不变：tier A/B / 夹具复现 / Rapfi 对局绝不上 CI（计时噪声）。

### 14.5 文件完整性审计（12-11）

曾发现关键文件未入库（多文件 `git add -f` 被静默丢过）：`native/nnue/dump_v2.txt`（12621 浅档标签，混合集基础成分，缺它 CI train 会混错）、`dump_rapfi_a/b/c.txt`（42k 蒸馏标签）、`_dbg/rapfi_match.js`、`analyze_games.js`、`depth_bench.js`、`smoke_docs.js`、`nnue_fixtures_replay.js` 等——已于 d943848 全部补齐。**换机后第一件事：`git ls-files native/nnue/ _dbg/` 对照本地，确认钩子脚本与数据都在。**

### 14.6 下一步菜单

1. CI 采集深标签（1500ms，`nnue-collect` 填 workers=8/games=60/budget=1500）→ CI 训练 → 本地三档+夹具门禁；
2. 外部鸿沟唯一剩余量级路：搜索架构改造（数周级）；
3. 或维持现状：线上已是历史最强版本（v8 默认 + 古典全套优化）。

## 19. CI 超时收容 + 架构改造 Slice 1（2026-12-14）

### 19.1 CI 采集超时（用户报障：run 49160117534 类「5.5 小时静默后 330 分钟被割」）

- **现象**：worker 快速采到 ~240 标签后日志静默，直到 330 分钟 job 超时； Upload/Commit 步骤被 skip → **该批标签全丢**（4 worker × ~240 行）。
- **定位**：静默点在 checkpoint 的 git 重试之后的首个 BOARD；软超时（budget+25s）未触发 = node 事件环被同步操作阻塞型死寂（确切根因未定性，**不依赖根因修**）。
- **三层收容（dbbe935）**：① 工作流：`timeout 240m` bash 硬闸 + 上传/回填步骤 `!cancelled()`（collect 失败/超时也留 artifact）；② 采集器：进程级硬杀看门狗（`HARD_MS` 默认 120s 无响应 → kill+respawn+重试，连续 3 次弃局保部分标签；Rapfi 路径常量 RAPFI_DIR/RAPFI_EXE 显式声明供 CI sed 重定向）；③ `test_sed.js` 断言同步更新。
- **验证**：CI dispatch 冒烟（1 worker/1 局/400ms）completed/success。

### 19.2 架构改造 Slice 1：位棋盘候选过滤（dbbe935）

- **改动**：Board 增加逐行 15 bit 占用掩码（set/makeMove/undo/reset 双轨同步维护，差分保证一致）；generateCandidates 的邻域过滤器（225 格 × 25 窗口扫描，占墙钟 ~27%）换成**两遍膨胀**（先行内水平、再跨行垂直）+ ctz 位走。迭代顺序与旧扫描逐位相同（y 升序、同行 x 升序）故稳定序不变。
- **差分**：新增 `--gen-check`（GOMOKU_GEN_CHECK 插桩构建）：随机对局每手验两个不变量——occ 掩码 vs cells 数组逐位一致、膨胀近子集 vs 旧逐格扫描逐行逐位一致。**800 局 0 失配**。
- **实测**：深度量尺 77 → **81**（8 位 × 10s）；classical nps ~98k → **~153k**。
- **夹具**：17/18——唯一漂移 game11-m12 选 (9,6) vs (6,5)：差分已证过滤器逐位一致，漂移是**提速→深度→刀尖位**效应；当前构建的对手侧复核 (9,6) 与 (6,5) **同分 −256 万**（平局，非劣）。后续若要把这类提速漂移一次性消掉，方向是给夹具期望加「同分替代集」并在提交信息里引用复核分。
- **下一片**：checkWin / createsFive / fourThreatOn 的位运算化（每节点每候选都在跑），同样差分先行。

## 20. 架构 Slice 2 实验 + 夹具计时态脆弱性（2026-12-14）

### 20.1 Slice 2：威胁谓词位运算化（已回退，记录在案）

- **做法**：Board 增加四方向行掩码（H/V 各 15 行、主/反对角线各 29 行 + 墙位掩码，set/makeMove/undo/reset 双轨维护），`runThrough/fourRuns` 在位掩码上算连段与开放端，重写 createsFive/createsFour/createsOpenThree。
- **差分**：qms-check 800 局 **0 失配**（位运算谓词与数组版逐位一致；期间踩了 LineRun 命名撞车、`git checkout` 丢未提交插桩两个坑）。
- **实测**：nps 153k→160k、深度量尺 81→82——**收益在噪声级**（谓词扫描本就不是瓶颈主体，掩码维护开销抵偿大半）。
- **回退原因**：看似把 m13 翻成 (10,8)，但 A/B 证明**同一份已提交代码（含 Slice 1）在本机不同时刻给出不同 m13 选点**——漂移是机器计时态而非本片代码。既然速度收益微噪，为保持代码简单度选择回退（工作区回到 dbbe935/c436633 状态）。

### 20.2 系统性发现：20s 夹具期望 = 机器计时态的函数

- m13（game12-m13）在**同一份二进制**上：早些时候 18/18 全过、(6,4)；当前时刻翻 (10,8)（深度 12 完成 vs 11 的加深边界，fixture 原注即警告「该点处在加深边界上」）。本机、彼时、CPU 负载都会改变「哪一深度在预算内完成」。
- 当前本机 20s 档 bench = 16/18：m12 (9,6)（Slice 1 提速效应，对手侧同分平局，§19.2 已录）、**m13 (10,8)（当前构建真值：黑 +68 万 vs (6,4) 的 +0.9 万，真实更差，不可更新期望）**。
- **结论**：夹具门禁对机器计时态脆弱是既有系统性问题（m12/m13 的「加深边界」注记 + 部分深度教训的历史反复印证）。引擎侧正解是「超时迭代不采纳」机制（2026-12-05 试过因 m10 同分平局的 tie-break 混沌回退）——需要更稳的 tie-break 策略配合，不是单点补丁。**在修掉它之前，fixture 的 18/18 结论必须绑定机器状态记录（哪台机、什么负载、跑的哪些提交）。**

### 20.3 架构改造路线的当前结论

- 位棋盘化在**正确性上完全成立**（差分 0 失配），在**速度上收益微噪**（ slices 1/2 合计 nps +5~6%、深度 +1）——数组走查在 L1 内且分支可预测，掩码化的理论优势（ fewer bounds checks）被维护开销抵偿。
- profile 显示候选生成仍占 ~84% 墙钟，其中 patternScoreAfterPlace（段评分）是剩余主体——但它与谓词同构，预期收益同样有限。
- **真正拉开差距的是算法**（Rapfi 的威胁驱动生成 + 剪枝族，d38 vs 我方 d10），不是位运算微优化。若要继续架构线，应直接做「威胁驱动的候选集收缩」（把 generateCandidates 从「全邻域 + 排序截断」换成「按威胁类型分阶段生成」），那才是数量级差异所在；微优化线建议就此收尾。

## 21. 夜班（2026-12-15 → 16）：A/B 中断 + 发布权重审计（v6 冒充 v8）+ v8 修复，2026-12-16

### 21.1 决胜 A/B 被服务器重启打断（唯一未完成项）

- `_dbg/ab20.js`（`match --games 20 --budget 20000 --nnue _dbg/nnue_v8.bin`，日志直写
  `_dbg/ab20_run.log`）只完成 **1/20 局**（第 1 局白胜，古典执黑）；分离进程也随机器重启消亡。
- **结论**：20s 决胜样本仍需在安静机器重跑（~9h）；在重跑完成前，「v8 20s 档占优/打平」的
  结论仍只有 §14.1 的 23 局旧样本，不可外推。

### 21.2 发布权重审计：线上跑的竟是 v6，不是 v8（本夜最重要发现）

- **方法**：干净重下线上根产物（`curl` 不用断点续传，旧文件曾因续传损坏给出假差异）→ 与仓库
  `docs/gomoku.js`（5116a22，构建 20261212a）**逐字节一致** → 发布文件完整性 OK。
- **行为指纹**（2s/level 3、6 个局面、每局面 2 次重复）：线上构建的自评分与原生 **v6** 逐位相同
  （m12=616326、m10=932651、n15=1013013、ply7-g2=564503），与 v8（77838/452838/448848/356402）
  完全不同 → **发货的 wasm 一直内嵌 v6，"v8 全档位默认启用"只在原生 CLI 显式 `--nnue` 的路径上成立**。
  （20261210a 发布记录里"v8 蒸馏 NNUE 默认开"一句对 wasm 靶是错的，特此更正。）
- **根因**：所有 `-DGOMOKU_WITH_NNUE` 构建都用的 `src/nnue_weights.h`，自 c9e8d31 起内容就是
  `nnue_v6.bin`（git 全历史里从未变成 v8）；v8 的 A/B 全是 CLI 显式加载 bin 跑出来的，
  **没有任何提交把头文件换成 v8**。附带发现：`build/gomoku.wasm`（node 测试靶）与
  `docs/gomoku.js`（发布靶）内嵌的权重包不同——4 套测试考察的网络与发货的不是同一个。

### 21.3 修复：build 20261216a（把头文件真正换成 v8）

- `python native/nnue/export_weights_header.py --bin native/nnue/nnue_v8.bin --out src/nnue_weights.h`
  （v8 = sha 8f8cad14…，即全部 v8 A/B 判定所用的那份；数组逐位等于该 bin）。
- 重建 `build/`（build.ps1）→ `dist/`（package.ps1）→ 同步 `dist → docs/`，构建号 20261212a → **20261216a**。
- 注意：本机 em++ 版本与产出 20261212a 的不同（glue 里 `!==` vs `!=`），所以这是**整体重建**，
  不是字节补丁；也因此必须靠行为指纹而不是文件比对来验收。
- **验收（全过）**：
  1. 新 `build/gomoku.wasm` 内含 v8 权重包字节（128B 分段搜索 12/13，未命中段跨数据段边界）；
  2. 新 `docs/gomoku.js` 行为指纹：**5/6 局面与原生 v8 逐位相同（各 2 次重复均稳定）**；
     第 6 个（n13-base，已知刀尖位）与 v8 差 446、与 v6 差 16.5 万 → 判定为 v8；
  3. `node --check` 通过、`_dbg/smoke_docs.js` 通过（默认 NNUE 开启、与古典路径分异）。
- **已完成（2026-12-16，提交 5f85f6b = release 20261216a）**：4 套行为回归全绿（19 项底线经真值
  重标定后通过）、原生 bench 18/18、提交推送、Pages 构建核对（commit 5f85f6b，status=built，
  22.6s 无错误）、**线上指纹复核通过**：线上 `gomoku.js` 与本地 v8 构建逐字节一致
  （sha 3bcc2149…），构建号 20261216a，线上指纹 5/6 局面与 v8 逐位相同（两次重复均稳定，
  第 6 个为已知刀尖位 n13-base：与 v8 差 446、与 v6 差 16.5 万）。**网页版从此真正跑 v8。**
- 仍未完成：20s 决胜 A/B（v8 vs 古典，20 局）——首次被服务器重启打断（1/20），
  2026-12-16 13:20 本地时间重启第二批（`_dbg/ab20_run.log`，日志直写文件防中断丢失）。

### 21.4 规程补丁（写进 AGENTS.md）

- **换评估/换权重 = 三靶一起换**：`src/nnue_weights.h`（唯一真源）、`build/gomoku.wasm`（测试靶）、
  `docs/gomoku.js`（发布靶）；只改一处就会重演本次"测试一套、发货另一套"。
- **发货前必须做权重指纹**：`node _dbg/fingerprint_stable.js docs/gomoku.js 2`（对 classical/v6/v8
  三方逐位比），**不可只看"NNUE 路径分异"**（smoke_docs 的旧判据太弱：古典自己也会漂）。
- **刀尖局面不能当指纹位**：m12/m13/n13 的分数本身随时序漂移，取多重复的模式值；
  ply7-g2 / ply8-g2 / m10 / n15 / n17 稳定可辨。


### 21.5 防再犯的工程固化（2026-12-16）

- **根因不止是"忘了改"**：nnue-train 工作流（.github/workflows/nnue-train.yml 第 86-92 行）
  会把新训候选写进 `src/nnue_weights.h` 并推送——发布态权重只靠这一个文件承载，随时可被
  下一次训练覆盖，且历史上从无任何检查盯着"头文件 == 发布网络"。
- **钉住**：`native/nnue/SHIPPING.json`（release/weights/sha256）成为发布权的唯一声明；
  nnue-train 的候选提交不得改它，改它 = 一次真正的发布。
- **门禁**：`_dbg/preship_check.js [--fingerprint]`——四项检查：① 钉住 bin 的 sha256；
  ② `src/nnue_weights.h` 内嵌数组与钉住 bin 逐位一致（**这条就是当年能抓住 v6 事故的检查**）；
  ③ index.html 与 docs/index.html 构建号一致；④（加 --fingerprint，需安静机器）
  `build/gomoku.js` 与 `docs/gomoku.js` 的行为指纹必须等于钉住网络、且不得等于上一版网络（v6）。
  已写入 AGENTS.md 发布流程第 0 步。
- **CI 守卫**：`.github/workflows/weights-pin.yml` 每次推送跑不含指纹的检查；main 上失败即硬阻断，
  其它分支（nnue-train 候选头）只报告。
- **冒烟换判据**：`_dbg/smoke_docs.js` 末尾改为调用 `preship_check.js --fingerprint`——
  旧判据"default 分数 != classical 分数"太弱（古典自身随时序漂移也分异），v6 冒充 v8 正因此漏网。

### 21.6 20s 决胜 A/B 完整裁定（2026-12-16，run 20261216T05:20Z→14:47Z，9.5h）

- **结果：v8(NNUE) 15 胜 3 负 2 和（记分 16.0 : 4.0，20 局）**。
  引擎上报 `match: classical=3 nnue=15 draws=2 (of 20)`；换先交替（古典黑 10 局 / 古典白 10 局），
  双方同时预算 20s（`match --games 20 --budget 20000 --nnue _dbg/nnue_v8.bin`，HARD 档本身即 20s）。
- **颜色分布（古典视角）**：执黑 1 胜 9 负 / 执白 2 胜 6 负 2 和——**v8 在两个颜色都占优**，
  不是换先假象（v8 执白 9:1 更强，执黑 6:2+2D 也明确占优）。
- **意义**：v8 的「默认启用」拿到完整 20 局决胜样本确认（此前 23 局样本分两段、且其中一段
  与 Slice 1 混在一起）。配合 20261216a 发布（wasm 真正内嵌 v8），**线上困难档现在的棋力基础 = 本裁定**。
- **裁定工具**：`_dbg/ab_verdict.js`（解析 ab20_run.log：逐局/颜色分布/趋势门），
  日志直写文件的设计在本次重启事故后验证有效（第一次运行 1/20 被打断，数据未丢）。
- **下一步（PLAN_T4）**：P1 move-count 剪枝实验（机器已空，先取同状态基线再动手）。

### 21.7 P1（move-count 剪枝）负结果归档，2026-12-17

> 完整数据与结论见 PLAN_T4 §7；此处只记工程账。

- **收益真实但不可用**：深度量尺 82 → 93（+13.4%，节点 −39%），但两个变体都撞红线后回退：
  - 变体 E（败势守卫）：19 项发布底线红（EASY 档浅层剪太狠，「挡竖直活三」走空）；
    对手侧核验古典/v8 不一致（劣 9.7 万）→ 按规程不接受漂移。
  - 变体 F5（再加 depth>=5 守卫）：**n15 稳定假胜**（基线 -126.4 万 → +365.3 万，3/3 确定性），
    scoreband 门禁当场抓住。
- **根因**：丢弃候选式剪枝摧毁本引擎 mate 距离编码所依赖的证败宽度（败意深层才显现，
  浅层剪枝先把树污染；`bestScore` 事后守卫救不了）。此类剪枝线关闭。
- **源码已完全回退**（`git checkout` 后重建，build 产物与提交版逐字节一致 = 回退干净的证明），
  bench 18/18 复验通过；P1 期间临时改过的 n1 夹具替代也一并回退。
- **给 P2/P4 的方向**：优先「省搜索量」而非「丢候选」——P2 razoring-with-VCF（现成 vcfSearch
  兜底、语义保守）与 P4 LMR（降深度而非删手）不与 mate 语义冲突。
- **当夜固化的工具**（都已入库）：
  - `_dbg/depth_bench.js`：加第二参（CLI 路径），同机 A/B 两个二进制不用互覆；
  - `_dbg/ab_verdict.js`：A/B 日志裁定（逐局/颜色分布/趋势门）；
  - `_dbg/scoreband_check.js`：夹具分数带回归（假胜/假败探针）+ 零 CPU 自检——
    **本次就是它抓住 F5 的 n15 假胜**；
  - `_dbg/ab_p1.js`：双二进制同机对局 harness（P1 的 A/B 门禁设计，随 P1 回退转为通用）。
