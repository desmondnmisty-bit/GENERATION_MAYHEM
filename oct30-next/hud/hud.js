/* Misty's HUD for the Oct 30 Dock Contracts build. Art: hud/*.webp (cut from GM_HUD_sheet_misty.jpg).
   Reads live values from window.__gm (the game's own debug API) and the old HUD's DOM; never edits the game bundle. */
(function () {
  'use strict';
  var S = 0.75;                                   // asset scale vs. the sheet's native pixels
  var GEO = {
    pink: {x0: 452, x1: 788, y0: 119, y1: 161, baked: 751, cap: 8, bodyA: 470, bodyB: 700},
    seg:  {x0: 308, pitch: 27.35, w: 22, n: 17, y0: 195, y1: 233, litX: 416, endX: 527},
    cyan: {x0: 292, x1: 785, y0: 249, y1: 282, baked: 538, cap: 8, bodyA: 330, bodyB: 520},
    ring: {cx: 926.3, cy: 194.1, r0: 67, r1: 88},
    radar: {cx: 209.6, cy: 208.5, R: 138},        // asset px (already at scale S)
    panel: {w: 813, h: 286}
  };
  var RADAR_RANGE = 40, SPEED_FULL = 11, COMBO_SLOTS = 17;
  var BASEURL = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^\/]*$/, '') : 'hud/';
  var V = '?v=1207p';   // art cache key (unchanged)
  var NAMES = ['title', 'chaos', 'radar', 'panel_base', 'panel_art', 'btn_slingshot', 'btn_scream', 'btn_drift', 'btn_brake', 'btn_pause', 'btn_volume'];
  var imgs = {}, loaded = 0;
  NAMES.forEach(function (n) {
    var im = new Image(); im.onload = function () { loaded++; if (loaded === NAMES.length) start(); };
    im.onerror = function () { console.warn('[gm-hud] missing', n); loaded++; if (loaded === NAMES.length) start(); };
    im.src = BASEURL + (n === 'panel_base' ? 'panel_base_vixen' : n) + '.webp' + V; imgs[n] = im;   // 12-07: Vixen portrait in the frame (stamped v010 art)
  });

  var root, el = {}, pctx, rctx, muted = false, lastKey = '', lastScore = -1, dims = {};
  var held = {};

  function mk(tag, id, parent, cls) { var e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; (parent || root).appendChild(e); return e; }
  function key(type, code) { try { window.dispatchEvent(new KeyboardEvent(type, {code: code, key: code, bubbles: true})); } catch (e) {} }
  function G() { return window.__gm && window.__gm.game; }
  function playing() { var g = G(); return g && g.state === 'playing'; }

  window.addEventListener('keydown', function (e) { if (e.code === 'KeyM' && !e.repeat) { muted = !muted; el.btn_volume && el.btn_volume.classList.toggle('muted', muted); } });

  var ACTIONS = {
    slingshot: {hold: 'KeyL'},                         // 12-12: hold = keep the muzzle scream pushing Kailee
    scream:    {tap: 'KeyK'},
    drift:     {hold: 'KeyC'},                         // 12-07: power-slide drift (hold) -> derby whip on release
    brake:     {hold: 'ShiftLeft'},
    pause:     {tap: 'KeyP', needPlaying: true},
    volume:    {tap: 'KeyM', always: true}
  };

  function bindBtn(name, node) {
    var a = ACTIONS[name];
    if (!a) { node.classList.add('visual'); return; }
    function down(e) {
      e.preventDefault(); e.stopPropagation();
      if (!a.always && !playing()) return;
      node.classList.add('dn');
      try { node.setPointerCapture(e.pointerId); } catch (x) {}
      if (a.hold) { key('keydown', a.hold); held[e.pointerId] = a.hold; }
      else { key('keydown', a.tap); setTimeout(function () { key('keyup', a.tap); }, 70); }
    }
    function up(e) {
      node.classList.remove('dn');
      if (held[e.pointerId]) { key('keyup', held[e.pointerId]); delete held[e.pointerId]; }
    }
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    node.addEventListener('lostpointercapture', up);
    node.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function start() {
    var app = document.getElementById('app') || document.body;
    root = document.createElement('div'); root.id = 'gmh'; root.className = 'off'; app.appendChild(root);
    el.title = imgs.title.cloneNode(); el.title.id = 'gmh-title'; root.appendChild(el.title);
    el.chaos = imgs.chaos.cloneNode(); el.chaos.id = 'gmh-chaosplate'; root.appendChild(el.chaos);
    el.score = mk('div', 'gmh-score', root); el.score.textContent = '000000';
    el.radar = imgs.radar.cloneNode(); el.radar.id = 'gmh-radar'; root.appendChild(el.radar);
    el.rcv = mk('canvas', 'gmh-rcv', root); el.rcv.width = imgs.radar.naturalWidth || 421; el.rcv.height = imgs.radar.naturalHeight || 418; rctx = el.rcv.getContext('2d');
    el.pcv = mk('canvas', 'gmh-pcv', root); el.pcv.width = GEO.panel.w; el.pcv.height = GEO.panel.h; pctx = el.pcv.getContext('2d');
    el.ringglow = mk('div', 'gmh-ringglow', root);
    el.surge = mk('div', 'gmh-surge', root);
    window.addEventListener('gm-chaos-surge', function (ev) {   // 12-07: daughters taking damage pump the chaos ring
      var d = ev.detail || {};
      el.ringglow.classList.remove('surge'); void el.ringglow.offsetWidth; el.ringglow.classList.add('surge');
      if (d.amt > 0) { el.surge.textContent = '+' + d.amt; el.surge.classList.remove('pop'); void el.surge.offsetWidth; el.surge.classList.add('pop'); }
    });
    el.kailee = mk('div', 'gmh-kailee', root); el.kailee.innerHTML = '<span id="gmh-ks">KAILEE</span><div class="kb"><div class="kf" id="gmh-kf"></div></div>';
    ['slingshot', 'scream', 'drift', 'brake', 'pause', 'volume'].forEach(function (n) {
      var b = mk('div', 'gmh-b-' + n, root, 'gmh-btn'); var im = imgs['btn_' + n].cloneNode(); im.draggable = false; b.appendChild(im);
      b.setAttribute('role', 'button'); b.setAttribute('aria-label', n); el['btn_' + n] = b; bindBtn(n, b);
    });
    window.addEventListener('resize', layout); window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
    layout(); requestAnimationFrame(tick);
  }

  function setBox(e, l, t, w, ratioW, ratioH) { e.style.left = Math.round(l) + 'px'; e.style.top = Math.round(t) + 'px'; e.style.width = Math.round(w) + 'px'; if (ratioW) e.style.height = Math.round(w * ratioH / ratioW) + 'px'; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function layout() {
    var vw = window.innerWidth, vh = window.innerHeight, portrait = vh > vw * 1.05, m = 10;
    var touchEl = document.getElementById('touch'); var touch = !!(touchEl && !touchEl.classList.contains('hidden'));
    var u, titleW, titleLeft, titleTop = 6, chaosW, chaosL, chaosT, radarW, radarL, radarT = 6, panelW, tile, cols, gap, btnW, btnH;
    var tr = imgs.title.naturalWidth ? [imgs.title.naturalWidth, imgs.title.naturalHeight] : [563, 304];
    var cr = imgs.chaos.naturalWidth ? [imgs.chaos.naturalWidth, imgs.chaos.naturalHeight] : [338, 116];
    var rr = imgs.radar.naturalWidth ? [imgs.radar.naturalWidth, imgs.radar.naturalHeight] : [421, 418];
    var phone = touch || Math.min(vw, vh) <= 500;        // 12-14: phones get a much smaller HUD so you can see the game
    document.body.classList.toggle('gm-phone', phone);
    if (phone && !portrait) {
      u = clamp(vh / 640, 0.4, 0.7);
      titleW = clamp(0.26 * vh, 80, 130); titleLeft = (vw - titleW) / 2;
      chaosW = clamp(0.20 * vh, 60, 100); chaosL = titleLeft + titleW + 2; chaosT = titleTop + 0.08 * titleW * tr[1] / tr[0];
      radarW = clamp(0.21 * vh, 64, 110); radarL = vw - radarW - 6;
      panelW = clamp(0.30 * vh, 96, 150); tile = 40; cols = 3;
    } else if (phone) {
      u = clamp(vw / 760, 0.4, 0.7);
      titleW = clamp(0.26 * vw, 80, 130); titleLeft = 8;
      chaosW = clamp(0.19 * vw, 60, 100); chaosL = 8 + (titleW - chaosW) / 2; chaosT = titleTop + titleW * tr[1] / tr[0] + 2;
      radarW = clamp(0.21 * vw, 64, 110); radarL = vw - radarW - 6;
      panelW = clamp(0.30 * vw, 96, 150); tile = 42; cols = 2;
    } else if (!portrait) {
      u = clamp(Math.min(vw / 1150, vh / 640), 0.55, 1.15);
      titleW = 300 * u; titleLeft = (vw - titleW) / 2;
      chaosW = 190 * u; chaosL = titleLeft + titleW + 2 * u; chaosT = titleTop + 0.08 * titleW * tr[1] / tr[0];
      radarW = 200 * u; radarL = vw - radarW - 6;
      panelW = 430 * u * 0.6; tile = Math.max(touch ? 54 : 46, 63 * u); cols = 3;   // 12-12: bigger thumb targets on phones   // 12-07: panel 60% size, top-left
    } else {
      u = clamp(vw / 760, 0.4, 0.8);
      titleW = 0.40 * vw; titleLeft = 8;
      chaosW = 0.27 * vw; chaosL = 8 + (titleW - chaosW) / 2; chaosT = titleTop + titleW * tr[1] / tr[0] + 2;
      radarW = 0.30 * vw; radarL = vw - radarW - 6;
      panelW = Math.min(0.62 * vw, 430) * 0.6; tile = Math.max(touch ? 54 : 46, Math.min(60, 0.15 * vw)); cols = 2;
    }
    var titleH = titleW * tr[1] / tr[0], chaosH = chaosW * cr[1] / cr[0], radarH = radarW * rr[1] / rr[0];
    var panelH = panelW * GEO.panel.h / GEO.panel.w;
    setBox(el.title, titleLeft, titleTop, titleW, tr[0], tr[1]);
    setBox(el.chaos, chaosL, chaosT, chaosW, cr[0], cr[1]);
    var fs = Math.max(phone ? 11 : 14, chaosW * 0.17);
    el.score.style.cssText += ';left:' + Math.round(chaosL) + 'px;top:' + Math.round(chaosT + chaosH + 1) + 'px;width:' + Math.round(chaosW) + 'px;font-size:' + Math.round(fs) + 'px';
    setBox(el.radar, radarL, radarT, radarW, rr[0], rr[1]);
    setBox(el.rcv, radarL, radarT, radarW, rr[0], rr[1]);
    var tlLeft = m, tlTop = m;
    if (portrait) { tlLeft = 8; tlTop = chaosT + chaosH + fs + 8; }
    var panelL = tlLeft - 4, panelT = tlTop + (phone ? 28 : 42);          // 12-07: under 'WAVE 1/4 / STAND BY', above the objective
    setBox(el.pcv, panelL, panelT, panelW, GEO.panel.w, GEO.panel.h);
    var pk = panelW / GEO.panel.w, rg = GEO.ring, ringR = (rg.r1 + 6) * S * pk;
    var gx = panelL + rg.cx * S * pk, gy = panelT + rg.cy * S * pk;
    el.ringglow.style.cssText += ';left:' + Math.round(gx - ringR) + 'px;top:' + Math.round(gy - ringR) + 'px;width:' + Math.round(ringR * 2) + 'px;height:' + Math.round(ringR * 2) + 'px';
    el.surge.style.cssText += ';left:' + Math.round(gx - ringR) + 'px;top:' + Math.round(gy - ringR * 2.1) + 'px;width:' + Math.round(ringR * 2) + 'px;font-size:' + Math.round(Math.max(22, ringR * 1.1)) + 'px';
    // buttons
    gap = Math.max(3, tile * 0.04);
    var order = portrait ? ['slingshot', 'scream', 'drift', 'brake', 'pause', 'volume'] : ['slingshot', 'scream', 'drift', 'brake', 'pause', 'volume'];
    var rows = Math.ceil(6 / cols); btnW = cols * tile + (cols - 1) * gap; btnH = rows * tile + (rows - 1) * gap;
    var x0 = vw - m - btnW, y0 = vh - m - btnH;
    var nat = {slingshot: 118, scream: 120, drift: 123, brake: 122, pause: 120, volume: 123};
    order.forEach(function (n, i) {
      var c = i % cols, r = Math.floor(i / cols), b = el['btn_' + n], w = tile * nat[n] / 120;
      b.style.left = Math.round(x0 + c * (tile + gap) + (tile - w) / 2) + 'px'; b.style.top = Math.round(y0 + r * (tile + gap) - (r === 0 ? 0 : 0)) + 'px'; b.style.width = Math.round(w) + 'px';
    });
    // Kailee mini bar (not in the art: ally health stays visible)
    var kw = Math.max(phone ? 64 : 90, panelW * 0.5);
    var kTop = panelT + panelH + 2, objGap = phone ? 18 : 26;                         // 12-07: Kailee bar right under the panel
    el.kailee.style.left = Math.round(panelL + panelW * 0.28) + 'px'; el.kailee.style.top = Math.round(kTop) + 'px'; el.kailee.style.width = Math.round(kw) + 'px';
    // old-HUD text moves
    var wave = document.getElementById('hud-wave'), obj = document.getElementById('objective'), boss = document.getElementById('boss');
    if (wave) { wave.style.left = tlLeft + 'px'; wave.style.top = tlTop + 'px'; }
    if (obj) { obj.style.left = tlLeft + 'px'; obj.style.top = Math.round(kTop + objGap) + 'px'; obj.style.maxWidth = (portrait ? (phone ? vw - radarW - 30 : vw - 16) : Math.max(120, (vw - titleW) / 2 - 20)) + 'px'; }
    if (boss) { boss.style.top = (portrait ? kTop + (phone ? 52 : 70) : titleTop + titleH + 6) + 'px'; }
    // touch controls: stick above the panel, punch/hop above the buttons
    var stick = document.getElementById('stick'), tb = document.getElementById('tbtns');
    if (stick) { stick.style.bottom = Math.round(m + (phone ? 12 : 30)) + 'px'; stick.style.left = (phone ? 14 : 24) + 'px'; }   // 12-07: panel moved up, stick back to bottom-left
    if (tb) { tb.style.right = (portrait ? m : Math.round(btnW + m + (phone ? 10 : 18))) + 'px'; tb.style.bottom = Math.round(portrait ? btnH + m + (phone ? 8 : 12) : m + 6) + 'px'; }
    var cr2 = document.getElementById('chaos-ready'); if (cr2 && touch) cr2.innerHTML = 'SHATTER-SLINGSHOT READY — TAP <b>SLINGSHOT</b>';
    dims = {vw: vw, vh: vh, portrait: portrait, touch: touch, panelW: panelW, radarW: radarW};
    lastKey = '';
  }

  function fillBar(g, frac, srcCap) {
    frac = clamp(frac, 0, 1); var w = (g.x1 - g.x0) * frac; if (w < 1) return;
    var y0 = g.y0 * S, h = (g.y1 - g.y0) * S, capW = Math.min(g.cap, w) * S, dx = g.x0 * S;
    var art = imgs.panel_art;
    pctx.drawImage(art, g.bodyA * S, y0, (g.bodyB - g.bodyA) * S, h, dx, y0, Math.max(0, w * S - capW + 1), h);
    pctx.drawImage(art, (g.baked - g.cap) * S, y0, capW, h, dx + w * S - capW, y0, capW, h);
  }

  function drawPanel(hp, combo, speed, chaos) {
    pctx.clearRect(0, 0, GEO.panel.w, GEO.panel.h);
    pctx.drawImage(imgs.panel_base, 0, 0);
    fillBar(GEO.pink, hp);
    fillBar(GEO.cyan, speed);
    var s = GEO.seg, art = imgs.panel_art, lit = clamp(Math.round(combo), 0, s.n), sy = s.y0 * S, sh = (s.y1 - s.y0) * S;
    for (var i = 0; i < lit; i++) {
      var sx = (i === lit - 1) ? s.endX : s.litX;
      pctx.drawImage(art, sx * S, sy, s.w * S, sh, (s.x0 + s.pitch * i) * S, sy, s.w * S, sh);
    }
    var rg = GEO.ring, f = clamp(chaos, 0, 1);
    if (f < 0.999) {
      var a0 = -Math.PI / 2, a1 = a0 + Math.PI * 2 * (1 - f);
      pctx.beginPath(); pctx.arc(rg.cx * S, rg.cy * S, rg.r1 * S, a0, a1, false); pctx.arc(rg.cx * S, rg.cy * S, rg.r0 * S, a1, a0, true); pctx.closePath();
      pctx.fillStyle = 'rgba(8,2,12,0.80)'; pctx.fill();
    }
  }

  function drawRadar(g) {
    var c = rctx, R = GEO.radar.R, cx = GEO.radar.cx, cy = GEO.radar.cy;
    c.clearRect(0, 0, el.rcv.width, el.rcv.height);
    var v = g.vixen, cam = g.camera; if (!v || !cam) return;
    var e = cam.matrixWorld.elements, fx = -e[8], fz = -e[10], fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    function pt(x, z) {
      var dx = x - v.pos.x, dz = z - v.pos.z, up = dx * fx + dz * fz, rt = -dx * fz + dz * fx;
      var d = Math.hypot(rt, up), k = d > RADAR_RANGE ? RADAR_RANGE / d : 1, sc = R / RADAR_RANGE;
      return {x: cx + rt * k * sc, y: cy - up * k * sc, far: d > RADAR_RANGE};
    }
    function dot(p, r, col, ring) {
      c.globalAlpha = p.far ? 0.55 : 1; c.beginPath(); c.arc(p.x, p.y, r, 0, 6.2832); c.fillStyle = col; c.fill();
      c.lineWidth = 1.5; c.strokeStyle = ring || 'rgba(0,0,0,.85)'; c.stroke(); c.globalAlpha = 1;
    }
    var list = g.enemies || [];
    for (var i = 0; i < list.length; i++) {
      var en = list[i]; if (!en || en.state === 'dead') continue;
      var isBoss = en.def && en.def.kind === 'falcon', p = pt(en.pos.x, en.pos.z);
      if (isBoss) { dot(p, 8.5, '#ff7a1a', '#fff'); } else { dot(p, 5, '#ffe14a'); }
    }
    var k = g.kailee; if (k) dot(pt(k.pos.x, k.pos.z), 5, '#35f2ff');
    (g.allies || []).forEach(function (al) { if (!al.downed) dot(pt(al.a.pos.x, al.a.pos.z), 5, al.key === 'payton' ? '#b07cff' : '#2dff9e'); });
    // gate / exit marker while extraction is open is left to the game's own banner
  }

  function tick() {
    requestAnimationFrame(tick);
    var g = G(), hudEl = document.getElementById('hud');
    var show = !!(g && hudEl && !hudEl.classList.contains('hidden'));
    if (root.classList.contains('off') === show) root.classList.toggle('off', !show);
    var touchEl = document.getElementById('touch'); var t = !!(touchEl && !touchEl.classList.contains('hidden'));
    if (t !== dims.touch) layout();
    if (!show) return;
    var hp = g.vixen.hp / g.vixen.maxHp, combo = g.stats.combo, speed = g.vixen.speed / SPEED_FULL, chaos = g.chaos / 100;
    var kHp = g.k.downed ? 1 - g.k.downT / 8 : g.kailee.hp / g.kailee.maxHp;
    var kk = [Math.round(hp * 200), combo, Math.round(speed * 100), Math.round(chaos * 200)].join('|');
    if (kk !== lastKey) { lastKey = kk; drawPanel(hp, combo, speed, chaos); }
    var full = g.chaos >= 100; if (el.ringglow.classList.contains('on') !== full) el.ringglow.classList.toggle('on', full);
    var sc = g.stats.kos * 100 + g.stats.slingKos * 50 + g.stats.splashKos * 50 + (g.gm3 ? g.gm3.trickTotal || 0 : 0);   // Level 2 tricks count too
    if (sc !== lastScore) { el.score.textContent = ('000000' + sc).slice(-Math.max(6, String(sc).length)); if (lastScore >= 0) { el.score.classList.remove('pop'); void el.score.offsetWidth; el.score.classList.add('pop'); } lastScore = sc; }
    var kf = document.getElementById('gmh-kf'); if (kf) kf.style.width = Math.round(clamp(kHp, 0, 1) * 100) + '%';
    el.kailee.classList.toggle('down', !!g.k.downed);
    document.getElementById('gmh-ks').textContent = g.k.downed ? 'KAILEE DOWN ' + Math.ceil(g.k.downT) + 's' : 'KAILEE';
    el.btn_slingshot.classList.toggle('ready', full); el.btn_slingshot.classList.toggle('dim', !full && !el.btn_slingshot.classList.contains('dn'));
    el.btn_scream.classList.toggle('dim', g.p.coneCd > 0.05 && !el.btn_scream.classList.contains('dn'));
    drawRadar(g);
  }
})();
