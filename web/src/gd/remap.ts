// ControlsRemapOverlay (scripts/ui/controls_remap_overlay.gd): per-player remap. Click a binding, then press the new
// key / button / trigger. Esc cancels a rebind (so Esc itself can't be rebound). RESET ALL / DONE.
// Overrides persist via InputConfig.saveOverrides (localStorage gm_bindings_p{n}; Godot user://gm_bindings_p{n}.cfg).
import { InputConfig, REBINDABLE, describeBind, isPadBind, normCode, type Bind } from './core';
import { Focus, PINK, CYAN, TOXIC, WHITE, full, panel, rect, plate, label, button, place, setText } from './ui';

const HINT = "Click a binding, then press the new key / button. Esc cancels a rebind (so Esc itself can't be rebound).";
let scrollStyled = false;

export class ControlsRemapOverlay {
  static anyOpen = false;
  root: HTMLDivElement; closed: () => void = () => {};
  private hint!: HTMLDivElement; private list!: HTMLDivElement; private first: HTMLButtonElement | null = null;
  private listening: { action: string; index: number; pad: boolean; btn: HTMLButtonElement } | null = null;
  private padHeld = new Set<string>(); private raf = 0;
  private onKey = (e: KeyboardEvent) => { if (!this.listening && (e.code === 'Escape' || e.code === 'Backspace')) { e.preventDefault(); e.stopPropagation(); this.close(); } };
  private onMouse = (e: MouseEvent) => {
    if (!this.listening || this.listening.pad) return;
    e.preventDefault(); e.stopPropagation(); this.finish({ m: e.button });
  };

  static open(parent: HTMLElement) { return new ControlsRemapOverlay(parent); }
  constructor(parent: HTMLElement) {
    ControlsRemapOverlay.anyOpen = true;
    if (!scrollStyled) { scrollStyled = true; const st = document.createElement('style'); st.textContent = `.gdscroll{overflow-y:auto;overflow-x:hidden;pointer-events:auto;scrollbar-width:thin;scrollbar-color:${'rgb(255,31,153)'} transparent}.gdscroll::-webkit-scrollbar{width:8px}.gdscroll::-webkit-scrollbar-thumb{background:rgb(255,31,153)}`; document.head.appendChild(st); }
    const R = this.root = full(parent, 'ControlsRemap') as HTMLDivElement; R.classList.add('stop'); Focus.push(R);
    panel(R, 'Dim', [0, 0, 0, 0.92], [0, 0], [1, 1]);
    const box = rect(R, 'Box', [0.14, 0.06], [0.86, 0.94]); plate(box, 'BoxBG', 'GMUI_Panel_Plate', [60, 60, 60, 60]);
    panel(box, 'Bolt', PINK, [0.04, 0.885], [0.96, 0.892]);
    label(rect(box, 'H', [0, 0.9], [1, 0.99]), `CONTROLS — PLAYER ${InputConfig.playerIndex + 1}`, 54, PINK);
    this.hint = label(rect(box, 'Hint', [0, 0.845], [1, 0.885]), HINT, 22, CYAN, 'center', false) as HTMLDivElement;
    const scroll = document.createElement('div'); scroll.className = 'b gdscroll'; scroll.dataset.n = 'Scroll'; box.appendChild(scroll); place(scroll, [0.04, 0.12], [0.96, 0.84]);
    this.list = document.createElement('div'); this.list.className = 'vbox'; this.list.style.gap = '8px'; scroll.appendChild(this.list);
    this.rebuildRows();
    const footer = rect(box, 'Footer', [0, 0.015], [1, 0.11]); footer.classList.add('hbox'); footer.style.gap = '40px';
    const r = button(footer, 'RESET ALL', TOXIC, () => this.resetAll(), 60, 26); r.style.minWidth = r.style.width = '360px';
    const d = button(footer, 'DONE', PINK, () => this.close(), 60, 26); d.style.minWidth = d.style.width = '360px';
    this.first?.focus();
    addEventListener('keydown', this.onKey, true); addEventListener('mousedown', this.onMouse, true);
    const poll = () => { this.raf = requestAnimationFrame(poll); this.pollPad(); }; this.raf = requestAnimationFrame(poll);
  }
  private rebuildRows() {
    this.list.replaceChildren(); this.first = null;
    for (const [action, pretty] of REBINDABLE) {
      const events = InputConfig.eventsFor(action);
      for (const pad of [false, true]) {
        const idx = events.findIndex((e) => isPadBind(e) === pad);
        const h = document.createElement('div'); h.className = 'hbox'; h.style.justifyContent = 'flex-start'; h.style.minHeight = '58px'; h.style.gap = '20px'; this.list.appendChild(h);
        const nameHolder = document.createElement('div'); nameHolder.style.cssText = 'position:relative;flex:none;width:760px;height:54px'; h.appendChild(nameHolder);
        label(nameHolder, pretty + (pad ? '   [PAD]' : '   [KB+M]'), 26, pad ? CYAN : WHITE, 'left', false);
        const b = button(h, idx >= 0 ? describeBind(events[idx]) : '—', PINK, () => this.start(action, idx, pad, b), 54, 24);
        b.style.minWidth = b.style.width = '440px';
        if (!this.first) this.first = b;
      }
    }
  }
  private start(action: string, index: number, pad: boolean, btn: HTMLButtonElement) {
    if (this.listening) return;
    this.listening = { action, index, pad, btn };
    setText(btn, pad ? 'PRESS A BUTTON…' : 'PRESS A KEY…');
    this.hint.textContent = `Listening for ${pad ? 'a gamepad button or trigger' : 'a key or mouse button'}. Esc cancels.`;
    this.padHeld = this.padNow();
    Focus.capture = (e) => {
      if (e.code === 'Escape') { this.finish(null); return true; }
      if (!this.listening || this.listening.pad) return true; // pad listening swallows keys (Godot ignores them)
      if (e.repeat) return true;
      this.finish({ k: normCode(e.code) }); return true;
    };
  }
  private padNow() {
    const s = new Set<string>(); for (const p of (navigator.getGamepads?.() ?? []).filter(Boolean) as Gamepad[]) { p.buttons.forEach((b, i) => { if (b.pressed) s.add('b' + i); }); p.axes.forEach((v, i) => { if (Math.abs(v) > 0.6) s.add(`a${i}${v > 0 ? '+' : '-'}`); }); } return s;
  }
  private pollPad() {
    const now = this.padNow();
    const held = this.padHeld; this.padHeld = now;
    if (this.listening?.pad) {
      for (const k of now) if (!held.has(k)) { const m = /^b(\d+)$/.exec(k); this.finish(m ? { b: +m[1] } : { a: [+k.slice(1, -1), k.endsWith('+') ? 1 : -1] }); break; }
    } else if (!this.listening && now.has('b1') && !held.has('b1')) this.close(); // menu_back: pad B
  }
  private finish(e: Bind | null) {
    const l = this.listening; if (!l) return;
    if (e) { InputConfig.replaceEvent(l.action, l.index, e); InputConfig.saveOverrides(); }
    this.listening = null; Focus.capture = null; this.hint.textContent = HINT;
    setTimeout(() => this.rebuildRows(), 0); // _rebuild_rows.call_deferred()
  }
  private resetAll() { InputConfig.resetOverrides(); this.rebuildRows(); }
  close() {
    cancelAnimationFrame(this.raf); removeEventListener('keydown', this.onKey, true); removeEventListener('mousedown', this.onMouse, true);
    if (this.listening) Focus.capture = null; Focus.pop(this.root); this.root.remove(); ControlsRemapOverlay.anyOpen = false; this.closed();
  }
}
