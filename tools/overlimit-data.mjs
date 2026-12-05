// tools/overlimit-data.mjs — 超限模拟（overlimit）的数据生成，官方版本共用一份实现（业主 2026-11-02）。
//
// 背景：超限模拟原先只带在默认版本（第二期下半）的数据里，三个赛季版本（第一期上/下、第二期上半）的
// `data/versions/<slug>/` 没有词条表、没有 `inf` 盟约覆盖块、也没有 FGO-SP 发放的装备 —— 于是超限在那些版本里
// 能开局，却拿不到词条三选一、S.W.E.E.P. 的超限视图也全是「待定」。业主定稿「超限模式作为普通模式，因此允许选择
// 版本，将可使用的版本扩展到第一期上下和第二期上」：这四份数据现在都带同一套超限内容。
//
// 本模块只放**纯生成函数**（不读盘、不写盘）：
//   · buildOverlimitRelics / buildOverlimitNegativeRelics —— research 手写表 → data/relicsOverlimit*.json
//   · applyOverlimitItems —— research → data/effects.json + data/items.json（FGO-SP 的装备）
//   · applyOverlimitBonds —— research → data/bonds.json 每条的 `inf` 覆盖块
// 调用方是 tools/build-data.mjs（四份数据都走这里）与 tools/backfill-overlimit-versions.mjs（无缓存时补齐已提交的
// 三个版本目录；见该文件头）。所有函数都不改官方记录，只做追加；不合格就抛 / 返回 errors，问题不留到对局里。
//
// 版本数据与默认数据的一条差别：`inf` 块的 research 原文是**按默认版本（第二期下半）的盟约正文**写的；三个赛季
// 版本的同一盟约正文不同（第一期没有 9 人档等）。所以版本数据不照抄 research 的整段覆盖，而是把它末尾那行
// 「【超限模拟】…」追加到**该版本自己的**正文后，再由 raw 重算 plain —— 超限行一字不改，原文仍是该版本的。

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { richTextPlain } from '../public/js/ui/richText.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const noop = () => {};

/** 超限盟约 `inf` 块覆盖的四个正文字段（其余字段保持记录原值）。 */
const BOND_TEXT_KEYS = ['desc', 'descRaw', 'effectDesc', 'effectDescRaw'];

/**
 * research 某字段里末尾的超限专属行（可能多行，当前每条正好一行）。
 * @param {unknown} text
 * @returns {string}
 */
function overlimitSuffix(text) {
  if (typeof text !== 'string' || !text) return '';
  return text.split('\n').filter((line) => line.includes('【超限模拟】')).join('\n');
}

/**
 * 版本数据的 `inf` 覆盖块：把超限行追加到该版本自己的正文后。raw 是权威，plain 由 raw 重算（`desc = richTextPlain(descRaw)`
 * 是全仓的文本规则，见 docs/DATA.md §0）。
 * @param {{[k: string]: any}} bond the version's own bond record (not yet carrying `inf`)
 * @param {{[k: string]: any}} inf docs/research/22-overlimit-bonds.json 的一条
 * @returns {{[k: string]: string}}
 */
export function versionBondOverlay(bond, inf) {
  const cover = {};
  for (const key of BOND_TEXT_KEYS) {
    const add = overlimitSuffix(inf?.[key]);
    const base = bond?.[key];
    if (!add || typeof base !== 'string' || !base) continue;
    cover[key] = `${base}\n${add}`;
  }
  // raw 是权威：两个 raw 字段有覆盖时，plain 必须由它重算（否则版本数据会违反 descRaw/desc 的生成期校验）
  if (cover.descRaw) cover.desc = richTextPlain(cover.descRaw);
  if (cover.effectDescRaw) cover.effectDesc = richTextPlain(cover.effectDescRaw);
  // 版本记录没有的这个字段不硬造：只覆盖它真的有的那几个键（overlayBondRecord 按字段合并）
  return cover;
}

