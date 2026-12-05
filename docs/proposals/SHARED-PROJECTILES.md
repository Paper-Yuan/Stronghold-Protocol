# 共享弹道条目：一键多皮肤的问题与建议（SHARED-PROJECTILES）

> **性质**：只读分析 + 方案建议，**不含任何代码/数据改动**。
> **日期**：2026-11-02
> **读者**：业主 / 维护者。
> **结论先行**：这不是「找不到键」的悬空问题（`check-dangling` 一直是 0），而是**归属**问题 ——
> `index.projectiles` 一个键只有一条条目，而这条条目已经被**先烘焙的那套皮肤**的键占满，后接入的皮肤在条目里
> **0 个自己的键**。数据侧不悬空、播放侧今天也看不见（没人播 graphic 弹道），但**一旦渲染层开始播，就会跨皮肤**。
> 建议：**A（一键多条目）先修归属，B（替换下沉渲染层）作为与官方同构的长期目标；C 不成立**。

---

## 0. 一句话说清

同一个 `projectile_*_graphic` 条目被两套以上皮肤共用时，爬取管线「先到先烘焙」：第一套把条目里的默认键换成**自己**的
皮肤键，第二套再来时条目已存在、`crawl_projectile()` 直接返回，随后 `apply_map()` 又因为**源键已经被换掉**而无键可换。
结果：**第二套的 unit 指向这条条目，但条目里播的是第一套的皮肤键。**

---

## 1. 现象与证据

### 1.1 一条条目、两套皮肤、一份键（B16 的现场）

`char_474_glady` 的两套皮肤 `@boc#5` 与 `@epoque#33` 的 `_fakeProjectileConfigs` 点名**同一组** graphic 键。
今天的 `public/assets/local/fx/index.json` 里，那条共用条目仍然是：

```json
"projectile_chr_glady_graphic": {
  "main": "glady_attack_01_trail_boc#5",     ← 先烘焙的 boc#5 的键
  "lifeTime": 10,
  "movement": { "class": "AdvancedMovement", … }
}
```

而 `units["char_474_glady@epoque#33"].projectiles` 照样列着这条键：

```json
["projectile_chr_glady_graphic", "projectile_chr_glady_s1_graphic",
 "projectile_chr_glady_s2_graphic", "projectile_chr_glady_s3_3_graphic"]
```

`epoque#33` 的四条 graphic 条目里，**一条自己的键都没有**。

### 1.2 逐批台账（引自 `handoff/fx-b7..b16-skins/`）

**B7（`handoff/fx-b7-skins/SUMMARY.md` §7.1，「9/15 条命中」）** —— 4 个干员里 3 个的两套皮肤指向同一条 graphic 键：

| 后接入的皮肤 | 共用条目 | 条目里实际烘焙的键 |
|---|---|---|
| `amgoat@summer#5` | `projectile_amgoat_graphic` / `_s2_graphic` / `_s3_graphic` | 全是 `_sanrio#2`（0 个自己的） |
| `poca@rilakkuma#1` | `projectile_chr_poca_graphic` / `_s2_graphic` / `_s3_graphic` | 全是 `_epoque#12`（0 个自己的） |
| `typhon@wild#9` | `projectile_chr_typhon_graphic` / `_s2_1_graphic` / `_s3_aim_graphic` | 全是 `_summer#17`（0 个自己的） |
| `poca@epoque#12` | `projectile_chr_poca_s3_graphic` | 自己的 3 个 **+ 混进 1 个 `poca_skill_03_line_on_rilakkuma#1`** |

**B8（§7.1，「10 个皮肤 × 条目对」）** —— `char_2023_ling` 三套皮肤指向同 5 条 graphic 键：

| 皮肤 | 共用条目 | 条目里实际烘焙的键 |
|---|---|---|
| `ling@ncg#1`（第一套被爬） | `projectile_chr_ling_graphic` / `_s2` / `_s3` / `_soul2` / `_soul2_2` | 自己的 `ling_skill_0{1,2,3}_trail_01_ncg#1` |
| `ling@nian#12` | 同上 5 条 | **0 个自己的** |
| `ling@nian#9` | 同上 5 条 | **0 个自己的** |

**B13（§6.4，「16/31 条被两套以上皮肤共用，其中 7 条跨干员」）** —— 四种形态各有代表：

