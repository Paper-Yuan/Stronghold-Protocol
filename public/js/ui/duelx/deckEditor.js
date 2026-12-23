import { loadPref, savePref } from '../../store.js';
import { INDEX_URL } from '../assetSource.js';
import { currentAccount } from '../accounts.js';
import { useLayoutEffect, useMemo, useRef, useState } from '../../../vendor/hooks.module.js';
import { t } from '../../../shared/i18n.js';
import { html, Icon } from '../components.js';
import { data, useData } from '../../data.js';
import { useLang } from '../lang.js';
import { DUEL_FIELDS, ensureDuelPool, fieldColor, cardArt } from './deckCards.js';
import { fieldName, formatDuelEffect } from './effectText.js';
import { CORE_FIELD_TABLE, createDeckIndex, filterCards, diagnoseDeck, deckHint, EQUIP_TOTAL_CAP, isCoreField, MAX_DECK_FIELDS } from './deckModel.js';
import { buildDeckForSeat, completeDeck } from './deckBuild.js';

const same = (a, b) => a.length === b?.length && a.every((v, i) => v === b[i]);
const saved = (draft, room) => same(draft.deck, room.myDeck) && same(draft.fields, room.myDeckFields);
const kinds = () => ({ chess: t('干员'), spell: t('魔法'), trap: t('陷阱') });
const tint = (field) => ({ '--stripe': fieldColor(field) });
const label = (c) => c.kind === 'chess' ? t('{n} 阶', { n: c.tier }) : c.equipSpell ? t('装备魔法') : c.rec.spellType === 'FIELD' ? t('场地魔法') : c.rec.spellType === 'CONTINUOUS' ? t('永续魔法') : kinds()[c.kind];

// Read the combined pool's missing portraits without changing the active season's asset source.
let artRequest;
async function editorPool() {
  artRequest ??= fetch(INDEX_URL).then((r) => r.ok ? r.json() : null).catch(() => null);
  const [pool, art] = await Promise.all([ensureDuelPool(), artRequest]);
  if (!pool || !art) return pool;
  const chess = {};
  for (const [id, card] of Object.entries(pool.chess)) {
    const extra = art.chars?.[card.charId];
    const fallback = extra?.portrait1 || extra?.portrait2 || extra?.avatar || art.reportAvatars?.[card.charId];
    chess[id] = fallback ? { ...card, editorArt: fallback } : card;
  }
  return { ...pool, chess };
}

const emptyDeck = { fields: [], deck: [] };

function readLibrary(key) {
  const list = loadPref(key, []);
  return Array.isArray(list) ? list.filter((d) => typeof d?.name === 'string' && d.name.trim()
    && Array.isArray(d.fields) && d.fields.every((f) => DUEL_FIELDS.includes(f))
    && Array.isArray(d.deck) && d.deck.length <= 60 && d.deck.every((id) => typeof id === 'string')) : [];
}

