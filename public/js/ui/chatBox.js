// public/js/ui/chatBox.js — 房间与局内文字聊天 (room.chat, shared/protocol.js · server/lobby.js `chat`): the log, the
// input and the trigger button of the room's text channel.
//
// The server broadcasts every line to the whole room (its lobby and its running match alike, players and spectators
// both) and stores nothing, so this component keeps the tail of what it has seen (store.js `pushChatMessage`, a ring
// buffer of CHAT_KEEP) — a client that joins later sees only the lines after it joined. Every string here goes through
// t() (public/i18n/en.json carries the translations; test/i18n.test.js fails on an unwrapped Han literal).
//
// Two ways in, matching the two screens it mounts on (screens/room.js, screens/game.js):
//   controlled  (`active` given) — the parent owns the open state; the caller draws its own trigger (the game HUD's
//               corner 对话唤出 key, data-testid="hud-chat"), so no trigger button is rendered here;
//   uncontrolled (`active` undefined) — the panel carries its own trigger and its own state (the room screen).
// Two visible states (业主 2026-11-04): 收起 (`is-collapsed`) = 只留约三条日志的窄框，常显、点穿到棋盘；展开 (`is-active`) =
// 标题栏 + 最多五条日志 + 发言框，底边不动、**向上展开**。角落的「对话唤出」键就是这两态之间的开关。
// `hidden` 是第三个、临时的态：**打开表情盘挑表情时整块让开**（否则表情盘会压在聊天框上），表情盘一关就回到原来的态。
// Esc closes the input. Enter does NOT open the panel any more (业主 2026-10-29: the corner key is the one trigger — a bare
// Enter used to race the facing wheel's confirm); inside the input Enter submits. A line that cannot reach the server
// (offline / a single-player dev page) is echoed locally instead of vanishing, so the log still works without a room.

import { html } from './components.js';
import { useState, useEffect, useRef } from '../../vendor/hooks.module.js';
import { net } from '../net.js';
import { store, useStore, pushChatMessage } from '../store.js';
import { getRoomDanmaku } from './roomDanmaku.js';
import { toast } from './toasts.js';
import { t } from '../../../shared/i18n.js';

/** Seat colours, one per player seat (the spectator gets its own class). */
const SEAT_CLASS = Object.freeze(['seat-0', 'seat-1', 'seat-2', 'seat-3']);

/**
 * @param {{ active?: boolean, onToggle?: (v: boolean) => void, showTrigger?: boolean, hidden?: boolean }} props
 */
