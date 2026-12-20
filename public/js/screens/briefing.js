// Briefing — INFO_CHECK "1/2 确认本局信息" (research 06 §4.1, D1): enemy leader (portrait, name, round, abilities),
// stage (+ its pool: 战场固定 / 战场随机（共N张）), 特有敌人 factions (icon, name; the description in the tooltip), the ready
// count x/N with person pips, the 准备就绪 button (g.infoReady) and the countdown. The bond rows and the
// 本局禁用干员 avatars, with the player's own 自选 pieces out of the shop (m.private.diyBanned), are ui/matchInfo.js — the
// same blocks the strategy draft's 本局信息 dialog shows (screens/bandDraft.js).
// Layout (isomerpoi `initial`, the 2026-11-11 screenshot): the scrolling bond / banned-operator sections on the left;
// the battlefield thumbnail, leader and faction rows on the right.
//
// task-21 (UI port, owner's ruling 2026-12-06): this screen is iso's initial briefing. Two things this repo has that
// iso does not stay in it, inside the left column: the 规程 solo 核心盟约二选一 picker (ui/bondGroupPicker.js) and the
// 炸惊模拟's own 玩法包 block with its special-phase list (brief-zj__phases). The 设置 → 外观「经典界面」 switch
// (settings.classicUi) brings the former screen back unchanged (screens/briefing-classic.js).
//
// [PORT] vs iso: iso's stage thumbnail is its own static-picture StagePreview plus a separate StagePreviewDialog
// (ui/stagePreview-70ead0fe2d9b.js); this repo's ui/stagePreview.js is the live one (GL probe, scene thumbs) and already
// carries the zoom button and the battlefield dialog itself, so the thumbnail here is that component and no second
// dialog is added.

import { useState } from '../../vendor/hooks.module.js';
import { html, Button, Icon, Tooltip } from '../ui/components.js';
import { useGameData, Img, RichText } from '../ui/gameComponents.js';
import { StagePreview } from '../ui/stagePreview.js';
import { StepHeader, ExitModal } from '../ui/matchChrome.js';
import { MatchBondRow, BannedOperators, matchInfoModel, SetupTitle } from '../ui/matchInfo.js';
import { BondGroupPicker } from '../ui/bondGroupPicker.js';
import { LoadoutButton } from './loadout.js';
import { UnofficialMark, VersionTag } from '../ui/pluginTag.js';
import { SetupReroll } from '../ui/setupReroll.js';
import { BriefingScreen as ClassicBriefingScreen } from './briefing-classic.js';
import { actions } from '../ui/gameActions.js';
import { factionTypes, sortedPlayers, phaseTotalSeconds } from '../ui/gameLogic.js';
import { enemyIconUrl, factionIconUrl } from '../ui/assetUrls.js';
import { officialBonds } from '../ui/zjView.js';
import { ZHAJING_DIFFICULTY } from './extensionModes.js';
import { settingsStore } from '../ui/settingsStore.js';
import { useStore } from '../store.js';
import { RANDOM_MODE, RANDOM_MODE_NAME } from '../../../shared/randomMode.js';
import { data } from '../data.js';
import { t } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** INFO_CHECK screen. */
export function BriefingScreen() {
  // The classic look is chosen once per mount (a screen is not re-skinned mid-visit): settings.classicUi.
  const classicUi = useStore((s) => s.classicUi === true, Object.is, settingsStore);
  if (classicUi) return html`<${ClassicBriefingScreen} />`;
  return html`<${InitialBriefing} />`;
}