export function DeckEntry({ room = null, disabled, submit, choice = null }) {
  const [open, show] = useState('');
  const [local, edit] = useState(null);
  const [pool, load] = useState(null);
  const [failed, fail] = useState(false);
  const [name, rename] = useState('');
  const [original, source] = useState(null);
  const [message, tell] = useState('');
  const [library, list] = useState([]);
  const [pending, wait] = useState(false);
  const dialog = useRef(null);
  const key = 'duel.decks.' + currentAccount().id;
  const active = room ? { fields: room.myDeckFields ?? [], deck: room.myDeck ?? [] } : choice ?? emptyDeck;
  const draft = local ?? active;
  const caption = t('构筑卡组');
  const begin = (page) => {
    list(readLibrary(key));
    tell('');
    show(page);
  };
  const applyDeck = async (d) => {
    if (pending) return false;
    wait(true);
    try {
      if (!await submit(d && { fields: d.fields, deck: d.deck })) { tell(t('提交失败，草稿已保留')); return; }
      edit(null);
      source(null);
      rename('');
      show('');
      return true;
    } finally { wait(false); }
  };
  const persist = (rows) => {
    savePref(key, rows);
    if (JSON.stringify(loadPref(key, null)) !== JSON.stringify(rows)) {
      tell(t('本机保存失败，请检查存储空间'));
      return false;
    }
    list(rows);
    return true;
  };
  const save = () => {
    const title = name.trim();
    const rows = readLibrary(key);
    const item = { name: title, fields: draft.fields, deck: draft.deck };
    if (rows.some((d) => d.name === title && title !== original)) { tell(t('卡组名称已存在')); return; }
    const pos = rows.findIndex((d) => d.name === original);
    if (pos < 0) rows.unshift(item);
    else rows[pos] = item;
    if (persist(rows)) { rename(title); source(title); tell(''); show('library'); }
  };
  const isOpen = !!open;
  useLayoutEffect(() => {
    if (!isOpen) return;
    const node = dialog.current;
    const hint = document.querySelector('.rotate-hint');
    const sync = () => {
      if (hint?.offsetWidth) node.close();
      else if (!node.open) node.showModal();
    };
    const observer = new ResizeObserver(sync);
    if (hint) observer.observe(hint);
    sync();
    let alive = true;
    editorPool().then((value) => {
      if (alive) { load(value); fail(!value); }
    });
    return () => { alive = false; observer.disconnect(); node.close(); };
  }, [isOpen]);
  const close = () => { if (!pending) show(''); };
  return html`<div class="dx-launch">
    <button type="button" class="dx-library-open" onClick=${() => begin('library')}>
      <${Icon} name="book" /><span>${t('选择卡组')}</span>
      <b>${active.deck.length ? active.fields.map(fieldName).join(' / ') + ' · ' + active.deck.length : t('自动构筑')}</b>
    </button>
    <button class="dx-entry" type="button" aria-label=${caption} title=${caption} onClick=${() => begin('edit')}>
      <${Icon} name="edit" /><span>${caption}</span>
    </button>
  </div>
  ${open && html`<dialog class="dx-editor" ref=${dialog} data-page=${open} aria-label=${open === 'edit' ? caption : t('选择卡组')}
    onKeyDown=${(e) => { if (e.key === 'Escape' || e.key === 'Tab') e.stopPropagation(); }}
    onCancel=${(e) => { e.preventDefault(); close(); }}>
    ${!pool ? html`<div role="status">${failed ? t('卡池加载失败，请刷新页面') : t('加载中…')}
      <button onClick=${close}>${t('关闭')}</button></div>`
      : open === 'library' ? html`<${Library} pool=${pool} library=${library} active=${active} close=${close}
        disabled=${disabled || pending} message=${message} choose=${applyDeck} room=${room}
        remove=${(d) => persist(readLibrary(key).filter((v) => v.name !== d.name))}
        start=${(d) => { edit(d); rename(d.name || ''); source(d.name || null); tell(''); show('edit'); }} />`
      : html`<${Editor} pool=${pool} room=${room || { myDeck: active.deck, myDeckFields: active.fields }} draft=${draft} edit=${edit}
        close=${close} disabled=${disabled || pending} submit=${room ? submit : applyDeck} lobby=${!room}
        name=${name} rename=${(v) => { rename(v); tell(''); }} save=${save} message=${message} />`}
  </dialog>`}`;
}

function Library({ pool, library, active, choose, disabled, start, close, remove, message, room }) {
  useData('assets', 'chess');
  const index = useMemo(() => createDeckIndex(pool), [pool]);
  const examples = useMemo(() => DUEL_FIELDS.map((f, i) => completeDeck(i + 1, [f], [], index))
    .filter((d) => d.ok), [index]);
  const [deleting, confirm] = useState(null);
  const tile = (d) => {
    const report = diagnoseDeck(d.deck, d.fields, index);
    const field = d.fields.map(fieldName).join(' / ');
    const selected = same(d.deck, active.deck) && same(d.fields, active.fields);
    const cover = d.deck.map(index.get).filter((c) => c?.kind === 'chess').sort((a, b) => b.tier - a.tier)[0];
    return html`<article class="dx-slot" style=${tint(d.fields[0])} key=${d.name || field} data-current=${selected}>
      <div class="dx-cover">${cover && html`<${Face} card=${cover} />`}</div>
      <div><strong>${d.name || field}</strong>
        <small>${d.name ? field : t('主卡组')} · ${d.deck.length} / 60</small>
        <p>${report.ok ? Object.entries(kinds()).map(([k, text]) => text + ' ' + report.kinds[k]).join('  ') : deckHint(report.issues[0], index)}</p>
      </div>
      <footer><button class="dx-primary" disabled=${disabled || !report.ok || selected} onClick=${() => choose(d)}>
        ${selected ? t('已选定') : room ? t('提交卡组') : t('选用')}</button>
        <button onClick=${() => start(d)}>${t('编辑')}</button>
        ${d.name && html`<button onClick=${() => {
          if (deleting !== d.name) confirm(d.name);
          else { remove(d); confirm(null); }
        }}>${deleting === d.name ? t('确认删除') : t('删除')}</button>`}
      </footer></article>`;
  };
  return html`<div class="dx-library">
    <header><strong>${t('选择卡组')}</strong><b>${t('本机卡组')} · ${library.length}</b>
      ${!room && active.deck.length > 0 && html`<button onClick=${() => choose(null)}>${t('自动构筑')}</button>`}
      <button class="dx-primary" onClick=${() => start(emptyDeck)}>${t('新建卡组')}</button>
      <button aria-label=${t('关闭')} onClick=${close}>×</button>
    </header>
    ${message && html`<p role="alert">${message}</p>`}
    <div class="dx-shelves">
      ${library.length > 0 && html`<h2>${t('本机卡组')}</h2><div>${library.map(tile)}</div>`}
      <h2>${t('示例构筑')}</h2><div>${examples.map(tile)}</div>
    </div>
  </div>`;
}

