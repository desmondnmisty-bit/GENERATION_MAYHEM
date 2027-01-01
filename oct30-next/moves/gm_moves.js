/* Generation Mayhem: Death Derby — Dock Contracts (Oct 30 build) — MOVES PACK
   Dark Logic Studios, 2026-12-12.

   What this file adds, on top of the game in index.html:
     1. EASY CONTROLS  — push the stick (or WASD) the way you want to go and Vixen carves there.
                          Punches pull you into the nearest enemy. Buttons pressed a hair early still count.
                          Pause menu has a CONTROLS: EASY / CLASSIC switch.
     2. GROUND POUND   — hop, then hop again in the air (or POUND button / V / Ctrl). The big hip tires slam the dock.
                          Higher drop = bigger blast. Land right on someone = WHEEL CRUSH + bounce, chain it.
     3. SHATTER-SLINGSHOT CINEMATIC — time crawls, the camera cuts in low beside Vixen and Kailee,
                          tap on the gold ring for a PERFECT SCREAM (x1.6), second cut behind Vixen as the
                          Resonator Muzzle blasts Kailee in the back, then a tracking shot. HOLD SLINGSHOT and the
                          muzzle scream keeps pushing behind her: faster, harder hits.
     4. FINISHERS      — weakened or guard-broken enemies get a gold halo.
                          Vixen:   DEAD AIR (Resonator Muzzle, hers alone) — FINISH button / F / pad B.
                          Kailee:  SLIP AND SLIDE (slide under + thermal blade slice, blue, no .40) — she does it herself.
                          Brianna: CHEST BUSTER finishes the target.   Payton: AREA CLEAR executes finishable enemies.

   How it hooks in: the game exposes itself as window.__gmGame and a few engine pieces as window.__gmX
   (one line added in index.html). This file wraps the game's own methods; it never rewrites the bundle.
   Turn the whole pack off by removing the <script src="moves/gm_moves.js"> tag.                     */
