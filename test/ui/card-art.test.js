// test/ui/card-art.test.js — 名片立绘微调（业主 2026-10-28 A 项；2026-11-02 修「显示不全 / 精二画成皮肤」；
// 2026-11-03 修「调整的位置和实际显示完全不对等 / 原玩家名片位置也不显示了」）。
//
// 验收口径：
//   1. 三套立绘：精一 = 清单 chars[].illustE1（**不按精二的扩展名猜** —— 24 名干员精一/精二的 webp/png 不同步，
//      猜出来的是 404）、精二 = chars[].illust、皮肤 = chars[].skins[skin].illust；'auto' 没选过时穿外观画外观、
//      否则精二。精一/精二**永远不指向皮肤**（业主报的「不是精二立绘而是皮肤立绘」）。
//   2. 取景完整显示：内容框（透明留白先量掉）等比缩进**立绘框**，缩放 0.8–2.0 与拖拽平移照旧，1× 时整幅都在框里。
//      面板里那个窗口是**整卡**（顶条 + 立绘框 + 名字条）：立绘框的比例来自真卡现量，拖拽百分比也按它算；
//      全局 `img { max-width: 100% }` 必须被 `.cardart__img` 解除，否则 px 摆好的立绘会被横向压扁。
//   3. 缩放 0.8–2.0（滑杆 / 滚轮 / ←→），框内拖拽平移（touch-action: none 只加在框上），双指缩放，重置回中立值。
//   4. 存本机 pref room.cardArt（按 charId）；坏值/缺字段一律回中立值，且**反复往返不变形**（幂等）。
//   5. 座位卡用 CardArtImage 画立绘，链上依次回落（精一缺 → 精二 → 皮肤），全失败才交回头像框。
//
// 浏览器里的真断言在 devtools/lib/zhajing-panels.mjs 的 readSeatCardPicker（真机/桌面四档）；
// 这里钉住纯函数、源码接线与样式地板，不需要 Chrome。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CARD_ART_DEFAULT, CARD_ART_PREF, ZOOM_MIN, ZOOM_MAX, ARTS, FITS, CARD_ASPECT, CARD_PARTS,
  normalizeCardArt, artPlan, contentBox, artFit, artBoxStyle, panTo, pinchTo, windowBox, cardParts, normalizeMetrics,
} from '../../public/js/ui/cardArt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

/** 桌面 1280 档实测的一张真卡（room.js measureCardArtMetrics 量出来的形状）：卡 221.7×538.5、顶条 16.9、名字条 49.5
 *  （2026-11-04 起名字条贴住立绘框，缝隙 0）。 */
const REAL_CARD = Object.freeze({ aspect: 221.7 / 538.5, strip: 16.9 / 221.7, plate: 49.5 / 221.7, gap: 0 });

// 一对真实存在过的地址：精二 .png、精一 .webp（char_1013_chen2）—— 旧 artSrcOf 按扩展名推会得到 _1.png（404）
const E2_PNG = '/assets/char/illust/char_1013_chen2.png';
const E1_WEBP = '/assets/char/illust/char_1013_chen2_1.webp';
const SKIN = '/assets/char/illust/skin/char_1013_chen2_boc_6.webp';

test('the neutral value: 跟外观走 / 1.0× / 居中 — and an empty or broken value normalises to it', () => {
  assert.deepEqual({ ...CARD_ART_DEFAULT }, { art: 'auto', skin: null, fit: 'fill', zoom: 1, ox: 0, oy: 0 });
  assert.equal(CARD_ART_PREF, 'room.cardArt');
  assert.deepEqual([...ARTS], ['e1', 'e2', 'skin']);
  assert.deepEqual([...FITS], ['full', 'fill']);
  const neutral = { art: 'auto', skin: null, fit: 'fill', zoom: 1, ox: 0, oy: 0 };
  for (const bad of [undefined, null, 'x', 7, [], {}, { art: 'nope', fit: 'x', zoom: NaN, ox: undefined, oy: null }]) {
    assert.deepEqual(normalizeCardArt(bad), neutral, JSON.stringify(bad));
  }
});

