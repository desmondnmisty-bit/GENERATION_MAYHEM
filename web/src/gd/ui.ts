// GMUIKit (scripts/ui/gm_ui_kit.gd) as DOM, plus the Godot menus built on it: StartMenu (scripts/ui/start_menu.gd,
// incl. the shared CREDITS panel), ColdOpen (scripts/ui/cold_open.gd) and the GMSave half of GameFlow.
// Layout follows Godot exactly: a 1920x1080 canvas (stretch canvas_items / aspect expand) and GMUIKit.place()'s
// bottom-up anchors (a_min, a_max) + pixel offsets.
const UI_DIR = 'gd/ui/', FONTS = 'gd/fonts/';
let fontsLoaded = false;
export function loadFonts() {
  if (fontsLoaded) return; fontsLoaded = true;
  const st = document.createElement('style');
  st.textContent = `@font-face{font-family:GMOswaldBold;src:url(${FONTS}GM_Oswald_Bold.ttf)}@font-face{font-family:GMOswaldMedium;src:url(${FONTS}GM_Oswald_Medium.ttf)}@font-face{font-family:GMCinzel;src:url(${FONTS}GM_Cinzel_Bold.ttf)}
  .gdhud{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;overflow:hidden;z-index:50;font-family:GMOswaldBold}
  .gdhud .b{position:absolute;box-sizing:border-box}
  .gdhud .lbl{position:absolute;inset:0;display:flex;align-items:center;white-space:pre-wrap;word-break:normal;paint-order:stroke fill;line-height:1.2}
  .gdhud .rich{position:absolute;inset:0;font-family:GMOswaldMedium;color:#fff;paint-order:stroke fill;-webkit-text-stroke:2px rgba(0,0,0,.85);white-space:pre-wrap;line-height:1.25}
  .gdhud .rich b{font-family:GMOswaldBold;font-weight:normal}`;
  document.head.appendChild(st);
}
const tintCache = new Map<string, string>();
export async function tinted(name: string, t: number[]): Promise<string> {
  const key = name + t.join(','); const c = tintCache.get(key); if (c) return c;
  const img = new Image(); img.src = UI_DIR + name + '.png'; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d')!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, cv.width, cv.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i] *= t[0]; d.data[i + 1] *= t[1]; d.data[i + 2] *= t[2]; d.data[i + 3] *= t[3] ?? 1; }
  g.putImageData(d, 0, 0); const url = cv.toDataURL(); tintCache.set(key, url); return url;
}


