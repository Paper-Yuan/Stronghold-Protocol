import { useState } from '../../../vendor/hooks.module.js';
import { t } from '../../../shared/i18n.js';
import { html } from '../components.js';
import { fieldColor } from './deckCards.js';
import { formatDuelEffect } from './effectText.js';
import { deckSelection, deckTiles, moveOrder } from './deckChoice.js';

function label(card) {
  const kind = card.kind === 'chess' ? t('{n}阶干员', { n: card.tier }) :
    card.kind === 'SPELL' ? t('魔法') : card.kind === 'TRAP' ? t('陷阱') : t('装备');
  return card.name + ' · ' + kind;
}

export function DuelDeckPicker({ aim, api, confirm, cancel }) {
  const { plan } = aim;
  const initial = plan.sort ? plan.cards.map((c) => c.index) : [];
  const [picks, setPicks] = useState(initial);
  const [graves, setGraves] = useState([]);
  const [sourceUid, setSource] = useState(null);
  const selection = { picks, graves, sourceUid };
  const live = api.deckPlan(aim);
  const result = deckSelection(plan, live, selection);
  const blocked = result?.units.length && !deckTiles(result.units, []).length;
  const toggle = (ids, i, limit) => ids.includes(i) ? ids.filter((id) => id !== i) :
    limit === 1 ? [i] : [...ids, i];
  const style = (card) => ({ '--duelx-field-color': fieldColor(card.field) });
  function choices(group, selected, limit, update) {
    return html`<div class="duelx-deckpick__grid">${plan[group].map((c) => {
      const i = c.index;
      const rank = selected.indexOf(i);
      const duplicate = group === 'grave' && plan.grave.some((g) => selected.includes(g.index) && g.id === c.id);
      const available = live?.[group].some((v) => v.index === i && v.id === c.id && v.enabled);
      return html`<button key=${i} type="button" style=${style(c)} aria-pressed=${rank >= 0 ? 'true' : 'false'}
        disabled=${rank < 0 && (!available || duplicate || (limit > 1 && selected.length >= limit))}
        onClick=${() => update(toggle(selected, i, limit))}>
        ${rank >= 0 ? '✓ ' + (rank + 1) + ' · ' : ''}${group === 'hand' ? '' : '#' + (i + 1) + ' '}${label(c)}
      </button>`;
    })}</div>`;
  }
  const title = formatDuelEffect(aim.ef).title;
  return html`<div class="duelx-payment duelx-deckpick" role="group" aria-label=${title} data-testid="duel-deckpick">
    <strong>${title}</strong>
    <div class="duelx-deckpick__body">
      ${plan.need > 0 && html`<b>${t('选择不同名墓地卡放回牌库底')} (${graves.length}/${plan.need})</b>
        ${choices('grave', graves, plan.need, setGraves)}`}
      ${plan.sort ? html`<b>${t('牌库顶')} ↓</b>
        ${picks.map((i, rank) => {
          const c = plan.cards[i];
          return html`<div class="duelx-deckpick__order" key=${i} style=${style(c)}>
            <span>${rank + 1}. ${label(c)}</span>
            <button type="button" aria-label=${t('上移 {name}', { name: c.name })} disabled=${!rank}
              onClick=${() => setPicks(moveOrder(picks, rank, rank - 1))}>↑</button>
            <button type="button" aria-label=${t('下移 {name}', { name: c.name })} disabled=${rank === picks.length - 1}
              onClick=${() => setPicks(moveOrder(picks, rank, rank + 1))}>↓</button>
          </div>`;
        })}` : html`<b>${plan.mill ? t('选择送墓卡牌') : t('翻掘候选')} (${picks.length}/${plan.count})</b>
          ${choices('cards', picks, plan.count, setPicks)}`}
      ${plan.extra && html`<b>${t('可选特召，不选则跳过')}</b>
        ${choices('hand', sourceUid == null ? [] : [sourceUid], 1, (ids) => setSource(ids[0] ?? null))}`}
      ${blocked ? html`<span role="alert">${t('所选干员没有可用落点')}</span>` : null}
    </div>
    <div class="duelx-deckpick__footer">
      <button type="button" onClick=${() => cancel(api)}>${t('取消')}</button>
      <button type="button" onClick=${() => { setPicks(initial); setGraves([]); setSource(null); }}>${t('重置')}</button>
      <button type="button" disabled=${!result || !!blocked} onClick=${() => confirm(aim, selection, api)}>
        ${plan.board || sourceUid != null ? t('选择落点') : t('确认发动')}
      </button>
    </div>
  </div>`;
}