test('normalising is idempotent (a stored value survives the round trip; no 0.8× / -100% drift)', () => {
  const cases = [
    { art: 'e1', skin: null, fit: 'fill', zoom: 1.6, ox: 37, oy: -20 },
    { art: 'e2', skin: null, fit: 'fill', zoom: 0.8, ox: -100, oy: 100 },
    { art: 'skin', skin: 'char_003_kalts@sale#14', fit: 'fill', zoom: 2, ox: 0, oy: 0 },
    { art: 'auto', skin: null, fit: 'fill', zoom: 1, ox: 0, oy: 0 },
  ];
  for (const c of cases) {
    const once = normalizeCardArt(c);
    assert.deepEqual(once, c, JSON.stringify(c));
    assert.deepEqual(normalizeCardArt(once), once, `idempotent: ${JSON.stringify(c)}`);
  }
});

test('clamps: zoom 0.8–2.0, offsets ±100 (percent of the frame), unknown art → 跟着外观走', () => {
  assert.equal(ZOOM_MIN, 0.8);
  assert.equal(ZOOM_MAX, 2);
  assert.deepEqual(normalizeCardArt({ zoom: 9, ox: -999, oy: 999, art: 'x' }), { art: 'auto', skin: null, fit: 'fill', zoom: 2, ox: -100, oy: 100 });
  assert.deepEqual(normalizeCardArt({ zoom: 0.01 }), { art: 'auto', skin: null, fit: 'fill', zoom: 0.8, ox: 0, oy: 0 });
  assert.equal(normalizeCardArt({ art: 'skin', skin: '' }).skin, null, '空串不是皮肤 id');
  assert.equal(normalizeCardArt({ zoom: 1.234 }).zoom, 1.23); // round2 只看两位
});

test('精一 reads the manifest illustE1 — never a _1 path derived from the 精二 extension', () => {
  const sources = { e1: E1_WEBP, e2: E2_PNG, skin: null };
  assert.equal(artPlan(sources, 'e1').src, E1_WEBP, '精一 = 清单给的 illustE1');
  assert.equal(artPlan(sources, 'e1').art, 'e1');
  assert.equal(artPlan(sources, 'e2').src, E2_PNG);
  assert.equal(artPlan(sources, 'e2').art, 'e2');
  // 旧写法会把 _1 拼成 .png（char_1013_chen2_1.png 不存在）→ 点了精一看到的还是精二；现在不拼
  assert.doesNotMatch(artPlan(sources, 'e1').src, /_1\.png$/);
});

test('皮肤 is its own option: 精二 never points at the worn appearance, and every 皮肤 is picked by id', () => {
  const SKIN_B = '/assets/char/illust/skin/char_003_kalts_boc_6.webp';
  const sources = {
    e1: E1_WEBP,
    e2: E2_PNG,
    skin: SKIN,
    skins: [{ id: 'char_003_kalts@sale#14', name: '春时祭', src: SKIN }, { id: 'char_003_kalts@boc#6', name: '冰原信使', src: SKIN_B }],
  };
  assert.equal(artPlan(sources, 'e2').src, E2_PNG, '精二 → 干员自己的精二（业主报的那条）');
  assert.equal(artPlan(sources, 'e1').src, E1_WEBP, '精一 → 干员自己的精一');
  // 多套皮肤各占一颗按钮：按 skinId 选哪一套
  const a = artPlan(sources, 'skin', 'char_003_kalts@sale#14');
  assert.equal(a.src, SKIN);
  assert.equal(a.skinId, 'char_003_kalts@sale#14');
  const b = artPlan(sources, 'skin', 'char_003_kalts@boc#6');
  assert.equal(b.src, SKIN_B, '第二套皮肤画它自己的立绘');
  assert.equal(b.skinId, 'char_003_kalts@boc#6');
  // 没指定皮肤 → 穿的那套
  assert.equal(artPlan(sources, 'skin').src, SKIN);
  assert.equal(artPlan(sources, 'skin').skinId, 'char_003_kalts@sale#14');
  // 指定的 skinId 本页没有 → 退回穿的那套，再没有就退精二
  assert.equal(artPlan(sources, 'skin', 'nope').src, SKIN);
  assert.equal(artPlan({ e1: E1_WEBP, e2: E2_PNG }, 'skin', 'nope').src, E2_PNG);
  // 'auto'（没手动选过）：穿了带立绘的外观就画外观，否则精二
  assert.equal(artPlan(sources, 'auto').src, SKIN);
  assert.equal(artPlan(sources, 'auto').art, 'skin');
  assert.equal(artPlan({ e1: null, e2: E2_PNG, skin: null }, 'auto').src, E2_PNG);
  assert.equal(artPlan({ e1: null, e2: E2_PNG, skin: null }, 'auto').art, 'e2');
});

