# 炸惊模拟 · 数值表（生成物，勿手改）

> 由 `tools/export-zhajing-numbers.mjs` 从 `data/modes/zhajing/*.json` 与 `docs/zhajing/effects.json` 生成。机器可读版见同目录 `numbers.json` / `chess.json` / `garrisons.json` / `effects.json`；引入步骤见 `README.md`。

数据版本：`0.4.2-Yuan` · 棋子 199 条 · 卫戍 248 条 · 惊变 99 + 敌方 21 + 隐秘 10 张 · 盟约覆盖 21 条 · 惊变羁绊 18 条 · 装备 11 件 · 策略 2 条

## 1. 两条模式记录的关键数值

| 键 | 单人 `mode_single_zhajing` | 同盟 `mode_multi_zhajing` | 含义 |
| --- | --- | --- | --- |
| `lastRound / bossRound / hiddenRound` | 14 / 14 / 15 | 14 / 14 / 15 | 最后一回合 / 关底 Boss / 隐秘核心 |
| `economy.benchSize` | 20 | 20 | 整备区格数（官方 10） |
| `economy.equipPerChess` | 2 | 2 | 每名干员装备件数 |
| `economy.incomeCap` | 0 | 0 | 0 = 收入不封顶 |
| `economy.interest` | capital=5 interest=1 max=2 | capital=5 interest=1 max=2 | 每 5 资金 +1，每回合上限 2 |
| `economy.leftoverFundsLost` | false | false | false = 资金跨回合不清零 |
| `allyScale hp/def/atk` | hp=3 def=3 atk=2.5 | hp=3 def=3 atk=2.5 | 我方白值倍率 |
| `bondLayerCap` | 9999 | 9999 | 盟约层数上限（官方 999） |
| `hiddenBossHpMul` | 2 | 2 | 隐秘核心领袖血量再乘 |
| `enemyCountMul` | 1 | 1.2 | 出怪量系数（本仓无读取者） |
| `bans (core/addon)` | core=3 addon=4 | core=3 addon=4 | 禁盟约数量 |
| `jibian.cards / rerolls` | 3 / 4 | 3 / 4 | 每轮三选一 / 每局重抽预算 |
| `jibian.rarityWeights` | normal=35 rare=30 epic=20 legend=10 hidden=5 | normal=35 rare=30 epic=20 legend=10 hidden=5 | normal/rare/epic/legend/hidden |
| `noCoreBondLegendWeight` | 20 | 20 | 无核心盟约时的传说卡补正 |
| `enemyJibian.rounds` | 1, 6 | 1, 6 | 敌方惊变抽取回合 |
| `enemyJibian.rarityWeights` | normal=7 epic=2 legend=1 | normal=7 epic=2 legend=1 | normal/epic/legend |
| `upgradePrices` | 5, 8, 11, 12, 13 | 5, 8, 11, 12, 13 | 商店升 2..6 级价格 |
| `maxShopLevel` | 6 | 6 | 商店最高级 |

## 2. 经济：收入曲线

`economy.income[round]`（index 0 恒为 0；官方公式 `min(3+round, 12)`）。

| 回合 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 收入 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 |

棋子价格覆盖（未列出的等级沿用官方表）：

| 等级 | normal | golden |
| --- | --- | --- |
| 2 | 2 | 2 |

## 3. 回合表（单人；同盟的差别见下）

`combatTimeLimit` 是关卡的 maxPlayTime（**真实秒**，游戏内时限 = ×`combatTimeScale`=2）；`levelMaxPlayTime` 只有 Boss/隐秘轮被读（`gamedata.bossLevelTime`，Boss 关倒计时），普通轮的数据值不参与任何计算。

| 回合 | 关卡模板 | 战斗时限(真实秒) | 游戏内时限(×2) | Boss 倒计时 | 准备计时 | 特殊阶段 | 敌方 hp× | atk× | def× | 出怪量× |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | act1autochess_01 | 65 | 130 | — | 不计时 | jibian | 12 | 3.9 | 2 | 1.2 |
| 2 | act1autochess_02 | 65 | 130 | — | 不计时 | express | 14.64 | 3.9 | 2 | 1.2 |
| 3 | act1autochess_03 | 75 | 150 | — | 不计时 | jibian | 17.86 | 3.9 | 2 | 1.2 |
| 4 | act1autochess_04 | 75 | 150 | — | 不计时 | — | 21.79 | 7.8 | 4 | 2 |
| 5 | act1autochess_05 | 75 | 150 | — | 不计时 | — | 26.58 | 7.8 | 4 | 2 |
| 6 | act1autochess_06 | 90 | 180 | — | 不计时 | jibian | 32.43 | 7.8 | 4 | 2 |
| 7 | act1autochess_07 | 105 | 210 | — | 不计时 | express | 52.54 | 7.8 | 4 | 2 |
| 8 | act1autochess_h01 | 105 | 210 | — | 不计时 | jibian | 127.68 | 15.6 | 8 | 2 |
| 9 | act1autochess_h02 | 115 | 230 | — | 不计时 | bountyHigh | 206.83 | 15.6 | 8 | 2 |
| 10 | act1autochess_h03 | 115 | 230 | — | 不计时 | jibian | 335.07 | 15.6 | 8 | 2 |
| 11 | act1autochess_h04 | 135 | 270 | — | 不计时 | bountyHigh | 723.74 | 15.6 | 8 | 2 |
| 12 | act1autochess_h05 | 135 | 270 | — | 不计时 | express | 1172.46 | 15.6 | 8 | 2 |
| 13 | act1autochess_h06 | 135 | 270 | — | 不计时 | — | 1899.4 | 15.6 | 8 | 2 |
| 14 | Boss | — | — | 120 | 不计时 | boss | 3077.02 | 15.6 | 8 | 2 |
| 15 | 隐秘核心 | — | — | 120 | 不计时 | hidden | 4984.78 | 15.6 | 8 | 2 |

同盟的差别：`prepTime` 每回合有值（115/145/150/155/175/200/245/265 秒），`enemyScale` 是另一套曲线（hp 20→2560 绝对值、atk 3/6/12、无 countMul），`enemyCountMul` 1.2，`bossTemplates` 不带 `_s` 后缀，`specialPhaseTime` 16。

## 4. Boss 池与领袖血池

- 关底权重：boss_1=6、boss_2=6、boss_3=6、boss_4=5、boss_5=10、boss_6=5、boss_7=5
- 隐秘核心权重：boss_8=50、boss_9=40、boss_10=40
- bossHpScale：bloodPointKey=`bloodPointAbyss`、unaffectedByEnemyScale=true、hpMul=5、atkMul=6、baseHp=1000000000000、def=9000、ladder=perExtra=1 after4=1 doubleAfter10=false

## 5. 商店与升星奖励

- 升级价：5 / 8 / 11 / 12 / 13（升到 2..6 级）
- 每级槽位：L1 棋4/装1 · L2 棋5/装1 · L3 棋5/装1 · L4 棋6/装1 · L5 棋6/装1 · L6 棋6/装1
- 调度中心赠礼：升到 3/5/6 级各送 `chess_item_6_09_e_a`（变形同构体）
- 升星奖励：count=3、price=0、sameBond=true；tierWeights=1=15 2=15 3=30 4=20 5=12 6=8；tierWeightsByLevel=1=2=70 3=30 2=3=70 4=30 3=4=70 5=30 4=5=70 6=30 5=6=100 6=6=100（本仓只读 count/price，tierOffset/maxTier 取缺省；sameBond/tierWeights* 为该包自带的抽取参数，本仓无读取点）

## 6. 惊变抽取

- 我方：每次 3 张、每局重抽 4 次、稀有度权重 normal=35 rare=30 epic=20 legend=10 hidden=5、无核心盟约时传说补正 20
- 池分布：normal 23 / legend 20 / hidden 8 / epic 26 / rare 22（共 99 张）
- 敌方：第 1、6 回合各抽一次，权重 normal=7 epic=2 legend=1；池 21 张（normal 6 / epic 8 / legend 7）
- 隐秘惊变：R15 保底 1 张 hidden + 1 张普通池，池 10 张，揭示动画 2200/1800 ms

## 7. 盟约的 zj 覆盖（21 条）

`bb` 是被炸惊改写的量化参数；未列出的键沿用官方记录。`spec.zj` 是改动说明（引自数据），完整文案见 `numbers.json`。

| 盟约 | zj.bb |
| --- | --- |
| sargonShip | max_buff_stack_cnt=9999 base_atk=0.02 |
| victoriaShip | layer=100 |
| kjeragShip | bond_eff_kjerag[storm].time_per_stack=0 bond_eff_kjerag[storm].damage_value=2000 bond_eff_kjerag[storm].damage_value_per_stack=50 |
| lateranoShip | atk_per_consume=0.2 max_atk_for_consume=4 zj_damage_up=0.6 zj_damage_up_per_stack=0.002 |
| egirShip | zj_hp_to_atk_ratio=0.3 zj_hp_to_atk_tier=3 damage_value=32500 zj_devour_knockout=1 zj_devour_cur_atk=1 |
| siracusaShip | zj_hide_atk_pct=0.5 zj_hide_atk_per_stack=0.001 base_damage=50000 damage_per_stack=500 attack_speed_per_stack=0.4 |
| kazimierzShip | atk_when_born_per_stack=0.0007 double_deploy=1 max_atk_when_born_per_stack=0.02 |
| swiftShip | zj_sp_per_layer=0.1 |
| skillfulShip | attack_speed_per_stack=0.5 |
| steadShip | zj_hp_to_atk_ratio=0.2 zj_hp_to_atk_char_cnt=5 zj_block_every=30 zj_block_add=1 |
| deputShip | def_per_stack=0.01 layer=10 more_layer=30 |
| visiShip | layer2=200 visi_hits=0 visi_hits_per=1 |
| miraShip | prob=0.00075 |
| investShip | layer=0 |
| raidShip | zj_sp_refund=10 zj_sp_refund_per_stack=0.1 zj_raid_char_cnt=3 zj_aspd_every=1 |
| maniShip | count=2 |
| mujicaShip | attack_speed_per_stack=0.1 |
| penguinShip | zj_redeploy_2=-0.5 zj_redeploy_3=-0.75 zj_free_deploy=1 |
| physicianShip | zj_atk_pct=0.6 |
| seesShip | base_atk=0.1 atk_per_stack=0.0025 base_attack_speed=10 attack_speed_per_stack=0.2 base_sees_talent=15 sees_talent_per_stack=0.02 |
| suiShip | zj_atk_def_pct=0.3 zj_atk_def_char_cnt=2 zj_burn_ratio=0.2 zj_burn_char_cnt=3 zj_sui_atk_pct=1 zj_sp_regen=1 zj_all_hp_pct=0.3 zj_aspd=120 zj_sui_char_cnt=4 |

