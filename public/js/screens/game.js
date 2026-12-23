import { AiTakeoverPanel } from '../ui/aiTakeover.js';
// Game screen — every in-match screen, dispatched by m.public.phase (DESIGN §10):
//   INFO_CHECK → Briefing (screens/briefing.js), BAND_DRAFT → Band draft (screens/bandDraft.js),
//   RESULT / m.result → the settlement flow (screens/settle.js), everything else → MatchScreen below.
//
// MatchScreen = full-screen field view (render engine per DESIGN §9, DOM fallback when it can't load)
// with the DOM HUD layered on top: top bar, bond strip + popup, team panel (click = g.watch), effects,
// shop bar (prep), merge-reward and 机变 overlays, detail panel, enemy / match-info drawer, combat HUD
// (DP, "作战结束，等待队友完成作战" + teammates' progress, observing pill, 联防 / 最终攻势 ‹ › camera halves),
// phase banners — the round plate at 回合开始 and the 联防 plate (ui/matchPopups.js) —, the round's result box at SETTLE (官方「作战结束」 + 「全员无伤！」 / 「生命值减少 −N」 and the BATTLEOVER sound;
// GitHub #235, PR #112), ticker, emote wheel + bubbles,
// settings, exit flow. Drag & drop from the view: pieceDrop on a board tile (also the piece's own tile) opens the
// direction wheel (ui/facingWheel.js, research 09 §1.2) and its release sends g.move {uid, to, dir} (g.art {…, dir}
// for 画卷); pieceDrop on a bench slot → g.move; items → g.equip (confirm when replacing) / g.art. Equipment
// released over an operator's sprite equips that operator even when the tile under the pointer is the one behind
// it; a refused drop toasts the reason (gameLogic dropFailureReason / canPlace). Tapping an own piece selects it:
// its underframe (ui/underframe.js: 撤退 / 出售 +N / 销毁), its rotated range tiles and its detail card; right-click /
// long-press opens the detail card only. There is no drag-to-sell. The own board is drawn and checked with the
// player's stage overrides (terrain 机变 cards: gameLogic stageOverrides / effectiveStage); in a boss round's prep the
// legality reads the player's half of the boss field (gameLogic deployFieldOf, user playtest #5 item 7).
// Shortcuts: R refresh, F freeze, D level-up, Space ready, Esc closes the topmost popup.
// The UI never mutates match state locally; it re-renders from m.public / m.private / m.field pushes.
// Official versions (DESIGN §35.23): a match of another version waits (正在载入模拟数据…) until the page shows that
// version's checked data (content.js — a spectator joining a running match, a reload or a resume would otherwise draw
// the frames with the lobby's data, whose chess ids name other operators); the settlement screen shows the room's
// version vote (ui/versionVote.js), so a doctor still reading the result can vote.
// Client-side combat (DESIGN §14, m.public.combatMode 'client'): battles are simulated in this browser by
// battle/runner.js, which publishes the battle's field meta into store.match.field and feeds the view the same b.snap /
// b.ev frames the server used to stream. Observing follows research 09 §3.1 (battle/observe.js): no looking elsewhere
// while the own normal battle runs; afterwards a teammate row → 前往查看 → a local replica, 返回战场 goes back; in
// 联防 / 最终攻势 the ‹ › pill switches the camera between the field's halves and 全景.
// Enemy preview pen (research 09 §2 / §6.2 item 3): in 休整期 the next round's enemies stand in the pen at the top right
// of the prep view (render/app.js: the prep camera shows it, the battle cameras do not — the maintainer's decision of
// 2026-10-15); the right HUD 🔍▶▶ pans the camera to the pen (view.setCamera('pen')); the left button turns into 🔍◀◀
// and returns to the camera in use before (the grey right button, Esc or any camera change of the game flow return
// too). The shop bar folds away while the pen is shown and comes back as it was. Tapping an enemy in the pen (view
// pieceClick with `enemyKey` / a `preview` enemy unit) opens its detail card; the old enemy list lives on as the 敌方情报
// tab of the 本局信息 dialog (left 🔍).
// Every camera request of this screen goes through setCam (it remembers the camera the pen returns to);
// `.gm[data-camera]` mirrors the current camera kind (E2E / styling). Folding the shop bar (收起) on the own prep board
// flies the camera to the official shop-collapsed framing and unfolding back to the shop camera (public issue #5:
// gameLogic prepCameraFor / foldCamera — never over the pen, a teammate's board or a battle; deferred while a piece is
// dragged or its direction is chosen). A deploy is the other way round (GitHub #602, PR #646 by @Euqorab): picking up a
// piece on the own prep board, and a legal drop's direction wheel, fold the shop bar for as long as they last and zoom
// to that framing at once (gameLogic deployFoldsShop) while 设置「部署时收起商店」 is on (the default). Off, the pickup
// changes neither the shop's fold nor the camera. Turning it off mid-drag gives both back on that frame
// (gameLogic deployZoomStep / prepDeployCamera). Opening 敌方情报 while the piece is still held does not spend
// that frame: the zoom stays owed until the pen closes (deployZoomRemember). [ASSUMED] The player's own fold
// state comes back after. The fold flights take FOLD_CAMERA_MS (render/app/tune.js), not the generic camera flight.
// Equipment dropped on an operator whose two slots are used opens the equip-replace dialog (ui/equipReplace.js): the
// player picks the equipped item to destroy → g.equip {itemUid, targetUid, replaceUid}; 取消 sends nothing. 销毁 is only
// offered for loose items (equipped ones are locked, ui/facing.js itemDestroyable).
// Solo battles (ui/matchStatus.js pauseAvailable): the top bar's pause button / Space send g.pause {on}; m.public.paused
// shows the paused overlay (继续作战 / 放弃模拟) and freezes the HUD clocks. Boss rounds: the top bar shows the level's
// 120 s countdown and the red DOT overtime warning (m.public.overtimeAt).
// User playtest #3: the own LP drops live while the own battle's enemies enter the blue gate (item 2: the runner's
// state().leaks → ui/hud.js liveLp → top bar + own team row; teammates' rows from m.public players[].pendingLp; in 联防 a
// leaker's enemies still standing — runner state().uniteLeft / m.public players[].uniteLeft, the ×N tag — user
// playtest #6 item 7); while the temp overflow row (临时整备区) holds pieces it is framed and labelled on the board
// (ui/underframe.js TempRowNotice) and 准备就绪 / Space say why they are refused (item 3).
// User playtest #4: the detail card shows live stats (item 7) — in battle the local sim's unit (battle/runner.js
// unitStats), in prep an own board unit's start-of-battle stats (g.unitStats → m.unitStats); 机变 cards take two taps
// (item 2, ui/choiceOverlay.js).
// Merges (user playtest #6 follow-up, PRTS 卫戍协议/帮助 "若消耗已部署至作战区的干员，则发送至作战区对应位置"): a shop /
// reward card armed for a purchase that completes a merge lights, in gold, the board tile its elite will take (the
// deployed copy that deploys first, gameLogic.mergeTarget — none when no copy is deployed: the elite goes to the hand);
// the elite then appears there with the promotion cue (render/app.js setPrep → fx.promote).
// Round start (PR #416 by @Cromemadnd; the maintainer's confirmation from official play, 2026-10-13): in 回合开始 the own
// board's pieces replay their Start clip and landing sound one after another in deployment order, once per round and on
// the own board only (gameLogic roundStartReplay → render/app.js replayDeploys); a purchase and a move onto or across the
// board play it too ([ASSUMED], the PR author's account: render/app.js setPrep).
// The bond strip, its popup and a unit card's bond chips follow the player on screen (DESIGN §20.15, ui/watchBonds.js):
// a scouted / watched / auto-observed teammate's field → that teammate's bonds (m.public players[].bonds, tagged
// "👁 name"); 联防 / 最终攻势 → the player on the ‹ › half (全景: yours when you fight there, else the teammate picked
// with 前往查看 — `watchWho` — or the field's first player, never the viewer's own); in battle with the live layers of
// the battle on screen (battle/runner.js state().bondLayers). Picking a teammate on such a field (a 联防 leaker, an
// eliminated spectator) frames their half and keeps the ‹ › pill (with 返回战场); an open bond popup closes when the
// strip changes hands.
// Spectator seats (community report #26, a remake feature): a spectator has no m.private and plays like an ELIMINATED
// player — no shop, no ready, no emotes (▸ [ASSUMED] off), the server auto-observes the first field of every battle, a
// team row → 前往查看 any player; in 休整期 / 机变 / round start it is shown the first player's board by itself (once per
// phase). Its pill reads 观战中, never "你已被淘汰"; its exit only leaves the seat (ui/matchChrome.js ExitModal).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from '../../vendor/hooks.module.js';
import { PHASE, GEO, benchSizeOf, tempSlotsOf } from '../../../shared/constants.js';
// 炸惊的「重抽」键只在协议真的存在时才亮（C2S 是 shared/protocol.js 的唯一真源：engine-core 的 T5 一落地，
// 按钮自己出现，不需要再改客户端；没落地时它根本不画，而不是画一个点了被 BAD_MSG 拒的按钮）。
import { C2S } from '../../../shared/protocol.js';
import { EROSION_ENDLESS } from '../../../shared/annihilation-constants.js';
// 决斗模拟的房间判据：与 server/duelx/index.js 同一份（shared/duelxMode.js），客户端只读它决定底栏要不要变成
// 两段（`ShopBar` 的 `duel` prop）。它给假时 `.duelx-*` 一个节点都不挂（回退开关唯一）。
import { isDuelRoom } from '../../../shared/duelxMode.js';
import { ruleOption } from '../../../shared/plugins/rules.js';
import { html, Spinner, PhaseBanner, ResultDialog, Icon, Button, confirmDialog, closeAllDialogs, useTicker } from '../ui/components.js';
import { useGameData, GIcon } from '../ui/gameComponents.js';
import { useFieldView } from '../ui/fieldHost.js';
import { TopBar, ModeToolsButton, JibianHudButton, RelicHudButton, liveLp, ownLeaks, uniteRemaining, tempInfo, tempReadyReason } from '../ui/hud.js';
import { BondStrip, BondPopup } from '../ui/bondStrip.js';
import { TeamPanel } from '../ui/teamPanel.js';
import { PackRailSlot, packOfMode } from '../ui/packRail.js';
// 多人房局内 HUD（8 / 12 人）: 顶部状态条 + 队伍芯片 + 联防条 + 我方 4 人血条。只有 m.public.maxSeats > 4 时才渲染
import { MultiHud, isMultiRoom } from '../ui/multiHud.js';
import { ShopBar } from '../ui/shopBar.js';
// 决斗模拟的独立底栏（插件式界面，ui/duelx）：只在 `isDuelRoom(room)` 为真时代替 `ShopBar` 渲染，
// 自己 mount/unmount 到 `.gm__hud` 的底带；官方房的 DOM 与它无关（零 `.duelx-*`）。
import { DuelxRoot } from '../ui/duelx/index.js';
import { formatDuelEffect } from '../ui/duelx/effectText.js';
import { paymentChoices, paymentArgs } from '../ui/duelx/payments.js';
import { branchesOf, branchChoices } from '../ui/duelx/branches.js';
import { deckOp, deckPlan, deckSelection, deckTiles } from '../ui/duelx/deckChoice.js';
import { DuelDeckPicker } from '../ui/duelx/deckPicker.js';
import { activationSource, boardTargetsForZone, liveEffect, sameSource, zoneCurrent, zoneTargets } from '../ui/duelx/zoneSource.js';
import { ZONE_REASONS } from '../ui/duelx/duelxBar.js';
import { cardOf, fieldColor } from '../ui/duelx/deckCards.js';

// ---- 决斗模拟 M5#12：`g.activate` 多参选靶状态机（模块级；一局一个房间界面，PREP 结束时清空）-----------------
// 只收参数、只发一条意图：选靶期间不碰任何其它状态（不选中、不拖动、不弹详情）。
/** @type {{ active: null | { uid: number, ef: any, step: string, discardUids: number[], sacrificeUids: number[], targetUid: number|null, row?: number, col?: number } }} */
const duelAim = { active: null };

/** 这条元组要先收哪一步？没有需要选参的返回 null。 */
export function duelAimStep(ef) {
  if (!ef) return null;
  const cost = ef.cost || {};
  if (cost.discard > 0) return 'discard';
  if (cost.sacrifice > 0) return 'sacrifice';
  const kind = ef.op && ef.op.kind;
  if (kind === 'bounceHand' || kind === 'yanReplace') return 'target';
  if (kind === 'revive') return 'grave';
  if (kind === 'deploySelf' || kind === 'summon') return 'tile';
  return null;
}

/**
 * 当前真正还没收完的那一步（M5#14）：每收一枚就重算，收完即推进（discard → sacrifice → target → grave → tile）。
 * @param {any} a the aim state
 * @returns {string|null}
 */
export function duelAimNextStep(a) {
  if (!a) return null;
  const cost = a.ef.cost || {};
  if (cost.discard > 0 && a.discardUids.length < cost.discard) return 'discard';
  if (cost.sacrifice > 0 && a.sacrificeUids.length < cost.sacrifice) return 'sacrifice';
  const kind = (a.ef.op || {}).kind;
  if (a.ef.zone) {
    if (['freezeSelected', 'attachMaterial', 'recover'].includes(kind) && a.graveIdx == null) return 'grave';
    if ((kind === 'attachMaterial' || kind === 'bounceDeck' || (kind === 'boostZone' && a.ef.op.nativeAlchemist))
      && a.targetUid == null) return 'target';
  }
  if (['bounceHand', 'yanReplace'].includes(kind) && !Number.isInteger(a.targetUid)) return 'target';
  if (a.ef.yanChoices?.length > 1 && !a.yanUids
    && (a.ef.op.key === 'yearEnd' || a.ef.op.paidTargets?.includes(a.targetUid))) return 'yan';
  if (a.branchIndex != null && kind === 'summonHand') return Number.isInteger(a.sourceUid) ? 'tile' : 'source';
  if (a.branchIndex != null && kind === 'recover' && !Number.isInteger(a.graveIdx)) return 'grave';
  if (kind === 'revive' && !Number.isInteger(a.graveIdx)) return 'grave';
  if (kind === 'deploySelf' || kind === 'summon' || kind === 'revive') return 'tile';
  return null;
}

/** 收齐了吗？收齐就派发并清空。 */
function duelAimTry(api) {
  const a = duelAim.active;
  if (!a) return;
  const next = duelAimNextStep(a);
  if (next && (next !== 'tile' || !Number.isInteger(a.row) || !Number.isInteger(a.col))) return;
  if (a.ef.zone && !api.validZone(a)) {
    api.refuse(t('候选已变化，请重新选择'));
    duelAimCancel(api);
    return;
  }
  if (a.branchIndex != null) {
    const choice = api.branches(a)[a.branchIndex];
    if (!choice || choice.why || (a.sourceUid != null && !choice.sources.some((p) => p.uid === a.sourceUid))
      || (a.graveIdx != null && !choice.rows.some((p) => p.idx === a.graveIdx && p.id === a.graveId))
      || a.discardUids.some((uid) => api.pieceAt(uid)?.area !== 'hand')
      || a.sacrificeUids.some((uid) => api.pieceAt(uid)?.area !== 'board')
      || (a.targetUid != null && api.pieceAt(a.targetUid)?.area !== 'board')) {
      api.refuse(choice?.why || t('当前无法发动'));
      duelAimCancel(api);
      return;
    }
  }
  if (a.payment && !api.validPayment(a)) {
    api.refuse(t('代价已变化，请重新选择'));
    duelAimCancel(api);
    return;
  }
  const msg = { ...activationSource(a.ef, a.uid), effectId: a.ef.id, ...a.payment };
  if (a.branchIndex != null) msg.branchIndex = a.branchIndex;
  if (a.yanUids) msg.yanUids = a.yanUids;
  if (a.sourceUid != null) msg.sourceUid = a.sourceUid;
  if (a.discardUids.length) msg.discardUids = a.discardUids.slice();
  if (a.sacrificeUids.length) msg.sacrificeUids = a.sacrificeUids.slice();
  if (a.ef.op.kind === 'attachMaterial') msg.hostUid = a.targetUid;
  else if (Number.isInteger(a.targetUid)) msg.targetUid = a.targetUid;
  if (a.ef.op.kind === 'freezeSelected') msg.targetZoneIdx = a.graveIdx;
  else if (Number.isInteger(a.graveIdx)) msg.graveIdx = a.graveIdx;
  if (Number.isInteger(a.row)) { msg.row = a.row; msg.col = a.col; msg.dir = 'RIGHT'; }
  duelAim.active = null;
  api.highlight?.(null);
  api.actions.activateDuel(msg);
  api.setDetail(null);
}

/** 当前步骤的提示语（含已收数量）。 */
function duelAimPrompt(a) {
  const cost = a.ef.cost || {};
  const kind = a.ef.op && a.ef.op.kind;
  if (cost.discard > 0 && a.discardUids.length < cost.discard) {
    return t('请选择要弃置的手牌 ({have}/{need})', { have: a.discardUids.length, need: cost.discard });
  }
  if (cost.sacrifice > 0 && a.sacrificeUids.length < cost.sacrifice) {
    return t('请选择要献祭的场上干员 ({have}/{need})', { have: a.sacrificeUids.length, need: cost.sacrifice });
  }
  if (kind === 'freezeSelected') return t('请选择要冻结的除外卡');
  if (kind === 'attachMaterial') return a.graveIdx == null ? t('请选择墓地共生素材') : t('请选择共生宿主');
  if (kind === 'boostZone') return t('请选择场上的原生炼金师');
  if (kind === 'bounceDeck') return t('请选择场上干员');
  if (kind === 'yanReplace') return t('炎接替：选择同阶或低1阶的不同名炎干员');
  if (kind === 'bounceHand' && !Number.isInteger(a.targetUid)) return t('请选择要弹回的场上干员');
  if (kind === 'summonHand') return a.sourceUid == null ? t('请选择要特召的手牌干员') : t('请选择落点位置');
  if (kind === 'recover') return t('请选择要回收的卡牌');
  if (kind === 'revive' && !Number.isInteger(a.graveIdx)) return t('请选择要苏生的墓地干员');
  if (kind === 'deploySelf' || kind === 'summon' || kind === 'revive') return t('请选择落点位置');
  return '';
}

function DuelTargetLine({ view, uid, tiles }) {
  const ref = useRef(null);
  useEffect(() => {
    const path = ref.current;
    if (!path) return;
    const hud = path.closest('.gm__hud');
    const source = hud ? [...hud.querySelectorAll('.duelx-inhand')].find((el) => el.dataset.uid === String(uid)) : null;
    if (!hud || !source || !view?.tileScreen || !tiles?.length) {
      path.removeAttribute('d');
      return;
    }
    function paint(event) {
      const box = hud.getBoundingClientRect();
      const start = source.getBoundingClientRect();
      const points = tiles.map(([r, c]) => view.tileScreen(r, c)).filter(Boolean);
      const goal = event ? points.find((p) => Math.hypot(event.clientX - p.x, event.clientY - p.y) <= p.s * .78) : null;
      const end = goal || (points.length === 1 ? points[0] : null);
      if (!end || !start.width) return path.removeAttribute('d');
      const x = start.left + start.width / 2 - box.left;
      const y = start.top - box.top;
      path.setAttribute('d', `M${x} ${y} Q${x} ${end.y - box.top} ${end.x - box.left} ${end.y - box.top}`);
    }
    paint(null);
    window.addEventListener('pointermove', paint);
    window.addEventListener('resize', paint);
    return () => {
      window.removeEventListener('pointermove', paint);
      window.removeEventListener('resize', paint);
    };
  }, [view, uid, tiles]);
  return html`<svg class="duelx-target-line" aria-hidden="true">
    <defs><marker id="duel-tip" markerWidth="7" markerHeight="6" refX="6" refY="3" orient="auto">
      <path d="M0 0 L6 3 L0 6Z" fill="currentColor" />
    </marker></defs>
    <path ref=${ref} stroke="currentColor" stroke-width="3" fill="none" stroke-dasharray="7 5" marker-end="url(#duel-tip)" />
  </svg>`;
}

function DuelPaymentPicker({ aim, api, priv }) {
  const [index, setIndex] = useState(null);
  const [ids, setIds] = useState([]);
  const { ef, piece } = aim;
  const pool = duelPool();
  const choices = paymentChoices(ef, priv, pool?.items);
  const current = choices[index];
  const args = paymentArgs(choices, index, ids);
  return html`<div class="duelx-payment" role="group" aria-label=${t('选择发动代价')} data-testid="duel-payment">
    <strong>${pool?.chess?.[piece.id]?.name} · ${t('选择发动代价')} · ${formatDuelEffect({ cost: ef.cost }).costText}</strong>
    <div class="duelx-payment__row">
      ${choices.map(({ cost, available, required, enabled }, i) => html`
        <button type="button" disabled=${!enabled} aria-pressed=${i === index ? 'true' : 'false'}
          onClick=${() => { setIndex(i); setIds([]); }}>
          ${formatDuelEffect({ cost }).costText} · ${t('可用 {n}', { n: available })} / ${required}
        </button>`)}
    </div>
    ${current?.cost.sendEquip && html`<div class="duelx-payment__row">
      ${current.candidates.map(({ uid, name, host, slot }) => {
        const picked = ids.includes(uid);
        return html`<button type="button" key=${uid} aria-pressed=${picked ? 'true' : 'false'}
          disabled=${!picked && ids.length >= current.required}
          onClick=${() => setIds(picked ? ids.filter((id) => id !== uid) : [...ids, uid])}>
          ${host ? (pool.chess[host.id]?.name || '') + ' (' + (host.row + 1) + ', ' + (host.col + 1) + ')' : t('手牌')} #${slot} · ${name}
        </button>`;
      })}
    </div>`}
    <div class="duelx-payment__row">
      <button type="button" onClick=${() => duelAimCancel(api)}>${t('取消')}</button>
      <button type="button" disabled=${!args} onClick=${() => {
        if (args && duelAim.active === aim) duelAimStart(piece, ef, api, args);
      }}>${duelAimStep(ef) === 'tile' ? t('选择落点') : duelAimStep(ef) ? t('下一步') : t('确认发动')}${current?.cost.sendEquip ? ' (' + ids.length + '/' + current.required + ')' : ''}</button>
    </div>
  </div>`;
}

// 选择效果只改变本地选择。确认时再次按来源、效果 ID 和分支编号读取最新私有帧。
export function duelEffectChoices(aim, api) {
  const effects = aim.step === 'branch' ? [aim.ef] : api.effects(aim.piece);
  return effects.flatMap((ef, i) => {
    const choices = branchesOf(ef)?.length && ef.usable
      ? api.branches({ piece: aim.piece, ef })
      : [{ selected: ef, index: null, why: ef.usable ? null : ef.why || t('当前无法发动') }];
    return choices.map((choice) => ({
      ...choice, key: ef.id + ':' + (choice.index ?? ''),
      number: choice.index == null ? String.fromCodePoint(0x2460 + i)
        : (effects.length > 1 ? String.fromCodePoint(0x2460 + i) + ' ' : '') + String.fromCharCode(65 + choice.index),
    }));
  });
}

export function duelEffectOpen(piece, api) {
  if (duelAim.active || !api.effects(piece).some((ef) => ef.usable)) return false;
  duelAim.active = { step: 'effect', piece };
  api.setDetail(null);
  api.setBanner(duelAim.active);
  return true;
}

export function duelEffectConfirm(aim, key, api) {
  if (!aim || duelAim.active !== aim || !['effect', 'branch'].includes(aim.step)) return false;
  const choice = duelEffectChoices(aim, api).find((c) => c.key === key);
  if (!choice || choice.why) {
    api.refuse(choice?.why || t('候选已变化，请重新选择'));
    return false;
  }
  const { piece } = aim;
  const { selected: ef, index } = choice;
  if (!duelAimStart(piece, ef, api, null, index)) {
    api.actions.activateDuel({ ...activationSource(ef, piece.uid), effectId: ef.id });
  }
  return true;
}

function DuelNormalPicker({ aim, api }) {
  const [state, set] = useState({});
  const { choiceId, tile, note, order = [] } = state;
  const choices = api.effects(aim.piece).find((e) => e.id === aim.ef.id && e.usable)?.normalChoices ?? [];
  const v = choices.find((x) => x.choiceId === choiceId);
  const name = (id) => duelPool()?.chess?.[id]?.name || duelPool()?.items?.[id]?.name || '—';
  const needNote = v?.notes && tile;
  const locations = needNote ? v.notes.filter((t) => t.row !== tile.row || t.col !== tile.col) : v?.tiles;
  const ready = v && (!v.tiles || tile) && (!v.notes || note) && (!v.orderIds || order.length === v.orderIds.length);
  const submit = () => {
    if (!ready || duelAim.active !== aim) return;
    duelAimCancel(api);
    api.actions.activateDuel({ ...activationSource(aim.ef, aim.piece.uid), effectId: aim.ef.id, choiceId, ...tile,
      ...(note ? { tiles: [note] } : {}), ...(v.orderIds ? { order } : {}) });
  };
  const label = (x) => [
    x.noteIndex != null ? '♪' + (x.noteIndex + 1) + (x.other != null ? ' + ♪' + (x.other + 1) : '') : '',
    x.index != null ? '#' + (x.index + 1) : '',
    ...x.targets.map((p) => name(p.id) + (Number.isInteger(p.uid) ? ' #' + p.uid : '')),
    x.draw ? t('追加抽牌') : '', x.tiles ? t('选择落点') : '',
    x.fields?.map((f) => data.lookup('bonds', f)?.name || duelPool()?.bonds?.[f]?.name).join(' · '),
    x.orderIds?.map(name).join(' · '), x.top?.map(name).join(' · '),
  ].filter(Boolean).join(' → ') || name(aim.piece.id);
  return html`<div class="duelx-payment duelx-branches duelx-normal" role="group" data-testid="duel-normal">
    <strong class="duelx-source"><span>${name(aim.piece.id)}<small>${needNote ? t('召唤衍生物') : locations ? t('选择落点')
      : v?.bottomOrder ? t('按放回牌组底部的顺序选择') : v?.orderIds ? t('按顺序点击，先选的在牌顶') : t('选择效果')}</small></span></strong>
    <div class="duelx-effects__options">
      ${!v ? choices.map((x) => html`<button type="button" key=${x.choiceId} onClick=${() => set({ choiceId: x.choiceId })}>${label(x)}</button>`)
        : html`<b>${label(v)}</b>`}
      ${locations?.map((pos) => html`<button type="button" aria-pressed=${(needNote ? note : tile)?.row === pos.row && (needNote ? note : tile)?.col === pos.col}
        onClick=${() => set(needNote ? { ...state, note: pos } : { choiceId, tile: pos })}>(${pos.row}, ${pos.col})</button>`)}
      ${v?.orderIds?.map((id, i) => html`<button type="button" aria-pressed=${order.includes(i)}
        onClick=${() => set({ choiceId, order: order.includes(i) ? order.filter((k) => k !== i) : [...order, i] })}>
        ${order.includes(i) ? '#' + (order.indexOf(i) + 1) : '—'} · ${name(id)}</button>`)}
    </div>
    <div class="duelx-effects__actions">
      <button type="button" onClick=${() => duelAimCancel(api)}>${t('取消')}</button>
      ${v && html`<button type="button" onClick=${() => set({})}>${t('返回')}</button>`}
      <button type="button" disabled=${!ready} onClick=${submit}>${t('确认发动')}</button>
    </div>
  </div>`;
}

function DuelEffectPicker({ aim, api }) {
  const [picked, setPicked] = useState(null);
  const choices = duelEffectChoices(aim, api);
  const face = cardOf(aim.piece);
  const ready = choices.some((c) => c.key === picked && !c.why);
  return html`<div class="duelx-payment duelx-branches" role="group" aria-label=${t('选择效果')} data-testid="duel-effects">
    <strong class="duelx-source">
      ${face?.art ? html`<img src=${face.art} alt="" />` : html`<i aria-hidden="true">${face?.name?.[0]}</i>`}
      <span>${face?.name}<small>${t('选择效果')}</small></span>
    </strong>
    <div class="duelx-effects__options">
      ${choices.map(({ key, number, selected, why, pending }) => {
        const fx = formatDuelEffect(selected);
        return html`<button type="button" key=${key} disabled=${!!why} aria-pressed=${picked === key && !why ? 'true' : 'false'}
          onClick=${() => setPicked(key)}>
          <b><i class="duelx-option-id">${number}</i>${fx.title}</b>
          <span>${[fx.costText || t('无需代价'), fx.cond].filter(Boolean).join(' · ')}</span>
          <span>${why || (pending ? t('需服务端确认') : picked === key ? t('已选择') : t('可用'))}</span>
        </button>`;
      })}
      ${!choices.length && html`<span>${t('当前无法发动')}</span>`}
    </div>
    <div class="duelx-effects__actions">
      <button type="button" onClick=${() => duelAimCancel(api)}>${t('取消')}</button>
      <button type="button" disabled=${!ready} onClick=${() => duelEffectConfirm(aim, picked, api)}>${choices.some((c) => c.selected?.op?.kind === 'setTrap') ? t('盖放') : t('发动')}</button>
    </div>
  </div>`;
}

export function duelAimChooseBranch(index, api) {
  const a = duelAim.active;
  if (a?.step !== 'branch' || !Number.isInteger(index)) return false;
  const choice = api.branches(a)[index];
  if (!choice || choice.why) {
    api.refuse(choice?.why || t('当前无法发动'));
    return false;
  }
  return duelAimStart(a.piece, choice.selected, api, null, index);
}

function aimGraveRows(a, api) {
  if (a.ef.zone) {
    a.graveChoices = api.zoneRows(a);
    return a.graveChoices;
  }
  if (a.branchIndex != null) {
    const rows = api.branches(a)[a.branchIndex]?.rows || [];
    a.graveChoices = rows;
    return rows;
  }
  return duelGraveCandidates(api.graveEntries?.(), a.ef, api.gravePool?.(), api.chessRec);
}

function branchTiles(state, piece, cost, sacrificed) {
  if (!piece) return [];
  const { priv, placeCtx } = state;
  if (priv.deployCount - (cost?.sacrifice || 0) >= priv.deployCap) return [];
  const ctx = { ...placeCtx, getChess: (id) => duelPool()?.chess?.[id] || placeCtx.getChess(id) };
  const tiles = [];
  for (let r = GEO.FIELD.r0; r <= GEO.FIELD.r1; r++) {
    for (let c = GEO.FIELD.c0; c <= GEO.FIELD.c1; c++) {
      const occ = priv.board.find((p) => p.row === r && p.col === c);
      if (occ && !(sacrificed ? sacrificed.includes(occ.uid) : cost?.sacrifice && occ.kind === 'chess')) continue;
      if (tileAllows(ctx, piece, r, c)) tiles.push([r, c]);
    }
  }
  return tiles;
}

// Keep deck indices separate from grave payments and hand instance IDs.
export function duelAimConfirmDeck(aim, selection, api) {
  if (duelAim.active !== aim || aim.step !== 'deck') return false;
  aim.selection = selection;
  aim.placed = [];
  return advanceDeckAim(aim, api);
}

