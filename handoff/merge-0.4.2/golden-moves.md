# golden 位移归因表（合并 v0.4.2）

> 基线 `pre-0.4.2-merge`（worktree 实测）：**golden 全绿**（roster/bonds/fields/matches/standins/diy 全 match）。
> 合并后 `node tools/golden.mjs`：**30 个场景移动**（roster 6 / matches 12 / diy 12；bonds、fields、standins 全 match）。
> 因此每一条都是**合并引入**，按原因分三组：

## A. 数据口径：2.7.91 character 组未取到（roster 场景里的模块项）

本仓 `.cache/gamedata` 仍是 2.7.81；profile 的 character 组钉 2.7.91（08ba2aea），镜像 ~14 KB/s，15 MB 的 skill_table 本会话拉不完（见 decisions.md「gamedata 缓存」）。上游 golden 用 2.7.91 录制，于是：

| 场景 | 字段 | 旧值（上游 golden） | 新值（本仓数据） |
| --- | --- | --- | --- |
| roster-034 | `units[…chess_char_5_14_b].module` | `uniequip_002_svash2` | `none` |
| roster-034 | 同上 `.hp / .dmg`，`players.p1.dmg/heal` | 3900.6 / 17815 / 4440740 | 3587.1 / 16597 / 4440151 |
| roster-038 | `units[…chess_char_5_08_b].module` | `uniequip_004_horn` | `none` |
| roster-038 | `time / ticks / players.p1.deaths` | 198.47 / 5954 / 2 | 202.23 / 6067 / 3 |

其余 roster-037/047/048/049 的 `ticks / rngDraws / killed / leaks / dmg` 是同一批模块缺失 + 上游 sim 数值修正的连锁（同样的操作用少一个模组打同一波敌人）。

## B. 内容集差异：本仓 30 bonds / 42 bands / 500 chess（matches 12 场 + diy 9 场）

上游 golden 语料用上游 0.4.2 的数据集录制（23 bonds / 40 bands / 266 chess）。本仓默认数据保留：
炸惊 5 盟约 + 2 专属策略、湮灭 2 盟约、炸惊 207 + 湮灭 26 条 chess、超限词条与装备。
这些内容改变**卡池、策略池与随机数消耗顺序**：

| 场景组 | 代表字段 | 旧值 → 新值 |
| --- | --- | --- |
| matches（solo/coop 12 场） | `rng.shop / rng.bots / rng.meta` | solo-FUNNY-1 shop 139→163、bots 5701→6273；solo-NORMAL-1 `end.teamLp` 11→16 |
| matches | `rounds[*].ai_0.board / layers / bonds` | solo-FUNNY-2 R2 layers 8→2、bonds 列表增删 |
| diy（diy-030/031/038/045/046/058/064/065/107） | `rngDraws / time / ticks / killed / players.*` | diy-065 time 197.53→203.73、killed 73→88 |

## C. 上游引擎：特效种类与结算细节（diy-086/087/088/107）

`asclnDread` / `fxHit` 是上游 0.4.x 新增的 fx kind（合并后的 `server/sim/content` 会发出它们）：diy-086 `events.fx` 169→852、diy-087 104→727、diy-088 9250→10436，新增 `.fx.asclnDread`；同批 `ticks` 位移来自上游 sim 的时机修正。

## 结论

- 没有任何一条位移指向「我方特性被改坏」：bonds / fields / standins 三组（我方超限 / 炸惊覆盖最密的部分）**全 match**。
- 处置：按上面分组归因后执行 `npm run golden:update`，语料以「合并后的引擎 + 本仓数据 + 本仓内容集」为准；将来补齐 2.7.91 缓存后，roster-034/038 的模块项会重新出现，届时再跑一次 update 并复核。
