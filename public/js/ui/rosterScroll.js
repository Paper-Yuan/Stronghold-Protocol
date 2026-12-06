import { useLayoutEffect, useState } from '../../vendor/hooks.module.js';

/** Native touch scrolling, desktop wheel/drag, and keyboard paging for a bounded roster. */
export function useRosterScroll(ref, { enabled = true, identity = '', initialSelector = null, vertical = false } = {}) {
  const [edge, setEdge] = useState({ prev: false, next: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return undefined;
    const pos = () => vertical ? el.scrollTop : el.scrollLeft;
    const size = () => vertical ? el.clientHeight : el.clientWidth;
    const total = () => vertical ? el.scrollHeight : el.scrollWidth;
    const setPos = value => { if (vertical) el.scrollTop = value; else el.scrollLeft = value; };
    const update = () => {
      const prev = pos() > 2, next = pos() + size() < total() - 2;
      setEdge(old => old.prev === prev && old.next === next ? old : { prev, next });
    };
    if (initialSelector) {
      const mine = el.querySelector(initialSelector);
      if (mine) setPos(vertical ? mine.offsetTop - (el.clientHeight - mine.offsetHeight) / 2 : mine.offsetLeft - (el.clientWidth - mine.offsetWidth) / 2);
    }
    let drag = null, suppressClick = false;
    const control = target => target?.closest?.('button,a,input,select,textarea,[role="button"]');
    const down = e => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || control(e.target)) return;
      drag = { id: e.pointerId, at: vertical ? e.clientY : e.clientX, pos: pos(), moved: false };
      suppressClick = false;
    };
    const move = e => {
      if (!drag || drag.id !== e.pointerId) return;
      const delta = (vertical ? e.clientY : e.clientX) - drag.at;
      if (Math.abs(delta) > 5) drag.moved = true;
      if (!drag.moved) return;
      const rect = el.getBoundingClientRect(), scale = (vertical ? rect.height : rect.width) / Math.max(1, size());
      el.setPointerCapture?.(e.pointerId);
      setPos(drag.pos - delta / Math.max(.1, scale));
      e.preventDefault();
    };
    const up = e => {
      if (!drag || drag.id !== e.pointerId) return;
      suppressClick = drag.moved;
      drag = null;
      if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    const click = e => { if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); } };
    const nativeDrag = e => e.preventDefault(); // Portrait images must pan the roster, not start a browser image drag.
    const wheel = e => {
      if (vertical || e.ctrlKey || total() <= size() + 2 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      setPos(pos() + e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size() : 1));
      e.preventDefault();
    };
    const key = e => {
      if (control(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      const step = Math.max(1, size() * .8);
      const delta = e.key === (vertical ? 'ArrowDown' : 'ArrowRight') || e.key === 'PageDown' ? step
        : e.key === (vertical ? 'ArrowUp' : 'ArrowLeft') || e.key === 'PageUp' ? -step : null;
      if (delta !== null) setPos(pos() + delta);
      else if (e.key === 'Home') setPos(0);
      else if (e.key === 'End') setPos(total());
      else return;
      e.preventDefault();
    };
    el.addEventListener('scroll', update, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('dragstart', nativeDrag);
    el.addEventListener('keydown', key);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    update();
    return () => {
      observer?.disconnect();
      for (const [type, fn] of [['scroll',update],['wheel',wheel],['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['keydown',key]]) el.removeEventListener(type,fn);
      el.removeEventListener('click',click,true);
      el.removeEventListener('dragstart',nativeDrag);
    };
  }, [enabled, identity, vertical, initialSelector]);
  const page = direction => {
    const el = ref.current;
    if (!el) return;
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ [vertical ? 'top' : 'left']: direction * (vertical ? el.clientHeight : el.clientWidth) * .8, behavior: reduced ? 'auto' : 'smooth' });
  };
  return { ...edge, page };
}
