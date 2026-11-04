# 赤刃明霄 · 三技能「赤霄·天咎」——那条龙

**一句话结论：龙看得清。** 赤刃明霄 S3 的龙是**官方粒子预置体**（不是 token / 召唤物）：
`chen3_skill_03_buff_l_01` / `_r_01` 是盘在她脚下的赤龙（30 节点 / 11 粒子系统 / 龙身网格 `chenlong`），
`chen3_skill_03_trail_01` 是官方弹道 `projectile_chr_chen3_s3` 的 main 特效（会飞的长龙）。
在官方特效层里（真服务端 + 真 Chrome + `/dev/fx-viewer.html`）它逐帧可读；**最能看清龙的是
`chen3-s3-dragon-closeup-792x360.png`（龙占画面 71.3% 宽 × 76.1% 高，面积 54.3%）**，
其次是 `chen3-s3-dragon-attack-792x360.png`（龙首扑出 + 赤金刀环）。

---

## 0. 先纠正一处身份：`char_1013_chen2` ≠ 赤刃明霄

仓库自己的数据把「赤刃明霄陈 / Ch'en the Dawnstreak」记在 **`char_1050_chen3`**（`data/chess.json`
`chess_chen3_a` / `chess_chen3_b`，5★·术战者，DIY tier 6）；`char_1013_chen2` 是**「假日威龙陈 / Ch'en the
Holungday」**，是另一个人。

同一个取证链路实测两人三技能（钩 `ofx.spawn`，逐帧定格）：

| 干员 | 技能 | 起播的 fx 键 | 画面 |
|---|---|---|---|
| `char_1013_chen2` | `skchr_chen2_3` | `chen2_skill_03_buff_01/02/03`、`start_01/02/03` | 蓝色水花 / 水刃，**没有龙**（见 `ruled-out-chen2/`） |
| `char_1050_chen3` | `skchr_chen3_3` | `chen3_skill_03_buff_l_01`（右向时客户端取 `_r_01`）、`range_01`、`weapon_01`；attack 时 `start_01/start_02`；官方弹道 `projectile_chr_chen3_s3` → main `chen3_skill_03_trail_01` | **赤龙**（脚下盘龙 + 飞龙） |

`chen2` 的 S3 start 预置体里只有 `LANG/LANG2` 两个小水花发射器，没有 `chenlong` 这种龙身网格；
`chen3` 的 S3 预置体里有 `long`/`longtou`/`longwei_01`/`longwei_03` + 网格 `chenlong`。
所以按「赤刃明霄」这个名字拍的是 **`char_1050_chen3` / `skchr_chen3_3`**；用 `char_1013_chen2` 才会是「别的干员冒充」。
文件名里的 `chen2` 前缀因此改成 `chen3`（`chen3-s3-dragon-<阶段>-792x360.png`）。

---

## 1. 取证链路（只用只读手段）

- 真服务端：`PORT=3210 node server/index.js`（本机，`public/assets/local/fx/index.json` 在盘）。
- 真 Chrome：`C:/Users/J1825/AppData/Local/Google/Chrome/Application/chrome.exe`，puppeteer-core 25.12.0，headless，
  `--use-angle=swiftshader`。
- 页面：`/dev/fx-viewer.html?panel=0&tier=full&speed=1&grid=1&bg=%23161d1b&unit=char_1050_chen3`
  （官方特效层 `render/vfx/system.js` + 官方相机 `render/projection.js` 的 normal 预置）。
- 定格：`__fx.stopTicker()`（停 ticker）→ `__fx.skillDemo('char_1050_chen3', { s: 2, manual: true })` →
  `__fx.skillCmd('on' | 'attack' | 'off')` 手动驱动，逐帧 `ofx.update(1/60)` + `render()`，与 `handoff/oxi-s3-capture.mjs`
  的定格手法一致（那边是 `battle.step` 置空 + `app.ticker.stop()`）。
- 取图：视口 **2376×1080 = 792×360 的 3 倍**（官方相机按视口线性缩放，实测龙包围盒恰好 3 倍），
  交付图是从该渲染里**原生 1:1 裁切**的 792×360 窗口（**没有放大插值**），裁切中心固定在她所在格（3× 坐标 1018,582），
  `move`/`closeup` 的窗口对准龙本身。视口标记十字（viewer 的 hit/muzzle/head 调试标记）在每张快照前清掉。
- 未改任何代码 / 数据 / 资产；无 git 写（只 `git add handoff/`）；临时脚本已删。

⚠️ **`renderT` 的口径**：viewer 里没有对局的 `interp.renderT`，记录的是官方特效层自己的时钟
`ofx.time`（下表 `fxT`，单位 s，逐帧 1/60 推进；它就是对局里 `ofx.update(dt)` 累加的那个量）。
`rel` = 相对「技能开启」的秒数。粒子数 / draws / liveKeys 都取自同帧的 `ofx.stats()`、`ofx.frameStats()`、`liveKeys(true)`。