| 后接入的皮肤 | 共用条目 | 条目里实际烘焙的键 | 形态 |
|---|---|---|---|
| `bgsnow@yun#7` | `projectile_chr_bgsnow_{,_s1,_s2,_s3,_subbow,_subbow_s2,_subbow_s3}_graphic`（7 条） | `*_wild#7` / `token_bgsnow_subbow_*`（默认名） | 同干员两套 |
| `ines@boc#8` | `projectile_chr_ines_{normal,s1,s2,s3}_graphic`（4 条） | `*_ambiencesynesthesia#5` | 同干员两套 |
| `qiubai@ncg#1` | `projectile_chr_qiubai_{,_s1,_s3}_graphic`（3 条） | `*_epoque#31` | 同干员两套 |
| `lin@nian#10` | `projectile_aglina_{,_s2}_graphic` + `projectile_chr_ling_{,_s2,_s3,_soul2,_soul2_2}_graphic`（7 条） | `aglina_*_summer#5` / `ling_*_ncg#1` | **跨干员**（整套皮肤一条自己的都没有） |

> ⚠️ 口径说明：任务书给的「B13 记录 11/24」在仓库里的实际记录是 **16/31**（`fx-b13-skins/SUMMARY.md` §6.4 与 §8.3）。
> **11/24 是 B10 的读数**（§8.3 的批次序列：B9 5 条、**B10 11/24**、B11 21/33、B12 8/56、**B13 16/31**、B14 13/40、
> B15 0/45、B16 5/15）。本文按仓库记录取数，原文照引。

**B16（§6.4，「5 条共享 graphic 弹道」）**：

```
projectile_chr_glady_graphic       ← char_474_glady@boc#5 + @epoque#33   baked: glady_attack_01_trail_boc#5
projectile_chr_glady_s1_graphic    ← 同上                                  baked: glady_skill_01_trail_boc#5
projectile_chr_glady_s2_graphic    ← 同上                                  baked: glady_skill_02_trail_boc#5
projectile_chr_glady_s3_3_graphic  ← 同上                                  baked: common_empty（两套相同，无害）
projectile_chr_necras_graphic      ← char_450_necras@ambienceSynesthesia#7 + @summer#20
                                                                          baked: necras_attack_trail_01_ambiencesynesthesia#7
```

### 1.3 今天的全量读数（只读普查，`index.json` 现况）

对 `public/assets/local/fx/index.json` 直接数（234 套皮肤 unit、526 条「皮肤 → 弹道条目」引用）：

| 读数 | 值 |
|---|---|
| 皮肤 unit | 234 |
| 皮肤 → 弹道条目引用 | 526（条目里带**本套**皮肤键 221 / 带**别套**皮肤键 **96** / 无皮肤后缀 209） |
| 被 >1 套皮肤指向的条目 | 128 |
| **受影响的「皮肤 × 条目」对** | **96**（分布在 **33 套皮肤、82 条条目**上） |

前几名：`narant@littlePony#1` 6 条、`kroos2@nian#8` 5、`archet@shining#1` 5、`lin@nian#10` 5、
`gdglow@snow#5` 4、`gdglow@summer#12` 4、`lumen@sanrio#2` 4、`bgsnow@yun#7` 4、`ines@boc#8` 4、`nymph@epoque#42` 4。

> 「无皮肤后缀 209」不是本缺陷：有些条目本来就没有皮肤版（表里没有对应 `from`），播默认键是**正确**的。
> 真正的缺陷是那 **96** 条：条目里**有**皮肤后缀键，但**不是我这一套的**。

### 1.4 管线自带的计数器为什么抓不到

`merge-report` 里有 `projectileSameAsBefore`（「本次要写的条目在库里已存在」），但它抓不到**同批次内**的共用：
同一批里第一套皮肤是**首次创建**这条条目，第二套的 `crawl_projectile()` 因为键已在本批的 `out` 字典里而直接返回，
**根本没走到写入那一步**（`added_proj` 里只有一条，且属第一套）。实测：

| 批次 | 本批计算的弹道条目 | `projectileSameAsBefore` |
|---|---|---|
| B7 | 15 | **0** |
| B8 | 11 | **0** |
| B13 | 29 | 7（`lin@nian#10` 撞上既有 `aglina_*`/`ling_*`，**跨干员**那条） |
| B16 | 14 | **0** |

也就是说：**B7 的 9 条、B8 的 5 条、B16 的 5 条共用，报告里的计数器全是 0** —— 现有账本只有在「撞上库里
已有的条目」时才记账，同批内的先到先烘焙是隐形的。这正是本文第 6 节要补一条告警的理由。