/**
 * 超限模拟的盟约 `inf` 覆盖块 —— docs/research/22-overlimit-bonds.json → data/bonds.json 每条的 `inf` 键。
 *
 * 语义与炸惊的 `zj` / 湮灭的 `ann` **完全同一套**（shared/zjBonds.js overlayBondRecord）：`inf` 块只写要覆盖的字段
 * （本轮只有 `desc` / `descRaw` / `effectDesc` / `effectDescRaw`，即「原版原文 + 追加的超限专属行」），
 * 由 `overlayBondView(bonds, 'inf')` 在 **超限局**（`gd.overlimit`，server/match/gamedata.js）合并；
 * 其它任何模式只把 `inf` 键剥掉，记录逐字节等于改动前。
 *
 * 默认版本：research 原文照抄（data/bonds.json 逐字节不变）。其它官方版本：见文件头 —— 只追加超限行，
 * 原文用该版本自己的。全部是纯加法：官方四档 / 炸惊 / 湮灭读到的盟约记录不变（docs「generated data」）。
 * @param {{[k: string]: any}} files the built data files (mutated)
 * @param {any} src docs/research/22-overlimit-bonds.json
 * @param {{ versionData?: boolean }} [opts]
 * @returns {{[k: string]: number}}
 */
export function applyOverlimitBonds(files, src, { versionData = false } = {}) {
  let n = 0;
  const skipped = [];
  for (const [bondId, inf] of Object.entries(src.bondInfOverrides || {})) {
    const bond = files.bonds[bondId];
    if (!bond) {
      // 赛季版本的盟约表比默认版本少（第一期没有【卡西米尔】/【叙拉古】）：那两条在该版本里不存在，
      // 不能因此让整份数据生成失败 —— 只跳过，并把这个版本实际拿到几条写进构建日志 / 返回值。
      if (versionData) { skipped.push(bondId); continue; }
      throw new Error(`overlimit bond overlay ${bondId}: no such bond`);
    }
    if (bond.zjOnly === true || bond.annOnly === true) throw new Error(`overlimit bond overlay ${bondId}: a play-set-only bond has no 超限 view`);
    if (bond.inf) throw new Error(`overlimit bond overlay ${bondId}: the record already carries an inf block`);
    if (!inf || typeof inf !== 'object') throw new Error(`overlimit bond overlay ${bondId}: bad research record`);
    bond.inf = versionData ? versionBondOverlay(bond, inf) : inf;
    if (!Object.keys(bond.inf).length) throw new Error(`overlimit bond overlay ${bondId}: no 超限 line to append`);
    n++;
  }
  return { bondInfOverrides: n, ...(skipped.length ? { bondInfSkipped: skipped.length } : {}) };
}

/**
 * 超限词条要发放的装备 —— docs/research/25-overlimit-items.json → data/effects.json + data/items.json
 * （业主 2026-10-31 第四批：FGO-SP『快楽天・胎蔵曼荼羅』要「获得一个[万色悠滞之核]」）。
 *
 * 为什么需要这条链：这件装备**在官方数据里不存在**（官方 act1/act2 的 trapChessDataDict 都没有，
 * data/items.json 里也没有），`buildItems` 只能从官方表生成，所以它只能像湮灭 mod 的盟约奖励装那样从 research
 * 手写进来（与 applyAnnihilationMods 的 items 段同一条范式：先 effect、再 item）。
 *
 * 纯加法 + 生成期校验（不合格就抛 → 构建拒绝写盘，问题不留到对局里）：
 *   · 每条必须 `olOnly: true`（本仓模式标记：只有超限局的词条链能发它）；
 *   · 普通形必须 `shopExcluded: true` 且写明理由 —— 官方四档 / 炸惊 / 湮灭的商店与装备池都是从 data/items.json
 *     现算的（gamedata.shopItemsByTier → simdata.isShopItem），漏了就会凭空多卖一件本模式专属装备；
 *   · effect 必须存在且 `effectType === 'EQUIP'`；giveBondId / requiresBondId 指向的盟约必须真的在 data/bonds.json；
 *   · trapId 必须非空；贴图键 `iconId` 缺省与它同名，**可以**被 research 显式覆盖（本件 [ASSUMED] derived icon：
 *     trapId 仍指变形同构体那条同源记录（工具 / 工作台按它反查；运行时 match / sim 不读 trapId），
 *     iconId = trap_ol_core 只决定 assets manifest 查哪张派生图 —— 见 tools/patch-assets-local.mjs）；
 *   · id 与既有物品 / effect 不冲突（撞了就抛，绝不静默覆盖官方记录）；没有 golden 形。
 * @param {{[k: string]: any}} files the built data files (mutated)
 * @param {any} src docs/research/25-overlimit-items.json
 * @returns {{[k: string]: number}} how many records each step wrote
 */