**龙的屏幕包围盒**：在与主拍同一相机、同一 `rel` 时刻上单独渲染龙本体（`__fx.play('chen3_skill_03_buff_r_01')`）并
与空棋盘做像素差求出（`change > 18` 的像素），记录 3× 坐标；`dragonBoxInCrop` 是它落在交付图里的位置/尺寸。

---

## 2. 关键帧表（交付图 792×360，均为原生 1:1 裁切）

| # | 阶段 | 文件 | pass | rel (s) | fxT (s) | 粒子 | draws | 在播 fx 键 (liveKeys) | 龙的屏幕包围盒（图内 x,y,w×h） | 龙占图比 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | cast 起手 | `chen3-s3-dragon-cast-792x360.png` | A 真技能 | 0.10 | 2.300 | 31 | 3348 | `chen3_skill_03_weapon_01`, `chen3_skill_03_range_01`, `chen3_skill_03_buff_r_01` | 313,133 161×126 | 20.3% × 35.0% |
| 2 | spawn 龙出现 | `chen3-s3-dragon-spawn-792x360.png` | A | 0.45 | 2.650 | 64 | 4316 | 同上 | 266,79 252×220 | 31.8% × 61.1% |
| 3 | peak 成形/最盛 | `chen3-s3-dragon-peak-792x360.png` | A | 1.90 | 4.100 | 140 | 8458 | 同上 | 256,49 277×261 | 35.0% × 72.5% |
| 4 | move 移动/攻击（飞龙） | `chen3-s3-dragon-move-792x360.png` | B 官方弹道 main 特效 | 1.10 | 8.567 | 110 | 16527 | `chen3_skill_03_trail_01` | 222,112 348×137（1.5× 视野） | 43.9% × 38.1% |
| 5 | fade 消散 | `chen3-s3-dragon-fade-792x360.png` | A | 2.617 | 4.817 | 128 | 11996 | （已 off，`liveKeys` 空，effects 2 处于 linger） | 261,51 272×259 | 34.3% × 71.9% |
| + | closeup 特写 | `chen3-s3-dragon-closeup-792x360.png` | B | 0.90 | 8.367 | 102 | 16319 | `chen3_skill_03_trail_01` | 113,43 565×274 | **71.3% × 76.1%**（面积 54.3%） |
| + | attack 攻击（附赠） | `chen3-s3-dragon-attack-792x360.png` | A2 同技能打一次 | 0.45 | 9.417 | 68 | 18134 | `weapon_01`, `range_01`, `buff_r_01`, `start_01`, `start_02` | —（整帧覆盖 757×503） | — |

时间轴怎么定的：先在「只有龙」的干净 pass 里按 0.1 s 扫一遍（`_dragon-only-*` + `shoot.json.sweep`），
取「覆盖面积 ≥ 最大面积 80% 的帧里粒子最多的一帧」为 peak（rel 1.9，粒子 64）；起手/出现按 0.10 / 0.45 s；
消散取「关技能后仍绘制东西的最后一帧」（rel 2.617；**再下一帧 rel 2.633 直接 effects=0、粒子 0**，
即 loop 停止后是一次性消失、没有渐变，证据帧 `_dissolve-02633-2376x1080.png`）。

### 龙的形态随时间的量化（只有龙的 pass，3× 坐标像素）
`rel 0.1→0`、`0.2→2`、`0.4→12`、`0.6→21`、`0.8→49`、`0.9→52`（包围盒最高 267×312）、`1.2→59`、
`1.6→55`、`1.9→64`（本次 peak，274×260）、`2.0→` 仍在 60 上下 —— 粒子数一路爬到 ~60 后平台，
形状从「龙首探出」（rel 0.45，252×220）变成「整条龙盘成一环」（rel 1.9，277×261 + 赤金光环）。

---

## 3. 龙到底由什么渲染

- **不是 token / 召唤物**：`data/tokens.json` 里没有任何 chen3/chen2 的 token（全库 22 个 token 无此二者），
  `server/sim/content/kits/ops/op-chen3.js` 也不召唤单位；`skchr_chen3_3` 在 `fx/index.json` 里 `uses/roles.loop` 只有
  三个 owner buff 特效。**龙完全由官方粒子预置体渲染**（Pixi + 官方 `render/vfx` 的 GL 粒子管线，非 spine、非 token 模型）：
  - `chen3_skill_03_buff_l_01` / `chen3_skill_03_buff_r_01`（技能期间 loop，30 节点 / 11 粒子系统 / 192 liveParticles；
    节点含 `long`、`longtou`、`longwei_01`、`longwei_03`；网格 `chenlong`、`Cone002`、`general_ring_06_3_2`；
    材质 `longtou` / `longwei_013` / `longwei_03` / `yanj_*` / `ring_*` / `star_01` / `Torappu/Particles/*`）。
    客户端按朝向取 l/r 之一：本次单位右向，实际起播 **`_r_01`**。
  - `chen3_skill_03_trail_01`（官方弹道 `projectile_chr_chen3_s3` 的 `_mainEffect`，23 节点 / 7 系统；节点含 3 个
    `long` + `longtou`，网格 `chenlong`、`Sphere001`，材质 `long_02` / `chen3_trail_02` / `trail_*` / `wenli_*`）
    ——会飞的那条长龙。
  - 命中侧：`chen3_skill_03_hit_01..04`（含 `longt_01/longt_02`，龙扑击的爆点）。