---

## 2. 根因

### 2.1 数据结构：一个键只有一条条目

`index.json` 的三张表是这样分工的：

| 表 | 键 | 内容 |
|---|---|---|
| `projectiles`（849 条） | **客户端 prefab 名**（`projectile_chr_glady_graphic`） | `main` / `lifeTime` / `movement` / `behaviours` / `effects` / 链式 `projectiles` |
| `units`（785 条） | charId **或** skinId（`char_474_glady@epoque#33`） | `… skills / projectiles[] / refs[]`，`projectiles` 是**条目键的列表** |
| `skins`（779 条） | skinId | `{ source, graphic, points }` —— **没有** `_replaceEffectPairs` 表 |

关键：`projectiles` 的键**就是客户端 prefab 名**，没有皮肤维度；两套皮肤如果点名同一个 `graphicProjectileKey`，
它们在数据里就**只能共享同一条条目**。而 `skins[]` 里又**没有存**那张替换表（它只在构建期用过就丢了），
所以「这条条目本该是谁的」在运行时也无从推断。

### 2.2 代码路径（`handoff/fx-b16-skins/merge-skins.py`，各批同源）

```python
82  def crawl_projectile(shared, proj_roots, eff, key, out, depth=0):
86      key = key.lower()
87      if key in out or key not in proj_roots or depth > 3:
88          return                      # ← ① 已存在即返回：第二套皮肤进不来
...
92      out[key] = entry               # 条目按「客户端原始默认名」建
```

```python
224  crawl_projectile(shared, proj_roots, eff, g, new_proj)   # g = graphicProjectileKey
226  if new_proj.get(g):
227      new_proj[g] = apply_map(new_proj[g], table)          # ← ② 用「本套」的表再替换一遍
```

```python
71  def apply_map(node, table):
72      """Deep copy of `node` with every string value that is a table `from` replaced by its `to`（忽略大小写）"""
73      if isinstance(node, str):
74          return table.get(node.lower(), node)               # ← ③ 只认「源键 = 默认名」
```

```python
228  unit['projectiles'] = sorted({fake_map.get(p.lower(), p) for p in unit.get('projectiles') or []})
```

**三步合起来就是缺陷**：

1. 第二套皮肤的 `crawl_projectile(g, …)` 在 `:87` 直接 `return` —— `new_proj[g]` 还是**第一套烘焙过的**条目；
2. `:226` 仍会执行 `apply_map(new_proj[g], table2)`；
3. 但 `apply_map` 是「把默认名换成 `to`」，而条目里**已经没有默认名了**（第一套已经换成了它自己的键）——
   `table2` 的每个 `from` 在条目里都不存在，于是**一个键都换不掉**。

净效果：`units[第二套].projectiles` 指向条目 `g`，条目里却全是第一套的键。B7 的 `poca@epoque#12` 那条还反证了
另一半：当条目是**它自己**先烘焙时，第三套（`rilakkuma#1`）的表被前一套搬过来用，于是条目里混进
`poca_skill_03_line_on_rilakkuma#1` —— 混合归属。

### 2.3 add-only 让问题无法回改

```python
287  added_proj = {k: v for k, v in new_proj.items() if k not in index['projectiles']}   # 已存在的条目被丢弃
294  for tbl, new in (('units', new_units), ('skins', new_skins), ('projectiles', added_proj)):
```

管线纪律是「只增不覆盖」（每批 SUMMARY 都以此自证 0 删除/0 修改）。这条纪律是对的，但它意味着**共享条目一旦被
烘焙就固定下来**：后续批次即使发现归属错了，也不会覆盖它 —— 只能靠一次**显式的迁移**去修，而不是靠「再跑一遍」。

---

## 3. 为什么今天看不见

### 3.1 播放侧只按 `attack.projectileKey` 取条目

`public/js/render/vfx/` 里所有取弹道条目的地方都是同一个形状 —— `idx.projectiles[<某个键>]`：

| 位置 | 取值来源 |
|---|---|
| `wiring.js:898-899` | `const pk = sk?.projectile \|\| set?.projectileKey` → `this.idx.projectiles[pk]` |
| `wiring.js:1010` | 同一形状的第二处 |
| `skills.js:645-648` | store ability 的 `_projectileKey`（按模式） |
| `skillfx.js:847-848` | 技能自己的 `projectiles[mode]` |
| `funnels.js:194` | 浮游炮的 `projectileKey` |
| `funnelfx.js:306` | 同上 |