const OVERLIMIT_ICON_ID_RE = /^[A-Za-z0-9_.-]+$/;

export function applyOverlimitItems(files, src) {
  const counts = { effects: 0, items: 0 };
  const effects = (src && src.items && src.items.effects) || {};
  const records = (src && src.items && src.items.records) || {};
  for (const [effectId, eff] of Object.entries(effects)) {
    if (files.effects[effectId]) throw new Error(`overlimit item effect ${effectId} collides with an official effect`);
    if (!eff || typeof eff !== 'object') throw new Error(`overlimit item effect ${effectId}: bad research record`);
    if (eff.olOnly !== true) throw new Error(`overlimit item effect ${effectId}: research record lacks olOnly`);
    if (eff.effectType !== 'EQUIP') throw new Error(`overlimit item effect ${effectId}: effectType ${eff.effectType}, expected EQUIP`);
    if (eff.effectId !== effectId) throw new Error(`overlimit item effect ${effectId}: effectId ${JSON.stringify(eff.effectId)}`);
    files.effects[effectId] = eff;
    counts.effects++;
  }
  for (const [itemId, rec] of Object.entries(records)) {
    if (files.items[itemId]) throw new Error(`overlimit item ${itemId} collides with an official item`);
    if (!rec || typeof rec !== 'object') throw new Error(`overlimit item ${itemId}: bad research record`);
    if (rec.olOnly !== true) throw new Error(`overlimit item ${itemId}: research record lacks olOnly`);
    if (rec.id !== itemId) throw new Error(`overlimit item ${itemId}: id ${JSON.stringify(rec.id)}`);
    if (rec.shopExcluded !== true) throw new Error(`overlimit item ${itemId}: must be shopExcluded (every official shop / pool reads data/items.json)`);
    if (!rec.shopExcludedBy) throw new Error(`overlimit item ${itemId}: shopExcluded without a reason`);
    if (!files.effects[rec.effectId]) throw new Error(`overlimit item ${itemId}: effect ${rec.effectId} missing`);
    if (!Number.isInteger(rec.tier) || rec.tier < 1 || rec.tier > 6) throw new Error(`overlimit item ${itemId}: tier ${JSON.stringify(rec.tier)}`);
    // 贴图键：`iconId` 缺省 = `trapId`（既有的「同一张图」口径）；research 可以显式覆盖成另一张图。两条语义是分开的：
    // trapId 是这条记录与变形同构体那条「同源记录」的键（工具 / 工作台按它反查；运行时 match / sim 不读它），
    // iconId 只决定 assets manifest 查哪张图 —— 所以不要求同名，但覆盖值必须是
    // **文件名形状**的非空字符串（它是 manifest 的键，又直接拼进 /assets/item/<iconId>.png，带路径分隔符就会逃出图标目录）。
    // 这里**不校验文件是否存在**：public/assets/ 是 gitignore 的（AGENTS.md），干净 checkout / CI 上派生图本来就不在，
    // 构建不该因此红；落盘后由 tools/patch-assets-local.mjs --slots items 登记进 manifest。
    const iconId = rec.iconId == null ? rec.trapId : rec.iconId;
    if (typeof rec.trapId !== 'string' || !rec.trapId) {
      throw new Error(`overlimit item ${itemId}: trapId must be a non-empty string`);
    }
    if (!OVERLIMIT_ICON_ID_RE.test(iconId)) {
      throw new Error(`overlimit item ${itemId}: iconId ${JSON.stringify(iconId)} must be a plain file name (letters, digits, dot, underscore, dash)`);
    }
    rec.iconId = iconId;
    if (rec.giveBondId && !files.bonds[rec.giveBondId]) throw new Error(`overlimit item ${itemId}: giveBond ${rec.giveBondId} missing`);
    if (rec.requiresBondId && !files.bonds[rec.requiresBondId]) throw new Error(`overlimit item ${itemId}: requiresBond ${rec.requiresBondId} missing`);
    if (rec.goldenId) throw new Error(`overlimit item ${itemId}: no golden form (goldenId must be null)`);
    if (rec.isGolden !== false) throw new Error(`overlimit item ${itemId}: isGolden must be false`);
    files.items[itemId] = rec;
    counts.items++;
  }
  return counts;
}