// Decoration only. Unknown or newly designed effects use the card-type crest.
const crests = {
  search: 'search', draw: 'copy', excavate: 'eye', recover: 'refresh', revive: 'hourglass',
  trapLethal: 'shield', freezeSelected: 'snow', attachMaterial: 'link', buffAtk: 'sword',
  snapshotBuff: 'crown', summonHand: 'rook', bounceHand: 'rotate', exitZone: 'warn',
};

function Face({ card }) {
  const src = cardArt(card.rec, card.kind === 'chess' ? 'chess' : 'item').src || card.rec.editorArt;
  const symbol = (card.spell && crests[card.rec.effects?.[0]?.op?.kind])
    || (card.equipSpell ? 'sword' : { chess: 'rook', spell: 'book', trap: 'blast' }[card.kind]);
  return html`<span class="dx-face" data-kind=${card.kind} style=${tint(card.fields[0])}>
    ${src ? html`<img key=${src} src=${src} alt="" loading="lazy" draggable="false" onError=${(e) => { e.currentTarget.hidden = true; }} />` : null}
    <i class="dx-sigil" aria-hidden="true"><${Icon} name=${symbol} /></i>
    ${card.kind === 'chess' && html`<i class="dx-stars" aria-hidden="true">${'★'.repeat(card.tier)}</i>`}
    <b>${label(card)}</b></span>`;
}

function Details({ selected, index, report, add, remove, preview }) {
  // Keep pointer motion local to the detail pane, without re-rendering the pool.
  const [hovered, hover] = useState(null);
  useLayoutEffect(() => {
    preview.current = hover;
    return () => { preview.current = null; };
  }, [preview]);
  const card = index.get(hovered ?? selected);
  if (!card) return html`<p>${t('选择卡牌查看详情')}</p>`;
  const status = report.cardStatus(card.id);
  const effects = card.rec.effects ?? (card.rec.effect ? [card.rec.effect] : []);
  return html`<div class="dx-profile" data-kind=${card.kind} style=${tint(card.coreFields[0] ?? card.fields[0])}>
    <${Face} card=${card} /><div><h2>${card.name}</h2>
    <p><small>${t('大盟约')}：${card.coreFields.map(fieldName).join(' / ') || t('无')}</small> · <small>${t('盟约')}：${card.fields.map(fieldName).join(' / ') || (card.generic ? t('泛用') : '—')}</small></p>
    ${card.equipSpell && html`<small>${card.generic ? t('泛用装备魔法') : t('盟约装备魔法')}</small>`}
    <p>${t('同名')} ${status.count} / ${status.cap}</p></div></div>
    <div class="dx-row">
      <button disabled=${!report.counts.get(card.id)} onClick=${() => remove(card.id)}>${t('移除')}</button>
      <button class="dx-primary" disabled=${!status.remaining} onClick=${() => add(card.id)}>${t('加入卡组')}</button>
    </div>
    ${card.rec.duelText ? html`<article><p>${card.rec.duelText}</p></article>` : effects.map((ef, i) => {
      const f = formatDuelEffect(ef);
      return html`<article key=${ef.id}><strong>${i + 1} / ${f.phase} · ${f.limitText}</strong>
        <p>${[f.cond, f.costText, f.title].filter(Boolean).join(' · ')}</p></article>`;
    })}
    ${!card.rec.duelText && !effects.length && html`<p>${card.rec.desc || t('无决斗效果')}</p>`}`;
}