炸惊新增盟约（zjOnly）：

| 盟约 | 名称 | zj.bb | effectId |
| --- | --- | --- | --- |
| mujicaShip | 颂乐人偶 | attack_speed_per_stack=0.1 |  |
| penguinShip | 企鹅物流 | zj_redeploy_2=-0.5 zj_redeploy_3=-0.75 zj_free_deploy=1 |  |
| physicianShip | 医师 | zj_atk_pct=0.6 |  |
| seesShip | S.E.E.S | base_atk=0.1 atk_per_stack=0.0025 base_attack_speed=10 attack_speed_per_stack=0.2 base_sees_talent=15 sees_talent_per_stack=0.02 |  |
| suiShip | 岁 | zj_atk_def_pct=0.3 zj_atk_def_char_cnt=2 zj_burn_ratio=0.2 zj_burn_char_cnt=3 zj_sui_atk_pct=1 zj_sp_regen=1 zj_all_hp_pct=0.3 zj_aspd=120 zj_sui_char_cnt=4 |  |

## 8. 惊变羁绊（18 条）

| id | 名称 | 门槛 | 成员 | 效果 |
| --- | --- | --- | --- | --- |
| ave_mujica | 开始吧，今夜的假面舞会 | 2 / 3 | 3 张 | 一档（2）：【颂乐人偶】干员开启技能进入Fever状态所需的Fever上限减半（450→225）；Fever期间所有干员获得所有【颂乐人偶】成员攻击力总和30%的鼓舞效果。二档（3）：所需的Fever上限减少至50；鼓舞效果提升至50%。 |
| dmg2dmg | 伤害转伤害 | 2 | 2 张 | 你的干员造成的所有伤害变为真实伤害，攻击力+50%。 |
| steady | 脚踏实地 | 2 / 3 | 5 张 | 你的附属盟约层数叠加时获得的层数增加100%。（二档200%） |
| glory | 重振荣光 | 2 / 3 | 3 张 | 你的【卡西米尔】干员攻击距离+1，攻击力+100%。（二档翻倍） |
| empathy | 共感 | 2 | 4 张 | 把场上所有干员的攻击力变成整备阶段结束时场上攻击力最高干员的攻击力。 |
| siracusa_wrath | 叙拉古人的愤怒 | 2 | 2 张 | 你立刻获得精锐的荒芜拉普兰德和缄默德克萨斯。 |
| freeship | 包邮 | 2 / 3 | 3 张 | 你在购买5阶干员时不再需要消耗资金。（二档增加6阶） |
| roguelike_fan | 集成战略爱好者 | 3 / 6 | 7 张 | 你随机获得一个未获得过的藏品类惊变。 |
| cheat | 出老千 | 2 | 5 张 | 你的部分惊变效果改变。 |
| modern_strongest | 现代最强 | 3 | 3 张 | 你的所有干员释放技能不再需要技力，攻击力+1000%，攻击速度+360，攻击距离+2。 |
| army_alert | 惊动军方 | 2 | 3 张 | 你立刻获得一个精锐望。 |
| great_seal | 伟大封印 | 2 | 2 张 | 当你的结城理死亡时，立刻处死场上血量最高的敌人，且你的结城理本回合无法再部署（仅限一次）。 |
| true_investor | 真·投资人 | 4 | 10 张 | 返还触发前消耗的所有资金，并使每个【获得时】效果翻倍。 |
| toopainful | 因为太怕痛就全点防御力了 | 2 / 3 | 4 张 | 一档：防御力和法术抗性增加70%；二档：被你干员阻挡的敌人每秒受到最大生命值10%的真实伤害。 |
| glorious_evo | 光荣进化 | 2 | 3 张 | 你的【阿戈尔】干员基础数值提升300%。 |
| steel_heart | 钢化你心 | 2 | 4 张 | 你的所有干员生命值+100%。（最终乘算） |
| craftsman | 工匠精神 | 2 | 2 张 | 你的干员每装备1个维式战锤系列武器，会额外获得5%的攻击力加成（最终乘算）。 |
| layers_fan | 层数厨 | 3 | 5 张 | 你的所有盟约层数叠加时获得的层数翻倍。 |

## 9. 装备（11 件）

| id | 名称 | 价格 | buffs | implFormula |
| --- | --- | --- | --- | --- |
| chess_item_jibian_banteng | 板藤 | 0 |  | no battle effect — 惊变「板藤」 pays 4 funds per prep (server/sim/content/jibian.js) |
| chess_item_jibian_chaodabei | 超大杯 | 0 | key=env_gbuff_new_with_verify countType=NONE bb=atk=2 sp_recovery_per_sec=2 bbStr=key=attr_common_global_buff | ATK% += atk（与其它 ATK% 加算）· 技力恢复 += sp_recovery_per_sec/s —— 惊变「超大杯」的奖杯 |
| chess_item_jibian_gaoluzhipiao | 高卢银行支票 | 0 |  | prep side only. Each 整备阶段 start (HOOKS.jibian_gaoluzhipiao.onPrepStart -> chequeSettle) rolls one of +10 / 0 / -10 (and +100 with CHEQUE_JACKPOT = 10%) and ADDS it to the current value: value = max(0, prev + roll) — accumulate with a floor of 0; the roll never SETS the value. chequeAccrue (onBattleResult) raises the weight of +10 for kill / leak / saved until the next settle. cashCheque spends it (server/match/player/economy.js); a value of 0 cannot be cashed. Implemented in server/sim/content/jibian.js (CHEQUE_START / CHEQUE_JACKPOT / chequeWeights). |
| chess_item_jibian_jisusongda_epic | 极速送达！ | 0 |  | no battle effect — 惊变「极速送达！」的包裹开启结算尚未实现（见 server/sim/content/jibian.js）；史诗档记录 |
| chess_item_jibian_jisusongda_normal | 极速送达！ | 0 |  | no battle effect — 惊变「极速送达！」的包裹开启结算尚未实现（见 server/sim/content/jibian.js）；普通档记录 |
| chess_item_jibian_jisusongda_rare | 极速送达！ | 0 |  | no battle effect — 惊变「极速送达！」的包裹开启结算尚未实现（见 server/sim/content/jibian.js）；稀有档记录 |
| chess_item_jibian_trophy | 奖杯 | 0 | key=env_gbuff_new_with_verify countType=NONE bb=atk=1 bbStr=key=attr_common_global_buff | ATK% += atk (additive with other ATK% buffs) — 惊变「老子是冠军他是什么」的奖杯 |
| chess_item_mujica_mask_a | 谜の假面 | 3 | key=env_gbuff_new_with_verify countType=NONE bb=atk=0.5 bbStr=key=attr_common_global_buff | Wearer gains bond 颂乐人偶 (bonds.json mujicaShip.zj.equipCombo lists this item key) and ATK +50% (buffs.atk 0.5). canGiveBond:true ⇒ GameData.morphEquipSlot third slot: it does not count against equipPerChess and invariants.js allows at most ONE such item per operator, which is exactly the "cannot be worn with 变形同构体" rule. |
| chess_item_sees_armband_a | “S.E.E.S”袖章 | 3 | key=env_gbuff_new_with_verify countType=NONE bb=atk=0.5 bbStr=key=attr_common_global_buff | Wearer gains bond S.E.E.S (bonds.json seesShip.zj.equipCombo lists this item key) and ATK +50% (buffs.atk 0.5). canGiveBond:true ⇒ GameData.morphEquipSlot third slot: it does not count against equipPerChess and invariants.js allows at most ONE such item per operator, which is exactly the "cannot be worn with 变形同构体" rule. |
| chess_item_sees_evoker_a | 人格面具召唤器 | 3 |  | Doubles the S.E.E.S bond effect on the wearer. Implemented battle-side in server/sim/content/bonds/addon/battle.js (the ID.sees block): m = 2 when the unit carries chess_item_sees_evoker, so ATK bonus (10+0.25L)/100 and ASPD (10+0.2L) are doubled, and the 100层 SP-cost cut is doubled too (still capped at baseSpCost-1 so the SP bar never disappears). |
| chess_item_sees_uniform_a | 月光馆学园校服 | 3 | key=env_gbuff_new_with_verify countType=NONE bb=atk=1 attack_speed=120 bbStr=key=attr_common_global_buff | ATK +100% (buffs.atk 1.0) and ASPD +120 flat (buffs.attack_speed 120 — the flat key 叙拉古正装/拉特兰桥夹 use), both permanent while equipped (kind: passive). requiresBondId=seesShip: meant for S.E.E.S members only (equipping the 袖章 makes a wearer one) — NOTE: the engine enforces requiresBondId only in the bot / data validation, not in the player equip path. No stacking (stackMax/stackGroup absent). Granted free on the first 岳羽由加莉 (bonds/addon/meta.js onGain). |

## 10. 策略（2 条）

| id | 名称 | buffs | params | desc |
| --- | --- | --- | --- | --- |
| band_zj_fuuka | 山岸风花 | key=zj_fuuka_sees_deploy bb=mult=2 bbStr=key=zj_fuuka_sees_deploy | mult=2 | 【神通法】战斗中【S.E.E.S】干员部署时，获得相当于2倍调度中心等级的【S.E.E.S】层数。 |
| band_zj_si | 祀 | key=zj_si_grant_chyue bb= bbStr=, key=zj_si_skill_layers bb=layer=1 bbStr=key=zj_si_skill_layers, key=zj_si_spend_sui bb=spend=50 bbStr= | layer=1 spend=50 | 【长兄如父】第1回合获得一名精锐重岳（炎 / 岁 / 迅捷盟约），其发动技能时使已激活的【炎】、【迅捷】层数+1；累计花费50资金后，获得1名4阶及以上随机的精锐<岁>干员。（技能局内可切换） 在<岁>部分干员缺席时体验可能不完整 |

## 11. 名册（199 条棋子 / 248 条卫戍）

按 tier 计数：

| tier | 条数 | 其中精锐 | grantOnly |
| --- | --- | --- | --- |
| 1 | 28 | 14 | — |
| 2 | 28 | 14 | — |
| 3 | 39 | 20 | — |
| 4 | 36 | 18 | — |
| 5 | 36 | 18 | 白铁、白铁 |
| 6 | 32 | 16 | 重岳、重岳 |

完整白值见 `chess.json`（199 条）与 `garrisons.json`（248 条）；名册索引在 `numbers.json` 的 `roster`。

未打 `zhajing` 标记的 9 条（包内即如此，两个池子都进不去）：

| chess id | 名称 | visible |
| --- | --- | --- |
| chess_chen3_a | 赤刃明霄陈 | false |
| chess_chen3_b | 赤刃明霄陈 | false |
| chess_zj_13_a | 锡人 | false |
| chess_zj_13_b | 锡人 | false |
| chess_zj_22_a | 赫拉格 | false |
| chess_zj_22_b | 赫拉格 | false |
| chess_zj_91_a | 锏 | false |
| chess_zj_91_b | 锏 | false |
| chess_zj_pure_a | 斯卡蒂 | false |