- 起手/攻击的 cast 预置体是另一组：`chen3_skill_03_start_01`（9 节点，`chen3_dapguang_*` 大幕光/刀光）与
  `start_02`（12 节点 / 10 系统，`baoci_*` 爆刺 + `trail_*` + 地面 `di_01`），它们和 `buff_*` 是两回事——
  所以 `attack` 那张图里同时有龙和赤金刀环。

---

## 4. 真对局链路的一个缺口（如实说明，非本次改动）

按现在的代码，**真对局里看不到「飞龙」`chen3_skill_03_trail_01`**：

- `server/sim/content/kits/ops/op-chen3.js` 的 S3 波是 kit 自管的探针（`unit.mem.chen3Wave`，1.5 格/s、遇高台转向），
  它只发 `battle.fx('chen3Wave', …)` 事件，注释里写明「render/fx 'qi': a procedural blade trail …, not the official
  particle prefab」。
- `public/js/render/fx/kinds.js:22`：`chen3Wave: { a: 'qi', c: 0xdfe8ff, pt: true }` —— 走程序化刀光。
- 我方 grep：`chen3_skill_03_trail_01` / `chenlong` 在 `public/js/` 与 `server/sim/` 里**零命中**；
  `render/vfx/wiring.js` 的 `_fly()` 只会为快照弹道起播 main 特效，kit 波不是快照弹道 → 不会被起播。
- 本次 skilldemo 的 `ofx.spawn` 记录也印证：技能开启只起播 `weapon_01 / range_01 / buff_r_01`，攻击只起播
  `start_01 / start_02`，**没有 `trail_01`**（见 `shoot.json.spawns`）。

即：**真对局能看到的龙 = 盘在脚下的 `buff_r_01` 那条赤龙**（本次 1–3、5 帧就是它的官方渲染）；
**会飞的整条长龙只有在官方弹道被驱动时才出现**（本次 move/closeup 用官方弹道定义驱动它：main 特效 `trail_01`，
速度取 sim 的 `WAVE_SPEED = 1.5` 格/s，方向取她的朝向；`render/vfx/wiring.js:1117-1118` 对右向目标正是
`mirror=false, yaw=atan2(dy,dx)=0`，与本次一致）。要把飞龙接进真对局，需要让 kit 的波走官方弹道（或让 wiring 为
`chen3Wave` 起播 `chen3_skill_03_trail_01`），那属于改代码，本次按红线没有动。

---

## 5. 文件清单与 SHA256

交付图（`handoff/shots/`）：

| 文件 | SHA256 |
|---|---|
| `chen3-s3-dragon-cast-792x360.png` | `a999dbe7f612b513abad559f221e856555aca7f6f81226f2b4d532b3d67b6034` |
| `chen3-s3-dragon-spawn-792x360.png` | `25d1955a8aa043453eae8b2c34692790eda0830379ff9d12755503ab78b77389` |
| `chen3-s3-dragon-peak-792x360.png` | `1d391400ae0e4058e859ae0323533cc567f0a6481913087726e9c0a8ee19ef2e` |
| `chen3-s3-dragon-move-792x360.png` | `ee4790183b51faa0372feee456dc13925aa260dc829e8bd24f7cec0eaa638254` |
| `chen3-s3-dragon-fade-792x360.png` | `a41cb9320e4d732b5ba95c36a70b29f8a81beb9b6d5e0cbd489c3810b58cefa3` |
| `chen3-s3-dragon-closeup-792x360.png` | `533738a2121b4e659df6a97df81af2eabeb0bbf6505033dc1861e33050fea8ba` |
| `chen3-s3-dragon-attack-792x360.png` | `619d7af62ae107f542e35259a0a1356c910c976d092a13a3b0b548fc78230884` |

同目录另有 `*-wide-792x360.png`（整块棋盘 2376×1080 的 3× 盒式降采样，看「龙在盘面什么位置」用）：
cast `d8b56ce7…`、spawn `ac26de1e…`、peak `a2630c73…`、move `23d79719…`、fade `a26b070d…`。

`handoff/chen2-s3-dragon/`：`shoot.json`（全部原始数字：sweep、每帧 stats、spawns、dissolve、flight、problems=[]）、
`_empty-board-2376x1080.png`（像素差基准）、`_dragon-only-{cast,spawn,peak,fade}-2376x1080.png`（只含龙的 pass）、
`_flight-{050,070,090,110,130,150}-2376x1080.png`（飞龙逐帧）、`_dissolve-*.png`（关技能后逐帧，含消失那一帧）、
`ruled-out-chen2/`（假日威龙陈 S3 的对照帧，证明它没有龙）。