function Editor({ pool, room, draft, edit, close, disabled, submit, lobby, name, rename, save, message }) {
  useData('chess', 'assets');
  const lang = useLang();
  const locale = data.locale();
  const index = useMemo(() => createDeckIndex(pool), [pool, lang, locale]);
  const { fields, deck } = draft;
  const report = useMemo(() => diagnoseDeck(deck, fields, index), [deck, fields, index]);
  // 大盟约数量不限 (owner 2026-12-12): one slot per declared field plus one empty slot to add the next — up to the
  // field table's 17. A deck that already declares all of them shows no trailing slot.
  const slots = Array.from({ length: Math.min(MAX_DECK_FIELDS, fields.length + 1) }, (_, i) => i);
  const [tab, setTab] = useState(1);
  const [selected, select] = useState(deck[0]);
  const dragging = useRef(null);
  const preview = useRef(null);
  const peek = (e, id) => {
    if (e.pointerType === 'mouse' && !dragging.current && window.innerWidth >= 980) preview.current?.(id);
  };
  const [query, filter] = useState({ keyword: '', kind: '', tier: '', field: '', effect: '' });
  const [error, warn] = useState('');
  const [seed, next] = useState(1);
  const [history, remember] = useState([]);
  const list = useRef(null);
  const cards = useMemo(() => {
    const rows = filterCards(index, {
      ...query, fields: query.field ? [query.field] : [], tier: Number(query.tier) || null,
      hasEffect: query.effect ? query.effect === 'yes' : null,
    });
    // Stable grouping keeps entries still while adding cards to the draft:
    // declared-field cards first, generic cards second, other-field cards last.
    const declared = new Set(fields);
    const rank = (c) => c.fields.some((f) => declared.has(f)) ? 0 : c.generic ? 1 : 2;
    return fields.length ? rows.sort((a, b) => rank(a) - rank(b)) : rows;
  }, [index, query, fields]);
  useLayoutEffect(() => { list.current.scrollTop = 0; }, [fields]);
  const change = (key) => (e) => {
    filter({ ...query, [key]: e.currentTarget.value });
    list.current.scrollTop = 0;
  };
  const update = (ids, declared = fields) => {
    remember([...history.slice(-29), draft]);
    warn('');
    edit({ fields: declared, deck: ids });
  };
  const add = (id) => { if (report.cardStatus(id).remaining) update([...deck, id]); };
  const remove = (id) => {
    const i = deck.lastIndexOf(id);
    if (i >= 0) update([...deck.slice(0, i), ...deck.slice(i + 1)]);
  };
  const auto = (sample) => {
    const result = sample ? buildDeckForSeat(seed, fields, index) : completeDeck(seed, fields, deck, index);
    if (!result.ok) { warn(t('无法补全，请检查字段和配额')); return; }
    update(result.deck, result.fields);
    next(seed + 1);
    setTab(1);
  };
  const sortDeck = () => {
    const types = ['chess', 'spell', 'trap'];
    const rank = (id) => types.indexOf(index.get(id)?.kind);
    const tier = (id) => index.get(id)?.tier || 0;
    const sorted = [...deck].sort((a, b) => rank(a) - rank(b) || tier(b) - tier(a) || (a < b ? -1 : a > b ? 1 : 0));
    if (!same(sorted, deck)) update(sorted);
  };
  const quick = (e, id, pos) => {
    e.preventDefault();
    if (e.pointerType === 'touch') return;
    select(id);
    if (pos == null) add(id);
    else update(deck.filter((_, i) => i !== pos));
  };
  // Accept only internal drags from the current draft.
  const begin = (e, id, pos) => {
    dragging.current = { id, pos, deck };
    e.dataTransfer.effectAllowed = pos == null ? 'copy' : 'move';
    e.dataTransfer.setData('text/plain', index.get(id)?.name || '');
  };
  const allow = (e) => { if (dragging.current) e.preventDefault(); };
  const drop = (e, intoDeck) => {
    const source = dragging.current;
    dragging.current = null;
    if (!source || source.deck !== deck) return;
    e.preventDefault();
    const { id, pos } = source;
    if (!intoDeck) {
      if (pos != null) update(deck.filter((_, i) => i !== pos));
      return;
    }
    const target = e.target.closest('[data-pos]');
    const to = target ? Number(target.dataset.pos) : deck.length;
    const ids = [...deck];
    if (pos != null) ids.splice(pos, 1);
    else if (!report.cardStatus(id).remaining) return;
    ids.splice(to, 0, id);
    if (!same(ids, deck)) update(ids);
  };
  const inspect = (id) => { preview.current?.(null); select(id); setTab(2); };
  const tabs = [t('卡池'), t('主卡组'), t('卡牌详情')];
  const synced = saved(draft, room);
  const options = (entries) => Object.entries(entries).map(([key, text]) => html`<option key=${key} value=${key}>${text}</option>`);
  const names = kinds();
  const issues = [...new Set(report.issues.map((issue) => deckHint(issue, index)))];
  return html`<header><strong>${t('构筑卡组')}</strong><b class="num">${deck.length} / 60</b>
    <button disabled=${!history.length} onClick=${() => {
      edit(history.at(-1)); remember(history.slice(0, -1)); warn('');
    }}>${t('撤销')}</button>
    <button class="dx-primary" disabled=${disabled || !report.ok || synced} onClick=${async () => {
      warn('');
      if (!await submit({ fields, deck })) warn(t('提交失败，草稿已保留'));
    }}>${synced ? t('已选定') : lobby ? t('选用') : t('提交卡组')}</button>
    <button aria-label=${t('关闭')} onClick=${close}>×</button></header>
    <nav>${tabs.map((name, i) => html`<button key=${i} aria-pressed=${tab === i} onClick=${() => setTab(i)}>${name}</button>`)}</nav>
    <div class="dx-layout" onDragEnd=${() => { dragging.current = null; preview.current?.(null); }}>
      <section class="dx-pool" onDragOver=${allow} onDrop=${(e) => drop(e, false)} data-show=${String(tab === 0)}>
        <h3>${tabs[0]} · ${cards.length}</h3>
        <div class="dx-filters">
          <input type="search" placeholder=${t('搜索卡名或效果')} aria-label=${t('搜索卡名或效果')} value=${query.keyword} onInput=${change('keyword')} />
          <select aria-label=${t('全部字段')} value=${query.field} onChange=${change('field')}>
            ${options({ '': t('全部字段'), generic: t('泛用') })}
            <optgroup label=${t('大盟约')}>${CORE_FIELD_TABLE.map((f) => html`<option key=${f} value=${f}>${fieldName(f)}</option>`)}</optgroup>
            <optgroup label=${t('盟约')}>${DUEL_FIELDS.filter((f) => !isCoreField(f)).map((f) => html`<option key=${f} value=${f}>${fieldName(f)}</option>`)}</optgroup>
          </select>
          <select aria-label=${t('全部卡种')} value=${query.kind} onChange=${change('kind')}>
            ${options({ '': t('全部卡种'), chess: names.chess, spell: names.spell,
              normalSpell: t('通常魔法'), fieldSpell: t('场地魔法'), continuousSpell: t('永续魔法'), equipSpell: t('装备魔法'), trap: names.trap })}</select>
          <select aria-label=${t('全部阶位')} value=${query.tier} onChange=${change('tier')}>
            <option value="">${t('全部阶位')}</option>${report.curve.map((_, i) => html`<option value=${i + 1}>${t('{n} 阶', { n: i + 1 })}</option>`)}</select>
          <select aria-label=${t('决斗效果')} value=${query.effect} onChange=${change('effect')}>
            ${options({ '': t('决斗效果'), yes: t('有效果'), no: t('无决斗效果') })}</select>
        </div>
        <div class="dx-list" ref=${list}>${!cards.length && t('没有匹配的卡牌')}
          ${cards.map((c) => {
            const s = report.cardStatus(c.id);
            return html`<div key=${c.id} class="dx-row"><button class="dx-card" draggable=${s.remaining ? 'true' : 'false'}
              onPointerEnter=${(e) => peek(e, c.id)} onPointerLeave=${() => preview.current?.(null)}
              onDragStart=${(e) => begin(e, c.id)} onContextMenu=${(e) => quick(e, c.id)}
              aria-pressed=${selected === c.id} onClick=${() => inspect(c.id)}>
              <${Face} card=${c} /><span>${c.name}<small>${c.coreFields.length && c.minorFields.length
                ? `${c.coreFields.map(fieldName).join('/')} · ${c.minorFields.map(fieldName).join('/')}`
                : (c.fields.map(fieldName).join(' / ') || (c.generic ? t('泛用') : '—'))}</small></span>
              <b>${s.count}/${s.cap}</b></button>
              <button disabled=${!s.remaining} aria-label=${t('加入卡组') + ' ' + c.name} onClick=${() => add(c.id)}>+</button></div>`;
          })}</div>
      </section>
      <section class="dx-main" data-show=${String(tab === 1)}>
        <h3>${tabs[1]} · ${deck.length} / 40–60</h3>
        <div class="dx-row dx-fields">${slots.map((i) => html`<select key=${i} class="dx-field" style=${tint(fields[i])}
          aria-label=${t('构筑字段 {n}', { n: i + 1 })} value=${fields[i] || ''} onChange=${(e) => {
            const chosen = [...fields]; chosen[i] = e.currentTarget.value; update(deck, chosen.filter(Boolean));
          }}><option value="">${t('构筑字段 {n}', { n: i + 1 })}</option>
          ${DUEL_FIELDS.map((f) => html`<option value=${f} disabled=${fields.some((v, j) => j !== i && v === f)}>${fieldName(f)}</option>`)}</select>`)}</div>
        <div class="dx-row dx-save"><input maxlength="30" value=${name} placeholder=${t('卡组名称')} aria-label=${t('卡组名称')}
          onInput=${(e) => rename(e.currentTarget.value)} />
          <button disabled=${!name.trim() || !deck.length} onClick=${save}>${t('保存到本机')}</button></div>
        ${message && html`<p role="alert">${message}</p>`}
        <div class="dx-row dx-actions"><button onClick=${() => auto(true)}>${t('示例构筑')}</button>
          <button disabled=${!fields.length || report.ok} onClick=${() => auto(false)}>${t('一键补全')}</button>
          <button disabled=${deck.length < 2} onClick=${sortDeck}>${t('整理卡组')}</button>
          <button disabled=${!deck.length} onClick=${() => update([])}>${t('清空')}</button></div>
        <div role="status" class=${report.ok && !error ? 'dx-ok' : 'dx-warn'}>${error || issues.join(' · ') || t('构筑合法')}</div>
        <div class="dx-summary">${Object.entries(names).map(([k, v]) => html`<span>${v} <b>${report.kinds[k]}</b></span>`)}
          <span>${t('装备魔法')} <b>${report.equipSpells}/${EQUIP_TOTAL_CAP}</b></span>
          <span>${t('泛用魔陷')} <b>${report.staples}</b></span></div>
        <div class="dx-curve">${report.curve.map((n, i) => html`<span>${t('{n} 阶', { n: i + 1 })} · ${n}
          <i style=${{ width: (100 * n / Math.max(1, ...report.curve)) + '%' }}></i></span>`)}</div>
      </section>
      <div class="dx-grid" onDragOver=${allow} onDrop=${(e) => drop(e, true)}>
        ${!deck.length && html`<p>${t('选择构筑字段后添加卡牌，或使用示例构筑')}</p>`}
          ${deck.map((id, i) => {
            const c = index.get(id);
            return html`<button key=${i} draggable="true" data-pos=${i} data-kind=${c?.kind} title=${c?.name}
              onPointerEnter=${(e) => peek(e, id)} onPointerLeave=${() => preview.current?.(null)}
              onDragStart=${(e) => begin(e, id, i)} onContextMenu=${(e) => quick(e, id, i)}
              class=${report.cardStatus(id).eligible ? '' : 'dx-invalid'}
              aria-pressed=${selected === id} onClick=${() => c ? inspect(id) : remove(id)}>
              <span class="dx-title">${c?.name || t('移除')}</span>
              ${c && html`<${Face} card=${c} />`}</button>`;
          })}</div>
      <section class="dx-details" data-show=${String(tab === 2)}><h3>${tabs[2]}</h3>
        <${Details} selected=${selected} index=${index} preview=${preview} report=${report} add=${add} remove=${remove} />
      </section>
    </div>`;
}