这些键全部来自**技能/能力数据里的 `projectileKey`**，而官方 `_fakeProjectileConfigs` 的语义是「逻辑弹走 origin、
渲染走 graphic」—— 本仓**还没有这一层**：`attack.projectileKey` 仍然指着共享的 **origin** 条目（如
`projectile_chr_glady`），graphic 条目（`projectile_chr_glady_graphic`）根本不会被播。

### 3.2 `units[].projectiles` 今天没有任何消费方

`units[<skinId>].projectiles` 是这批管线写进去的「这套皮肤有哪些 graphic 弹道」，但**渲染层一次都没读过它**：
`public/js/render/vfx/*` 里 29 处 `.projectiles` 引用全部是 `idx.projectiles`（按名查表）或技能计划里的
`plan.projectiles`，没有一处读 unit 上的这个字段。所以：

* 数据里错的归属**不会**造成可见错误 —— 因为那条数据还没被播放；
* `check-dangling` 仍然 0 —— 因为姐妹套的键**都登记在 `index.prefabs`** 里，按名解析全部命中。

### 3.3 触发条件：渲染层一接 graphic 弹就跨皮肤

一旦有人实现「按 `_fakeProjectileConfigs` 的语义播放 graphic 条目」（最自然的实现就是读 `units[skinId].projectiles`
并 `idx.projectiles[k]`），**这 96 对立刻全部现形**：穿 `epoque#33` 的 `glady` 会播 `boc#5` 的 trail，
穿 `summer#20` 的 `necras` 会播 `ambiencesynesthesia#7` 的 trail，林「列瑶台」七条全播别人的。

**这是「今天不炸、明天集体炸」**：修它的成本在数据侧（A）是可控的，等渲染层落地之后再修，就要同时改渲染契约。

---

## 4. 三个候选方案

> 三个方案的共同前提：**`server/sim/**` 完全不读 fx index**（全库 grep `projectileKey` 在 `server/sim` 命中 0 处），
> 所以**三者对 golden 的影响都是 0**（仍须跑 `npm run golden` 证明 294/294）。差别在数据形状、渲染契约与工作量。

### 4.1 方案 A：一键多条目（`projectile_x@<skinId>`）

**做法。** 让「同一个 graphic 键在皮肤维度上分叉」：

* 爬取时，若目标键**已被别的皮肤烘焙过**（或本批已建但表不同），就按
  `<originKey>@<series>` 另建一条条目（`projectile_chr_glady_graphic@epoque#33`），用**本套**的表烘焙；
* `units[<skinId>].projectiles` 指到分叉键；**origin 条目原样保留**（默认皮肤与先烘焙那套不受影响）。

**要改的文件。**
`handoff/fx-b*-skins/merge-skins.py`（`crawl_projectile` 的键推导 + `:228` 的 unit 列表改写 + `added_proj` 记账）、
`check-dangling.py`（条目键不再等于 prefab 名，需要按 `@` 拆开再查 `index.prefabs`）、
`verify-skins.mjs`（同样按 `@` 归一）、本批 SUMMARY 的账（新增「分叉条目」一栏）。
渲染层**不需要改**：`idx.projectiles[<键>]` 的查表形状不变，只是键多了一个 `@` 后缀。

**对既有 234 套皮肤的影响。** 纯增量：已有键一个不动、默认皮肤一个不动；只有「后接入那套」的 unit 列表改指向
新键。风险点是**消费方把键当 prefab 名**的地方（`pluginLibrary.js:54` 只是浅拷贝整表，安全；
`funnels.js:194` / `skills.js:648` 用能力数据里的键，安全）—— 需要一次全量 grep 确认没有「键 ⇒ prefab 名」的
隐式假设。

**工作量。** 迁移脚本（对已烘焙的 **96 对 / 82 条条目**重跑一次分叉，需要重新从 bundle 读表）：**1.5–2 人日**
（含一次性迁移 + 全量复核）。以后每批增量成本 ≈ 0（自动分叉）。

**验收。** `check-dangling --batch N` 0 悬空；`verify-skins` 全 resolve；96 对逐条复查「本套键 ∈ 本套条目」；
`npm run golden` 294/294；`npm run typecheck`；一条 `RENDER_E2E` 截图对照（`glady` 两套各一张，第二套的 trail 换成自己的）。

### 4.2 方案 B：替换下沉渲染层（索引保留共享条目，播放时按 unit 的 skin 二次映射）