export type RGBA = number[];
export const PINK: RGBA = [1, 0.12, 0.6], CYAN: RGBA = [0.1, 0.95, 1], TOXIC: RGBA = [0.4, 1, 0.12];
export const BLACK: RGBA = [0.03, 0.03, 0.05, 0.97], STEEL: RGBA = [0.12, 0.12, 0.15, 1], WHITE: RGBA = [1, 1, 1, 1], GREY: RGBA = [0.7, 0.7, 0.75];
export const css = (c: RGBA, a = c[3] ?? 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const lerpC = (a: RGBA, b: RGBA, t: number): RGBA => a.map((v, i) => v + ((b[i] ?? 1) - v) * t);
const lightened = (c: RGBA, t: number): RGBA => [c[0] + (1 - c[0]) * t, c[1] + (1 - c[1]) * t, c[2] + (1 - c[2]) * t, c[3] ?? 1];
const UI = 'gd/ui/';
type V2 = [number, number];

let styled = false;
function style() {
  if (styled) return; styled = true; loadFonts();
  const st = document.createElement('style');
  st.textContent = `.gdui{position:fixed;left:0;top:0;transform-origin:0 0;overflow:hidden;font-family:GMOswaldBold;user-select:none}
  .gdui .b{position:absolute;box-sizing:border-box;pointer-events:none}
  .gdui .stop{pointer-events:auto}
  .gdui .lbl{position:absolute;inset:0;display:flex;align-items:center;white-space:pre-wrap;word-break:normal;paint-order:stroke fill;line-height:1.2;pointer-events:none}
  .gdui .vbox{display:flex;flex-direction:column;align-items:stretch}
  .gdui .hbox{display:flex;flex-direction:row;align-items:center;justify-content:center}
  .gdbtn{position:relative;flex:none;border:0;background:none;padding:0 24px;margin:0;cursor:pointer;outline:none;pointer-events:auto;white-space:nowrap;font-family:GMOswaldBold;line-height:1}
  .gdbtn>i{position:absolute;inset:0;display:none;pointer-events:none;box-sizing:border-box}
  .gdbtn>i.n{display:block}
  .gdbtn:hover>i.n{display:none}.gdbtn:hover>i.h{display:block}
  .gdbtn.down>i.n,.gdbtn.down>i.h{display:none}.gdbtn.down>i.p{display:block}
  .gdbtn:focus>i.f{display:block}
  .gdbtn:disabled{cursor:default;color:rgba(223,223,223,0.5)!important}.gdbtn:disabled>i{display:none!important}.gdbtn:disabled>i.d{display:block!important}
  .gdbtn>span{position:relative}
  .gdbtn:hover,.gdbtn:focus{color:#fff!important}.gdbtn.down{color:${css(BLACK, 1)}!important}`;
  document.head.appendChild(st);
}

/** CanvasLayer root: 1920x1080 reference canvas scaled to the window (aspect expand grows the long axis). */
export class Layer {
  root: HTMLDivElement; private onResize = () => this.layout();
  constructor(public container: HTMLElement, z: number, name: string) {
    style();
    this.root = document.createElement('div'); this.root.className = 'gdui'; this.root.dataset.n = 'Layer_' + name; this.root.style.zIndex = String(z);
    container.appendChild(this.root); this.layout(); addEventListener('resize', this.onResize);
  }
  layout() { const w = innerWidth, h = innerHeight, s = Math.min(w / 1920, h / 1080); this.root.style.width = w / s + 'px'; this.root.style.height = h / s + 'px'; this.root.style.transform = `scale(${s})`; }
  dispose() { removeEventListener('resize', this.onResize); this.root.remove(); }
}

/** GMUIKit.place: anchors (a_min, a_max) are bottom-up; offsets in px. */
export function place(el: HTMLElement, aMin: V2, aMax: V2, oMin: V2 = [0, 0], oMax: V2 = [0, 0]) {
  el.style.left = `calc(${aMin[0] * 100}% + ${oMin[0]}px)`; el.style.right = `calc(${(1 - aMax[0]) * 100}% - ${oMax[0]}px)`;
  el.style.top = `calc(${(1 - aMax[1]) * 100}% - ${oMax[1]}px)`; el.style.bottom = `calc(${aMin[1] * 100}% + ${oMin[1]}px)`;
}
const div = (parent: HTMLElement, name: string, cls = 'b') => { const d = document.createElement('div'); d.className = cls; d.dataset.n = name; parent.appendChild(d); return d; };
export function rect(parent: HTMLElement, name: string, aMin: V2, aMax: V2, oMin: V2 = [0, 0], oMax: V2 = [0, 0]) { const d = div(parent, name); place(d, aMin, aMax, oMin, oMax); return d; }
export function full(parent: HTMLElement, name: string) { const d = div(parent, name); d.style.inset = '0'; return d; }
export function panel(parent: HTMLElement, name: string, c: RGBA, aMin: V2, aMax: V2) { const d = rect(parent, name, aMin, aMax); d.style.background = css(c); return d; }
/** NinePatchRect, margins Vector4(left, bottom, right, top) */
export function plate(parent: HTMLElement, name: string, kit: string, m: number[], tint: RGBA = WHITE) {
  const d = full(parent, name); const [l, b, r, t] = m;
  d.style.borderStyle = 'solid'; d.style.borderWidth = `${t}px ${r}px ${b}px ${l}px`;
  void tinted(kit, [tint[0], tint[1], tint[2], tint[3] ?? 1]).then((u) => { d.style.borderImage = `url(${u}) ${t} ${r} ${b} ${l} fill stretch`; });
  return d;
}
/** Godot Label line height = font ascent + descent (hhea) + theme line_spacing 3 px */
export const lineHeight = (family: string) => (family === 'GMCinzel' ? 'calc(1.348em + 3px)' : 'calc(1.482em + 3px)');
export function setFont(l: HTMLElement, family: string) { l.style.fontFamily = family; l.style.lineHeight = lineHeight(family); }
export function label(parent: HTMLElement, text: string, size: number, c: RGBA, align: 'left' | 'center' | 'right' = 'center', bold = true) {
  const l = document.createElement('div'); l.className = 'lbl'; l.dataset.n = 'Txt'; l.textContent = text;
  setFont(l, bold ? 'GMOswaldBold' : 'GMOswaldMedium'); l.style.fontSize = size + 'px'; l.style.color = css(c);
  l.style.justifyContent = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center'; l.style.textAlign = align;
  const o = Math.max(2, Math.floor(size / 12)); (l.style as any).webkitTextStroke = `${o / 2}px rgba(0,0,0,0.85)`; // measured: Godot outline_size N paints ~N/4 px outside the glyph
  parent.appendChild(l); return l;
}
const SKEW = `skewX(${(Math.atan(0.08) * 180) / Math.PI}deg)`;
function flatBox(i: HTMLElement, bg: RGBA, border: RGBA, w: number) { Object.assign(i.style, { background: css(bg), border: `${w}px solid ${css(border)}`, borderRadius: '2px', transform: SKEW }); }
function plateBox(i: HTMLElement, kit: string, tint: RGBA) {
  Object.assign(i.style, { borderStyle: 'solid', borderWidth: '40px 64px' });
  void tinted(kit, [tint[0], tint[1], tint[2], 1]).then((u) => { i.style.borderImage = `url(${u}) 40 64 fill stretch`; });
}
/** GMUIKit.button: neon plate button (keyboard / pad focusable). */
export function button(parent: HTMLElement, text: string, neon: RGBA, onClick: () => void, height = 92, fontSize = 44) {
  const b = document.createElement('button'); b.className = 'gdbtn'; b.dataset.n = 'Btn_' + text.replace(/ /g, '_');
  b.style.minWidth = '520px'; b.style.height = height + 'px'; b.style.fontSize = fontSize + 'px'; b.style.color = css(neon);
  const n = document.createElement('i'), h = document.createElement('i'), p = document.createElement('i'), f = document.createElement('i'), dd = document.createElement('i');
  n.className = 'n'; h.className = 'h'; p.className = 'p'; f.className = 'f'; dd.className = 'd';
  if (height >= 84) { plateBox(n, 'GMUI_Button_Plate', lerpC(neon, WHITE, 0.25)); plateBox(h, 'GMUI_Button_Glow', neon); }
  else { flatBox(n, STEEL, neon, 3); flatBox(h, lightened(STEEL, 0.15), neon, 4); }
  flatBox(f, [neon[0], neon[1], neon[2], 0], WHITE, 4); flatBox(p, neon, neon, 4); flatBox(dd, [0.2, 0.2, 0.2, 0.5], [0.4, 0.4, 0.4], 2);
  const s = document.createElement('span'); s.textContent = text;
  b.append(n, h, p, f, dd, s);
  b.addEventListener('mousedown', (e) => { if (e.button === 0) { b.classList.add('down'); b.focus(); } });
  const up = () => b.classList.remove('down'); b.addEventListener('mouseup', up); b.addEventListener('mouseleave', up);
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  parent.appendChild(b); return b;
}
export function setText(b: HTMLButtonElement, t: string) { (b.querySelector('span') as HTMLSpanElement).textContent = t; }
export function vbox(parent: HTMLElement, name: string, spacing: number) { const v = full(parent, name); v.classList.add('vbox'); v.style.gap = spacing + 'px'; return v; }

// ---------------------------------------------------------------- focus navigation (Godot ui_up/down/left/right, ui_accept, ui_focus_next)
const scopes: HTMLElement[] = [];
export const Focus = {
  push(el: HTMLElement) { bindNav(); scopes.push(el); }, pop(el: HTMLElement) { const i = scopes.lastIndexOf(el); if (i >= 0) scopes.splice(i, 1); },
  top(): HTMLElement | null { for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].isConnected && scopes[i].offsetParent !== null) return scopes[i]; return null; },
  /** blocks Focus key handling while true (rebind listening) */
  capture: null as null | ((e: KeyboardEvent) => boolean),
  buttons(): HTMLButtonElement[] { const t = this.top(); return t ? [...t.querySelectorAll<HTMLButtonElement>('button.gdbtn')].filter((b) => b.offsetParent !== null && b.tabIndex >= 0) : []; },
  move(dx: number, dy: number) {
    const list = this.buttons(); if (!list.length) return; const cur = document.activeElement as HTMLButtonElement;
    if (!list.includes(cur)) { list[0].focus(); return; }
    const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best: HTMLButtonElement | null = null, bd = Infinity;
    for (const b of list) { if (b === cur) continue; const q = b.getBoundingClientRect(); const x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy; const along = x * dx + y * dy; if (along <= 1) continue; const d = along + 3 * Math.abs(x * dy - y * dx); if (d < bd) { bd = d; best = b; } }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
  },
  next(dir: number) { const list = this.buttons(); if (!list.length) return; const i = list.indexOf(document.activeElement as HTMLButtonElement); list[(i + dir + list.length) % list.length].focus(); },
  accept() { const a = document.activeElement as HTMLButtonElement; if (a && this.buttons().includes(a)) a.click(); },
};
let navBound = false; let padPrev = new Set<string>();
function bindNav() {
  if (navBound) return; navBound = true;
  addEventListener('keydown', (e) => {
    if (Focus.capture) { if (Focus.capture(e)) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (!Focus.top()) return;
    const k = e.code; let used = true;
    if (k === 'ArrowUp') Focus.move(0, -1); else if (k === 'ArrowDown') Focus.move(0, 1); else if (k === 'ArrowLeft') Focus.move(-1, 0); else if (k === 'ArrowRight') Focus.move(1, 0);
    else if (k === 'Tab') Focus.next(e.shiftKey ? -1 : 1); else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') { if (!e.repeat) Focus.accept(); } else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  const poll = () => {
    requestAnimationFrame(poll);
    const pads = (navigator.getGamepads?.() ?? []).filter(Boolean) as Gamepad[]; const now = new Set<string>();
    for (const p of pads) { const bt = (i: number) => p.buttons[i]?.pressed; if (bt(12) || p.axes[1] < -0.5) now.add('u'); if (bt(13) || p.axes[1] > 0.5) now.add('d'); if (bt(14) || p.axes[0] < -0.5) now.add('l'); if (bt(15) || p.axes[0] > 0.5) now.add('r'); if (bt(0)) now.add('a'); }
    if (Focus.top() && !Focus.capture) for (const k of now) if (!padPrev.has(k)) { if (k === 'u') Focus.move(0, -1); if (k === 'd') Focus.move(0, 1); if (k === 'l') Focus.move(-1, 0); if (k === 'r') Focus.move(1, 0); if (k === 'a') Focus.accept(); }
    padPrev = now;
  };
  requestAnimationFrame(poll);
}

// ---------------------------------------------------------------- GMSave (GameFlow save half; user://gm_save.cfg -> localStorage)
const SAVE_KEY = 'gm_save_cfg';
type SaveData = { GM_P0: Record<string, number>; flags: Record<string, boolean> };
function readSave(): SaveData { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}'); return { GM_P0: d.GM_P0 ?? {}, flags: d.flags ?? {} }; } catch { return { GM_P0: {}, flags: {} }; } }
function writeSave(d: SaveData) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch { /* private mode */ } }
export const GMSave = {
  exists: () => (readSave().GM_P0.exists ?? 0) === 1,
  round: () => readSave().GM_P0.round ?? 1, scrap: () => readSave().GM_P0.scrap ?? 0,
  level: (id: string) => readSave().GM_P0['lv_' + id] ?? 0,
  set(key: string, v: number) { const d = readSave(); d.GM_P0[key] = v; d.GM_P0.exists = 1; writeSave(d); },
  setRound(v: number) { this.set('round', v); }, setScrap(v: number) { this.set('scrap', Math.max(0, v)); }, setLevel(id: string, l: number) { this.set('lv_' + id, l); },
  flag: (k: string) => !!readSave().flags[k],
  setFlag(k: string, v: boolean) { const d = readSave(); d.flags[k] = v; writeSave(d); },
  newGame() { const d = readSave(); for (const k of Object.keys(d.GM_P0)) if (k.startsWith('lv_')) delete d.GM_P0[k]; d.GM_P0.round = 1; d.GM_P0.scrap = 0; d.GM_P0.exists = 1; writeSave(d); },
};

// ---------------------------------------------------------------- StartMenu (scripts/ui/start_menu.gd)
/** Fiction disclaimer (Misty 1206): start screen, credits and the page footer carry this exact text (scripts/ui/start_menu.gd DISCLAIMER). */
export const DISCLAIMER = "This is a work of fiction. Names, characters, places and events are products of the author's imagination or are used fictitiously. Any resemblance to actual persons, living or dead, or actual events is purely coincidental.";
export const CREDITS_DEDICATION = "Carl Mitchell, Jessica Greene & Glenda Smith without yalls love, support, and backing nothing I've done would have been possible. Love you guys!";
const HOW_TO_SEEN_KEY = 'how_to_seen';
const HOW_TO_BODY = 'MOVE  —  WASD / Left Stick      BRAKE  —  Space / A-Cross (hold)\nLIGHT ATTACK  —  K / Left Click / X-Square\nHEAVY ATTACK  —  L / Right Click / Y-Triangle\nFINISHER / CHECK  —  E / B-Circle\nBLOCK  —  Q / LB      LOCK-ON  —  Tab / Middle Click / RB\nPAUSE  —  Esc / Start      RESTART  —  R      REBIND IN SETTINGS OR PAUSE\n\nWIN OR LOSE, YOU EARN SCRAP.\nBETWEEN ROUNDS: ARM UP — pick an upgrade, CONFIRM, fight stronger.';
export interface StartMenuHooks { play: () => void; cont: () => void; settings: (parent: HTMLElement, onClosed: () => void) => void; quit: () => void }

export class StartMenu {
  layer: Layer; root: HTMLDivElement; private bolt: HTMLDivElement; private play: HTMLButtonElement; private creditsBtn: HTMLButtonElement;
  private howTo: HTMLDivElement | null = null; private credits: HTMLDivElement | null = null; private raf = 0; private onKey: (e: KeyboardEvent) => void;
  constructor(container: HTMLElement, public hooks: StartMenuHooks) {
    bindNav();
    this.layer = new Layer(container, 100, 'StartMenu'); const R = this.root = full(this.layer.root, 'StartMenu') as HTMLDivElement; R.classList.add('stop');
    Focus.push(R);
    const bg = full(R, 'BG'); bg.style.background = `url(${UI}GMUI_BG_Industrial.png) center / cover no-repeat`;
    panel(R, 'Shade', [0.03, 0.03, 0.05, 0.6], [0, 0], [1, 1]);
    for (let i = 0; i < 6; i++) panel(R, 'Stripe' + i, [1, 1, 1, 0.025], [0, i / 6], [1, i / 6 + 0.004]);
    this.bolt = panel(R, 'PinkBolt', PINK, [0.08, 0.62], [0.92, 0.627]) as HTMLDivElement;
    const title = label(rect(R, 'Title', [0, 0.66], [1, 0.9]), 'GENERATION MAYHEM', 120, PINK); setFont(title, 'GMCinzel');
    label(rect(R, 'Tag', [0, 0.57], [1, 0.62]), 'DARK LOGIC  //  SOPHISTICATED BRUTALITY', 30, CYAN, 'center', false);
    const col = rect(R, 'Buttons', [0.5, 0.06], [0.5, 0.54], [-260, 0], [260, 0]);
    const hasContinue = GMSave.exists() && (GMSave.round() > 1 || GMSave.scrap() > 0);
    const h = hasContinue ? 84 : 92;
    const v = vbox(col, 'List', hasContinue ? 10 : 22);
    this.play = button(v, 'PLAY', PINK, () => { GMSave.newGame(); hooks.play(); }, h);
    if (hasContinue) button(v, `CONTINUE  R${GMSave.round()}`, CYAN, () => hooks.cont(), h);
    button(v, 'HOW TO PLAY', CYAN, () => this.showHowTo(), h);
    button(v, 'SETTINGS', GREY, () => hooks.settings(R, () => this.play.focus()), h);
    this.creditsBtn = button(v, 'CREDITS', CYAN, () => this.showCredits(), h);
    button(v, 'QUIT', TOXIC, () => hooks.quit(), h);
    label(rect(R, 'Disclaimer', [0.03, 0.003], [0.97, 0.038]), DISCLAIMER, 20, [1, 1, 1, 0.88], 'center', false);
    document.body.classList.add('gm-menu'); // the page footer hides while the start screen carries the same text
    this.play.focus();
    if (!GMSave.flag(HOW_TO_SEEN_KEY)) this.showHowTo();
    const tick = () => { this.raf = requestAnimationFrame(tick); const flick = Math.random() > 0.03 ? 1 : 0.2; const k = 0.6 + 0.4 * Math.abs(Math.sin((performance.now() / 1000) * 7)) * flick; this.bolt.style.background = css([PINK[0] * k, PINK[1] * k, PINK[2] * k]); };
    this.raf = requestAnimationFrame(tick);
    this.onKey = (e) => { if (this.credits && this.credits.style.display !== 'none' && (e.code === 'Escape' || e.code === 'Backspace')) { e.preventDefault(); this.closeCredits(); } };
    addEventListener('keydown', this.onKey);
  }
  private overlay(name: string) {
    const o = full(this.root, name) as HTMLDivElement; o.classList.add('stop'); Focus.push(o);
    panel(o, 'Dim', [0, 0, 0, 0.85], [0, 0], [1, 1]);
    const box = rect(o, 'Box', [0.2, 0.12], [0.8, 0.88]); plate(box, 'BoxBG', 'GMUI_Panel_Plate', [60, 60, 60, 60]);
    panel(box, 'Bolt', PINK, [0.05, 0.83], [0.95, 0.837]);
    return { o, box };
  }
  showHowTo() {
    if (this.howTo) { this.howTo.style.display = ''; return; }
    const { o, box } = this.overlay('HowToPlay'); this.howTo = o;
    label(rect(box, 'H', [0, 0.85], [1, 0.98]), 'HOW TO PLAY', 64, PINK);
    label(rect(box, 'Body', [0.08, 0.22], [0.92, 0.82]), HOW_TO_BODY, 30, WHITE, 'left', false);
    const okBox = rect(box, 'OK', [0.5, 0.05], [0.5, 0.05], [-260, 0], [260, 92]);
    const ok = button(okBox, 'GOT IT', PINK, () => this.closeHowTo()); ok.style.position = 'absolute'; ok.style.inset = '0'; ok.focus();
  }
  private closeHowTo() { GMSave.setFlag(HOW_TO_SEEN_KEY, true); if (this.howTo) this.howTo.style.display = 'none'; this.play.focus(); }
  showCredits() {
    if (this.credits) { this.credits.style.display = ''; (this.credits.querySelector('[data-n="Btn_BACK"]') as HTMLButtonElement).focus(); return; }
    const { o, box } = this.overlay('Credits'); this.credits = o;
    label(rect(box, 'H', [0, 0.85], [1, 0.98]), 'CREDITS', 64, PINK);
    const g = label(rect(box, 'Game', [0, 0.7], [1, 0.81]), 'GENERATION MAYHEM', 72, PINK); setFont(g, 'GMCinzel');
    label(rect(box, 'Sub', [0, 0.655], [1, 0.7]), 'DOCK CONTRACTS', 30, CYAN);
    label(rect(box, 'Studio', [0, 0.605], [1, 0.655]), 'A Dark Logic Studios game', 30, WHITE, 'center', false);
    label(rect(box, 'Creator', [0, 0.555], [1, 0.605]), 'Misty McDaniel Breeden  —  Creative Director', 30, WHITE, 'center', false);
    label(rect(box, 'ThanksH', [0, 0.5], [1, 0.555]), 'SPECIAL THANKS', 34, PINK);
    const ded = label(rect(box, 'Dedication', [0.1, 0.375], [0.9, 0.5]), CREDITS_DEDICATION, 28, WHITE, 'center', false); ded.id = 'dedication';
    label(rect(box, 'Disclaimer', [0.08, 0.25], [0.92, 0.37]), DISCLAIMER, 20, [1, 1, 1, 0.88], 'center', false);
    label(rect(box, 'End', [0, 0.19], [1, 0.245]), 'Dark Logic Studios ™', 28, CYAN);
    const backBox = rect(box, 'Back', [0.5, 0.05], [0.5, 0.05], [-260, 0], [260, 92]);
    const back = button(backBox, 'BACK', PINK, () => this.closeCredits()); back.style.position = 'absolute'; back.style.inset = '0'; back.focus();
  }
  private closeCredits() { if (this.credits) this.credits.style.display = 'none'; this.creditsBtn.focus(); }
  dispose() { document.body.classList.remove('gm-menu'); cancelAnimationFrame(this.raf); removeEventListener('keydown', this.onKey); for (const el of this.root.querySelectorAll<HTMLElement>('.stop')) Focus.pop(el); Focus.pop(this.root); this.layer.dispose(); }
}

// ---------------------------------------------------------------- ColdOpen (scripts/ui/cold_open.gd)
export const COLD_OPEN_MOVIE = 'intro/GM_ColdOpen_Full_v004_nocrawl.mp4'; // Misty 12-13: the Dad-runs-off v004_nocrawl cut (38.5 s) everywhere
const FALLBACK_STILLS = ['intro/fallback_stills/desmond_would_not_work.jpg', 'intro/fallback_stills/desmond_lazy_cheat.jpg'];
/** Movie only, full screen with SKIP >>. Skip (button or skip_intro: Esc / Backspace / Tab / Start) or the end of the movie
 *  calls onDone (Dockyard). If the movie can't play, the fallback stills show for still_seconds each (Enter / click advances). */
export class ColdOpen {
  layer: Layer; video: HTMLVideoElement; private stills: HTMLDivElement; private skipBtn: HTMLButtonElement; private done = false;
  private stillIndex = -1; private phase = 0; private next = false; private raf = 0; private last = performance.now(); private padStart = false;
  stillSeconds = 3;
  private onKey = (e: KeyboardEvent) => {
    if (['Escape', 'Backspace', 'Tab'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.skip(); } // set_input_as_handled
    else if (['Enter', 'NumpadEnter', 'Space'].includes(e.code)) this.next = true;
  };
  private onMouse = () => { this.next = true; };
  constructor(container: HTMLElement, public onDone: () => void) {
    this.layer = new Layer(container, 9999, 'ColdOpen'); const R = full(this.layer.root, 'ColdOpen'); R.classList.add('stop'); R.id = 'cold-open';
    panel(R, 'Black', [0, 0, 0, 1], [0, 0], [1, 1]);
    const v = this.video = document.createElement('video'); v.dataset.n = 'Movie'; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.setAttribute('playsinline', '');
    Object.assign(v.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'fill', background: '#000' }); // VideoStreamPlayer.expand = true
    R.appendChild(v);
    this.stills = full(R, 'FallbackStills') as HTMLDivElement; this.stills.style.display = 'none'; this.stills.style.background = 'center / contain no-repeat';
    const sb = rect(R, 'Skip', [1, 0], [1, 0], [-300, 30], [-40, 100]);
    this.skipBtn = button(sb, 'SKIP  >>', PINK, () => this.skip(), 70, 30); Object.assign(this.skipBtn.style, { position: 'absolute', inset: '0', minWidth: '260px' }); this.skipBtn.tabIndex = -1;
    this.skipBtn.addEventListener('mousedown', (e) => e.preventDefault()); // FOCUS_NONE
    R.addEventListener('mousedown', this.onMouse);
    addEventListener('keydown', this.onKey, true);
    v.addEventListener('ended', () => this.goGame());
    v.addEventListener('error', () => this.fallback());
    v.src = COLD_OPEN_MOVIE;
    v.play().catch(() => this.fallback());
    const tick = () => {
      this.raf = requestAnimationFrame(tick); const now = performance.now(), dt = (now - this.last) / 1000; this.last = now;
      if (this.skipBtn.style.display !== 'none') this.skipBtn.style.opacity = String(0.55 + 0.45 * Math.abs(Math.sin((now / 1000) * 9)));
      const pads = (navigator.getGamepads?.() ?? []).filter(Boolean) as Gamepad[]; const st = pads.some((p) => p.buttons[9]?.pressed); if (st && !this.padStart) this.skip(); this.padStart = st;
      if (!this.done && this.stillIndex >= 0) { this.phase += dt; if (this.phase >= this.stillSeconds || this.next) { this.next = false; this.showStill(this.stillIndex + 1); } }
      this.next = false;
    };
    this.raf = requestAnimationFrame(tick);
  }
  private fallback() { if (this.done || this.stillIndex >= 0) return; this.video.style.display = 'none'; this.showStill(0); }
  private showStill(i: number) {
    if (i >= FALLBACK_STILLS.length) { this.goGame(); return; }
    this.stillIndex = i; this.phase = 0; this.stills.style.backgroundImage = `url(${FALLBACK_STILLS[i]})`; this.stills.style.display = '';
  }
  skip() { if (!this.done) this.goGame(); }
  private goGame() {
    if (this.done) return; this.done = true; this.skipBtn.style.display = 'none';
    this.video.pause(); this.video.style.display = 'none'; this.stills.style.display = 'none';
    this.dispose(); this.onDone();
  }
  dispose() { cancelAnimationFrame(this.raf); removeEventListener('keydown', this.onKey, true); this.layer.dispose(); }
}
