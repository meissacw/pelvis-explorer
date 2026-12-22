/**
 * Pointer classification on the canvas (ARCHITECTURE.md §5 picking):
 * tap = moved < 6 px and held < 300 ms; double-tap within 350 ms / 24 px; long-press = 550 ms still (touch only);
 * hover = mouse only, throttled to one rAF.
 */
export interface InputHandlers {
  tap(x: number, y: number): void;
  doubleTap(x: number, y: number): void;
  longPress(x: number, y: number): void;
  hover(x: number, y: number, leave?: boolean): void;
  anyInput(): void;
}

export function attachInput(el: HTMLElement, h: InputHandlers): () => void {
  let down: { x: number; y: number; t: number; id: number; type: string } | null = null;
  let moved = false;
  let pointers = 0;
  let lastTap: { x: number; y: number; t: number } | null = null;
  let lpTimer: ReturnType<typeof setTimeout> | null = null;
  let longFired = false;
  let hoverRaf = 0;
  let hoverPos: { x: number; y: number } | null = null;

  const clearLP = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };

  const onDown = (e: PointerEvent) => {
    h.anyInput();
    pointers++;
    if (pointers > 1) { down = null; clearLP(); return; }
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, type: e.pointerType };
    moved = false;
    longFired = false;
    if (e.pointerType !== 'mouse') {
      lpTimer = setTimeout(() => {
        if (down && !moved) { longFired = true; h.longPress(down.x, down.y); }
      }, 550);
    }
  };
  const onMove = (e: PointerEvent) => {
    if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 6) { moved = true; clearLP(); }
    if (e.pointerType === 'mouse' && !down) {
      hoverPos = { x: e.clientX, y: e.clientY };
      if (!hoverRaf) hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; if (hoverPos) h.hover(hoverPos.x, hoverPos.y); });
    }
  };
  const onUp = (e: PointerEvent) => {
    pointers = Math.max(0, pointers - 1);
    clearLP();
    if (!down || e.pointerId !== down.id) return;
    // event times, not handler times: a slow frame must not turn a quick tap into a long one
    const dt = e.timeStamp - down.t;
    const isTap = !moved && !longFired && dt < 300 && (e.button === 0 || e.pointerType !== 'mouse');
    const { x, y } = down;
    down = null;
    if (!isTap) return;
    const now = e.timeStamp;
    if (lastTap && now - lastTap.t < 350 && Math.hypot(x - lastTap.x, y - lastTap.y) < 24) {
      lastTap = null;
      h.doubleTap(x, y);
    } else {
      lastTap = { x, y, t: now };
      h.tap(x, y);
    }
  };
  const onCancel = () => { pointers = Math.max(0, pointers - 1); down = null; clearLP(); };
  const onLeave = (e: PointerEvent) => { if (e.pointerType === 'mouse') { hoverPos = null; h.hover(0, 0, true); } };
  const onContext = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  el.addEventListener('pointerleave', onLeave);
  el.addEventListener('contextmenu', onContext);
  el.addEventListener('wheel', () => h.anyInput(), { passive: true });
  return () => {
    el.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    el.removeEventListener('pointerleave', onLeave);
    el.removeEventListener('contextmenu', onContext);
  };
}