## 12. 惊变卡逐卡效果数值（代码层）

数据层的卡面（名称/稀有度/文案）在 `numbers.json` 的 `content.jibianCards`；这里给的是**代码里写死的效果数值**。`状态` 取值：implemented 已实装、partial 部分实装、inert 无数值或未实装、data-driven 数值在 data 记录里。完整出处（file:line + 代码原文）见 `effects.json`。

### 12.1 我方惊变（99 张）

| # | 名称 | 稀有度 | 状态 | 代码内数值 |
| --- | --- | --- | --- | --- |
| 1 | 死亡回归 `jibian_siwanghuigui` | normal | implemented | used_key=jibian:siwanghuigui:used 一局一次的计数器键；used_check=一旦 > 0 就不再发动 一局一次的前置判定；once=1 标记已用（1 = 用掉了）；lp_on_return=3 目标生命 = max(1, 发动时生命) + 3（下限 1 也在同一行）；snapshot_at_round_start=本回合整备阶段的快照 回合开始时抓快照（商店牌面 + 已拥有 uid），发动时回滚到它 …(+1) |
| 2 | 赤霄剑法 `jibian_chixiaojianfa` | legend | implemented | chen3_wave_cap=200000000 点（赤刃明霄陈三技能剑气波的每击伤害上限）；grant_chess=chess_chen3_a 棋子 id（永久记录 + golden，买不到） |
| 3 | ？*/）层数/¥）dgxu `jibian_cengshudaluan` | hidden | implemented | min_stacked_bonds=2 个（可叠加盟约少于此数则整张卡不动作）；K.cengFirst=jibian:cengshudaluan:first 计数器键（记下抽到这张卡的回合号） |
| 4 | 薛定谔的猫 `jibian_xuedingedemao` | epic | implemented | lucky_chance=0.5 概率（每名干员「无法被击倒」的判定阈值）；execute_damage=1000000000 点（真实伤害，sourceless，等同处决）；fatal_save_hp=1 点生命（fatal 钩子挡下致死伤害后保底血量） |
| 5 | 追忆 `jibian_zhuiji` | hidden | implemented | trigger_round=14 回合（即将进入第 14 回合时触发）；rewind_round=10 回合（改为进入第 10 回合整备阶段） |
| 6 | “神秘”商店 `jibian_shenmishangdian` | epic | implemented | first_charge_delay=3 回合（抽到时排定的下一次充能时刻）；charge_period=3 回合（充能周期：每 3 回合 +1 次）；cheat_min_tier=5 阶（出老千时的干员阶下限）；shop_max_tier=6 阶（无视商店等级的抽取上限）；cheat_price=1 资金（出老千时的固定售价） …(+4) |
| 7 | 恶魔契约 `jibian_emoxieyue` | hidden | implemented | dev_pay_switch=1 开关（1 = 打开 lp 抵扣）；lp_gain=3 点目标生命（每回合 +3）；K.devPay=jibian:emoxieyue:pay 计数器键（恶魔契约的抵扣开关） |
| 8 | “111真复活吗哥” `jibian_111fuhuoma` | normal | implemented | target_char=char_183_skgoat 干员 charId（只对地灵生效）；fallback_bond_1=miraShip 盟约 id（取不到 pieceBonds/记录 bonds 时的兜底第一个）；fallback_bond_2=visiShip 盟约 id（兜底第二个） |
| 9 | “时光之末” `jibian_shiguangzhimo` | rare | implemented | saved_lp=1 被救回时目标生命设为 1（该类不淘汰）；round_scope=非 boss / 非隐秘轮才生效 生效范围（卡面写「非boss战」）；saved_flag=ev.saved = true 只置「不淘汰」，LP 由 settle 设 1；once=触发即消耗（removeEffect） 一局一次 |
| 10 | 玻璃大炮 `jibian_bolidapao` | normal | implemented | atk_pct_per_pick=1 攻击力 +%（加算；× 选卡次数）；hp_pct_per_pick=-0.6 最大生命 +%（加算；× 选卡次数，负值） |
| 11 | 腐蚀 `jibian_fushi` | normal | implemented | scan_interval=0.5 秒（扫描「新出现的被阻挡敌人」的间隔）；tick_interval=1 秒（腐蚀 buff 的结算节拍）；def_shred_per_sec=-0.04 防御（每秒 −4% 当前值）；res_shred_per_sec=-0.04 法抗（每秒 −4% 当前值） |
| 12 | 冰霜光环 `jibian_shuangguanghuan` | normal | implemented | pulse_radius=1.5 格（以干员为圆心的脉冲半径）；cold_duration=2 秒（每次脉冲施加的寒冷时长）；pulse_period_base=10 秒（基础间隔，÷ 选卡次数 n） |
| 13 | 人事部文件夹 `jibian_renshibuwenjianjia` | epic | implemented | deploy_cap_bonus=2 人（可部署人数 +2） |
| 14 | 大乱斗 `jibian_daluandou` | normal | implemented | atk_mul_cheat_branch=2 倍（攻击力 ×2；出老千时不洗位置的那支）；atk_mul_shuffled_branch=2 倍（攻击力 ×2；正常洗位置的那支） |
| 15 | ？！强强？！ `jibian_qiangqiang` | normal | implemented | atk_pct_per_pick=0.15 攻击力 +%（加算；× 选卡次数）；def_pct_per_pick=0.15 防御 +%（加算；× 选卡次数）；hp_pct_per_pick=0.15 最大生命 +%（加算；× 选卡次数） |
| 16 | 刀枪不入 `jibian_daoqiangburu` | normal | implemented | def_pct_per_pick=0.5 防御 +%（加算；× 选卡次数） |
| 17 | 魔术表演 `jibian_moshubiaoyan` | normal | implemented | aspd_per_pick=70 攻速（点；× 选卡次数） |
| 18 | 这杯我请 `jibian_zhebeiwuqing` | epic | implemented | free_price=0 资金（每回合首个干员/首件装备的售价）；used_flag=1 标记（本回合的免费名额已用掉；1 = 已用）；K.freeChess=jibian:zhebeiwuqing:chess 计数器键（本回合免费干员名额是否已用）；K.freeItem=jibian:zhebeiwuqing:item 计数器键（本回合免费装备名额是否已用） |
| 19 | 元素大师 `jibian_yuansudashi` | normal | implemented | burst_mul_per_pick=1 倍（带 burst tag 的伤害 ×(1 + 选卡次数)，即每张 +100%） |
| 20 | 你摸不到 `jibian_nimobudao` | epic | implemented | invuln_seconds=1 秒（开启技能后的无敌时长，× 选卡次数） |
| 21 | 晚安教官 `jibian_wananjiaoguan` | epic | implemented | hp_pct_per_pick=1 最大生命 +%（× 选卡次数）；def_flat_per_pick=400 防御（点；× 选卡次数）；block_cnt_per_pick=2 阻挡数（× 选卡次数） |
| 22 | 美国子弹 `jibian_meiguozidan` | normal | implemented | atk_ratio=0.4 攻击力 %（每颗子弹的物理伤害） |
| 23 | 循环往复 `jibian_xunhuanwangfu` | rare | implemented | sp_recovery_flat_per_pick=1.2 点/秒（技力自然回复；× 选卡次数） |
| 24 | 坦克引擎 `jibian_tankeyinqing` | epic | implemented | hp_pct_per_layer=0.05 最大生命 +%（每层）；vis_scale_per_layer=0.05 体型 +%（每层，纯视觉）；layers_kept_on_death=0.35 层数保留比例（阵亡后 floor(层数 × 0.35) ⇒ 损失 65%）；helper_setVisScalePart_min=0.325 体型下限（纯视觉钳位值）；helper_setVisScalePart_max=7.99 体型上限（纯视觉钳位值） |
| 25 | 缩小引擎 `jibian_suoxiaoyinqing` | epic | implemented | sp_recovery_per_layer=0.05 点/秒（技力自然回复；每层）；vis_scale_per_layer=0.04 体型 −%（每层，纯视觉）；layers_kept_on_death=0.35 层数保留比例（阵亡后 floor(层数 × 0.35) ⇒ 损失 65%） |
| 26 | 超大杯 `jibian_chaodabei` | legend | data-driven | ITEM_CUP=chess_item_jibian_chaodabei 超大杯的道具条目 id（data/items.json 的记录键）；grant_item=chess_item_jibian_chaodabei 抽到时发放这件装备（toast: false），属性由数据记录决定；atk_pct_default=2 攻击力 +200%（scoped ref 的 params 缺失时的回落值；与数据记录 params.atk 2 一致）；sp_recovery_flat_default=2 技力恢复 +2/s（同样的缺省回落；与数据记录 params.sp_recovery_per_sec 2 一致） |
| 27 | 超前消费 `jibian_chaoqianxiaofei` | legend | implemented | funds_per_round=3 立刻获得的资金 = 3 × 选卡回合 r（合计 3r+30 资金）；funds_base=30 立刻获得资金的固定基数 30 资金；debt_from=1 挂账起始回合 = 选卡回合 + 1（写入 K.debtFrom）；debt_to=3 挂账结束回合 = 选卡回合 + 3（r+1 ~ r+3 共 3 个回合，写入 K.debtTo）；income_in_window=0 挂账窗口内每回合资金收入固定为 0 资金（基础收入与利息一起归零，pending 悬赏照发） …(+2) |
| 28 | 捐赠 `jibian_juanzeng` | epic | implemented | funds=15 选到即立刻获得 15 资金 |
| 29 | 文明的存续 `jibian_wenmingdecunxu` | rare | implemented | true_taken_mul_per_pick=2 敌方受到的真实伤害 ×(1+2n)：每张 +200% |
| 30 | 板藤 `jibian_banteng` | legend | implemented | BANTENG_START=4 板藤的卖价起点 4 资金；BANTENG_STEP=4 每回合涨幅 4；init_on_pick=4 抽到时把卖价计数器置为起点 4；per_round_step=4 每回合开始卖价 +4（计数器缺失时以起点 4 为底）；K.banteng=jibian:banteng:value 卖价计数器键（玩家级、跨回合持久） |
| 31 | 人才市场 `jibian_rencaishichang` | normal | implemented | maxTier=6 从棋子池随机一名，无视商店等级（阶上限 6 阶） |
| 32 | 星界躯体 `jibian_xingjieshenti` | epic | implemented | hp_pct_per_pick=1.5 我方每名场上单位生命值 +150%（× 选卡次数，hpPct 加算区） |
| 33 | 潘多拉魔盒 `jibian_panduolamohe` | legend | implemented | draw_count=3 换 3 张互不重复的随机惊变（先失去自己全部惊变，含本卡） |
| 34 | 我在马路边捡到一分钱 `jibian_malubian` | rare | implemented | funds=5 选到即立刻获得 5 资金 |
| 35 | 踢踏舞 `jibian_titawu` | rare | implemented | aspd_per_hit=2 每次普通攻击 +2 攻速（每张卡各叠一份）；duration=2 该攻速 buff 持续 2s；max_stacks=1000000 叠加上限 1e6 层（视同无上限） |
| 36 | 吸血习性 `jibian_xixuexixing` | normal | implemented | lifesteal_pct_per_pick=0.15 普通攻击吸血 15%（× 选卡次数；与嗜血的 25% 加算成 pct） |
| 37 | 嗜血 `jibian_shixue` | normal | implemented | lifesteal_pct_per_pick=0.25 普通攻击吸血 25%（× 选卡次数，与吸血习性的 15% 加算） |
| 38 | ？！冰？！ `jibian_bing` | rare | implemented | duration_mul=1 寒冷/冻结持续时间 ×(1+n)：每张 +100% 时长；chilled_dmg_bonus=0.5 对寒冷/冻结目标的伤害 ×(1+0.5n)：每张 +50% |
| 39 | 罪恶快感 `jibian_zuiegankuai` | rare | implemented | sp_on_kill=20 击杀敌人回复 20 技力（每张卡各触发一次） |
| 40 | 我从山中来 `jibian_wocongshanzhonglai` | epic | implemented | LEMUEN_ELITE[0]=chess_zj_78_b 优先发放的精锐棋子 id（炸惊棋库记录）；LEMUEN_ELITE[1]=chess_char_6_01_b 回落用的本体记录 id（炸惊棋库无记录时） |
| 41 | ？！325799？！ `jibian_325799` | legend | implemented | start_round=8 活过 7 回合：从第 8 回合起才结算；layer_gain=325 随机一个已激活盟约 +325 层 |
| 42 | 倒转区 `jibian_daozhuanqu` | epic | implemented | QUEST_LAYERS=999 任务目标：任一盟约达到 999 层；QUEST_FUNDS=20 达成奖励 20 资金 |
| 43 | “叠层手” `jibian_diecengshou` | rare | implemented | window_until=4 五回合窗口：生效到 round+4（含当回合共 5 个回合）；extra_share_prep=1 prep 侧把这笔卫戍加层再补一份（净 ×2）；extra_share_battle=1 战斗侧 layerGain 同样再补一份（净 ×2），条件是 ps.jibianFlags.doubler；K.layersUntil=jibian:diecengshou:until 窗口到期回合的计数器键 |
| 44 | 老子是冠军他是什么 `jibian_laozishiguanjun` | normal | data-driven | ITEM_TROPHY=chess_item_jibian_trophy 奖杯的道具条目 id（data/items.json 的记录键）；grant_item=chess_item_jibian_trophy 抽到时发放这件装备（toast: false），属性由数据记录决定 |
| 45 | 炎国游记 `jibian_yanguoyouji` | epic | implemented | bond=yanShip 限定【炎】盟约的棋子；maxTier=6 无视商店等级的阶上限 6 阶；interval_rounds=2 拿到卡之后每 2 回合再补发一名【炎】棋子 |
| 46 | 等待雪，埋葬这一切 `jibian_dengdaixue` | legend | implemented | chance=0.3 造成伤害时 30% 概率触发（每次伤害判定一次）；bond=kjeragShip 限定【谢拉格】盟约成员；cold_duration=3 寒冷 3s；fragile_duration=3 脆弱 3s；fragile_value=0.2 脆弱：目标受到的伤害 +20% |
| 47 | 银质子弹 `jibian_chunyinzidan` | legend | implemented | bond=lateranoShip 限定【拉特兰】盟约成员；duration=3 流血持续 3s；interval=1 每 1s 结算一跳；max_stacks=1000000 层数上限 1e6（每张卡、每次造成伤害各叠一层）；hp_ratio_per_tick=0.01 每跳伤害 = 目标最大生命 1% …(+1) |
| 48 | 骑士竞技 `jibian_qishijingji` | legend | implemented | bond=kazimierzShip 限定【卡西米尔】盟约成员；single_target=1 仅当这一击只锁定 1 个目标时生效；dmg_mul_per_pick=4 伤害 ×(1+4n)：每张 +400%；NEARL_ELITE[0]=chess_zj_89_b 优先发放的精锐棋子 id（炸惊棋库记录）；NEARL_ELITE[1]=chess_char_6_17_b 回落用的本体记录 id |
| 49 | “老霸道了” `jibian_laobadao` | legend | implemented | bond=kazimierzShip 限定【卡西米尔】盟约成员；multi_target=1 同时命中 >1 名敌人，或这一击是溅射（dmg.isSplash）；range_cells_threshold=7 攻击范围总格数需 > 7 才生效；dmg_mul_per_pick=3.25 伤害 ×(1+3.25n)：每张 +325%；MLYNAR_ELITE[0]=chess_zj_75_b 发放候选 1：精锐棋子（炸惊棋库记录） …(+3) |
| 50 | 加入大群 `jibian_jiarudaqun` | legend | partial | skadi_mul_battle=2 额外层数倍率：无浊心斯卡蒂 ×1（额外 +100%），有则 ×2（额外 +200%，合计 ×3）；bond=egirShip 只对【阿戈尔】盟约的卫戍（garrison）加层生效；skadi_mul_prep=2 prep 侧 onLayers 同样按浊心斯卡蒂再补一倍（无 ×1 / 有 ×2）；SKADI_CORRUPTED[0]=chess_char_6_04_a 被认作「拥有浊心斯卡蒂」的棋子 id：本体；SKADI_CORRUPTED[1]=chess_char_6_04_b 被认作「拥有浊心斯卡蒂」的棋子 id：精锐 …(+2) |
| 51 | “投资人” `jibian_touziren` | legend | implemented | —（2026-12-19：卡面「你触发的每个获得时效果改为触发两次」现在真的生效 —— server/match/effec） |
| 52 | “维多利亚的秘密” `jibian_weiduoliyademimi` | legend | implemented | vic_charge_on_pick=1 抽到时把「本回合特殊刷新次数」置 1（计数器 jibian:weiduoliyademimi:charge）；vic_charge_per_round=1 每回合开始时把特殊刷新次数重置为 1；vic_refresh_consume=0 onRefresh 里把「特殊刷新已排入」标记归 0（消费一次特殊刷新）；vic_discount_charge=1 置位「本次特殊刷新后首个购买的干员 −1 资金」；special_refresh_max_tier=6 特殊刷新无视商店等级，按 6 阶封顶抽【维多利亚】干员 …(+1) |
| 53 | ？！拉拉？！ `jibian_lala` | rare | implemented | layers_per_kill=10 【叙拉古】干员每击倒 1 名敌人，已激活【叙拉古】层数 +10（按选卡次数逐次加 n 次） |
| 54 | ？！给给？！ `jibian_geigei` | legend | data-driven | —（无任何数值：ON_PICK（行 1597–1600）只按 id 发放精锐「贝洛内」，id 表 BELONE_ELITE ） |
| 55 | 迅捷 `jibian_xunjie` | normal | implemented | layers=80 【迅捷】盟约 swiftShip +80 层 |
| 56 | 精准 `jibian_jingzhun` | normal | implemented | layers=80 【精准】盟约 preciShip +80 层 |
| 57 | 灵巧 `jibian_lingqiao` | rare | implemented | layers=80 【灵巧】盟约 skillfulShip +80 层 |
| 58 | 坚守 `jibian_jianshou` | rare | implemented | layers=80 【坚守】盟约 steadShip +80 层 |
| 59 | 火力不足恐惧症 `jibian_huolibuzu` | rare | implemented | ammo_multiplier=2 开启技能后子弹数翻倍（skill.ammoLeft × 2） |
| 60 | 六眼 `jibian_liuyan` | hidden | implemented | sp_cost_mul=0.1 技力消耗 ×0.1（−90%） |
| 61 | 轻拍背部 `jibian_qingpaibeibu` | rare | implemented | shield_cap=999 每只「阻挡位已满而穿过该干员」的敌人 +1 层次数盾，层数上限 999（第 4 参是 addShieldLayer 的 cap） |
| 62 | 折射 `jibian_zheshe` | epic | implemented | res_flat=70 所有我方干员法术抗性 +70（平直加算 resFlat，不是百分比乘算） |
| 63 | 假想敌 `jibian_jiaxiangdi` | epic | implemented | out_of_base_range_mul=0.3 打「自身基础攻击范围之外」的敌人时伤害 ×0.3 |
| 64 | 高级资深干员 `jibian_gaojizishen` | epic | implemented | special_tier=6 「下一次刷新」时商店干员全部变为 6 阶（预约计数器 jibian:zishen:tier） |
| 65 | 资深干员 `jibian_zishen` | epic | implemented | special_tier=5 「下一次刷新」时商店干员全部变为 5 阶 |
| 66 | 自爆卡车 `jibian_zibaokache` | normal | implemented | death_blast_radius=1.5 以阵亡干员为圆心、半径 1.5 格内的敌人（第 4 参 true = 含飞行）；death_blast_atk_pct=40 伤害 = 攻击力 × 40（即 4000% 攻击力），法术类型，按选卡次数对每只敌人各打 n 次 |
| 67 | 魔法转物理 `jibian_mofazhuanwuli` | normal | implemented | phys_convert_bonus=0.3 法术伤害改写为物理，且伤害 ×(1 + 0.3 × 选卡次数)，即每张 +30% |
| 68 | 物理转魔法 `jibian_wulizhuanmofa` | normal | implemented | —（代码里没有任何倍率常数：只把物理伤害类型改写为法术（行 1020 dmg.type = 'arts'），不加伤害 —— ） |
| 69 | “影分身” `jibian_yingfenshen` | rare | implemented | bond_count_per_piece=1 每个已部署干员，对它所属的每个盟约人数 +1（覆盖式写回 bondCountBonus） |
| 70 | 紧急调派 `jibian_jinjidiaopai` | rare | implemented | max_tier_floor=1 取干员时 maxTier = max(1, 当前商店等级)：上限是当前商店等级、下限 1 阶（value 记下限常量） |
| 71 | 高卢银行支票 `jibian_gaoluzhipiao` | legend | implemented | CHEQUE_START=up=33, zero=33, down=33 三项初始权重（百分点）：+10 / 0 / −10 各 33，和 = 99；CHEQUE_JACKPOT=0.1 固定 0.1% 概率触发 +100 资金提现（在 0–100 的百分点轴上占 0.1）；CHEQUE_KILL_GAIN=2 每击杀 1 名敌人：+10 权重 +2 个百分点，另两项按当前比例各扣同样多；CHEQUE_LEAK_GAIN=0.5 每漏 1 只怪：−10 权重 +0.5 个百分点；CHEQUE_SAVE_GAIN=0.5 联防里被队友兜住 1 只怪：0 权重 +0.5 个百分点 …(+7) |
| 72 | 金酒之杯 `jibian_jinjiuzhibei` | rare | implemented | CUP_FUNDS_PER=5 每 5 资金 = 1 档（n = floor(资金 / 5)）；CUP_ASPD_PER=7 每档攻速 +7（aspd = 7 × n）；CUP_BONUS_FUNDS=50 资金 > 50 才额外给攻击/生命百分比那一档；CUP_ATKHP_PER=0.1 超过 50 资金后，每档攻击力与生命 +10%（pct = 0.1 × n，再同时用作 atkPct / hpPct）；ref_params_payload=funds, n, aspd, atkPct: pct, hpPct: pct 结算结果写进这张卡自己的 ref.params，随 battleInput 带进战斗 |
| 73 | 极速送达！ `jibian_jisusongda_normal` | normal | implemented | JISUSONGDA_TIERS.normal=1\|2\|3\|4 普通包裹：先从 1–4 阶里均匀抽一阶，再在该阶等概率抽一名干员 |
| 74 | 极速送达！！ `jibian_jisusongda_rare` | rare | implemented | JISUSONGDA_TIERS.rare=5 稀有包裹：只抽 5 阶干员 |
| 75 | 极速送达！！！ `jibian_jisusongda_epic` | epic | implemented | JISUSONGDA_TIERS.epic=6 史诗包裹：只抽 6 阶干员 |
| 76 | 二极管 `jibian_erjiguan` | epic | implemented | —（2026-12-18：layerGain 钩子（reason=garrison）按 battle.rng 掷 0.5 →） |
| 77 | 炎国人会飞 `jibian_yanrenhuifei` | rare | partial | —（本文件（jibian.js）零出现，数值全在别处：server/sim/content/support/index.js） |
| 78 | 投资未来 `jibian_touziweilai` | normal | implemented | touzi_pending_flag=1 种下「下个惊变阶段只出史诗/传说」的标记（1 = 待消费）；K.touziPending=jibian:touziweilai:pending 玩家级持久计数器键（跨回合保留） |
| 79 | 纯粹的强大 `jibian_chuncuideqiangda` | epic | partial | grant_chess=chess_zj_pure_b 特殊精锐斯卡蒂的棋子 id（发放用，requirePool: false） |
| 80 | 红松骑士团 `jibian_hongsongqishituan` | epic | partial | PINUS_GRANT=chess_zj_15_a\|chess_zj_29_a\|chess_zj_61_a\|chess_zj_60_a 红松骑士团四名成员（炸惊记录，各发一个）；member_yezong=chess_zj_15_a 野鬃（退回 chess_char_1_19_a）；member_huihao=chess_zj_29_a 灰毫（退回 chess_char_2_18_a）；member_yuanya=chess_zj_61_a 远牙（退回 chess_char_4_20_a）；member_yanwei=chess_zj_60_a 焰尾（退回 chess_char_4_19_a） …(+2) |
| 81 | 数万真言 `jibian_shuwanzhenyan` | epic | implemented | sp_cost_mul=2 开启技能所需技力 ×2（+100%）；skill_atk_pct=3 技能持续期间攻击力 +300%（atkPct 3） |
| 82 | 三月五日 `jibian_sanyuewuri` | legend | implemented | grant_chess=chess_zj_60_5_b 精锐结城理棋子 id（优先）；great_seal_cid_prefix=chess_zj_60_5 伟大封印只认结城理（cid 前缀 chess_zj_60_5）；exec_amount_extra=1000000 处决伤害 = 目标当前生命（或最大生命）+ 1e6，真伤 |
| 83 | 总攻击 `jibian_zonggongji` | epic | implemented | SEES_TRIO=chess_zj_60_2_b\|chess_zj_60_4_b\|chess_zj_60_3_b 三名 S.E.E.S 干员（精锐记录，各发一个）；member_huolangwan=chess_zj_60_2_b 虎狼丸（退回 chess_zj_60_2_a）；member_yueyu=chess_zj_60_4_b 岳羽由加莉（退回 chess_zj_60_4_a）；member_aigisi=chess_zj_60_3_b 埃癸斯（退回 chess_zj_60_3_a） |
| 84 | 无下限术式 `jibian_wuxiaxian` | legend | implemented | dodge_phys=0.999 物理闪避 99.9%；dodge_arts=0.999 法术闪避 99.9% |
| 85 | 回归基本功 `jibian_jibengong` | legend | implemented | atk_pct=10 攻击力 +1000%（atkPct 10 = ×11）；sp_recovery_mul=0 技力自动回复 ×0（不再自动回复） |
| 86 | 魔鬼鱼 `jibian_moguiyu` | rare | implemented | CLEMENTIA_ELITE=chess_zj_51_b\|chess_zj_51_a 精锐克莱门莎（炸惊记录优先，退回本体）；grant_chess=chess_zj_51_b\|chess_zj_51_a 取该表里第一个存在的记录发放（requirePool: false） |
| 87 | 银河战舰 `jibian_yinhezhanjian` | epic | implemented | GALAXY_TRIO=chess_zj_tmoris_b\|chess_zj_amoris_b\|chess_zj_dolris_b 三名颂乐人偶干员（精锐记录，各发一个）；member_hatibaru=chess_zj_tmoris_b 八幡海铃（退回 chess_zj_tmoris_a）；member_wakaba=chess_zj_amoris_b 祐天寺若麦（退回 chess_zj_amoris_a）；member_umika=chess_zj_dolris_b 三角初华（退回 chess_zj_dolris_a） |
| 88 | 遗忘女神 `jibian_yiwangnvshen` | epic | implemented | grant_chess=chess_zj_oblvns_b 精锐丰川祥子的棋子 id（有记录才发；不消耗池、不进池） |
| 89 | Belua multorum es capitums. `jibian_duoshouyeshou` | hidden | partial | on_pick_key=jibian_duoshouyeshou ON_PICK 的键 = 共享常量 MORTIS_BEAST_CARD 的值；grant_chess=chess_zj_mortis_b 精锐若叶睦的棋子 id（不消耗池、不进池） |
| 90 | 黑闪 `jibian_heishan` | hidden | implemented | crit_rate=0.5 暴击率 +50 个百分点（与锻造器基础 5% 加算）；crit_sp_gain=3 每次暴击回 3 技力（无上限）；hook_priority=-10 hit 钩子优先级：排在锻造器（priority 0，置 dmg.crit）之后才读到暴击标记 |
| 91 | 羁绊之力 `jibian_jibangzhili` | hidden | partial | —（本文件零出现，唯一实现在 server/sim/content/jibianBonds.js：52 行 export c） |
| 92 | 鲁莽 `jibian_lumang` | normal | implemented | atk_pct=2 全队攻击力 +200%（directMods atk: 2 = ×3）；aspd=60 攻速 +60；miss_chance=0.3 30% 概率本次攻击伤害归零（仅 dmg.isAttack）；hook_priority=-50 hit 钩子优先级（很晚执行，把 dmg.mul 直接清 0） |
| 93 | 集中一点 `jibian_jizhongyidian` | rare | implemented | K.jizhongyidian=jibian:jizhongyidian:until 「接下来三回合只给层数最高盟约」的计数器键；window_offset=3 窗口终点 = 当前回合 + 3（覆盖接下来三个回合） |
| 94 | 龙的传人 `jibian_longdechuanren` | legend | partial | card_id=jibian_longdechuanren 本卡 effectId（LONGDE 常量）；yanyou_cap=9 炎佑数量上限 9 只；layers_per_yanyou=1000 每 1000 层任意盟约召唤 1 只炎佑；stat_share=0.3 攻/血 = 场上该玩家全部干员总和的 30%；atk_mul=1 spawnYanyou 的额外攻击倍率 = 1（无二次加成） …(+1) |
| 95 | 快手 `jibian_kuaishou` | hidden | implemented | pool_excluded_id=jibian_kuaishou 从随机惊变池里排除的卡 id（cardPool 的过滤条件） |
| 96 | 谁还有梦想 `jibian_shuihaiyoumengxiang` | epic | implemented | grant_chess=chess_zj_ironmn_b 精锐白铁的棋子 id（有记录才发；不消耗池、不进池） |
| 97 | 仇名录 `jibian_chouminglu` | rare | implemented | buff_key=jibian:chouminglu buff 键（refresh: 'replace'，每次重算覆盖）；atk_pct_per_pick=0.02 每张本卡 +2% 攻击力（n = 选卡次数）；atk_pct_per_kill=0.002 每击倒 1 名敌人永久 +0.2%，再乘选卡次数 n；hook_priority=10 battleStart 钩子优先级 |
| 98 | 霸王血铠 `jibian_bawangxuekai` | rare | implemented | hp_to_atk_ratio=0.2 额外攻击力 = 自身最大生命 × 20%（向下取整，作为 atkFlat）；hook_priority=11 battleStart 钩子优先级（另在 layerGain 时重算，465） |
| 99 | 心之钢 `jibian_xinzhigang` | legend | implemented | vis_scale_cap=0.3 体型加成上限 +30%（heartsteelScale helper，定义 359-363）；vis_scale_per_step=0.03 每档体型 +3%；hp_per_step=10000 每 10000 最大生命一档；target_cd_s=30 同一目标 30 秒冷却；base_dmg=700 附加物理伤害的固定部分 700 …(+5) |