/**
 * 超限模拟「词条」（饰品）表 —— docs/research/23-overlimit-relics.json → data/relicsOverlimit.json（业主 2026-10-31）。
 *
 * 这是**业主手写表的固化**（饰品效果表.xlsx Sheet1），不是官方数据：所以它进 docs/research、由本函数生成，data/ 里
 * 那份永远是生成物（AGENTS.md「generated data」）。
 *
 * 生成期校验（不合格就进 integrity errors → 构建拒绝写盘，不把问题留到对局里）：
 *   · 每条的 id 唯一、group 属于 lc / sp / ex / fgo / fgoX / fgoSP、name 与 desc 非空；
 *   · 权重：lc / sp / ex / fgoX / fgoSP 是**每条**的显式百分比（正数），普通 fgo 必须是字符串 `'rest'`
 *     （= 100 减去池里其它条目的显式权重之和，在池里当前剩下的 FGO 条目中均分）；显式合计必须 < 100，否则没有 rest；
 *   · LC 必须正好 7 条：R3 三选一（7 → 剩 6）、R8 三选一（6 → 剩 5）是业主定稿的流程，条数变了规则就不成立；
 *   · icon 必须是 null 或 `/assets/relics/overlimit/<id>.png`（业主表里的 DISPIMG 嵌入图已解出，见
 *     docs/research/23-overlimit-relics.json 的 note），而且写了路径就必须在 public/ 下真能找到那个文件 ——
 *     比原来的「一律 null」更严：路径写错 / 资源忘了落盘都在构建期炸掉，不把 404 留到对局里；
 *     **例外**：`public/assets/relics/overlimit/` 整个目录都不在时（干净 checkout / CI 没有业主素材）只 warn 一次并
 *     跳过存在性校验 —— 路径形状仍然逐条校验，目录在、单张缺仍然 error（参照 garrisonTypeIcon 的 check skipped）；
 *   · impl 缺省 `'pending'`（第一批全部是桩：选中只记录、不生效）。
 *
 * 运行期**永远**按池子重算 rest/N（`server/match/relicsOverlimit.js`），所以这里只发权重原文，不发「4.753%」这类
 * 写死的派生数 —— 池子里的 FGO 条目数会随「已选走」变化。
 * @param {any} src docs/research/23-overlimit-relics.json
 * @param {{ warn?: (msg: string) => void }} [opts]
 * @returns {{ errors: string[], file: any }}
 */
const RELIC_GROUPS = Object.freeze(['lc', 'sp', 'ex', 'fgo', 'fgoX', 'fgoSP']);
const RELIC_EXPLICIT_GROUPS = Object.freeze(['lc', 'sp', 'ex', 'fgoX', 'fgoSP']);
/** LC 条数：R3 / R8 各一次三选一，业主定稿的池子是 7 条（打完 R8 剩 5 条进无限池）。 */
const RELIC_LC_COUNT = 7;
/** 词条图标的唯一合法形状：站点绝对路径、落在 public/assets/relics/overlimit/ 下、png（业主 2026-10-31 解图）。 */
const RELIC_ICON_RE = /^\/assets\/relics\/overlimit\/[A-Za-z0-9_.-]+\.png$/;