function InitialBriefing() {
  const pub = useStore((s) => s.match.public);
  const priv = useStore((s) => s.match.private);
  const myId = useStore((s) => s.me.playerId);
  const solo = useStore((s) => s.room?.mode === 'solo') || String(pub?.modeId || '').includes('single');
  // gameplay plugins (DESIGN §32.6): the briefing says the match is unofficial
  const room = useStore((s) => s.room);
  const gd = useGameData();
  const [exit, setExit] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!pub) return null;

  const players = sortedPlayers(pub);
  const me = players.find((p) => p.playerId === myId);
  const readyN = players.filter((p) => p.ready).length;
  const mode = gd.config?.modes?.[pub.modeId];
  // (+ the own 自选 pieces this match leaves out of the shop: m.private.diyBanned). officialBonds(): the bonds a mode
  // switches off stay greyed here, the way the classic briefing reads them.
  const info = matchInfoModel(pub, { bonds: officialBonds(gd.list('bonds'), pub?.modeId ?? pub?.difficulty), chess: gd.chess, mode, priv, diyData: { chess: data.get('chess'), backups: data.get('backups') } });
  const boss = pub.bossId ? gd.boss(pub.bossId) : null;
  const bossEnemy = boss ? gd.enemy(boss.enemyKey) : null;
  const stage = pub.stageId ? gd.stage(pub.stageId) : null;
  // the mode's battlefield pool (config.json modes[].stages): 标准 is always 战场#01, 险境+ draw one at random
  const poolN = Array.isArray(mode?.stages) ? mode.stages.length : 0;
  const pool = poolN > 1 ? t('战场随机（共{poolN}张）', { poolN }) : poolN === 1 ? t('战场固定') : '';
  const types = factionTypes(pub.factions);
  const factions = gd.factions?.types || {};
  const m = gd.m;
  const bossRound = (pub.randomMode ? pub.lastRound ?? mode?.bossRound : mode?.bossRound ?? pub.lastRound) ?? 14;

  // 炸惊模拟 (ZHAJING): its own name / description, and the special 阶段 by NAME only — the 惊变 cards are drawn when
  // the phase opens, so the briefing has nothing to leak and prints nothing but the round and the kind.
  const zhajing = mode && mode.difficulty === ZHAJING_DIFFICULTY ? mode : null;
  const PHASE_KIND = { jibian: t('惊变阶段'), express: t('急速'), bountyHigh: t('悬赏') };
  const phases = zhajing && zhajing.spPhaseKinds && typeof zhajing.spPhaseKinds === 'object'
    ? Object.entries(zhajing.spPhaseKinds).map(([r, k]) => ({ round: Number(r), kind: k }))
      .filter((x) => Number.isInteger(x.round)).sort((a, b) => a.round - b.round)
    : [];

  const ready = async () => {
    if (busy || me?.ready) return;
    setBusy(true);
    try { await actions.infoReady(pub.setupRevision ?? 0); }
    finally { setBusy(false); }
  };

  return html`<div class="screen brief brief--split">
    <div class="brief__bg" aria-hidden="true"></div>
    <${StepHeader} step=${1} of=${3} title=${html`<${SetupTitle} label=${t('确认本局信息')}/>`} micro="BRIEFING // INFO CHECK" pub=${pub}
      status=${html`<${SetupReroll} pub=${pub}/>`} total=${phaseTotalSeconds(pub, gd.config)} onExit=${() => setExit(true)} />
    <${UnofficialMark} room=${room} class="brief__modmark" /><${VersionTag} room=${room} class="brief__vertag" />
    <main class="brief__main">
      <div class="brief__bonds-column">
      ${pub.randomMode ? html`<div class="brief-fire" data-testid="brief-firepower" style="--i:0">
        <b>${RANDOM_MODE_NAME}${pub.variant === 'endurance' ? t(' · 持久鏖战') : t(' · 快速突袭')}</b>
        <span>${t('干员生命 ×{allyHp}、攻击 ×{allyAtk}、防御 ×{allyDef}；技力恢复加速', { allyHp: RANDOM_MODE.multipliers.allyHp, allyAtk: RANDOM_MODE.multipliers.allyAtk, allyDef: RANDOM_MODE.multipliers.allyDef })} ${Math.round((RANDOM_MODE.firepower.spRecoveryMul - 1) * 100)}${t('%（保留原生技能轴），再部署缩短')} ${Math.round((1 - RANDOM_MODE.firepower.redeployMul) * 100)}${t('%，部署上限 9 人。')}${(pub.variant === 'endurance' ? RANDOM_MODE.endurance.totalRounds : RANDOM_MODE.totalRounds)} ${t('回合轻松乱斗，保持防线迎战复合怪潮与悬赏 BOSS；终局领袖关卡 {seconds} 秒限时。', { seconds: RANDOM_MODE.finalLevel.seconds })}</span>
      </div>` : null}

      ${!info.duel ? html`<section class="brief-sec brief-sec--core" style="--i:2"><${MatchBondRow} title=${t('核心盟约')} micro="CORE BONDS" bonds=${info.core} model=${info} compactLegend=${true} /></section>

      ${/* 规程 solo · 核心盟约二选一 (g.bondGroup): only a match that publishes m.public.bondChoice draws it; the four
            盟约 versions never do. It sits right under 核心盟约 — the decision it changes — so it is on the first screen
            (QA I-3: it used to follow the banned list, six scrolls down). */ null}
      <${BondGroupPicker} pub=${pub} bonds=${officialBonds(gd.list('bonds'), pub?.modeId ?? pub?.difficulty)} me=${me} />

      <section class="brief-sec brief-sec--addon" style="--i:3">
        <${MatchBondRow} title=${t('附加盟约')} micro="ADD-ON BONDS" bonds=${info.addon} model=${info} compactLegend=${true} />
      </section>` : null}
      <section class="brief-sec brief-sec--banned" style="--i:4"><${BannedOperators} model=${info} grouped=${true} /></section>

      ${zhajing ? html`<section class="brief-sec brief-sec--zj" style="--i:5" data-testid="brief-zhajing">
        <header class="brief-h"><span>${t('玩法包')}</span><span class="micro">${zhajing.code || ''}</span></header>
        <div class="brief-zj">
          <b class="brief-zj__name">${t(zhajing.name || '')}</b>
          <p class="brief-zj__desc">${t(zhajing.desc || '')}</p>
          ${phases.length ? html`<ul class="brief-zj__phases">
            ${phases.map((x) => html`<li key=${x.round} data-kind=${x.kind}><span class="num">R${x.round}</span>${PHASE_KIND[x.kind] || x.kind}</li>`)}
          </ul>` : null}
        </div>
      </section>` : null}
      </div>
      <aside class="brief__enemy-column brief-sec" style="--i:1" aria-label=${t('本局敌方')}>
        <${StagePreview} stageId=${pub.stageId} stage=${stage} name=${stage?.name} pool=${pool} />
        <div class="brief-enemy">
          <div class="brief-boss">
            <div class="brief-boss__art">
              ${bossEnemy ? html`<${Img} src=${enemyIconUrl(m, boss.enemyKey)} class="brief-boss__img" fallback=${html`<span class="brief-boss__q">?</span>`} />`
                : html`<span class="brief-boss__q">?</span>`}
            </div>
          </div>
          <div class="brief-boss__text">
            <span class="brief-boss__tag">${t('敌方领袖')}</span>
            <h2 class="brief-boss__name">${boss?.name || bossEnemy?.name || t('未知领袖')}</h2>
            <${Tooltip} text=${Array.isArray(boss?.abilities) && boss.abilities.length ? html`<ul class="brief-boss__abil">
              ${boss.abilities.slice(0, 3).map((a, i) => html`<li key=${i}><${RichText} text=${a} /></li>`)}
            </ul>` : null}><span class="brief-boss__when" tabindex="0">${t('第 {n} 回合 · 最终攻势', { n: bossRound })}</span><//>

          </div>
          <div class="brief-factions">
            ${types.length ? types.map((ty) => html`<${Tooltip} key=${ty} text=${factions[ty]?.desc || null}>
              <div class="brief-faction" tabindex="0">
                <span class="brief-faction__icon"><${Img} src=${factionIconUrl(m, factions[ty]?.icon)} /></span>
                <b class="brief-faction__name">${factions[ty]?.name || ty}</b>
              </div>
            <//>`) : html`<p class="t-dim">${t('本局没有特有敌人')}</p>`}
          </div>
        </div>
      </aside>

    </main>
    <footer class="brief__foot">
      <${LoadoutButton} from="briefing" size="lg" class="brief-loadout" />
      <div class="brief-ready">
        <span class="brief-ready__txt">${t('已就绪')}<b class="num">${readyN}</b><span class="num">/${players.length}</span></span>
        <span class=${cx('brief-ready__pips', players.length > 4 && 'is-many')}>${players.length > 4
          ? html`<i class=${cx(readyN > 0 && 'on')} title=${players.map((p) => p.name).join(' / ')}><${Icon} name="user" /></i><b class="brief-ready__x num">×${players.length}</b>`
          : players.map((p) => html`<i key=${p.playerId} class=${cx(p.ready && 'on', p.playerId === myId && 'me')} title=${p.name}><${Icon} name="user" /></i>`)}</span>
      </div>
      <${Button} variant="primary" size="xl" class="brief-go" icon=${me?.ready ? 'check' : me ? 'play' : 'eye'} active=${!!me?.ready} loading=${busy}
        disabled=${!!me?.ready || !me || !!pub.rerollVote} onClick=${ready}>${me?.ready ? t('已就绪') : me ? t('准备就绪') : t('观战中')}<//>
    </footer>
    <${ExitModal} open=${exit} onClose=${() => setExit(false)} solo=${solo} />
  </div>`;
}