### 12.2 敌方惊变（21 张）

| # | 名称 | 稀有度 | 状态 | 代码内数值 |
| --- | --- | --- | --- | --- |
| 1 | ？！强强？！ `ejibian_qiangqiang` | normal | implemented | base_stat_mul=1.16 敌方全体（含领袖）攻击 / 防御 / 生命三项基础数值倍率 |
| 2 | 量变→质变 `ejibian_liangbianzhibian` | normal | implemented | base_stat_mul=0.4 敌方全体攻击 / 防御 / 生命三项基础数值倍率（−60%）；LIANGBIAN_COUNT_MUL=1.4 每回合出怪量倍率（+40%；waves.js applyJibianPlan 乘 count，领袖 / 部位不乘） |
| 3 | 质变→量变 `ejibian_zhibianliangbian` | epic | implemented | base_stat_mul=1.3 敌方全体攻击 / 防御 / 生命三项基础数值倍率（+30%）；ZHIBIAN_COUNT_MUL=0.6 每回合出怪量倍率（−40%；领袖 / 部位不乘） |
| 4 | “急行军” `ejibian_jixingjun` | epic | implemented | moveMul=1.4 移动速度倍率（+40%） |
| 5 | 龙刃，准备出鞘了 `ejibian_longren` | legend | implemented | dmgDealtMul=3 造成伤害倍率（近战伤害 +200% ⇒ ×3） |
| 6 | 谁选的鸭爵？？ `ejibian_yajue` | legend | implemented | YAJUE_ROUNDS=7 生效回合（第 7 回合）；YAJUE_ROUNDS=8 生效回合（第 8 回合）；minweight=0 鸭爵替换概率权重窗口下限（0 = 窗口从最低权重起算）；maxweight=1 鸭爵替换概率权重窗口上限（1 = 整轮候选全在窗口内，牌面的「概率拉满」） |
| 7 | 先发制人 `ejibian_xianfazhiren` | normal | implemented | aspd=90 攻击速度加成（加算 +90） |
| 8 | 入职测试 `ejibian_ruzhiceshi` | epic | implemented | RUZHI_CHANCE=0.15 每回合触发概率（15%）；RUZHI_SLIME_TOTAL=100 牌面「变成 100 只源石虫」的目标数量 |
| 9 | 斗蛐蛐 `ejibian_douququ` | epic | implemented | chance=0.1 每只敌人生效概率（10%） |
| 10 | 强行顶吗 `ejibian_qiangxingdingma` | epic | implemented | —（纯布尔开关：matchJibianPlan 置 plan.sameTime=true，waves.js applyJib） |
| 11 | 真的假的 `ejibian_zhendejiade` | normal | implemented | chance=0.001 每只敌人生效概率（0.1%） |
| 12 | “通行证” `ejibian_tongxingzheng` | normal | implemented | shieldHits=2 次数盾层数（每层吃掉一整次伤害） |
| 13 | 虚化 `ejibian_shenweinancanglei` | normal | implemented | dodgePhys=0.1 物理闪避（加算 10%） |
| 14 | 羁绊 `ejibian_jiban` | legend | implemented | jiban_base_stat_mul=1.5 同名双怪的攻击 / 防御 / 生命三项基础数值倍率（+50%） |
| 15 | 搞定他们的头儿 `ejibian_gaodingtouer` | epic | implemented | boss_hpMul=0.5 领袖生命倍率（−50%）；normal_base_stat_mul=1.24 道中敌人（非领袖）攻击 / 防御 / 生命三项基础数值倍率（+24%） |
| 16 | 异戒神将 `ejibian_yijieshenjiang` | legend | implemented | HITS_FULL=3600 达到 90% 减免封顶所需的受击次数；cut_per_hit=0.00025 每次结算一次伤害累加的减免比例（0.025%）；cut_cap=0.9 伤害减免上限（90%） |
| 17 | 天堂制造 `ejibian_tiantangzhizao` | legend | implemented | HEAVEN_CUT_GAME_S=80 战斗时限削减量（游戏秒）；HEAVEN_MIN_LIMIT_GAME_S=20 削减后的战斗时限下限（游戏秒，= 倒计时 10 秒） |
| 18 | 萨卡兹巫术 `ejibian_sakaziwushu` | epic | implemented | RATIO=0.1 凋亡损伤基础量占该次实际伤害的比例（10%） |
| 19 | 全军出击 `ejibian_quanjunchuji` | legend | data-driven | —（代码内无数值参数：waves.js applyQuanjunchuji 只把 boss 战非领袖 / 非部位的 spaw） |
| 20 | 惊天魔盗团 `ejibian_jingtianmodaotuan` | epic | implemented | funds_after_clear=0 上回合剩余资金清空后的值（清零，不是倍率） |
| 21 | 丧尸围城 `ejibian_jiangshiweicheng` | legend | implemented | HORDE_COUNT_MUL=2 每回合出怪量倍率（+100% ⇒ ×2） |