export function buildOverlimitRelics(src, { warn = noop } = {}) {
  const errors = [];
  const raw = src && typeof src === 'object' ? src : {};
  const rawWeights = raw.weights && typeof raw.weights === 'object' ? raw.weights : {};
  const weights = {};
  for (const g of RELIC_EXPLICIT_GROUPS) {
    const v = rawWeights[g];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) errors.push(`relicsOverlimit weights.${g}: 需要正数（每条百分比），得到 ${JSON.stringify(v)}`);
    else weights[g] = v;
  }
  if (rawWeights.fgo !== 'rest') errors.push(`relicsOverlimit weights.fgo: 必须是字符串 'rest'（普通 FGO 均分剩余），得到 ${JSON.stringify(rawWeights.fgo)}`);
  weights.fgo = 'rest';

  const entries = [];
  const counts = {};
  const seen = new Set();
  // 图标目录在不在：整目录缺失（干净 checkout / CI / 没解业主表的机器）只 warn 一次并跳过**存在性**校验；路径形状
  // （RELIC_ICON_RE）仍逐条校验，目录在、单张缺仍 error —— 只有「整目录缺失」这一种情况不硬失败。
  const relicIconDir = join(ROOT, 'public', 'assets', 'relics', 'overlimit');
  const haveRelicIconDir = existsSync(relicIconDir);
  let relicIconsUnchecked = 0;
  for (const e of Array.isArray(raw.entries) ? raw.entries : []) {
    if (!e || typeof e !== 'object') { errors.push('relicsOverlimit: 条目不是对象'); continue; }
    const id = typeof e.id === 'string' ? e.id.trim() : '';
    if (!id) { errors.push('relicsOverlimit: 有条目缺 id'); continue; }
    if (seen.has(id)) { errors.push(`relicsOverlimit ${id}: id 重复`); continue; }
    if (!RELIC_GROUPS.includes(e.group)) { errors.push(`relicsOverlimit ${id}: group ${JSON.stringify(e.group)} 不在 ${RELIC_GROUPS.join(' / ')} 里`); continue; }
    if (typeof e.name !== 'string' || !e.name.trim()) { errors.push(`relicsOverlimit ${id}: 缺 name`); continue; }
    if (typeof e.desc !== 'string' || !e.desc.trim()) { errors.push(`relicsOverlimit ${id}: 缺 desc`); continue; }
    // icon：null，或者 /assets/relics/overlimit/<id>.png 且**真的落盘**（路径写错 / 忘导资源都在构建期炸，不把 404 留到对局里）；
    // 整目录缺失时只跳过存在性校验（clean checkout / CI 没有素材不该硬失败）
    let icon = null;
    if (e.icon != null) {
      const want = typeof e.icon === 'string' ? e.icon.trim() : '';
      if (!RELIC_ICON_RE.test(want)) errors.push(`relicsOverlimit ${id}: icon 必须是 null 或 /assets/relics/overlimit/<id>.png，得到 ${JSON.stringify(e.icon)}`);
      else if (haveRelicIconDir && !existsSync(join(ROOT, 'public', want.slice(1)))) errors.push(`relicsOverlimit ${id}: icon ${want} 指向的文件不存在（public${want} 没落盘）`);
      else { icon = want; if (!haveRelicIconDir) relicIconsUnchecked += 1; }
    }
    if (e.impl != null && typeof e.impl !== 'string') { errors.push(`relicsOverlimit ${id}: impl 必须是字符串`); continue; }
    seen.add(id);
    counts[e.group] = (counts[e.group] || 0) + 1;
    entries.push({
      id,
      group: e.group,
      name: e.name,
      flavor: typeof e.flavor === 'string' ? e.flavor : '',
      desc: e.desc,
      // 表里「特殊颜色」那一列只有「何时用这种颜色」的描述、没有色值 → null；原文留在 research 的 spec.colorNote
      effectColor: typeof e.effectColor === 'string' && e.effectColor ? e.effectColor : null,
      weight: e.group === 'fgo' ? 'rest' : weights[e.group],
      icon,
      impl: typeof e.impl === 'string' && e.impl ? e.impl : 'pending',
    });
  }
  if (!haveRelicIconDir && relicIconsUnchecked) {
    warn(`relicsOverlimit: public/assets/relics/overlimit/ 整个目录不存在 —— 跳过 ${relicIconsUnchecked} 张词条图标的存在性校验` +
      '（干净 checkout / CI 没有业主素材时不该硬失败）；路径形状仍逐条校验，单张缺失仍报错');
  }
  if (!entries.length) errors.push('relicsOverlimit: 一条都没有');
  if ((counts.lc || 0) !== RELIC_LC_COUNT) errors.push(`relicsOverlimit: LC 必须正好 ${RELIC_LC_COUNT} 条（R3/R8 三选一的池子），得到 ${counts.lc || 0}`);
  if (!(counts.fgo > 0)) errors.push('relicsOverlimit: 没有普通 FGO 条目，rest 无处可去（weights.fgo = rest）');
  const explicit = RELIC_EXPLICIT_GROUPS.reduce((n, g) => n + (typeof weights[g] === 'number' ? weights[g] * (counts[g] || 0) : 0), 0);
  if (explicit >= 100) errors.push(`relicsOverlimit: 显式权重合计 ${explicit.toFixed(2)}% 已经不小于 100%，普通 FGO 没有份额`);
  return {
    errors,
    file: {
      version: typeof raw.version === 'string' ? raw.version : null,
      note: typeof raw.note === 'string' ? raw.note : '',
      weightNote: typeof raw.weightNote === 'string' ? raw.weightNote : '',
      weights,
      counts,
      entries,
    },
  };
}