test('the fallback chain is ordered and de-duplicated (精一 missing → 精二 → 皮肤, then nothing)', () => {
  const full = { e1: E1_WEBP, e2: E2_PNG, skin: SKIN, skins: [{ id: 's', name: '春时祭', src: SKIN }] };
  assert.deepEqual(artPlan(full, 'e1').chain, [E1_WEBP, E2_PNG, SKIN]);
  assert.deepEqual(artPlan({ e2: E2_PNG, skin: SKIN }, 'e1').chain, [E2_PNG, SKIN], '没有精一就退精二');
  assert.deepEqual(artPlan(full, 'skin').chain, [SKIN, E2_PNG, E1_WEBP]);
  // 皮肤立绘就是精二那张时只留一份
  assert.deepEqual(artPlan({ e2: E2_PNG, skin: E2_PNG }, 'skin').chain, [E2_PNG]);
  assert.deepEqual(artPlan(null, 'auto').chain, []);
  assert.equal(artPlan(null, 'auto').src, null);
  assert.equal(artPlan({ e2: '' }, 'e2').src, null, '空串不是地址');
});

test('完整显示：内容框等比缩进画面框，透明留白先量掉，1× 时整幅都在框里', () => {
  // 精二立绘：近方形、整幅都是画（真实尺寸 2381×2542）
  const nat = { w: 2381, h: 2542 };
  const frame = { w: 232, h: 560 };
  const full = artFit({ nat, box: null, frame, zoom: 1, ox: 0, oy: 0 });
  assert.ok(full);
  // 等比：图的宽高比不变
  assert.ok(Math.abs(full.w / full.h - nat.w / nat.h) < 1e-9);
  // 整幅都落在框里（旧 cover 只会露出中间 38%）
  assert.ok(full.w <= frame.w + 1e-9, `宽不超出框: ${full.w}`);
  assert.ok(full.h <= frame.h + 1e-9, `高不超出框: ${full.h}`);
  // 居中：四周留白相等
  assert.ok(Math.abs(full.left - (frame.w - full.w) / 2) < 1e-9);
  assert.ok(Math.abs(full.top - (frame.h - full.h) / 2) < 1e-9);
  // 精一那种 1024×1024 画布、内容只占中间一条：量出内容框后按内容缩放，不是按整块空白画布
  const padded = { nat: { w: 1024, h: 1024 }, box: { x: 384 / 1024, y: 44 / 1024, w: 271 / 1024, h: 909 / 1024 }, frame, zoom: 1 };
  const p = artFit(padded);
  assert.ok(p.h > frame.h * 0.9, `内容要撑满高度: ${p.h}`);
  assert.ok(Math.abs(p.left + (padded.box.x * padded.nat.w * p.scale) - (frame.w - padded.box.w * padded.nat.w * p.scale) / 2) < 1e-9,
    '内容框水平居中（空白边被裁到框外）');
});