(function () {
  'use strict';

  function boot() {
    if (!(window.__gm && window.__gm.ready && window.__gmGame && window.__gmX)) { setTimeout(boot, 120); return; }
    try { install(window.__gmGame, window.__gmX); } catch (err) { console.error('[gm-moves] failed to install', err); }
  }
  boot();

  function install(G, X) {
    if (G.gm2) return;
    var V3 = X.V3, PA = X.PA, LP = X.lP;
    function XAf() { return X.getBounds ? X.getBounds()[0] : X.XA; }   // dock / level x limits (Level 2 widens them)
    function NAf() { return X.getBounds ? X.getBounds()[1] : X.NA; }
    var TAU = Math.PI * 2;
    var COL = {
      pink: 0xff1fcf, hot: 0xff4fd8, white: 0xffffff, red: 0xff2a3a, gold: 0xffc23a, cyan: 0x50f0ff,
      blue: 0x2a7bff, blueL: 0x9fd4ff, green: 0x2dff9e, purple: 0xb07cff
    };
    var PC = {}; Object.keys(COL).forEach(function (k) { PC[k] = new X.Color(COL[k]); });
    PC.dust = new X.Color(0xc9b79a);

    var T1 = new V3(), T2 = new V3(), T3 = new V3(), T4 = new V3(), UP = new V3(0, 1, 0);
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
    function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
    function dirOf(yaw, out) { return (out || new V3()).set(Math.sin(yaw), 0, Math.cos(yaw)); }
    function flatDist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
    function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

    // ---------------------------------------------------------------- state
    var S = G.gm2 = {
      easy: load('gm_controls') !== 'classic',
      ts: 1,                 // whole-world time scale used for slow motion
      rdt: 1 / 60,           // real seconds this frame
      cam: null,             // cinematic camera shot (null = normal follow camera)
      pound: null, chain: 0, poundCd: 0,
      fin: null,             // Vixen's DEAD AIR
      kfin: null, kCd: 4,    // Kailee's SLIP AND SLIDE
      sl: null,              // Shatter-Slingshot cinematic
      buf: { punch: 0, cone: 0 },
      ref: 0, refHeld: false, relT: 0,
      microSlow: 0, tapped: false, touchHold: false, lastPushSnd: -9,
      halos: new Map(), finTarget: null, stats: { pounds: 0, crushes: 0, deadAir: 0, slip: 0, chest: 0, area: 0, perfect: 0 }
    };

    var O = {};
    ['update', 'updatePlayer', 'updateSling', 'updateKailee', 'updateEnemy', 'tryShatter', 'hurt', 'clearDynamic',
      'startPunch', 'aimAssist', 'gmAlliesUpdate', 'gmBriannaSig', 'gmPaytonSig'].forEach(function (n) { O[n] = G[n]; });

    // ---------------------------------------------------------------- page bits (overlays, buttons, menu)
    var css = document.createElement('style');
    css.textContent = [
      '#gm2-bars{position:absolute;inset:0;pointer-events:none;z-index:8}',
      '#gm2-bars i{position:absolute;left:0;right:0;height:0;background:#000;transition:height .18s ease-out}',
      '#gm2-bars i.t{top:0}#gm2-bars i.b{bottom:0}#gm2-bars.on i{height:9vh}',
      '#gm2-zone{position:absolute;inset:0;z-index:4;display:none;touch-action:none}',
      '#gm2-zone.on{display:block}',
      '#gm2-ring{position:absolute;left:78%;top:50%;width:0;height:0;pointer-events:none;z-index:9;display:none}',
      '@media (orientation:portrait){#gm2-ring{left:50%;top:74%}}',
      '#gm2-ring.on{display:block}',
      '#gm2-ring .g,#gm2-ring .p{position:absolute;border-radius:50%;left:50%;top:50%;transform:translate(-50%,-50%)}',
      '#gm2-ring .g{width:min(24vh,150px);height:min(24vh,150px);border:5px solid #ffc23a;box-shadow:0 0 18px #ffc23a,inset 0 0 14px #ffc23a99}',
      '#gm2-ring .p{width:min(24vh,150px);height:min(24vh,150px);border:4px solid #ff1fcf;box-shadow:0 0 14px #ff1fcf}',
      '#gm2-ring .l{position:absolute;left:50%;top:calc(min(12vh,75px) + 16px);transform:translateX(-50%);white-space:nowrap;font:700 clamp(12px,2.2vh,16px) Impact,Arial Black,sans-serif;letter-spacing:.12em;color:#fff;text-shadow:0 0 6px #000,0 0 10px #ff1fcf}',
      '#gm2-ring .r{position:absolute;left:50%;top:calc(-1 * min(12vh,75px) - 46px);transform:translateX(-50%);white-space:nowrap;font:900 clamp(22px,5vh,40px) Impact,Arial Black,sans-serif;letter-spacing:.08em;color:#fff;opacity:0;text-shadow:0 0 12px #ff1fcf,0 2px 0 #000}',
      '#gm2-ring .r.pop{animation:gm2pop .7s ease-out forwards}',
      '@keyframes gm2pop{0%{opacity:1;transform:translateX(-50%) scale(1.6)}60%{opacity:1;transform:translateX(-50%) scale(1)}100%{opacity:0;transform:translateX(-50%) scale(1)}}',
      '#gm2-hint{position:absolute;left:50%;bottom:calc(9vh + 10px);transform:translateX(-50%);z-index:9;pointer-events:none;display:none;font:700 clamp(13px,2.6vh,20px) Impact,Arial Black,sans-serif;letter-spacing:.14em;color:#fff;text-shadow:0 0 8px #ff1fcf,0 2px 0 #000;white-space:nowrap}',
      '#gm2-hint.on{display:block;animation:gm2blink .45s infinite alternate}',
      '@keyframes gm2blink{0%{opacity:.55}100%{opacity:1}}',
      '#gm2-white{position:absolute;inset:0;z-index:20;pointer-events:none;opacity:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,#fff 0%,#fff 48%,#ffe3f8 72%,#ff6ae6 100%)}',
      '#gm2-white b{font:900 clamp(40px,13vh,120px) Impact,Arial Black,sans-serif;letter-spacing:.14em;color:#0a0008;transform:skew(-8deg)}',
      '#gm2-fin{position:absolute;z-index:7;pointer-events:none;display:none;transform:translate(-50%,-100%);font:900 15px Impact,Arial Black,sans-serif;letter-spacing:.14em;color:#1a1000;background:#ffc23a;padding:3px 9px 2px;border-radius:3px;box-shadow:0 0 12px #ffc23a;white-space:nowrap}',
      '#gm2-fin.on{display:block;animation:gm2blink .3s infinite alternate}',
      '#tbtns button.gm2b{font-size:13px;letter-spacing:.04em}',
      '#tbtns button[data-k="pound"]{border-color:#ff5a3a;background:#2a0500aa;color:#ffd2c6}',
      '#tbtns button[data-k="finish"]{border-color:#7a6430;color:#8f7b4d;background:#0008}',
      '#tbtns button[data-k="finish"].ready{border-color:#ffc23a;color:#1a1000;background:#ffc23a;box-shadow:0 0 16px #ffc23a;animation:gm2blink .3s infinite alternate}',
      '#tbtns button.dn{filter:brightness(1.5);transform:scale(.93)}',
      'body.gm2-cine #gmh,body.gm2-cine #hud,body.gm2-cine #touch,body.gm2-cine #gm2-fin{opacity:0!important;pointer-events:none!important;transition:opacity .15s}'
    ].join('\n');
    document.head.appendChild(css);
    var app = document.getElementById('app') || document.body;
    function el(tag, id, html) { var e = document.createElement(tag); if (id) e.id = id; if (html) e.innerHTML = html; app.appendChild(e); return e; }
    var bars = el('div', 'gm2-bars', '<i class="t"></i><i class="b"></i>');
    var zone = el('div', 'gm2-zone');
    var ring = el('div', 'gm2-ring', '<div class="g"></div><div class="p"></div><div class="l"></div><div class="r"></div>');
    var ringP = ring.querySelector('.p'), ringL = ring.querySelector('.l'), ringR = ring.querySelector('.r');
    var hint = el('div', 'gm2-hint');
    var white = el('div', 'gm2-white', '<b>DEAD AIR</b>');
    var finLab = el('div', 'gm2-fin', 'FINISH');
    var isTouch = !!(G.input && G.input.isTouch);
    finLab.textContent = isTouch ? 'FINISH' : 'FINISH  [F]';

    zone.addEventListener('pointerdown', function (e) { e.preventDefault(); S.tapped = true; S.touchHold = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { zone.addEventListener(t, function () { S.touchHold = false; }); });

    // touch buttons: POUND + FINISH join PUNCH and HOP
    var tb = document.getElementById('tbtns'), btnFinish = null, btnPound = null;
    function touchBtn(label, code) {
      var b = document.createElement('button'); b.className = 'gm2b'; b.dataset.k = label.toLowerCase(); b.textContent = label;
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); b.classList.add('dn'); G.input.press(code); G.input.keys.add(code); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { b.addEventListener(t, function () { b.classList.remove('dn'); G.input.keys.delete(code); }); });
      b.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
      tb.appendChild(b); return b;
    }
    if (tb) { btnPound = touchBtn('POUND', 'KeyV'); btnFinish = touchBtn('FINISH', 'KeyF'); }

    // pause menu: control style switch
    var pausePanel = document.querySelector('#screen-pause .panel');
    if (pausePanel) {
      var cb = document.createElement('button'); cb.id = 'gm2-ctl'; cb.className = 'btn ghost';
      var setCtl = function () { cb.textContent = 'CONTROLS: ' + (S.easy ? 'EASY' : 'CLASSIC'); };
      cb.addEventListener('click', function () { S.easy = !S.easy; store('gm_controls', S.easy ? 'easy' : 'classic'); setCtl(); });
      setCtl();
      var menuBtn = document.getElementById('btn-menu-p');
      pausePanel.insertBefore(cb, menuBtn || null);
    }

    function letterbox(on) { bars.classList.toggle('on', !!on); document.body.classList.toggle('gm2-cine', !!on); }
    function showHint(txt) { if (txt) { hint.textContent = txt; hint.classList.add('on'); } else hint.classList.remove('on'); }
    function ringResult(txt, color) { ringR.textContent = txt; ringR.style.color = color || '#fff'; ringR.classList.remove('pop'); void ringR.offsetWidth; ringR.classList.add('pop'); }

    // ---------------------------------------------------------------- reusable 3D effects
    var scene = G.scene;
    function addMat(hex, op) { return new X.Basic({ color: hex, transparent: true, opacity: op == null ? 1 : op, blending: 2, depthWrite: false, fog: false, side: 2 }); }

    // flying shards (shatter)
    var shardGeo = new X.Box(0.2, 0.05, 0.34), shards = [];
    function shard(pos, vel, hex, life) {
      var s = shards.find(function (q) { return q.t <= 0; });
      if (!s) { if (shards.length > 70) return; s = { mesh: new X.Mesh(shardGeo, addMat(hex, 1)), vel: new V3(), spin: new V3(), t: 0, life: 1 }; s.mesh.renderOrder = 12; scene.add(s.mesh); shards.push(s); }
      s.mesh.visible = true; s.mesh.material.color.setHex(hex); s.mesh.position.copy(pos); s.vel.copy(vel);
      s.spin.set(Math.random() * 18 - 9, Math.random() * 18 - 9, Math.random() * 18 - 9); s.t = s.life = life || 1.1;
      s.mesh.scale.setScalar(0.7 + Math.random() * 0.9);
    }
    function shatterBurst(pos, hex, hex2, n, power) {
      power = power || 1;
      for (var i = 0; i < n; i++) {
        var a = Math.random() * TAU, up = 2 + Math.random() * 6;
        shard(pos, T4.set(Math.cos(a) * (4 + Math.random() * 9) * power, up * power, Math.sin(a) * (4 + Math.random() * 9) * power), i % 3 === 0 ? COL.white : (i % 2 ? hex : hex2), 0.8 + Math.random() * 0.7);
      }
      G.particles.burst(T4.copy(pos), Math.round(36 * power), PC.white, 10 * power, 0.26, 0.5, -8, 1);
      G.trans.flash(T4.copy(pos), hex, 0.2, 1.1 * power, 0.14);
    }
    function shardsTick(dt) {
      for (var i = 0; i < shards.length; i++) {
        var s = shards[i]; if (s.t <= 0) continue;
        s.t -= dt; s.vel.y -= 18 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        if (s.mesh.position.y < 0.04) { s.mesh.position.y = 0.04; s.vel.y *= -0.35; s.vel.x *= 0.7; s.vel.z *= 0.7; }
        s.mesh.rotation.x += s.spin.x * dt; s.mesh.rotation.y += s.spin.y * dt; s.mesh.rotation.z += s.spin.z * dt;
        s.mesh.material.opacity = clamp(s.t / s.life * 1.6, 0, 1);
        if (s.t <= 0) s.mesh.visible = false;
      }
    }

    // ground cracks + scorch (ground pound)
    var crackGeo = new X.Plane(1, 0.09).rotateX(-Math.PI / 2).translate(0.5, 0, 0), cracks = [];
    var scorch = new X.Mesh(new X.Circle(1, 40).rotateX(-Math.PI / 2), new X.Basic({ color: 0x0a0006, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    scorch.position.y = 0.025; scorch.visible = false; scorch.userData.gmKeep = true; scene.add(scorch); var scorchT = 0;
    for (var ci = 0; ci < 12; ci++) { var cm = new X.Mesh(crackGeo, addMat(COL.hot, 0)); cm.renderOrder = 9; cm.visible = false; cm.userData.gmKeep = true; scene.add(cm); cracks.push({ mesh: cm, t: 0, len: 1 }); }
    function crackBurst(pos, radius) {
      scorch.visible = true; scorch.position.x = pos.x; scorch.position.z = pos.z; scorch.scale.setScalar(radius * 0.55); scorchT = 2.2;
      var a0 = Math.random() * TAU;
      cracks.forEach(function (c, i) {
        c.mesh.visible = true; c.mesh.position.set(pos.x, 0.035, pos.z); c.mesh.rotation.set(0, a0 + i / cracks.length * TAU + (Math.random() - 0.5) * 0.4, 0);
        c.len = radius * (0.45 + Math.random() * 0.55); c.t = 0.9 + Math.random() * 0.4; c.mesh.scale.set(0.01, 1, 1);
      });
    }
    function cracksTick(dt) {
      cracks.forEach(function (c) {
        if (c.t <= 0) return; c.t -= dt;
        c.mesh.scale.x = c.len * ease((1.3 - c.t) / 0.18);
        c.mesh.material.opacity = clamp(c.t / 0.6, 0, 1) * 0.95;
        if (c.t <= 0) c.mesh.visible = false;
      });
      if (scorchT > 0) { scorchT -= dt; scorch.material.opacity = clamp(scorchT / 1.2, 0, 1) * 0.6; if (scorchT <= 0) scorch.visible = false; }
    }

    // slash streaks (Kailee)
    var slashGeo = new X.Plane(2.6, 0.13), slashes = [];
    function slash(pos, angle, hex) {
      var s = slashes.find(function (q) { return q.t <= 0; });
      if (!s) { s = { mesh: new X.Mesh(slashGeo, addMat(hex, 1)), t: 0 }; s.mesh.renderOrder = 12; scene.add(s.mesh); slashes.push(s); }
      s.mesh.visible = true; s.mesh.material.color.setHex(hex); s.mesh.position.copy(pos); s.mesh.lookAt(G.camera.position); s.mesh.rotateZ(angle); s.t = 0.42; s.mesh.scale.set(0.05, 1, 1);
    }
    function slashTick(dt) {
      slashes.forEach(function (s) {
        if (s.t <= 0) return; s.t -= dt;
        s.mesh.scale.x = ease((0.42 - s.t) / 0.07); s.mesh.scale.y = 1 + (0.42 - s.t) * 3;
        s.mesh.material.opacity = clamp(s.t / 0.25, 0, 1);
        if (s.t <= 0) s.mesh.visible = false;
      });
    }

    // DEAD AIR resonance rings
    var resRings = [];
    (function () {
      var g = new X.Torus(1, 0.05, 8, 44);
      for (var i = 0; i < 8; i++) {
        var m = new X.Mesh(g, addMat(i % 3 === 2 ? COL.white : i % 2 ? COL.cyan : COL.pink, 0)); m.renderOrder = 12; m.visible = false; m.userData.gmKeep = true; scene.add(m);
        var y = 1 - (i + 0.5) / 8 * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963;
        resRings.push({ mesh: m, axis: new V3(Math.cos(th) * r, y, Math.sin(th) * r).normalize(), spin: (i % 2 ? 1 : -1) * (3 + i * 0.4), ang: 0 });
      }
    })();

    // finisher halos
    var haloGeo = new X.Torus(0.36, 0.055, 8, 32);
    function haloFor(e) {
      var h = S.halos.get(e);
      if (!h) { h = new X.Mesh(haloGeo, addMat(COL.gold, 0.95)); h.rotation.x = Math.PI / 2; h.renderOrder = 12; scene.add(h); S.halos.set(e, h); }
      return h;
    }

    // ---------------------------------------------------------------- sound helpers
    function snd(fn) { try { fn(); } catch (e) {} }
    function playFile(name, opts) { var r = null; snd(function () { LP.load(PA); r = LP.play(PA, name, opts || {}); }); return r; }
    function boom(big) {
      snd(function () {
        PA.impact();
        PA.tone('sine', big ? 110 : 140, 26, big ? 0.9 : 0.5, big ? 1 : 0.85);
        PA.noise(big ? 0.8 : 0.45, big ? 1 : 0.8, 420, 0.7, 'lowpass', 0, 45);
        PA.tone('square', 80, 30, 0.18, 0.35);
      });
    }
    function muzzleScream(gain) {
      if (!playFile('muzzle_whirlwind', { gain: gain || 1.1 })) snd(function () { PA.scream(); PA.cone(); });
    }
    function masterCut(on) {
      snd(function () {
        if (!PA.master) return;
        var t = PA.t, g = PA.master.gain;
        g.cancelScheduledValues(t);
        g.setTargetAtTime(on ? 0.0001 : (PA.muted ? 0 : 0.7), t, on ? 0.012 : 0.02);
      });
      S.silent = !!on;
    }

    // ---------------------------------------------------------------- helpers on the game
    var V = G.vixen, K = G.kailee;
    function headPos(a, out) {
      out = out || new V3();
      var hb = a.cm.bones.head;
      if (hb) { hb.getWorldPosition(out); } else out.copy(a.pos).setY(a.y + 1.6);
      return out.addScaledVector(dirOf(a.heading, T4), 0.2);
    }
    function chest(e, out) { return (out || new V3()).set(e.pos.x, e.y + (e.cm.height || 1.8) * 0.58, e.pos.z); }
    function alive(e) { return e && e.state !== 'dead' && e.state !== 'spawn'; }
    function claimed(e) { return !!e.gmFinBy || (e.gmFinTarget && G.time - (e.gmFinTargetT || 0) < 4); }
    function finishable(e) {
      if (!alive(e) || e.gmFinBy || e.gmNoFinish) return false;
      if (e.gmBoss) return e.hp <= e.maxHp * 0.2;             // bosses: only when nearly done, and only Vixen may finish them
      if (e.def.kind === 'falcon') return e.hp <= e.maxHp * 0.3;
      return e.hp <= e.maxHp * 0.35 || (e.gmGuardT || 0) > 0;
    }
    function nearestFinishable(pos, range, skipClaimed) {     // used by the AI teammates
      var best = null, bd = range;
      for (var i = 0; i < G.enemies.length; i++) {
        var e = G.enemies[i];
        if (e.gmBoss || !finishable(e) || (skipClaimed && claimed(e))) continue;
        if (G.time - (e.gmFinSince || G.time) < 1.6 && flatDist(e.pos, V.pos) < 9) continue;   // Vixen gets first dibs
        var d = flatDist(e.pos, pos); if (d < bd) { bd = d; best = e; }
      }
      return best;
    }
    function vixenFinTarget() {
      var best = null, bs = 1e9;
      for (var i = 0; i < G.enemies.length; i++) {
        var e = G.enemies[i];
        if (!finishable(e) || Math.abs(e.y - V.y) > 2.2) continue;   // the player can take an ally's target
        var d = flatDist(e.pos, V.pos); if (d > 7.5) continue;
        var sc = d * (1 + Math.abs(wrap(Math.atan2(e.pos.x - V.pos.x, e.pos.z - V.pos.z) - V.heading)) * 0.4);
        if (sc < bs) { bs = sc; best = e; }
      }
      return best;
    }
    function freezeEnemy(e, who) {
      e.gmFinBy = who; e.state = 'stagger'; e.stateT = 99; e.vel.set(0, 0, 0);
      if (e.telegraph) e.telegraph.visible = false;
      if (e.pinTarget) { try { G.endPin(e, true); } catch (x) {} }
      try { G.hidePounceFx(e); } catch (x) {}
    }
    function finishKill(e, source, hex, hex2) {
      if (!e || e.state === 'dead') return;
      e.gmFinBy = null;
      shatterBurst(chest(e, T3), hex, hex2 || COL.white, 18, 1.1);
      G.hurt(e, 9999, T2.set(e.pos.x - V.pos.x, 0, e.pos.z - V.pos.z).normalize().clone(), 8, { source: source, stagger: 1, up: 6, heavy: true, color: hex, gmFin: true });
      if (e.state === 'dead' && e.def.kind !== 'falcon') e.cm.root.visible = false;
      G.dmg.spawn(chest(e, T3).setY(e.y + 2.4), 'FINISHED', 'big');
    }
    // cinematic camera
    function shot(pos, look, fov, cut, k) {
      if (!S.cam) S.cam = { pos: new V3(), look: new V3(), cur: new V3(), curLook: new V3(), fov: 64, cut: true, k: 8 };
      S.cam.pos.copy(pos); S.cam.look.copy(look); S.cam.fov = fov || 64; S.cam.k = k || 8; if (cut) S.cam.cut = true;
    }
    function keepOnDock(p) { p.x = clamp(p.x, XAf() + 0.8, NAf() + 3); return p; }
    function sideFor(center, dir, dist) {        // pick the camera side that stays over the dock
      var rx = -dir.z, rz = dir.x;
      var a = center.x + rx * dist, b = center.x - rx * dist;
      var okA = a > XAf() + 1 && a < NAf() - 0.5, okB = b > XAf() + 1 && b < NAf() - 0.5;
      return okA || !okB ? 1 : -1;
    }

    // ---------------------------------------------------------------- 1. EASY CONTROLS
    G.aimAssist = function (yaw, range, cone) {
      if (S.easy && !this.input.locked) { range = Math.max(range, 11); cone = Math.max(cone, 1.35); }
      return O.aimAssist.call(this, yaw, range, cone);
    };
    G.startPunch = function () {
      O.startPunch.apply(this, arguments);
      if (!S.easy) return;
      // pull into the target she's punching at
      var best = null, bd = 6;
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i]; if (!alive(e)) continue;
        var d = flatDist(e.pos, V.pos); if (d > bd) continue;
        if (Math.abs(wrap(Math.atan2(e.pos.x - V.pos.x, e.pos.z - V.pos.z) - this.p.aimYaw)) > 0.6) continue;
        bd = d; best = e;
      }
      if (best && bd > 1.6) this.skLunge(Math.min(12, (bd - 1.2) * 4.2 + 3));
    };

    function moveInput() {
      var inp = G.input, pm = inp.padMove || { x: 0, y: 0 };
      var dz = function (v) { return Math.abs(v) < 0.2 ? 0 : v; };
      var mx = clamp((inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0) + inp.touchMove.x + dz(pm.x), -1, 1);
      var my = clamp((inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0) + inp.touchMove.y + dz(pm.y), -1, 1);
      return { x: mx, y: my, mag: Math.min(1, Math.hypot(mx, my)) };
    }

    G.updatePlayer = function (dt) {
      if (S.fin) { finPlayer(dt); return; }
      var inp = this.input, swap = null;
      var lockMove = S.pound && S.pound.phase !== 'rise';
      if (S.easy || lockMove) {
        var m = moveInput(), thr = 0, str = 0;
        if (lockMove) { thr = 0; str = 0; }
        else if (m.mag > 0.15) {
          if (!S.refHeld) { S.ref = this.camYaw; S.refHeld = true; }
          var fx = Math.sin(S.ref), fz = Math.cos(S.ref), rx = -Math.cos(S.ref), rz = Math.sin(S.ref);
          var want = Math.atan2(fx * m.y + rx * m.x, fz * m.y + rz * m.x), diff = wrap(want - V.heading);
          str = clamp(-diff * 2.6, -1, 1);
          var fs = this.sk ? this.sk.forwardSpeed : 0;
          thr = Math.abs(diff) > 2.0 && fs > 4 ? -0.6 : m.mag * clamp(Math.cos(diff) * 1.25, 0.25, 1);
          S.relT = 0;
        } else { S.relT += dt; if (S.relT > 0.15) S.refHeld = false; }
        swap = { tm: inp.touchMove, pm: inp.padMove, keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD'].filter(function (k) { return inp.keys.has(k); }) };
        swap.keys.forEach(function (k) { inp.keys.delete(k); });
        inp.touchMove = { x: str, y: thr }; inp.padMove = { x: 0, y: 0 };
      }
      try { O.updatePlayer.call(this, dt); }
      finally { if (swap) { inp.touchMove = swap.tm; inp.padMove = swap.pm; swap.keys.forEach(function (k) { inp.keys.add(k); }); } }
      poundTick(dt);
    };

    // ---------------------------------------------------------------- 2. GROUND POUND (big wheels)
    function wheelScale(s) { (V.gmWheelBones || []).forEach(function (w) { w.bone.scale.setScalar(s); }); }
    function wheelSpin(amount) { (V.gmWheelBones || []).forEach(function (w) { w.angle += amount; }); }
    function startPound() {
      if (S.pound || S.poundCd > 0 || S.fin || G.sling.phase !== 'none' || G.pinnedBy(V)) return false;
      var air = !V.grounded || V.y > 0.05;
      if (!air) { V.vy = 8.8; V.grounded = false; V.y = 0.01; V.squash = 0.4; snd(function () { PA.hop(); }); }
      S.pound = { phase: air ? 'hang' : 'rise', t: 0, peak: V.y, startY: V.y };
      if (G.sk) { G.sk.forwardSpeed *= 0.5; G.sk.lateralSpeed = 0; }
      return true;
    }
    function poundTick(dt) {
      S.poundCd = Math.max(0, S.poundCd - dt);
      if (S.chainT > 0) { S.chainT -= dt; if (S.chainT <= 0 && V.grounded) S.chain = 0; }
      var p = S.pound;
      if (!p) { if (S.wheelS && S.wheelS !== 1) { S.wheelS += (1 - S.wheelS) * Math.min(1, dt * 10); if (Math.abs(S.wheelS - 1) < 0.01) S.wheelS = 1; wheelScale(S.wheelS); } return; }
      p.t += dt; p.peak = Math.max(p.peak, V.y);
      if (p.phase === 'rise') { if (V.vy < 1.6 || p.t > 0.3) { p.phase = 'hang'; p.t = 0; } }
      else if (p.phase === 'hang') {
        V.vy = 0.4; wheelSpin(dt * 40);
        S.wheelS = 1 + ease(p.t / 0.1) * 0.45; wheelScale(S.wheelS);
        if (p.t > 0.1) {
          p.phase = 'drop'; p.t = 0; V.vy = -32;
          if (G.sk) { G.sk.forwardSpeed *= 0.25; G.sk.lateralSpeed = 0; }
          V.vel.multiplyScalar(0.25);
          snd(function () { PA.whiff(); PA.tone('sawtooth', 300, 90, 0.2, 0.25); });
        }
      } else if (p.phase === 'drop') {
        V.vy = Math.min(V.vy, -32); wheelSpin(dt * 60);
        for (var i = 0; i < 3; i++) G.particles.emit(T1.set(V.pos.x + (Math.random() - 0.5) * 0.9, V.y + 0.4 + Math.random() * 1.2, V.pos.z + (Math.random() - 0.5) * 0.9), T2.set(0, 14, 0), i % 2 ? PC.white : PC.pink, 0.14, 0.18);
        if (V.grounded && V.y <= 0.001 && p.t > 0.02 && S.pound) { S.pound = null; S.poundCd = 0.2; }   // landed in water or reset
      }
      if (V.y < -0.5) S.pound = null;
    }
    var origOnLand = V.onLand;
    V.onLand = function () {
      if (S.pound && S.pound.phase === 'drop') { slam(); return; }
      origOnLand.apply(this, arguments);
    };
    function slam() {
      var p = S.pound; S.pound = null; S.stats.pounds++;
      var h = Math.max(0, p.peak), power = clamp(0.6 + h * 0.6 + S.chain * 0.3, 0.6, 2.4);
      var radius = 3 + 1.5 * power, dmg = 15 + 15 * power;
      var at = T1.copy(V.pos), crushed = [];
      for (var i = 0; i < G.enemies.length; i++) {
        var e = G.enemies[i]; if (!alive(e) || e.gmFinBy) continue;
        var d = flatDist(e.pos, at); if (d > radius + e.radius || e.y > 2) continue;
        var crush = d < 1.25 + e.radius;
        if (crush) crushed.push(e);
        var f = 1 - clamp(d / (radius + e.radius), 0, 1) * 0.55;
        var dir = T2.set(e.pos.x - at.x, 0, e.pos.z - at.z); if (dir.lengthSq() < 1e-4) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5); dir.normalize();
        G.hurt(e, Math.round(dmg * f + (crush ? 38 : 0)), dir.clone(), (crush ? 6 : 12) * power * f, { source: 'vixen', stagger: 1.1, up: crush ? 6 : 3 + 1.6 * power, heavy: true, color: COL.hot });
        if (e.state !== 'dead' && e.def.kind !== 'falcon') e.gmGuardT = 3.2;
      }
      for (var j = 0; j < G.proj.list.length; j++) { var pr = G.proj.list[j]; if (pr.active && pr.team === 'enemy' && flatDist(pr.pos, at) < radius) { pr.active = false; pr.mesh.visible = false; } }
      // FX
      G.trans.ring(at, COL.pink, 0.4, radius, 0.45);
      G.trans.ring(at, COL.white, 0.3, radius * 0.7, 0.3);
      G.trans.ring(at, COL.red, 0.2, radius * 1.15, 0.6, 0.6);
      G.trans.flash(T2.copy(at).setY(0.4), COL.hot, 0.3, 1 + 0.5 * power, 0.16);
      G.particles.burst(T2.copy(at).setY(0.2), Math.round(30 + 20 * power), PC.dust, 8 * power, 0.3, 0.8, -12, 1.2);
      G.particles.burst(T2.copy(at).setY(0.3), Math.round(16 + 10 * power), PC.pink, 7 * power, 0.22, 0.45, -6, 0.8);
      (V.gmWheelBones || []).forEach(function (w) { w.bone.getWorldPosition(T3); G.particles.burst(T3, 10, PC.red, 6, 0.2, 0.35, -9, 0.6); });
      crackBurst(at, radius);
      G.shake(0.3 + 0.22 * power); G.hitstop = Math.max(G.hitstop, 0.04 + 0.03 * power); G.gmFov = (G.gmFov || 0) + 4 + 2 * power;
      V.squash = 1; S.wheelS = 0.8; wheelScale(0.8);
      boom(power > 1.4);
      if (!crushed.length) G.dmg.spawn(T2.copy(at).setY(2.6), power > 1.6 ? 'MEGA POUND' : 'GROUND POUND', 'big');
      if (crushed.length) {
        S.stats.crushes++;
        S.chain = Math.min(S.chain + 1, 4); S.chainT = 1.4;
        V.vy = 10; V.grounded = false; V.y = 0.01;
        G.dmg.spawn(T2.copy(at).setY(2.8), S.chain > 1 ? 'WHEEL CRUSH x' + S.chain : 'WHEEL CRUSH', 'big');
        G.trans.ring(at, COL.gold, 0.3, 2.4, 0.35);
      } else { S.chain = 0; S.poundCd = 0.25; }
    }

    // ---------------------------------------------------------------- 4a. VIXEN — DEAD AIR (Resonator Muzzle)
    function startDeadAir(e) {
      if (S.fin || !e) return false;
      S.pound = null; wheelScale(1); S.wheelS = 1;
      freezeEnemy(e, 'vixen');
      (G.allies || []).forEach(function (A) {      // allies working on this target back off
        var w = A.sig; if (!w || w.target !== e) return;
        if (A.key === 'brianna') { w.phase = 'away'; w.pt = 0; }
        else { if (w.snd && w.snd.stop) w.snd.stop(); A.sig = null; A.spin = 0.6; }
        A.gmFinisher = false;
      });
      var a0 = Math.atan2(V.pos.x - e.pos.x, V.pos.z - e.pos.z);
      // orbit the way she's already rolling (a = angle around the target, increasing a moves along (cos a, -sin a))
      var side = Math.sin(V.heading) * Math.cos(a0) - Math.cos(V.heading) * Math.sin(a0) >= 0 ? 1 : -1;
      S.fin = { e: e, t: 0, phase: 'orbit', a0: a0, a: a0, sgn: side, base: e.pos.clone(), lift: 0, nextRing: 0, nextFx: 0, endA: 0, camA: a0 + side * 0.9 };
      G.p.invuln = 99; if (G.sk) G.sk.reset(); V.vel.set(0, 0, 0); V.vy = 0; V.y = 0; V.grounded = true;
      G.worldScale = 0.12;
      letterbox(true); showHint(null);
      G.gmCallout('VIXEN — DEAD AIR', 'RESONATOR MUZZLE · FINISHER', '#ff1fcf', 3.6);
      snd(function () { PA.tether(); PA.tone('sawtooth', 90, 340, 1.1, 0.18); });
      resRings.forEach(function (r) { r.mesh.visible = false; r.mesh.material.opacity = 0; r.mesh.scale.setScalar(2.4); r.ang = Math.random() * TAU; });
      S.stats.deadAir++;
      return true;
    }
    function finPlayer(dt) {           // Vixen during DEAD AIR (called inside the game's update)
      var f = S.fin; if (!f) return;
      V.stunT = 0; G.p.atkT = 0;
      G.aimRing.visible = false; G.slingLine.visible = false;
    }
    function finTick(rdt) {            // real-time timeline
      var f = S.fin, e = f.e; f.t += rdt;
      var c = f.base, R = 3.1;
      if (f.phase === 'orbit') {
        var k = clamp(f.t / 1.05, 0, 1), rr = R - 0.7 * k;
        f.a = f.a0 + f.sgn * k * TAU * 1.1;
        var x = c.x + Math.sin(f.a) * rr, z = c.z + Math.cos(f.a) * rr;
        x = clamp(x, XAf() + 0.6, NAf() - 0.6);
        var px = V.pos.x, pz = V.pos.z;
        V.pos.set(x, 0, z); V.y = 0;
        V.vel.set((x - px) / Math.max(rdt, 1e-3), 0, (z - pz) / Math.max(rdt, 1e-3));
        V.heading = Math.atan2(f.sgn * Math.cos(f.a), -f.sgn * Math.sin(f.a)) - f.sgn * 0.35;
        G.p.turn = f.sgn * 5; V.anim.setBase(f.sgn > 0 ? 'Locomotion_TurnL' : 'Locomotion_TurnR', 1.5);
        wheelSpin(rdt * 30);
        for (var i = 0; i < 2; i++) G.particles.emit(T1.set(x + (Math.random() - 0.5) * 0.6, 0.1, z + (Math.random() - 0.5) * 0.6), T2.set((Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2), i ? PC.pink : PC.red, 0.16, 0.4, -6, 1);
        // rings appear one by one and lock on
        resRings.forEach(function (r, i2) {
          var ti = 0.08 + i2 * 0.11;
          if (f.t >= ti) { r.mesh.visible = true; var q = ease((f.t - ti) / 0.28); r.mesh.material.opacity = 0.9 * q; r.mesh.scale.setScalar(2.4 - 1.5 * q); if (!r.dinged && q > 0.6) { r.dinged = true; snd(function () { PA.tone('sine', 900 + i2 * 120, 1400 + i2 * 140, 0.12, 0.12); }); } }
        });
        f.camA += rdt * 0.75 * f.sgn;
        shot(keepOnDock(T1.set(c.x + Math.sin(f.camA) * 7.8, 2.3, c.z + Math.cos(f.camA) * 7.8)), T2.set(c.x, 1.1, c.z), 58, f.t < rdt * 1.5, 5);
        if (f.t >= 1.05) {
          f.phase = 'lift'; f.t = 0; f.endA = f.a;
          V.anim.once('Slingshot_Charge', 0.6);
          snd(function () { PA.tone('sawtooth', 160, 700, 0.55, 0.2); PA.noise(0.55, 0.3, 600, 1, 'bandpass', 0, 3000); });
        }
      } else if (f.phase === 'lift') {
        var q2 = ease(f.t / 0.5);
        // glide to a spot 2.2 m in front of the target and face it
        T3.set(c.x + Math.sin(f.endA) * 2.2, 0, c.z + Math.cos(f.endA) * 2.2); T3.x = clamp(T3.x, XAf() + 0.6, NAf() - 0.6);
        V.pos.lerp(T3, Math.min(1, rdt * 10)); V.vel.multiplyScalar(0.8);
        V.heading = Math.atan2(c.x - V.pos.x, c.z - V.pos.z); G.p.turn = 0; V.anim.setBase('Brake', 1);
        f.lift = 1.4 * q2;
        resRings.forEach(function (r) { r.mesh.scale.setScalar(0.9 - 0.28 * q2); });
        // charge at the muzzle
        headPos(V, T1);
        for (var j = 0; j < 4; j++) { var a = Math.random() * TAU, d = 0.9 + Math.random() * 0.6; G.particles.emit(T2.set(T1.x + Math.cos(a) * d, T1.y + (Math.random() - 0.5) * d, T1.z + Math.sin(a) * d), T3.set(-Math.cos(a) * d * 4, 0, -Math.sin(a) * d * 4), j % 2 ? PC.cyan : PC.pink, 0.14, 0.22); }
        var fwd = dirOf(V.heading, T2), rgt = T3.set(-fwd.z, 0, fwd.x);
        shot(keepOnDock(T4.copy(V.pos).addScaledVector(fwd, -2.6).addScaledVector(rgt, 1.15).setY(1.75)), T1.set(c.x, 1.0 + f.lift * 0.8, c.z), 52, f.t < rdt * 1.5, 6);
        if (f.t >= 0.5) {
          f.phase = 'scream'; f.t = 0; V.anim.once('Slingshot_Release', 0.75);
          muzzleScream(1.25); snd(function () { PA.scream(); });
          G.shake(0.4);
        }
      } else if (f.phase === 'scream') {
        headPos(V, T1); chest(e, T2);
        var dir = T3.copy(T2).sub(T1).normalize();
        G.beam.set(T1, T2, 3 + Math.sin(f.t * 70) * 1.5);
        if (f.t >= f.nextFx) {
          f.nextFx = f.t + 0.05;
          var along = Math.random();
          G.trans.vring(T4.copy(T1).lerp(T2, along), dir, Math.random() < 0.5 ? COL.pink : COL.white, 0.2, 0.7 + along * 1.4, 0.2);
          if (Math.random() < 0.4) G.trans.cone(T1, Math.atan2(dir.x, dir.z), T1.distanceTo(T2) + 1.5, 0.28, COL.hot, 0.18);
          e.flash(COL.white, 0.04);
        }
        for (var k2 = 0; k2 < 4; k2++) G.particles.emit(T1, T4.copy(dir).multiplyScalar(26 + Math.random() * 10).add(T2.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3)), k2 % 2 ? PC.white : PC.pink, 0.16, 0.18);
        G.trauma = Math.min(1, G.trauma + rdt * 2.2);
        var mid = T4.copy(V.pos).lerp(c, 0.5), fw = dirOf(V.heading, T2), sideS = sideFor(mid, fw, 3.2);
        shot(keepOnDock(T1.copy(mid).add(T3.set(-fw.z * 3.9 * sideS, 0, fw.x * 3.9 * sideS)).addScaledVector(fw, -0.6).setY(1.0 + f.t * 0.3)), T2.copy(mid).addScaledVector(fw, 0.4).setY(1.75), 56 - f.t * 10, f.t < rdt * 1.5, 7);
        if (f.t >= 0.7) {
          f.phase = 'dead'; f.t = 0; G.beam.hide();
          masterCut(true);
          white.style.transition = 'opacity .06s'; white.style.opacity = '0.93';
          G.hitstop = 0.5; e.flash(COL.white, 0.6);
        }
      } else if (f.phase === 'dead') {
        if (f.t >= 0.48) {
          f.phase = 'shatter'; f.t = 0;
          masterCut(false);
          white.style.transition = 'opacity .35s'; white.style.opacity = '0';
          G.worldScale = 1; G.hitstop = 0;
          chest(e, T1);
          boom(true); snd(function () { PA.tone('sine', 60, 22, 1.2, 1); PA.noise(1.1, 0.9, 1800, 0.5, 'bandpass', 0, 120); });
          shatterBurst(T1, COL.pink, COL.cyan, 34, 1.6);
          G.trans.ring(c, COL.pink, 0.5, 9, 0.6); G.trans.ring(c, COL.white, 0.4, 6.5, 0.45); G.trans.ring(c, COL.cyan, 0.3, 11, 0.8, 0.5);
          resRings.forEach(function (r) { r.blow = true; });
          var dying = e; e.gmFinBy = null;
          G.hurt(dying, 9999, dirOf(V.heading, new V3()), 22, { source: 'vixen', stagger: 1, up: 9, heavy: true, color: COL.white, gmFin: true });
          if (dying.def.kind !== 'falcon') dying.cm.root.visible = false;
          for (var n = 0; n < G.enemies.length; n++) {
            var o = G.enemies[n]; if (o === dying || !alive(o) || o.gmFinBy) continue;
            var dd = flatDist(o.pos, c); if (dd > 8.5) continue;
            G.hurt(o, Math.round(34 * (1 - dd / 12)), T2.set(o.pos.x - c.x, 0, o.pos.z - c.z).normalize().clone(), 18, { source: 'vixen', stagger: 1.4, up: 5, heavy: true, color: COL.white });
            if (o.state !== 'dead' && o.def.kind !== 'falcon') o.gmGuardT = 3.2;
          }
          G.shake(0.9); G.dmg.spawn(T1.setY(3), 'DEAD AIR', 'big');
          V.anim.once('Taunt', 1.0);
        }
      } else if (f.phase === 'shatter') {
        var fw2 = dirOf(V.heading, T2);
        shot(keepOnDock(T1.copy(V.pos).addScaledVector(fw2, -6.5).setY(3.4)), T3.copy(c).setY(1), 66, f.t < rdt * 1.5, 3);
        if (f.t >= 0.95) endDeadAir();
      }
      // rings + target pose
      resRings.forEach(function (r) {
        if (!r.mesh.visible) return;
        r.ang += rdt * r.spin * (f.phase === 'dead' ? 0 : 1);
        r.mesh.position.set(c.x, (e.y || 0) + 1.05, c.z);
        r.mesh.quaternion.setFromAxisAngle(r.axis, r.ang);
        if (r.blow) { r.mesh.scale.multiplyScalar(1 + rdt * 9); r.mesh.material.opacity = Math.max(0, r.mesh.material.opacity - rdt * 2.4); if (r.mesh.material.opacity <= 0) { r.mesh.visible = false; r.blow = false; r.dinged = false; } }
      });
    }
    function finEnemy(e, dt) {         // the target during DEAD AIR (called inside the game's update)
      var f = S.fin; if (!f || f.e !== e) { e.gmFinBy = null; return; }
      e.vel.set(0, 0, 0); e.stateT = 99;
      e.pos.copy(f.base);
      var want = f.phase === 'orbit' ? 0 : f.lift;
      e.y += (want - e.y) * Math.min(1, S.rdt * 8); e.vy = 0; e.grounded = e.y <= 0.001;
      e.heading = Math.atan2(V.pos.x - e.pos.x, V.pos.z - e.pos.z);
      e.cm.pivot.rotation.x = f.phase === 'orbit' ? 0 : -0.35 * clamp(f.lift, 0, 1);
      if (f.phase === 'scream') { e.pos.x += (Math.random() - 0.5) * 0.12; e.pos.z += (Math.random() - 0.5) * 0.12; e.squash = 0.5; }
    }
    function endDeadAir() {
      var f = S.fin; S.fin = null;
      if (f && f.e && f.e.gmFinBy === 'vixen') f.e.gmFinBy = null;
      G.p.invuln = 0.6; G.worldScale = 1; G.beam.hide(); letterbox(false); S.cam = null;
      V.vel.set(0, 0, 0); V.y = 0; V.vy = 0; V.grounded = true; if (G.sk) G.sk.reset();
      G.aimRing.visible = true; masterCut(false); white.style.opacity = '0';
      resRings.forEach(function (r) { if (!r.blow) { r.mesh.visible = false; r.dinged = false; } });
    }

    // ---------------------------------------------------------------- 4b. KAILEE — SLIP AND SLIDE
    G.updateKailee = function (dt) {
      if (S.kfin) { kfinTick(dt); return; }
      O.updateKailee.call(this, dt);
      S.kCd -= dt;
      if (S.kCd > 0 || S.fin || this.k.downed || this.k.recoverT > 0 || this.sling.phase !== 'none' || this.pinnedBy(K)) return;
      var e = nearestFinishable(K.pos, 8.5, true);
      if (e && flatDist(e.pos, V.pos) < 18) startSlip(e);
    };
    function startSlip(e) {
      freezeEnemy(e, 'kailee');
      S.kfin = { e: e, t: 0, phase: 'dash', dir: new V3(), start: new V3(), cut: false, ey: 0, evy: 0 };
      S.kCd = 7;
      G.gmCallout('KAILEE — SLIP AND SLIDE', 'THERMAL BLADES · FINISHER', '#3aa0ff', 2.2);
      G.gmCamFocus(e.pos, 1.3, -4);
      snd(function () { PA.blade(); });
      S.stats.slip++;
    }
    function kfinTick(dt) {
      var s = S.kfin, e = s.e; s.t += dt;
      var hl = K.cm.bones.hand_l, hr = K.cm.bones.hand_r;
      var blades = function (n) { [hl, hr].forEach(function (b) { if (!b) return; b.getWorldPosition(T1); for (var i = 0; i < n; i++) G.particles.emit(T1, T2.set((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2), i % 2 ? PC.blueL : PC.blue, 0.16, 0.25, 1); }); };
      if (s.phase === 'dash') {
        s.dir.set(e.pos.x - K.pos.x, 0, e.pos.z - K.pos.z); var d = s.dir.length() || 1; s.dir.multiplyScalar(1 / d);
        var step = Math.min(d - 1.6, 22 * dt);
        if (step > 0) K.pos.addScaledVector(s.dir, step);
        K.vel.copy(s.dir).multiplyScalar(22); K.heading = Math.atan2(s.dir.x, s.dir.z); K.anim.setBase('Locomotion_Fwd', 1.8);
        blades(2);
        if (d <= 1.75 || s.t > 0.5) { s.phase = 'slide'; s.t = 0; s.start.copy(K.pos); snd(function () { PA.whiff(); }); K.anim.setBase('Brake', 1); }
      } else if (s.phase === 'slide') {
        var u = ease(s.t / 0.34);
        K.pos.copy(s.start).addScaledVector(s.dir, 4 * u); K.pos.x = clamp(K.pos.x, XAf() + 0.6, NAf() - 0.8);
        K.vel.copy(s.dir).multiplyScalar(14 * (1 - u));
        K.cm.pivot.rotation.x += (-1.05 - K.cm.pivot.rotation.x) * Math.min(1, dt * 22); K.cm.pivot.position.y = -0.18;
        blades(3);
        G.particles.emit(T1.copy(K.pos).setY(0.05), T2.set((Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2), PC.white, 0.12, 0.3, -6, 1);
        if (!s.cut && s.t > 0.12) {
          s.cut = true; s.evy = 7.5; e.flash(COL.blue, 0.2);
          chest(e, T1); slash(T1, Math.PI / 4, COL.blue); slash(T1, -Math.PI / 4, COL.blueL);
          G.particles.burst(T1, 24, PC.blueL, 7, 0.2, 0.35, -6, 0.8);
          G.hitstop = Math.max(G.hitstop, 0.05); G.shake(0.25);
          K.anim.once('Check_R', 0.35); K.punchL = K.punchR = 1.4;
          snd(function () { PA.blade(); PA.tone('sawtooth', 1600, 260, 0.2, 0.35); PA.noise(0.16, 0.6, 3200, 1.5); });
        }
        if (s.t >= 0.34) { s.phase = 'rise'; s.t = 0; }
      } else if (s.phase === 'rise') {
        K.cm.pivot.rotation.x *= Math.max(0, 1 - dt * 12); K.cm.pivot.position.y *= Math.max(0, 1 - dt * 12);
        K.vel.multiplyScalar(0.8); K.heading = Math.atan2(e.pos.x - K.pos.x, e.pos.z - K.pos.z); K.anim.setBase('Idle_Skate', 1);
        if (s.t >= 0.42 && e.state !== 'dead') {
          finishKill(e, 'kailee', COL.blue, COL.blueL);
          G.gmCallout('KAILEE — SLIP AND SLIDE', 'FINISHED', '#3aa0ff', 1.2);
        }
        if (s.t >= 0.6) { K.cm.pivot.rotation.x = 0; K.cm.pivot.position.y = 0; S.kfin = null; if (e.gmFinBy === 'kailee') e.gmFinBy = null; }
      }
      // Kailee stays out of the water
      K.pos.x = clamp(K.pos.x, XAf() + 0.6, NAf() - 0.8); K.y = 0; K.vy = 0; K.grounded = true;
    }
    function slipEnemy(e, dt) {
      var s = S.kfin; if (!s || s.e !== e) { e.gmFinBy = null; return; }
      e.vel.set(0, 0, 0); e.stateT = 99;
      if (s.cut) { s.evy -= 22 * dt; e.y = Math.max(0, e.y + s.evy * dt); e.heading += 14 * dt; e.cm.pivot.rotation.x = -0.6; }
    }

    // ---------------------------------------------------------------- 4c. BRIANNA + PAYTON finish with their specials
    G.gmAlliesUpdate = function (dt) {
      O.gmAlliesUpdate.call(this, dt);
      if (!this.allies || S.fin) return;
      for (var i = 0; i < this.allies.length; i++) {
        var A = this.allies[i]; if (A.downed || A.sig) continue;
        var pay = A.key === 'payton';
        if (A.sigCd > (pay ? 6 : 7)) continue;
        var e = nearestFinishable(A.a.pos, pay ? 15 : 10, true);
        if (!e || flatDist(e.pos, V.pos) > 22) continue;
        A.sigCd = 0; this.gmStartSig(A, e); A.gmFinisher = true; A.gmFinCalled = false;
        e.gmFinTarget = A.key; e.gmFinTargetT = this.time;
      }
    };
    G.gmBriannaSig = function (A, dt) {
      var sig = A.sig, before = sig ? sig.pows : 0;
      O.gmBriannaSig.call(this, A, dt);
      if (sig && sig.pows >= 3 && before < 3) {
        var g = sig.target;
        if (g && g.state !== 'dead' && !g.gmBoss && (finishable(g) || A.gmFinisher) && !g.gmFinBy) {
          finishKill(g, 'brianna', COL.green, 0x8dffcf);
          this.gmCallout('BRIANNA — CHEST BUSTER', 'FINISHER', '#2dff9e', 1.6); S.stats.chest++;
        }
        A.gmFinisher = false;
      }
    };
    G.gmPaytonSig = function (A, dt) {
      O.gmPaytonSig.call(this, A, dt);
      var w = A.sig; if (!w || w.t <= w.spin) return;
      var fx = Math.sin(A.a.heading), fz = Math.cos(A.a.heading);
      for (var i = 0; i < this.enemies.length; i++) {
        var e = this.enemies[i]; if (e.gmBoss || !finishable(e) || e.gmFinBy) continue;
        var dx = e.pos.x - A.a.pos.x, dz = e.pos.z - A.a.pos.z, d = Math.hypot(dx, dz);
        if (d > 16 || (dx * fx + dz * fz) / Math.max(d, 0.1) < 0.72) continue;
        finishKill(e, 'payton', COL.purple, 0xffe070);
        if (!A.gmFinCalled) { A.gmFinCalled = true; this.gmCallout('PAYTON — AREA CLEAR', 'FINISHER', '#c08bff', 1.4); S.stats.area++; }
      }
    };

    // ---------------------------------------------------------------- shared: enemy + damage hooks
    G.updateEnemy = function (e, dt) {
      if (e.gmGuardT > 0) e.gmGuardT = Math.max(0, e.gmGuardT - dt);
      if (e.gmFinBy === 'vixen') { finEnemy(e, dt); return; }
      if (e.gmFinBy === 'kailee') { slipEnemy(e, dt); return; }
      O.updateEnemy.call(this, e, dt);
    };
    G.hurt = function (A, P, D, w, g) {
      if (A && A.gmFinBy && !(g && g.gmFin)) return;          // a finisher's target can't be stolen
      if (A && A.gmBoss && g && (g.source === 'kailee' || g.source === 'brianna' || g.source === 'payton')) P = Math.min(P * 0.3, Math.max(0, A.hp - 1));   // the girls help, Vixen wins it
      var r = O.hurt.call(this, A, P, D, w, g);
      if (A && A.def && A.state !== 'dead' && A.def.kind !== 'falcon' && g && (g.heavy || g.source === 'sling')) A.gmGuardT = 3.2;
      return r;
    };

    // ---------------------------------------------------------------- 3. SHATTER-SLINGSHOT cinematic
    G.tryShatter = function (force) {
      if (S.fin || S.sl) return false;
      var ok = O.tryShatter.call(this, force);
      if (ok) startSling();
      return ok;
    };
    function startSling() {
      S.pound = null; wheelScale(1); S.wheelS = 1;
      S.sl = { stage: 'aim', t: 0, mult: 1, judged: false, push: 0, speed: 36, pushT: 0, nextRing: 0, hitOnce: false, blastFired: false, side: 1 };
      var sl = G.sling; S.sl.side = sideFor(V.pos, sl.dir, 3.4);
      G.worldScale = 1; if (G.sk) G.sk.reset();
      G.hud.banner.style.opacity = '0'; G.lastBannerT = 0;
      letterbox(true);
      ring.classList.add('on'); zone.classList.add('on'); S.tapped = false;
      ringL.textContent = isTouch ? 'TAP ANYWHERE WHEN PINK HITS GOLD' : 'PRESS E WHEN PINK HITS GOLD';
      ringR.textContent = ''; ringR.classList.remove('pop');
      snd(function () { PA.tone('sine', 70, 45, 0.9, 0.6); PA.noise(0.9, 0.25, 300, 0.8, 'lowpass', 0, 120); });
    }
    function judge(t) {
      var s = S.sl, sc = 2.6 - 2.0 * clamp(t / 0.9, 0, 1), off = Math.abs(sc - 1);
      if (off < 0.14) { s.mult = 1.6; ringResult('PERFECT SCREAM x1.6', '#ffc23a'); S.stats.perfect++; G.shake(0.3); }
      else if (off < 0.38) { s.mult = 1.25; ringResult('GOOD SCREAM x1.25', '#ff6ae6'); }
      else { s.mult = 1; ringResult(t < 0.7 ? 'EARLY' : 'LATE', '#ffffff'); }
      s.judged = true;
      startBlast();
    }
    function startBlast() {
      var s = S.sl; s.stage = 'blast'; s.t = 0;
      ringP.style.opacity = '0';
      setTimeout(function () { ring.classList.remove('on'); ringP.style.opacity = '1'; }, 650);
      muzzleScream(1.15);
      V.anim.once('Slingshot_Release', 0.6);
    }
    function slingTick(rdt) {          // real-time part: the aim and blast cuts
      var s = S.sl, sl = G.sling, dir = sl.dir, side = s.side;
      var rx = -dir.z * side, rz = dir.x * side;
      if (s.stage === 'aim') {
        s.t += rdt;
        var sc = 2.6 - 2.0 * clamp(s.t / 0.9, 0, 1);
        ringP.style.transform = 'translate(-50%,-50%) scale(' + sc.toFixed(3) + ')';
        ringP.style.borderColor = Math.abs(sc - 1) < 0.14 ? '#ffffff' : '#ff1fcf';
        // Kailee locks onto the tether in front of Vixen
        T1.copy(V.pos).addScaledVector(dir, 1.3);
        K.pos.lerp(T1, Math.min(1, rdt * 9)); K.y += (0.9 - K.y) * Math.min(1, rdt * 9); K.heading = Math.atan2(dir.x, dir.z);
        headPos(V, T2); chest(K, T3);
        G.beam.set(T2, T3, 1 + Math.sin(performance.now() * 0.06) * 0.5);
        var mid = T4.copy(V.pos).lerp(K.pos, 0.5);
        // low 3/4 shot from beside and just behind Vixen: both of them plus the lane ahead
        shot(keepOnDock(T1.set(V.pos.x + rx * 2.8 - dir.x * 1.5, 1.35, V.pos.z + rz * 2.8 - dir.z * 1.5)), T2.copy(mid).addScaledVector(dir, 1.6).setY(1.2), 52, s.t < rdt * 1.5, 10);
        S.ts = 0.12;
        if (!s.judged && s.t >= 1.15) { s.mult = 1; ringResult('SCREAM', '#ffffff'); s.judged = true; startBlast(); }
      } else if (s.stage === 'blast') {
        s.t += rdt; S.ts = 0.3;
        headPos(V, T2); chest(K, T3);
        T1.copy(V.pos).addScaledVector(dir, 1.3 + s.t * 1.2); K.pos.lerp(T1, Math.min(1, rdt * 12));
        shot(keepOnDock(T1.copy(V.pos).addScaledVector(dir, -2.3).add(T4.set(rx * 0.95, 0, rz * 0.95)).setY(1.6)), T4.copy(K.pos).addScaledVector(dir, 2.5).setY(1.05), 56, s.t < rdt * 1.5, 12);
        if (s.t >= s.nextRing) {
          s.nextRing = s.t + 0.045;
          var along = Math.random();
          G.trans.vring(T1.copy(T2).lerp(T3, along), T4.copy(T3).sub(T2).normalize(), along < 0.5 ? COL.pink : COL.white, 0.2, 0.6 + along * 1.4, 0.18);
          for (var i = 0; i < 4; i++) G.particles.emit(T2, T4.copy(T3).sub(T2).normalize().multiplyScalar(18 + Math.random() * 8).add(T1.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), i % 2 ? PC.white : PC.pink, 0.16, 0.2);
          K.flash(COL.white, 0.05);
        }
        G.trauma = Math.min(1, G.trauma + rdt * 2);
        if (s.t >= 0.36) launchKailee();
      }
    }
    function launchKailee() {
      var s = S.sl, sl = G.sling, D2 = sl.dir, k = K;
      s.stage = 'launch'; s.t = 0; s.speed = 36 * s.mult; s.push = 0; S.ts = 1; G.beam.hide();
      sl.phase = 'launch'; sl.t = 0; sl.dist = 0; sl.hit.clear(); sl.firstHit = false;
      snd(function () { PA.slingshotLaunch(); });
      headPos(V, T1);
      G.trans.flash(T1, 0xff4290, 0.2, 1.3, 0.2); G.trans.ring(V.pos, COL.pink, 0.5, 4.5, 0.5); G.shake(0.7);
      G.trans.vring(T1, D2, COL.pink, 0.3, 2.2, 0.35); G.trans.vring(T2.copy(T1).addScaledVector(D2, 2.5), D2, COL.white, 0.2, 1.5, 0.3);
      G.trans.cone(T1, Math.atan2(D2.x, D2.z), 6, 0.22, 0xff4290, 0.3);
      G.fovKick = 12;
      if (k.anim.has('Check_R')) k.anim.once('Check_R', 0.8);
      k.punchL = k.punchR = 1.5; V.punchL = V.punchR = 1.2;
      showHint(isTouch ? 'HOLD ANYWHERE — SCREAM HER FASTER' : 'HOLD E — SCREAM HER FASTER');
    }
    G.updateSling = function (P) {      // game-time part: flight and landing
      var s = S.sl, sl = this.sling;
      if (!s) { if (sl.phase === 'none') this.beam.hide(); else O.updateSling.call(this, P); return; }
      if (s.stage === 'aim' || s.stage === 'blast') return;
      var k = K, dir = sl.dir;
      if (s.stage === 'launch') {
        s.t += P;
        var hold = this.input.down('KeyE', 'KeyL') || S.touchHold;
        var maxSp = 36 * s.mult + 34;
        if (hold) {
          s.pushT += P; s.speed = Math.min(maxSp, s.speed + 46 * P);
          if (performance.now() / 1000 - S.lastPushSnd > 0.9) { S.lastPushSnd = performance.now() / 1000; muzzleScream(0.8); snd(function () { PA.tone('sawtooth', 260, 720, 0.4, 0.14); }); }
          if (s.t >= s.nextRing) {
            s.nextRing = s.t + 0.05;
            T1.copy(k.pos).addScaledVector(dir, -0.7).setY(k.y + 0.9);
            this.trans.vring(T1, dir, Math.random() < 0.5 ? COL.pink : COL.white, 0.25, 0.9 + Math.random() * 0.5, 0.2);
            if (Math.random() < 0.3) this.trans.cone(T2.copy(T1).addScaledVector(dir, -2.5), Math.atan2(dir.x, dir.z), 3, 0.3, COL.hot, 0.14);
          }
        }
        var g = s.speed * P;
        k.pos.addScaledVector(dir, g); sl.dist += g;
        var maxDist = 27 + Math.min(15, s.pushT * 16);
        k.y = 0.9 + Math.sin(Math.min(1, sl.dist / maxDist) * Math.PI) * 0.8;
        k.heading = Math.atan2(dir.x, dir.z); k.cm.pivot.rotation.x = 0.9;
        for (var i = 0; i < 4; i++) this.particles.emit(T1.copy(k.pos).setY(k.y + 0.8 + Math.random() * 0.6), T2.set((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3).addScaledVector(dir, -6), i % 2 ? X.qA.org : X.qA.mag, 0.35, 0.45, 1);
        var hitMul = s.mult * (s.speed / 36);
        for (var n = 0; n < this.enemies.length; n++) {
          var e = this.enemies[n];
          if (e.state === 'dead' || e.gmFinBy || sl.hit.has(e) || flatDist(e.pos, k.pos) >= 2.4 + e.radius) continue;
          sl.hit.add(e);
          var kd = T1.set(e.pos.x - k.pos.x, 0, e.pos.z - k.pos.z).normalize().multiplyScalar(0.5).add(dir).normalize();
          this.hurt(e, Math.round((e.def.kind === 'falcon' ? 150 : 95) * hitMul), kd.clone(), 24 * Math.min(1.8, hitMul), { source: 'sling', stagger: 1.5, up: 7, heavy: true, color: 16736480 });
          chest(e, T2); this.particles.burst(T2, 20, PC.white, 9, 0.24, 0.4, -8, 0.8); this.trans.ring(e.pos, COL.pink, 0.3, 3, 0.35);
          if (e.state === 'dead') { shatterBurst(T2, COL.pink, COL.hot, 12, 1); }
          this.shake(0.35);
          if (!sl.firstHit) { sl.firstHit = true; this.hitstop = 0.09; S.microSlow = 0.16; snd(function () { PA.impact(); }); this.dmg.spawn(T2.setY(e.y + 2.8), hitMul > 1.05 ? 'SHATTER x' + hitMul.toFixed(1) : 'SHATTER', 'big'); }
        }
        var wall = this.world.colliders.some(function (q) { return q.active && k.pos.x > q.minX - 0.4 && k.pos.x < q.maxX + 0.4 && k.pos.z > q.minZ - 0.4 && k.pos.z < q.maxZ + 0.4 && q.h > 1; });
        k.pos.x = clamp(k.pos.x, XAf() + 0.6, NAf() - 0.6);
        // tracking shot alongside her
        var side = s.side, rx = -dir.z * side, rz = dir.x * side;
        shot(keepOnDock(T1.copy(k.pos).addScaledVector(dir, -1.6).add(T2.set(rx * 4.2, 0, rz * 4.2)).setY(1.7)), T3.copy(k.pos).addScaledVector(dir, 2.6).setY(0.95), 62 + (s.speed - 36) * 0.3, s.t < P * 1.5, 16);
        if (sl.dist > maxDist || wall) {
          if (wall) k.pos.addScaledVector(dir, -0.8);
          sl.phase = 'land'; s.stage = 'land'; s.t = 0; k.y = 0; k.vel.copy(dir).multiplyScalar(5);
          showHint(null);
          var lp = Math.min(1.8, hitMul);
          snd(function () { PA.impact(); }); this.shake(0.5 * lp);
          this.trans.ring(k.pos, 16747051, 0.5, 5 * lp, 0.5); this.trans.ring(k.pos, COL.pink, 0.3, 4 * lp, 0.4);
          this.particles.burst(T1.copy(k.pos).setY(0.3), 30, X.qA.org, 9, 0.25, 0.5, -8, 0.8);
          this.trans.flash(T1.copy(k.pos).setY(0.8), 16747051, 0.4, 3.5, 0.3);
          for (var m = 0; m < this.enemies.length; m++) {
            var o = this.enemies[m]; if (o.state === 'dead' || o.gmFinBy) continue;
            var ox = o.pos.x - k.pos.x, oz = o.pos.z - k.pos.z;
            if (Math.hypot(ox, oz) < 4.5 * Math.min(1.4, lp)) this.hurt(o, Math.round(35 * lp), T2.set(ox, 0, oz).normalize().clone(), 14, { source: 'sling', stagger: 1, up: 5, heavy: true });
          }
        }
        return;
      }
      if (s.stage === 'land') {
        s.t += P;
        k.cm.pivot.rotation.x *= 0.85; k.vel.multiplyScalar(0.9); k.pos.addScaledVector(k.vel, P); this.fovKick *= 0.9;
        var bk = dirOf(this.camYaw, T2);
        shot(keepOnDock(T1.copy(V.pos).addScaledVector(bk, -8.5).setY(3.8)), T3.copy(V.pos).addScaledVector(bk, 4.5).setY(1), 64, false, 3);
        if (s.t > 0.55) endSling();
      }
    };
    function endSling() {
      var sl = G.sling; sl.phase = 'none'; K.cm.pivot.rotation.x = 0; G.fovKick = 0;
      S.sl = null; S.cam = null; S.ts = 1; G.worldScale = 1; letterbox(false); showHint(null);
      ring.classList.remove('on'); zone.classList.remove('on'); S.touchHold = false; G.beam.hide();
    }

    // ---------------------------------------------------------------- reset / cleanup
    function cleanup() {
      if (S.fin) { var f = S.fin; S.fin = null; if (f.e) f.e.gmFinBy = null; }
      if (S.kfin) { var k = S.kfin; S.kfin = null; if (k.e) k.e.gmFinBy = null; K.cm.pivot.rotation.x = 0; K.cm.pivot.position.y = 0; }
      S.sl = null; S.pound = null; S.cam = null; S.ts = 1; S.microSlow = 0; S.chain = 0;
      wheelScale(1); S.wheelS = 1;
      G.worldScale = 1; masterCut(false); letterbox(false); showHint(null);
      ring.classList.remove('on'); zone.classList.remove('on'); white.style.opacity = '0'; finLab.classList.remove('on');
      resRings.forEach(function (r) { r.mesh.visible = false; r.blow = false; r.dinged = false; });
      S.halos.forEach(function (h) { scene.remove(h); }); S.halos.clear();
      shards.forEach(function (s) { s.t = 0; s.mesh.visible = false; });
      if (btnFinish) btnFinish.classList.remove('ready');
    }
    G.clearDynamic = function () { cleanup(); return O.clearDynamic.apply(this, arguments); };

    // ---------------------------------------------------------------- per-frame driver
    var lastState = G.state;
    G.update = function (A) {
      if (this.state !== 'playing') {
        if (lastState === 'playing' && this.state !== 'paused') cleanup();
        if (S.silent) masterCut(false);
        if (white.style.opacity !== '0') { white.style.transition = 'none'; white.style.opacity = '0'; }   // never cover the pause menu
        lastState = this.state;
        return O.update.call(this, A);
      }
      if (lastState === 'paused' && S.fin && S.fin.phase === 'dead') { masterCut(true); white.style.opacity = '0.93'; }
      lastState = this.state;
      var rdt = Math.min(A, 1 / 30); S.rdt = rdt;
      var inp = this.input;

      // --- input layer (before the game reads it)
      if (!S.fin && !S.sl && this.sling.phase === 'none') {
        var air = !V.grounded || V.y > 0.05;
        if ((inp.hit('Space') && air) || inp.hit('KeyV', 'ControlLeft', 'ControlRight')) startPound();
        if (inp.hit('KeyF') && !this.pinnedBy(V)) {
          var t = vixenFinTarget();
          if (t) { inp.pressed.delete('KeyF'); startDeadAir(t); }
          else this.dmg.spawn(T1.copy(V.pos).setY(2.4), 'NO FINISH TARGET', 'k');
        }
        // input buffer: a press slightly early still comes out
        var p = this.p, canPunch = p.atkT <= 0 || (p.atkT < p.atkDur * 0.35 && p.atkHit);
        if (inp.hit('Mouse0', 'KeyJ') && !canPunch) S.buf.punch = 0.22;
        else if (S.buf.punch > 0) { S.buf.punch -= rdt; if (canPunch) { inp.press('KeyJ'); S.buf.punch = 0; } }
        if (inp.hit('Mouse2', 'KeyK') && p.coneCd > 0 && p.coneCd < 0.3) S.buf.cone = 0.3;
        else if (S.buf.cone > 0) { S.buf.cone -= rdt; if (p.coneCd <= 0) { inp.press('KeyK'); S.buf.cone = 0; } }
      }
      if (S.sl && S.sl.stage === 'aim' && !S.sl.judged) {
        if (S.tapped || inp.hit('KeyE', 'KeyL', 'KeyK', 'KeyJ', 'Space', 'Mouse0', 'Mouse2')) judge(S.sl.t);
      }
      S.tapped = false;

      // --- real-time cinematics
      S.ts = 1;
      if (S.fin) finTick(rdt);
      if (S.sl && (S.sl.stage === 'aim' || S.sl.stage === 'blast')) slingTick(rdt);
      if (S.microSlow > 0) { S.microSlow -= rdt; S.ts = Math.min(S.ts, 0.25); }

      O.update.call(this, A * S.ts);
      if (this.state !== 'playing') return;

      // --- after the game's frame: effects, halos, buttons, camera
      var gdt = rdt * S.ts;
      shardsTick(gdt); cracksTick(gdt); slashTick(gdt);
      postFrame(rdt);
    };

    function postFrame(rdt) {
      // halos over finishable enemies
      var seen = new Set();
      for (var i = 0; i < G.enemies.length; i++) {
        var e = G.enemies[i];
        if (!finishable(e)) { e.gmFinSince = 0; continue; }
        if (!e.gmFinSince) e.gmFinSince = G.time;
        if (claimed(e)) continue;
        var h = haloFor(e); seen.add(e); h.visible = true;
        h.position.set(e.pos.x, e.y + (e.cm.height || 1.8) + 0.45, e.pos.z);
        h.rotation.z += rdt * 4; h.scale.setScalar(1 + Math.sin(G.time * 10) * 0.12);
      }
      S.halos.forEach(function (h, e) { if (!seen.has(e)) { if (G.enemies.indexOf(e) < 0) { scene.remove(h); S.halos.delete(e); } else h.visible = false; } });
      // Vixen's finish prompt
      var t = (!S.fin && !S.sl && G.sling.phase === 'none') ? vixenFinTarget() : null;
      S.finTarget = t;
      if (t) {
        T1.set(t.pos.x, t.y + (t.cm.height || 1.8) + 0.85, t.pos.z).project(G.camera);
        if (T1.z < 1) { finLab.style.left = ((T1.x * 0.5 + 0.5) * window.innerWidth).toFixed(0) + 'px'; finLab.style.top = ((-T1.y * 0.5 + 0.5) * window.innerHeight).toFixed(0) + 'px'; finLab.classList.add('on'); }
        else finLab.classList.remove('on');
      } else finLab.classList.remove('on');
      if (btnFinish) btnFinish.classList.toggle('ready', !!t);
      // cinematic camera
      if (S.cam) {
        var c = G.camera, cam = S.cam;
        if (cam.cut) { cam.cur.copy(cam.pos); cam.curLook.copy(cam.look); cam.cut = false; }
        else { cam.cur.lerp(cam.pos, Math.min(1, rdt * cam.k)); cam.curLook.lerp(cam.look, Math.min(1, rdt * cam.k * 1.5)); }
        c.position.copy(cam.cur); c.rotation.z = 0; c.lookAt(cam.curLook);
        var tr = G.trauma * G.trauma;
        if (tr > 0) { c.position.x += (Math.random() - 0.5) * tr * 0.5; c.position.y += (Math.random() - 0.5) * tr * 0.5; c.rotation.z += (Math.random() - 0.5) * tr * 0.05; }
        if (Math.abs(c.fov - cam.fov) > 0.05) { c.fov += (cam.fov - c.fov) * Math.min(1, rdt * 8); c.updateProjectionMatrix(); }
      }
    }

    // ---------------------------------------------------------------- test hooks
    window.__gm2 = {
      S: S,
      pound: function () { return startPound(); },
      finTarget: function () { var t = vixenFinTarget(); return t ? { kind: t.def.kind, hp: t.hp, d: flatDist(t.pos, V.pos) } : null; },
      deadAir: function () { var t = vixenFinTarget(); return t ? startDeadAir(t) : false; },
      slip: function () { var e = G.enemies.find(function (q) { return finishable(q); }); if (!e) return false; startSlip(e); return true; },
      guardBreakAll: function () { G.enemies.forEach(function (e) { if (alive(e)) e.gmGuardT = 30; }); },
      setEasy: function (b) { S.easy = !!b; },
      judgeNow: function () { if (S.sl && S.sl.stage === 'aim' && !S.sl.judged) { judge(S.sl.t); return true; } return false; },
      info: function () {
        return { easy: S.easy, ts: S.ts, cam: !!S.cam, pound: S.pound && S.pound.phase, chain: S.chain, fin: S.fin && S.fin.phase, kfin: S.kfin && S.kfin.phase,
          sl: S.sl && { stage: S.sl.stage, t: +S.sl.t.toFixed(2), mult: S.sl.mult, speed: +S.sl.speed.toFixed(1) }, slingPhase: G.sling.phase, worldScale: G.worldScale,
          finTarget: !!S.finTarget, halos: S.halos.size, wheelS: S.wheelS || 1, vy: +V.y.toFixed(2), stats: S.stats };
      }
    };
    console.info('[gm-moves] installed: easy controls, ground pound, slingshot cinematic, finishers');
  }
})();