**做法。** 与官方 `CharacterSkinHooker` 同构：条目永远是**默认名**（共享、不按皮肤烘焙），
播放时按「当前 unit 的皮肤表」把 `main` / `effects` 现换成该套的键。

**要改的文件。**
① 构建期：`merge-skins.py` 把 `_replaceEffectPairs` 落进索引（`skins[<skinId>].pairs` 或 unit 上一张表）——
**今天没存**（§2.1），这是前提；
② 运行期：`public/js/render/vfx/wiring.js` 的取条目处（`:898` / `:1010`）先按 `U.key` 的皮肤表做一次映射再加；
`skillfx.js:847` / `skills.js:645` / `funnels.js:194` / `funnelfx.js:306` 同理 —— **每一处都得拿到 unit 上下文**；
③ 需要一张缓存（`skinId + entry` → 映射后的条目），否则每次播放都深拷贝。

**对既有 234 套皮肤的影响。** 大：所有弹道播放都要经过新的一层重映射。表里没有配对的皮肤走恒等（不变），
但**漏传 unit 上下文的调用点会静默退回默认键**——这类 bug 不报错、只播错，验收成本高。

**工作量。** **3–5 人日**（索引 schema + 6 处调用点 + 缓存 + `RENDER_E2E` 全量对照）。收益是与官方语义一致、
数据侧最干净（一条条目、零分叉），并且**顺手把「graphic 弹道到底怎么播」这件事一起做掉**。

**验收。** 必须逐条比对：对每套有表的皮肤，播放时取到的条目与新方案 A 的分叉条目**逐字段相等**（这是最硬的
等价性验收）；`npm run golden` 294/294；`RENDER_E2E` 覆盖 B16 那 5 对 + B13 的 21 对；`npm run typecheck`。

### 4.3 方案 C：按 skin 拆 bundle 条目（若上游数据可分）

**做法。** 如果客户端本来就给每套皮肤一份独立的弹道 prefab（`projectile_chr_glady_graphic_epoque#33`），
直接爬成独立条目即可。

**这条路不成立。** 两套皮肤的 `_fakeProjectileConfigs` 点名的 `graphicProjectileKey` **是同一个字符串** ——
这正是它们相撞的原因（B16 §6.4 的 5 条表、B7 §7.1 / B8 §7.1 同）。上游没有按皮肤分的弹道 prefab，
`crawl_projectile` 的 `proj_roots` 里也不存在这样的键。**只有客户端自己改了数据才可能成立**，
所以它不是「工作量大小」的问题，是**没有数据可用**。工作量：0.5 人日（做一次取证即可证伪），收益 0。

### 4.4 对照表

| | A 一键多条目 | B 下沉渲染层 | C 按皮肤拆 bundle |
|---|---|---|---|
| 改哪里 | 合并脚本 + 校验器（数据侧） | 索引 schema + 6 处渲染调用点 | 无（数据不支持） |
| 条目键是否仍是 prefab 名 | **否**（多了 `@<series>`） | 是 | 是 |
| 对 234 套既有播放 | 增量、不动既有键 | 全量经过一层映射 | 无影响（但也不存在） |
| 出错方式 | 分叉键写错 ⇒ 该套播默认 | 漏传上下文 ⇒ 静默播默认 | —— |
| golden 影响 | 0（sim 不读 fx index） | 0 | 0 |
| 工作量 | 1.5–2 人日（含一次性迁移） | 3–5 人日 | 不成立 |
| 与官方语义 | 偏离（官方在运行时替换） | **同构** | 同构（若上游支持） |

---

## 5. 推荐 / 不推荐

**推荐：A 先做，B 随后。**

* **A 现在做**：它是**唯一能把归属修对、又不碰既有 234 套键**的方案；成本低（数据侧），且它顺带把「这套皮肤有
  哪几条 graphic 弹道」变成**无歧义**的数据 —— 渲染层将来接 graphic 弹时，直接读 `units[].projectiles` 就对，
  不需要在播放时再懂皮肤表。
* **B 作为长期目标**：它才是官方形态（`CharacterSkinHooker` 在运行时改名），数据最干净。等到「渲染层真的开始播
  graphic 弹」那一次一并做，验收标准就用 A 的分叉条目做等价性对照（§4.2）。**单做 B 而不做 A 也能自洽**，
  但那意味着在那一天之前，数据里那 96 对的错归属继续留着 —— 谁先接渲染层，谁就得先啃这块。