/**
 * 超限模拟「负面词条」表 —— docs/research/24-overlimit-negative-relics.json → data/relicsOverlimitNegative.json
 * （业主 2026-10-31，与 36 条饰品词条并列的第二张表）。
 *
 * 与 `buildOverlimitRelics` 同一套纪律：业主手写表（负面词条列表_16项.xlsx Sheet1）固化进 docs/research，data/ 里
 * 那份永远是生成物；不合格就在生成期炸掉，不留到对局里。两处**不同**：
 *   · 没有分组 / 权重分档：负面池只有一组（group 固定 'neg'），每条等权 `weight: 1`（表里没有权重列，业主派单的
 *     口径也是「先按每条等权」）；不是百分比、也不走普通 FGO 的 `'rest'` 均分 —— 抽取只看相对权重。
 *   · 档位：表里 D01…D08 把 Ⅰ…Ⅴ 写在同一行（各档数值用「/」分开；2026-11-03 由 Ⅰ–Ⅲ 扩到 Ⅰ–Ⅴ）。生成期只校验
 *     「tiers 是数组、每档有 label 与全数字的 v」，**不**替业主决定怎么取值（判据见 research 的 tierNote；
 *     运行期在 relicsOverlimit.js 里按档抽取，战斗侧的数值镜像在 sim/content/overlimitNegative.js 的 TIERS）。
 * 条数：表里实到 17 行（D01…D15 + D16A/D16B），见 research 的 note；这里只校验「非空、id 唯一」，不钉死数字。
 * @param {any} src docs/research/24-overlimit-negative-relics.json
 * @param {{ warn?: (msg: string) => void }} [opts]
 * @returns {{ errors: string[], file: any }}
 */
const NEG_RELIC_GROUP = 'neg';
const NEG_RELIC_ICON_RE = /^\/assets\/relics\/overlimit-negative\/[A-Za-z0-9_.-]+\.png$/;