function advanceDeckAim(aim, api, tile = null) {
  const result = deckSelection(aim.plan, api.deckPlan(aim), aim.selection);
  const invalid = () => {
    api.refuse(t('候选已变化，请重新选择'));
    duelAimCancel(api);
    return true;
  };
  if (!result) return invalid();
  const { args, units } = result;
  const { placed, ef } = aim;
  if (placed.some(({ row, col }, i) => !units[i]?.positions.some(([r, c]) => r === row && c === col))) return invalid();
  if (tile) {
    const legal = deckTiles(units, placed);
    if (!legal.length) return invalid();
    if (!legal.some(([r, c]) => r === tile.row && c === tile.col)) {
      api.refuse(t('请选择高亮的合法位置'));
      api.highlight(legal);
      return true;
    }
    placed.push({ row: tile.row, col: tile.col });
  }
  if (placed.length < units.length) {
    const legal = deckTiles(units, placed);
    if (!legal.length) return invalid();
    aim.step = 'deckTile';
    api.highlight(legal);
    api.setBanner({ step: aim.step, text: t('请选择落点位置') + ' · ' + units[placed.length].name
      + ' (' + (placed.length + 1) + '/' + units.length + ')' });
    return true;
  }
  if (placed.length) {
    if (aim.plan.board) args.tiles = placed;
    else Object.assign(args, placed[0], { dir: 'RIGHT' });
  }
  const source = activationSource(ef, aim.uid);
  if (!source) return invalid();
  duelAimCancel(api);
  api.actions.activateDuel({ ...source, effectId: ef.id, ...args });
  return true;
}

/** 开始选靶（确认具体效果后收集参数）。 */
export function duelAimStart(piece, ef, api, payment = null, branchIndex = null) {
  duelAimCancel(api);
  if (ef?.zone && (!sameSource(ef, piece) || !api.validZone({ piece, ef }))) {
    api.refuse(t('当前无法发动'));
    return true;
  }
  if (ef?.op?.kind === 'normalSpell' || ef?.op?.kind === 'operatorCard') {
    if (!ef.usable || !ef.normalChoices?.length) {
      api.refuse(t('没有可选卡牌或合法落点'));
      return true;
    }
    duelAim.active = { piece, ef, step: 'normal' };
    api.setDetail(null);
    api.setBanner(duelAim.active);
    return true;
  }
  if (deckOp(ef)) {
    const aim = { uid: piece?.uid, piece, ef, step: 'deck' };
    const plan = api.deckPlan(aim);
    if (!plan) {
      api.refuse(t('没有可选卡牌或合法落点'));
      return true;
    }
    duelAim.active = { ...aim, plan };
    api.setDetail(null);
    api.setBanner(duelAim.active);
    return true;
  }
  const choose = branchIndex == null && branchesOf(ef)?.length;
  if (piece && (choose || (ef?.costOptions?.length && !payment))) {
    duelAim.active = { piece, uid: piece.uid, ef, step: choose ? 'branch' : 'payment' };
    api.setDetail(null);
    api.setBanner(duelAim.active);
    return true;
  }
  if (!piece) return false;
  const aim = { piece, uid: piece.uid, ef, payment, branchIndex, discardUids: [], sacrificeUids: [], targetUid: null, graveIdx: null };
  const step = duelAimNextStep(aim);
  if (!step && !ef.zone && !payment && branchIndex == null) return false;
  duelAim.active = { ...aim, step };
  if (!step) {
    duelAimTry(api);
    return true;
  }
  api.setDetail(null);
  const text = duelAimPrompt(duelAim.active);
  api.setBanner?.({ text, step });
  if (step === 'tile' || step === 'target') api.highlight?.(api.aimLegal?.(duelAim.active));
  if (step === 'grave') {
    const cands = aimGraveRows(duelAim.active, api);
    if (!cands.length) { api.refuse?.(ef.zone ? t('没有可选卡牌或合法落点') : t('墓地中没有可苏生的干员')); duelAimCancel(api); return true; }
    api.setGravePick?.(cands);
  }
  return true;
}

/** 点棋子：按当前步骤收集弃牌 / 献祭 / 目标。返回 true = 这次点击被选靶吃掉。 */
function bounceCandidate(a, piece, api) {
  if (piece?.kind !== 'chess' || a.sacrificeUids.includes(piece.uid)) return false;
  const op = a.ef.op;
  if (op.kind === 'yanReplace') return op.targets.includes(piece.uid);
  if (op.excludeSelf && piece.uid === a.uid) return false;
  const fields = op.fields ?? (op.field ? [op.field] : []);
  return !fields.length || fields.some((f) => api.pieceRecord?.(piece.uid)?.bonds?.includes(f));
}

export function duelAimPiece(e, api) {
  const a = duelAim.active;
  if (!a || !e || !Number.isInteger(e.uid)) return false;
  if (a.plan || a.step === 'yan' || a.step === 'payment' || a.step === 'branch' || a.step === 'effect' || a.step === 'normal') return true;
  const cost = a.ef.cost || {};
  if (cost.discard > 0 && a.discardUids.length < cost.discard) {
    if (e.uid === a.uid) { api.refuse(t('不能弃置发动者自身')); return true; }
    const loc = api.pieceAt(e.uid);
    if (!loc || loc.area !== 'hand') { api.refuse(t('请选择手牌')); return true; }
    if (loc.piece && loc.piece.duelFrozen === true) { api.refuse(t('该手牌已冻结')); return true; }
    if (a.discardUids.includes(e.uid)) return true;
    a.discardUids.push(e.uid);
  } else if (cost.sacrifice > 0 && a.sacrificeUids.length < cost.sacrifice) {
    if (e.uid === a.uid) { api.refuse(t('不能献祭发动者自身')); return true; }
    const loc = api.pieceAt(e.uid);
    if (!loc || loc.area !== 'board' || !loc.piece || loc.piece.kind !== 'chess') { api.refuse(t('请选择场上干员')); return true; }
    if (a.sacrificeUids.includes(e.uid)) return true;
    a.sacrificeUids.push(e.uid);
  } else if (a.step === 'source') {
    const choice = api.branches(a)[a.branchIndex];
    if (!choice || choice.why || !choice.sources.some((p) => p.uid === e.uid) || a.discardUids.includes(e.uid)) {
      api.refuse(choice?.why || t('请选择要特召的手牌干员'));
      return true;
    }
    a.sourceUid = e.uid;
  } else if (a.ef.zone && a.step === 'target') {
    if (!api.zoneBoard(a).some((p) => p.uid === e.uid)) {
      api.refuse(t('没有合法的场上目标'));
      return true;
    }
    a.targetUid = e.uid;
  } else if (['bounceHand', 'yanReplace'].includes(a.ef.op?.kind) && !Number.isInteger(a.targetUid)) {
    const loc = api.pieceAt(e.uid);
    if (!loc || loc.area !== 'board' || !loc.piece || loc.piece.kind !== 'chess') { api.refuse(t('请选择场上干员')); return true; }
    if (!bounceCandidate(a, loc.piece, api)) {
      api.refuse(a.sacrificeUids.includes(e.uid) || a.ef.op.excludeSelf && e.uid === a.uid
        ? t('没有合法的场上目标') : t('该干员不属于对应字段'));
      return true;
    }
    a.targetUid = e.uid;
  } else return false;
  duelAimTry(api);
  if (duelAim.active) {
    // 收下一枚就重算下一步：进入 tile 立刻接力点亮绿框（献祭 / 弃牌 + 落点 的复合卡）
    duelAim.active.step = duelAimNextStep(duelAim.active) || duelAim.active.step;
    const text = duelAimPrompt(duelAim.active);
    api.setBanner?.({ text, step: duelAim.active.step });
    if (duelAim.active.step === 'tile') api.highlight?.(api.aimLegal?.(duelAim.active));
    if (a.step === 'target') api.highlight?.(api.aimLegal?.(a));
    if (duelAim.active.step === 'grave') {
      const cands = aimGraveRows(duelAim.active, api);
      if (!cands.length) { api.refuse?.(t('墓地中没有可苏生的干员')); duelAimCancel(api); return true; }
      api.setGravePick?.(cands);
    }
  } else api.setBanner?.(null);
  return true;
}

/** 墓地候选（M5#14）：同字段、未苏生的干员行，保留 `entries` 的原始下标作为 `graveIdx`。 */
export function duelGraveCandidates(entries, ef, pool, fallback) {
  const field = ef && ef.op ? ef.op.field : null;
  const out = [];
  (Array.isArray(entries) ? entries : []).forEach((e, idx) => {
    if (!e || e.kind !== 'chess' || e.revived) return;
    const rec = (pool && pool.chess ? pool.chess[e.id] : null) || (fallback ? fallback(e.id) : null);
    if (field && !(Array.isArray(rec?.bonds) && rec.bonds.includes(field))) return;
    out.push({ idx, id: e.id, reason: e.reason || '', round: e.round || 0, bonds: rec?.bonds || [] });
  });
  return out;
}

/** 选中一张墓地候选：写入 graveIdx 并推进到落点步（点亮绿框）。 */
export function duelAimChooseGrave(idx, api) {
  const a = duelAim.active;
  if (a?.step !== 'grave' || !Number.isInteger(idx)) return false;
  a.zoneTarget = a.graveChoices?.find((p) => p.idx === idx);
  a.graveId = a.zoneTarget?.id;
  if ((a.ef.zone || a.branchIndex != null) && !a.graveId) {
    api.refuse(t('墓地没有合法目标'));
    duelAimCancel(api);
    return true;
  }
  a.graveIdx = idx;
  api.setGravePick?.(null);
  if (['recover', 'freezeSelected'].includes(a.ef.op.kind)) {
    duelAimTry(api);
    api.setBanner?.(null);
    return true;
  }
  a.step = duelAimNextStep(a) || 'tile';
  const text = duelAimPrompt(a);
  api.setBanner?.({ text, step: a.step });
  if (a.step === 'tile' || a.step === 'target') api.highlight?.(api.aimLegal?.(a));
  return true;
}

/** 点格子：deploySelf / summon / revive 的落点。返回 true = 这次点击被选靶吃掉。 */
export function duelAimTile(tile, api) {
  const a = duelAim.active;
  if (!a || !tile) return false;
  if (a.plan) return a.step === 'deckTile' ? advanceDeckAim(a, api, tile) : true;
  if (a.step === 'yan' || a.step === 'payment' || a.step === 'branch' || a.step === 'effect' || a.step === 'normal') return true;
  const kind = a.ef.op && a.ef.op.kind;
  if (a.step === 'source') return true;
  if (kind !== 'deploySelf' && kind !== 'summon' && kind !== 'summonHand' && kind !== 'revive') return false;
  const cost = a.ef.cost || {};
  // 步骤守序（M5#13）：弃牌 / 献祭 / 目标还没收齐时，点空地不写入坐标
  if (cost.discard > 0 && a.discardUids.length < cost.discard) return true;
  if (cost.sacrifice > 0 && a.sacrificeUids.length < cost.sacrifice) return true;
  if (['bounceHand', 'yanReplace'].includes(kind) && !Number.isInteger(a.targetUid)) return true;
  if (kind === 'revive' && !Number.isInteger(a.graveIdx)) return true;
  const legal = api.aimLegal?.(a) || [];
  if (!legal.some(([r, c]) => r === tile.row && c === tile.col)) {
    api.refuse(t('请选择高亮的合法位置'));
    return true; // 留在选格步骤，不退出
  }
  a.row = tile.row;
  a.col = tile.col;
  duelAimTry(api);
  if (!duelAim.active) api.setBanner?.(null);
  return true;
}

/** Esc / 取消：退出选靶。 */
export function duelAimCancel(api = null) {
  if (!duelAim.active) return false;
  duelAim.active = null;
  api?.setBanner?.(null);
  api?.highlight?.(null);
  api?.setGravePick?.(null);
  return true;
}

/** 是否正在选靶（Esc 链与「点空地」的判定用）。 */
export function duelAimActive() { return !!duelAim.active; }

// S2 动作坞的动作集：纯函数（无 DOM、不发意图）。渲染与派发读同一份结果（ui/duelx/actions.js 文件头）。
import { canDuelSummon, dockActions } from '../ui/duelx/actions.js';
// S4：决斗房的棋子 id 是合并池的 `pN:` 前缀（data/duelx/），浏览器 data/ 里没有这些记录 —— 详情卡读同一份池子
// （底栏挂载时已按需拉过一次：deckCards.js 的 ensureDuelPool）。官方房 `duelPool()` 不参与（pool 传 null）。
import { duelPool } from '../ui/duelx/deckCards.js';
// 商店材质层（task-9 阶段 2 的 `canvasShop.js` / `ShopMaterialLayer`）**已按 UI 移植 B 阶段正式删除**（Lead 2026-12-06 同意）：
// 那块 canvas 实测落在 `.shopbar` 之外、父节点 `.gm__hud`、rect 全屏 [0,0,1388,704]，被 `.shopbar__row` 的不透明底盖住
// = 业主说的「卡面灰块」（QA 巡检 I-5 / SPEC E6·E7）。原版 closure 是 CSS 贴图（卡面挂 `.scard__bg`、描边挂 `.scard::before`），
// 不走 canvas —— 见 public/css/screens/regulation-theme.css 的商店段。
import { loadVersionAssetDir } from '../ui/assetSource.js';
// closure 商店右下「房间」（bg_open + 方块墙 + 可露希尔 Spine 立绘；closure 专属）。
import { ClosureShopRoom } from '../ui/closureShopRoom.js';
import { selectedBondTimers } from '../ui/bondTimers.js';
import { DetailPanel, resolveDetail } from '../ui/detailPanel.js';
import { RewardOverlay } from '../ui/rewardOverlay.js';
import { FinalAssaultPlate, HiddenCorePlate, EndPlate, preloadBossPlateArt, bossPlateArtReady, finalPlateRows, endPlateOf } from '../ui/bossPlates.js';
import { DownedPlate, downedDue, preloadDownedArt, downedArtReady } from '../ui/downedPlate.js';
import { OfferOverlay, offerBlocksPrep } from '../ui/offerOverlay.js';
import { ChoiceOverlay, spMarks } from '../ui/choiceOverlay.js';
// 湮灭模拟 · 藏品 (the 1-of-3 draft overlay, its codex and the 增益藏品 slot machine; server/match/relics.js)
import { RelicOverlay, RelicCodex, RelicCodexButton, PositiveSlotOverlay, normalizeRelicDraft } from '../ui/relics.js';
// 炸惊模拟 · 惊变 (ZHAJING): the 惊变 draft (an SP_DRAFT of family 'jibian'), the 敌方惊变 reveal and the panel itself
  // (ui/jibian.js). 已选惊变自 2026-10-29 起由左下角那颗「惊变」独立键打开（ui/hud.js JibianHudButton → 这里直接挂
  // JibianPanel 单层三页签：已选惊变 / 敌方惊变 / 惊变羁绊；没有外层页签，也没有「惊变一览」那一页）。
  import { JibianOverlay, JibianPanel, EnemyJibianReveal, jibianFromEffects, isJibianRef } from '../ui/jibian.js';
  // 超限模拟 · 词条三选一（业主 2026-10-31）：与惊变同一个 SP_DRAFT 槽位、同一套 .zjov/.zjcard 版式，
  // 只是卡面换成词条（名 / 编号 / 效果 / 风味 / 图标占位 + 未实装角标）。
  // 同一个文件里还有局内「已选词条」面板（照抄炸惊「已选惊变」的按钮 + 面板，只在超限局挂）。
  import { OverlimitRelicOverlay, OverlimitRelicPanel, overlimitRelicsOf } from '../ui/overlimitRelics.js';
// 炸惊模拟 · 锻造器（业主 2026-10-14；engine-core T11）：只在 `m.private.forge` 存在时画（= 炸惊房）。
// 2026-10-29 第二次改版：数量与击杀进了顶栏的胶囊（ui/hud.js ModeToolsButton），点开 = 抉择弹窗 ForgePanel
// 或已锻造属性整合 ForgedPanel（两条路都复用 ui/forge.js）；第三次改版把左下那颗「已锻造」徽标整段删了 ——
// 胶囊点开已有整合面板，左下不再留第二个入口（ui/forge.js 里那个徽标组件与它在 forge.css 的规则因此成了死代码）。
import { forgeOf, ForgePanel, ForgedPanel, cardsOf, forgePick } from '../ui/forge.js';
import { DuelWave, EnemyDrawer } from '../ui/enemyDrawer.js';
// 规程 指令链的「选择指令」浮层（g.commandChoice）与瞄准横幅；指令入口在抽屉里（ui/commandPanel.js）。盟约局两者都不画。
import { CommandDraftOverlay, CommandAimBanner } from '../ui/commandPanel.js';
import { commandAimKind, commandAimTargets, commandAimOpen, commandAimMessage, COMMAND_LABELS } from '../ui/commandModel.js';
// 规程 策略主动技能面板（协议 2b，PROTOCOL-2B.md §6）：只读 m.private.bandSkill，只发 g.bandSkill。
// 与 ui/commandPanel.js 同时刻只渲染一套：规程局用本面板，盟约局两者都不画。
import { BandSkillEntry, BandSkillPanel, bandSkillOf, bandSkillAimKind, bandSkillAimTargets, bandSkillAimOpen, bandSkillAimMessage, subscribeBandSkill } from '../ui/bandSkill.js';
import { Ticker } from '../ui/ticker.js';
import { EmoteWheel } from '../ui/emotes.js';
import { EffectsList } from '../ui/effectsList.js';
import { CombatHud } from '../ui/combatHud.js';
import { CombatMetricsPanel } from '../ui/combatMetrics.js';
import { SettingsModal, settingsStore, useSettings } from '../ui/settings.js';
import { ExitModal, AwayOverlay, awayStore } from '../ui/matchChrome.js';
import { RoundPopup, PhasePopup, phasePopupOf, roundsToBoss, preloadPopupArt, preloadPopups, setClosurePopups } from '../ui/matchPopups.js';
import { actions, onRefreshBusy } from '../ui/gameActions.js';
import { closureVo } from '../ui/closureVoice.js';
import { FacingWheel, holdPiece, setPieceDir, syncPieceDirs, showRange, useTileScreen } from '../ui/facingWheel.js';
import { Underframe, underframeRect, TempRowNotice } from '../ui/underframe.js';
import { StandInTags } from './game/standInTags.js';
import { needsFacing, facingIntent, previewGrid, pieceDir, underframeActions, retreatSlot, itemDestroyable } from '../ui/facing.js';
import { EquipReplaceDialog, replaceRequest, replaceIntent } from '../ui/equipReplace.js';
import { pauseAvailable, isPaused, frozenNow } from '../ui/matchStatus.js';
import { pieceTile } from '../render/drag.js';
import { FOLD_CAMERA_MS } from '../render/app/tune.js';
import {
  phaseMode, phaseBanner, isCombatPhase, showDeadPill, isBossPhase, placementContext, canPlace, boardTargets, tileAllows, dropIntent,
  battleOverSfx, uniteResultBox, battleResultBox,
  snapHud, activeBubbles, shortcutFor, shortcutBlocked, prepShortcutsSuspended, closesOnFieldPress, phaseTotalSeconds, homeFieldId, ownFieldId, normalizeSp, normalizePersonalChoice, sortedPlayers,
  terrainInfo, deviceInfo, deviceTipAt, noteDeviceUnits, deviceUnitsForEntry,
  countdownState, shopBlockReason, stageOverrides, effectiveStage, watchTarget, dropFailureReason,
  previewEnemyKey, prepCamera, prepCameraFor, deployFoldsShop, deployZoomStep, deployZoomRemember, prepDeployCamera, deployFieldOf, fieldTile, panelSide, panelSlots, bondPopupPlace, unitLoadout, deployedRecord,
  mergeTarget, modeOffBonds, readyFundsPrompt, readyShopFold, ownerBandId, ownDiyRecord, ownStandIn, roundStartReplay, heldDraftPub,
  isJibianDraft,
  isOverlimitRelicDraft,
  overlimitRelicSp,
  zjCombosOf,
} from '../ui/gameLogic.js';
import { toast } from '../ui/toasts.js';
import { LoadoutButton } from './loadout.js';
import { BriefingScreen } from './briefing.js';
import { BandDraftScreen } from './bandDraft.js';
// 规程 · 选择自编 (CUSTOM_CHECK, act3autochess): the pre-game step between the strategy draft and 协议启动. The four
// 盟约 versions never reach this phase, so nothing else changes (ui/regulation.js diyCheckOf gates it on the wire).
import { CustomCheckScreen } from './customCheck.js';
import { ResultScreen } from './settle.js';
import { ProtocolBoot, preloadBootArt, bootArtReady, BOOT_LEAVE_MS } from '../ui/protocolBoot.js';
import { net } from '../net.js';
import { store, useStore, shallowEqual, serverNow, isSpectating } from '../store.js';
import { battleRunner } from '../battle/runner.js';
import '../ui/pluginFrame.js';
import { isClientCombat, observeTarget, teammateProgress, cameraLayers, layerCamera, loneHalf, sidesOf, resumedWatch, followedScout } from '../battle/observe.js';
import { screenStrip, playerBonds, playerLayer, detailBondOwner, toggleBond, popupView } from '../ui/watchBonds.js';
import { data, getMode, setZjBonds, setInfBonds } from '../data.js';
import { audio, resultSpeaker, resultVoiceSlot } from '../audio.js';
import { useDocClass, FullscreenButton, reducedMotion } from '../ui/device.js';
import { TurnPopup, preloadTurnPopupArt, turnPopupArtReady, TURN_CUE_WAIT_MS, TURN_CUE_PLATE_WAIT_MS, setClosureTurnPopup } from '../ui/turnPopup.js';
// MatchEnded, PausedOverlay, the highlight styles and keepEarly live in ./game/*.js.
import { HUD_HZ_MS, MERGE_HL, SEL_RANGE, cx } from './game/marks.js';
import { keepEarly, audioEarly } from './game/early.js';
import { MatchEnded, PausedOverlay } from './game/overlays.js';
import { inspectRange } from './game/range.js';
import { t, tParts } from '../../../shared/i18n.js';
import { contentSet } from '../content.js';
import { DEFAULT_VERSION, shownVersion } from '../versions.js';
import { VersionVote } from '../ui/versionVote.js';
import { TestConsole } from '../ui/testConsole.js';
import { ChatBox } from '../ui/chatBox.js';
import { BossPhaseWarn } from '../ui/bossPhaseWarn.js';
import { isZhajingRoom } from '../ui/zjView.js';

// 作战统计 is opt-in (settings `combatMetrics`, default off). The runner does not import the settings store;
// this screen pushes the switch. Outside a browser battleRunner is null, so this is a no-op.
if (battleRunner) {
  const applyCombatMetrics = (s) => battleRunner.setCombatMetrics(s?.combatMetrics === true);
  applyCombatMetrics(settingsStore.get());
  settingsStore.subscribe(applyCombatMetrics);
}

/**
 * The pre-game's end inside the official BATTLE_CHECK (activity_table autoChessData.enterStepList: BATTLE_CHECK, 协议启动,
 * time 3 → data/config.json timers.battleCheck 3; the maintainer's decision of 2026-10-21): once the draft is over the
 * draft screen stays DRAFT_HOLD_MS on 已选定策略 / 策略选择完成 · 正在进入模拟…, then 协议启动！ shows at least
 * BOOT_MIN_MS — together the 3 s the server spends in BATTLE_CHECK, so 协议启动！ starts to leave as 回合开始 begins and
 * the round-1 plate plays inside 回合开始's 2 s. BOOT_MIN_MS is its own animation (ui/protocolBoot.js, css/screens/
 * protocol-boot.css: 正在连接… is in by 2.1 s) and a beat to read it. [ASSUMED] the split (PR #643 holds 1.6 s on the
 * draft and 3 s on 协议启动！, read off the footage, where the event's client presumably also loads the battle behind 协议启动！ —
 * 7:43–7:51 — which this client does not need; that overran the 3 s by ~2 s). The overrun left: 协议启动！'s 350 ms fade
 * (BOOT_LEAVE_MS) runs over the start of 回合开始, while the round-1 plate comes in under it.
 */
export const DRAFT_HOLD_MS = 700;
export const BOOT_MIN_MS = 2300;

/** 右侧效果列的输入：已选惊变不进这一列（业主 2026-10-29「已选惊变不要显示在右侧」，见 ui/jibian.js isJibianRef）。
 *  非数组原样返回（EffectList 自己对空输入安全），其它效果原样通过。 */
export function effectsWithoutJibian(effects) {
  return Array.isArray(effects) ? effects.filter((e) => !isJibianRef(e)) : effects;
}

/** Router for the in-match screens. */
export function GameScreen() {
  const pub = useStore((s) => s.match.public);
  const hasResult = useStore((s) => !!s.match.result);
  const ended = useStore((s) => !!s.room && !s.room.inMatch && !!s.match.public);
  const away = useStore((s) => s.away, Object.is, awayStore);
  const autoplay = useStore((s) => !!(Array.isArray(s.match.public?.players) && s.match.public.players.find((p) => p && p.playerId === s.me.playerId)?.autoplay));
  const gd = useGameData();
  const duel = isDuelRoom(pub);
  const [encounter, setEncounter] = useState('loading');
  useLayoutEffect(() => {
    if (!duel) return undefined;
    let active = true;
    data.loadDuelEncounter().then((tables) => {
      if (!active) return;
      data.showDuelEncounter(tables);
      setEncounter('ready');
    }).catch(() => { if (active) setEncounter('failed'); });
    return () => {
      active = false;
      data.showDuelEncounter(null);
      setEncounter('loading');
    };
  }, [duel]);
  // another official version: its checked data on the page first (see the header)
  const version = useStore((s) => { const v = shownVersion(s); return v !== DEFAULT_VERSION ? v : null; });
  const versionState = useStore((c) => (c.kind === 'version' && c.version === version ? c.status : 'loading'), Object.is, contentSet);
  const versionReady = !version || versionState === 'ready';
  const voteRoom = useStore((s) => (s.room?.versionVote && !s.room.inMatch ? s.room : null));
  // 协议启动！'s official sprites (ui/protocolBoot.js), fetched while the briefing and the band draft run
  useEffect(() => { if (gd.ready) preloadBootArt(); }, [gd.ready]);
  // 已选定策略 (PR #643, the event's draft end, video 7:36–7:44): once the draft is over the screen stays DRAFT_HOLD_MS on
  // 策略选择完成 · 正在进入模拟… with the pick, from the last draft snapshot (m.public.draft is gone after BAND_DRAFT),
  // then 协议启动！ — both inside BATTLE_CHECK's official 3 s (see DRAFT_HOLD_MS). Decided while rendering, so the match
  // screen mounts once; none with reduced motion or into a result.
  const liveMode = pub ? phaseMode(pub.phase) : null;
  const lastDraft = useRef(null);
  const hold = useRef(null);                             // { until, pub } while the draft screen is held
  const [, endHold] = useState(0);
  if (liveMode === 'draft' && pub?.draft) { lastDraft.current = pub; hold.current = null; }
  else if (lastDraft.current && pub) {
    if (liveMode !== 'result' && !reducedMotion()) hold.current = { until: Date.now() + DRAFT_HOLD_MS, pub: heldDraftPub(lastDraft.current, pub) };
    lastDraft.current = null;
  }
  const held = hold.current && hold.current.until > Date.now() && liveMode !== 'result' ? hold.current.pub : null;
  useEffect(() => {
    if (!held) return undefined;
    const id = setTimeout(() => { hold.current = null; endHold((n) => n + 1); }, Math.max(0, hold.current.until - Date.now()));
    return () => clearTimeout(id);
  }, [held]);
  if (!pub || !gd.ready || !versionReady || (duel && encounter !== 'ready')) {
    return html`<div class="screen gload">
      <${Spinner} size="lg" label=${pub ? 'LOADING DATA' : 'ENTERING SIMULATION'} />
      <p class="t-lo">${(versionState === 'failed' && version) || (duel && encounter === 'failed') ? t('版本数据未能通过校验，请刷新页面重试') : pub ? t('正在载入模拟数据…') : t('正在进入模拟…')}</p>
    </div>`;
  }
  const mode = phaseMode(pub.phase);
  let body;
  if (hasResult || mode === 'result') body = html`<${ResultScreen} />`;
  else if (mode === 'briefing') body = html`<${BriefingScreen} />`;
  else if (mode === 'draft' || held) body = html`<${BandDraftScreen} held=${held} />`;
  else if (mode === 'custom') body = html`<${CustomCheckScreen} />`;
  else body = html`<${MatchScreen} />`;
  return html`${body}
    ${voteRoom && (hasResult || mode === 'result') ? html`<${VersionVote} room=${voteRoom} class="vervote--float" />` : null}
    ${(away || autoplay) && !hasResult && mode !== 'result' && !ended ? html`<${AwayOverlay} />` : null}
    ${ended && !hasResult && mode !== 'result' ? html`<${MatchEnded} />` : null}
    ${!hasResult && mode !== 'result' ? html`<${TestConsole} />` : null}`;
}

// ---- match screen ----------------------------------------------------------------------------------------

/**
 * In-match theme this build ships: an opt-in stylesheet (`css/screens/crimson-troupe.css`), selected by
 * 设置 → 局内皮肤. Any value outside this set — including `neutral` and retired themes — leaves the official HUD untouched.
 */
const INMATCH_THEMES = new Set(['crimson-troupe']);

/** A card of a unit of the battle on screen: a unit's, or a crate's / turret's (a device card with its `unitId`, #228). */
const inBattleCard = (d) => d?.kind === 'unit' || (d?.kind === 'device' && d.device?.unitId != null);