### 12.3 隐秘惊变（10 张）

| # | 名称 | 状态 | 代码内数值 |
| --- | --- | --- | --- |
| 1 | 打个响指 `ejibian_hidden_snap` | implemented | layer_mul=0.5 所有盟约层数倍率（−50%，向下取整） |
| 2 | 绝对数值 `ejibian_hidden_absolute` | implemented | hpMul=11 领袖生命倍率（+1000%）；atkMul=2 领袖攻击倍率（+100%） |
| 3 | 甜美歌喉 `ejibian_hidden_song` | implemented | interval=15 触发间隔（游戏秒）；atk_ratio=0.3 每次损伤 = 当前领袖攻击力的比例（30%） |
| 4 | 献祭 `ejibian_hidden_sacrifice` | implemented | layers_per_step=100 每多少层全场盟约折算一档（100 层）；hp_add_per_step=0.01 每档给领袖生命 +1%（倍率 = 1 + floor(层数/100) × 0.01） |
| 5 | 诛伏赐死 `ejibian_hidden_purge` | implemented | layers_after_purge=0 被抽中盟约清零后的层数值（清零，不是倍率） |
| 6 | 钢铁大炮 `ejibian_hidden_cannon` | implemented | res=70 领袖法术抗性基础值直接定为 70（不是加算 / 乘区）；defMul=4 领袖防御倍率（+300%）；atkMul=3 领袖攻击倍率（+200%） |
| 7 | dps检测器 `ejibian_hidden_dps` | implemented | interval=50 触发间隔（游戏秒）；heal_ratio=0.1 每次回复量 = 最大生命的比例（10%） |
| 8 | 傀儡把戏 `ejibian_hidden_puppet` | implemented | hp_trigger_ratio=0.01 触发阈值：生命 / 最大生命 ≤ 1% |
| 9 | 脚填数值 `ejibian_hidden_random` | implemented | mul_min=0.5 领袖三项基础数值随机倍率下限（+50%）；mul_max=9.99 领袖三项基础数值随机倍率上限（999%，取不到 10） |
| 10 | 潘多拉·敌 `ejibian_hidden_pandora` | implemented | PANDORA_COUNT=3 再发几张敌方惊变（3 张，不重复、不与已在生效的重复）；PANDORA_HIDDEN_CHANCE=0.0799 单次改从隐秘池抽取的概率（7.99%） |