export function buildOverlimitNegativeRelics(src, { warn = noop } = {}) {
  const errors = [];
  const raw = src && typeof src === 'object' ? src : {};
  const entries = [];
  const seen = new Set();
  const iconDir = join(ROOT, 'public', 'assets', 'relics', 'overlimit-negative');
  const haveIconDir = existsSync(iconDir);
  let iconsUnchecked = 0;
  for (const e of Array.isArray(raw.entries) ? raw.entries : []) {
    if (!e || typeof e !== 'object') { errors.push('relicsOverlimitNegative: 条目不是对象'); continue; }
    const id = typeof e.id === 'string' ? e.id.trim() : '';
    if (!id) { errors.push('relicsOverlimitNegative: 有条目缺 id'); continue; }
    if (seen.has(id)) { errors.push(`relicsOverlimitNegative ${id}: id 重复`); continue; }
    if (typeof e.name !== 'string' || !e.name.trim()) { errors.push(`relicsOverlimitNegative ${id}: 缺 name`); continue; }
    if (typeof e.desc !== 'string' || !e.desc.trim()) { errors.push(`relicsOverlimitNegative ${id}: 缺 desc`); continue; }
    if (typeof e.impl !== 'string' || !e.impl.trim()) { errors.push(`relicsOverlimitNegative ${id}: 缺 impl（实装 key）`); continue; }
    let icon = null;
    if (e.icon != null) {
      const want = typeof e.icon === 'string' ? e.icon.trim() : '';
      if (!NEG_RELIC_ICON_RE.test(want)) errors.push(`relicsOverlimitNegative ${id}: icon 必须是 null 或 /assets/relics/overlimit-negative/<id>.png，得到 ${JSON.stringify(e.icon)}`);
      else if (haveIconDir && !existsSync(join(ROOT, 'public', want.slice(1)))) errors.push(`relicsOverlimitNegative ${id}: icon ${want} 指向的文件不存在（public${want} 没落盘）`);
      else { icon = want; if (!haveIconDir) iconsUnchecked += 1; }
    }
    const tiers = [];
    if (!Array.isArray(e.tiers)) errors.push(`relicsOverlimitNegative ${id}: tiers 必须是数组（没档位就写 []）`);
    else {
      for (const t of e.tiers) {
        if (!t || typeof t !== 'object' || typeof t.label !== 'string' || !t.label.trim()) {
          errors.push(`relicsOverlimitNegative ${id}: 每一档要有 label`);
          continue;
        }
        if (!t.v || typeof t.v !== 'object' || Array.isArray(t.v)) { errors.push(`relicsOverlimitNegative ${id} ${t.label}: 缺 v（档位数值对象）`); continue; }
        let ok = true;
        for (const [k, v] of Object.entries(t.v)) {
          if (typeof v !== 'number' || !Number.isFinite(v)) { errors.push(`relicsOverlimitNegative ${id} ${t.label}: v.${k} 必须是有限数字，得到 ${JSON.stringify(v)}`); ok = false; }
        }
        if (ok) tiers.push({ label: t.label, v: { ...t.v } });
      }
      if (tiers.length !== e.tiers.length) continue;
    }
    seen.add(id);
    entries.push({
      id,
      group: NEG_RELIC_GROUP,
      name: e.name,
      desc: e.desc,
      flavor: typeof e.flavor === 'string' ? e.flavor : '',
      icon,
      // 等权：表里没有权重列（业主派单口径「先按每条等权」）；抽取只用相对权重，所以 1 与 1 = 等概率
      weight: 1,
      impl: e.impl.trim(),
      tiers,
    });
  }
  if (!haveIconDir && iconsUnchecked) {
    warn(`relicsOverlimitNegative: public/assets/relics/overlimit-negative/ 整个目录不存在 —— 跳过 ${iconsUnchecked} 张图标的存在性校验` +
      '（干净 checkout / CI 没有业主素材时不该硬失败）；路径形状仍逐条校验，单张缺失仍报错');
  }
  if (!entries.length) errors.push('relicsOverlimitNegative: 一条都没有');
  return {
    errors,
    file: {
      version: typeof raw.version === 'string' ? raw.version : null,
      note: typeof raw.note === 'string' ? raw.note : '',
      weightNote: typeof raw.weightNote === 'string' ? raw.weightNote : '',
      tierNote: typeof raw.tierNote === 'string' ? raw.tierNote : '',
      group: NEG_RELIC_GROUP,
      count: entries.length,
      entries,
    },
  };
}