test('取景几何：缩放放大后开始裁边，平移按框宽的百分比，量不出来时退回 null', () => {
  // 图与框同比例（0.4）：1× 正好撑满，2× 才开始裁
  const nat = { w: 1000, h: 2500 };
  const frame = { w: 200, h: 500 };
  // fill（填满）：1× 就铺满框、边缘裁掉 —— 旧的 cover 观感，业主可以逐张切回来
  const fill = artFit({ nat, frame, fit: 'fill', zoom: 1 });
  assert.ok(Math.abs(fill.w - frame.w) < 1e-9 && fill.h >= frame.h - 1e-9, 'fill：至少铺满一个方向');
  const one = artFit({ nat, frame, zoom: 1 });
  const two = artFit({ nat, frame, zoom: 2 });
  assert.ok(Math.abs(two.scale - one.scale * 2) < 1e-9);
  assert.ok(Math.abs(one.h - frame.h) < 1e-9 && Math.abs(one.w - frame.w) < 1e-9, '1× 时整幅正好填满');
  assert.ok(two.h > frame.h, '2× 时开始裁上下');
  const panned = artFit({ nat, frame, zoom: 1, ox: 50, oy: -20 });
  assert.ok(Math.abs(panned.left - (one.left + 100)) < 1e-9, 'ox = 框宽的百分比');
  assert.ok(Math.abs(panned.top - (one.top - 100)) < 1e-9, 'oy = 框高的百分比');
  assert.equal(artFit({ nat: null, frame }), null, '图还没量出来');
  assert.equal(artFit({ nat, frame: { w: 0, h: 0 } }), null, '框还没量出来');
  // 内容框换算成自然像素；越界/坏值夹回整幅
  assert.deepEqual(contentBox({ w: 100, h: 200 }, { x: 0.1, y: 0.2, w: 0.5, h: 0.6 }), { x: 10, y: 40, w: 50, h: 120 });
  assert.deepEqual(contentBox({ w: 100, h: 200 }, null), { x: 0, y: 0, w: 100, h: 200 });
  assert.deepEqual(contentBox({ w: 100, h: 200 }, { x: 'x' }), { x: 0, y: 0, w: 100, h: 200 });
  assert.equal(contentBox({ w: 0, h: 0 }), null);
});

test('正方形画布 + 正中按真卡比例框出的整卡：立绘按**立绘框**取景，百分比也按立绘框算', () => {
  assert.ok(Math.abs(CARD_ASPECT - 232 / 560) < 1e-12);
  const sq = windowBox({ w: 400, h: 400 }, REAL_CARD);
  assert.ok(Math.abs(sq.w - 400 * REAL_CARD.aspect) < 1e-9 && Math.abs(sq.left - (400 - 400 * REAL_CARD.aspect) / 2) < 1e-9);
  assert.equal(sq.h, 400);
  assert.equal(sq.top, 0);
  const short = windowBox({ w: 300, h: 260 }, REAL_CARD);
  assert.equal(short.h, 260, '正方形取短边');
  assert.ok(Math.abs(short.w - 260 * REAL_CARD.aspect) < 1e-9);
  assert.deepEqual(windowBox(null, REAL_CARD), { w: 0, h: 0, left: 0, top: 0 });
  // 没传真卡比例：退回 232:560 的整卡（不是「立绘框=整卡」）
  assert.ok(Math.abs(windowBox({ w: 400, h: 400 }).w - 400 * CARD_ASPECT) < 1e-9);
  // 立绘框 = 整卡去掉顶条、缝隙、名字条；位置也在卡里（不是 0,0）
  const parts = cardParts(sq, REAL_CARD);
  assert.ok(Math.abs(parts.strip.h - sq.w * REAL_CARD.strip) < 1e-9);
  assert.ok(Math.abs(parts.plate.h - sq.w * REAL_CARD.plate) < 1e-9);
  assert.ok(Math.abs(parts.art.top - (sq.top + parts.strip.h)) < 1e-9, '立绘从顶条下面开始');
  assert.ok(Math.abs((parts.art.top + parts.art.h + parts.gap.h + parts.plate.h) - (sq.top + sq.h)) < 1e-9, '三段刚好排满整卡');
  // 立绘框的比例 = 真卡上 .rseat__art 的比例（名字条贴住立绘框后 ≈0.470）—— 以前按整卡（0.412）取景，画面比卡上窄一截
  const realArtAspect = 221.7 / (538.5 - 16.9 - 49.5);
  assert.ok(Math.abs(parts.art.w / parts.art.h - realArtAspect) < 0.005, `立绘框比例 ${parts.art.w / parts.art.h}`);
  // 缝隙为 0 是当前真卡；函数仍然认非 0 的缝隙（模板 / 别的档位）——立绘框相应变矮，三段还是排满
  const gapParts = cardParts(sq, { ...REAL_CARD, gap: 0.02 });
  assert.ok(Math.abs(gapParts.art.h - (parts.art.h - sq.w * 0.02)) < 1e-9);
  assert.ok(Math.abs((gapParts.art.top + gapParts.art.h + gapParts.gap.h + gapParts.plate.h) - (sq.top + sq.h)) < 1e-9);
  // 拖 100px：百分比按立绘框宽（不是整卡宽）算，画面才会跟着手指走
  const moved = panTo({ ox: 0, oy: 0 }, 50, 0, { w: parts.art.w, h: parts.art.h });
  assert.equal(moved.ox, Math.round((50 / parts.art.w) * 100));
  // 坏比例/缺字段回默认值，不会把立绘框算成 0
  assert.deepEqual(normalizeMetrics(null), { aspect: CARD_ASPECT, strip: CARD_PARTS.strip, plate: CARD_PARTS.plate, gap: CARD_PARTS.gap });
  assert.ok(cardParts({ w: 100, h: 240, left: 0, top: 0 }, { aspect: 'x', strip: -5 }).art.h > 0, '坏值也要留出立绘框');
});

