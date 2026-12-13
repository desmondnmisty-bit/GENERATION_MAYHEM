// MatchHUD (scripts/ui/match_hud.gd) + GMUIKit as DOM. Godot lays the HUD out on a 1920x1080 canvas with
// stretch mode canvas_items / aspect expand: scale = min(W/1920, H/1080) and the root grows on the long axis.
// _at(anchor, pivot, pos, size) uses a bottom-up Y, so every box here is placed with CSS left/bottom.
import * as THREE from 'three';
import { GameFlow, InputConfig, clamp, mistSlowAt } from './core';
import type { SkatePawn } from './pawn';
import type { AllyAI } from './ai';
import type { MatchDirector, ShatterSlingshot, MomsChaosMeter, SlingshotFinisher } from './match';
import { MatchState } from './match';
import { loadFonts, tinted, setFont } from './ui';

const UI = 'gd/ui/';
const css = (r: number, g: number, b: number, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
const KAILEE_BLUE = [0.15, 0.45, 1], VIXEN_RED = [0.9, 0.12, 0.12], BRIANNA = [0.02, 0.45, 0.25], PAYTON = [1, 0.85, 0.1], CHAOS = [1, 0.35, 0.75], SYN = [0.2, 0.9, 1], SHATTER_ORANGE = [1, 0.45, 0.05];
const HELP = '<b>CONTROLS</b>  (H hides this · Esc / Start: pause + rebind)<br>WASD / left stick: skate     Left Shift / RT: jump+fast gear     Space / A (hold): brake     J / LT: air trick<br>K / LMB / X: light (Jab › Cross › Kick)<br>L / RMB / Y: heavy (Elbow › Heavy Kick)   in the air: Ramp Slam<br>E / B: Check (shove, revives family)<br>G / L3: SONIC SCREAM (whirlwind lane-clear, 1.5 s cooldown)<br>Q / LB (hold): block     Tab / MMB / RB: lock-on<br>F or Y key (pad: hold LB + Y): SHATTER-SLINGSHOT when Mom\'s Chaos is FULL<br>R: restart the fight<br>Iron Rose Syndicate Brutes. Stay with your family.';

export class MatchHUD {
  root: HTMLDivElement; private els: Record<string, HTMLElement> = {}; showHelp = true; endShown = false; specialUntil = 0;
  /** MatchHUD.hyperdrive: help line, PINK VIPERS count, loss text */
  hyperdrive = false; vipersAlive: () => number = () => 0; private vigA = 0;
  constructor(public container: HTMLElement, public director: MatchDirector, public vixen: SkatePawn, public stub: ShatterSlingshot, public finisher: SlingshotFinisher, public chaos: MomsChaosMeter, public allies: AllyAI[], public brutesAlive: () => number, public onRetry: () => void, hyperdrive = false) {
    this.hyperdrive = hyperdrive; loadFonts();
    this.root = document.createElement('div'); this.root.className = 'gdhud'; container.appendChild(this.root);
    this.build();
  }
  dispose() { this.root.remove(); }
  /** _at: anchor (x, y-from-bottom), pivot, pos (y up), size */
  private at(parent: HTMLElement, ax: number, ay: number, px: number, py: number, x: number, y: number, w: number, h: number, name = '') {
    const d = document.createElement('div'); d.className = 'b'; d.dataset.n = name;
    d.style.left = `calc(${ax * 100}% + ${x - px * w}px)`; d.style.bottom = `calc(${ay * 100}% + ${y - py * h}px)`; d.style.width = w + 'px'; d.style.height = h + 'px';
    parent.appendChild(d); return d;
  }
  private plate(parent: HTMLElement, kit: string, m: number[], tint: number[]) {
    const d = document.createElement('div'); d.className = 'b'; d.style.inset = '0';
    // NinePatchRect margins Vector4(left, bottom, right, top) -> border-image slice top right bottom left
    const [l, b, r, t] = m; d.style.borderStyle = 'solid'; d.style.borderWidth = `${t}px ${r}px ${b}px ${l}px`;
    tinted(kit, tint).then((u) => { d.style.borderImage = `url(${u}) ${t} ${r} ${b} ${l} fill stretch`; });
    parent.appendChild(d); return d;
  }
  private label(parent: HTMLElement, text: string, size: number, c: number[], align: 'left' | 'center' | 'right' = 'center', bold = true) {
    const l = document.createElement('div'); l.className = 'lbl'; l.textContent = text;
    setFont(l, bold ? 'GMOswaldBold' : 'GMOswaldMedium'); l.style.fontSize = size + 'px'; l.style.color = css(c[0], c[1], c[2], c[3] ?? 1);
    l.style.justifyContent = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center'; l.style.textAlign = align;
    const o = Math.max(2, Math.floor(size / 12)); (l.style as any).webkitTextStroke = `${o / 2}px rgba(0,0,0,0.85)`;
    parent.appendChild(l); return l;
  }
  private bar(parent: HTMLElement, c: number[]) {
    const bg = document.createElement('div'); bg.className = 'b'; bg.style.inset = '0'; bg.style.background = 'rgba(0,0,0,0.6)';
    const fill = document.createElement('div'); fill.className = 'b'; fill.style.left = '2px'; fill.style.top = '2px'; fill.style.bottom = '2px'; fill.style.background = css(c[0], c[1], c[2]);
    bg.appendChild(fill); parent.appendChild(bg); return fill;
  }
  /** set_bar: fill.anchor_right = v with offsets 2 / -2 */
  private setBar(fill: HTMLElement, v: number) { fill.style.width = `calc(${clamp(v, 0, 1) * 100}% - 4px)`; }
  private build() {
    const R = this.root, E = this.els;
    const vig = document.createElement('div'); vig.className = 'b'; vig.style.inset = '0'; vig.style.opacity = '0'; R.appendChild(vig); E.vignette = vig;
    tinted('GMUI_Vignette', [0.4, 1, 0.12, 1]).then((u) => { vig.style.background = `url(${u}) 0 0 / 100% 100%`; });
    const pp = this.at(R, 0, 0, 0, 0, 18, 18, 508, 206, 'Player'); this.plate(pp, 'GMUI_AllyCard_Plate', [34, 26, 34, 26], [1, 1, 1, 0.92]);
    this.label(this.at(pp, 0, 1, 0, 1, 30, -18, 300, 40), 'VIXEN', 32, VIXEN_RED, 'left');
    E.playerFill = this.bar(this.at(pp, 0, 1, 0, 1, 30, -66, 440, 30), VIXEN_RED);
    E.playerState = this.label(this.at(pp, 0, 1, 0, 1, 30, -110, 460, 30), '', 20, [1, 1, 1], 'left', false);
    const names = ['KAILEE', 'BRIANNA', 'PAYTON'], cols = [KAILEE_BLUE, BRIANNA, PAYTON];
    for (let i = 0; i < 3; i++) {
      const a = this.at(R, 0, 0, 0, 0, 24, 250 + (2 - i) * 58, 360, 52, 'Ally_' + names[i]); this.plate(a, 'GMUI_AllyCard_Plate', [34, 26, 34, 26], [1, 1, 1, 0.75]);
      const stripe = document.createElement('div'); stripe.className = 'b'; stripe.style.left = '0'; stripe.style.top = '0'; stripe.style.bottom = '0'; stripe.style.width = '6px'; stripe.style.background = css(cols[i][0], cols[i][1], cols[i][2]); a.appendChild(stripe);
      const nc = i === 1 ? cols[i].map((v) => v + (1 - v) * 0.35) : cols[i];
      this.label(this.at(a, 0, 1, 0, 1, 14, -2, 170, 24), names[i], 19, nc, 'left');
      E['allyState' + i] = this.label(this.at(a, 1, 1, 1, 1, -10, -2, 180, 24), '', 15, [1, 1, 1], 'right', false);
      E['allyFill' + i] = this.bar(this.at(a, 0, 1, 0, 1, 14, -32, 334, 12), cols[i]);
    }
    const meters = this.at(R, 0.5, 0, 0.5, 0, 0, 24, 560, 96, 'Meters');
    E.chaosLabel = this.label(this.at(meters, 0, 1, 0, 1, 20, 0, 520, 26), "MOM'S CHAOS", 20, CHAOS, 'left');
    E.chaosFill = this.bar(this.at(meters, 0.5, 1, 0.5, 1, 0, -30, 520, 22), CHAOS);
    E.synLabel = this.label(this.at(meters, 0, 1, 0, 1, 20, -56, 520, 22), 'SYNERGY', 16, SYN, 'left');
    E.synFill = this.bar(this.at(meters, 0.5, 1, 0.5, 1, 0, -80, 520, 10), SYN);
    const sling = this.at(R, 0.5, 0, 0, 0, 300, 14, 120, 170, 'Slingshot');
    E.slingFrame = this.plate(sling, 'GMUI_Panel_Inset', [24, 24, 24, 24], [0, 0, 0, 0.6]); E.slingFrame.dataset.tint = 'off';
    const icon = this.at(sling, 0.5, 0.5, 0.5, 0.5, 0, 10, 70, 66); const sun = document.createElement('div'); sun.className = 'b'; sun.style.inset = '0'; sun.style.background = css(SHATTER_ORANGE[0], SHATTER_ORANGE[1], SHATTER_ORANGE[2]); icon.appendChild(sun); E.slingIcon = sun;
    this.label(this.at(sling, 0.5, 0, 0.5, 0, 0, 8, 160, 24), 'SLINGSHOT  F / Y', 15, [1, 1, 1]);
    E.slingReason = this.label(this.at(sling, 0, 1, 0, 0, 0, 4, 320, 24), '', 15, [1, 0.8, 0.5], 'left');
    const sub = this.at(R, 0.5, 0, 0.5, 0, 0, 130, 1200, 64, 'Subtitle');
    const sb = document.createElement('div'); sb.className = 'b'; sb.style.inset = '0'; sb.style.background = `url(${UI}GMUI_Subtitle_Backing.png) 0 0 / 100% 100%`; sb.style.display = 'none'; sub.appendChild(sb); E.subBack = sb;
    const st = document.createElement('div'); st.className = 'rich'; st.style.top = '14px'; st.style.fontSize = '28px'; st.style.textAlign = 'center'; sub.appendChild(st); E.subtitle = st;
    const ban = this.at(R, 0.5, 0.5, 0.5, 0.5, 0, 160, 1400, 110, 'Banner');
    const bb = document.createElement('div'); bb.className = 'b'; bb.style.inset = '0'; bb.style.background = `url(${UI}GMUI_Ribbon.png) 0 0 / 100% 100%`; bb.style.display = 'none'; ban.appendChild(bb); E.banBack = bb;
    E.banner = this.label(ban, '', 58, [1, 1, 1]);
    const sp = this.at(R, 0.5, 0.5, 0.5, 0.5, 0, 60, 1200, 80, 'SpecialBanner'); E.special = this.label(sp, '', 64, KAILEE_BLUE); setFont(E.special, 'GMCinzel'); E.special.style.display = 'none';
    const help = this.at(R, 0, 1, 0, 1, 18, -18, 620, 320, 'Help'); const h = document.createElement('div'); h.className = 'rich'; h.style.fontSize = '16px'; h.innerHTML = this.hyperdrive ? HELP.replace('Iron Rose Syndicate Brutes. Stay with your family.', 'Skate into clutter: CLUTTER SMASH. Pink Vipers to the Apex; only the Slingshot finishes Slither.') : HELP; help.appendChild(h); E.help = h;
    E.count = this.label(this.at(R, 1, 1, 1, 1, -24, -24, 420, 30, 'Count'), '', 20, [1, 0.45, 0.75], 'right');
    const ret = document.createElement('div'); ret.className = 'b'; ret.style.width = '70px'; ret.style.height = '70px'; ret.style.display = 'none'; R.appendChild(ret); E.reticle = ret;
    tinted('GMUI_Reticle_Corner', [1, 0.3, 0.3, 1]).then((u) => {
      for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const t = document.createElement('div'); t.className = 'b'; t.style.left = cx * 48 + 'px'; t.style.top = cy * 48 + 'px'; t.style.width = '22px'; t.style.height = '22px'; t.style.background = `url(${u}) 0 0 / 100% 100%`; t.style.transform = `scale(${cx > 0.5 ? -1 : 1},${cy > 0.5 ? -1 : 1})`; ret.appendChild(t); }
    });
    const end = document.createElement('div'); end.className = 'b'; end.style.inset = '0'; end.style.background = 'rgba(0,0,0,0.65)'; end.style.display = 'none'; end.style.pointerEvents = 'auto'; R.appendChild(end); E.end = end;
    E.endTitle = this.label(this.at(end, 0.5, 0.5, 0.5, 0.5, 0, 120, 1400, 120), '', 88, [1, 1, 1]); setFont(E.endTitle, 'GMCinzel');
    E.endSub = this.label(this.at(end, 0.5, 0.5, 0.5, 0.5, 0, 30, 1400, 64), '', 28, [1, 1, 1], 'center', false);
    const rb = this.at(end, 0.5, 0.5, 0.5, 0.5, 0, -70, 320, 74); const btn = document.createElement('button'); btn.textContent = 'RETRY  (R)';
    Object.assign(btn.style, { position: 'absolute', inset: '0', fontFamily: 'GMOswaldBold', fontSize: '32px', color: css(0.95, 0.3, 0.1), background: css(0.12, 0.12, 0.15), border: `3px solid ${css(0.95, 0.3, 0.1)}`, borderRadius: '2px', transform: 'skewX(4.6deg)', cursor: 'pointer' });
    btn.onclick = () => this.onRetry(); rb.appendChild(btn);
  }
  private speakerColor(s: string) { return s === 'Vixen' ? [1, 0.35, 0.35] : s === 'Kailee' ? [0.4, 0.65, 1] : s === 'Brianna' ? [0.2, 0.8, 0.5] : s === 'Payton' ? PAYTON : [0.85, 0.85, 0.85]; }
  special(text: string, c: THREE.Color) { const e = this.els.special; e.textContent = text; const s = c.clone().convertLinearToSRGB(); e.style.color = css(s.r, s.g, s.b); this.specialUntil = GameFlow.now + 1.6; e.style.transition = 'none'; e.style.transform = 'scale(1.3)'; requestAnimationFrame(() => { e.style.transition = 'transform 0.18s cubic-bezier(.34,1.56,.64,1)'; e.style.transform = 'scale(1)'; }); }
  /** Dock Contracts HUD takes over the Vixen / ally cards, the slingshot plate and the chaos bar (synergy stays) */
  applyDockContractsSkin() {
    for (const n of ['Player', 'Ally_KAILEE', 'Ally_BRIANNA', 'Ally_PAYTON', 'Slingshot']) { const c = this.root.querySelector<HTMLElement>(':scope > [data-n="' + n + '"]'); if (c) c.style.display = 'none'; }
    const E = this.els; if (E.chaosLabel.parentElement) E.chaosLabel.parentElement.style.display = 'none';
    const chaosBox = E.chaosFill.parentElement?.parentElement; if (chaosBox) chaosBox.style.display = 'none';
    this.showHelp = false;
  }
  /** hud.js moves the wave / hostiles line to the top-left corner above the Vixen panel */
  placeWaveCount(left: number, top: number, w: number, h: number) {
    const cnt = this.els.count.parentElement; if (!cnt) return;
    Object.assign(cnt.style, { left: left + 'px', top: top + 'px', bottom: 'auto', width: w + 'px', height: h + 'px' });
    this.els.count.style.justifyContent = 'flex-start'; this.els.count.style.textAlign = 'left';
  }
  layout(w: number, h: number) { const s = Math.min(w / 1920, h / 1080); this.root.style.width = w / s + 'px'; this.root.style.height = h / s + 'px'; this.root.style.transform = `scale(${s})`; }
  process(dt: number, cam: THREE.PerspectiveCamera, vw: number, vh: number) {
    const E = this.els;
    if (InputConfig.pressed('toggle_controls_help')) this.showHelp = !this.showHelp;
    E.help.style.display = this.showHelp ? '' : 'none';
    E.special.style.display = GameFlow.now < this.specialUntil ? '' : 'none';
    const vhp = this.vixen.health, cb = this.vixen.combat; this.setBar(E.playerFill, vhp.normalized());
    E.playerState.textContent = vhp.isDown ? `DOWN  ${Math.round(vhp.downedTimeLeft())}s (ally can Check you up)` : cb.isBlocking ? 'BLOCKING' : cb.lockTarget ? 'LOCKED: ' + cb.lockTarget.displayName : '';
    for (let i = 0; i < 3; i++) { const a = this.allies[i]; this.setBar(E['allyFill' + i], a.health.normalized()); E['allyState' + i].textContent = a.health.isDown ? `DOWN ${Math.round(a.health.downedTimeLeft())}s` : a.status; }
    const cv = this.chaos.current, full = this.chaos.isFull(); this.setBar(E.chaosFill, cv);
    if (full) { const p = (GameFlow.now * 3) % 1.2; const k = p < 0.6 ? p : 1.2 - p; E.chaosFill.style.background = css(1, 0.35 + 0.65 * k, 0.75 + 0.25 * k); } else E.chaosFill.style.background = css(CHAOS[0], CHAOS[1], CHAOS[2]);
    E.chaosLabel.textContent = full ? "MOM'S CHAOS — FULL!" : `MOM'S CHAOS  ${Math.round(cv * 100)}%`;
    this.setBar(E.synFill, this.stub.synergyNormalized()); E.synLabel.textContent = `SYNERGY  ${Math.round(this.stub.synergyNormalized() * 100)}%  (pays ally finishers)`;
    const can = this.stub.canPlantNow(); const want = can ? 'on' : 'off';
    if (E.slingFrame.dataset.tint !== want) { E.slingFrame.dataset.tint = want; tinted('GMUI_Panel_Inset', can ? [1, 0.45, 0.05, 0.85] : [0, 0, 0, 0.6]).then((u) => { E.slingFrame.style.borderImage = `url(${u}) 24 24 24 24 fill stretch`; }); }
    E.slingIcon.style.opacity = can ? '1' : '0.35';
    E.slingReason.textContent = full && !can ? this.finisher.gateReason : full ? 'READY!' : 'Fills when Kailee takes hits';
    if (this.director.hasLine()) { const c = this.speakerColor(this.director.currentSpeaker); E.subtitle.innerHTML = `<span style="color:${css(c[0], c[1], c[2])}"><b>${esc(this.director.currentSpeaker)}:</b></span> ${esc(this.director.currentText)}`; E.subBack.style.display = ''; }
    else { E.subtitle.textContent = ''; E.subBack.style.display = 'none'; }
    const showB = GameFlow.now < this.director.bannerUntil; E.banner.textContent = showB ? this.director.bannerText : ''; E.banBack.style.display = showB ? '' : 'none';
    const alive = this.brutesAlive(), vipers = this.vipersAlive(); E.count.textContent = vipers > 0 ? `PINK VIPERS: ${vipers}` : alive > 0 ? `IRON ROSE SYNDICATE: ${alive}` : '';
    // reticle
    const lt = cb.lockTarget;
    if (!lt || !lt.isAlive()) E.reticle.style.display = 'none';
    else {
      const wp = lt.body.pos.clone().add(new THREE.Vector3(0, 1.2, 0)); const v = wp.clone().applyMatrix4(cam.matrixWorldInverse);
      if (v.z > 0) E.reticle.style.display = 'none';
      else { const n = wp.project(cam); const s = Math.min(vw / 1920, vh / 1080); const x = (n.x * 0.5 + 0.5) * vw / s, y = (-n.y * 0.5 + 0.5) * vh / s; E.reticle.style.display = ''; E.reticle.style.left = x - 35 + 'px'; E.reticle.style.top = y - 35 + 'px'; }
    }
    const slow = mistSlowAt(this.vixen.pos, true); const tgt = slow < 0.99 ? 0.28 : 0, st = dt * 1.5;
    this.vigA = Math.abs(tgt - this.vigA) <= st ? tgt : this.vigA + Math.sign(tgt - this.vigA) * st; E.vignette.style.opacity = String(this.vigA);
    if (this.director.isOver() && !this.endShown) {
      this.endShown = true; E.end.style.display = ''; const won = this.director.state === MatchState.WON;
      E.endTitle.textContent = won ? 'KNOCKOUT!' : 'THE FAMILY IS DOWN'; const c = won ? SHATTER_ORANGE : VIXEN_RED; E.endTitle.style.color = css(c[0], c[1], c[2]);
      const t = Math.floor(this.director.matchTime);
      E.endSub.textContent = won ? `The family takes the match.  Time ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : 'Vixen, Kailee, Brianna and Payton all went down. ' + (this.hyperdrive ? 'Slither and the Pink Vipers take' : 'The Iron Rose Syndicate takes') + ' this one.';
    }
  }
}
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