### 12.4 惊变羁绊 / 盟约 / 策略 / 装备 / 锻造器

| 类别 | id | 状态 | 代码内数值 |
| --- | --- | --- | --- |
| jibianBond | ave_mujica | implemented | fever_max_default=450 Fever 上限默认值（羁绊未激活 / 非本模式时的上限）；fever_max_tier3=50 二档（tiers [2,3] 的最高档）Fever 上限；fever_max_tier2=225 一档 Fever 上限 = 450/2；tier_threshold_high=3 档位阈值：tier >= 3 判二档（tier 是阈值不是序号，与表 tiers [2,3] 同一套）；tier_threshold_low=2 档位阈值：tier >= 2 判一档 …(+3) |
| jibianBond | dmg2dmg | implemented | atk_pct=0.5 攻击力 +50%（atkPct 加算区比例）；forced_damage_type=true 命中时把伤害类型强制改写为真实伤害 |
| jibianBond | steady | implemented | —（2026-12-18：战斗 layerGain ×2/×3 + 整备 onLayers 补差额（jibianBonds.） |
| jibianBond | glory | implemented | tier_threshold_high=3 档位阈值：gloryTier >= 3 判二档；atk_pct_tier3=2 二档攻击力比例 atkPct = 2（+200%）；atk_pct_tier1=1 一档攻击力比例 atkPct = 1（+100%）；range_extend=1 攻击距离 +1 格（两档相同）；bond_gate=kazimierzShip 只作用于【卡西米尔】盟约成员（u.def.bonds 含该 id） |
| jibianBond | empathy | implemented | —（实现为开战时把每个己方存活单位挂 atkMul = top / cur，把攻击力拉平到全场最高（jibian.js:26） |
| jibianBond | siracusa_wrath | implemented | —（2026-12-18：凑齐时发 chess_zj_90_b + chess_zj_57_b（一次性）。） |
| jibianBond | freeship | implemented | —（2026-12-18：onPrice → setPrice(0)，3 档含 6 阶。） |
| jibianBond | roguelike_fan | implemented | —（2026-12-18：藏品类 = 本羁绊 members 的 7 张（TREASURE_IDS，唯一权威）；3/6 档各） |
| jibianBond | cheat | implemented | cheque_up10_prob=0.999 高卢银行支票掷出 +10 的概率（出老千改写；原为权重抽）；cheque_roll_up10=10 支票本次提现 +10 资金；cheque_roll_jackpot=100 支票 +100 资金（出老千时保留 0.1% 概率）；shop_min_tier=5 「神秘」商店改写后只出 5 阶及以上干员；shop_max_tier=6 「神秘」商店最高 6 阶 …(+2) |
| jibianBond | modern_strongest | implemented | sp_cost_mul=0 技能技力消耗倍率 0（不再需要技力）；atk_pct=10 攻击力 +1000%（atkPct 10 = ×11）；aspd=360 攻击速度 +360；range_extend=2 攻击距离 +2 格；hook_priority=-100 battleStart/deploy 钩子优先级（晚于六眼的 10，否则 spCostMul=0.1 会覆盖回来） …(+1) |
| jibianBond | army_alert | implemented | —（2026-12-18：凑齐时发 chess_zj_74_b（一次性）。） |
| jibianBond | great_seal | implemented | char_gate=chess_zj_60_5 只认结城理（棋 id 前缀）；execute_damage_bonus=1000000 处决伤害 = 目标当前生命 + 1e6（真伤、不可闪避）；hook_priority=20 death 钩子优先级 |
| jibianBond | true_investor | implemented | —（2026-12-19：返还实测生效；「获得时翻倍」= 重放一次 SERVER_GAIN（干员）。全仓没有任何道具带「获得） |
| jibianBond | toopainful | implemented | tier_gate_tier1=1 painTier >= 1 即一档生效（tierOf 返回阈值）；def_mul=1.7 防御力 ×1.7（+70%）；res_mul=1.7 法术抗性 ×1.7（+70%）；tier_gate_tier2=3 二档阈值：painTier >= 3（tiers [2,3] 的阈值 3，不是档位序号 2）；tick_interval_s=1 每秒结算一次（累加 dt 到 1 s 触发） …(+2) |
| jibianBond | glorious_evo | implemented | hp_mul=4 生命 ×4（基础数值 +300%）；atk_mul=4 攻击力 ×4（基础数值 +300%）；def_mul=4 防御力 ×4（基础数值 +300%）；bond_gate=egirShip 只作用于【阿戈尔】盟约成员（u.def.bonds 含该 id） |
| jibianBond | steel_heart | implemented | hp_mul=2 生命 ×2（+100%，hpMul 最终乘算） |
| jibianBond | craftsman | implemented | atk_mul_per_hammer=0.05 每装备 1 件维式战锤系列武器，攻击力额外 +5%（atkMul 最终乘算）；atk_mul_base=1 atkMul 基址：1 + 0.05 × 件数；hammer_item=chess_item_1_01_e 计入件数的维式战锤之一（HAMMERS 集合共 5 件）；hammer_item=chess_item_2_03_e 计入件数的维式战锤之一；hammer_item=chess_item_3_09_e 计入件数的维式战锤之一 …(+2) |
| jibianBond | layers_fan | implemented | —（2026-12-18：3 档 ×2，与 steady 相乘 ×4 [ASSUMED：data 无主/附盟约字段，按全部盟） |
| bond | sargonShip | implemented | max_buff_stack_cnt_default=25 攻击力/攻速叠层上限的代码兜底值（炸惊 zj 覆盖为 9999，上限形同取消）；base_atk_default=0 每次技能叠加的攻击力加成缺省（炸惊 zj 为 0.02，即每层 +2%）；power_bond_char_cnt_default=6 「6 名档」阈值缺省；atk_stack_cap=9999 超限局「攻击力层数」标记 buff 的条数上限（写死）；filter_item_level_default=5 「借装备」可借的最高档位缺省 |
| bond | victoriaShip | implemented | layer_step_default=0 锤子里程碑的间隔层数缺省（炸惊 zj 为 100 层/件）；hammer_cap=30 锤子最多发 30 件（写死上限）；count_default=1 每个里程碑支付的件数缺省；hammer_cap_layers=750 「溢出层数转伤害」的起点层数（注释口径：每 25 层 1 件 × 30 件）；base_damage_scale_default=1 带装备成员伤害倍率缺省（炸惊数据 1.25） …(+3) |
| bond | kjeragShip | implemented | base_damage_scale_default=1 成员常驻伤害倍率缺省（炸惊数据 1.25）；ex_damage_scale_per_stack_default=0 打寒冷/冻结目标时的每层额外倍率缺省；storm_interval_default=0 6 名档寒风阵风间隔秒数缺省（炸惊数据 25 秒）；storm_base_time_default=0 寒风寒冷时长基数秒缺省（炸惊数据 20 秒）；storm_time_per_stack_default=0 寒风寒冷时长每层增量缺省 …(+1) |
| bond | lateranoShip | implemented | base_ammo_percent_default=0 弹药技能起始发数的基数百分比缺省；ammo_percent_per_stack_default=0 弹药百分比每层增量缺省；atk_per_consume_default=0 6 名档：每消耗 1 发弹药的全队攻击力加成缺省 |
| bond | egirShip | implemented | damage_value_default=0 吞噬每个标记造成的物理流失量缺省；base_max_hp_default=0 全员（每个档位）生命上限百分比缺省；max_hp_per_stack_default=0 每层额外生命上限百分比缺省；max_free_respawn_cnt_default=0 5 名档的免费复活名额缺省（≤0 整段不装） |
| bond | siracusaShip | implemented | base_attack_speed_default=0 成员部署时攻速加成的基数缺省；attack_speed_per_stack_default=0 部署攻速的每层增量缺省；base_duration_default=0 每次部署攻速增益的时长基数秒缺省；base_damage_default=0 6 名档真伤基数缺省；damage_per_stack_default=0 6 名档真伤每层增量缺省 …(+2) |
| bond | kazimierzShip | implemented | base_max_atk_when_born_default=0 部署叠攻的上限基数缺省；max_atk_when_born_per_stack_default=0 上限的每层增量缺省；atk_when_born_default=0 每部署一名干员的攻击力加成缺省；damage_interval_default=0 6 名档脉冲间隔秒缺省（≤0 整段不装）；damage_atk_scale_default=0 脉冲真伤的攻击力倍率缺省（炸惊数据 1.2） …(+1) |
| bond | swiftShip | implemented | base_prob=0 技能结束时额外回复技力的触发概率基数（num() 无兜底参数，缺键即 0）；prob_per_stack=0 概率的每层增量（缺键即 0）；normal_sp=0 成员触发时回复的技力值（缺键即 0）；power_sp=0 达到叠层里程碑后全员的额外技力（缺键即 0） |
| bond | skillfulShip | data-driven | base_attack_speed=0 灵巧光环给攻速的基数（缺键即 0）；attack_speed_per_stack=0 光环攻速的每层增量（缺键即 0）；aura_poll=0.25 光环覆盖范围的重算轮询间隔秒（写死）；award_count=0 整备期首刷奖励的装备件数（n() 无兜底，缺键即 0）；award_price=0 奖励装备在商店里的标价（缺键即 0） |
| bond | steadShip | implemented | base_max_hp=0 全员生命上限百分比基数（缺键即 0）；max_hp_per_stack=0 生命上限的每层增量（缺键即 0）；damage_resistance=0 2 档：非成员伤害被成员分摊的比例（缺键即 0＝不分摊）；cd_duration=0 成员荆棘反伤的内置冷却秒（缺键即 0＝无冷却）；base_damage_value=0 荆棘法术反伤基数（缺键即 0） …(+3) |
| bond | deputShip | data-driven | base_def=0 全员防御力百分比基数（缺键即 0）；def_per_stack=0 防御力的每层增量（缺键即 0）；respawn_time=0 再部署时间倍率偏移（缺键即 0＝不变）；tier2_gate=2 「每层 +30」只在 2 档（3 名）起生效；more_layer_fallback=0 2 档时每回合加的层数（more_layer 缺键时退回 1 档的 layer；n() 无显式兜底即 0） |
| bond | visiShip | implemented | layer2_tier=2 达到 layer2 即第 2 档（所有棋子再降 1）；all_chess_discount_gate=2 第 2 档起折扣对所有棋子生效（第 1 档只对远见棋子）；discount_default=0 每档降价幅度（n() 无兜底，缺键即 0＝不打折）；coin_step_default=0 「每 layer 层 +count 资金」的缺省（n() 无兜底即 0，≤0 整条不结算） |
| bond | miraShip | data-driven | baseprob=0 「下次刷新免费」的概率基数（n() 无兜底，缺键即 0）；prob=0 概率的每层增量（缺键即 0）；coin_step_default=0 每 layer 层 +count 资金（缺键即 0） |
| bond | investShip | implemented | repeat_base_default=2 「获得时」触发次数的基数（bb.count 不合法时兜底 2）；repeat_hi_default=100 升到 ×3 的门槛层数（缺键/非正数时兜底 100）；repeat_hi_bonus=1 过门槛后额外 +1 次触发（2 → 3） |
| bond | raidShip | implemented | idle_seconds_default=10 「未攻击 N 秒」触发再部署的秒数兜底；search_radius=2 落点与目标身体的切比雪夫距离上限（写死）；targets_per_poll=8 每次轮询最多试的候选敌人数量（写死）；poll_interval=0.25 突袭落点轮询间隔秒（写死）；base_attack_speed=0 突袭成员再部署后的攻速基数（缺键即 0；炸惊数据 0） …(+1) |
| bond | maniShip | data-driven | harmony_count_default=1 调和给核心盟约 count 的加成（bb.count 缺失/为 0 时兜底 1）；real_member_gate=1 核心盟约必须已有 ≥ 1 名真实成员才吃到这份加成 |
| bond | mujicaShip | implemented | atk_base=0.23 4 名档起成员攻击力 +23%，每层 +0.9%（写死）；atk_rank_gate=4 攻击力加成的档位判据（写死 4：count≥4 或 tier≥3，见 mujicaBond.js:27）；aspd_base=25 成员攻速 +25，每层 +0.1（写死）；oblvns_every_layers=3 卫戍特质 oblvns：每 3 层进 1 档；oblvns_per_step=0.02 每档攻击力 +2%（精锐 +3%） …(+7) |
| bond | penguinShip | implemented | redeploy_3_default=-0.75 3 名档再部署时间倍率（缺省 -0.75）；redeploy_2_default=-0.5 2 名档（tier 1）再部署时间倍率（缺省 -0.5）；high_tier=2 3 名档判据（tier 2；阈值来自 data thresholds [2,3]）；redeploy_floor=0 再部署倍率下限 0（不会出现负时间）；free_deploy_switch=0 部署费用归零开关（缺键即 0＝不归零；炸惊 zj 给 1） |
| bond | physicianShip | implemented | atk_pct=0 1 名档：成员攻击力 +60%（纯透传，无兜底；缺键即 0 ⇒ 整条不装） |
| bond | seesShip | implemented | dur_layer_every=200 「每叠加 200 层」持续技能时长 -1s 的层数步长（写死，data 无此键）；dur_cut_sec=1 每 200 层减 1 秒（写死）；dur_floor=1 持续时长的下限 1 秒（写死，与文案「最多减到 1s」一致）；evoker_mul_dur=2 戴「人格面具召唤器」时持续时间减免 ×2；base_atk=0 成员攻击力加成的基数（纯透传，缺键即 0） …(+7) |
| bond | suiShip | implemented | mark_key=zj_atk_def_pct 炸惊标记键：黑板上没有这个键就整个盟约不装；atk_def_pct=0 2 名档：成员攻防各 +30%（透传，无兜底）；burn_ratio=0 3 名档：成员伤害附带该次伤害 20% 的灼燃损伤（透传）；sui_atk_pct=0 天有四时（4 名档）：岁成员攻击力额外 +100%（透传）；all_hp_pct=0 天有四时：场上所有干员生命 +30%（透传） …(+4) |
| band | band_zj_fuuka | implemented | mult_source=mult 加成倍率的来源键：代码不写字面量，只读黑板的 mult（data/bands.json bb.mult = 2）；layer_bond=seesShip 加层的盟约 id（【S.E.E.S】） |
| band | band_zj_si | implemented | grant_chess_first=chess_zj_chyue_b 第 1 回合发放的精锐重岳记录 id（首选）；grant_chess_fallback=chess_zj_chyue_a 上一条取不到时回退的本体重岳记录 id；grant_round=1 只在第 1 回合的整备期发放重岳（round 必须等于 1）；spend_threshold=50 本局累计花费门槛（资金），达标后发一名精锐《岁》；roll_bond=suiShip 抽岁干员时限定《岁》盟约（bond 过滤） …(+3) |
| item | chess_item_jibian_banteng | implemented | banteng_start=4 板藤卖价计数器的初值（资金）；banteng_step=4 每个回合开始时卖价 +4 资金；banteng_after_one_round=8 第 2 回合起的卖价口径：4（初值）+ 4 = 8 |
| item | chess_item_jibian_chaodabei | data-driven | granted_item=chess_item_jibian_chaodabei 惊变「超大杯」抽到时发放的道具记录（代码侧唯一动作） |
| item | chess_item_jibian_gaoluzhipiao | implemented | cheque_start_weights=up=33 zero=33 down=33 三项初始权重（百分点，和 = 99；+100 另占 0.1）；cheque_jackpot_chance=0.1 「+100」的固定概率（百分点）；cheque_jackpot_amount=100 极小概率档的提现增量（资金）；cheque_outcome_up=10 「+10」档的增量（资金）；cheque_outcome_zero=0 「0」档的增量（资金） …(+6) |
| item | chess_item_jibian_jisusongda_epic | implemented | open_tier_pool=6 开包后随机干员的阶池：只有 6 阶（该阶空了往低阶退） |
| item | chess_item_jibian_jisusongda_normal | implemented | open_tier_pool=1, 2, 3, 4 开包后随机干员的阶池：1–4 阶里等概率先抽阶 |
| item | chess_item_jibian_jisusongda_rare | implemented | open_tier_pool=5 开包后随机干员的阶池：只有 5 阶 |
| item | chess_item_jibian_trophy | data-driven | granted_item=chess_item_jibian_trophy 惊变「老子是冠军」抽到时发放的道具记录（代码侧唯一动作） |
| item | chess_item_mujica_mask_a | data-driven | grant_condition=chess_item_mujica_mask_a 【颂乐人偶】首次获得祐天寺若麦（chess_zj_amoris_a / _b）时发放，一局一次 |
| item | chess_item_sees_armband_a | data-driven | gift_source=chess_item_sees_armband_a 【S.E.E.S】首次获得虎狼丸（chess_zj_60_2_a / _b）时的赠礼 |
| item | chess_item_sees_evoker_a | implemented | bond_effect_mult=2 【S.E.E.S】盟约的攻击力 / 攻击速度 / 技力需求减量对被装备者整体 ×2（「盟约效果翻倍」）；duration_cut_mult=2 持续类技能时长缩短量（每 200 层 −1s）对被装备者 ×2 |
| item | chess_item_sees_uniform_a | data-driven | gift_source=chess_item_sees_uniform_a 【S.E.E.S】首次获得岳羽由加莉（chess_zj_60_4_a / _b）时的赠礼 |
| forge | forge | implemented | base_crit_rate=0.05 基础暴击率 5%（已由 match 侧折进干员白值，本文件只留常量并供测试）；crit_damage_mul=2 暴击伤害倍率（暴击 = 双倍伤害，并打 dmg.crit 标记）；kills_per_forge=40 每累计击杀 40 个敌人发 1 个锻造器；rarity_weight_normal=70 稀有度权重：普通（百分比，三项和 100）；rarity_weight_epic=20 稀有度权重：史诗（百分比） …(+19) |

## 13. 字段说明（哪些数有读取者）

| 键 | 含义 | 有读取者 |
| --- | --- | --- |
| `modes.*.enemyResMul` | 敌人抗性加成（add 20 / 上限 70）。 | 是 |
| `modes.*.bountyAfterPhase` | 悬赏结算是否排在阶段之后（炸惊为 false）。（**本仓无运行期读取者**） | 否 |
| `modes.*.specialPhaseTime` | 特殊阶段的倒计时（秒）：单人 150、同盟 16。（**本仓无运行期读取者**） | 否 |
| `modes.*.diyEnabled` | 本玩法是否开放 DIY 自选池（炸惊 false）。（**本仓无运行期读取者**） | 否 |
| `modes.*.enemyCountMul` | 每回合出怪量的整体系数（单人 1、同盟 1.2）。 | 是 |
| `modes.*.effectDescList` | 玩法页展示的三条效果文案。 | 是 |
| `modes.*.lastRound / bossRound / hiddenRound` | 最后一回合 14 / 关底 Boss 回合 14 / 隐秘核心回合 15。 | 是 |
| `modes.*.rounds[r]` | 回合行：template 关卡模板；combatTimeLimit = 关卡 maxPlayTime（**真实秒**，游戏内时限 = ×combatTimeScale，默认 2）；levelMaxPlayTime = Boss 关倒计时（真实秒）；prepTime = 同盟整备计时（单人 null = 不计时）；prepTimeData = 单人 300（数据原值，运行期不读）；isSpPrepare = 该回合有特殊阶段；isBoss / isHidden；bossOvertimeAfter = Boss 超时后的扣 LP 起点（真实秒，150）。 | 是 |
| `modes.*.spRounds + spPhaseKinds` | 有特殊阶段的回合列表，以及每回合的阶段种类：jibian（惊变三选一）/ express（企鹅物流快递）/ bountyHigh（高价值悬赏）。 | 是 |
| `modes.*.enemyScale[r]` | 逐回合敌方倍率：hp / atk / def / speed 为乘算倍率，supplyHp 为「不计器物」的血量占比，countMul 为出怪量系数，bossDef 为领袖防御，kAtk / kHp 为悬赏怪系数。 | 是 |
| `modes.*.bossHpScale` | 领袖血池：bloodPointKey 选 data/bosses.json 的哪一列（炸惊取 bloodPointAbyss）、unaffectedByEnemyScale = 领袖血量不吃 enemyScale、hpMul 5 / atkMul 6 / baseHp 1e12 / def 9000、ladder 为随存活人数与回合的阶梯系数（perExtra / after4 / doubleAfter10 / 同盟 noCap）。 | 是 |
| `modes.*.bossWeights / hiddenBossWeights` | 关底 Boss 池权重（boss_1..7）与隐秘核心 Boss 池权重（boss_8..10，50/40/40）。 | 是 |
| `modes.*.allyScale` | 我方干员白值倍率：生命 ×3、防御 ×3、攻击 ×2.5（炸惊的核心膨胀系数）。 | 是 |
| `modes.*.bondLayerCap` | 盟约层数上限 9999（官方是 999）。 | 是 |
| `modes.*.hiddenBossHpMul` | 隐秘核心的领袖血量再乘 2。 | 是 |
| `modes.*.upgradePrices` | 商店升到 2/3/4/5/6 级的价格 [5,8,11,12,13]。 | 是 |
| `modes.*.maxShopLevel / shopSlots / levelTagColors` | 商店最高 6 级；每级棋子/装备槽位；每级的等级色。 | 是 |
| `modes.*.stages` | 普通关卡池（7 张地图模板），回合行 template 为 null 时从里抽。 | 是 |
| `modes.*.shopGift` | 调度中心升到 3/5/6 级时各送一件指定装备（chess_item_6_09_e_a = 变形同构体）。 | 是 |
| `modes.*.rewardOffer` | 升星奖励（三选一）：count 3、price 0 由引擎读；sameBond / tierWeights / tierWeightsByLevel 是玩法包的抽取参数，本仓**无读取**（引入方自行实现或用缺省）。 | 是 |
| `modes.*.expressPool / expressCards / expressGroups` | 企鹅物流「快递」阶段：候选装备池（含 group:victoriaHammer 组）、每轮张数 6、组的展开。 | 是 |
| `modes.*.morphEquipSlot` | true = 变形同构体/转职装备占独立第三格（不占 equipPerChess）。 | 是 |
| `modes.*.economy.income` | 每回合收入表（index = 回合；炸惊 9..38 线性上涨，官方是 min(3+round,12)）。 | 是 |
| `modes.*.economy.incomeCap` | 0 = 不封顶（官方 12）。 | 是 |
| `modes.*.economy.chessPrice` | 按商店等级的棋子价格覆盖（炸惊只改 2 级为 2/2，其余沿用官方表）。 | 是 |
| `modes.*.economy.benchSize` | 整备区格数 20（官方 10）。 | 是 |
| `modes.*.economy.equipPerChess` | 每名干员可带装备件数 2。 | 是 |
| `modes.*.economy.interest` | 利息：每 capital(5) 资金给 interest(1)，每回合上限 max(2)。 | 是 |
| `modes.*.economy.leftoverFundsLost` | false = 资金跨回合不清零（对应包内的 leftoverFundsKept:true）。 | 是 |
| `modes.*.jibian` | 我方惊变抽取：cards 3（每次三选一）、rerolls 4（每局重抽预算）、rarityWeights 35/30/20/10/5、noCoreBondLegendWeight 20（无核心盟约时传说卡的补正权重）、pool 99 张。 | 是 |
| `modes.*.enemyJibian` | 敌方惊变：enabled、rounds [1,6]（第 1/6 回合各抽一次）、rarityWeights 7/2/1、flickerMs/resultMs 揭示动画（客户端）、hidden（隐秘惊变：round 15 保底 1 张 hidden + 1 张普通池，flickerMs 2200 / resultMs 1800）、pool 21 张。 | 是 |
| `global.bans.ZHAJING` | 炸惊的禁盟约数量：core 3 / addon 4（包内 data/config.json 口径；包内 gamedata.js 的 DEFAULTS 里 {2,2} 只是兜底值，不要抄）。 | 是 |
| `global.hiddenCore.difficulties` | 哪些难度会出隐秘核心：ZHAJING 在列（R15 触发）。 | 是 |
| `content.bondZj` | 21 条既有盟约的 zj 覆盖块：bb 是被改写的量化参数，spec.zj 是改动说明，desc/effectDesc 是炸惊口径文案。 | 是 |
| `content.bondZjOnly` | 5 条炸惊新增盟约（mujicaShip/penguinShip/physicianShip/seesShip/suiShip），zjOnly:true 决定它们不进官方与湮灭的盟约列表。 | 是 |
| `content.jibianBonds` | 18 条惊变羁绊：tiers 为激活人数门槛，members 为成员卡，effect 为文案；战斗侧效果在 server/sim/content/jibian.js installJibianBonds。 | 是 |
| `content.items` | 11 件炸惊专属装备：buffs/params 就是它的数值（引擎按 env_gbuff_new_with_verify 等通用键生效），implFormula 是词条口径。 | 是 |
| `content.bands` | 2 条炸惊专属策略（band_zj_si 祀 / band_zj_fuuka 山岸风花），zjOnly:true；buffs 是引擎 buff 键，带 bb 数值。 | 是 |
| `content.tokens` | 炸惊干员需要的召唤物记录（data/backups.json 的 tokens 子集；结城理的两个 Persona 由 kit 发放，不在 chess.tokens 里）。 | 是 |
| `content.defaultLoadout` | 默认模组装配：83 条，按 base 棋-id 给「未被玩家配置」的干员预填模组（客户端 T13）。 | 是 |
| `roster.chess` | 199 条 zhajing:true 棋子（名册 199 = 商店池 97 + grantOnly 2 + 其余仅展示/发放）。完整记录见 chess.json。 | 是 |
| `roster.chessNotMarked` | id 以 chess_zj_ / chess_chen3_ 开头但 **没有** zhajing:true 的 9 条（锡人/赫拉格/锏 各 a/b、赤刃明霄陈 a/b、合成的 chess_zj_pure_a）：与包内一致，两个池子都进不去，原样导出备查。（**本仓无运行期读取者**） | 否 |
| `roster.garrisons` | 248 条炸惊卫戍（garrison_zj_* / garrison_mujica_*），只经 chess[].garrisonIds 可达。完整记录见 garrisons.json。 | 是 |

---

生成命令：`node tools/export-zhajing-numbers.mjs`；校验：`node tools/export-zhajing-numbers.mjs --check`（同时校验 effects.json 每一处 file:line）。