test('the inline style of a laid-out picture carries px geometry (no object-fit cropping)', () => {
  const style = artBoxStyle(artFit({ nat: { w: 1000, h: 1000 }, frame: { w: 200, h: 500 } }));
  assert.match(style, /width: 200px/);
  assert.match(style, /height: 200px/);
  assert.match(style, /left: 0px/);
  assert.match(style, /top: 150px/);
  assert.match(style, /object-fit: fill/);
  // 还没量出来：先按 contain 摆，量完再换成 px
  assert.match(artBoxStyle(null), /object-fit: contain/);
});

test('drag: px → percent of the frame, clamped; pinch: a ratio on the starting zoom', () => {
  const box = { w: 200, h: 400 };
  assert.equal(panTo({ ox: 0, oy: 0 }, 100, 50, box).ox, 50);
  assert.equal(panTo({ ox: 0, oy: 0 }, 100, 50, box).oy, 13); // 13 = round(12.5)
  assert.deepEqual(panTo({ ox: 90, oy: 0 }, 100, 0, box), { art: 'auto', skin: null, fit: 'fill', zoom: 1, ox: 100, oy: 0 }, 'clamped at +100');
  assert.deepEqual(panTo({ ox: 0, oy: 0 }, 0, 0, { w: 0, h: 0 }), { art: 'auto', skin: null, fit: 'fill', zoom: 1, ox: 0, oy: 0 }, 'a zero box does not divide by zero');
  assert.equal(pinchTo({ zoom: 1 }, 100, 150).zoom, 1.5);
  assert.equal(pinchTo({ zoom: 1.8 }, 100, 200).zoom, 2, 'clamped at 2×');
  assert.equal(pinchTo({ zoom: 1 }, 0, 150).zoom, 1, 'no starting spread: no zoom');
  // the offsets are not touched by zooming
  assert.deepEqual(pinchTo({ zoom: 1, ox: 25, oy: -25 }, 100, 120), { art: 'auto', skin: null, fit: 'fill', zoom: 1.2, ox: 25, oy: -25 });
});