export function ChatBox({ active: controlledActive, onToggle, showTrigger = controlledActive === undefined, hidden = false }) {
  const messages = useStore((s) => s.chatMessages) || [];
  const [internalActive, setInternalActive] = useState(false);
  const active = controlledActive !== undefined ? controlledActive : internalActive;
  const setActive = onToggle || setInternalActive;
  const [draft, setDraft] = useState('');
  const [danmakuOn, setDanmakuOn] = useState(() => getRoomDanmaku().enabled);
  const [unread, setUnread] = useState(0);
  const inputRef = useRef(null);
  const logRef = useRef(null);
  const panelRef = useRef(null);
  const seenRef = useRef(0);

  // 手机键盘：面板是 position:fixed，软键盘只会缩 visualViewport，不会动 fixed 元素的原点 —— 发言框会被键盘挡住。
  // 这里把「键盘高度」写成 --chat-kb（css/room-chat.css 的 bottom 加上它），键盘弹出时整块向上让开，收起时回 0。
  // 桌面 / 无软键盘时这个值恒为 0；room-chat.css 只在 .gm 那一份里消费它。
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return undefined;
    const vv = window.visualViewport;
    const apply = () => {
      const covered = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
      el.style.setProperty('--chat-kb', `${Math.round(covered)}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    vv?.addEventListener('resize', apply);
    vv?.addEventListener('scroll', apply);
    return () => {
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
      vv?.removeEventListener('resize', apply);
      vv?.removeEventListener('scroll', apply);
    };
  }, []);

  // Keep the newest line in view.
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages.length]);

  // 未读数：面板关着时累计新消息，展开后清零（按钮与标题上各显示一次，最多 9+）。
  useEffect(() => {
    if (active) { seenRef.current = messages.length; setUnread(0); return; }
    setUnread(Math.max(0, messages.length - seenRef.current));
  }, [messages.length, active]);

  useEffect(() => {
    if (active) setTimeout(() => inputRef.current?.focus(), 40);
  }, [active]);

  // Escape closes; **Enter no longer opens** (业主 2026-10-29): in a match the panel is opened by the corner's 对话唤出 key
  // (screens/game.js data-testid="hud-chat", the same toggle as 设置), so a bare Enter stays with the match's own
  // bindings (the facing wheel confirms with Enter — chat used to win that race by listener order). Inside the input
  // Enter still submits the form and Esc closes it; the room screen keeps its own trigger button.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && active) { setActive(false); inputRef.current?.blur(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, setActive]);

  const toggleDanmaku = (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const next = getRoomDanmaku().toggle();
    setDanmakuOn(next);
  };

  const send = async (e) => {
    e?.preventDefault?.();
    const text = draft.trim();
    setDraft('');
    setActive(false);
    if (!text) return;
    const room = store.get().room;
    const pub = store.get().match?.public;
    const rawCode = room?.code || '';
    const code = typeof rawCode === 'string' && rawCode.length === 4 ? rawCode : undefined;
    const me = store.get().me;
    let seat = 0;
    if (pub?.players) {
      const idx = pub.players.findIndex((p) => p.playerId === me?.playerId);
      if (idx >= 0) seat = pub.players[idx].seat ?? idx;
    } else if (room?.players) {
      const idx = room.players.findIndex((p) => p.playerId === me?.playerId);
      if (idx >= 0) seat = idx;
    }
    const localMsg = {
      playerId: me?.playerId || 'me',
      name: me?.name || t('博士'),
      seat,
      isSpectator: false,
      text,
      at: Date.now(),
    };

    // 离线 / 单人开发页：立即本地回显（含弹幕）；在线时等服务器广播回显，避免自己的弹幕出现两次
    if (net.status !== 'online' || !room) {
      try {
        getRoomDanmaku().show(localMsg, true);
      } catch (err) {
        console.warn('[chat] local danmaku render error', err);
      }
    }

    try {
      if (net.status !== 'online' || !room) {
        // offline / single-player dev page: echo locally into log
        pushChatMessage(localMsg);
        return;
      }
      const chatPayload = code ? { text, code } : { text };
      await net.request('room.chat', chatPayload);
    } catch (err) {
      console.warn('[chat] send failed', err);
      if (err?.code === 'RATE') { toast(t('发言过于频繁，请稍候'), 'warn'); return; }
      if (net.status !== 'online' || !store.get().room) {
        pushChatMessage(localMsg);
        return;
      }
      toast(err?.message ? t(err.message) : t('发送失败，请重试'), 'warn');
    }
  };

  const timeOf = (m) => {
    const v = Number(m?.at ?? m?.time);
    if (!Number.isFinite(v)) return '';
    const d = new Date(v);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  // 收起 / 展开 / 选表情时让开 —— 三个都是视觉态，用类名切换（样式在 css/room-chat.css 的 `.gm .chat-panel` 段）：
  //   is-collapsed 只留约三条日志（点穿到棋盘）；is-active 是带发言框的完整面板；is-hid 是打开表情盘时的临时让开；
  //   is-empty 是「还没有任何消息」—— 空的一条窄框没有意义，不画。
  const empty = !active && messages.length === 0;
  return html`
    <div id="match-chat-panel" ref=${panelRef}
      class=${`chat-panel ${active ? 'is-active' : 'is-collapsed'} ${empty ? 'is-empty' : ''} ${hidden ? 'is-hid' : ''}`}>
      <div class="chat-header-bar">
        ${/* 标题文字「同盟通讯」已删（业主 2026-10-29）；展开态保留这一格放未读角标与弹幕 / 收起两颗小键。 */ null}
        <span class="chat-title">
          ${unread > 0 ? html`<b class="chat-unread">${unread > 9 ? '9+' : unread}</b>` : null}
        </span>
        <span class="chat-actions">
          <button
            type="button"
            class=${`chat-danmaku-mini ${danmakuOn ? 'is-on' : ''}`}
            onMouseDown=${(e) => e.preventDefault()}
            onTouchStart=${(e) => e.preventDefault()}
            onClick=${toggleDanmaku}
            title=${danmakuOn ? t('弹幕已开启 (点击关闭)') : t('弹幕已关闭 (点击开启)')}
          >${danmakuOn ? t('弹幕开') : t('弹幕关')}</button>
          ${/* 收起 = 回到三条日志的窄框（与角落「对话唤出」键同一个动作）；不再有「展开 ▲ / 收起 ▼」两态箭头。 */ null}
          <button
            type="button"
            class="chat-collapse-btn"
            onClick=${() => setActive(false)}
            title=${t('收起')}
            aria-label=${t('收起')}
          >
            <span class="chat-collapse-icon" aria-hidden="true">▾</span>
          </button>
        </span>
      </div>
      <div class="chat-log" ref=${logRef}>
        ${messages.map((m, i) => {
          const seatLabel = m.isSpectator ? t('观战') : `P${(m.seat ?? 0) + 1}`;
          const colorCls = m.isSpectator ? 'seat-spec' : (SEAT_CLASS[m.seat] || '');
          return html`
            <div key=${i} class="chat-item">
              <span class=${`chat-seat ${colorCls}`}>[${seatLabel}]</span>
              <span class="chat-name">${m.name || t('博士')}</span>
              <span class="chat-time">${timeOf(m)}</span>
              <span class="chat-text">${m.text}</span>
            </div>
          `;
        })}
      </div>

      ${active ? html`
        <form class="chat-form" onSubmit=${send}>
          <input
            ref=${inputRef}
            type="text"
            class="chat-input"
            maxlength="80"
            placeholder=${t('输入对话 (Enter发送, Esc取消)...')}
            value=${draft}
            onInput=${(e) => setDraft(e.target.value)}
            onKeyDown=${(e) => e.stopPropagation()}
            ${/* 失焦不再自动关（业主 2026-10-29）：开关只有角落那颗「对话唤出」键（受控）与 Esc —— 自动关会和它打架
                  （点按钮 → 焦点进输入框 → 点别处，面板刚开就闪掉）。 */ null}
          />
          <button type="submit" class="chat-send-btn">${t('发送')}</button>
        </form>
      ` : (showTrigger ? html`
        <button type="button" class="chat-trigger-btn" title=${t('打开对话')} aria-label=${t('打开对话')}
          onClick=${() => { setActive(true); setTimeout(() => inputRef.current?.focus(), 30); }}>
          <span aria-hidden="true">💬</span>
          ${unread > 0 ? html`<b class="chat-trigger-badge">${unread > 9 ? '9+' : unread}</b>` : null}
        </button>
      ` : null)}
    </div>
  `;
}