function MatchScreen() {
  useDocClass('sp-in-match');
  useEffect(() => { preloadPopupArt(); }, []);
  const pub = useStore((s) => s.match.public);
  const priv = useStore((s) => s.match.private);
  const field = useStore((s) => s.match.field);
  // 炸惊模拟：局内的盟约文案 / 数值走 data.js 的炸惊合并视图（`getBond()`），与参考包 0.3.1-mod.4 的
  // `ui/gameComponents.js` 的 `useEffect(() => setZjBonds(zj), [zj])` 同义。普通 / 湮灭局是 false，
  // 读到的是原记录，逐字节不变。
  const zjBonds = isZhajingRoom(pub?.difficulty) || isZhajingRoom(pub?.modeId);
  useEffect(() => { setZjBonds(zjBonds); }, [zjBonds]);
  useEffect(() => () => setZjBonds(false), []);
  // 超限模拟（业主 2026-11-02）：盟约详情读 data.js 的 `inf` 合并视图，否则「大盟约」那几行强化一条都不显示。
  // 门是 m.public.isInfinite（与局内标签、词条浮层同一个）；普通 / 湮灭 / 炸惊是 false，getBond 读原记录逐字节不变。
  const infBonds = !!pub?.isInfinite;
  useEffect(() => { setInfBonds(infBonds); }, [infBonds]);
  useEffect(() => () => setInfBonds(false), []);
  const myId = useStore((s) => s.me.playerId);
  const conn = useStore((s) => s.connection, shallowEqual);
  const emotes = useStore((s) => s.emotes);
  const roomSolo = useStore((s) => s.room?.mode === 'solo');
  const spectator = useStore((s) => isSpectating(s.room, s.me.playerId));
  const playerSettings = useSettings();
  const metricsSetting = playerSettings.combatMetrics === true;
  // body carries the opt-in scope across match/draft/result and global modals; CSS never reads
  // it as a geometry switch. Quality follows the real renderer preference for material fallback.
  // The list mirrors UI_SKINS in ui/gameLogic/settings.js — only themes this build ships a
  // stylesheet for (index.html links each css/screens/<id>.css) ever reach the attribute.
  const themableSkin = INMATCH_THEMES.has(playerSettings.uiSkin) ? playerSettings.uiSkin : null;
  useEffect(() => {
    const skin = themableSkin;
    const quality = playerSettings.quality === 'low' || playerSettings.compatMode === 'smooth' ? 'low' : 'high';
    // Assign before the next browser paint as well as on a skin change; neutral is an explicit
    // absence of the attribute, never a leftover theme from a previous settings value.
    document.body.dataset.uiSkin = skin || '';
    document.body.dataset.uiQuality = quality;
    return () => {
      delete document.body.dataset.uiSkin;
      delete document.body.dataset.uiQuality;
    };
  }, [themableSkin, playerSettings.quality, playerSettings.compatMode]);
  // gameplay plugins (DESIGN §32.6): the HUD corner's MOD mark — re-rendered only when the room's content changes
  const modRoom = useStore((s) => (s.room?.content?.vanilla === false ? s.room : null), (a, b) => (a?.content ?? null) === (b?.content ?? null));
  // the room's spectator seats for the top bar's 观战席 capsule (ui/hud.js SpectatorPill; GitHub #120): room.state keeps coming
  // during the match, the list is replaced only when a seat changes — shallowEqual keeps an unrelated push from re-rendering
  const specFacts = useStore((s) => ({
    list: Array.isArray(s.room?.spectators) ? s.room.spectators : null,
    isHost: !!s.room && s.room.hostId === s.me.playerId,
  }), shallowEqual);
  const gd = useGameData();

  const hostRef = useRef(null);
  const barRef = useRef(null);
  const hudElRef = useRef(null);                         // .gm__hud (inside the safe-area insets: the panels' frame)
  const { view, kind: viewKind } = useFieldView(hostRef);

  const [watching, setWatching] = useState(null);        // fieldId the player chose to watch (null = home)
  const [watchWho, setWatchWho] = useState(null);        // { fieldId, playerId }: the teammate picked with 前往查看
  const [drawer, setDrawer] = useState(null);            // 'enemies' | 'info' | null
  const [bondOpen, setBondOpen] = useState(null);        // { id, ownerId, from }: the bond popup and whose bond it shows
  const [bondsCollapsed, setBondsCollapsed] = useState(false); // the bond strip folded up (the board stays tappable)
  const [detail, setDetail] = useState(null);            // detail target
  // every shop / reward card opened by a tap is a new tap — `tap` in the target: two cards of one operator (the pool
  // deals duplicates) carry the same chess id and no piece, and each must say its 选中干员 (detailPanel selectVoiceKey)
  const cardTap = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  // GitHub #501: a g.refresh is still waiting for its reply — the shop's 刷新 button dims while it is (gameActions.js
  // single-flights the intent; the R hotkey is dropped by the same guard)
  const [refreshBusy, setRefreshBusy] = useState(false);
  // 决斗模拟 M5#12：选靶常驻横幅（与规程的 CommandAimBanner 同款 .gm__aim 结构）
  const [aimBanner, aimBannerSet] = useState(null);
  // 被动触发播报的游标（ref：不随重渲染归零，切回合按 round 重置）
  const rotationSeen = useRef(null);
  const duelLogSeenRef = useRef({ round: 0, seq: 0 });
  // 苏生选卡浮条（M5#14）：null = 不显示；否则是候选行数组
  const [gravePick, gravePickSet] = useState(null);
  useEffect(() => onRefreshBusy(setRefreshBusy), []);
  const [rewardMin, setRewardMin] = useState(false);
  // 作战统计 (battle/metrics.js): a client-only local damage/healing panel — never uploaded to the server.
  // Off unless the setting is on. A gameplay-plugin room (modRoom: content.vanilla === false) is simulated in a
  // Worker, which has no damaged/heal data, so the button stays hidden. The hud.right ui-slot is not this gate.
  const [metricsOpen, setMetricsOpen] = useState(false);
  const showMetrics = metricsSetting && !modRoom && !spectator;
  useEffect(() => { if (!showMetrics) setMetricsOpen(false); }, [showMetrics]);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [drag, setDrag] = useState(null);                // { uid, kind, id } while dragging a piece
  const [facing, setFacing] = useState(null);            // direction step: { uid, piece, row, col, grid, name }
  const [sel, setSel] = useState(null);                  // tapped own piece: { uid }
  const [selBusy, setSelBusy] = useState(false);
  // 决斗房的召唤或装配指令正在等待选择目标。
  const [dockPick, setDockPick] = useState(null);        // { uid } | null
  // 规程 指令链 · 瞄准（ui/commandModel.js）：armed = 正在为一条需要目标的指令选目标。目标白名单是服务端的
  // （m.private.command.targets），这里只高亮 + 点选 + 回传；不合法就不发消息。
  const [aim, setAim] = useState(null);                  // { effectId, kind: 'piece'|'slot'|'tile' } | null
  const pieceActionBusy = useRef(false);
  const buyPending = useRef(new Set());
  // 决斗模拟：R / F / D 被短路时那次轻提示的时间戳（同一次「误按」不刷屏，见键盘那一支的 duelShopHintAt）
  const duelShopHintAt = useRef(0);
  const [holdSeq, setHoldSeq] = useState(0);             // bumped when a held piece is released (re-apply the prep state)
  const [hud, setHud] = useState(null);
  const [banner, setBanner] = useState(null);            // a phase's banner (PhaseBanner) or plate (ui/matchPopups.js PhasePopup: `plate`)
  const [roundPop, setRoundPop] = useState(null);        // the round-start plate (RoundPopup)
  // 协议启动！ (ui/protocolBoot.js): { key, at } while it shows — from the first frame when the screen opens in BATTLE_CHECK
  // (after the held draft screen), so the board never shows before it
  const [boot, setBoot] = useState(() => (pub?.phase === PHASE.BATTLE_CHECK && bootArtReady() ? { key: `${pub.phase}:${pub.round}`, at: Date.now() } : null));
  const [resultBox, setResultBox] = useState(null);      // the round's result box (ResultDialog), shown at SETTLE
  const [bossPlate, setBossPlate] = useState(null);      // ui/bossPlates.js: { kind: 'final'|'core'|'end', … , key }
  const [readyBusy, setReadyBusy] = useState(false);
  const [spBusy, setSpBusy] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);       // 局内聊天面板 (ui/chatBox.js)
  // 左下角落的真实高度（业主 2026-11-04「超限和炸惊会多一个按键看一下」）：窄屏（<768px）那里会折成两行（devices.css 的
  // wrap-reverse），而表情盘与局内聊天框都以「一行键」为锚点 —— 多出来的惊变 / 词条 / 统计键会被它们盖住。CSS 数不到
  // 行数，所以这里量一次，把 --gm-corner-h / --gm-corner-extra 写到 .gm 上，两张面板各自往上抬（room-chat.css / emotes.css）。
  // 观察器盯的是**当前**那个角落节点（重渲染把它换掉时 apply 会重新 observe），窗口 / 横竖屏切换也会重量一次。
  const cornerRef = useRef(null);
  useEffect(() => {
    let ro = null;
    let observed = null;
    const apply = () => {
      const corner = cornerRef.current;
      const root = corner?.closest('.gm');
      if (!corner || !root) return;
      if (ro && observed !== corner) {
        if (observed) ro.unobserve(observed);
        ro.observe(corner);
        observed = corner;
      }
      const rect = corner.getBoundingClientRect();
      const key = corner.querySelector('.ewheel__btn, .gm__gear')?.getBoundingClientRect().height || 0;
      root.style.setProperty('--gm-corner-h', `${Math.round(rect.height)}px`);
      root.style.setProperty('--gm-corner-extra', `${Math.max(0, Math.round(rect.height - key))}px`);
    };
    apply();
    ro = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null;
    apply();
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
    };
  }, []);
  const [personalBusy, setPersonalBusy] = useState(null); // { choiceId, idx }: an older request cannot clear a newer pick
  const [relicBusy, setRelicBusy] = useState(null);      // idx of the 藏品 pick in flight
  const [codexOpen, setCodexOpen] = useState(false);     // 藏品图鉴 (all 87 relics; m.private.relics is the mode's own view)
  // 模式工具（业主 2026-10-29 第二次改版）：顶栏那一颗胶囊（ui/hud.js ModeToolsButton）= 锻造器数量 + 击杀数，
  // 点开走两条路（rolled != null → 抉择弹窗 ForgePanel；否则 → 已锻造属性 ForgedPanel）；左下角那颗「惊变」独立键
  // （JibianHudButton）打开面板 = ui/jibian.js 的 JibianPanel 单层三页签（第三次改版：直接挂它，没有外层页签、不挂一览）。
  // 两个状态都只是「开着没开着」，数据仍在上面的 forgeInfo / jibianShown。
  const [zjToolsOpen, setZjToolsOpen] = useState(false);  // 惊变面板（左下角那颗键）
  const [zjForgeOpen, setZjForgeOpen] = useState(false);  // 锻造器胶囊点开的弹窗
  // 超限模拟 · 已选词条面板（左下角那颗「词条」键）：开关状态与惊变那颗同一个分法 —— 声明在这里，
  // 数据现取（下面的 overlimitRelics），面板自己不带状态。
  const [relicPanelOpen, setRelicPanelOpen] = useState(false);
  const [jibianRerollBusy, setJibianRerollBusy] = useState(null); // 重抽的槽位 idx (在飞; 服务端拒绝时 act() 自己 toast)
  // 增益藏品三连老虎机: opened by a NEW positive m.private.relics.reveal (the negative draft has its own overlay)
  const [positiveReveal, setPositiveReveal] = useState(null);
  const relicRevealSeq = useRef(null);
  const [layer, setLayer] = useState('ALL');             // 联防 / 最终攻势 camera: 'L' | 'ALL' | 'R'
  const [pen, setPen] = useState(false);                 // the camera shows the enemy preview pen (research 09 §2)
  const [camKind, setCamKind] = useState('prep');        // kind of the last camera request (data-camera)
  const [replace, setReplace] = useState(null);          // equip-replace dialog: { request, resolve }
  const [pauseBusy, setPauseBusy] = useState(false);
  const [armedCard, setArmedCard] = useState(null);     // the shop bar's armed card { kind, id } (merge tile cue)
  const cc = isClientCombat(pub);
  const battleState = useStore((s) => s.match.battle, shallowEqual); // local battle runner (client-side combat)

  const phase = pub?.phase;
  const mode = phaseMode(phase);
  const combat = isCombatPhase(phase);
  const solo = roomSolo || String(pub?.modeId || '').includes('single');
  const players = sortedPlayers(pub);
  const meP = players.find((p) => p.playerId === myId) || null;
  // a spectator seat watches like an eliminated player (it has no m.private and no row in m.public)
  const alive = spectator ? false : priv ? priv.alive !== false : meP?.alive !== false;
  // 协议已失效 (ui/downedPlate.js): once, when the player's own `alive` — as read from real data, never a reload's empty
  // first view — turns false while a teammate is still in; 继续观战 closes it, 离开模拟 opens the exit dialog
  const [downed, setDowned] = useState(false);
  const wasAlive = useRef(undefined);
  useEffect(() => { preloadDownedArt(); }, []);
  useEffect(() => {
    if (!spectator && !priv && !meP) return;
    const was = wasAlive.current;
    wasAlive.current = alive;
    if (downedArtReady() && downedDue({ was, alive, spectator, pub, myId })) setDowned(true);
  }, [alive, !!(priv || meP)]);
  const home = homeFieldId(pub, myId);
  const watchingOther = !!watching && watching !== home && watching !== ownFieldId(myId);
  // watching a teammate's prep board: the 本局信息 drawer shows THEIR 策略 in place of one's own (user playtest #2 item 2)
  const scoutPid = watchingOther && field?.prep && typeof field.fieldId === 'string' && field.fieldId.startsWith('n:') ? field.fieldId.slice(2) : null;
  const scoutBandId = scoutPid ? ownerBandId(pub, scoutPid) : null;
  const scoutBandOwner = scoutPid ? (players.find((p) => p.playerId === scoutPid)?.name || null) : null;
  const personalChoice = !spectator && alive ? normalizePersonalChoice(pub, priv, myId) : null;
  const hasPersonalChoice = !!personalChoice;
  // 湮灭模拟 · 藏品: the 1-of-3 negative draft (server/match/relics.js); modal, owned relics ride in the same view.
  // A draft only ever belongs to a PREP — the overlay is a full-screen modal with pointer-events, so a stale draft left
  // in a private view would swallow EVERY click of the battle underneath. Gate it on the prep-ish phases.
  const RELIC_DRAFT_PHASES = [PHASE.INFO_CHECK, PHASE.BAND_DRAFT, PHASE.ROUND_START, PHASE.SP_DRAFT, PHASE.PREP];
  const relicDraft = !spectator && alive && RELIC_DRAFT_PHASES.includes(phase) ? normalizeRelicDraft(priv) : null;
  const relicReveal = (!spectator && alive && priv && priv.relics) ? (priv.relics.reveal || null) : null;
  useEffect(() => {
    if (!priv || !priv.relics || !relicReveal || relicReveal.kind !== 'positive') return;
    // 同盟房：增益藏品是「3 选 1 投票」选出来的，选完直接入账，不再放抽卡机
    if (relicReveal.team === true) return;
    const seq = Number(relicReveal.seq) || 0;
    // The server keeps a positive relic "pending" until the player presses 收下 (g.relicSeen), so the slot machine shows
    // for the OPENING relic too — the old rule ("the first m.private counts as already seen") swallowed it and its draw
    // never appeared. A strictly newer seq still opens it when the flag was cleared some other way (a reconnect).
    if (relicReveal.pending ? seq !== relicRevealSeq.current : seq > relicRevealSeq.current) {
      relicRevealSeq.current = seq;
      setPositiveReveal(relicReveal);
    }
  }, [priv && priv.relics, relicReveal && relicReveal.seq, relicReveal && relicReveal.kind, relicReveal && relicReveal.pending]);
  // same for the 增益藏品老虎机: it is modal too, and it must never sit on top of a running battle
  useEffect(() => {
    if (!positiveReveal) return;
    if (RELIC_DRAFT_PHASES.includes(phase)) return;
    net.request('g.relicSeen', {}).catch(() => {});
    setPositiveReveal(null);
  }, [positiveReveal, phase]);
  const roomRules = useStore((s) => s.room?.content?.rules ?? null);
  const morphMode = ruleOption(roomRules, 'morphPairing');
  // 炸惊模拟 规则7 (`mode.morphEquipSlot`): the 变形同构体 — and the other `canGiveBond` items (谜の假面 / “S.E.E.S”袖章)
  // — take an independent THIRD equip slot that does not count against equipPerChess. It is a SLOT rule only: the pairing
  // a wearer grants stays the room's morphMode (official in 炸惊: every other item's giveBondId). The server reads the same
  // data fact (gamedata.morphEquipSlot, player/items.js _slotPolicy), so the dialog, the card's slot counter and the
  // replace flow cannot disagree with g.equip.
  const zjRoom = isZhajingRoom(pub?.difficulty) || isZhajingRoom(pub?.modeId);
  // 决斗模拟：底栏换成一整套独立界面（插件式，ui/duelx —— 业主 2026-12-11 裁决「独立结构、选中这个模式才启用」）。
  // 它和商店条**互斥**：决斗房不渲染 `ShopBar`，官方房不挂插件；判据只有 shared/duelxMode.js 的 isDuelRoom 一处。
  const duelRoom = isDuelRoom(pub);
  const duelStyle = useMemo(() => {
    if (!duelRoom) return null;
    const style = new URLSearchParams(globalThis.location?.search).get('duelStyle');
    return style === 'A' || style === 'B' || style === 'C' ? style : 'fusion';
  }, [duelRoom]);
  const morphSlotMode = zjRoom && getMode(pub?.modeId)?.morphEquipSlot === true ? 'plus' : morphMode;
  // 炸惊「装备组合激活盟约」: the same table the server's bondsMeta.pieceBonds and the battle's support.unitBonds read —
  // it is what makes 谜の假面 / “S.E.E.S”袖章 grant 颂乐人偶 / S.E.E.S while worn alone.
  const zjCombos = zjRoom ? zjCombosOf(data.get('bonds')) : null;
  const unequipAllow = ruleOption(roomRules, 'unequip') === 'allow';
  const prepLoadoutOpen = ruleOption(roomRules, 'prepLoadout') === 'prep';
  const hasOffers = !!pub?.offers?.length;
  const editable = !offerBlocksPrep(pub?.offers) && phase === PHASE.PREP && !!priv && alive && !priv.ready && !watchingOther && !hasPersonalChoice && !relicDraft;
  const showShop = !!priv && alive && (phase === PHASE.PREP || phase === PHASE.SP_DRAFT || phase === PHASE.ROUND_START) && !watchingOther;
  const layersDisabled = phase === PHASE.UNITE || isBossPhase(phase);
  const sp = phase === PHASE.SP_DRAFT ? normalizeSp(pub?.sp, players) : null;
  // 炸惊模拟 · 惊变: the 惊变 draft is an ordinary SP_DRAFT with `family === 'jibian'` (server/match/match/spDraft.js), so it
  // takes the 机变 slot and is picked with the same `g.choice { idx }` — no 炸惊-specific message exists (engine-core,
  // 2026-10-28). `isJibianDraft` (ui/gameLogic/phases.js) also accepts a frame whose top-level `family` is missing while its
  // cards carry it (choices.js stamps `family` on every card), so a 惊变 round never falls back to the 机变 overlay.
  // The panel reads m.private.jibian (own cards; the only source, player/basics.js jibianView) and
  // m.public.enemyJibian.cards (every 敌方惊变 drawn this match, R1 + R6).
  const jibianDraft = sp && isJibianDraft(pub) ? sp : null;
  // 超限模拟 · 词条（业主 2026-10-31；2026-11-02 改为**每人一份**）：同样是普通 SP_DRAFT，只是 `family === 'overlimit'`
  // （server/match/match/relicDraft.js），选卡仍走既有的 `g.choice { idx }`，浮层换成 .zjov/.zjcard 那一套词条卡面
  // （ui/overlimitRelics.js）。**候选不来自 m.public.sp**：公开帧不带牌（别人看不到你的三张），浮层的牌是
  // `m.private.relicDraft`（服务端只发给你自己那一手），用 overlimitRelicSp 拼成浮层认得的形状。
  // 顺序要紧：先认惊变，再认词条，剩下的才是机变 —— 三者互斥，同一个阶段只有一种卡面。
  const overlimitRelicDraft = sp && !jibianDraft && isOverlimitRelicDraft(pub)
    ? overlimitRelicSp(pub, spectator ? null : priv, myId) : null;
  const jibianOwn = !spectator && priv && priv.jibian ? priv.jibian : null;
  // 观战队友（业主 2026-10-28 晚）：面板显示**被观战者**的惊变 —— 数据就是效果栏那份 `field.effects`
  // （game.js 一直按 `watchingOther ? field.effects : priv.effects` 读，包内 jibianPanel 同源），不新增协议、不动自己的 private。
  const watchPid = watchingOther && typeof field?.fieldId === 'string' && field.fieldId.startsWith('n:') ? field.fieldId.slice(2) : null;
  const watchJibian = watchPid && Array.isArray(field?.effects) ? jibianFromEffects(field.effects, pub?.modeId) : null;
  const watchName = watchPid ? (players.find((p) => p.playerId === watchPid)?.name || null) : null;
  // 面板 / 角标显示哪一份：观战中看被观战者，否则看自己
  const jibianShown = watchJibian || jibianOwn;
  const jibianWatchName = watchJibian ? (watchName || '—') : null;
  // 锻造器（业主 2026-10-14；engine-core T11）：`m.private.forge` 只在炸惊房下发；观战时看被观战者的 `m.field.forge`
  const forgeOwn = !spectator && priv && priv.forge ? priv.forge : null;
  const forgeShown = (watchPid && field && field.forge) ? field.forge : forgeOwn;
  const forgeInfo = forgeShown ? forgeOf(forgeShown) : null;
  // 胶囊右半 = 击杀数（与 ui/forge.js KillCounter 同一个字段 m.private.stats.kills），左半 = 锻造器数量；
  // rolled != null = 还有没决定的锻造器 → 胶囊右上角一颗红点，选完（服务端回 null）就消失。
  const zjKills = priv && priv.stats && Number.isInteger(priv.stats.kills) ? priv.stats.kills : 0;
  const zjRolledKey = forgeInfo && forgeInfo.rolled
    ? `${forgeInfo.rolled.rarity}:${(forgeInfo.rolled.picks || []).join(',')}` : '';
  const zjForgeCards = forgeInfo && forgeInfo.rolled ? cardsOf(forgeInfo.rolled) : null;
  // 服务端回一组新的锻造器（或这一组被选完）→ 清掉上一次点选的高亮：同一张卡（optId）会在下一组里再出现。
  useEffect(() => { forgePick(null); }, [zjRolledKey]);
  // 胶囊的两条路（业主 2026-10-29）：开 = 抉择弹窗（rolled != null）/ 已锻造属性整合；关 = 顺手清高亮。
  const closeForgeHud = () => { setZjForgeOpen(false); forgePick(null); };
  const toggleForgeHud = () => {
    if (zjForgeOpen) { closeForgeHud(); return; }
    forgePick(null);
    setZjForgeOpen(true);
  };
  const enemyJibian = pub?.enemyJibian || null;
  const jibianCount = jibianShown && Array.isArray(jibianShown.cards) ? jibianShown.cards.length : 0;
  // 超限模拟 · 已选词条（业主 2026-10-31）：`m.private.relicsOverlimit` **只在超限局下发**（server/match/player/views.js
  // 的 gate 是 `Match.isInfinite` = shared/infiniteMode.js 的 isInfiniteMode(room.mode)）⇒ 普通 / 湮灭 / 炸惊的私有视图
  // 没有这个键，左下角那颗「词条」键与它的面板在这三种模式里一个字节都不画。观战席没有 m.private，自然也没有。
  const overlimitRelics = overlimitRelicsOf(spectator ? null : priv);
  const relicPicked = overlimitRelics ? overlimitRelics.picked : [];
  // 负面词条（业主 2026-10-31 第二批）：同一块面板里列出来，分组色区分（`neg` = 警示红）。2026-11-01 起角标也数它：
  // 正面饰品数（`picked`）与负面词条数（`negPicked`）两枚并排、左蓝右红（业主口径「计入，一左一右，一蓝一红」）。
  // 「已选饰品」这个名字与业主批准的那条 msgid 都指饰品，负面条目在面板里另有色条 —— 角标只是把两段各自合计出来，
  // 不改 msgid、不改面板数据。
  const relicNegPicked = overlimitRelics ? overlimitRelics.negPicked : [];
  // 敌方惊变揭晓 (规则14): a NEW draw is `enemyJibian.cards` growing (or its `round` changing) — the reveal plays flickerMs
  // then resultMs (ui/jibian.js EnemyJibianReveal). The reference is seeded with the draw already on screen, so a reload in
  // R6 does not replay R1's card as if it had just been drawn.
  const enemyDrawKey = enemyJibian && enemyJibian.card
    ? `${enemyJibian.round}:${Array.isArray(enemyJibian.cards) ? enemyJibian.cards.length : 0}` : null;
  const enemySeenRef = useRef(enemyDrawKey);
  const [enemyReveal, setEnemyReveal] = useState(null);
  useEffect(() => {
    if (!enemyDrawKey) return;
    if (enemySeenRef.current === enemyDrawKey) return;
    enemySeenRef.current = enemyDrawKey;
    setEnemyReveal({ key: enemyDrawKey, ...enemyJibian });
  }, [enemyDrawKey]);
  const total = phaseTotalSeconds(pub, gd.config, myId);
  // solo pause: offered in the own battle; while m.public.paused every HUD clock stops at the pause moment
  const paused = isPaused(pub);
  const pauseSeenRef = useRef(null);
  if (!paused) pauseSeenRef.current = null;
  else if (pauseSeenRef.current == null) pauseSeenRef.current = serverNow();
  const frozenAt = paused ? frozenNow(pub, serverNow(), pauseSeenRef.current) : null;
  // live LP (user playtest #3 item 2): the own normal battle's counted leaks — the local runner's count (authoritative
  // or display replica) and the server's m.public players[].pendingLp, whichever is further (both only grow during a
  // round; a display replica stands still while the player watches a teammate's field, the server's count then moves
  // on) — cost min(lpCapPerRound, n) at settlement; shown at once until the settled m.private lands (ui/hud.js liveLp
  // keeps the base between renders); 联防 (user playtest #6 item 7): a leaker's enemies still standing on the 联防 field —
  // the local replica's count while it runs, else m.public players[].uniteLeft (ui/hud.js uniteRemaining) — replace it;
  // the teammates' rows take the same local counts (`uniteLocal`, ui/teamPanel.js rowLp)
  const lpBaseRef = useRef(null);
  const localLeaks = battleState && battleState.leaks ? battleState.leaks[ownFieldId(myId)] : undefined;
  const uniteLocal = phase === PHASE.UNITE && battleState && battleState.uniteLeft ? battleState.uniteLeft : null;
  const leaker = phase === PHASE.UNITE && Array.isArray(pub?.unite?.leakers) && pub.unite.leakers.includes(myId);
  const localLeft = leaker && uniteLocal ? (uniteLocal[myId] ?? 0) : undefined;
  const liveLpNow = liveLp(lpBaseRef.current, {
    phase, round: pub?.round, lp: priv?.lp, statsLeaks: priv?.stats?.leaks, alive,
    leaks: ownLeaks(localLeaks, meP?.pendingLp), cap: gd.config?.lpCapPerRound,
    uniteLeft: leaker ? uniteRemaining(localLeft, meP?.uniteLeft) : null,
  });
  lpBaseRef.current = liveLpNow.base;
  // what this round's battle cost me, kept while it runs for the result box and the 战斗结束 sound at SETTLE (GitHub
  // #235, PR #112 by @Convey123): by then the settlement has landed (Match.flush sends m.private before the SETTLE
  // m.public) and the live count reads 0. A per-round MAXIMUM — leaks only grow within a round, and a frame that lands
  // after the settlement must not wipe a real count — and only for a player in the round (a spectator seat or an
  // eliminated player fights nothing and gets no box, ui/gameLogic/phases.js battleResultBox). `unite`: a 联防 ran.
  const roundLossRef = useRef(null);
  if (isCombatPhase(phase) && alive) {
    const prev = roundLossRef.current;
    const same = !!prev && prev.round === pub?.round;
    const leaks = ownLeaks(localLeaks, meP?.pendingLp);
    roundLossRef.current = {
      round: pub?.round,
      leaks: same ? Math.max(prev.leaks, leaks) : leaks,
      cap: gd.config?.lpCapPerRound,
      unite: phase === PHASE.UNITE || (same && prev.unite),
    };
  }

  // latest values for event handlers bound once
  const live = useRef({});
  // the field the own pieces are deployed on: the own board, or the player's half of the boss field in a boss round's
  // prep (user playtest #5 item 7: legality and the legal-tile highlights read THOSE tiles, like the server)
  const deployField = deployFieldOf(pub, myId);
  // the own pieces' records: a DIY slot the player filled is its 自选 operator (0.2.0, m.private.diy — position, range,
  // name; gameLogic/diy.js), every other chess its data record
  const ownChess = (id) => { const c = (duelRoom && duelPool()?.chess?.[id]) || gd.chess(id); return ownDiyRecord(c, live.current.priv, { chess: data.get('chess'), backups: data.get('backups') }) || c; };
  // what the own pieces show (names and art of the facing wheel, the underframe, the equip-replace dialog): a chess the
  // player does not own is its stand-in (0.2.0 补位 — the owner's recall of the official mode, 2026-10-06); rules keep
  // ownChess (the composed record carries the chess's identity anyway)
  const ownShown = (id) => { const c = ownChess(id); return ownStandIn(c, live.current.priv, data.get('backups')) || c; };
  // `data.locale()`: getChess reads the localized record. Without it a language switch mid-match keeps this context,
  // and anything that memoizes on it keeps the previous language's placement (GitHub #676).
  const placeCtx = useMemo(() => placementContext({
    priv, stage: gd.stage(pub?.stageId), editable, field: deployField,
    getChess: (id) => { const c = (duelRoom && duelPool()?.chess?.[id]) || gd.chess(id); return ownDiyRecord(c, priv, { chess: data.get('chess'), backups: data.get('backups') }) || c; },
    getToken: gd.token, getItem: duelRoom ? (id) => duelPool()?.items?.[id] ?? gd.item(id) : gd.item,
    getEffect: gd.effect, backups: gd.backups, morphMode, morphSlotMode,
  }), [priv, pub?.stageId, editable, gd.ready, deployField, data.locale(), morphMode, morphSlotMode, duelRoom]);
  // 决斗模拟 M5#12：选靶状态机的运行环境（refuse / toast / 棋子定位 / 详情收起 / 意图派发）—— 每次渲染刷新闭包
  const duelAimApi = {
    actions,
    toast,
    refuse: (why) => { audio.sfx('error', { volume: 0.5 }); if (why) toast(why, 'warn'); },
    setDetail,
    setBanner: aimBannerSet,
    effects: (piece) => {
      const state = live.current;
      if (!piece || !state.editable || state.pub?.phase !== PHASE.PREP) return [];
      if (piece.zone) {
        if (piece.revived || !zoneCurrent(state.priv, piece)) return [];
      } else {
        if (piece.banner) {
          if (!state.priv?.duel?.supports?.some((v) => v.banner && v.uid === piece.uid && v.id === piece.id)) return [];
          return (state.priv.duel.effects ?? []).filter((ef) => sameSource(ef, piece));
        }
        const entry = state.placeCtx.pieces.get(piece.uid);
        if (!entry || entry.piece.id !== piece.id || !['board', 'hand'].includes(entry.area)) return [];
      }
      return (state.priv?.duel?.effects || []).filter((ef) => sameSource(ef, piece));
    },
    zoneRows: (a) => zoneTargets(live.current.priv, duelPool(), a),
    zoneBoard: (a) => boardTargetsForZone(live.current.priv, duelPool(), a),
    validZone: (a) => {
      const state = live.current;
      if (!state.editable || state.pub?.phase !== PHASE.PREP || !liveEffect(state.priv, a.piece, a.ef)) return false;
      if (a.zoneTarget && !zoneTargets(state.priv, duelPool(), a).some((p) =>
        p.idx === a.graveIdx && p.id === a.graveId && p.zone === a.zoneTarget.zone
        && p.projected === a.zoneTarget.projected && p.round === a.zoneTarget.round && p.reason === a.zoneTarget.reason)) return false;
      if (a.targetUid != null && !boardTargetsForZone(state.priv, duelPool(), a).some((p) => p.uid === a.targetUid)) return false;
      return !a.discardUids?.some((uid) => state.placeCtx.pieces.get(uid)?.area !== 'hand')
        && !a.sacrificeUids?.some((uid) => state.placeCtx.pieces.get(uid)?.area !== 'board');
    },
    deckPlan: ({ ef, piece }) => {
      const state = live.current;
      if (!state.editable || state.pub?.phase !== PHASE.PREP) return null;
      const current = liveEffect(state.priv, piece, ef);
      return deckPlan(current, state.priv, duelPool(), (p) => branchTiles(state, p));
    },
    branches: ({ piece, ef }) => {
      const state = live.current;
      if (!state.editable || state.pub?.phase !== PHASE.PREP) return [];
      const current = liveEffect(state.priv, piece, ef);
      return current ? branchChoices(current, state.priv, duelPool(), (p, cost) => branchTiles(state, p, cost)) : [];
    },
    validPayment: ({ piece, ef, payment }) => {
      const { priv: state, editable: canEdit, pub: room } = live.current;
      const current = liveEffect(state, piece, ef);
      return canEdit && room?.phase === PHASE.PREP && current?.usable && current.costOptions && !!paymentArgs(
        paymentChoices(current, state, duelPool()?.items), payment.branchIndex, payment.discardUids ?? []);
    },
    setGravePick: gravePickSet,
    gravePool: () => (typeof duelPool === 'function' ? duelPool() : null),
    graveEntries: () => priv?.duel?.grave?.entries || [],
    chessRec: (id) => gd.chess(id) || null,
    pieceAt: (uid) => live.current.placeCtx.pieces.get(uid) || null,
    pieceRecord: (uid) => {
      const loc = live.current.placeCtx.pieces.get(uid);
      if (!loc || !loc.piece) return null;
      // 三期池优先：79 名三期干员的 bonds 只在 data/duelx 里
      const pool = typeof duelPool === 'function' ? duelPool() : null;
      return (pool && pool.chess ? pool.chess[loc.piece.id] : null) || gd.chess(loc.piece.id) || null;
    },
    // 选格步骤的绿框高亮（M5#13）：合法格来自既有的 canPlace，取消/完成时清空
    // 选格步骤的合法格（M5#13b）：deploySelf / summon 走既有 boardTargets；revive 尚无棋子 ⇒ 己方场上空位。
    // 含献祭时并上被献祭者的格子（服务端 `_duelDeployTileOk` 允许落在刚腾空的格子上）。
    aimLegal: (a) => {
      if (!a) return [];
      const kind = (a.ef.op || {}).kind;
      let tiles = [];
      // 棋盘监听只随 view 重绑，落点必须按最新私有状态复核。
      const { placeCtx } = live.current;
      if (a.ef.zone && a.step === 'target') {
        return boardTargetsForZone(live.current.priv, duelPool(), a).map((p) => [p.row, p.col]);
      }
      if (['bounceHand', 'yanReplace'].includes(kind) && a.step === 'target') {
        return live.current.priv.board.filter((p) => bounceCandidate(a, p, duelAimApi)).map((p) => [p.row, p.col]);
      }
      if ((a.branchIndex != null || a.ef.zone) && ['summonHand', 'deploySelf', 'revive'].includes(kind)) {
        const piece = kind === 'revive' ? { kind: 'chess', id: a.graveId } :
          kind === 'deploySelf' && a.ef.zone ? a.piece : placeCtx.pieces.get(a.sourceUid ?? a.uid)?.piece;
        return branchTiles(live.current, piece, a.ef.cost, a.sacrificeUids);
      }
      const loc = placeCtx.pieces.get(a.uid);
      const chessUid = !!(loc && loc.piece && loc.piece.kind === 'chess');
      if ((kind === 'deploySelf' || kind === 'summon') && chessUid) {
        try { tiles = (boardTargets(placeCtx, a.uid).legal || []).slice(); } catch { tiles = []; }
        if (a.payment) tiles = tiles.filter(([r, c]) => !live.current.priv.board.some((p) => p.row === r && p.col === c));
      } else {
        for (const e of placeCtx.boardAt.values()) if (!e.piece) tiles.push([e.row, e.col]);
      }
      for (const uid of a.sacrificeUids || []) {
        const v = placeCtx.pieces.get(uid);
        if (v && v.area === 'board') tiles.push([v.row, v.col]);
      }
      return tiles;
    },
    highlight: (keys) => {
      if (!view) return;
      const has = Array.isArray(keys) && keys.length > 0;
      try { view.highlightTiles(has ? keys : null, has ? 'legal' : null); } catch { /* cosmetic */ }
    },
    // 被动触发轻提示（M5#13）：只看新 seq，重渲染不刷屏
  };
  useEffect(() => {
    if (duelRoom) return () => { duelAim.active = null; };
  }, [duelRoom]);
  // 阶段 / 可编辑性一变（收牌、进战斗、回合切换）就自动退出选靶，避免横幅悬挂在错误的阶段里
  useEffect(() => {
    if (!duelAimActive()) return;
    if (!editable || pub?.phase !== PHASE.PREP) { duelAimCancel(duelAimApi); }
    const a = duelAim.active;
    if ((['normal', 'effect'].includes(a?.step) && !duelAimApi.effects(a.piece).some((ef) => ef.usable))
      || (a?.ef?.zone && !duelAimApi.validZone(a))) {
      duelAimCancel(duelAimApi);
      duelAimApi.refuse(t('候选已变化，请重新选择'));
      return;
    }
    if (a?.plan) {
      const next = duelAimApi.deckPlan(a);
      if (!next || next.cards.length !== a.plan.cards.length
        || next.cards.some((c, i) => c.index !== a.plan.cards[i].index || c.id !== a.plan.cards[i].id)) {
        duelAimCancel(duelAimApi);
        duelAimApi.refuse(t('候选已变化，请重新选择'));
      }
    }
  });
  // Offer the next-prep reward once. After cancel it remains in the effect list.
  useEffect(() => {
    if (!duelRoom || !editable || pub?.phase !== PHASE.PREP || duelAimActive()) return;
    const ef = priv?.duel?.effects?.find((e) => e.op?.drawFirst && e.usable);
    const trap = ef && priv.duel.traps?.find((p) => p.uid === ef.uid);
    if (!trap || !duelPool()) return;
    const key = pub.round + ':' + trap.uid;
    if (rotationSeen.current !== key) {
      rotationSeen.current = key;
      duelAimStart(trap, ef, duelAimApi);
    }
  });
  // 被动触发播报（onRoundStart / onSold / onToGrave）：只看新增的 seq，重渲染不重复播报
  useEffect(() => {
    if (!duelRoom) return;
    const log = priv?.duel?.log;
    const seen = duelLogSeenRef.current;
    const roundNow = Number(pub?.round) || 0;
    if (seen.round !== roundNow) { seen.round = roundNow; seen.seq = 0; }   // 换回合重新计
    if (!Array.isArray(log) || !log.length) return;
    for (const row of log) {
      if (!row || row.seq <= seen.seq) continue;
      seen.seq = row.seq;                                                     // 只播报真正新出现的条目
      const eff = formatDuelEffect({ op: row.op });
      const pool = typeof duelPool === 'function' ? duelPool() : null;
      const name = (pool && pool.chess ? pool.chess[row.cardId] : null)?.name
        || (gd.chess(row.cardId) || gd.item(row.cardId))?.name || row.cardId;
      toast(t('「{name}」触发：{fx}', { name, fx: eff.title }), 'info');
    }
  });
  live.current = { pub, priv, field, view, editable, hasPersonalChoice, jibianDraft: !!jibianDraft, placeCtx, watching, watchWho, watchingOther, home, myId, alive, spectator, detail, drawer, bondOpen, emoteOpen, settingsOpen, exitOpen, drag, facing, sel, selBusy, pen, collapsedNow: collapsed, localDone: false, canPause: false, paused };

  // ---- camera: every request goes through setCam, which remembers it for the pen's way back -----------------------
  // the own prep board: the normal board, or — in the prep of a boss round — the player's half of the boss field
  // (research 09 §1.2: the right-hand player's board mirrored; gameLogic prepCamera). The DOM fallback view keeps the
  // own board's layout there (every coordinate the UI handles is a board coordinate either way) and draws the tiles of
  // that half (ui/fallbackField.js: the legal fence tiles are floor, not the normal field's walls; user playtest #5 item 7).
  const prepCam = prepCamera(pub, myId);
  const prepCamKey = `${prepCam.kind}:${prepCam.opts.side}`;
  const prepCamSeen = useRef(prepCamKey);                // the prep camera last requested
  const camRef = useRef({ kind: 'prep', opts: { rect: { ...GEO.NORMAL_RECT }, side: 'L' } });
  // the previous frame applied the deploy zoom, so turning 设置「部署时收起商店」 off mid-drag can give it back.
  // It stays set when that release returns null only because the enemy pen is open (deployZoomRemember). [ASSUMED]
  const deployZoomedRef = useRef(false);
  const penRef = useRef({ on: false, collapsed: false });
  // shopFolded (the own prep board's folded-shop camera state) is derived with the prep-view flags below (showPrep).
  // 准备就绪 folds the shop bar, cancelling it unfolds the bar again (GitHub #138; gameLogic readyShopFold): the board is set,
  // the fight is what to look at — the board camera follows the fold like a hand-made one (the effect below). Inside the pen
  // the bar is folded for itself: the state it returns to is the one that changes.
  const readySeen = useRef(null);
  useEffect(() => {
    const cur = phase === PHASE.PREP && priv && alive && !watchingOther ? { round: pub?.round, ready: !!priv.ready } : null;
    const change = readyShopFold(readySeen.current, cur);
    readySeen.current = cur;
    if (!change) return;
    if (penRef.current.on) penRef.current.collapsed = change === 'fold';
    else setCollapsed(change === 'fold');
  }, [phase, pub?.round, priv?.ready, !!priv, alive, watchingOther]);
  const cancelFacingRef = useRef(() => {});
  const setCam = useCallback((kind, opts) => {
    // remembered without its flight time: the pen's way back (togglePen) repeats the framing, and a fold zoom's
    // FOLD_CAMERA_MS would replace the pen's own 0.25 s return (render/app.js PEN_CAMERA_MS)
    const { ms: _ms, instant: _instant, ...framing } = opts || {};
    camRef.current = { kind, opts: framing };
    setCamKind(kind);
    if (penRef.current.on) { penRef.current.on = false; setPen(false); setCollapsed(penRef.current.collapsed); }
    view?.setCamera(kind, opts);
  }, [view]);
  // 休整期 only; never while a piece is being placed (the wheel sits on a tile of the board camera)
  const penAvail = phase === PHASE.PREP && !!view && viewKind !== 'loading';
  /** Pan to the enemy preview pen (on) or back to the camera in use before (off). */
  const togglePen = useCallback((on) => {
    const P = penRef.current;
    if (!view || on === P.on) return;
    if (on) {
      const L = live.current;
      if (L.pub?.phase !== PHASE.PREP) return;
      if (L.facing) return;
      P.on = true;
      P.collapsed = L.collapsedNow;
      setPen(true);
      setSel(null);
      setDrawer(null);                                   // the pen replaces the list
      setBondOpen(null);                                 // the bond strip hides: its popup must not float over the pen
      setDetail((d) => (d?.kind === 'enemy' ? d : null)); // a shop card / unit card belongs to the board view
      setCollapsed(true);
      view.setCamera('pen', { side: camRef.current.opts?.side || 'L' });
      audio.sfx('click', { volume: 0.5 });
    } else {
      P.on = false;
      setPen(false);
      setCollapsed(P.collapsed);
      const c = camRef.current;
      view.setCamera(c.kind, c.opts);
      audio.sfx('back', { volume: 0.5 });
    }
  }, [view]);
  const togglePenRef = useRef(togglePen);
  togglePenRef.current = togglePen;

  // the stage as the own board looks: terrain 机变 cards open / reclassify tiles and remove crates (stageOverrides)
  const baseStage = gd.ready ? gd.stage(pub?.stageId) : null;
  const overrides = stageOverrides(priv, gd.effect);
  const overridesKey = JSON.stringify(overrides);
  const ownStage = useMemo(() => effectiveStage(baseStage, overrides), [baseStage, overridesKey]);

  // ---- field view wiring ---------------------------------------------------------------------------------
  const lastFieldRef = useRef(null);
  const viewModeRef = useRef(null);
  const snapUnitsRef = useRef(new Map());
  const bondTimerSnapRef = useRef(null);
  // the shown battle's device units (crates / “双眼皮” turrets: UnitInfo by id) — the meta's `units` plus the 'spawn' events,
  // for the tap on a device (gameLogic.deviceTipAt); the renderer's pick skips devices, a tap on one lands in tileClick
  const deviceUnitsRef = useRef(new Map());
  const hudRef = useRef(null);
  // b.ev / b.snap that arrive before the UI entered their field (the battle's first ticks race the m.public /
  // m.field re-render): kept per fieldId and replayed on enter so no unit's 'spawn' UnitInfo is ever lost.
  const evBufRef = useRef(new Map());   // fieldId → ev tuples since that field's m.field
  const snapBufRef = useRef(new Map()); // fieldId → latest snapshot
  // a new m.field for the field already on screen (a resync, or the runner re-showing it after a hidden-tab backlog
  // overflowed): its frames are buffered like a new field's until the enter effect re-enters it — enterBattle resets
  // the view, so a 'spawn' or form fx pushed in between used to be lost (placeholder views, the old model)
  const reentryRef = useRef(null);

  // prep rendering (own board) vs battle rendering (m.field). The field object present when prep starts is stale
  // (last round's battle): combat only enters an m.field pushed after that (a new object), and every new m.field
  // push (watch switch, reconnect) re-enters the battle view.
  const showPrep = (mode === 'prep' || mode === 'boot') && !watchingOther;

  // public issue #602: while a piece is picked up on the own prep board — a deploy / equip / reposition drag, or the
  // direction wheel a legal drop opens — the official client folds the shop and zooms to the shop-collapsed prep
  // camera (the same framing as 收起, left_prepare_camera_param), then gives the player's own shop state back. It is
  // derived from the interaction state only: `collapsed` (the 收起/展开 state) is never set by it.
  // 设置「部署时收起商店」 (default on). Off: a pickup changes neither the shop fold nor the camera.
  // Only an explicit false disables it. [ASSUMED] the label 「部署时收起商店」.
  // B4 (2026-11-02): 炸惊's temp table hangs off the stage grid (its 2x2 block on cols -2/-1), which the fold's camera
  // (left_prepare_camera_param, the official half's cols 0..10) does not frame — so that mode never folds here
  // (gameLogic deployFoldsShop knows the bench width, the one reason). The shop camera keeps all four cells on screen
  // through the drag, i.e. 「拖回临时区 = 取消」 stays reachable. Every 10-slot bench folds exactly as before.
  const deployFold = deployFoldsShop({
    ownPrep: !!view && viewModeRef.current === 'prep' && showPrep, editable, pen, drag: !!drag, facing: !!facing,
    enabled: playerSettings.prepDeployFold !== false,
    benchSize: benchSizeOf(priv),
  });
  // the shop bar is shown folded (收起; the pen folds it for itself: the player's own state is the one it returns to) —
  // the own prep board then takes the official shop-collapsed camera (public issue #5, gameLogic prepCameraFor);
  // a deploy interaction folds it for the interaction's duration (public issue #602).
  const shopFolded = showShop && (pen ? penRef.current.collapsed : (collapsed || deployFold));
  // the shop bar / board layout's displayed fold: the player's 收起 state, temporarily folded while deploying.
  const barCollapsed = collapsed || deployFold;

  // own board (prep, or a battle field the player fights on) → the stage with the player's overrides; a teammate's
  // board → the plain stage (their overrides are not known here)
  const shownField = showPrep ? null : field;
  const shownMembers = shownField ? ((Array.isArray(pub?.fields) ? pub.fields : []).find((f) => f && f.fieldId === shownField.fieldId)?.players
    || (Array.isArray(shownField.players) ? shownField.players : null)) : null;
  const ownView = showPrep || (shownField ? (shownMembers ? shownMembers.includes(myId) : shownField.fieldId === ownFieldId(myId)) : !watchingOther);
  // every field is fought on the round's battlefield — 联防 too, its terrain, crates and water included (0.2.1, the
  // owner's decision of 2026-10-07; 0.2.0 drew the escaped levels' empty road there and restored the board on leaving)
  useEffect(() => {
    if (!view) return;
    const st = ownView ? ownStage : baseStage;
    if (st) view.setStage(st);
  }, [view, ownView, ownStage, baseStage]);
  // the stage behind the board ON SCREEN — the own one (机变 overrides applied) or, while watching a teammate, the plain
  // one — and how a tapped BOARD tile maps to it (GitHub issue #184: tileClick → gameLogic.terrainInfo). Everywhere but a
  // boss-prep board the two spaces are the same: a 最终攻势 / 隐秘核心 battle renders the stage's own rows (GEO.BOSS_RECT),
  // 联防 / normal rects are stage rows; the boss PREP draws the player's half (stage rows 2–5) as board rows 9–12
  // (render/prepfield.js toDisp), which is exactly gameLogic.fieldTile.
  live.current.terrainStage = ownView ? ownStage : baseStage;
  live.current.terrainTile = showPrep && (deployField === 'bossL' || deployField === 'bossR')
    ? (row, col) => fieldTile(deployField, row, col)
    : (row, col) => [row, col];
  // a battle on screen (not the prep board, not a scouted prep board): its crates and turrets are device UNITS, found by
  // unit; everything else answers by the stage's own device entries (gameLogic.deviceTipAt / deviceInfo, #228)
  live.current.deviceBattle = !!shownField && !shownField.prep;
  const staleFieldRef = useRef(null);
  const enteredFieldRef = useRef(null);
  const enteredViewRef = useRef(null);
  const pressSel = useRef(null);                         // the selected piece when the current field press began
  useEffect(() => {
    if (showPrep) audio.stopPoolSounds();
    return () => audio.stopPoolSounds(); // battle exit or game-screen unmount, including while the renderer loads
  }, [showPrep]);
  useEffect(() => {
    // Read before a view change clears the refs. A later refresh of this same field (g.watch / reshow replaces the
    // field object) must still know which battle the device units already noted belong to.
    const previousFieldId = lastFieldRef.current;
    const previousDevices = deviceUnitsRef.current;
    if (enteredViewRef.current !== view) {
      // A replacement engine has no field, even when the match's m.field object did not change. While it loads,
      // buffer frames instead of sending them to a null/destroyed view; its subscription below asks for fresh meta.
      enteredViewRef.current = view;
      enteredFieldRef.current = null;
      lastFieldRef.current = null;
      viewModeRef.current = null;
      reentryRef.current = null;
    }
    if (!view) return;
    if (showPrep) {
      if (field?.prep) staleFieldRef.current = field; // a prep scouting board is never a battle to enter
      if (viewModeRef.current !== 'prep') {
        audio.stopBondCue('battle');
        // the battle we just left (or whatever was stored before mount) must not be re-entered next combat;
        // an m.field that arrives during prep (the upcoming battle) is a new object and will be entered
        staleFieldRef.current = field;
        const pc = prepCameraFor(pub, myId, shopFolded);
        setCam(pc.kind, pc.opts);
        prepCamSeen.current = prepCamKey;
        viewModeRef.current = 'prep';
        lastFieldRef.current = null;
        enteredFieldRef.current = null;
        reentryRef.current = null;
        setHud(null);
      }
      if (priv) {
        view.setPrep(priv, { editable, canPlace: (uid, target) => canPlace(live.current.placeCtx, uid, target).ok });
        // stored facings (m.private board `dir`); the piece in the direction step shows the wheel's preview instead
        syncPieceDirs(view, priv, live.current.facing?.uid ?? null);
      }
      return;
    }
    const wanted = combat || mode === 'settle' || watchingOther;
    if (!wanted || !field || !field.fieldId || field === staleFieldRef.current || field === enteredFieldRef.current) return;
    if (watchingOther && !combat && field.fieldId !== watching) return; // an older push while switching
    if (lastFieldRef.current && lastFieldRef.current !== field.fieldId) setDetail((d) => (inBattleCard(d) ? null : d));
    enteredFieldRef.current = field;
    lastFieldRef.current = field.fieldId;
    reentryRef.current = null;
    viewModeRef.current = 'battle';
    snapUnitsRef.current = new Map();
    bondTimerSnapRef.current = null;
    const early = evBufRef.current.get(field.fieldId);
    evBufRef.current.delete(field.fieldId);
    // Crates and turrets are absent from a start-of-battle meta and arrive once, as spawn events. Re-entering the
    // same field from a refresh that repeats that meta (the subscription below asks for one) must not drop them.
    const noted = noteDeviceUnits(new Map(), { units: field.units, events: early });
    deviceUnitsRef.current = deviceUnitsForEntry(previousDevices, noted, previousFieldId != null && previousFieldId === field.fieldId);
    // The renderer clears its unit metadata on entry too. Restore known devices there as well as in the card lookup;
    // otherwise their next HP tuple becomes an unknown enemy whose pieceClick consumes the device's tileClick.
    const units = Array.isArray(field.units) ? [...field.units] : [];
    const ids = new Set(units.map((u) => u?.id));
    for (const [id, info] of deviceUnitsRef.current) if (!ids.has(id)) units.push(info);
    view.enterBattle({ ...field, units });
    const earlySnap = snapBufRef.current.get(field.fieldId);
    snapBufRef.current.delete(field.fieldId);
    // a scouted prep board frames like the own prep with the shop folded (the bench row included, app.js camRect);
    // 'prep' expands the rect's top to the hand row
    const kind = field.prep ? 'prep' : (field.kind === 'hidden' ? 'boss' : field.kind || 'normal');
    const pf = (Array.isArray(pub?.fields) ? pub.fields : []).find((f) => f && f.fieldId === field.fieldId);
    const members = Array.isArray(pf?.players) ? pf.players : Array.isArray(field.players) ? field.players : [];
    const sides = field.sides && typeof field.sides === 'object' ? field.sides : null;
    // a scouted board of a boss round's prep (Match.prepFieldMeta: the boss-field rows, `side` = the scouted player's
    // half) is framed by the boss-field prep camera of that half — the leader standing at its spawn (item 55)
    const side = field.prep && (field.side === 'L' || field.side === 'R') ? field.side
      : sides && sides[myId] ? sides[myId] : members.length > 1 && members.indexOf(myId) === 1 ? 'R' : 'L';
    // local simulation (client-side combat) feeds a frame per animation frame: no network jitter buffer
    view.raw?.setLocalFeed?.({ on: !!field.local, speed: field.speed });
    // a lone 联防 helper starts on its own half with the ‹ › pill on that half (全景 stays one press away)
    const helperHalf = field.prep ? null : loneHalf(field);
    setLayer(helperHalf || 'ALL');
    // a lone player's boss field (solo modes, the odd player of a co-op Final Assault: the `_s` templates route every
    // enemy to the left objective) is framed on its own half like the ‹ › half view; pairs start on 全景
    const lone = kind === 'boss' && members.length === 1;
    setCam(kind, helperHalf ? layerCamera(field, helperHalf, side)
      : lone ? { rect: field.rect, side, half: true } : { rect: field.rect, side, ...(field.prep ? { shop: false } : {}) });
    audio.setFieldUnits(field.units);
    if (early && early.length) {
      // replay state-bearing events only (a burst of stale hit sparks / damage numbers would look wrong)
      view.pushEvents(early);
      audio.handleBattleEvents(audioEarly(early));   // (the 'spawn' tuples only: the sound would replay every old death, deploy and cast)
    }
    if (!earlySnap && (field.prep || !combat) && Array.isArray(field.units)) {
      // prep scouting: no battle snapshots follow. A later m.field for this board (the teammate moved) re-enters
      // above and places the units again, including an empty board (GitHub #87).
      view.pushSnapshot({
        fieldId: field.fieldId, gt: 0,
        units: field.units.filter((u) => u && u.id != null).map((u) => [u.id, Number(u.x) || 0, Number(u.y) || 0, u.maxHp || 1, u.maxHp || 1, 0, 0, 0, 0]),
      });
    }
    if (earlySnap) {
      bondTimerSnapRef.current = earlySnap;
      view.pushSnapshot(earlySnap);
      if (Array.isArray(earlySnap.units)) {
        snapUnitsRef.current = new Map(earlySnap.units.filter(Array.isArray).map((t) => [t[0], t]));
      }
      hudRef.current = snapHud(earlySnap);
      setHud(hudRef.current);
    }
  }, [view, showPrep, priv, editable, field, combat, mode, watchingOther, watching, holdSeq]);

  // A finished field has a cosmetic tail; a paused/stalled field retains its combat pose.
  useEffect(() => {
    if (!view || showPrep || !field?.fieldId || field.prep) return;
    const pf = pub?.fields?.find((f) => f.fieldId === field.fieldId);
    const done = field.local ? battleState?.fieldId === field.fieldId && battleState.done : pf?.live === false;
    if (done || field.live === false) view.finishBattle?.();
  }, [view, showPrep, field, battleState?.fieldId, battleState?.done, pub?.fields]);

  // the round start (PR #416 by @Cromemadnd; the maintainer's confirmation from official play, 2026-10-13): the own board's
  // pieces replay their Start clip and landing sound one after another in deployment order — once per round, in 回合开始, on
  // the own board only (gameLogic roundStartReplay). After the wiring effect above, so the view already holds this state's
  // pieces; the round counts as replayed only once the view took the sequence (a view still loading or a board not built
  // yet is asked again on the next render of the phase), and a reconnect or a re-render of the round plays nothing more.
  const replayedRef = useRef(null);
  useEffect(() => {
    const plan = roundStartReplay({ phase, round: pub?.round, replayed: replayedRef.current, ownBoard: showPrep && alive && !spectator, board: priv?.board });
    if (plan && view && view.replayDeploys?.(plan.uids) > 0) replayedRef.current = plan.round;
  }, [view, phase, pub?.round, priv, showPrep, alive, spectator]);

  // battle frames straight from the socket (server-run combat, 20 Hz) or from the local simulation (client-side combat,
  // battle/runner.js, every animation frame) — never through the store. Frames go to the view as received: the game
  // time travels as `gt` and the render engine reads it (render/interp.js frameTime).
  useEffect(() => {
    let last = 0;
    let pending = null;
    const flush = () => { pending = null; last = performance.now(); setHud(hudRef.current); };
    const onFieldMeta = (msg) => {
      if (!msg || typeof msg.fieldId !== 'string') return;
      evBufRef.current.set(msg.fieldId, []);
      snapBufRef.current.delete(msg.fieldId);
      if (msg.fieldId === lastFieldRef.current) {
        reentryRef.current = msg.fieldId;
        bondTimerSnapRef.current = null;
      }
    };
    // the field the view shows now (null while a re-entry of it is pending: its frames are buffered)
    const shownId = () => (reentryRef.current && reentryRef.current === lastFieldRef.current ? null : lastFieldRef.current);
    const onSnap = (snap) => {
      const cur = shownId();
      if (!snap || typeof snap !== 'object') return;
      if (!cur || (snap.fieldId && snap.fieldId !== cur)) {
        if (typeof snap.fieldId === 'string') snapBufRef.current.set(snap.fieldId, snap);
        return;
      }
      bondTimerSnapRef.current = snap;
      view?.pushSnapshot(snap);
      if (Array.isArray(snap.units)) {
        const mp = new Map();
        for (const t of snap.units) if (Array.isArray(t)) mp.set(t[0], t);
        snapUnitsRef.current = mp;
      }
      hudRef.current = snapHud(snap);
      const dt = performance.now() - last;
      if (dt >= HUD_HZ_MS) flush();
      else if (!pending) pending = setTimeout(flush, HUD_HZ_MS - dt);
    };
    const onEv = (msg) => {
      const cur = shownId();
      if (!msg || !Array.isArray(msg.ev)) return;
      if (!cur || (msg.fieldId && msg.fieldId !== cur)) {
        if (typeof msg.fieldId !== 'string') return;
        const buf = evBufRef.current.get(msg.fieldId) || [];
        // only state-bearing tuples are replayed later (see the enter effect)
        for (const e of msg.ev) if (keepEarly(e)) buf.push(e);
        if (buf.length > 1500) buf.splice(0, buf.length - 1500);
        evBufRef.current.set(msg.fieldId, buf);
        if (evBufRef.current.size > 8) evBufRef.current.delete(evBufRef.current.keys().next().value);
        return;
      }
      view?.pushEvents(msg);
      noteDeviceUnits(deviceUnitsRef.current, { events: msg.ev });
      audio.handleBattleEvents(msg.ev);
    };
    // 干员语音 (结算): the own battle's result just came in — the operator's line depends on how it went
    // (完美作战 ⇒ 3星结束行动, 绝境 / 终极 ⇒ 完成高难行动, 有漏怪 ⇒ 非3星结束行动, 一个没杀 ⇒ 行动失败)
    const onResult = (msg) => {
      try {
        if (!msg || !msg.result) return;
        const st = store.get();
        const pid = st.me?.playerId;
        const mine = (pid && msg.result.perPlayer && msg.result.perPlayer[pid]) || null;
        const diff = st.match?.public?.difficulty;
        // the speaker comes from THIS battle's own field (`mine.unitsEnd`), not from the field on screen: watching a
        // teammate used to make THEIR operator say the viewer's line (review on #73). unitsEnd names chess ids: the
        // record the own piece shows gives the operator whose voice bank speaks — a 补位 piece's stand-in (its own
        // voice, like its 选中 line) and a filled 自选 slot's operator (ownShown), else the chess record's charId
        const charId = resultSpeaker(mine, Math.random, (id) => ownShown(id)?.assets?.voice ?? ownShown(id)?.charId ?? null);
        if (!charId) return;
        audio.voice(charId, resultVoiceSlot({
          perfect: !!(mine?.perfect),
          leaked: Array.isArray(mine?.leaked) ? mine.leaked.length : 0,
          killed: mine?.killed ?? msg.result.killed,
          total: mine?.total ?? msg.result.total,
          hard: diff === 'HARD' || diff === 'ABYSS',
        }));
      } catch { /* ignore */ }
    };
    const offs = [net.on('m.field', onFieldMeta), net.on('b.snap', onSnap), net.on('b.ev', onEv)];
    if (battleRunner) offs.push(battleRunner.on('field', onFieldMeta), battleRunner.on('snap', onSnap), battleRunner.on('ev', onEv), battleRunner.on('result', onResult));
    // Metadata must include enemies/tokens spawned before this renderer existed, not only events buffered during
    // loading. Subscribe first so the reshow's metadata and snapshot take the ordinary buffered re-entry path.
    if (view && !showPrep && field?.fieldId) {
      if (field.local) battleRunner?.reshow();
      else if (combat || watchingOther) {
        const who = watchWho?.fieldId === field.fieldId ? watchWho.playerId : null;
        net.request('g.watch', { fieldId: field.fieldId, ...(who ? { playerId: who } : {}) }).catch(() => {});
      }
    }
    return () => { for (const off of offs) { try { off(); } catch { /* ignore */ } } clearTimeout(pending); };
  }, [view]);

  // the prep board moves while prep is shown (a boss round's prep begins, or a teammate left and the pairs changed):
  // the next camera of the own board (the direction wheel sits on a board tile — it closes first)
  useEffect(() => {
    if (prepCamSeen.current === prepCamKey) return;
    prepCamSeen.current = prepCamKey;
    if (!view || viewModeRef.current !== 'prep' || !showPrep) return;
    if (live.current.facing) cancelFacingRef.current();
    setSel(null);
    const pc = prepCameraFor(pub, myId, shopFolded);
    setCam(pc.kind, pc.opts);
  }, [view, prepCamKey, showPrep]);

  // the shop bar folded (收起) or unfolded on the own prep board (public issue #5: the board did not grow, while the
  // battle and scouting views had no bar to make room for): the official shop-collapsed camera or the shop camera
  // again, flown like any camera change. Never over the pen or a teammate's board or in battle; a hand-made fold is
  // deferred while a piece is dragged or its direction is chosen (the drop target and the wheel sit on tiles of the
  // camera in use) and this effect runs again when that ends (gameLogic foldCamera). Picking reads the camera of
  // every frame (render/pick.js). A deploy interaction is the opposite (public issue #602, gameLogic
  // deployFoldsShop) while 设置「部署时收起商店」 is on: it zooms to the shop-collapsed camera as soon as the piece is
  // picked up, for the drag and the wheel's whole duration, and restores the player's own shop state when it ends.
  // Turning the setting off mid-drag releases that zoom on this one frame even while the piece is still held
  // (deployZoomedRef); later frames of the same drag do not, so a hand-made 收起 still waits. Opening 敌方情报
  // during the held drag makes that release frame return null; the zoom stays owed until the pen closes
  // (deployZoomRemember). [ASSUMED] no official source settles that order.
  useEffect(() => {
    const step = deployZoomStep(deployZoomedRef.current, deployFold);
    const next = prepDeployCamera({
      pub, myId, deployFold, releaseDeploy: step.release, folded: shopFolded,
      ownPrep: !!view && viewModeRef.current === 'prep' && showPrep,
      pen, busy: !!drag || !!facing, current: camRef.current,
    });
    // a null release because the pen is open stays owed; a null only because the camera already
    // matches the player's fold spends it. [ASSUMED]
    deployZoomedRef.current = deployZoomRemember(step, { next, pen });
    // the fold zoom and the restore fly with the short FOLD_CAMERA_MS, not a generic camera flight
    if (next) setCam(next.kind, { ...next.opts, ms: FOLD_CAMERA_MS });
  }, [view, deployFold, shopFolded, showPrep, pen, !!drag, !!facing, prepCamKey]);

  // 联防 / 最终攻势: the ‹ › pill moves the camera between the field's halves and 全景 (research 09 §3.1)
  useEffect(() => {
    if (!view || !field || !field.local || !isCombatPhase(phase)) return;
    if (!cameraLayers(field, pub, myId).length) return;
    const kind = field.kind === 'hidden' ? 'boss' : field.kind;
    setCam(kind, layerCamera(field, layer, sidesOf(field)[myId] || 'L'));
  }, [layer]);

  // 前往查看 of a teammate on a two-half shared field (a 联防 leaker / an eliminated spectator tapping a helper or a pair
  // player): the camera goes to that player's half, so the ‹ › pill reads "👁 name" like the strip's tag (DESIGN §20.15;
  // official observing targets a player, research 09 §3.1). Once per pick and per field entered (entering resets 全景).
  const whoAppliedRef = useRef({ who: null, field: null });
  useEffect(() => {
    const who = watchWho;
    if (!view || !who || !field || field.fieldId !== who.fieldId || !field.local || !isCombatPhase(phase)) return;
    const A = whoAppliedRef.current;
    if (A.who === who && A.field === field) return;
    whoAppliedRef.current = { who, field };
    const k = playerLayer(field, pub, myId, who.playerId);
    if (!k) return;
    setLayer(k);
    // the camera directly too: when the layer state already equals k the [layer] effect would not run
    setCam(field.kind === 'hidden' ? 'boss' : field.kind, layerCamera(field, k, sidesOf(field)[myId] || 'L'));
  }, [view, watchWho, field, phase]);

  // graceful degradation: without WebGL / the render engine the DOM view takes over — say so once per match
  const fallbackNotified = useRef(false);
  useEffect(() => {
    if (viewKind !== 'fallback' || fallbackNotified.current) return;
    let asked = null;
    try { asked = new URLSearchParams(globalThis.location?.search || '').get('render'); } catch { asked = null; }
    if (asked === 'fallback' || globalThis.__SP_RENDER__ === 'fallback') return;
    fallbackNotified.current = true;
    toast(t('渲染器暂时未能加载，已切换为简化视图（功能不受影响，可刷新重试）'), 'info', { ttl: 5000 });
  }, [viewKind]);

  // phase changes: banners, sounds, resets
  const phaseKey = `${phase}:${pub?.round}`;
  const prevPhase = useRef(null);
  const resultSeq = useRef(0);                           // re-keys the result box (ResultDialog) at every SETTLE
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (prev === phase) return;
    const b = phaseBanner(phase, pub, { alive, spectator });
    // BATTLE_CHECK: the official 协议启动！ screen once its sprites are in (ui/protocolBoot.js); 最终攻势 / 隐秘核心已解锁
    // open with the official plates once their art is in (ui/bossPlates.js); else 回合开始 has the round plate
    // (回合 NN · 获得 +N; 观战中 under it for a watcher, from the banner), 联防 a plate with the banner's words
    // (ui/matchPopups.js); the other phases keep the banner. The screen and the plates replace a banner still on screen
    // from a phase shorter than it (everyone ready at once; the dev mock opening at PREP)
    const plate = phasePopupOf(phase, b);
    if (phase === PHASE.BATTLE_CHECK && bootArtReady()) { setBanner(null); setBoot((b) => (b && b.key === phaseKey ? b : { key: phaseKey, at: Date.now() })); }
    else if (phase === PHASE.FINAL_ASSAULT && bossPlateArtReady()) { setBanner(null); setBossPlate({ kind: 'final', ...finalPlateRows(pub), key: phaseKey }); }
    else if (phase === PHASE.HIDDEN_CORE && bossPlateArtReady()) { setBanner(null); setBossPlate({ kind: 'core', key: phaseKey }); }
    else if (phase === PHASE.ROUND_START && b && pub?.round > 0) {
      setBanner(null);
      setRoundPop({ round: pub.round, left: roundsToBoss(pub), sub: b.sub, watching: spectator || !alive, key: phaseKey });
    } else if (plate) setBanner({ ...plate, plate: true, key: phaseKey });
    else if (b) setBanner({ ...b, key: phaseKey });
    if (phase === PHASE.ROUND_START) audio.sfx('roundStart');
    else if (phase === PHASE.PREP) audio.sfx('rest', { volume: 0.7 });
    else if (phase === PHASE.COMBAT) audio.sfx('battleStart');
    else if (phase === PHASE.UNITE) audio.sfx('defenceUnite');
    else if (phase === PHASE.FINAL_ASSAULT) audio.sfx(solo ? 'bossRoundSingle' : 'bossRoundTeam');
    else if (phase === PHASE.HIDDEN_CORE) audio.sfx('bossRoundSecret');
    else if (phase === PHASE.SP_DRAFT) audio.sfx('draft');
    else if (phase === PHASE.SETTLE) {
      // the official 战斗结束 sound and result box (GitHub #235, PR #112 by @Convey123; ui/gameLogic/phases.js): the LP this
      // round cost ME — after a 联防 the authority's own charge (m.public.uniteResult.losses: a leaker pays for the
      // survivors, not for its own battle's leaks), else the own battle's as kept while it ran (roundLossRef)
      const kept = roundLossRef.current;
      roundLossRef.current = null;
      const cost = kept && kept.round === pub?.round ? kept : null;
      const sfx = battleOverSfx(cost, pub?.uniteResult?.losses?.[myId]);
      if (sfx) audio.sfx(sfx);
      const box = uniteResultBox(pub?.uniteResult, myId) || battleResultBox(cost);
      resultSeq.current += 1;
      if (box) setResultBox({ ...box, key: `result:${pub?.round}:${resultSeq.current}` });
    }
    // the server resets every watcher to its own field on phase changes — but an eliminated player / spectator seat
    // keeps the prep board it follows from 回合开始 through 机变 and 休整期 (Match._followScout re-points it only at the
    // round start): resetting here would fly the camera home and back at every prep phase (item 56)
    const keepScout = (phase === PHASE.SP_DRAFT || phase === PHASE.PREP) && (!alive || spectator)
      && typeof live.current.watching === 'string' && live.current.watching.startsWith('n:');
    if (!keepScout) {
      setWatching(null);
      setWatchWho(null);
    }
    // the pen is a 休整期 view: leaving prep returns the camera (the next setCam would, too)
    if (phase !== PHASE.PREP && penRef.current.on) togglePenRef.current(false);
    // a battle unit's panel (live HP of a unit of the fight that just ended) never outlives its battle
    if (!isCombatPhase(phase) && phase !== PHASE.SETTLE) setDetail((d) => (inBattleCard(d) ? null : d));
    if (isCombatPhase(phase)) { setCollapsed(false); setDrag(null); view?.highlightTiles(null, null); }
    setSel(null);
    if (phase !== PHASE.PREP) setRewardMin(false);
    setSpBusy(null);
  }, [phaseKey]);
  // 协议启动！ fades once BATTLE_CHECK is over (ProtocolBoot `leaving`) — not before BOOT_MIN_MS, so its animation plays
  // whole after the held draft screen (normally both end together, see DRAFT_HOLD_MS) — then goes; the round plate
  // comes in as it starts to leave, with the HUD's entry (hudIn, below) — over a top bar already coming in —, inside
  // 回合开始's 2 s
  const bootDone = !!boot && phase !== PHASE.BATTLE_CHECK;
  const [bootLeaving, setBootLeaving] = useState(false);
  useEffect(() => {
    if (!bootDone) return undefined;
    let out = 0;
    const id = setTimeout(() => {
      setBootLeaving(true);
      out = setTimeout(() => { setBoot(null); setBootLeaving(false); }, BOOT_LEAVE_MS);
    }, Math.max(0, (boot.at || 0) + BOOT_MIN_MS - Date.now()));
    return () => { clearTimeout(id); clearTimeout(out); };
  }, [bootDone]);
  // 进场 (PR #827; the maintainer's decision of 2026-10-21): the HUD waits hidden only while 协议启动！ is on screen and
  // comes in as soon as it starts to leave (ProtocolBoot `leaving`), so the first round's 回合开始 kettles and plate play
  // over a visible top bar — the event's top bar is up from the end of 协议启动 (video 7:51) through the round-1 kettles
  // (7:55–7:58) and plate (7:57–8:01). It waits for 协议启动！ alone, never for the plate. A plugin window over
  // BATTLE_CHECK hides 协议启动！ (`boot && !hasOffers` below), so the HUD is not held behind that veil either. Without
  // the art pack (no `boot`) or with reduced motion the HUD is simply there. [ASSUMED] the entry motion itself — its
  // order and its ~1.2 s (css/screens/game.css 进场) — read off the footage by the PR's author, and starting it as the
  // fade starts rather than when it ends. The HUD comes in once per 协议启动！ (`hudCame`, its boot.key): when a plugin
  // window over BATTLE_CHECK closes, 协议启动！ shows again for its fade, and the HUD that came in behind the window
  // stays (l2 review nit: it used to hide and play the whole entry a second time).
  const bootShown = !!boot && !hasOffers && !bootLeaving;
  const hudCame = useRef(null);
  const [hudIn, setHudIn] = useState(() => (bootShown && !reducedMotion() ? 'wait' : null)); // null | 'wait' | 'enter'
  useEffect(() => {
    if (bootShown) { if (!reducedMotion() && hudCame.current !== boot.key) setHudIn('wait'); return; }
    if (boot) hudCame.current = boot.key;
    setHudIn((s) => (s === 'wait' ? 'enter' : s));
  }, [bootShown]);
  useEffect(() => {
    if (hudIn !== 'enter') return undefined;
    const id = setTimeout(() => setHudIn(null), 1200);
    return () => clearTimeout(id);
  }, [hudIn]);

  // what the round start paid (the round plate's 获得 +N): the funds this round's ROUND_START shows against the funds the
  // phase before it opened with — nothing is bought in SETTLE / BATTLE_CHECK, so that is the balance before the income,
  // whichever of m.public (the phase) and m.private (the funds) arrives first. null until both are known (a reload).
  const fundsRef = useRef({ key: null, open: null, base: null, round: null, now: null });
  {
    const f = fundsRef.current;
    const v = Number.isFinite(priv?.funds) ? priv.funds : null;
    if (f.key !== phaseKey) {
      if (phase === PHASE.ROUND_START) { f.round = pub?.round ?? null; f.base = f.open; f.now = null; }
      f.key = phaseKey;
      f.open = v;
    }
    if (phase === PHASE.ROUND_START && v != null) f.now = v;
  }
  const roundGain = (() => {
    const f = fundsRef.current;
    return roundPop && f.round === roundPop.round && f.base != null && f.now != null ? Math.max(0, f.now - f.base) : null;
  })();

  // the run's end in the server's last pause before RESULT (ui/bossPlates.js endPlateOf: the hidden round over, the team
  // fallen in the 最终攻势 or eliminated at a settlement — 模拟中断 then takes the result box's place); never delays RESULT
  useEffect(() => { preloadBossPlateArt(); }, []);
  const endKind = bossPlateArtReady() ? endPlateOf(phase, pub) : null;
  useEffect(() => {
    if (!endKind) return;
    setResultBox(null);
    setBossPlate({ kind: 'end', end: endKind, key: `end:${phaseKey}` });
  }, [endKind, phaseKey]);

  useEffect(() => {
    setPersonalBusy((b) => b?.choiceId === personalChoice?.id ? b : null);
    if (!personalChoice) return;
    setSel(null);
    setDetail(null);
    setArmedCard(null);
    setDrag(null);
    view?.highlightTiles(null, null);
    cancelFacingRef.current();
  }, [personalChoice?.id, view]);

  // a reload / reconnect while watching a teammate's battle after the own one (client-side combat): the server resends
  // the watched field, the fresh screen adopts it as watched once per battle — the observing pill, 返回战场 and the own
  // row work again, and the bond strip's "👁 name" matches the HUD (battle/observe.js resumedWatch)
  const seenBattleRef = useRef(null);
  useEffect(() => {
    const r = resumedWatch(battleState, { pub, myId, alive, watching, seen: seenBattleRef.current });
    seenBattleRef.current = r.seen;
    if (r.fieldId) setWatching(r.fieldId);
  }, [battleState?.battleId, battleState?.loading, !!pub]);

  // timer ticks (≤ 10 s) while the player still has something to do
  const cd = countdownState(pub?.deadline, serverNow(), total);
  useTicker(cd.remain != null && cd.remain <= 10 ? 1000 : 0);
  const lastTick = useRef(null);
  useEffect(() => {
    if (cd.remain == null || cd.remain > 10 || cd.remain === lastTick.current) return;
    lastTick.current = cd.remain;
    const busyPrep = phase === PHASE.PREP && priv && !priv.ready && alive;
    const myPick = sp && (solo || sp.turnPid === myId) && !sp.pickOf.has(myId);
    if ((busyPrep || myPick) && cd.remain > 0) audio.sfx('timer', { volume: 0.6 });
  });

  // your turn cue in the 机变 draft, and the official 轮到你选 disc over the cards (ui/turnPopup.js) once its art is in —
  // a shared draft's turn, and a solo draft as it opens (the maintainer's decision of 2026-10-22, decision 7 extended: as
  // the strategy draft's 请选择策略 band, screens/bandDraft.js). The cue comes due with the turn and plays once no phase
  // banner or plate is on screen (the 机变阶段 banner that opens the draft hid the disc's words: §35.18's leftover); a pick
  // (or the turn moving on) before then drops it. The wait runs per overlay (overlayKey): the round plate still up from
  // ROUND_START holds the banner back (the server's ROUND_START is 2 s, the plate 1.98 s: a plate mounted late, or a slow
  // phone, has the turn come under it), so the plate gets at most TURN_CUE_PLATE_WAIT_MS, then the banner as it mounts
  // its own TURN_CUE_WAIT_MS — never timed from the turn alone. [ASSUMED] the order and the bounds
  const spMine = !!sp && (solo || sp.turnPid === myId) && !sp.pickOf.has(myId);
  const [turnPop, setTurnPop] = useState(0);
  const [turnDue, setTurnDue] = useState(0);             // > 0: the cue is waiting to play (re-counted per turn)
  useEffect(() => { preloadTurnPopupArt(); }, []);
  useEffect(() => { if (spMine) setTurnDue((n) => n + 1); else setTurnDue(0); }, [spMine]);
  const overlayKey = hasOffers ? '' : roundPop ? `r:${roundPop.key}` : banner ? `b:${banner.key}` : '';
  useEffect(() => {
    if (!turnDue) return undefined;
    const play = () => {
      setTurnDue(0);
      audio.sfx('yourTurn');
      if (turnPopupArtReady() && !reducedMotion()) setTurnPop((n) => n + 1);
    };
    if (!overlayKey) { play(); return undefined; }
    const id = setTimeout(play, overlayKey.startsWith('r:') ? TURN_CUE_PLATE_WAIT_MS : TURN_CUE_WAIT_MS);
    return () => clearTimeout(id);
  }, [turnDue, overlayKey]);

  // promotion (merge reward offered) and bond activation cues; a special refresh's offer (凯瑟琳 定向投放 …) plays the
  // shop's refresh sound instead of the promotion cue
  const offerCue = priv?.shop?.rewardOffer ? (priv.shop.rewardOffer.source === 'special' ? 'refresh' : 'merge') : null;
  useEffect(() => { if (offerCue) audio.sfx(offerCue); }, [offerCue]);
  // a shop / reward card armed for a purchase that completes a merge lights the tile its elite will take (the deployed
  // copy that deploys first — PRTS 卫戍协议/帮助 "若消耗已部署至作战区的干员，则发送至作战区对应位置", gameLogic.mergeTarget)
  const mergeAt = armedCard?.kind === 'chess' && editable && showPrep ? mergeTarget(priv, armedCard.id, gd.chess) : null;
  const mergeAtKey = mergeAt ? `${mergeAt.row},${mergeAt.col}` : '';
  useEffect(() => {
    if (!view) return;
    try { view.highlightTiles(mergeAt ? [[mergeAt.row, mergeAt.col]] : [], MERGE_HL); } catch { /* cosmetic */ }
  }, [view, mergeAtKey]);
  const activeBonds = (priv?.bonds || []).filter((b) => b && b.active).length;
  const prevActive = useRef(activeBonds);
  useEffect(() => {
    // a layer gain of the same update already started the cue (audio.bondCueRecent): keep it, don't restart it
    if (activeBonds > prevActive.current && phase === PHASE.PREP && !audio.bondCueRecent('prep')) audio.sfx('bondUp', { volume: 0.7, scope: 'prep' });
    prevActive.current = activeBonds;
  }, [activeBonds]);

  // emote bubbles (and a sound for teammates' emotes)
  const bubbleMs = (gd.config?.timers?.chatBubble ?? 3) * 1000;
  const bubbles = activeBubbles(emotes, Date.now(), bubbleMs);
  useTicker(bubbles.size ? 500 : 0); // re-render only while a bubble is showing (to expire it)
  const lastEmote = useRef(emotes.length ? emotes[emotes.length - 1].seq : 0);
  useEffect(() => {
    const e = emotes[emotes.length - 1];
    if (e && e.seq > lastEmote.current) { lastEmote.current = e.seq; if (e.playerId !== myId) audio.sfx('emote', { volume: 0.6 }); }
  }, [emotes]);

  // ---- actions ----------------------------------------------------------------------------------------------
  const buy = useCallback(async (i) => {
    // 规程 指令瞄准中：a tap on a shop slot is the target of a SHOP_SLOT command (the server's whitelist decides), and
    // nothing is bought. A slot that is not in the whitelist is refused, never sent.
    if (live.current.aim && live.current.aimPick?.({ slot: i })) return false;
    // Clicks and hotkeys share this guard while the same slot's purchase is awaiting a reply.
    if (buyPending.current.has(i)) return false;
    buyPending.current.add(i);
    try { return await actions.buy(i); }
    finally { buyPending.current.delete(i); }
  }, []);
  const removeSpectator = useCallback((playerId) => actions.removeSpectator(playerId), []);
  // 准备 with funds left asks first: the prep's end wipes them (community report #4; not 坎诺特, not at 0 funds, not
  // under AI 托管 — gameLogic.readyFundsPrompt). The button and Space both come here.
  const askingReady = useRef(false);
  const toggleReady = useCallback(async (r) => {
    const L = live.current;
    const me = Array.isArray(L.pub?.players) ? L.pub.players.find((p) => p && p.playerId === L.myId) : null;
    const ask = r ? readyFundsPrompt(L.priv, { keptBands: data.get('config')?.economy?.leftoverFundsKeptByBands, autoplay: !!me?.autoplay }) : null;
    if (ask) {
      if (askingReady.current) return;
      askingReady.current = true;
      const ok = await confirmDialog(ask);
      askingReady.current = false;
      const now = live.current;
      if (!ok || now.pub?.phase !== PHASE.PREP || now.priv?.ready) return;
    }
    setReadyBusy(true);
    await actions.ready(r);
    setReadyBusy(false);
  }, []);
  // the prep ended (timer) while the question was open: drop it — the funds are gone either way
  useEffect(() => { if (phase !== PHASE.PREP && askingReady.current) closeAllDialogs(); }, [phase]);

  /** 出售 (operators, underframe +N) / 销毁 (items and Arts, confirmed: they cannot be sold). */
  const sellPiece = useCallback(async (piece) => {
    if (!piece) return false;
    const closeIt = () => { setDetail((d) => (d?.kind === 'piece' && d.uid === piece.uid ? null : d)); setSel((x) => (x && x.uid === piece.uid ? null : x)); };
    if (piece.kind === 'item') {
      // 炸惊「可兑现」道具（板藤 / 高卢银行支票）：m.private 的 piece.cash > 0 ⇒ 卖掉它就是兑现计数里的资金 —— 服务端
      // economy.js 的 sell 正是这张白名单，所以这里走 g.sell，不走 g.destroy（销毁只会白扔这张卡、计数器还留着）。
      // 官方四档 / 湮灭 / 超限 / 决斗的 piece 视图没有 cash 这个键 ⇒ 下面那条销毁路径逐字不变。
      if (piece.cash > 0) {
        if (await actions.sell(piece.uid)) { closeIt(); return true; }
        return false;
      }
      // an equipped item is locked (the server refuses g.destroy): replacing it is the equip-replace dialog's job
      if (!itemDestroyable(live.current.placeCtx, piece.uid)) { toast(t('已配发的装备无法销毁'), 'warn'); audio.sfx('error', { volume: 0.5 }); return false; }
      const it = data.lookup('items', piece.id);
      const ok = await confirmDialog({ title: t('销毁道具'), text: t('道具无法出售。确定要销毁「{name}」吗？', { name: it?.name || t('道具') }), okText: t('销毁'), danger: true });
      if (ok && await actions.destroy(piece.uid)) { closeIt(); return true; }
      return false;
    }
    if (await actions.sell(piece.uid)) { closeIt(); return true; }
    return false;
  }, []);

  // The watched field only changes once the server accepted g.watch: a refused target (an eliminated teammate, the
  // other pair's boss field) must not move the eye icon / switcher label away from what is actually on screen.
  // `playerId`: the teammate picked (a team row) — a shared field shows two players, the strip follows the picked one
  // (DESIGN §20.15); null for a field picked as such (the legacy switcher).
  const requestWatch = useCallback(async (fid, playerId = null) => {
    const prev = live.current.watching;
    const prevWho = live.current.watchWho;
    const who = playerId ? { fieldId: fid, playerId } : null;
    setWatching(fid);
    setWatchWho(who);
    const ok = await actions.watch(fid, playerId);
    if (!ok) {
      setWatching((w) => (w === fid ? prev : w));
      setWatchWho((w) => (w === who ? prevWho : w));
    }
    return ok;
  }, []);

  /** Back to the own field (返回战场 / the own row). */
  const backHome = useCallback(() => {
    const L = live.current;
    if (L.watching && L.watching !== L.home) {
      const target = isCombatPhase(L.pub?.phase) ? L.home : ownFieldId(L.myId);
      // client-side combat without an own field to go back to (a 联防 leaker, an eliminated player): the screen keeps
      // the field it shows — g.watch of a field that does not exist would only be refused (an error toast); an
      // eliminated player / spectator seat has no prep board of its own either
      const combatNow = isCombatPhase(L.pub?.phase);
      const exists = combatNow ? (!isClientCombat(L.pub) || (Array.isArray(L.pub?.fields) && L.pub.fields.some((f) => f && f.fieldId === target)))
        : (L.alive && !L.spectator);
      if (exists) actions.watch(target);
    }
    setWatching(null);
    setWatchWho(null);
  }, []);

  const watchPlayer = useCallback((p) => {
    const L = live.current;
    if (isClientCombat(L.pub)) {
      const observing = !!L.watching && L.watching !== L.home && L.watching !== ownFieldId(L.myId);
      const t = observeTarget(p, L.pub, L.myId, { observing, ownDone: L.localDone });
      if (t.back) { backHome(); return; }
      if (t.reason) { toast(t.reason, 'warn'); audio.sfx('error', { volume: 0.5 }); return; }
      if (t.fieldId) requestWatch(t.fieldId, p.playerId);
      return;
    }
    const self = p.playerId === L.myId;
    if (self) {
      // (an eliminated player / spectator seat has no prep board of its own to ask for: item 56)
      const combatNow = isCombatPhase(L.pub?.phase);
      if (L.watching && L.watching !== L.home && (combatNow || (L.alive && !L.spectator))) actions.watch(combatNow ? L.home : ownFieldId(L.myId));
      setWatching(null);
      setWatchWho(null);
      return;
    }
    const t = watchTarget(p, L.pub, L.myId);
    if (t.reason) { toast(t.reason, 'warn'); audio.sfx('error', { volume: 0.5 }); return; }
    requestWatch(t.fieldId, p.playerId);
  }, []);

  const watchField = useCallback((fid) => { requestWatch(fid); }, []);

  // an eliminated player or a spectator seat follows a player through every phase reset (community report of
  // 2026-10-06, item 56; the idea of PR #189): the server pushes that player's prep board (Match._followScout) — the one
  // it last watched, else the first player still in — and the screen adopts it like a 前往查看 tap, once per phase and
  // board (a 返回战场 this phase is not overridden; a row switches to another player, who is followed from then on).
  // Until 0.2.0 every round's reset dropped an eliminated player onto its own empty board (a spectator seat asked for
  // the first player itself).
  const followRef = useRef(null);
  useEffect(() => {
    const fid = followedScout({ field, watching, alive, spectator, myId });
    if (!fid || !pub) return;
    const key = `${phaseKey}:${fid}`;
    if (followRef.current === key) return;
    followRef.current = key;
    // the phase reset's render (watching null) ran the own-prep branch with this scout meta in `field` and marked it
    // stale: un-mark it, or the enter effect refuses it and the board stays blank until the player moves (PR #189)
    if (staleFieldRef.current === field) staleFieldRef.current = null;
    setWatching(fid);
    setWatchWho({ fieldId: fid, playerId: fid.slice(2) });
  }, [field, pub, watching, alive, spectator, phaseKey, myId]);

  // ---- view events (drag & drop, clicks) ----------------------------------------------------------------------
  useEffect(() => {
    if (!view) return undefined;
    let moveOff = null;
    // the drop target is the tile under the pointer (render/drag.js; an item dropped on a unit's tile equips that unit —
    // user playtest #4 item 1); `tile` = the last target tile (tileHover), `released` = the pointer went up (not a cancel)
    const ptr = { released: false, tile: null };
    const lookups = { getChess: ownChess, getToken: gd.token, getItem: gd.item, chessRecord: (rec) => deployedRecord(rec, live.current.priv, ownChess, gd.backups) };
    const runIntent = async (intent) => {
      const L = live.current;
      if (intent.confirmReplace) {
        // both slots used: the player picks the equipped item to destroy (cancel ⇒ nothing is sent)
        const request = replaceRequest(L.placeCtx, intent, ownShown, L.placeCtx.getItem);
        if (request) {
          const uid = await openReplaceRef.current(request);
          if (!Number.isInteger(uid)) { audio.sfx('back', { volume: 0.5 }); return; }
          const r = replaceIntent(intent, uid);
          await actions.equip(r.fields.itemUid, r.fields.targetUid, r.fields.replaceUid);
          return;
        }
      }
      const f = intent.fields;
      if (intent.t === 'g.move') await actions.move(f.uid, f.to);
      else if (intent.t === 'g.equip') await actions.equip(f.itemUid, f.targetUid);
      else if (intent.t === 'g.art') await actions.art(f.itemUid, f.row, f.col);
    };
    const refuse = (reason) => {
      audio.sfx('error', { volume: 0.5 });
      if (reason) toast(reason, 'warn');
    };
    const endDrag = () => {
      moveOff?.(); moveOff = null;
      setDrag(null);
      view.highlightTiles(null, null);
    };
    /** Open the direction wheel for a legal board drop (the piece stays on the tile meanwhile). */
    const openFacing = (entry, t) => {
      const piece = entry.piece;
      const rec = piece.kind === 'item' ? gd.item(piece.id) : piece.kind === 'token' ? gd.token(piece.id) : ownShown(piece.id);
      holdPiece(view, piece.uid, { row: t.row, col: t.col });
      setSel(null);
      setFacing({ uid: piece.uid, piece, row: t.row, col: t.col, grid: previewGrid(lookups, piece), name: rec?.name || '' });
      audio.sfx('pick', { volume: 0.5 });
    };
    const offs = [
      view.on('pieceDragStart', (e) => {
        const L = live.current;
        const entry = L.placeCtx?.pieces.get(e?.uid);
        if (!entry || !L.editable || (L.duelRoom && duelAimActive())) return;
        audio.sfx('pick', { volume: 0.6 });
        setSel(null);
        // a new placement: a piece's detail card (right-click / long-press) would sit beside the wheel showing another unit
        setDetail((d) => (d?.kind === 'piece' ? null : d));
        setDrag({ uid: entry.piece.uid, kind: entry.piece.kind, id: entry.piece.id, area: entry.area });
        const { legal } = boardTargets(L.placeCtx, entry.piece.uid);
        view.highlightTiles(null, null);
        view.highlightTiles(legal, 'legal');
        ptr.released = false; ptr.tile = null;
        // capture phase: marked before the drag controller (canvas listener) ends the drag
        const onUp = () => { ptr.released = true; };
        window.addEventListener('pointerup', onUp, { passive: true, capture: true });
        moveOff = () => window.removeEventListener('pointerup', onUp, { capture: true });
      }),
      view.on('tileHover', (t) => { ptr.tile = t && typeof t === 'object' ? t : null; }),
      view.on('pieceDrop', async (e) => {
        endDrag();
        const L = live.current;
        if (!e || !L.editable || (L.duelRoom && duelAimActive())) return;
        const entry = L.placeCtx?.pieces.get(e.uid);
        if (!entry) return;
        const t = e.target || {};
        if (t.area === 'outside') return; // no drag-to-sell (research 09 §5): the piece goes back
        const res = canPlace(L.placeCtx, e.uid, t);
        if (needsFacing(L.placeCtx, e.uid, t, res)) { openFacing(entry, t); return; }
        const intent = dropIntent(L.placeCtx, e.uid, t);
        if (!intent) {
          if (res.code && res.code !== 'ALREADY') refuse(res.reason);
          return;
        }
        await runIntent(intent);
      }),
      view.on('pieceDragEnd', (e) => {
        // a cancelled drag (no pieceDrop) must not leave the highlights behind; a release on a tile that takes nothing
        // (the drag controller found no legal target there) says why
        const released = ptr.released;
        const tile = ptr.tile;
        endDrag();
        const L = live.current;
        if (!e || e.dropped || !released || !L.editable) return;
        const src = L.placeCtx?.pieces.get(e.uid);
        if (!src) return;
        const onOwnSlot = !!tile && ((src.area === 'board' && tile.area === 'board' && tile.row === src.row && tile.col === src.col)
          || (src.area !== 'board' && tile.area === src.area && (tile.idx ?? tile.col) === src.idx));
        if (onOwnSlot) return; // put back where it was
        const reason = dropFailureReason(L.placeCtx, e.uid, tile);
        if (reason) refuse(reason);
      }),
      view.on('pieceClick', (e) => {
        if (!e) return;
        audio.sfx('click', { volume: 0.4 });
        // 决斗模拟 M5#12：效果发动选靶中 —— 这一击就是弃牌 / 献祭 / 目标，别的什么都不做
        if (duelAimActive()) { duelAimPiece(e, duelAimApi); return; }
        // 规程 指令瞄准中：a tap on a legal piece is the target (the server's whitelist decides), and nothing else of
        // this tap happens — no detail card, no selection.
        if (live.current.aim && Number.isInteger(e.uid) && live.current.aimPick?.({ uid: e.uid })) return;
        // 决斗模拟 · 动作坞的「装备」：装备在等一个目标干员。落在场上的干员 = 既有 dropIntent → runIntent
        // （g.equip，两格已满时自己弹换装对话框），装备本身不能当目标，点别处继续等。
        if (live.current.dockPick && live.current.dockPick.op === 'equip' && Number.isInteger(e.uid)) {
          const pick = live.current.dockPick;
          const occ = live.current.placeCtx.pieces.get(e.uid);
          if (occ && occ.area === 'board' && occ.piece.uid !== pick.uid) {
            const target = { area: 'board', row: occ.row, col: occ.col };
            const res = canPlace(live.current.placeCtx, pick.uid, target);
            if (res.ok) {
              setDockPick(null);
              const intent = dropIntent(live.current.placeCtx, pick.uid, target);
              if (intent) runIntent(intent);
              return;
            }
            refuse(res.reason);
            return;
          }
        }
        // an enemy of the preview pen (research 09 §2.2 "Intel": tap it for its detail card)
        const penKey = previewEnemyKey(e);
        if (penKey) { setDetail({ kind: 'enemy', id: penKey }); return; }
        if (e.unitId != null || e.unit) { setDetail({ kind: 'unit', unit: e.unit || null, unitId: e.unitId, uid: e.uid, prepMapChar: e.prepMapChar === true }); return; }
        if (!Number.isInteger(e.uid)) return;
        setDetail({ kind: 'piece', uid: e.uid });
        // a tap selects an own piece (underframe + range); right-click / long-press only opens its detail card. A tap on
        // the piece that was selected when the press started deselects it.
        const L = live.current;
        if (e.detail || e.button === 2 || !L.editable || L.facing) return;
        const wasSel = pressSel.current === e.uid;
        pressSel.current = null;
        setSel(wasSel ? null : { uid: e.uid });
        if (wasSel) setDetail((d) => (d?.kind === 'piece' && d.uid === e.uid ? null : d));
      }),
      // a tap on the ground itself: a stage device on the tile (阻隔工事 / “双眼皮” / 射击台 / 源石流发生装置: GitHub #228, PR
      // #229) explains itself first — the renderer's pick skips devices, so the tap lands here —, then a special terrain
      // tile (GitHub issue #184 「建议加入对于特殊地形的单击信息提示」) — 活性源石 / 沼泽 / 排气格栅 / 深水区 / 红蓝门 /
      // 传送, with the numbers of the stage behind the board. An ordinary tile (road / floor / wall) says nothing, so the
      // press keeps its other meanings (deselect, close).
      view.on('tileClick', (t) => {
        if (!t || !Number.isInteger(t.row) || !Number.isInteger(t.col)) return;
        // 决斗模拟 M5#12：效果发动选靶中 —— 这一格就是落点
        if (duelAimActive()) { duelAimTile(t, duelAimApi); return; }
        const L = live.current;
        // 规程 指令瞄准中：a tap on a legal tile is the target; a tap anywhere else is refused, never sent.
        if (L.aim && L.aimPick?.({ row: t.row, col: t.col })) return;
        // 决斗模拟 · 动作坞的「上场」：点过动作之后，战场上的一个合法格就是落点。判定 / 高亮 / 方向轮 / 意图全部复用
        // 拖放那一套（canPlace → needsFacing → dropIntent → 既有 g.move），不新增协议；不合法的格子只说原因、继续等。
        if (L.dockPick && L.dockPick.op === 'deploy') {
          const uid = L.dockPick.uid;
          const target = { area: 'board', row: t.row, col: t.col };
          const res = canPlace(L.placeCtx, uid, target);
          if (!res.ok) { refuse(res.reason); return; }
          const entry = L.placeCtx.pieces.get(uid);
          setDockPick(null);
          if (needsFacing(L.placeCtx, uid, target, res)) { openFacing(entry, target); return; }
          const intent = dropIntent(L.placeCtx, uid, target);
          if (intent) runIntent(intent);
          return;
        }
        const [row, col] = L.terrainTile(t.row, t.col);
        const device = L.deviceBattle
          ? deviceTipAt(L.terrainStage, row, col, { units: [...deviceUnitsRef.current.values()], snap: snapUnitsRef.current })
          : deviceInfo(L.terrainStage, row, col);
        if (device) {
          audio.sfx('click', { volume: 0.4 });
          setSel(null);
          setDetail({ kind: 'device', device });
          return;
        }
        const info = terrainInfo(L.terrainStage, row, col);
        if (!info) return;
        audio.sfx('click', { volume: 0.4 });
        setSel(null);
        setDetail({ kind: 'terrain', terrain: info });
      }),
    ];
    return () => { moveOff?.(); for (const off of offs) { try { off?.(); } catch { /* ignore */ } } };
  }, [view]);

  // ---- equip-replace dialog (ui/equipReplace.js): one at a time; resolves the picked replaceUid or null (cancel) ----------
  const replaceRef = useRef(null);
  replaceRef.current = replace;
  const closeReplace = useCallback((uid) => {
    const cur = replaceRef.current;
    if (!cur) return;
    replaceRef.current = null;
    setReplace(null);
    try { cur.resolve(Number.isInteger(uid) ? uid : null); } catch { /* ignore */ }
  }, []);
  const openReplaceRef = useRef(null);
  openReplaceRef.current = (request) => new Promise((resolve) => {
    if (replaceRef.current) { try { replaceRef.current.resolve(null); } catch { /* ignore */ } }
    const next = { request, resolve };
    replaceRef.current = next;
    setSel(null);
    setReplace(next);
    audio.sfx('click', { volume: 0.5 });
  });
  // the dialog closes (nothing sent) when editing stops or its operator / item / equipped items changed meanwhile
  useEffect(() => {
    if (!replace) return;
    const r = replace.request;
    const target = placeCtx.pieces.get(r.targetUid)?.piece;
    const items = Array.isArray(target?.items) ? target.items : [];
    const still = editable && !!target && !!placeCtx.pieces.get(r.item.uid) && r.options.every((o) => items.some((x) => x && x.uid === o.uid));
    if (!still) closeReplace(null);
  }, [replace, placeCtx, editable]);
  useEffect(() => () => { const cur = replaceRef.current; replaceRef.current = null; try { cur?.resolve(null); } catch { /* ignore */ } }, []);

  // ---- solo pause (g.pause; m.public.paused) ---------------------------------------------------------------------------
  const togglePause = useCallback(async (on) => {
    setPauseBusy(true);
    await actions.pause(on);
    setPauseBusy(false);
  }, []);
  const togglePauseRef = useRef(togglePause);
  togglePauseRef.current = togglePause;

  // a press on the field deselects (a tap on a piece selects it again at release — see pieceClick)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const onDown = () => {
      const L = live.current;
      pressSel.current = L.sel ? L.sel.uid : null;
      // 决斗模拟 · 动作坞的「上场」正等着战场上的落点：这一按就是选格（tileClick 派发），不能先把选中清掉 ——
      // 那会让坞当场卸载、动作目标消失（07 §风险 2 的同一类坑，那里说的是坞内的外部点击）。
      if (L.sel && !L.dockPick) setSel(null);
      // tapping elsewhere closes the selection and a card opened from the field — by a tap, a right-click or a long
      // press (a press on a piece re-opens its card at release, pieceClick)
      setDetail((d) => (closesOnFieldPress(d) ? null : d));
    };
    host.addEventListener('pointerdown', onDown, true);
    return () => host.removeEventListener('pointerdown', onDown, true);
  }, []);

  // Close the bond popup on an outside press. Bond-strip discs and detail-card chips open/toggle
  // it themselves, so leave those interactions to openBond.
  useEffect(() => {
    const screen = hudElRef.current?.parentElement;
    if (!screen) return undefined;
    const onDown = (e) => {
      if (!live.current.bondOpen || e.target?.closest?.('.bpop, .bslot, .dbond')) return;
      setBondOpen(null);
    };
    screen.addEventListener('pointerdown', onDown, true);
    return () => screen.removeEventListener('pointerdown', onDown, true);
  }, []);

  // Detail cards can also be opened from the shop, reward, or bond popup, so field-only
  // dismissal misses those cards when the next press lands elsewhere in the HUD.
  useEffect(() => {
    const screen = hudElRef.current?.parentElement;
    if (!screen) return undefined;
    const onDown = (e) => {
      if (!live.current.detail || e.target?.closest?.('.dpanel, .bpop, .bslot, .dbond, .duelx-act[data-act=effect]')) return;
      if (e.target?.closest?.('.gm__field') && !closesOnFieldPress(live.current.detail)) return;
      setDetail(null);
    };
    screen.addEventListener('pointerdown', onDown, true);
    return () => screen.removeEventListener('pointerdown', onDown, true);
  }, []);

  // The underframe belongs to the selected field piece. Keep it while using its actions, detail
  // card or bond popup: clearing selection on pointerdown can move the card before the click.
  // Field presses handle selection separately; other HUD content still dismisses it (#792).
  useEffect(() => {
    const screen = hudElRef.current?.parentElement;
    if (!screen) return undefined;
    const onDown = (e) => {
      if (!live.current.sel || e.target?.closest?.('.uframe, .gm__field, .dpanel, .bpop, .duelx-root')) return;
      setSel(null);
    };
    screen.addEventListener('pointerdown', onDown, true);
    return () => screen.removeEventListener('pointerdown', onDown, true);
  }, []);

  // ---- direction step (research 09 §1.2) and the selected piece's underframe ------------------------------------
  const heldRef = useRef(new Map());                     // uid → { row, col, t } committed placements awaiting m.private
  const releaseHold = useCallback((uid) => {
    heldRef.current.delete(uid);
    holdPiece(view, uid, null);
    setHoldSeq((n) => n + 1);                           // re-apply the prep state: the piece settles where the server says
  }, [view]);
  const cancelFacing = useCallback(() => {
    const f = live.current.facing;
    if (!f) return;
    setFacing(null);
    if (f.piece.kind !== 'item') setPieceDir(view, f.uid, pieceDir(f.piece));
    releaseHold(f.uid);
    audio.sfx('back', { volume: 0.5 });
  }, [view, releaseHold]);
  cancelFacingRef.current = cancelFacing;
  const previewFacing = useCallback((dir) => {
    const f = live.current.facing;
    if (!f || f.piece.kind === 'item') return;
    setPieceDir(view, f.uid, dir || pieceDir(f.piece));
  }, [view]);
  const commitFacing = useCallback(async (dir) => {
    const f = live.current.facing;
    if (!f) return;
    setFacing(null);
    const intent = facingIntent(f.piece, { row: f.row, col: f.col }, dir);
    heldRef.current.set(f.uid, { row: f.row, col: f.col, t: Date.now() });
    const ok = intent.t === 'g.art'
      ? await actions.art(intent.fields.itemUid, intent.fields.row, intent.fields.col, intent.fields.dir)
      : await actions.move(intent.fields.uid, intent.fields.to, intent.fields.dir);
    if (!ok) {
      if (f.piece.kind !== 'item') setPieceDir(view, f.uid, pieceDir(f.piece));
      releaseHold(f.uid);
      return;
    }
    // accepted: the piece stays on the tile until m.private shows it there (or a short grace passes)
    setTimeout(() => { if (heldRef.current.has(f.uid)) releaseHold(f.uid); }, 1500);
  }, [view, releaseHold]);
  // m.private caught up with a committed placement → stop holding it; a summon stack of several copies (凯瑟琳's 2
  // devices, user playtest #6) stays in the hand and one copy — another piece — lands on the tile: release it too
  useEffect(() => {
    const splitLanded = (e, h) => e.piece.kind === 'token' && [...placeCtx.pieces.values()].some((x) => x.area === 'board' && x.piece.kind === 'token'
      && x.piece.id === e.piece.id && x.piece.uid !== e.piece.uid && x.row === h.row && x.col === h.col);
    for (const [uid, h] of [...heldRef.current]) {
      const e = placeCtx.pieces.get(uid);
      if (!e || (e.area === 'board' && e.row === h.row && e.col === h.col) || (e.area !== 'board' && splitLanded(e, h))) releaseHold(uid);
    }
  }, [placeCtx]);
  // the wheel closes when editing stops (ready, phase end, observing) or its piece is gone (merged, sold)
  useEffect(() => {
    if (facing && (!editable || !placeCtx.pieces.get(facing.uid))) cancelFacing();
  }, [editable, placeCtx, facing]);
  // the selected piece: gone / not editable → deselect (its range tiles: the detail card's, cardRange below)
  const selEntry = sel ? placeCtx.pieces.get(sel.uid) || null : null;
  live.current.showPrep = showPrep;
  useEffect(() => { if (sel && (!selEntry || !editable || !showPrep)) setSel(null); }, [sel, selEntry, editable, showPrep]);

  // ---- 规程 指令链 · 瞄准（g.command 的目标）---------------------------------------------------------------
  // The whitelist is the server's (m.private.command.targets); the page highlights exactly those and sends only a pick
  // that is in it. A command that no longer asks for a target, or stopped being usable, disarms on its own.
  const aimKind = aim ? commandAimKind(priv) : null;
  const aimTargets = aim ? commandAimTargets(priv) : [];
  const aimLive = !!aim && !!aimKind && commandAimOpen(priv) && aim.effectId === priv?.command?.effectId;
  useEffect(() => { if (aim && !aimLive) setAim(null); }, [aim, aimLive]);
  const cancelAim = useCallback(() => setAim(null), []);
  // 策略主动技能的瞄准（协议 2b）：与上面的指令瞄准共用同一批拾取通道（商店格 / 棋子 / 战场格），
  // 只在规程局、且该技能的 targetType 需要目标时武装；发的是 g.bandSkill，**不是** g.command。
  const [bsAim, setBsAim] = useState(false);
  // 策略面板默认收起：HUD 上只留右侧效果列顶端那颗圆钮（0.3.3 参考 band-skill.css .skill-rail > .bskill-entry）
  const [bsOpen, setBsOpen] = useState(false);
  const bsSkill = bandSkillOf(priv);
  const bsAimKind = bsAim ? bandSkillAimKind(bsSkill) : null;
  const bsAimTargets = bsAim ? bandSkillAimTargets(bsSkill) : [];
  const bsAimLive = !!bsAim && !!bsAimKind && bandSkillAimOpen(bsSkill);
  useEffect(() => { if (bsAim && !bsAimLive) setBsAim(false); }, [bsAim, bsAimLive]);
  const cancelBsAim = useCallback(() => setBsAim(false), []);
  /** A pick of the aiming kind: legal → g.bandSkill; illegal → nothing is sent (the server would refuse it too). */
  const bsAimPick = useCallback((pick) => {
    const L = live.current;
    if (!L.bsAim) return false;
    const msg = bandSkillAimMessage(L.bsSkill, pick);
    if (!msg) { toast(t(COMMAND_LABELS.aimRefused), 'warn'); audio.sfx('error', { volume: 0.5 }); return true; }
    setBsAim(false);
    actions.bandSkill(msg);
    return true;
  }, []);
  live.current.bsAim = bsAimLive ? { kind: bsAimKind, targets: bsAimTargets } : null;
  live.current.bsSkill = bsSkill;
  live.current.bsAimPick = bsAimPick;
  /** A pick of the aiming kind: legal → g.command; illegal → nothing is sent (the server would refuse it too). */
  const aimPick = useCallback((pick) => {
    const L = live.current;
    if (L.bsAim) return L.bsAimPick?.(pick) ?? false;
    if (!L.aim) return false;
    const msg = commandAimMessage(L.priv, pick);
    if (!msg) { toast(t(COMMAND_LABELS.aimRefused), 'warn'); audio.sfx('error', { volume: 0.5 }); return true; }
    setAim(null);
    actions.command(msg.effectId, msg.target);
    return true;
  }, []);
  live.current.aim = aimLive ? { kind: aimKind, targets: aimTargets } : null;
  live.current.aimPick = aimPick;
  // Highlight the legal targets through the renderer's own channel (`highlightTiles(tiles, 'target')`): a piece target
  // lights the tile it stands on, a tile target lights itself; a shop slot is not a board tile and is marked in the bar.
  useEffect(() => {
    if (!view || !aimLive || aimKind === 'slot') return undefined;
    const tiles = aimKind === 'piece'
      ? aimTargets.map((t) => placeCtx.pieces.get(t.uid)).filter(Boolean).map((e) => pieceTile(e, placeCtx.handSize)).filter(Boolean)
      : aimTargets.map((t) => ({ row: t.row, col: t.col }));
    view.highlightTiles(tiles, 'target');
    return () => { try { view.highlightTiles(null); } catch { /* ignore */ } };
  }, [view, aimLive, aimKind, priv?.command?.effectId, placeCtx]);
  // The same renderer channel for the 策略主动技能 aim (only one of the two aims is ever live, so they never fight).
  useEffect(() => {
    if (!view || !bsAimLive || bsAimKind === 'slot') return undefined;
    const tiles = bsAimKind === 'piece'
      ? bsAimTargets.map((t) => placeCtx.pieces.get(t.uid)).filter(Boolean).map((e) => pieceTile(e, placeCtx.handSize)).filter(Boolean)
      : bsAimTargets.map((t) => ({ row: t.row, col: t.col }));
    view.highlightTiles(tiles, 'target');
    return () => { try { view.highlightTiles(null); } catch { /* ignore */ } };
  }, [view, bsAimLive, bsAimKind, bsSkill?.effectId, bsSkill?.seq, placeCtx]);
  useEffect(() => () => { try { view?.highlightTiles(null); } catch { /* ignore */ } }, [view]);
  // the selected piece's underframe on screen: the detail card docks on the side away from it (user playtest #2
  // item 8 — at some aspect ratios a bench unit's 出售 sat under the left card); the underframe is drawn above every
  // panel anyway (css z-index), this keeps it visible too
  const ufTile = selEntry && editable && showPrep ? pieceTile(selEntry, placeCtx.handSize) : null;
  const ufGeo = useTileScreen(view, ufTile ? ufTile.row : null, ufTile ? ufTile.col : null);
  // the gold tile of an armed merge card (mergeAt): the detail card the first tap opened docks away from it (QA 6b — at
  // 1920×1080 the left card covered half of a target tile in the leftmost legal column)
  const mergeGeo = useTileScreen(view, mergeAt ? mergeAt.row : null, mergeAt ? mergeAt.col : null);
  const retreatPiece = useCallback(async (uid) => {
    const L = live.current;
    if (L.duelRoom && L.placeCtx.pieces.get(uid)?.piece.kind !== 'token') return;
    // S4（S3 审查记下的第三处旁路）：这里的自检也读**同一份** `{ noSell }` —— 它只判 `retreat`，传 noSell 不改变任何
    // 撤退行为（underframeActions 只把 sell 置空），但它让「所有调用点都带 noSell」成为一条可以静态断言的不变量：
    // 谁以后往这条自检里加出售，也必须先过这道门。官方房 `L.duelRoom` 恒假 ⇒ 原样返回。
    if (pieceActionBusy.current || !underframeActions(L.placeCtx, uid, { noSell: L.duelRoom })?.retreat) return;
    const to = uid != null ? retreatSlot(L.placeCtx, uid) : null;
    if (!to) { toast(t('整备区已满'), 'warn'); audio.sfx('error', { volume: 0.5 }); return; }
    pieceActionBusy.current = true;
    setSelBusy(true);
    try {
      if (await actions.move(uid, to)) {
        setSel((s) => s?.uid === uid ? null : s);
        setDetail((d) => (d?.kind === 'piece' && d.uid === uid ? null : d));
      }
    } finally {
      pieceActionBusy.current = false;
      setSelBusy(false);
    }
  }, []);
  const sellOwnPiece = useCallback(async (uid) => {
    const e = live.current.placeCtx.pieces.get(uid);
    if (live.current.duelRoom || !e || pieceActionBusy.current) return;
    pieceActionBusy.current = true;
    setSelBusy(true);
    try { await sellPiece(e.piece); }
    finally { pieceActionBusy.current = false; setSelBusy(false); }
  }, []);
  const retreatSel = useCallback(() => retreatPiece(live.current.sel?.uid), [retreatPiece]);
  const sellSel = useCallback(() => sellOwnPiece(live.current.sel?.uid), [sellOwnPiece]);
  // DUEL 使用卡片指令，保留衍生物原有的撤回操作。
  const ufActionsShown = sel ? underframeActions(placeCtx, sel.uid, { noSell: duelRoom }) : null;

  // ---- 决斗模拟 · 动作坞（ui/duelx 的 S2/S3 接线）------------------------------------------------------------
  // 手牌和场上按 uid 选中，墓地及除外区沿用抽屉传入的区域和原始下标。
  const effectPiece = duelRoom && !aimBanner ? (detail?.zone ? detail : selEntry?.piece) : null;
  const effectUsable = !!effectPiece && duelAimApi.effects(effectPiece).some((ef) => ef.usable);
  const dockSel = duelRoom && selEntry
    ? {
      kind: selEntry.area === 'board' ? 'board' : 'hand',
      uid: selEntry.piece.uid,
      spell: selEntry.piece.kind === 'item' && selEntry.piece.id?.startsWith('duelx:'),
      item: selEntry.piece.kind === 'item' && !selEntry.piece.id?.startsWith('duelx:'),
      // 魔陷分两支：陷阱是「盖放」，魔法是「发动」（池子里的 itemType 是唯一判据）
      trap: selEntry.piece.kind === 'item' && duelPool()?.items?.[selEntry.piece.id]?.itemType === 'TRAP',
      free: !!selEntry.piece.duelFreeDeploy,
      token: selEntry.piece.kind === 'token',
    }
    : effectPiece?.zone && effectUsable ? { kind: 'zone' } : null;
  // 装备能不能点：场上有几个干员配发得上去。数出来的口径就是拖放那一条（canPlace → action:'equip'），
  // 不给装备判据写第二份实现。
  const dockEquipTargets = dockSel && dockSel.item
    ? [...placeCtx.boardAt.values()].filter((e) => {
      const r = canPlace(placeCtx, dockSel.uid, { area: 'board', row: e.row, col: e.col });
      return r.ok && r.action === 'equip';
    }).length
    : 0;
  const dockCtx = duelRoom
    ? {
      editable,
      locale: data.locale(),
      picking: !!(dockPick || aimBanner || facing || drag),
      phase,
      funds: Number(priv?.funds) || 0,
      canRetire: priv?.duel?.canRetire === true && selEntry?.piece.kind === 'chess',
      canSummon: dockSel?.kind === 'hand' && selEntry.piece.kind === 'chess'
        && canDuelSummon(selEntry.piece, placeCtx.getChess(selEntry.piece.id), priv?.duel)
        && boardTargets(placeCtx, dockSel.uid).legal.some(([row, col]) =>
          !priv.board.some((p) => p.row === row && p.col === col)),
      effectUsable,
      equipTargets: dockEquipTargets,
      selected: sel?.uid,
      aiming: ['target', 'tile', 'sacrifice'].includes(aimBanner?.step),
      pickHand: (uid) => {
        if (!editable || facing || placeCtx.pieces.get(uid)?.area !== 'hand') return;
        if (duelAimActive()) return duelAimPiece({ uid }, duelAimApi);
        setDockPick(null);
        const next = sel?.uid === uid ? null : { uid };
        setSel(next);
        setDetail(next ? { kind: 'piece', uid } : null);
      },
    }
    : null;
  // 渲染与派发读同一份结果（「一次校验、两处复用」，照 shopBlockReason / canPlace 的形状）
  const dockItems = dockSel ? dockActions(dockSel, dockCtx) : [];
  live.current.effectPiece = effectPiece;
  live.current.dockItems = dockItems;
  live.current.dockPick = dockPick;
  live.current.duelRoom = duelRoom;

  // 点击前按最新帧生成的行动列表复核。
  const dockAction = useCallback((id) => {
    const L = live.current;
    if (!L.dockItems?.some((x) => x.id === id)) return false;
    if (id === 'effect') {
      if (!duelEffectOpen(L.effectPiece, duelAimApi)) return false;
      setSel(null);
      setDockPick(null);
      return true;
    }
    const uid = Number.isInteger(L.sel?.uid) ? L.sel.uid : null;
    if (uid == null) return false;
    if (id === 'retire') {
      if (pieceActionBusy.current || !L.duelRoom) return false;
      pieceActionBusy.current = true;
      actions.activateDuel({ uid, effectId: 'duelx.retire' }).then((ok) => {
        if (!ok) return;
        setSel((s) => s?.uid === uid ? null : s);
        setDetail((d) => d?.kind === 'piece' && d.uid === uid ? null : d);
      }).finally(() => { pieceActionBusy.current = false; });
      return true;
    }
    if (id === 'deploy') {
      // 召唤要一个落点：进入「选格」（既有的 canPlace / 合法格高亮 / 方向轮 / g.move 全部复用，见下面 tileClick 那支）
      setDetail(null);
      setDockPick({ uid, op: 'deploy' });
      audio.sfx('click', { volume: 0.4 });
      return true;
    }
    if (id === 'equip') {
      // 装备要一个目标干员：进入「选目标」（pieceClick 那支派发 g.equip，换装对话框照旧由 runIntent 打开）
      setDetail(null);
      setDockPick({ uid, op: 'equip' });
      audio.sfx('click', { volume: 0.4 });
      return true;
    }
    return false;
  }, []);
  useEffect(() => {
    if (dockPick && (!sel || sel.uid !== dockPick.uid)) setDockPick(null);
  }, [dockPick, sel]);
  // 「上场 / 装备」选了目标：点亮可以落的位置（渲染层既有通道，与拖拽同一个 'legal'）
  useEffect(() => {
    if (!view || !dockPick) return undefined;
    const tiles = dockPick.op === 'equip'
      ? [...placeCtx.boardAt.values()]
        .filter((e) => {
          const r = canPlace(placeCtx, dockPick.uid, { area: 'board', row: e.row, col: e.col });
          return r.ok && r.action === 'equip';
        })
        .map((e) => [e.row, e.col])
      : boardTargets(placeCtx, dockPick.uid).legal;
    try { view.highlightTiles(tiles, 'legal'); } catch { /* cosmetic */ }
    return () => { try { view.highlightTiles(null, null); } catch { /* ignore */ } };
  }, [view, dockPick, placeCtx]);

  // unit clicks from the engine may only carry an id: resolve through m.field / spawn infos
  const detailTarget = useMemo(() => {
    if (detail?.kind !== 'unit' || detail.unit) return detail;
    const u = (Array.isArray(field?.units) ? field.units : []).find((x) => x && x.id === detail.unitId);
    return u ? { ...detail, unit: u } : detail;
  }, [detail, field]);
  // 决斗模拟（S4）：详情卡按**合并池记录**解析 —— 场上单位的 id 是 `pN:<charId>`（玩家 2026-12-12 的三期并集池），
  // `data.lookup('chess', …)` 查不到，S3 时点场上单位这张卡根本打不开（resolveDetail 返回 null，下一帧就被清掉）。
  // 池子由 ui/duelx/deckCards.js 在底栏挂载时拉过一次；官方房传 null ⇒ 解析路径逐字等于改动前。
  // 「出售」仍然不画：DetailPanel 的 blocks.actions 要 `editable && !noSell`，而这里既没有传 editable、noSell 又是真。
  const resolved = useMemo(() => resolveDetail(detailTarget, placeCtx.pieces, {
    priv, backups: gd.backups, pool: duelRoom ? duelPool() : null,
  }), [detailTarget, placeCtx, gd.ready, data.locale()]);
  useEffect(() => {
    if (detail?.zone && (!resolved || !editable || pub?.phase !== PHASE.PREP)) setDetail(null);
    else if (detail && !resolved && detail.kind === 'piece') setDetail(null);
  }, [resolved, editable, pub?.phase]);
  const snapHp = (() => {
    const id = resolved?.unitId;
    const t = id != null ? snapUnitsRef.current.get(id) : null;
    return t ? { hp: t[3], max: t[4] } : null;
  })();
  // a crate's / turret's card closes with it: destroyed (HP gone, or its tuple left the snapshots once the die animation
  // is over — before the first snapshot of a battle nothing is judged)
  useEffect(() => {
    const id = detail?.kind === 'device' ? detail.device?.unitId : null;
    const snap = snapUnitsRef.current;
    if (id != null && snap.size > 0 && !(snap.get(id)?.[3] > 0)) setDetail(null);
  }, [hud, detail]);

  // ---- live stats of the detail card (user playtest #4 item 7) ------------------------------------------------------
  // battle: the local sim's unit (battle/runner.js unitStats — a getter the panel re-reads 4× a second; any unit of the
  // battle on screen: own, a teammate's, an enemy). Prep: an own board unit's stats at the start of its next battle,
  // asked from the server (g.unitStats → m.unitStats; only the newest request's answer counts) whenever m.private or the
  // phase changes while such a card is open — the last answer stays on show until the next one lands
  const [unitStats, setUnitStats] = useState(null);      // m.unitStats: { seq, round, units: Map<uid, entry> }
  const statsSeqRef = useRef(0);
  useEffect(() => net.on('m.unitStats', (msg) => {
    if (!msg || msg.seq !== statsSeqRef.current || !Array.isArray(msg.units)) return;
    setUnitStats({ seq: msg.seq, round: msg.round, units: new Map(msg.units.filter((u) => u && Number.isInteger(u.uid)).map((u) => [u.uid, u])) });
  }), []);
  // 规程 策略主动技能的广播（协议 2b §6.1）：自己的使用（seq 变大）播技能音效，别人的使用进侧栏播报。
  // 种子取快照里的 bandSkill.seq，重连后不会把已经播过的再用一遍。盟约局没有这个键，订阅也不产生任何效果。
  const bsSeedSeq = bandSkillOf(priv)?.seq ?? 0;
  useEffect(() => subscribeBandSkill({
    myId,
    seedSeq: bsSeedSeq,
    onMine: () => { audio.sfx('confirm', { volume: 0.7 }); },
    onOther: (msg) => { toast(`${pub?.players?.[msg.playerId]?.name || msg.playerId} · ${t(COMMAND_LABELS.use)}`, 'info'); },
  }), [myId, bsSeedSeq]);
  const prepStatsUid = (phase === PHASE.PREP || phase === PHASE.SP_DRAFT || phase === PHASE.ROUND_START) && showPrep && alive
    && !!resolved?.piece && (resolved.type === 'chess' || resolved.type === 'token') && placeCtx.pieces.get(resolved.piece.uid)?.area === 'board'
    ? resolved.piece.uid : null;
  useEffect(() => {
    if (prepStatsUid == null) return undefined;
    const t = setTimeout(() => {
      statsSeqRef.current = (statsSeqRef.current % 1e9) + 1;
      try { Promise.resolve(net.request('g.unitStats', { seq: statsSeqRef.current })).catch(() => {}); } catch { /* offline */ }
    }, 120);
    return () => clearTimeout(t);
  }, [prepStatsUid, priv, phase]);
  const liveStats = (() => {
    if (prepStatsUid != null) {
      const e = unitStats && unitStats.round === pub?.round ? unitStats.units.get(prepStatsUid) : null;
      return e ? { ...e, src: 'prep' } : null;
    }
    // a battle unit's card, or an own board piece's card left open into the battle (its unit found by uid)
    const id = resolved?.unitId;
    const pieceUid = id == null && Number.isInteger(resolved?.piece?.uid) ? resolved.piece.uid : null;
    if ((id == null && pieceUid == null) || !cc || !battleRunner || !field?.local || showPrep) return null;
    const fid = field.fieldId;
    return () => {
      const uid = id ?? battleRunner.unitIdOf(pieceUid, myId, fid);
      const e = uid != null ? battleRunner.unitStats(uid, fid) : null;
      return e ? { ...e, src: 'battle' } : null;
    };
  })();

  // One snapshot path for local/Worker/server fields, spectators and reconnects; no wall-clock countdown.
  const bondTimers = playerSettings.bondTimers && !showPrep && !field?.prep && field?.fieldId ? () => {
    const id = resolved?.unitId ?? (Number.isInteger(resolved?.piece?.uid)
      ? field.units?.find(u => u.uid === resolved.piece.uid && u.ownerId === myId)?.id : null);
    return selectedBondTimers(bondTimerSnapRef.current, field.fieldId, id);
  } : null;

  // ---- keyboard ---------------------------------------------------------------------------------------------
  useEffect(() => {
    // Q/X prefer the current selection; with none, hit-test the pointer again on keydown.
    let pointer = null;
    const trackPointer = (e) => {
      pointer = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY, buttons: e.buttons };
    };
    const clearPointer = () => { pointer = null; };
    const leaveWindow = (e) => { if (!e.relatedTarget) clearPointer(); };
    const onKey = async (e) => {
      const act = shortcutFor(e, settingsStore.get().keys); // the player's key map (Settings > Shortcuts)
      const L = live.current;
      if (document.querySelector('.offerov[role="dialog"]')) return; // Only the visible dialog owns keyboard input.
      // dialogs / the guide own the keyboard; behind the 本局信息 / 敌方情报 drawer only Esc (closing it) acts
      if (shortcutBlocked(act, { modal: !!document.querySelector('.modal, .guide'), drawer: !!L.drawer })) return;
      // Spectating, eliminated, watching another board, or AI 托管: prep shortcuts do nothing. Esc still closes,
      // 决斗模拟 M5#12：效果发动选靶中 —— Esc 先退选靶（最前端，优先级高于详情卡 / 选中）
      if (duelAimActive()) {
        if (act === 'escape') { duelAimCancel(duelAimApi); toast(t('已取消发动'), 'info'); }
        return;
      }
      // except a pending 教鞭 choice, whose overlay keeps Escape. Solo pause is below and does not run for these seats.
      const suspended = prepShortcutsSuspended({
        spectator: L.spectator,
        alive: L.alive,
        watchingOther: L.watchingOther,
        away: awayStore.get().away === true,
        autoplay: Array.isArray(L.pub?.players) && L.pub.players.some((p) => p && p.playerId === L.myId && p.autoplay),
      });
      if (suspended) {
        if (act === 'escape' && L.hasPersonalChoice) return;
        if (act !== 'escape') {
          if (L.pub?.phase === PHASE.PREP) e.preventDefault();
          return;
        }
      }
      if (L.hasPersonalChoice) {
        if (act !== 'escape') e.preventDefault();
        if (act === 'ready') {
          audio.sfx('error', { volume: 0.5 });
          toast(shopBlockReason('ready', { priv: L.priv, editable: true, jibianDraft: L.jibianDraft }), 'warn');
        }
        return; // ChoiceOverlay handles Escape without cancelling the server's pending choice.
      }
      if (act === 'escape') {
        if (L.duelRoom && (L.dockPick || L.sel)) {
          if (L.dockPick) setDockPick(null);
          else { setSel(null); setDetail(null); }
          e.preventDefault();
          return;
        }
        // 规程 指令瞄准中：Esc backs out of the aim first (a target must always be refusable)
        if (L.bsAim) { setBsAim(false); e.preventDefault(); return; }
        if (L.aim) { setAim(null); e.preventDefault(); return; }
        if (L.emoteOpen) setEmoteOpen(false);
        else if (L.pen && !L.detail) togglePenRef.current(false);
        else if (L.bondOpen) setBondOpen(null);
        else if (L.detail) setDetail(null);
        else if (L.drawer) setDrawer(null);
        else return;
        e.preventDefault();
        return;
      }
      // the ready key (Space unless rebound) pauses / resumes a solo battle (Space: the official battle key)
      if (act === 'ready' && (L.canPause || L.paused)) {
        e.preventDefault();
        if (e.target instanceof HTMLElement && e.target.closest('button, [role="button"]')) e.target.blur();
        togglePauseRef.current(!L.paused);
        return;
      }
      if (L.pub?.phase !== PHASE.PREP || !L.priv) return;
      e.preventDefault(); // a focused HUD button must not also activate (Space, or any key bound) — see shortcutFor
      if (act === 'ready' && e.target instanceof HTMLElement && e.target.closest('button, [role="button"]')) e.target.blur();
      if (act === 'ready') {
        const refused = !L.priv.ready ? shopBlockReason('ready', { priv: L.priv, editable: true, jibianDraft: L.jibianDraft }) : null;
        // the temp overflow row blocks it: say why (the button shows it too — user playtest #3 item 3)
        if (refused) { audio.sfx('error', { volume: 0.5 }); toast(tempReadyReason(L.priv) || refused, 'warn'); return; }
        toggleReady(!L.priv.ready);
        return;
      }
      if (!L.editable) return;
      if (act === 'buy') {
        if (L.drag || L.facing || !pointer || pointer.buttons) return;
        const card = document.elementFromPoint(pointer.x, pointer.y)?.closest('.scard[data-shop-slot]');
        if (!card || !barRef.current?.contains(card)) return;
        const idx = Number(card.dataset.shopSlot);
        if (!Number.isInteger(idx) || idx < 0) return;
        const reason = shopBlockReason('buy', { priv: L.priv, editable: L.editable, slot: L.priv.shop?.slots?.[idx] });
        if (reason) { toast(reason, 'warn'); audio.sfx('error', { volume: 0.5 }); return; }
        await buy(idx);
        return;
      }
      if (act === 'retreat' || act === 'sell') {
        if (!L.showPrep || L.drag || L.facing || L.selBusy || L.pen || pointer?.buttons) return;
        const uid = L.sel ? L.sel.uid : pointer ? L.view?.pieceAtClientPoint(pointer.x, pointer.y) : null;
        const target = Number.isInteger(uid) ? L.placeCtx.pieces.get(uid) : null;
        if (target?.piece.kind !== 'chess') return;
        if (L.duelRoom) return;
        const available = underframeActions(L.placeCtx, uid, { noSell: L.duelRoom });
        if (act === 'retreat' && available?.retreat) await retreatPiece(uid);
        else if (act === 'sell' && available?.sell != null) await sellOwnPiece(uid);
        return;
      }
      // 决斗模拟：R / F / D 在决斗房是纯资金陷阱 —— 坞里没有 商店 / 刷新 / 冻结 / 升级（业主 2026-12-12 删除购买），
      // §20.5 的「洗切 / 额外抽牌」还没接线，所以刷新 −1、升级 −5 只换到一格**买不到**的预览。整支短路：不扣钱、
      // 不发意图，每 8 秒最多给一次轻提示（toast，不弹窗）。判据只有 `L.duelRoom`（= isDuelRoom），官方房不进门。
      // 【临时】M1 把「洗切 / 额外抽牌」接进坞之后，这三键要么改派给坞、要么删掉这一支 —— 别让它长成永久禁键。
      // 决斗模拟 M5#10：R 在决斗房是「洗切」（只受额度/资金限制，服务端再校验）；F / D 仍是禁键轻提示
      if (L.duelRoom && act === 'refresh') { actions.refresh(); return; }
      if (L.duelRoom && (act === 'freeze' || act === 'levelUp')) {
        e.preventDefault();
        if (Date.now() - duelShopHintAt.current > 8000) {
          duelShopHintAt.current = Date.now();
          audio.sfx('error', { volume: 0.5 });
          toast(t('决斗模拟没有商店：冻结 / 升级已停用，R 为洗切'), 'warn');
        }
        return;
      }
      const reason = shopBlockReason(act, { priv: L.priv, editable: L.editable });
      if (reason) { audio.sfx('error', { volume: 0.5 }); return; }
      if (act === 'refresh') actions.refresh();
      else if (act === 'freeze') actions.freeze();
      else if (act === 'levelUp') actions.levelUp();
    };
    for (const name of ['pointermove', 'pointerdown', 'pointerup']) window.addEventListener(name, trackPointer, true);
    window.addEventListener('pointerout', leaveWindow, true);
    window.addEventListener('blur', clearPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      for (const name of ['pointermove', 'pointerdown', 'pointerup']) window.removeEventListener(name, trackPointer, true);
      window.removeEventListener('pointerout', leaveWindow, true);
      window.removeEventListener('blur', clearPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // ---- render ---------------------------------------------------------------------------------------------------
  const readyCount = players.filter((p) => p.ready || p.status === 'ready').length;
  const aliveCount = players.filter((p) => p.alive !== false && p.status !== 'left').length;
  // the own battle is over: the server says so (status done) or — client-side combat — the local simulation just ended
  const localDone = cc && !!battleState && battleState.own && !battleState.watch && battleState.done && battleState.fieldId === ownFieldId(myId);
  // (client-side combat: only in 各自行动 — 联防 observers just watch the 联防 field, research 09 §3.1)
  const myDone = combat && (cc ? phase === PHASE.COMBAT && (meP?.status === 'done' || localDone) : meP?.status === 'done');
  live.current.localDone = localDone;
  // the solo pause button: only while the own battle still runs (the server refuses it afterwards)
  const canPause = pauseAvailable(pub, { solo, alive, done: meP?.status === 'done' || localDone });
  live.current.canPause = canPause;
  // client-side combat: observing a teammate's battle (research 09 §3.1) and the 联防 / 最终攻势 camera halves
  // (an eliminated player auto-observes a teammate's normal field — research 09 "keep-watching" — without asking)
  const watchedFid = watchingOther ? watching : (cc && combat && !alive && battleState && battleState.watch && battleState.kind === 'normal' ? battleState.fieldId : null);
  // the ‹ › pill: on the 联防 / 最终攻势 field on screen — also one watched with 前往查看 (a leaker, an eliminated spectator)
  const layers = cc && combat && field && field.local && (!watchingOther || field.fieldId === watching) ? cameraLayers(field, pub, myId) : [];
  const progress = cc && phase === PHASE.COMBAT ? teammateProgress(pub, myId) : null;
  // the bond strip follows the player on screen (DESIGN §20.15, ui/watchBonds.js): a teammate's board / battle (前往查看,
  // an eliminated player's auto-observed field) → their bonds; a 联防 / 最终攻势 field → the player on the ‹ › half (全景:
  // yours when you fight there, else the teammate picked with 前往查看 / the field's first player); in battle with the
  // live layers of the battle on screen (the runner's bondLayers)
  const settleMode = mode === 'settle';
  const strip = screenStrip({
    pub, priv, myId, combat, settle: settleMode, watchingOther, watching, home,
    battleFieldId: cc ? (battleState?.fieldId || null) : (combat || settleMode ? lastFieldRef.current : null),
    field, layers, layer, who: watchWho, bondLayers: battleState?.bondLayers || null,
  });
  const stripFid = strip.fieldId;
  const liveLayers = (combat || settleMode) && battleState?.bondLayers ? battleState.bondLayers : null;
  // the observing pill names the player whose bonds the strip shows (the same teammate as the strip's "👁 name" tag)
  const observingName = cc && combat && watchedFid ? (!strip.self && stripFid === watchedFid ? strip.name : (players.find((p) => p.fieldId === watchedFid || ownFieldId(p.playerId) === watchedFid)?.name || t('队友'))) : null;
  const watchedP = watchingOther ? (players.find((p) => p.playerId !== myId && (watching === ownFieldId(p.playerId) || (watching === p.fieldId && String(watching).startsWith('n:')))) || null) : null;
  const watchedName = watchingOther ? (watchedP?.name || players.find((p) => watching === p.fieldId)?.name || t('队友')) : null;
  const stripBonds = strip.bonds;
  // a popup opened from the strip closes when the strip changes hands (another teammate scouted / a ‹ › half / back to
  // the own bonds); one opened from a card's chip keeps its unit owner (it carries its own player either way)
  const stripOwnerRef = useRef(strip.ownerId);
  useEffect(() => {
    if (stripOwnerRef.current === strip.ownerId) return;
    stripOwnerRef.current = strip.ownerId;
    setBondOpen((b) => (b && b.from === 'strip' ? null : b));
  }, [strip.ownerId]);
  // the popup shows the player it was opened for (ui/watchBonds.js popupView): their entry + live layers, their name,
  // and as members your pieces or their operators on the field on screen — under client-side combat the battle's own
  // (the runner's field meta is taken before they deploy); a battle sends no bench (a prep scout does: ownerBoard)
  const popOps = cc && battleRunner && field?.local && bondOpen && bondOpen.ownerId !== myId ? battleRunner.ownerOps(bondOpen.ownerId, field.fieldId) : null;
  const bondPop = popupView({ open: bondOpen, pub, priv, myId, field, units: popOps, live: liveLayers });
  const openBond = (id, ownerId, from) => { setBondOpen((b) => toggleBond(b, id, ownerId, from)); audio.sfx('click', { volume: 0.4 }); };
  const watchingNow = combat ? (watching || field?.fieldId || home) : watching;
  const shopOpen = showShop && !barCollapsed;
  const ufShown = !!(selEntry && editable && !facing && !drag && showPrep && ufGeo);
  // the temp overflow row holds pieces (user playtest #3 item 3): framed and labelled on the own prep board
  const temp = tempInfo(priv);
  const tempNotice = temp.count > 0 && !!view && viewKind !== 'loading' && showPrep && alive && !pen && !sp;
  // the ready button shows why it is refused under it (ui/hud.js ReadyToggle): the effects column moves down a line
  const readyWhy = phase === PHASE.PREP && alive && !priv?.ready && (hasPersonalChoice || temp.count > 0);
  // the frame the panels are laid out in: the HUD layer (client px; inside the safe-area insets of a notched phone),
  // and the root font size (1rem)
  const panelFrame = () => {
    let rem = 100;
    try { rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 100; } catch { /* default */ }
    let b = null;
    try { b = hudElRef.current?.getBoundingClientRect() || null; } catch { b = null; }
    const vp = b && b.width > 0 && b.height > 0 ? { left: b.left, top: b.top, width: b.width, height: b.height }
      : { left: 0, top: 0, width: globalThis.innerWidth || 1920, height: globalThis.innerHeight || 1080 };
    return { rem, vp };
  };
  const dSide = (() => {
    if (duelRoom && detail?.kind === 'piece' && placeCtx.pieces.get(detail.uid)?.area === 'hand') return 'left';
    if (ufShown) {
      const { rem, vp } = panelFrame();
      return panelSide(underframeRect(ufGeo, rem), panelSlots(vp, rem, { shopOpen }));
    }
    if (mergeGeo && resolved) {
      const { rem, vp } = panelFrame();
      const half = (mergeGeo.s > 0 ? mergeGeo.s : 64) * 1.05; // the tile diamond's box (underframeRect's)
      return panelSide({ left: mergeGeo.x - half, right: mergeGeo.x + half, top: mergeGeo.y - half, bottom: mergeGeo.y + half }, panelSlots(vp, rem, { shopOpen }));
    }
    return 'left';
  })();
  // the bond popup: next to the card, never over the selected unit's underframe when a place is free (bondPopupPlace)
  const bpPlace = (() => {
    if (!bondOpen) return 'left';
    const { rem, vp } = panelFrame();
    return bondPopupPlace(ufShown ? underframeRect(ufGeo, rem) : null, vp, rem, resolved ? dSide : null);
  })();
  // the player's own operators (and the shop / bond member cards) show the loadout's skill / module (DESIGN §16);
  // a teammate's unit (前往查看 in prep, 联防 / 最终攻势 fields, an observed battle) shows ITS owner's choice, carried by
  // the unit (UnitInfo skillIndex / moduleId: the sim's, or Match.prepFieldMeta's) — never the viewer's loadout
  const detailLoadout = (() => {
    if (!resolved || resolved.type !== 'chess') return null;
    if (detailTarget?.kind === 'unit') {
      const u = detailTarget.unit;
      const owner = u?.ownerId;
      if (resolved.piece || (owner != null && owner === myId)) return priv?.loadout ?? null;
      return unitLoadout(resolved.chess, u);
    }
    return priv?.loadout ?? null; // own pieces, shop / reward / bond-member cards
  })();
  // the open detail card's unit draws its attack range on the field (screens/game/range.js inspectRange, GitHub PR #281):
  // an own board piece or read-only prepared map character in prep; in battle or on a scouted board an ally
  // operator / summon on the field — the range it fights with now (the live stats' `range` and `dir`, the snapshot's
  // tile) — never an enemy, a dead unit or a bench unit (UnitInfo `area` hand / temp); drag, the wheel and the pen
  // draw their own
  const cardRange = !drag && !facing && !pen ? inspectRange({
    target: detailTarget, detail: resolved, pieces: placeCtx.pieces, showPrep, field,
    snapshot: snapUnitsRef.current.get(resolved?.unitId),
    live: typeof liveStats === 'function' ? liveStats() : liveStats,
    loadout: detailLoadout, getChess: gd.chess, backups: gd.backups,
  }) : null;
  const cardRangeKey = cardRange ? JSON.stringify(cardRange) : '';
  useEffect(() => {
    if (!view) return undefined;
    showRange(view, cardRange?.grid, cardRange?.row, cardRange?.col, cardRange?.dir, SEL_RANGE);
    return () => showRange(view, null, 0, 0, null, SEL_RANGE);
  }, [view, cardRangeKey, showPrep, field]);
  // the card's bond chips — and the popup a chip opens: a battle / scouted unit's OWNER's bonds (yours, or that
  // teammate's — m.public + live layers), your own piece's yours, a popup member card the popup's player; shop / reward
  // cards read the strip's (ui/watchBonds.js detailBondOwner)
  const detailOwner = detailBondOwner(detailTarget, { pub, myId, stripOwnerId: strip.ownerId });
  const detailBonds = detailOwner === strip.ownerId ? stripBonds : playerBonds({ pub, priv, myId, ownerId: detailOwner, live: liveLayers });
  // bonds this mode never activates (标准: 10 of 23, 奥术 among them) — shown 本局禁用 on cards, chips and the popup
  const offBonds = modeOffBonds(getMode(pub?.modeId));
  // 主题 (2026-12-07 业主裁决「皮肤照上游：主题是可选项，不绑版本」): the skin follows the player's setting alone, as the
  // upstream's `ac_s_closur` is a UI profile (`boot.js`/manifest.json) rather than a property of the version. `data-season`
  // stays the *skin's* scope name — css/screens/regulation-theme.css and its siblings are written for the pair
  // `[data-season="act3autochess"][data-theme="ac_s_closur"]` (upstream's skin was built on 规程's season), so the pair is
  // written whenever that skin is on, whatever version the match plays. A 盟约 match on the default theme still carries
  // neither attribute and matches none of the skin (unchanged).
  const gmSeasonVersion = gd.config?.version?.family === 'regulation' ? 'act3autochess' : null;
  const gmTheme = useStore((s) => (s.regulationTheme === 'closure' ? 'ac_s_closur' : null), Object.is, settingsStore);
  const gmThemeAttr = gmTheme;
  const gmSeason = gmSeasonVersion || (gmThemeAttr ? 'act3autochess' : null);

  // 玩法包栏（HOME-17）：一局只有一个包 → 左列只画那一枚 44×44 包键；读数条只在战斗相位（没有商店可点）挂。
  //   湮灭 = 蚀流档（pub.erosion），炸惊 = 锻造器数（forgeInfo.count），超限 = 词条正/负（relicPicked / relicNegPicked）。
  //   点开走各自既有的面板：炸惊 → 惊变面板（zjToolsOpen），超限 → 藏品面板（relicPanelOpen）；湮灭没有面板，键只作身份/读数。
  const packId = packOfMode(pub?.modeId);
  const isAnnihilation = packId === 'annihilation' || pub?.difficulty === 'ANNIHILATION';
  const packBadge = packId === 'annihilation' ? (Number.isInteger(pub?.erosion) ? pub.erosion : null)
    : packId === 'zhajing' ? (forgeInfo ? forgeInfo.count : null)
      : packId === 'overlimit' ? ((relicPicked?.length ?? 0) + (relicNegPicked?.length ?? 0) || null) : null;
  const packRead = packId === 'annihilation' ? (Number.isInteger(pub?.erosion) ? `◆ ${pub.erosion}` : null)
    : packId === 'zhajing' ? (forgeInfo ? `⚒ ${forgeInfo.count}` : null)
      : packId === 'overlimit' ? (packBadge ? `◆ ${packBadge}` : null) : null;
  const packrailEl = packId ? html`<${PackRailSlot} pack=${packId} badge=${packBadge} read=${showShop ? null : packRead}
    title=${packId === 'zhajing' ? (forgeInfo ? t('锻造器') : t('惊变')) : null}
    open=${packId === 'zhajing' ? (forgeInfo ? zjForgeOpen : zjToolsOpen) : packId === 'overlimit' ? relicPanelOpen : false}
    alert=${packId === 'zhajing' && !!zjRolledKey}
    onOpen=${packId === 'zhajing' ? (forgeInfo ? toggleForgeHud : () => setZjToolsOpen(!zjToolsOpen)) : packId === 'overlimit' ? () => setRelicPanelOpen(!relicPanelOpen) : null} />` : null;
  // closure 局内件的同一把双属性门控（ui/shopUpFigure.js 的收起态立绘只在这个主题下挂；initial 不挂）。
  const gmClosure = gmThemeAttr === 'ac_s_closur';
  // 弹窗换成 closure 的 `.crs` 窗口版（ui/matchPopups.js 的模块级单值，与 `.gm` 的 `data-theme` 同口径：局内冻结）。
  // 贴图预载跟着主题走 —— closure 只要 `.crs` 那一套，默认弹窗的预载在 `!gmClosure` 时照旧。
  useEffect(() => {
    setClosurePopups(gmClosure);
    setClosureTurnPopup(gmClosure);
    preloadPopups(gmClosure);
    if (gmClosure) closureVo('start');          // 模拟开始（CN_001–003）
    return () => setClosurePopups(false);
  }, [gmClosure]);
  // 最终攻势 / 隐秘核心开场说一句「领袖回合」（CN_008）；同一局只在进入时播一次
  const bossVoDone = useRef(false);
  useEffect(() => {
    if (!gmClosure) return;
    const assault = pub?.phase === PHASE.FINAL_ASSAULT || pub?.phase === PHASE.HIDDEN_CORE;
    if (assault && !bossVoDone.current) { bossVoDone.current = true; closureVo('bossRound'); }
    else if (!assault) bossVoDone.current = false;
  }, [gmClosure, pub?.phase]);
  // iso 壳根标记（UI 移植 B 阶段，Lead 2026-12-06 定名 `data-ui="iso"`）：`iso-skin/game.css` 与
  // `official-pages.css` 的对局屏规则都用零特异性的 `:where(.gm[data-ui="iso"])` 前缀。
  // **只在 `!classicUi` 时写**，且**挂载时取一次**（useState 初值，不订阅设置）—— 局内打开设置切「经典界面」
  // 不热换皮，下一局 / 大厅才生效（与 closure 主题「局内冻结」同口径）。
  const [gmIsoUi] = useState(() => settingsStore.get().classicUi !== true);
  // 版本资源回落（UI 移植 B 阶段，PLAN §4A）：规程新增的 charId 不在默认清单 `data/assets.json` 里，卡面立绘要从
  // 版本资源目录取（ui/assetSource.js）。版本 id 只有这一页加载了数据才知道，所以在这里读一次索引并缓存；
  // 非规程版本它直接关闭回落、不发请求 —— 盟约四期逐字节不变。索引缺失也只是回落关闭（不猜 hash、不 404）。
  // `versionAssets` 是这一页的渲染依赖：索引到位后 bump 一次，商店卡面才会按新 URL 重画（否则首帧就停在 null）。
  const gmVersionId = gd.config?.version?.id ?? null;
  const [, setVersionAssets] = useState(0);
  useEffect(() => {
    let alive = true;
    loadVersionAssetDir(gmVersionId).then(() => { if (alive) setVersionAssets((n) => n + 1); });
    return () => { alive = false; };
  }, [gmVersionId]);

  return html`<div class=${cx('screen', 'gm', `gm--${mode}`, gmClosure && 'is-closure', isMultiRoom(pub) && 'has-multi', priv?.relics && 'has-codex', drag && 'is-dragging', barCollapsed && 'is-collapsed', (sp || hasPersonalChoice || offerBlocksPrep(pub?.offers)) && 'has-sp', sp && 'has-spdraft', pen && 'is-pen', readyWhy && 'has-readywhy', duelRoom && 'is-duel')}
      data-camera=${pen ? 'pen' : camKind} data-season=${gmSeason} data-theme=${gmThemeAttr} data-ui=${gmIsoUi ? 'iso' : null}
      data-duel-style=${duelStyle} data-game-pack=${packId}>
    <div class="gm__field" ref=${hostRef} onContextMenu=${(e) => e.preventDefault()}></div>
    ${viewKind === 'loading' ? html`<div class="gm__loading"><${Spinner} label="LOADING FIELD" /></div>` : null}
    <div class="gm__vignette" aria-hidden="true"></div>
    ${tempNotice ? html`<${TempRowNotice} view=${view} count=${temp.count} items=${temp.items} label=${!drag && !facing}
      slots=${tempSlotsOf(benchSizeOf(priv))} ready=${phase === PHASE.PREP && !!priv?.ready} />` : null}
    ${showPrep && view && viewKind !== 'loading' && priv && !pen ? html`<${StandInTags} view=${view} priv=${priv} getChess=${gd.chess} backups=${gd.backups} diyData=${{ chess: data.get('chess'), backups: data.get('backups') }} />` : null}

    <div class=${cx('gm__hud', hudIn && `is-${hudIn}`)} ref=${hudElRef}>
      ${isAnnihilation && Number.isInteger(pub?.erosion) ? html`<div class=${'gm__erosion' + (pub.erosion >= EROSION_ENDLESS ? ' is-endless' : '')} title=${pub.erosion >= EROSION_ENDLESS ? t('无尽湮灭') : t('蚀流')}><span>${pub.erosion >= EROSION_ENDLESS ? t('无尽湮灭') : t('蚀流')}</span><b class="num">${pub.erosion >= EROSION_ENDLESS ? '∞' : pub.erosion}</b></div>` : null}
      <${TopBar} pub=${pub} priv=${priv} conn=${conn} hud=${hud} total=${total} drawer=${drawer}
        onExit=${() => setExitOpen(true)} onDrawer=${(t) => setDrawer((d) => (d ? null : t))} onReady=${toggleReady}
        readyBusy=${readyBusy} readyCount=${readyCount} playerCount=${solo ? 1 : aliveCount}
        pen=${pen} penAvail=${penAvail} onPen=${togglePen} config=${gd.config} frozenAt=${frozenAt}
        pause=${canPause || paused ? { show: canPause, paused, busy: pauseBusy, onToggle: () => togglePause(!paused) } : null}
        live=${liveLpNow} spectator=${spectator} closure=${gmClosure}
        spectators=${specFacts.list} myId=${myId} isHost=${specFacts.isHost} onRemoveSpectator=${removeSpectator} room=${modRoom}
        modeEntry=${gmClosure ? null : (forgeInfo || jibianShown ? html`<${ModeToolsButton} forge=${forgeInfo ? forgeInfo.count : 0}
          kills=${zjKills} per=${forgeInfo ? forgeInfo.per : 0} rolled=${!!zjRolledKey}
          open=${zjForgeOpen} onClick=${toggleForgeHud} />` : null)}
        held=${hudIn === 'wait'} />

      ${priv?.relics ? html`<${RelicCodexButton} count=${priv.relics.owned ? priv.relics.owned.length : 0} revealSeq=${priv.relics.reveal ? priv.relics.reveal.seq : 0} escalation=${priv.relics.endless ? priv.relics.endless.escalation : 0} onClick=${() => setCodexOpen(true)} />` : null}
      ${/** 炸惊的 锻造器 / 已选惊变 / 一览 都不再挂在这里（业主 2026-10-29）：锻造器成了顶栏那一颗胶囊
            （TopBar 的 modeEntry slot），惊变是左下角那颗独立键；右上角那两枚 .zjbtn 角标也早删了。
            左下这一列不再有「已锻造」徽标（第三次改版整段删除：胶囊点开已有已锻造整合面板）。 */ null}

      ${/* 盟约栏（0.3.1 的常显 / 居中 / 原生横向滚动；旧版向上收起）：右侧一颗裸的上下箭头把整条向上收起，
             收起后只剩这颗键（再点展开）；条体过长时两端淡出淡入，鼠标可以按住左右拖。 */ null}
      ${!duelRoom ? html`<div class=${cx('gm__bonds', bondsCollapsed && 'is-collapsed')}>
        <div id="match-bond-strip" class="gm__bond-list" hidden=${bondsCollapsed}>
          <${BondStrip} bonds=${stripBonds} layersDisabled=${layersDisabled} openId=${bondPop && bondPop.ownerId === strip.ownerId ? bondPop.bondId : null}
            owner=${strip.name} onOpen=${(id) => openBond(id, strip.ownerId, 'strip')} />
        </div>
        <button type="button" class="bonds-toggle" aria-expanded=${!bondsCollapsed} aria-controls="match-bond-strip"
          aria-label=${bondsCollapsed ? t('展开盟约') : t('收起盟约')} title=${bondsCollapsed ? t('展开盟约') : t('收起盟约')}
          onKeyDown=${(e) => { if (e.key === ' ') e.stopPropagation(); }}
          onClick=${() => {
            if (!bondsCollapsed && bondOpen?.from === 'strip') setBondOpen(null);
            setBondsCollapsed((v) => !v);
          }}><${GIcon} name=${bondsCollapsed ? 'chevronDown' : 'chevronUp'} /></button>
      </div>` : null}

      ${/* 多人房（8 / 12 人，maxSeats > 4）：左侧大名单 `.team` 整个不挂载 —— 队伍框（.gm-teams）是局内唯一显示玩家的
            地方（业主 2026-10-31「不要那份大名单」）。4 人房走原分支：同一个 TeamPanel、同一串 props，渲染不变。 */ null}
      ${isMultiRoom(pub) ? null : html`<${TeamPanel} pub=${pub} myId=${myId} watching=${watchingNow} bubbles=${bubbles} onWatch=${watchPlayer} cap=${gd.config?.lpCapPerRound ?? 10} uniteLocal=${uniteLocal}
        packrail=${packrailEl}
        spMarks=${sp ? spMarks(sp, { solo }) : null}
        self=${Number.isFinite(priv?.lp) ? { lp: priv.lp, pending: liveLpNow.pending, unite: liveLpNow.unite, left: liveLpNow.left } : null}
        observe=${cc ? { canObserve: (p) => observeTarget(p, pub, myId, { observing: watchingOther, ownDone: localDone }), observing: watchingOther, onBack: backHome } : null} />`}

      ${/* 多人房局内 HUD（8 / 12 人）: 只有房间人数 > 4 才有这一层，4 人房渲染完全不变（ui/multiHud.js） */ null}
      <${MultiHud} pub=${pub} myId=${myId} packrail=${packrailEl} />

      ${/* 右侧效果列：已选惊变不进这一列（业主 2026-10-29「已选惊变不要显示在右侧」）—— 惊变在效果里的 ref 是
            `jibian_<cardId>#<uid>`（ui/jibian.js jibianFromEffects），这里按前缀滤掉；ui/effectsList.js 本身不动
            （它同时服务别的模式），未知形状照旧直通。 */ null}
      <div class=${cx('gm__effects', bsSkill && 'skill-rail')}>
        <${EffectsList} effects=${effectsWithoutJibian(watchingOther && field ? (field.effects ?? null) : priv?.effects)} />
        ${bsSkill ? html`<${BandSkillEntry} priv=${priv} open=${bsOpen} onToggle=${() => setBsOpen((v) => !v)} />` : null}
      </div>

      ${watchingOther && !combat ? html`<div class="gm__watching" role="status">
        <${GIcon} name="eye" /><span>${tParts('正在查看 {name} 的阵地（只读）', { name: html`<b>${watchedName}</b>` })}</span>
        ${spectator ? null : html`<${Button} size="sm" variant="primary" icon="back" onClick=${() => watchPlayer({ playerId: myId })}>${t('返回自己')}<//>`}
      </div>` : null}

      ${/* 规程 指令瞄准（g.command 的目标）：只在一条例程对局、一条需要目标的指令、且服务端给了合法目标时出现。 */ null}
      ${aimLive ? html`<${CommandAimBanner} kind=${aimKind} count=${aimTargets.length} onCancel=${cancelAim} />` : null}
      ${bsAimLive ? html`<${CommandAimBanner} kind=${bsAimKind} count=${bsAimTargets.length} onCancel=${cancelBsAim} />` : null}
      ${duelRoom && gravePick ? html`<div class="duelx-gravepick" role="dialog" aria-label=${aimBanner?.text || t('请选择要苏生的墓地干员')}>
        ${gravePick.map((c) => html`<button type="button" key=${c.idx} class="duelx-gravepick__card" data-testid="duel-grave-card"
          style=${c.bonds && c.bonds[0] ? { '--duelx-field-color': fieldColor(c.bonds[0]) } : null}
          onClick=${() => duelAimChooseGrave(c.idx, duelAimApi)}>
          <span class="duelx-gravepick__name">${(typeof duelPool === 'function' && duelPool()?.chess?.[c.id])?.name || duelPool()?.items?.[c.id]?.name || gd.chess(c.id)?.name || t('当前无法发动')}</span>
          <span class="duelx-gravepick__why">#${c.idx + 1} · ${c.projected ? t('除外自身后选择此卡') : ZONE_REASONS[c.reason] || ''}${c.round ? ` · R${c.round}` : ''}</span>
        </button>`)}
        <button type="button" class="duelx-gravepick__cancel" data-testid="duel-grave-cancel"
          onClick=${() => { duelAimCancel(duelAimApi); }}>${t('取消')}</button>
      </div>` : null}
      ${duelRoom && editable && aimBanner?.step === 'yan' && duelAim.active && html`<div class="duelx-payment duelx-branches">
        <strong>${t('选择要去除的炎佑指示物')}</strong>
        <div class="duelx-effects__options">
          ${duelAim.active.ef.yanChoices.map((cards) => html`<button type="button" onClick=${() => {
            const a = duelAim.active;
            if (a?.step !== 'yan') return;
            a.yanUids = cards.map((p) => p.uid);
            duelAimTry(duelAimApi);
            duelAimApi.setBanner(null);
          }}>${cards.map((p) => cardOf(p).name + ' #' + p.uid).join(' + ')}</button>`)}
        </div>
        <button type="button" onClick=${() => duelAimCancel(duelAimApi)}>${t('取消')}</button>
      </div>`}
      ${duelRoom && editable && aimBanner?.step === 'payment' && html`<${DuelPaymentPicker} key=${aimBanner.uid} aim=${aimBanner} api=${duelAimApi} priv=${priv} />`}
      ${duelRoom && editable && aimBanner?.step === 'normal' && html`<${DuelNormalPicker} aim=${aimBanner} api=${duelAimApi} />`}
      ${duelRoom && editable && ['effect', 'branch'].includes(aimBanner?.step) && html`<${DuelEffectPicker} aim=${aimBanner} api=${duelAimApi} />`}
      ${duelRoom && editable && aimBanner?.step === 'deck' && html`<${DuelDeckPicker} key=${aimBanner.ef.id} aim=${aimBanner} api=${duelAimApi} confirm=${duelAimConfirmDeck} cancel=${duelAimCancel} />`}
      ${duelRoom && aimBanner && !gravePick && aimBanner.step !== 'yan' && aimBanner.step !== 'deck' && aimBanner.step !== 'payment' && aimBanner.step !== 'branch' && aimBanner.step !== 'effect' && aimBanner.step !== 'normal' ? html`<div class="gm__aim duelx-aim" role="status" data-testid="duel-aim" data-step=${aimBanner.step}>
        <span class="duelx-reticle" aria-hidden="true"></span>
        <span class="gm__aim__text"><b>${aimBanner.text}</b></span>
        <${Button} size="sm" variant="ghost" data-testid="duel-aim-cancel"
          onClick=${() => { duelAimCancel(duelAimApi); aimBannerSet(null); toast(t('已取消发动'), 'info'); }}>${t('取消')}<//>
      </div>` : null}

      ${/* 规程 策略主动技能面板（协议 2b）。盟约局没有 m.private.bandSkill，组件自己不画任何东西；
           与 ui/commandPanel.js 同时刻只渲染一套 —— 规程局用这一套。 */ null}
      ${bsSkill && bsOpen ? html`<${BandSkillPanel} priv=${priv} onClose=${() => setBsOpen(false)}
        onAim=${() => { setDrawer(null); setSel(null); setDetail(null); setBsAim(true); setBsOpen(false); }} />` : null}

      ${/* 底栏：决斗房是一整套自己的界面（插件式 ui/duelx），官方房是原商店条 —— 两者互斥，永不同时渲染。
            决斗房的 DOM 里因此没有 `.shopbar`，`.duelx-*` 也只在决斗房出现。 */ null}
      ${showShop ? (duelRoom
        ? html`<${DuelxRoot} priv=${priv} editable=${editable} sel=${dockSel} dockCtx=${dockCtx} onDock=${dockAction}
            onRefresh=${() => actions.refresh()} onExtraDraw=${() => actions.extraDraw()} refreshBusy=${refreshBusy}
            onRefuse=${(why) => { audio.sfx('error', { volume: 0.5 }); if (why) toast(why, 'warn'); }}
            onOfferPick=${(idx) => actions.reward(idx)}
            onSupport=${(msg) => {
              duelAimCancel(duelAimApi);
              setDockPick(null);
              actions.activateDuel(msg);
            }}
            onInspectCard=${(piece) => {
              duelAimCancel(duelAimApi);
              setDockPick(null);
              const reward = priv.duel?.effects?.find((ef) => ef.op?.drawFirst && ef.uid === piece.uid);
              if (reward) return duelAimStart(piece, reward, duelAimApi);
              if (piece.banner) return duelEffectOpen(piece, duelAimApi);
              setSel(piece.zone ? null : { uid: piece.uid });
              setDetail(piece.zone ? piece : { kind: 'piece', uid: piece.uid });
            }}>
            ${aimBanner?.step === 'target' && duelAim.active && html`<${DuelTargetLine}
              view=${view} uid=${duelAim.active.uid} tiles=${duelAimApi.aimLegal(duelAim.active)} />`}
            ${phase === PHASE.PREP && !pen && !aimBanner && !drag && !facing && !barCollapsed &&
              html`<${DuelWave} priv=${priv} reading=${!!resolved} onEnemy=${(r) => {
                setSel(null);
                setDetail({ kind: 'enemy', id: r.enemyKey, count: r.count, mods: r.mods });
              }} />`}
          <//>`
        : html`<${ShopBar} priv=${priv} editable=${editable} collapsed=${barCollapsed} refreshBusy=${refreshBusy} onCollapse=${setCollapsed}
        barRef=${barRef} offBonds=${offBonds}
        onBuy=${buy} onLevel=${() => actions.levelUp()} onRefresh=${() => actions.refresh()} onFreeze=${() => actions.freeze()}
        onDetail=${(id, kind, hint) => setDetail({ kind: kind === 'item' ? 'item' : 'chess', id, hint: hint || null, tap: ++cardTap.current })}
        onDetailClose=${() => setDetail((d) => (d?.kind === 'chess' || d?.kind === 'item' ? null : d))}
        onRefuse=${(reason) => { toast(reason, 'warn'); audio.sfx('error', { volume: 0.5 }); }}
        reward=${phase === PHASE.PREP && !rewardMin ? priv?.shop?.rewardOffer || null : null}
        onReward=${(i) => actions.reward(i)} onRewardLater=${() => setRewardMin(true)} onArm=${setArmedCard}
        closure=${gmClosure} />`) : null}

      ${/* closure 商店右下「房间」（bg_open + 方块墙 + 可露希尔立绘）。锚在 HUD 右下角（CSS .croom），放在 .gm__hud 里、
            商店条之后；只有 closure 下才挂 —— initial / 盟约局一帧不变，也不 acquire 任何 Spine 资源。
            生命周期跟随商店挂载（上游 `.croom` 是 `.cshop` 的子节点，`showShop` 为假时整条不渲染）：作战相与观战他人时
            不挂，避免房间在战斗里孤零零留着。 */ null}
      ${showShop && !duelRoom && gmClosure ? html`<${ClosureShopRoom} collapsed=${barCollapsed} onFold=${() => setCollapsed(!barCollapsed)} level=${priv?.shop?.level ?? null} canLevel=${!!priv?.shop && (priv.shop.level ?? 1) < (priv.shop.maxLevel ?? 6)} />` : null}

      ${phase === PHASE.PREP && priv?.shop?.rewardOffer ? html`<${RewardOverlay} priv=${priv} minimized=${rewardMin || barCollapsed}
        onMinimize=${(m) => { setRewardMin(m); if (!m) setCollapsed(false); }} />` : null}

      ${combat || mode === 'settle' ? html`<${CombatHud} pub=${pub} myId=${myId} watching=${watchingNow} hud=${hud} myDone=${!!myDone && alive}
        spectating=${!alive} spectator=${spectator} onWatch=${watchField}
        client=${cc ? { progress, observing: observingName ? { name: observingName } : null, onBack: alive ? backHome : null, layers, layer, onLayer: setLayer } : null} />` : null}

      ${showDeadPill(alive, phase) ? (spectator
        ? html`<div class="gm__dead gm__dead--spectator" role="status"><${GIcon} name="eye" />${t('观战中 · 点击左侧成员头像切换查看')}</div>`
        : html`<div class="gm__dead" role="status"><${Icon} name="close" />${t('你已被淘汰 · 可继续观战队友')}</div>`) : null}

      <${Ticker} />

      ${/* 局内文字聊天 (room.chat): the fixed lower-left log of ui/chatBox.js. Since 2026-10-29 it is opened by the corner's
            对话唤出 key (data-testid="hud-chat", the same toggle as 设置) — not by a bare Enter press; inside the input Enter
            still sends and Esc closes. 收起态（业主 2026-11-04）= 约三条日志的窄框；展开 = 向上长出发言框。打开表情盘挑表情时
            整块让开（hidden=${emoteOpen}），表情盘一关就回到原来的态 —— 两层不会叠在一起。 */ null}
      <${ChatBox} active=${chatOpen} onToggle=${setChatOpen} showTrigger=${false} hidden=${emoteOpen} />

      <div class="ui-slot gm__ui-slot" data-ui-slot="hud.right" aria-label=${t('界面插件')} dangerouslySetInnerHTML=${{ __html: '' }}></div>

      ${/* 左下角落（业主 2026-10-29 第三版）：**表情 → 设置 → 对话唤出 → 全屏**，四颗都是等大的正方形键；
             表情键是 emotes.css 的正方形机器人 logo 键（hud-emoji），对话唤出键就是局内聊天开关（hud-chat）。
             全屏在手机端隐藏（css/devices.css 的 .gm__corner .gm__fs），因为手机浏览器没有元素全屏。
             本仓保留项接在 对话 与 全屏 之间：作战统计（hud-metrics）、干员调配（prep）；房间内的「AI 协作」入口
             排在最后。窄屏仍是 devices.css 的两行 wrap-reverse，前三颗主键正好占满下排。 */ null}
      <div class="gm__corner" ref=${cornerRef}>
        ${showMetrics && metricsOpen ? html`<${CombatMetricsPanel} myId=${myId} onClose=${() => setMetricsOpen(false)} />` : null}
        ${/* §3.6（2026-12-08）：三颗主键带文字标签 —— 旧版 closure `screens/game-perf-*.js:2303/2313/2314` 的同款
              （`EmoteWheel compact` / 设置键 `.gm__tool-label` / `FullscreenButton showLabel`）。CSS 侧我方早已有
              （`iso-skin/game.css:1182-1184` 的 `.gm__corner .gm__gear` / `.gm__tool-label` / `.ewheel__label`，
              与旧版逐条相同），缺的是 DOM。`compact` / `showLabel` 默认 false，其它调用方不受影响。 */ null}
        ${spectator ? null : html`<${EmoteWheel} open=${emoteOpen} onToggle=${setEmoteOpen} onSend=${(id) => actions.emote(id)} disabled=${conn.status !== 'online'} />`}
        <button type="button" class="gm__gear" data-testid="hud-settings" aria-label=${t('设置')} title=${t('设置')} onClick=${() => setSettingsOpen(true)}><${GIcon} name="gear" /></button>
        <${FullscreenButton} class="gm__gear gm__fs" />
        ${spectator ? null : html`<button type="button" class="gm__gear gm__chat" data-testid="hud-chat"
          aria-label=${t('打开对话')} title=${t('打开对话')} aria-pressed=${chatOpen ? 'true' : 'false'}
          aria-controls="match-chat-panel" onClick=${() => setChatOpen(!chatOpen)}><${Icon} name="chat" /></button>`}
        ${/* 左下角「惊变」独立键（业主 2026-10-29）：惊变房的已选惊变从锻造器里拆出来，独占一颗角落键 ——
              与设置 / 对话同一行、同一基线、同一尺寸（ui/hud.js JibianHudButton，样式 css/screens/game.css .gm__jibian）。
              数据门是 jibianShown（观战队友时就是被观战者的惊变），所以观战席上它也在；别的模式没有 m.private.jibian。 */ null}
        ${jibianShown ? html`<${JibianHudButton} count=${jibianCount} open=${zjToolsOpen}
          onClick=${() => setZjToolsOpen(!zjToolsOpen)} />` : null}
        ${/* 左下角「词条」独立键（超限模拟，业主 2026-10-31）：与上面那颗惊变键、设置 / 对话同一行同一尺寸，
              角标 = 两枚并排（业主 2026-11-01「计入，一左一右，一蓝一红」）：左蓝 = 正面饰品数（picked）、
              右红 = 负面词条数（negPicked）；哪一侧是 0 就不画那一枚，两侧都 0 时整枚角标都不画（与炸惊同一个取舍）。
              门是 m.private.relicsOverlimit —— 服务端只对超限局下发这个键，所以普通 / 湮灭 / 炸惊这一行一帧不变
              （ui/overlimitRelics.js overlimitRelicsOf）。 */ null}
        ${overlimitRelics ? html`<${RelicHudButton} count=${relicPicked.length} neg=${relicNegPicked.length}
          open=${relicPanelOpen} onClick=${() => setRelicPanelOpen(!relicPanelOpen)} />` : null}
        ${showMetrics ? html`<button type="button" class="gm__gear gm__metrics" data-testid="hud-metrics" aria-label=${t('作战统计')} title=${t('作战统计')} aria-expanded=${metricsOpen}
          aria-controls="combat-metrics-panel" onKeyDown=${(e) => { if (e.key === ' ') e.stopPropagation(); }} onClick=${() => {
            setMetricsOpen(!metricsOpen);
            setEmoteOpen(false);
            setDetail(null);
            setSel(null);
            setBondOpen(null);
          }}><${Icon} name="signal" /></button>` : null}
        ${prepLoadoutOpen && phase === PHASE.PREP && priv && !priv.ready && !spectator
          ? html`<${LoadoutButton} from="prep" size="sm" />` : null}
        <${AiTakeoverPanel} />
      </div>

      ${drawer ? html`<${EnemyDrawer} tab=${drawer} onTab=${setDrawer} pub=${pub} priv=${priv} onClose=${() => setDrawer(null)}
        bandId=${scoutBandId} bandOwner=${scoutBandOwner}
        onAim=${() => { if (commandAimOpen(priv)) { setDrawer(null); setSel(null); setDetail(null); setAim({ effectId: priv.command.effectId, kind: commandAimKind(priv) }); } }}
        onEnemy=${(k, n) => setDetail({ kind: 'enemy', id: k, count: n })} onChess=${(id) => setDetail({ kind: 'chess', id, foreign: true })} />` : null}

      ${!duelRoom && bondPop ? html`<${BondPopup} bondId=${bondPop.bondId} entry=${bondPop.entry} priv=${bondPop.priv} banned=${pub?.bannedChess || []} owner=${bondPop.name} ownerId=${bondPop.ownerId}
        off=${offBonds.has(bondPop.bondId)} morphMode=${morphMode} zjCombos=${zjCombos}
        overlimit=${!!pub?.isInfinite}
        place=${bpPlace} over=${!!resolved && bpPlace === dSide}
        onClose=${() => setBondOpen(null)} onMember=${(id, items, standInFor, diy) => setDetail({ kind: 'chess', id, owner: bondPop.ownerId, items: items || null, standInFor: standInFor || null, diy: diy || null })} />` : null}

      ${resolved ? html`<${DetailPanel} duel=${duelRoom} detail=${resolved} snapHp=${snapHp} onClose=${() => { setDetail(null); setSel(null); }}
        bonds=${detailBonds} offBonds=${offBonds} loadout=${detailLoadout} ops=${priv?.ops ?? null} side=${dSide} shopOpen=${shopOpen} live=${liveStats} bondTimers=${duelRoom ? null : bondTimers} hideBonds=${duelRoom} voice=${true}
        morphMode=${morphMode} morphSlotMode=${morphSlotMode} zjCombos=${zjCombos} unequipAllowed=${unequipAllow} noSell=${duelRoom}
        duelEffects=${duelRoom ? (priv?.duel?.effects || null) : null} duelItems=${duelRoom ? duelPool()?.items : null}
        onUnequip=${editable && unequipAllow ? (itemUid) => actions.unequip(itemUid) : null}
        onBond=${(id) => openBond(id, detailOwner, 'detail')} />` : null}

      ${selEntry && (!duelRoom || selEntry.piece.kind === 'token') && editable && !facing && !drag && showPrep ? html`<${Underframe} key=${sel.uid} view=${view} uid=${sel.uid}
        row=${pieceTile(selEntry, placeCtx.handSize)?.row} col=${pieceTile(selEntry, placeCtx.handSize)?.col} actions=${ufActionsShown} busy=${selBusy}
        name=${(selEntry.piece.kind === 'item' ? placeCtx.getItem(selEntry.piece.id) : selEntry.piece.kind === 'token' ? gd.token(selEntry.piece.id) : ownShown(selEntry.piece.id))?.name || ''}
        onRetreat=${retreatSel} onSell=${sellSel} onDestroy=${sellSel} />` : null}
    </div>

    ${hasOffers && !sp && !personalChoice ? html`<${OfferOverlay} pub=${pub} myId=${myId} readOnly=${spectator || !alive} onAction=${actions.offer} />` : null}
    ${sp ? (jibianDraft
      ? html`<${JibianOverlay} sp=${sp} myId=${myId} solo=${solo} busyIdx=${spBusy}
          rerollsLeft=${jibianOwn && Number.isInteger(jibianOwn.rerollsLeft) ? jibianOwn.rerollsLeft : 0}
          rerollBusy=${jibianRerollBusy}
          onReroll=${C2S['g.cardRefresh'] ? async (i) => { setJibianRerollBusy(i); await actions.cardRefresh(i); setJibianRerollBusy(null); } : null}
          onPick=${async (i) => { setSpBusy(i); await actions.choice(i); setSpBusy(null); }} />`
      : isOverlimitRelicDraft(pub)
        // 超限「词条」：只有自己那一手在手时才画浮层（选完 = 收起等别人），绝不回落到机变的 ChoiceOverlay
        // （公开帧的 cards 是空的，回落只会画出一张空浮层）。
        ? (overlimitRelicDraft ? html`<${OverlimitRelicOverlay} sp=${overlimitRelicDraft} myId=${myId} solo=${solo} busyIdx=${spBusy}
            onRetreat=${alive && !spectator ? () => actions.retreat() : null}
            onPick=${async (i) => { setSpBusy(i); await actions.choice(i); setSpBusy(null); }} />` : null)
        : html`<${ChoiceOverlay} pub=${pub} sp=${sp} myId=${myId} solo=${solo} busyIdx=${spBusy} total=${total}
            onPick=${async (i) => { setSpBusy(i); await actions.choice(i); setSpBusy(null); }} />`) : null}
    ${personalChoice ? html`<${ChoiceOverlay} key=${personalChoice.id} pub=${pub} sp=${personalChoice} myId=${myId} solo=${solo} personal=${true}
      busyIdx=${personalBusy?.choiceId === personalChoice.id ? personalBusy.idx : null} total=${total}
      onPick=${async (i) => {
        const choiceId = personalChoice.id;
        setPersonalBusy({ choiceId, idx: i });
        await actions.choice(i, choiceId);
        setPersonalBusy((b) => b?.choiceId === choiceId ? null : b);
      }} />` : null}

    ${relicDraft ? html`<${RelicOverlay} key=${relicDraft.id} draft=${relicDraft} busyIdx=${relicBusy} myId=${myId}
      covered=${!!positiveReveal}
      onPick=${async (i) => { setRelicBusy(i); await actions.relic(i); setRelicBusy(null); }}
      onStart=${() => { net.request('g.relic', { start: true }).catch(() => {}); }} />` : null}
    ${/* 规程 · 策略指令链（g.command / g.commandChoice）。
          线上的形状（server/match/player/views.js:137）：m.private.command = commandView(ps)（当前指令）与
          m.private.commandDraft = commandDraftView(ps)（待选的一项，g.commandChoice { choiceId, idx }）；C2S 是
          g.command { effectId, target }。规程以外的对局这两个键都不存在（`...(this.command ? …)`），所以下面两项在
          盟约局一个元素都不画。指令入口本身在本局信息抽屉里（ui/enemyDrawer.js → ui/commandPanel.js CommandEntry），
          这里只接「选择指令」浮层：它与 personalChoice 同一层，挂在 ChoiceOverlay 之后。 */ null}
    ${priv && !spectator ? html`<${CommandDraftOverlay} priv=${priv} />` : null}
    ${!hasOffers && turnPop ? html`<${TurnPopup} key=${turnPop} onDone=${() => setTurnPop(0)} />` : null}

    ${boot && !hasOffers ? html`<${ProtocolBoot} key=${boot.key} players=${players} myId=${myId} leaving=${bootLeaving} />` : null}
    ${roundPop && !hasOffers && (!boot || bootLeaving) && hudIn !== 'wait' ? html`<${RoundPopup} key=${roundPop.key} round=${roundPop.round} gain=${roundGain} left=${roundPop.left} sub=${roundPop.sub}
      watching=${roundPop.watching} onDone=${() => setRoundPop(null)} />` : null}
    ${!hasOffers && banner?.plate && !roundPop ? html`<${PhasePopup} key=${banner.key} tone=${banner.tone} faces=${banner.faces} title=${banner.title} sub=${banner.sub}
      chev=${banner.chev} duration=${banner.duration} onDone=${() => setBanner(null)} />` : null}
    ${!hasOffers && banner && !banner.plate && !roundPop ? html`<${PhaseBanner} key=${banner.key} mode="overlay" title=${banner.title} sub=${banner.sub} micro=${banner.micro}
      tone=${banner.tone} duration=${banner.duration || 1500} onDone=${() => setBanner(null)} />` : null}

    ${/* 超限双 Boss: the full-screen warning the server holds for BOSS_PHASE2_WARN_MS (ui/bossPhaseWarn.js) */ null}
    <${BossPhaseWarn} on=${pub?.phase === PHASE.BOSS_PHASE2_WARN} />

    ${resultBox ? html`<${ResultDialog} key=${resultBox.key} title=${resultBox.title} sub=${resultBox.sub} micro=${resultBox.micro}
      tone=${resultBox.tone} duration=${resultBox.duration} onDone=${() => setResultBox(null)} />` : null}

    ${bossPlate?.kind === 'final' ? html`<${FinalAssaultPlate} key=${bossPlate.key} rows=${bossPlate.rows} total=${bossPlate.total} bossId=${pub?.bossId}
      myId=${myId} onDone=${() => setBossPlate(null)} />`
      : bossPlate?.kind === 'core' ? html`<${HiddenCorePlate} key=${bossPlate.key} bossId=${pub?.hiddenBossId} onDone=${() => setBossPlate(null)} />`
      : bossPlate?.kind === 'end' ? html`<${EndPlate} key=${bossPlate.key} kind=${bossPlate.end} bossId=${pub?.bossId} hiddenBossId=${pub?.hiddenBossId}
        onDone=${() => setBossPlate(null)} />` : null}

    ${facing && view ? html`<${FacingWheel} key=${`${facing.uid}:${facing.row},${facing.col}`} view=${view} row=${facing.row} col=${facing.col}
      grid=${facing.grid} name=${facing.name} onPreview=${previewFacing} onCommit=${commitFacing} onCancel=${cancelFacing} />` : null}

    ${paused ? html`<${PausedOverlay} canResume=${solo} busy=${pauseBusy} onResume=${() => togglePause(false)} onExit=${() => setExitOpen(true)} />` : null}

    ${replace ? html`<${EquipReplaceDialog} request=${replace.request} getItem=${placeCtx.getItem}
      onConfirm=${(uid) => closeReplace(uid)} onCancel=${() => closeReplace(null)} />` : null}

    <${PositiveSlotOverlay} card=${positiveReveal} onClose=${() => { net.request('g.relicSeen', {}).catch(() => {}); setPositiveReveal(null); }} />

    ${priv?.relics ? html`<${RelicCodex} open=${codexOpen} owned=${priv.relics.owned || []} onClose=${() => setCodexOpen(false)} />` : null}

    ${/* 锻造器胶囊点开的两条路（业主 2026-10-29 第二次改版，照原版）：
           rolled != null → 抉择弹窗（ui/forge.js ForgePanel：三档稀有度 + 三张卡 + 点选，Esc / 遮罩 / ✕ 关）；
           否则 → 已锻造属性整合（ui/forge.js ForgedPanel：已锻造的每一项聚合一行）。
           最后一张点掉就关窗（forgeInfo.count 是点击前这一帧的数字），面板自身不再画第二份卡面。 */ null}
    ${zjForgeOpen && forgeInfo ? (zjForgeCards && zjForgeCards.picks.length
      ? html`<${ForgePanel} key=${zjRolledKey} rarity=${zjForgeCards.rarity} picks=${zjForgeCards.picks}
          left=${forgeInfo.count} forged=${forgeInfo.forged} onClose=${closeForgeHud}
          onPick=${(opt) => {
            if (watchingOther) return;                       // 观战队友：只看，不替别人做选择
            forgePick(opt.id);
            actions.forgeTake(opt.id, zjForgeCards.rarity);
            if (forgeInfo.count <= 1) closeForgeHud();
          }} />`
      : html`<${ForgedPanel} entries=${forgeInfo.forged} onClose=${closeForgeHud} />`) : null}

    ${/* 惊变面板（左下角那颗独立键）：直接挂 ui/jibian.js 的 JibianPanel —— **单层三页签**（已选惊变 / 敌方惊变 /
           惊变羁绊），没有外层页签、也没有「惊变一览」；外壳与页签样式全在 css/screens/jibian.css 的 .zjpanel 里
           （矮屏限高由 css/screens/game.css 的 .gm .zjpanel[data-testid="jibian-panel"] 那条补）。锻造器不进这个面板。 */ null}
    ${zjToolsOpen && jibianShown ? html`<${JibianPanel} jibian=${jibianShown} enemy=${enemyJibian}
      watchingName=${jibianWatchName} onClose=${() => setZjToolsOpen(false)} />` : null}
    ${/* 已选词条面板（左下角那颗「词条」键）：照抄炸惊那颗键与面板的分法 —— 开关在这张屏、面板只报关闭。
           外壳与行版式全在 css/screens/jibian.css 的 .zjpanel / .zjsel 里（矮屏限高与分组色条由
           css/screens/overlimitRelics.css 的 .zjpanel--relics 补）。数据只读 m.private.relicsOverlimit.picked，
           面板关掉 / 服务端换了 picked 都只是重画，不发任何 g.*。 */ null}
    ${relicPanelOpen && overlimitRelics ? html`<${OverlimitRelicPanel} picked=${relicPicked} negPicked=${relicNegPicked}
      onClose=${() => setRelicPanelOpen(false)} />` : null}
    ${enemyReveal ? html`<${EnemyJibianReveal} key=${enemyReveal.key} enemy=${enemyReveal} onClose=${() => setEnemyReveal(null)} />` : null}

    <${SettingsModal} open=${settingsOpen} onClose=${() => setSettingsOpen(false)}
      combatSpeed=${pub?.isInfinite ? (pub.speedPref || 1) : null}
      onCombatSpeed=${pub?.isInfinite ? (sp) => actions.combatSpeed(sp) : null} />
    <${DownedPlate} open=${downed} onWatch=${() => setDowned(false)} onLeave=${() => { setDowned(false); setExitOpen(true); }} />
    <${ExitModal} open=${exitOpen} onClose=${() => setExitOpen(false)} solo=${solo} />
  </div>`;
}