test('the module owns its stylesheet (lazy link, the same way ui/forge.js does) and the CSS keeps the floors', () => {
  const js = read('public/js/ui/cardArt.js');
  assert.match(js, /link\.href = '\/css\/screens\/card-art\.css'/, 'the stylesheet is injected by the module');
  const css = read('public/css/screens/card-art.css');
  // 完整显示 + 虚化铺满：两层图都由组件摆位，样式表里没有 cover 取景的裁剪
  assert.match(css, /\.cardart__bg\s*\{[^}]*filter:\s*blur\(/s, 'the blurred backdrop fills what the art leaves empty');
  assert.match(css, /\.cardart__bg,\s*\n\.cardart__img\s*\{[^}]*position:\s*absolute/s);
  assert.match(css, /\.cardart__stillwrap\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0/s, 'the seat card art fills its box');
  assert.doesNotMatch(css, /\.cardart__img\s*\{[^}]*object-fit:\s*cover/s, 'no cover crop for the adjustable picture');
  assert.doesNotMatch(css, /\.cardart__badge/, 'the 简略图 badge is gone');
  // drag only inside the frame
  assert.match(css, /\.cardart__frame\s*\{[^}]*touch-action: none/s);
  assert.match(css, /\.cardart__frame\s*\{[^}]*overflow: hidden/s);
  // 取景框是正方形，中间用 .cardart__win 框出整卡（顶条 / 立绘 / 名字条，业主 2026-11-03）
  assert.match(css, /\.cardart__frame\s*\{[^}]*aspect-ratio: 1;/s);
  assert.match(css, /\.cardart__win\s*\{[^}]*pointer-events: none/s);
  assert.match(css, /\.cardart__win\s*\{[^}]*box-shadow: 0 0 0 9999px/s, 'the area outside the card window is dimmed');
  assert.match(css, /\.cardart__plate\s*\{[^}]*position: absolute/s, 'the nameplate is drawn inside the card window');
  assert.match(css, /\.cardart__stripbar\s*\{[^}]*position: absolute/s, 'the card top strip is drawn');
  // 名片素材左右各有约 3% 透明留白：预览里的迷你名字条同样要放大 1.06 把留白推出去（否则和座位牌不一致）
  assert.match(css, /\.cardart__plate \.nc-layer img\s*\{[^}]*transform:\s*scale\(1\.06\)/s, 'the name card fills the preview plate');
  // **全局 `img { max-width: 100% }` 必须解除**：立绘按 px 摆放，宽度常大于容器；被压扁就是业主 2026-11-03 的「位置不对等」
  assert.match(css, /\.cardart__img\s*\{[^}]*max-width:\s*none/s);
  assert.match(css, /\.cardart__img\s*\{[^}]*max-height:\s*none/s);
  assert.match(read('public/css/theme.css'), /img\s*\{\s*max-width:\s*100%/s, 'the global clamp this rule survives is still there');
  assert.doesNotMatch(css, /aspect-ratio: 16 \/ 9/, 'no landscape frame on short screens');
  assert.doesNotMatch(css, /\.cardart__frame\s*\{[^}]*max-height: 3\.4rem/s, 'the old max-height turned the frame into a band');
  // 24px touch floor on the buttons and the slider; font sizes carry a px floor
  assert.match(css, /\.cardart__vbtn\s*\{[^}]*min-height: 24px/s);
  assert.match(css, /\.cardart__reset\s*\{[^}]*min-height: 24px/s);
  assert.match(css, /\.cardart__range\s*\{[^}]*min-height: 24px/s);
  assert.match(css, /\.rseat__pick--art\s*\{[^}]*min-height: max\(\.36rem, 24px\)/s);
  // 取景那两组按钮（版本 / 完整·填满）同一套视觉
  assert.match(css, /\.cardart__fit\s*\{[^}]*margin-left/s);
  for (const line of css.split('\n').filter((l) => /^\s*font-size:/.test(l) && !/inherit/.test(l))) {
    assert.match(line, /max\(\d+px,/, `every font-size carries a px floor: ${line.trim()}`);
  }
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('room.js wiring: the seat card draws the 立绘, offers 立绘调整, and the panel gets all three sources', () => {
  const room = read('public/js/screens/room.js');
  assert.match(room, /import \{ CardArt, CardArtImage \} from '\.\.\/ui\/cardArt\.js'/);
  // public/js/assets.js (the big manifest) is loaded on demand — a static import would drag it into main.js's graph
  // (test/ui/plugins-client.test.js「assets.js only when needed」) — so the page resolves illusts through its hook
  assert.doesNotMatch(room, /import \{[^}]*illustUrl[^}]*\} from '\.\.\/assets\.js'/, 'no static import of the manifest');
  assert.match(room, /import\('\.\.\/assets\.js'\)/, 'loaded on demand, once');
  assert.match(room, /const illustSources = useIllustSources\(\);/);
  assert.match(room, /return mod \? mod\.illustSources : noIllustSources;/);
  // the seat card art: 立绘 first, the portrait chain after it
  assert.match(room, /<span class="cardpick__img">|html`<\${CardArtImage}/);
  assert.match(room, /canTune = isMe && illustOk && !!onTuneCard/);
  assert.match(room, /data-testid="seat-card-art"/);
  assert.match(room, /data-testid="seat-card-pick"/);
  assert.match(room, /onTuneCard=\$\{openArt\}/);
  // 面板画的是**真卡**：开面板时从自己那张卡量整卡/顶条/名字条，传给 CardArt（业主 2026-11-03）
  assert.match(room, /export function measureCardArtMetrics\(doc = globalThis\.document\)/, 'the card proportions are measured from the real card');
  assert.match(room, /const \[artMetrics, setArtMetrics\] = useState\(null\)/);
  assert.match(room, /setArtMetrics\(measureCardArtMetrics\(\)\)/, 'measured when the panel opens (and on resize)');
  assert.match(room, /window\.addEventListener\('resize', remeasure\)/);
  assert.match(room, /metrics=\$\{artMetrics\} nameCard=\$\{acct\?\.card \|\| null\} playerName=/, 'the panel preview draws the real nameplate');
  assert.match(room, /<\$\{CardArt\} charId=\$\{myOp\.chess\.charId\} sources=\$\{mySources\} operator=\$\{myOp\.chess\.name \|\| null\}/);
  assert.match(room, /onPickOperator=\$\{\(\) => \{ setArtOpen\(false\); setPicking\(true\); \}\}/, 'the panel can go back to 更换立绘');
  assert.match(room, /const sources = op \? illustSources\(m, op\.chess\.charId, \{ skin \}\) : null;/);
  assert.match(room, /sources=\$\{sources\} illustFirst=\$\{illustFirst\}/);
  assert.match(room, /<\$\{CardArtImage\}[^>]*sources=\$\{sources\}/s);
  // the picker still closes on a pick (test/ui/room-cards.e2e.test.js pins that)
  assert.match(room, /const pickCard = \(charId\) => \{ setCard\(charId\); setPicking\(false\); \};/);
});

test('the card-art DOM the e2e panel drives: card-art / 精一精二(+皮肤) / a range / 重置', () => {
  const js = read('public/js/ui/cardArt.js');
  assert.match(js, /data-testid="card-art"/);
  assert.match(js, /data-testid="card-art-frame"/);
  assert.match(js, /data-testid="card-art-reset"/);
  assert.match(js, /<input type="range"/);
  // 版面（业主 2026-11-02）：先干员（可换），再这一张画哪套图
  assert.match(js, /data-testid="card-art-pick"/, '干员一行有「更换立绘」');
  assert.match(js, /\$\{t\('干员'\)\}/);
  // 立绘：精一 / 精二 一定在，**每一套带立绘的皮肤各占一颗按钮**（用名字）
  assert.match(js, /\['e1', t\('精一'\)\], \['e2', t\('精二'\)\]/);
  assert.match(js, /skins\.map\(\(x\) => \[/, 'one button per skin (named)');
  assert.match(js, /data-skin=/);
  assert.match(js, /\[\['full', t\('完整'\)\], \['fill', t\('填满'\)\]\]/, '取景：完整 / 填满');
  assert.doesNotMatch(js, /cardart__badge|t\('简略图'\)/, 'no 简略图 badge in the panel');
  assert.match(js, /artPlan\(sources, v\.art, v\.skin\)/, 'the panel resolves the exact skin');
  // 预览里画整卡：顶条 + 立绘框 + 名字条（含玩家的名片底图），拖拽/取景都按立绘框算
  assert.match(js, /import \{ NameCardLayer \} from '\.\/namecards\.js'/);
  assert.match(js, /const parts = editor \? cardParts\(win, metrics\) : null;/, 'the art frame is carved out of the real card');
  assert.match(js, /const frame = parts \? \{ w: parts\.art\.w, h: parts\.art\.h \}/, 'artFit is given the art frame, never the whole card');
  assert.match(js, /class="cardart__plate"/, 'the nameplate is drawn in the preview');
  assert.match(js, /<\$\{NameCardLayer\} card=\$\{nameCard\}/, 'the preview shows the player\'s own name card');
  assert.match(js, /class="cardart__stripbar"/);
  assert.match(js, /const art = cardParts\(card, metricsRef\.current\)\.art;/, 'dragging maps to the art frame');
});
