// Keyboard / mouse / touch input. Edge-triggered "pressed" flags are consumed each frame.
export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  locked = false;
  touchMove = { x: 0, y: 0 };
  /** Gamepad left stick (x = right, y = forward), raw -1..1; the game applies SkaterStats.stick_deadzone 0.15. */
  padMove = { x: 0, y: 0 };
  padConnected = false;
  private padHeld = new Set<string>();
  isTouch = false;
  private canvas: HTMLCanvasElement;
  onLockChange: (locked: boolean) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      const k = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.pressed.add('Mouse0');
      if (e.button === 2) this.pressed.add('Mouse2');
      this.keys.add('Mouse' + e.button);
    });
    window.addEventListener('mouseup', (e) => { this.keys.delete('Mouse' + e.button); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (this.locked) { this.mouseDX += e.movementX || 0; this.mouseDY += e.movementY || 0; }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.onLockChange(this.locked);
    });
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && navigator.maxTouchPoints > 0;
  }
  requestLock() {
    if (this.isTouch) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => {});
    } catch { /* not available (e.g. sandboxed iframe) – auto camera still works */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  down(...codes: string[]) { return codes.some((c) => this.keys.has(c)); }
  hit(...codes: string[]) { return codes.some((c) => this.pressed.has(c)); }
  press(code: string) { this.pressed.add(code); }
  endFrame() { this.pressed.clear(); this.mouseDX = 0; this.mouseDY = 0; }

  /** Godot project.godot [input] joypad bindings on the W3C standard mapping (buttons: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT,
   *  9 Start, 11 R3, 12-15 d-pad). Each mapped button behaves like its keyboard key (synthetic keydown / keyup, so menus and pause work too):
   *  A = brake / confirm (Space), RT = fast gear (Shift, Godot `jump`), R3 = drift (C), X = light attack (J), Y = heavy / sonic (K),
   *  LB + Y = Shatter Slingshot (E, Godot pad combo), B = check (F), Start = pause (Escape), d-pad = WASD. Left stick = analog move. */
  pollGamepad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = Array.from(pads || []).find((p) => p && p.connected) || null;
    this.padConnected = !!gp;
    const want = new Set<string>();
    if (gp) {
      const b = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
      this.padMove.x = gp.axes[0] ?? 0; this.padMove.y = -(gp.axes[1] ?? 0);
      if (b(0)) want.add('Space');
      if (b(1)) want.add('KeyF');
      if (b(2)) want.add('KeyJ');
      if (b(3)) want.add(b(4) ? 'KeyE' : 'KeyK');
      if (b(7)) want.add('ShiftLeft');
      if (b(9)) want.add('Escape');
      if (b(11)) want.add('KeyC');
      if (b(12)) want.add('KeyW');
      if (b(13)) want.add('KeyS');
      if (b(14)) want.add('KeyA');
      if (b(15)) want.add('KeyD');
    } else { this.padMove.x = 0; this.padMove.y = 0; }
    for (const c of want) if (!this.padHeld.has(c)) { this.padHeld.add(c); window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c === 'Space' ? ' ' : c })); }
    for (const c of Array.from(this.padHeld)) if (!want.has(c)) { this.padHeld.delete(c); window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c })); }
  }

  bindTouch(onPause: () => void) {
    const root = document.getElementById('touch')!;
    root.classList.remove('hidden');
    const stick = document.getElementById('stick')!;
    const knob = document.getElementById('stick-knob')!;
    let sid: number | null = null;
    const R = 60;
    const upd = (t: Touch) => {
      const r = stick.getBoundingClientRect();
      let dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
      const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchMove.x = dx / R; this.touchMove.y = -dy / R;
    };
    stick.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; sid = t.identifier; upd(t); }, { passive: false });
    stick.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of Array.from(e.changedTouches)) if (t.identifier === sid) upd(t); }, { passive: false });
    const end = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === sid) { sid = null; this.touchMove.x = 0; this.touchMove.y = 0; knob.style.transform = ''; } };
    stick.addEventListener('touchend', end); stick.addEventListener('touchcancel', end);
    const map: Record<string, string> = { punch: 'KeyJ', cone: 'KeyK', sling: 'KeyL', jump: 'Space', drift: 'KeyC' };
    document.querySelectorAll<HTMLButtonElement>('#tbtns button').forEach((b) => {
      const code = map[b.dataset.k || ''];
      b.addEventListener('touchstart', (e) => { e.preventDefault(); this.pressed.add(code); this.keys.add(code); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); this.keys.delete(code); }, { passive: false });
    });
    document.getElementById('tpause')!.addEventListener('touchstart', (e) => { e.preventDefault(); onPause(); }, { passive: false });
  }
}