* 两者**不冲突**：A 的产物（分叉条目）正好是 B 的验收基准；A 之后 B 可以渐进（先只在 `wiring.js` 一处生效）。

**不推荐：C**（上游没有按皮肤分的 prefab，见 §4.3），**以及**任何「为了消掉告警去改共享 origin 条目」的做法
（见第 7 节红线）。

---

## 6. 短期记账措施（防止静默恶化）

在每批都在用的 `check-dangling.py`（B16 版：`handoff/fx-b16-skins/check-dangling.py`，第 65-76 行那段
`for p in unit.get('projectiles')` 的循环里）加**一条告警，不改变退出码**：

```
对每个皮肤 unit 的每条 projectiles[] 条目 e：
  本套后缀 = '_' + series.lower()
  若 e 的 main/effects 里存在带 '#<n>' 后缀的键、且没有一个以本套后缀结尾，
  而本套在 index.prefabs 里确实有 '_<series>' 键
  ⇒ 记一行 SHARED-FOREIGN: <skinId> -> <entry>  (baked: <foreignKey>)
```

要点：

* **只告警、不失败**（`exit code` 仍是 0）—— 它是「已知待修债务」，不该让合规批次变红；
* 但 SUMMARY 必须**原样引用这一行的计数**，让每批的「共享条目数」像「悬空数」一样可追溯；
* 理想目标是**新批次 0 条**（B15 已经做到 0/45，说明不是不可避免的）；
* 迁移完成（A 落地）后，这条告警应恒为 0，届时可升级为硬失败。

仓库级（可选，另立一项）：把同一段判定放进 `tools/` 的只读检查里，随 `npm run ci` 跑一次全量——
但那是新增工具，不在本文范围。

---

## 7. 红线

**不得为了消除这条告警去改共享 origin 条目。**

原因：`projectile_chr_glady_graphic` 这类条目是 **origin** —— 默认皮肤（没有表的那套）与**先烘焙那套**都在用它。
把它的 `main`/`effects` 改成后接入那套的键，等于用「改错默认皮肤」的方式去掩盖「后一套没有自己的条目」：
* 默认皮肤（`char_474_glady` 本体）会立刻播成皮肤特效；
* 先烘焙那套（`boc#5`）也会跟着错；
* 而 `check-dangling` 依然 0，问题反而**更难被发现**。

同理**不许**：

* 直接手改 `public/assets/local/fx/index.json`（它是生成物，必须经 `merge-skins.py` 走一遍）；
* 为了让告警消失而把后一套皮肤的 `unit.projectiles` 清空（那是「不播」而不是「播对」）；
* 把「已登记、播不到」写成「已生效」（今天没有任何消费方读 `units[].projectiles`，见 §3.2）。

---

## 8. 附：本文的取证方式（只读，可复现）

| 结论 | 怎么来的 |
|---|---|
| §1.1 共用条目与烘焙键 | 直接读 `public/assets/local/fx/index.json` 的 `projectiles["projectile_chr_glady_graphic"]` 与 `units["char_474_glady@epoque#33"].projectiles` |
| §1.2 逐批台账 | `handoff/fx-b7-skins/SUMMARY.md` §7.1、`fx-b8-skins` §7.1、`fx-b13-skins` §6.4 / §8.3、`fx-b16-skins` §6.4 / §8.5，以及各批 `probe-shared-entries.txt` 的 `FOREIGN` / `own []` 行 |
| §1.3 全量读数 | 对 `index.json` 的只读普查：遍历 234 个带 `skin` 的 unit，逐条解析其 `projectiles[]` 条目的全部字符串，按 `_<series>` 后缀归类 |
| §1.4 计数器为何抓不到 | 各批 `merge-report-*.json` 的 `projectiles` / `projectileSameAsBefore` 字段 |
| §2 根因 | `handoff/fx-b16-skins/merge-skins.py:71-79`（`apply_map`）、`:82-124`（`crawl_projectile`，早退在 `:87`）、`:224-232`（爬取 + 再替换 + unit 指向）、`:287-301`（add-only）；`index.json` 的 `units` / `projectiles` / `skins` 三张表的结构 |
| §3 不可见 | `public/js/render/vfx/{wiring,skills,skillfx,funnels,funnelfx}.js` 的 `idx.projectiles[...]` 取表点（§3.1 表）；`units` 上 `.projectiles` 在渲染层 0 处被读；`server/sim/**` grep `projectileKey` = 0 处 |
