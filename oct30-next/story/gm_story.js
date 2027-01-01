/* Generation Mayhem: Death Derby — STORY + 1-ON-1 FIGHTS (Dark Logic Studios, 2026-12-16)

   A mom comes out of retirement to tear up the Iron Rose Syndicate's Blood Contracts on her three girls.

   DOCKYARD
     Opening scene ......... Vixen's return; the three contracts and who holds them.
     Wave 2 ................ CINDER (holds Payton's contract)  -> 1-on-1 fight, then back to the arena.
     Wave 3 ................ SLICK  (holds Brianna's contract) -> 1-on-1 fight, then back to the arena.
     Wave 4 ................ FALCON (holds Kailee's contract)  -> boss fight. Win = Dockyard done, on to Hyperdrive.
   Before each fight you choose Vixen's answer. It changes the fight:
     COLD (+GUARD: take 20% less damage)   FURY (+POWER: hit 20% harder)   A MOTHER'S WORD (+METER: start half full)

   1-ON-1 CONTROLS
     Keyboard: A/D or arrows move (double-tap = dash), W/up jump, S/down crouch,
               U light punch, I heavy punch, J light kick, K heavy kick, L block (hold), H throw (or U+J), O special.
     Special:  O = Resonator Blast · forward+O = Chassis Slam · O in the air = Wheel Crush · down+O with a full meter = OVERDRIVE
               (keyboard also takes down, down-forward, forward + punch for the Blast)
     Highs miss a crouching fighter. Lows must be blocked crouching. Jump attacks must be blocked standing.
     Finish: when the enemy is beaten, "FINISH HIM / HER" — press SPECIAL up close for Vixen's DEAD AIR.

   Lines live in SCRIPT below, in the same shape as storyDialogue.ts (speakerId, speakerName, text, emotion).
   The model for Cinder and Slick is the Iron Rose Enforcer already in the game, until Misty's own files go in.  */
(function () {
  'use strict';
  function boot() {
    var ok = window.__gm && window.__gm.ready && window.__gmGame && window.__gmX && window.__gmGame.gm2 && window.__gmGame.gm3;
    if (!ok) { setTimeout(boot, 150); return; }
    try { install(window.__gmGame, window.__gmX); } catch (e) { console.error('[gm-story] install failed', e); }
  }
  boot();

  function install(G, X) {
    if (G.gm4) return;
    var V3 = X.V3, Quat = X.Quat, PA = X.PA, scene = G.scene, cam = G.camera, V = G.vixen;
    var S = G.gm4 = { mode: null, done: {}, stance: null, pendingIntro: false, noIntro: true, noDuels: true, busy: false, marked: {}, waveSeen: {} };
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function snd(f) { try { f(); } catch (e) {} }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    var COL = { vixen: '#ff2a4a', kailee: '#3aa0ff', brianna: '#1fbf7a', payton: '#b07cff', cinder: '#ff7a1f', slick: '#38e0c8', falcon: '#ffd36a', twist: '#ff1fcf', tangle: '#ff7a1f', radio: '#16d9ff', narr: '#ffffff' };
    var touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

    // ============================================================ page bits
    var css = document.createElement('style');
    css.textContent = [
      '#gm4{position:absolute;inset:0;z-index:26;pointer-events:none;font-family:Impact,"Arial Black",sans-serif;color:#fff}',
      '#gm4 .bars i{position:absolute;left:0;right:0;height:0;background:#000;transition:height .35s}#gm4 .bars i.t{top:0}#gm4 .bars i.b{bottom:0}',
      'body.gm4-story #gm4 .bars i{height:9vh}',
      'body.gm4-story #hud,body.gm4-duel #hud,body.gm4-story #touch,body.gm4-duel #touch,body.gm4-story #gmh,body.gm4-duel #gmh,body.gm4-story #tbtns,body.gm4-duel #tbtns,body.gm4-story #banner,body.gm4-duel #banner,body.gm4-story .gm2-fin,body.gm4-duel .gm2-fin,body.gm4-story #boss,body.gm4-duel #boss,body.gm4-story #gm-callout,body.gm4-duel #gm-callout{visibility:hidden!important}',
      '#gm4 .narr{position:absolute;inset:0;background:#000;display:none;align-items:center;justify-content:center;padding:8vw;text-align:center;pointer-events:auto}',
      '#gm4 .narr.on{display:flex}#gm4 .narr p{font:700 clamp(16px,3.4vmin,30px) Georgia,serif;letter-spacing:.04em;line-height:1.5;color:#f2e8ff;text-shadow:0 0 12px #ff1fcf55;max-width:820px}',
      '#gm4 .dlg{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(9vh + 8px);width:min(820px,94vw);background:linear-gradient(180deg,#0b0710ee,#140a18f2);border:1px solid #ff1fcf66;border-left:4px solid var(--c,#ff1fcf);padding:10px 14px 12px;display:none;pointer-events:auto;box-shadow:0 6px 30px #000a}',
      '#gm4 .dlg.on{display:block}#gm4 .dlg .nm{font-size:clamp(13px,2.6vmin,18px);letter-spacing:.18em;color:var(--c,#ff1fcf);text-shadow:0 0 8px #000}',
      '#gm4 .dlg .tx{font:600 clamp(14px,2.9vmin,21px)/1.38 "Segoe UI",Roboto,Arial,sans-serif;margin-top:4px;min-height:2.6em;color:#fff;letter-spacing:.01em}',
      '#gm4 .dlg .nx{position:absolute;right:12px;bottom:6px;font-size:11px;letter-spacing:.2em;color:#ff1fcf;animation:g4b 1s infinite}@keyframes g4b{50%{opacity:.2}}',
      '#gm4 .ch{display:flex;flex-direction:column;gap:7px;margin-top:8px}',
      '#gm4 .ch button{all:unset;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 12px;border:1px solid #ff1fcf88;background:#1b0d22;font:600 clamp(13px,2.6vmin,18px)/1.3 "Segoe UI",Roboto,Arial,sans-serif;color:#fff}',
      '#gm4 .ch button:hover,#gm4 .ch button:focus{background:#3a1240;border-color:#ff1fcf}',
      '#gm4 .ch button b{font:900 11px Impact,Arial Black,sans-serif;letter-spacing:.14em;padding:3px 7px;border-radius:2px;white-space:nowrap}',
      '#gm4 .skip{position:absolute;top:calc(9vh + 8px);right:10px;pointer-events:auto;font:900 12px Impact,Arial Black,sans-serif;letter-spacing:.2em;padding:6px 10px;background:#0009;border:1px solid #fff4;color:#fff;cursor:pointer;display:none}',
      'body.gm4-story #gm4 .skip{display:block}',
      '#gm4 .dh{position:absolute;left:0;right:0;top:0;display:none;padding:8px 12px 0}body.gm4-duel #gm4 .dh{display:block}',
      '#gm4 .dh .row{display:flex;align-items:flex-start;gap:10px}#gm4 .dh .side{flex:1;min-width:0}#gm4 .dh .side.r{text-align:right}',
      '#gm4 .dh .n{font-size:clamp(13px,2.6vmin,20px);letter-spacing:.14em;text-shadow:0 1px 0 #000,0 0 6px #000}',
      '#gm4 .dh .hp{height:clamp(10px,2.4vmin,18px);background:#2a0a12;border:2px solid #fff;margin-top:3px;position:relative;overflow:hidden;box-shadow:0 0 8px #000}',
      '#gm4 .dh .hp em,#gm4 .dh .hp s{position:absolute;top:0;bottom:0;display:block}#gm4 .dh .hp s{background:#fff8}#gm4 .dh .side.l .hp em,#gm4 .dh .side.l .hp s{right:auto;left:0}#gm4 .dh .side.r .hp em,#gm4 .dh .side.r .hp s{left:auto;right:0}',
      '#gm4 .dh .mt{height:6px;background:#0008;border:1px solid #ffffff55;margin-top:3px;width:62%;position:relative}#gm4 .dh .side.r .mt{margin-left:auto}#gm4 .dh .mt em{position:absolute;top:0;bottom:0;left:0;background:#16d9ff;box-shadow:0 0 6px #16d9ff}#gm4 .dh .side.r .mt em{left:auto;right:0}',
      '#gm4 .dh .mt.full em{background:#ffd36a;box-shadow:0 0 10px #ffd36a}',
      '#gm4 .dh .tm{width:clamp(40px,8vmin,64px);text-align:center;font-size:clamp(20px,5vmin,38px);text-shadow:0 0 8px #000}',
      '#gm4 .dh .tg{display:none;margin-top:4px;align-items:center;gap:6px;justify-content:flex-end}#gm4 .dh .tg.on{display:flex}#gm4 .dh .tg span{font-size:clamp(10px,2vmin,13px);letter-spacing:.12em;text-shadow:0 1px 0 #000}#gm4 .dh .tg .h2{width:42%;height:7px;background:#2a0a12;border:1px solid #fff;position:relative}#gm4 .dh .tg .h2 em{position:absolute;top:0;bottom:0;right:0;background:#ffd36a}#gm4 .dh .tg.out span{text-decoration:line-through;opacity:.6}',
      '#gm4 .dh .st{font:900 10px Impact,Arial Black,sans-serif;letter-spacing:.16em;margin-top:3px;color:#ffd36a}',
      '#gm4 .ann{position:absolute;left:0;right:0;top:34%;text-align:center;font-size:clamp(34px,11vmin,92px);letter-spacing:.06em;color:#fff;text-shadow:0 0 18px #ff1fcf,0 4px 0 #000;opacity:0;transition:opacity .15s,transform .25s;transform:scale(1.2)}',
      '#gm4 .ann.on{opacity:1;transform:scale(1)}#gm4 .ann small{display:block;font-size:.32em;letter-spacing:.3em;color:#ffd36a}',
      '#gm4 .cmb{position:absolute;left:12px;top:32%;font-size:clamp(18px,5vmin,40px);color:#ffd36a;text-shadow:0 0 10px #ff7a1f,0 3px 0 #000;opacity:0;transition:opacity .2s}#gm4 .cmb.on{opacity:1}',
      '#gm4 .keys{position:absolute;left:0;right:0;bottom:6px;text-align:center;font:600 11px "Segoe UI",Arial,sans-serif;color:#fffa;letter-spacing:.02em;display:none;text-shadow:0 1px 2px #000}',
      'body.gm4-duel:not(.gm4-touch) #gm4 .keys{display:block}',
      '#gm4 .pad{position:absolute;left:0;right:0;bottom:0;display:none;pointer-events:none}body.gm4-duel.gm4-touch #gm4 .pad{display:block}',
      '#gm4 .pad button{all:unset;pointer-events:auto;position:absolute;width:var(--b,52px);height:var(--b,52px);border-radius:50%;border:2px solid #ffffffaa;background:#0008;font:900 11px Impact,Arial Black,sans-serif;letter-spacing:.06em;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;touch-action:none;-webkit-user-select:none;user-select:none}',
      '#gm4 .pad button.on{background:#ff1fcf88;border-color:#fff}#gm4 .pad button.d{border-radius:10px;font-size:18px}',
      '#gm4 .pad button.sp{border-color:#16d9ff;color:#16d9ff;width:calc(var(--b,52px)*1.2);height:calc(var(--b,52px)*1.2)}#gm4 .pad button.sp.full{border-color:#ffd36a;color:#ffd36a;box-shadow:0 0 14px #ffd36a}',
      '#gm4 .pad button.bk{border-color:#ffd36a}'
    ].join('\n');
    document.head.appendChild(css);
    var app = document.getElementById('app') || document.body;
    var root = document.createElement('div'); root.id = 'gm4';
    root.innerHTML = '<div class="bars"><i class="t"></i><i class="b"></i></div>' +
      '<div class="narr"><p></p></div>' +
      '<div class="dlg"><div class="nm"></div><div class="tx"></div><div class="ch"></div><div class="nx">TAP ▸</div></div>' +
      '<div class="skip">SKIP ▸▸</div>' +
      '<div class="dh"><div class="row"><div class="side l"><div class="n p1n">VIXEN</div><div class="hp"><s class="p1s"></s><em class="p1h"></em></div><div class="mt p1m"><em></em></div><div class="st"></div></div>' +
      '<div class="tm">60</div><div class="side r"><div class="n p2n"></div><div class="hp"><s class="p2s"></s><em class="p2h"></em></div><div class="mt p2m"><em></em></div><div class="tg"><span class="tgn"></span><div class="h2"><em class="p3h"></em></div></div></div></div></div>' +
      '<div class="ann"></div><div class="cmb"></div>' +
      '<div class="keys">A/D move · W jump · S crouch · U/I punch · J/K kick · L block · H throw · O special (fwd+O slam, air O crush, down+O overdrive)</div>' +
      '<div class="pad"></div>';
    app.appendChild(root);
    var $ = function (q) { return root.querySelector(q); };
    var narrEl = $('.narr'), narrP = $('.narr p'), dlg = $('.dlg'), dlgName = $('.dlg .nm'), dlgText = $('.dlg .tx'), dlgCh = $('.dlg .ch'), dlgNx = $('.dlg .nx'), skipEl = $('.skip');
    var annEl = $('.ann'), cmbEl = $('.cmb'), tmEl = $('.dh .tm'), stEl = $('.dh .st');
    var hud = { tg: $('.tg'), tgn: $('.tgn'), p3h: $('.p3h'), p1h: $('.p1h'), p1s: $('.p1s'), p2h: $('.p2h'), p2s: $('.p2s'), p1m: $('.p1m'), p2m: $('.p2m'), p2n: $('.p2n') };
    if (touch) document.body.classList.add('gm4-touch');

    // ============================================================ frame loop while a scene or fight is running
    var loopFn = null, rafId = 0, lastT = 0;
    function frame(t) {
      if (!S.mode) { rafId = 0; return; }
      rafId = requestAnimationFrame(frame);
      var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60; lastT = t;
      if (document.hidden) return;
      try { if (loopFn) loopFn(dt); } catch (e) { console.error('[gm-story] frame', e); }
      try { G.particles.update(dt); G.trans.update(dt); } catch (e) {}
      try { G.input.endFrame(); } catch (e) {}
    }
    function runLoop(mode, fn) { S.mode = mode; loopFn = fn; lastT = 0; hipWheels(false); if (!rafId) rafId = requestAnimationFrame(frame); }
    // Vixen's big hip tires ride the skate-wheel bones, so they bob when the fight poses bend her legs: inline skates only in scenes and 1-on-1s
    function hipWheels(show) {
      var m = V && V.cm && V.cm.model; if (!m) return;
      m.traverse(function (o) { if (o.isMesh && o.material && /HipTire|HipHubGlow|HipFrame/.test(o.material.name || '')) o.visible = show; });
    }
    function stopLoop() { S.mode = null; loopFn = null; }

    // ============================================================ who's who on the field
    function allyActor(key) { var a = (G.allies || []).find(function (x) { return x.key === key; }); return a ? a.a : null; }
    // Brianna's and Payton's war-rig models were built facing backwards (-Z) while every character turns as if it faces +Z,
    // so they skated and talked with their backs turned. Turn the model 180 degrees inside its root once: skating, fights,
    // scenes and aiming all follow. (The big wheels check their own direction, so they still roll forward.)
    function fixDaughters() {
      (G.allies || []).forEach(function (al) {
        var m = al.a && al.a.cm && al.a.cm.model;
        if (!m || !al.warRig || m.userData.gmFlip) return;
        m.rotation.y += Math.PI; m.userData.gmFlip = true;
      });
    }
    fixDaughters(); setTimeout(fixDaughters, 1500);
    function actorFor(id, opp) {
      if (id === 'vixen') return V;
      if (id === 'kailee') return G.kailee;
      if (id === 'brianna' || id === 'payton') return allyActor(id);
      if (id === 'cinder' || id === 'slick' || id === 'falcon' || id === 'enemy') return opp || null;
      if (id === 'twist') return S.sisA || opp || null;
      if (id === 'tangle') return S.sisB || opp || null;
      return null;     // radio / narration
    }
    var hidden = [];
    function isolate(keep) {        // hide everyone not in this scene
      hidden = [];
      var all = [V, G.kailee].concat((G.allies || []).map(function (a) { return a.a; })).concat(G.enemies);
      all.forEach(function (a) { if (a && a.cm && keep.indexOf(a) < 0 && a.cm.root.visible) { a.cm.root.visible = false; hidden.push(a); } });
    }
    function unisolate() { hidden.forEach(function (a) { if (a.cm) a.cm.root.visible = true; }); hidden = []; showDecor(); }
    var decor = [];
    function hideDecor(list) {       // the arena's glow outline + ground ring read as a wireframe up close
      list.forEach(function (a) {
        if (!a || !a.cm) return;
        a.cm.root.traverse(function (o) {
          if ((o.isLight || o.isGmVLight) && o.visible) { o.visible = false; decor.push(o); return; }
          if (!o.isMesh || !o.visible || o.isSkinnedMesh && !(o.material && o.material.side === 1)) return;
          var m = o.material, ring = o.geometry && o.geometry.type === 'RingGeometry';
          if ((m && m.side === 1 && !o.isSkinnedMesh) || (m && m.side === 1 && o.isSkinnedMesh) || ring) { o.visible = false; decor.push(o); }
        });
      });
    }
    function showDecor() { decor.forEach(function (o) { o.visible = true; }); decor = []; }

    // ============================================================ rig + poses (works on the skate rig and Falcon's rig)
    var RIGS = {
      skate: { hips: 'pelvis', spine: ['spine_01', 'spine_02', 'spine_03'], head: 'head', uaL: 'upperarm_l', laL: 'lowerarm_l', hL: 'hand_l', uaR: 'upperarm_r', laR: 'lowerarm_r', hR: 'hand_r', thL: 'thigh_l', caL: 'calf_l', ftL: 'foot_l', thR: 'thigh_r', caR: 'calf_r', ftR: 'foot_r', lowL: 'wheel_l_02', lowR: 'wheel_r_02' },
      mixamo: { hips: 'Hips', spine: ['Spine02', 'Spine01', 'Spine', 'Spine1', 'Spine2'], head: 'Head', uaL: 'LeftArm', laL: 'LeftForeArm', hL: 'LeftHand', uaR: 'RightArm', laR: 'RightForeArm', hR: 'RightHand', thL: 'LeftUpLeg', caL: 'LeftLeg', ftL: 'LeftFoot', thR: 'RightUpLeg', caR: 'RightLeg', ftR: 'RightFoot', lowL: 'LeftToeBase', lowR: 'RightToeBase' }
    };
    // Tripo/Mixamo exports name bones "mixamorig:LeftArm"; the loader strips the colon
    RIGS.mixamorig = {}; Object.keys(RIGS.mixamo).forEach(function (k) { var v = RIGS.mixamo[k]; RIGS.mixamorig[k] = Array.isArray(v) ? v.map(function (n) { return 'mixamorig' + n; }) : 'mixamorig' + v; });
    function rigOf(actor) {
      if (actor.gm4rig) return actor.gm4rig;
      var m = actor.gm4model || actor.cm.model, def = m.getObjectByName('upperarm_l') ? RIGS.skate : m.getObjectByName('LeftArm') ? RIGS.mixamo : m.getObjectByName('mixamorigLeftArm') ? RIGS.mixamorig : null, r = { ok: false };
      if (actor.gm4model) { r.custom = true; r.rest = []; m.traverse(function (o) { if (o.isBone) r.rest.push([o, o.quaternion.clone()]); }); }
      if (def) {
        r.ok = true;
        Object.keys(def).forEach(function (k) { r[k] = Array.isArray(def[k]) ? def[k].map(function (n) { return m.getObjectByName(n); }).filter(Boolean) : m.getObjectByName(def[k]); });
        if (!r.lowL) r.lowL = r.ftL; if (!r.lowR) r.lowR = r.ftR;
        r.ok = !!(r.uaL && r.laL && r.hL && r.uaR && r.laR && r.hR && r.thL && r.caL && r.ftL && r.thR && r.caR && r.ftR);
      }
      actor.gm4rig = r; return r;
    }
    var _p = new V3(), _c = new V3(), _d = new V3(), _q = new Quat(), _wq = new Quat(), _pq = new Quat(), _ax = new V3();
    function aim(bone, child, dirW, w) {
      if (!bone || !child || w <= 0) return;
      bone.getWorldPosition(_p); child.getWorldPosition(_c);
      _d.subVectors(_c, _p); if (_d.lengthSq() < 1e-8) return; _d.normalize();
      _q.setFromUnitVectors(_d, dirW);
      bone.getWorldQuaternion(_wq); _wq.premultiply(_q);
      bone.parent.getWorldQuaternion(_pq); _pq.invert(); _wq.premultiply(_pq);
      bone.quaternion.slerp(_wq, Math.min(1, w));
      bone.updateMatrixWorld(true);
    }
    function turn(bone, axisW, ang) {
      if (!bone || !ang) return;
      _q.setFromAxisAngle(axisW, ang);
      bone.getWorldQuaternion(_wq); _wq.premultiply(_q);
      bone.parent.getWorldQuaternion(_pq); _pq.invert(); _wq.premultiply(_pq);
      bone.quaternion.copy(_wq); bone.updateMatrixWorld(true);
    }
    // a pose: directions in the fighter's own frame [forward, up, out-to-that-side]; tw = twist (+ = right shoulder forward), ln = lean (+ forward)
    var G1 = { uaL: [0.35, -0.75, 0.35], laL: [0.55, 0.8, -0.2], uaR: [0.2, -0.8, 0.4], laR: [0.45, 0.85, -0.25], tw: -0.28, ln: 0.08 };
    function P(o) { var r = {}; Object.keys(G1).forEach(function (k) { r[k] = G1[k]; }); Object.keys(o).forEach(function (k) { r[k] = o[k]; }); return r; }
    var CR = { thL: [0.75, -0.3, 0.15], caL: [-0.25, -1, 0], thR: [0.6, -0.35, 0.15], caR: [-0.35, -1, 0] };
    function C(o) { var r = P(CR); r.ln = 0.25; Object.keys(o || {}).forEach(function (k) { r[k] = o[k]; }); return r; }
    var POSE = {
      guard: P({}),
      jabW: P({ uaL: [0.6, -0.4, 0.2], laL: [0.4, 0.9, -0.2], tw: -0.4 }), jab: P({ uaL: [1, 0.12, 0.04], laL: [1, 0.1, 0], tw: -0.45 }),
      crossW: P({ uaR: [-0.2, -0.7, 0.4], laR: [0.5, 0.8, -0.1], tw: -0.55 }), cross: P({ uaR: [1, 0.06, -0.06], laR: [1, 0.06, -0.05], tw: 0.55, ln: 0.18 }),
      lkW: P({ thR: [0.5, -0.6, 0.1], caR: [-0.2, -1, 0] }), lk: P({ thR: [0.85, -0.45, 0.05], caR: [0.9, -0.42, 0], tw: 0.2, ln: -0.12 }),
      hkW: P({ thR: [0.5, 0.1, 0.35], caR: [-0.3, -0.9, 0.2], tw: -0.4, ln: -0.1 }), hk: P({ thR: [0.72, 0.45, 0.15], caR: [0.92, 0.38, 0], tw: 0.45, ln: -0.32 }),
      crouch: C({}), cblock: C({ uaL: [0.45, -0.45, 0.35], laL: [0.2, 1, -0.25], uaR: [0.4, -0.5, 0.35], laR: [0.2, 1, -0.25] }),
      cjab: C({ uaL: [1, -0.22, 0.05], laL: [1, -0.18, 0], tw: -0.3 }),
      upperW: C({ uaR: [0.1, -0.9, 0.3], laR: [0.5, 0.6, 0] }), upper: P({ uaR: [0.55, 0.7, 0.05], laR: [0.15, 1, 0], tw: 0.4, ln: -0.18 }),
      clk: C({ thR: [0.9, -0.42, 0.05], caR: [0.95, -0.3, 0] }),
      sweepW: C({ tw: -0.6 }), sweep: C({ thR: [0.88, -0.4, -0.1], caR: [1, -0.22, -0.05], tw: 0.9, ln: 0.35 }),
      jump: P({ thL: [0.6, 0.15, 0.1], caL: [-0.3, -1, 0], thR: [0.7, 0.25, 0.1], caR: [-0.2, -1, 0] }),
      jkick: P({ thL: [0.6, 0.15, 0.1], caL: [-0.3, -1, 0], thR: [0.85, -0.5, 0.05], caR: [0.9, -0.55, 0], ln: -0.15 }),
      jpunch: P({ thL: [0.6, 0.15, 0.1], caL: [-0.3, -1, 0], thR: [0.7, 0.25, 0.1], caR: [-0.2, -1, 0], uaR: [0.9, -0.4, -0.05], laR: [0.9, -0.45, 0], tw: 0.5 }),
      block: P({ uaL: [0.45, -0.45, 0.35], laL: [0.2, 1, -0.25], uaR: [0.4, -0.5, 0.35], laR: [0.2, 1, -0.25], ln: 0.12 }),
      hit: P({ uaL: [-0.3, -0.85, 0.5], laL: [0, -0.6, 0.6], uaR: [-0.3, -0.85, 0.5], laR: [0, -0.6, 0.6], ln: -0.45, tw: 0.25 }),
      hitLow: C({ uaL: [-0.3, -0.85, 0.5], uaR: [-0.3, -0.85, 0.5], ln: 0.45 }),
      blastW: P({ uaL: [0.2, -0.6, 0.6], laL: [0.6, 0.5, 0.2], uaR: [0.2, -0.6, 0.6], laR: [0.6, 0.5, 0.2], tw: 0, ln: -0.1 }),
      blast: P({ uaL: [1, 0.12, 0.06], laL: [1, 0.12, 0], uaR: [1, 0.12, 0.06], laR: [1, 0.12, 0], tw: 0, ln: 0.18 }),
      slam: P({ uaL: [0.25, -0.9, 0.15], laL: [0.65, 0.6, -0.15], tw: -0.95, ln: 0.4 }),
      crush: P({ thL: [0.3, -1, 0.15], caL: [0.2, -1, 0], thR: [0.3, -1, 0.15], caR: [0.2, -1, 0], uaL: [0.1, 0.9, 0.4], laL: [0, 1, 0.2], uaR: [0.1, 0.9, 0.4], laR: [0, 1, 0.2], ln: 0.2 }),
      scream: P({ uaL: [0.75, 0.25, 0.6], laL: [0.95, 0.3, 0.35], uaR: [0.75, 0.25, 0.6], laR: [0.95, 0.3, 0.35], tw: 0, ln: -0.25 }),
      grab: P({ uaL: [1, -0.05, 0.12], laL: [1, 0, -0.15], uaR: [1, -0.05, 0.12], laR: [1, 0, -0.15], tw: 0, ln: 0.15 }),
      heave: P({ uaL: [0.2, 1, 0.25], laL: [-0.2, 1, 0], uaR: [0.2, 1, 0.25], laR: [-0.2, 1, 0], tw: 0, ln: -0.3 }),
      daze: P({ uaL: [0, -1, 0.15], laL: [0.15, -1, 0], uaR: [0, -1, 0.15], laR: [0.15, -1, 0], ln: -0.12, tw: 0 }),
      win: P({ uaL: [0.15, 1, 0.4], laL: [0, 1, 0.15], uaR: [0.15, 1, 0.4], laR: [0, 1, 0.15], tw: 0, ln: -0.1 }),
      lanceW: P({ uaR: [-0.6, -0.4, 0.5], laR: [0.2, 0.2, 0.9], tw: -0.6 }), lance: P({ uaR: [1, 0.02, -0.02], laR: [1, 0.02, 0], uaL: [0.6, -0.5, 0.4], tw: 0.75, ln: 0.3 }),
      cannon: P({ uaR: [1, 0.15, 0.02], laR: [1, 0.15, 0], uaL: [0.8, -0.2, -0.1], laL: [0.6, 0.5, -0.6], tw: 0.35, ln: -0.08 })
    };
    var _F = new V3(), _U = new V3(0, 1, 0), _R = new V3(), _v = new V3();
    function frameOf(heading) { _F.set(Math.sin(heading), 0, Math.cos(heading)); _R.crossVectors(_F, _U); }
    function dirW(spec, side, out) { var o = side === 'L' ? -1 : 1; return out.set(0, 0, 0).addScaledVector(_F, spec[0]).addScaledVector(_U, spec[1]).addScaledVector(_R, spec[2] * o).normalize(); }
    function mix(a, b, t) {       // blend two poses
      if (!a) return b; if (!b) return a; if (t <= 0) return a; if (t >= 1) return b;
      var r = {}, k;
      for (k in a) r[k] = a[k];
      for (k in b) {
        if (!(k in r)) { r[k] = b[k]; continue; }
        var x = r[k], y = b[k];
        r[k] = Array.isArray(x) ? [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)] : lerp(x, y, t);
      }
      return r;
    }
    var _wd = new V3();
    function applyPose(actor, pose, w, extra) {
      var r = rigOf(actor); if (!r.ok || !pose || w <= 0) return;
      frameOf(actor.cm.root.rotation.y);
      actor.cm.root.updateMatrixWorld(true);
      var sp = r.spine, tw = (pose.tw || 0) + (extra && extra.tw || 0), ln = (pose.ln || 0) + (extra && extra.ln || 0);
      if (sp.length) {
        var per = w / sp.length;
        for (var i = 0; i < sp.length; i++) { turn(sp[i], _U, tw * per); _ax.copy(_R); turn(sp[i], _ax, -ln * per); }
      }
      [['uaL', 'laL', 'L'], ['laL', 'hL', 'L'], ['uaR', 'laR', 'R'], ['laR', 'hR', 'R'], ['thL', 'caL', 'L'], ['caL', 'ftL', 'L'], ['thR', 'caR', 'R'], ['caR', 'ftR', 'R']].forEach(function (c) {
        var spec = pose[c[0]]; if (!spec) return;
        aim(r[c[0]], r[c[1]], dirW(spec, c[2], _wd), w);
      });
    }
    function lowestY(actor) {
      var r = rigOf(actor), y = 1e9;
      [r.lowL, r.lowR, r.ftL, r.ftR].forEach(function (b) { if (b) { b.getWorldPosition(_p); y = Math.min(y, _p.y); } });
      return y;
    }
    function headPos(actor, out) {
      var r = rigOf(actor);
      if (r.ok && r.head) return r.head.getWorldPosition(out);
      return out.set(actor.pos.x, actor.y + (actor.cm.height || 1.8) * 0.9, actor.pos.z);
    }
    function restPose(actor) { var r = rigOf(actor); if (r.custom) r.rest.forEach(function (e) { e[0].quaternion.copy(e[1]); }); }
    function animTick(actor, dt) { var r = rigOf(actor); if (r.custom) restPose(actor); else { try { actor.anim.update(dt); } catch (e) {} } }
    function pinHips(actor) {        // Falcon's clip carries hip travel; keep her body over her feet in close-ups
      var r = rigOf(actor); if (r.ok && r.hips && r.hips.name === 'Hips') { r.hips.position.x = 0; r.hips.position.z = 0; }
    }
    function resetVisual(actor) {
      var cm = actor.cm; cm.pivot.rotation.set(0, 0, 0); cm.pivot.position.set(0, 0, 0); cm.pivot.scale.set(1, 1, 1);
      if (actor.anim) { actor.anim.one = null; actor.anim.setBase && actor.anim.setBase('Idle_Skate', 1); }
    }

    // ============================================================ camera helpers
    var camPos = new V3(), camLook = new V3(), camPosT = new V3(), camLookT = new V3(), camRate = 4;
    function camSnap() { camPos.copy(camPosT); camLook.copy(camLookT); }
    // a soft key light from the camera side so the character designs read in close-ups and fights
    var keyLight = null;
    function keyOn(on) {
      try {
        if (!keyLight && G.world.moon) { keyLight = new G.world.moon.constructor(0xfff0f6, 1.25); keyLight.castShadow = false; scene.add(keyLight.target); }
        if (!keyLight) return;
        if (on && !keyLight.parent) scene.add(keyLight); else if (!on && keyLight.parent) scene.remove(keyLight);
      } catch (e) {}
    }
    function camTick(dt) {
      var k = Math.min(1, dt * camRate);
      camPos.lerp(camPosT, k); camLook.lerp(camLookT, k);
      cam.position.copy(camPos); cam.lookAt(camLook);
      if (keyLight && keyLight.parent) { keyLight.position.copy(camPos).add(_v.set(0, 2.2, 0)); keyLight.target.position.copy(camLook); keyLight.target.updateMatrixWorld(); }
      if (Math.abs(cam.fov - S.fov) > 0.05) { cam.fov += (S.fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
      if (S.shakeT > 0) { S.shakeT -= dt; var m = S.shakeT * S.shakeA; cam.position.x += (Math.random() - 0.5) * m; cam.position.y += (Math.random() - 0.5) * m; }
    }
    S.fov = 50; S.shakeT = 0; S.shakeA = 0;
    function shake(a, t) { S.shakeA = Math.max(S.shakeA, a); S.shakeT = Math.max(S.shakeT, t || 0.25); }
    var _hp = new V3(), _hf = new V3();
    function shotOn(actor, wide) {       // camera in front of a speaker's face
      if (!actor) return;
      headPos(actor, _hp);
      var h = actor.cm.height || 1.8, k = h / 1.8, f = _hf.set(Math.sin(actor.cm.root.rotation.y), 0, Math.cos(actor.cm.root.rotation.y));
      _R.crossVectors(f, _U);
      var d = (wide ? 3.4 : 1.75) * k;
      camPosT.copy(_hp).addScaledVector(f, d).addScaledVector(_R, 0.55 * k).add(_v.set(0, wide ? 0.25 : 0.02, 0));
      camLookT.copy(_hp).add(_v.set(0, -0.08 * k - (wide ? 0.4 : 0), 0));
    }
    function faceTo(actor, target) { if (!actor || !target) return; actor.heading = Math.atan2(target.pos.x - actor.pos.x, target.pos.z - actor.pos.z); actor.cm.root.rotation.y = actor.heading; }
    function idleTick(list, dt) { list.forEach(function (a) { if (a && a.anim && a.cm.root.visible) { animTick(a, dt); pinHips(a); applyPose(a, POSE.guard, 0.35); } }); }

    // ============================================================ dialogue
    var typing = null, advanceFn = null;
    function narr(text) {
      return new Promise(function (res) {
        narrEl.classList.add('on'); narrP.textContent = '';
        var i = 0, done = false, t0 = performance.now();
        var iv = setInterval(function () { i = Math.min(text.length, Math.floor((performance.now() - t0) / 1000 * 38)); narrP.textContent = text.slice(0, i); if (i >= text.length) { clearInterval(iv); done = true; } }, 30);
        advanceFn = function () { if (!done) { clearInterval(iv); narrP.textContent = text; done = true; return; } advanceFn = null; res(); };
      });
    }
    function say(line, opp) {
      return new Promise(function (res) {
        var id = line.speakerId, c = COL[id] || '#ff1fcf';
        dlg.style.setProperty('--c', c); dlg.classList.add('on');
        dlgName.textContent = line.speakerName + (line.radio ? '  ·  RADIO' : ''); dlgCh.innerHTML = ''; dlgNx.style.display = '';
        var who = actorFor(id, opp);
        if (who) shotOn(who, line.wide); else if (line.radio) shotOn(V, true);
        if (line.sfx) snd(line.sfx);
        var txt = line.text, i = 0, done = false, t0 = performance.now();
        dlgText.textContent = '';
        clearInterval(typing);
        typing = setInterval(function () { i = Math.min(txt.length, Math.floor((performance.now() - t0) / 1000 * 46)); dlgText.textContent = txt.slice(0, i); if (i >= txt.length) { clearInterval(typing); done = true; } }, 25);
        advanceFn = function () { if (!done) { clearInterval(typing); dlgText.textContent = txt; done = true; return; } advanceFn = null; res(); };
      });
    }
    var TAG = { cold: ['+GUARD', '#16d9ff'], fury: ['+POWER', '#ff2a4a'], mother: ['+METER', '#ffd36a'] };
    function choose(prompt, opts) {
      return new Promise(function (res) {
        dlg.style.setProperty('--c', COL.vixen); dlg.classList.add('on');
        dlgName.textContent = 'VIXEN'; dlgText.textContent = prompt || 'What do you say?'; dlgNx.style.display = 'none';
        dlgCh.innerHTML = ''; shotOn(V, false);
        opts.forEach(function (o, i) {
          var b = document.createElement('button'), t = TAG[o.stance];
          b.innerHTML = '<span>“' + o.text + '”</span>' + (t ? '<b style="background:' + t[1] + ';color:#000">' + t[0] + '</b>' : '');
          b.addEventListener('click', function (e) { e.stopPropagation(); dlgCh.innerHTML = ''; advanceFn = null; res(o); });
          dlgCh.appendChild(b);
          if (i === 0) setTimeout(function () { try { b.focus(); } catch (e) {} }, 50);
        });
        advanceFn = function () {};       // taps don't skip a choice
      });
    }
    dlg.addEventListener('click', function () { if (advanceFn) advanceFn(); });
    narrEl.addEventListener('click', function () { if (advanceFn) advanceFn(); });
    document.addEventListener('keydown', function (e) {
      if (S.mode !== 'story') return;
      if (e.code === 'Space' || e.code === 'Enter') { if (advanceFn) { e.preventDefault(); advanceFn(); } }
      if (/^Digit[1-3]$/.test(e.code)) { var bs = dlgCh.querySelectorAll('button'), b = bs[+e.code.slice(5) - 1]; if (b) b.click(); }
    });
    var skipping = false;
    skipEl.addEventListener('click', function () { skipping = true; if (advanceFn) { advanceFn(); if (advanceFn) advanceFn(); } });

    // plays a scene: returns the stance the player picked (if the scene has a choice)
    async function playScene(lines, opp, cast) {
      skipping = false;
      var picked = null;
      for (var i = 0; i < lines.length; i++) {
        var L = lines[i];
        if (L.narr) { if (skipping) continue; await narr(L.narr); continue; }
        narrEl.classList.remove('on');
        if (L.choice) {
          var o = await choose(L.prompt, L.choice);
          picked = o.stance; S.stance = picked;
          var me = { speakerId: 'vixen', speakerName: 'VIXEN', text: o.text };
          if (!skipping) await say(me, opp);
          for (var j = 0; j < (o.reply || []).length; j++) { if (skipping) break; await say(o.reply[j], opp); }
          continue;
        }
        if (skipping && !L.keep) continue;
        await say(L, opp);
      }
      narrEl.classList.remove('on'); dlg.classList.remove('on');
      return picked;
    }
    function storyMode(on, castList) {
      document.body.classList.toggle('gm4-story', on);
      keyOn(on);
      if (on) {
        G.setState('gm4_story'); S.fov = 42;
        runLoop('story', function (dt) { idleTick(castList, dt); camTick(dt); });
      }
    }

    // ============================================================ 1-ON-1 FIGHT ENGINE
    // moves: st startup, act active, rec recovery (s) · dmg · reach (m in front) · lvl high/mid/low/over · hs/bs hit/block stun · kd knockdown · ln launch
    var NORMALS = {
      lp: { pose: 'jab', w: 'jabW', st: 0.07, act: 0.07, rec: 0.13, dmg: 4, reach: 1.15, lvl: 'high', hs: 0.3, bs: 0.16, push: 0.6, chain: 1 },
      hp: { pose: 'cross', w: 'crossW', st: 0.14, act: 0.08, rec: 0.26, dmg: 10, reach: 1.3, lvl: 'high', hs: 0.42, bs: 0.22, push: 1.1, chain: 1, lunge: 2 },
      lk: { pose: 'lk', w: 'lkW', st: 0.1, act: 0.08, rec: 0.18, dmg: 5, reach: 1.35, lvl: 'low', hs: 0.32, bs: 0.18, push: 0.7, chain: 1 },
      hk: { pose: 'hk', w: 'hkW', st: 0.18, act: 0.1, rec: 0.3, dmg: 12, reach: 1.5, lvl: 'mid', hs: 0.5, bs: 0.25, push: 1.6, ln: 4.5 },
      clp: { pose: 'cjab', w: 'crouch', st: 0.07, act: 0.07, rec: 0.14, dmg: 3, reach: 1.1, lvl: 'low', hs: 0.28, bs: 0.15, push: 0.5, chain: 1, crouch: 1 },
      chp: { pose: 'upper', w: 'upperW', st: 0.12, act: 0.1, rec: 0.3, dmg: 11, reach: 1.15, lvl: 'mid', hs: 0.5, bs: 0.22, push: 0.8, ln: 7.5, aa: 1, crouch: 1 },
      clk: { pose: 'clk', w: 'crouch', st: 0.09, act: 0.08, rec: 0.18, dmg: 4, reach: 1.4, lvl: 'low', hs: 0.3, bs: 0.16, push: 0.6, chain: 1, crouch: 1 },
      chk: { pose: 'sweep', w: 'sweepW', st: 0.16, act: 0.1, rec: 0.36, dmg: 9, reach: 1.6, lvl: 'low', hs: 0.5, bs: 0.22, push: 0.8, kd: 1, crouch: 1 },
      jlp: { pose: 'jpunch', w: 'jump', st: 0.06, act: 0.2, rec: 0.05, dmg: 6, reach: 1.2, lvl: 'over', hs: 0.38, bs: 0.18, push: 0.6, air: 1 },
      jhp: { pose: 'jpunch', w: 'jump', st: 0.1, act: 0.2, rec: 0.05, dmg: 9, reach: 1.3, lvl: 'over', hs: 0.45, bs: 0.2, push: 0.9, air: 1 },
      jlk: { pose: 'jkick', w: 'jump', st: 0.06, act: 0.24, rec: 0.05, dmg: 7, reach: 1.35, lvl: 'over', hs: 0.4, bs: 0.18, push: 0.7, air: 1 },
      jhk: { pose: 'jkick', w: 'jump', st: 0.1, act: 0.22, rec: 0.05, dmg: 10, reach: 1.5, lvl: 'over', hs: 0.48, bs: 0.2, push: 1, air: 1 },
      throw: { pose: 'grab', w: 'guard', st: 0.08, act: 0.06, rec: 0.35, dmg: 0, reach: 1.05, lvl: 'grab', grab: 1 }
    };
    var VIXEN_SP = {
      blast: { name: 'RESONATOR BLAST', pose: 'blast', w: 'blastW', st: 0.22, act: 0.08, rec: 0.32, proj: { speed: 9, dmg: 8, r: 0.42, color: 0xff1fcf, ring: 1 }, sfx: function () { PA.zap(); PA.tone('sine', 520, 180, 0.35, 0.25); } },
      slam: { name: 'CHASSIS SLAM', pose: 'slam', w: 'guard', st: 0.12, act: 0.32, rec: 0.36, dmg: 12, reach: 1.0, lvl: 'mid', hs: 0.6, bs: 0.3, push: 2.2, kd: 1, lunge: 10, armor: 1, sfx: function () { PA.whiff(); } },
      crush: { name: 'WHEEL CRUSH', pose: 'crush', w: 'jump', st: 0.08, act: 1.2, rec: 0.25, dmg: 12, reach: 1.1, lvl: 'over', hs: 0.6, bs: 0.3, push: 1.4, kd: 1, dive: 1, air: 1 },
      super: { name: 'RESONATOR OVERDRIVE', pose: 'scream', w: 'blastW', st: 0.45, act: 0.75, rec: 0.5, dmg: 6, reach: 3.4, lvl: 'mid', hs: 0.5, bs: 0.25, push: 0.4, multi: 5, kd: 1, ln: 6, meter: 100, inv: 1, sfx: function () { PA.scream(); } }
    };
    var PROFILES = {
      cinder: {
        id: 'cinder', name: 'CINDER', full: 'DAMIAN “CINDER” CROSS', hp: 120, walk: 2.0, dmgMul: 1.1, block: 0.24, aggro: 0.55, react: 0.34, armorHP: 1, color: 0xff7a1f, finisher: 'SCORCHED',
        sp: {
          cannon: { name: 'SCORCH-CORE CANNON', pose: 'cannon', w: 'crossW', st: 0.32, act: 0.08, rec: 0.42, proj: { speed: 7.5, dmg: 10, r: 0.5, color: 0xff7a1f }, sfx: function () { PA.tone('sawtooth', 120, 60, 0.5, 0.3); PA.impact(); } },
          inferno: { name: 'INFERNO TRAIL', pose: 'slam', w: 'guard', st: 0.2, act: 0.45, rec: 0.4, dmg: 9, reach: 1.0, lvl: 'mid', hs: 0.5, bs: 0.3, push: 1.8, kd: 1, lunge: 8, fire: 1 },
          clinch: { name: 'HEAT CLINCH', pose: 'grab', w: 'heave', st: 0.3, act: 0.08, rec: 0.5, dmg: 15, reach: 1.25, lvl: 'grab', grab: 1, cmd: 1 }
        }
      },
      slick: {
        id: 'slick', name: 'SLICK', full: 'DANTE “SLICK” VANCE', hp: 110, walk: 2.9, dmgMul: 1.0, block: 0.34, aggro: 0.58, react: 0.28, color: 0x38e0c8, finisher: 'OIL FIRE',
        sp: {
          traction: { name: 'TRACTION LOCK', pose: 'sweep', w: 'sweepW', st: 0.16, act: 0.4, rec: 0.38, dmg: 9, reach: 1.1, lvl: 'low', hs: 0.5, bs: 0.25, push: 1.2, kd: 1, lunge: 10, oil: 1, crouch: 1 },
          rifle: { name: 'SLICK-FIRE MAG-RIFLE', pose: 'cannon', w: 'crossW', st: 0.22, act: 0.4, rec: 0.3, proj: { speed: 12, dmg: 3, r: 0.18, color: 0x38e0c8, burst: 3 }, sfx: function () { PA.zap(); } },
          tackle: { name: 'SHOULDER TACKLE', pose: 'slam', w: 'guard', st: 0.14, act: 0.28, rec: 0.34, dmg: 10, reach: 1.0, lvl: 'mid', hs: 0.55, bs: 0.25, push: 1.8, lunge: 9 }
        }
      },
      falcon: {
        id: 'falcon', name: 'FALCON', full: 'FALCON · VALKYRIE OF THE IRON ROSE', hp: 150, walk: 2.5, dmgMul: 1.12, block: 0.42, aggro: 0.64, react: 0.22, color: 0xffd36a, finisher: 'VALKYRIE JUDGMENT', boss: 1,
        sp: {
          dive: { name: 'VALKYRIE DIVE', pose: 'crush', w: 'jump', st: 0.45, act: 1.4, rec: 0.35, dmg: 13, reach: 1.2, lvl: 'over', hs: 0.6, bs: 0.3, push: 1.6, kd: 1, skyDive: 1, air: 1 },
          lance: { name: 'SKY LANCE', pose: 'lance', w: 'lanceW', st: 0.22, act: 0.12, rec: 0.38, dmg: 11, reach: 2.7, lvl: 'mid', hs: 0.5, bs: 0.25, push: 1.6, lunge: 4 },
          gust: { name: 'WING GUST', pose: 'blast', w: 'blastW', st: 0.26, act: 0.08, rec: 0.36, proj: { speed: 8, dmg: 7, r: 0.6, color: 0xfff2c0, ring: 1, shove: 3 }, sfx: function () { PA.whiff(); PA.tone('sine', 300, 900, 0.4, 0.2); } }
        }
      },
      // THE TWISTED SISTERS — twins, tag team. TWIST (pink) rushes you down, TANGLE (molten orange) keeps you out.
      twist: {
        id: 'twist', name: 'TWIST', full: 'THE TWISTED SISTERS', hp: 95, walk: 2.8, dmgMul: 1.0, block: 0.34, aggro: 0.62, react: 0.26, color: 0xff1fcf, finisher: 'TWISTED END', boss: 1, tag: 1, noEnrage: 1,
        sp: {
          tackle: { name: 'CORKSCREW', pose: 'hk', w: 'sweepW', st: 0.18, act: 0.42, rec: 0.36, dmg: 4, reach: 1.2, lvl: 'mid', hs: 0.35, bs: 0.2, push: 0.5, multi: 3, kd: 1, lunge: 7, spin: 1, sfx: function () { PA.whiff(); PA.tone('sine', 700, 200, 0.4, 0.2); } },
          lance: { name: 'HAIR LASH', pose: 'lance', w: 'lanceW', st: 0.2, act: 0.1, rec: 0.34, dmg: 9, reach: 2.4, lvl: 'mid', hs: 0.45, bs: 0.22, push: 1.4, lunge: 3 },
          clinch: { name: 'SISTER’S EMBRACE', pose: 'grab', w: 'heave', st: 0.24, act: 0.08, rec: 0.5, dmg: 14, reach: 1.2, lvl: 'grab', grab: 1, cmd: 1 },
          assist: { name: 'PINK RAZOR', proj: { speed: 10, dmg: 6, r: 0.4, color: 0xff1fcf, ring: 1 } },
          tagin: { name: 'TWISTED TAG', pose: 'crush', w: 'jump', st: 0.3, act: 1.4, rec: 0.3, dmg: 10, reach: 1.2, lvl: 'over', hs: 0.5, bs: 0.25, push: 1.4, kd: 1, skyDive: 1, air: 1 }
        }
      },
      tangle: {
        id: 'tangle', name: 'TANGLE', full: 'THE TWISTED SISTERS', hp: 95, walk: 2.3, dmgMul: 1.08, block: 0.3, aggro: 0.55, react: 0.3, color: 0xff7a1f, finisher: 'TWISTED END', boss: 1, tag: 1, noEnrage: 1,
        sp: {
          cannon: { name: 'SLAG SPIT', pose: 'cannon', w: 'crossW', st: 0.28, act: 0.08, rec: 0.4, proj: { speed: 8, dmg: 9, r: 0.45, color: 0xff7a1f }, sfx: function () { PA.tone('sawtooth', 140, 60, 0.45, 0.3); } },
          inferno: { name: 'MOLTEN SLIDE', pose: 'sweep', w: 'sweepW', st: 0.18, act: 0.42, rec: 0.4, dmg: 9, reach: 1.1, lvl: 'low', hs: 0.5, bs: 0.25, push: 1.2, kd: 1, lunge: 9, fire: 1, crouch: 1 },
          clinch: { name: 'SISTER’S EMBRACE', pose: 'grab', w: 'heave', st: 0.24, act: 0.08, rec: 0.5, dmg: 14, reach: 1.2, lvl: 'grab', grab: 1, cmd: 1 },
          assist: { name: 'SLAG SHOT', proj: { speed: 8.5, dmg: 7, r: 0.42, color: 0xff7a1f } },
          tagin: { name: 'TWISTED TAG', pose: 'crush', w: 'jump', st: 0.3, act: 1.4, rec: 0.3, dmg: 10, reach: 1.2, lvl: 'over', hs: 0.5, bs: 0.25, push: 1.4, kd: 1, skyDive: 1, air: 1 }
        }
      }
    };

    var D = null;                                   // the running fight
    var keyBuf = [];                                 // keyboard motion buffer
    var padState = {}, padHit = {};
    function buildPad() {
      var pad = $('.pad'); pad.innerHTML = '';
      var vw = innerWidth, vh = innerHeight, b = Math.round(clamp(Math.min(vw, vh) * 0.13, 44, 62)), gap = Math.round(b * 0.18), portrait = vh > vw;
      pad.style.setProperty('--b', b + 'px');
      function btn(id, label, x, y, cls, fromRight) {
        var e = document.createElement('button'); e.textContent = label; e.className = cls || '';
        e.style.bottom = y + 'px'; if (fromRight) e.style.right = x + 'px'; else e.style.left = x + 'px';
        var down = function (ev) { ev.preventDefault(); ev.stopPropagation(); padState[id] = true; padHit[id] = true; e.classList.add('on'); try { e.setPointerCapture(ev.pointerId); } catch (er) {} };
        var up = function (ev) { ev.preventDefault(); padState[id] = false; e.classList.remove('on'); };
        e.addEventListener('pointerdown', down); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('lostpointercapture', up);
        pad.appendChild(e); return e;
      }
      var bx = 14, by = portrait ? 120 : 14, s = b + gap;
      btn('left', '◀', bx, by + s * 0.5, 'd'); btn('right', '▶', bx + s * 2, by + s * 0.5, 'd');
      btn('up', '▲', bx + s, by + s * 1.25, 'd'); btn('down', '▼', bx + s, by - s * 0.25 + gap, 'd');
      var rx = 14, ry = portrait ? 120 : 14;
      btn('lk', 'LK', rx + s * 2, ry, ''); btn('hk', 'HK', rx + s, ry, ''); btn('blk', 'BLOCK', rx, ry, 'bk', true);
      btn('lp', 'LP', rx + s * 2, ry + s, ''); btn('hp', 'HP', rx + s, ry + s, ''); btn('thr', 'THROW', rx, ry + s, '', true);
      var spb = btn('sp', 'SPECIAL', rx + s * 0.9, ry + s * 2.05, 'sp', true);
      // right-side buttons measure from the right edge
      Array.prototype.forEach.call(pad.querySelectorAll('button'), function (e) {
        if (['LK', 'HK', 'LP', 'HP'].indexOf(e.textContent) >= 0) { var x = parseFloat(e.style.left); e.style.left = ''; e.style.right = x + 'px'; }
      });
      D && (D.spBtn = spb);
    }
    function readInput(f) {
      var I = G.input, k = function (c) { return I.down(c); }, h = function (c) { return I.hit(c); };
      var GP = window.__gmPad || { st: {}, hit: {} }, gs = GP.st, gh = GP.hit;           // PS / Xbox controller
      var left = k('KeyA') || k('ArrowLeft') || padState.left || gs.left, right = k('KeyD') || k('ArrowRight') || padState.right || gs.right;
      var up = k('KeyW') || k('ArrowUp') || k('Space') || padState.up || gs.up, down = k('KeyS') || k('ArrowDown') || padState.down || gs.down;
      var inp = {
        fwd: f.dir > 0 ? right : left, back: f.dir > 0 ? left : right, up: up, down: down,
        upHit: h('KeyW') || h('ArrowUp') || h('Space') || padHit.up || gh.up,
        lp: h('KeyU') || padHit.lp || gh.lp, hp: h('KeyI') || padHit.hp || gh.hp, lk: h('KeyJ') || padHit.lk || gh.lk, hk: h('KeyK') || padHit.hk || gh.hk,
        thr: h('KeyH') || padHit.thr || gh.thr, sp: h('KeyO') || padHit.sp || gh.sp, blk: k('KeyL') || padState.blk || gs.blk
      };
      if (GP.hit) GP.hit = {};
      if (inp.lp && inp.lk) inp.thr = true;
      // motion buffer for keyboard specials / dashes
      var dirNow = inp.down && inp.fwd ? 'df' : inp.down ? 'd' : inp.fwd ? 'f' : inp.back ? 'b' : 'n', now = D.clock;
      if (!keyBuf.length || keyBuf[keyBuf.length - 1].d !== dirNow) keyBuf.push({ d: dirNow, t: now });
      while (keyBuf.length && now - keyBuf[0].t > 0.5) keyBuf.shift();
      var seq = keyBuf.map(function (e) { return e.d; }).join(',');
      inp.qcf = /d,df,f/.test(seq);
      inp.dashF = /f,n,f$/.test(seq) && keyBuf.length >= 3 && now - keyBuf[keyBuf.length - 3].t < 0.3;
      inp.dashB = /b,n,b$/.test(seq) && keyBuf.length >= 3 && now - keyBuf[keyBuf.length - 3].t < 0.3;
      padHit = {};
      return inp;
    }

    function makeFighter(actor, isP, prof) {
      var f = {
        actor: actor, isP: isP, prof: prof, x: 0, y: 0, vx: 0, vy: 0, dir: 1, hp: isP ? 100 : prof.hp, maxHp: isP ? 100 : prof.hp, lagHp: 0, meter: 0,
        state: 'idle', t: 0, mv: null, mvHit: false, crouch: false, blocking: false, combo: 0, juggle: 0, hits: 0, armor: 0, inv: 0, poseNow: null, poseW: 0,
        hitPose: null, cd: {}, ai: { t: 0.6, plan: null, holdBlock: 0 }, oil: 0, burn: 0
      };
      f.lagHp = f.hp; return f;
    }
    function canAct(f) { return f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || f.state === 'block' || f.state === 'dash' && f.t > 0.15; }
    function setState(f, s) { f.state = s; f.t = 0; }
    function startMove(f, m, key) {
      if (m.meter && f.meter < m.meter) return false;
      if (m.meter) f.meter -= m.meter;
      f.mv = m; f.mvKey = key; f.mvHit = false; f.hits = 0; setState(f, 'atk'); f.crouch = !!m.crouch; f.armor = m.armor || 0; f.inv = m.inv ? m.st + m.act : 0;
      if (m.lunge) f.vx = 0;
      if (m.sfx) snd(m.sfx); else snd(function () { PA.whiff(); });
      if (m.name && (f.isP || D.opp === f)) announceMove(f, m.name);
      if (m.super) {}
      return true;
    }
    function announceMove(f, name) {
      var col = f.isP ? COL.vixen : ('#' + (f.prof.color || 0xff1fcf).toString(16).padStart(6, '0'));
      cmbEl.innerHTML = '<span style="color:' + col + ';font-size:.6em;letter-spacing:.14em">' + name + '</span>';
      cmbEl.style.left = f.isP ? '12px' : 'auto'; cmbEl.style.right = f.isP ? 'auto' : '12px';
      cmbEl.classList.add('on'); clearTimeout(cmbEl._t); cmbEl._t = setTimeout(function () { cmbEl.classList.remove('on'); }, 900);
    }
    function showCombo(f) {
      if (f.combo < 2) return;
      cmbEl.style.left = f.isP ? '12px' : 'auto'; cmbEl.style.right = f.isP ? 'auto' : '12px';
      cmbEl.textContent = f.combo + ' HIT COMBO'; cmbEl.classList.add('on'); clearTimeout(cmbEl._t);
      cmbEl._t = setTimeout(function () { cmbEl.classList.remove('on'); }, 1100);
    }
    var annT = 0;
    function announce(big, small, dur) {
      annEl.innerHTML = big + (small ? '<small>' + small + '</small>' : ''); annEl.classList.add('on');
      clearTimeout(annT); if (dur !== 0) annT = setTimeout(function () { annEl.classList.remove('on'); }, (dur || 1.2) * 1000);
    }

    function worldOf(f, out) { return out.copy(D.C).addScaledVector(D.A, f.x).setY(f.y); }
    var _w1 = new V3(), _w2 = new V3();
    function spark(at, color, n, sp) { try { G.particles.burst(at, n || 14, new X.Color(color), sp || 6, 0.16, 0.35, -6, 1); } catch (e) {} }

    function doAction(f, inp) {      // shared by player and AI
      var o = f === D.p ? D.o : D.p, grounded = f.y <= 0.001;
      f.blocking = false;
      if (['atk', 'hit', 'bstun', 'rec', 'air', 'kd', 'getup', 'grab', 'grabbed', 'daze', 'ko', 'win', 'fin', 'tagin', 'tagout', 'bench'].indexOf(f.state) >= 0 || (f.state === 'dash' && f.t < 0.15)) {
        // cancels: a normal that connected (hit or block) can chain into another normal or a special
        if (f.state === 'atk' && f.mv && f.mvHit && f.t > f.mv.st && f.t < f.mv.st + f.mv.act + f.mv.rec * 0.5 && !f.mv.air) {
          var nk = pickNormal(f, inp, true);
          if (inp.sp && f.isP) { var sm = pickSpecialP(f, inp); if (sm) { startMove(f, sm, 'sp'); return; } }
          if (nk && f.mv.chain && f.chainN < 3) { f.chainN++; startMove(f, NORMALS[nk], nk); return; }
        }
        return;
      }
      if (!grounded) {             // in the air: attacks only
        if (f.state === 'jump' && !f.airAtk) {
          var ak = inp.lp ? 'jlp' : inp.hp ? 'jhp' : inp.lk ? 'jlk' : inp.hk ? 'jhk' : null;
          if (f.isP && inp.sp) { f.airAtk = 1; startMove(f, VIXEN_SP.crush, 'crush'); f.state = 'atk'; return; }
          if (ak) { f.airAtk = 1; startMove(f, NORMALS[ak], ak); }
        }
        return;
      }
      // grounded and free
      f.crouch = !!inp.down;
      if (inp.thr) { f.chainN = 0; startMove(f, NORMALS.throw, 'throw'); return; }
      if (inp.sp || (f.isP && inp.qcf && (inp.lp || inp.hp))) {
        var m = f.isP ? pickSpecialP(f, inp) : null;
        if (m) { f.chainN = 0; startMove(f, m, 'sp'); return; }
      }
      var n = pickNormal(f, inp, false);
      if (n) { f.chainN = 1; startMove(f, NORMALS[n], n); return; }
      if (inp.blk) { f.blocking = true; f.crouch = !!inp.down; if (f.state !== 'block') setState(f, 'block'); f.vx *= 0.5; return; }
      if (inp.dashF || inp.dashB) { setState(f, 'dash'); f.vx = (inp.dashF ? 7 : -6) * f.dir; snd(function () { PA.hop(); }); return; }
      if (inp.up) { setState(f, 'jump'); f.airAtk = 0; f.vy = 7.4; f.y = 0.01; f.vx = (inp.fwd ? 3.2 : inp.back ? -3.2 : 0) * f.dir; snd(function () { PA.hop(); }); return; }
      if (inp.down) { f.crouch = true; if (f.state !== 'crouch') setState(f, 'crouch'); f.vx = 0; return; }
      f.crouch = false;
      var spd = f.isP ? 2.7 : f.prof.walk * (D.enraged ? 1.2 : 1);
      if (f.oil > 0) spd *= 1.35;
      if (inp.fwd) { f.vx = spd * f.dir; if (f.state !== 'walk') setState(f, 'walk'); }
      else if (inp.back) { f.vx = -spd * 0.8 * f.dir; if (f.state !== 'walk') setState(f, 'walk'); }
      else { f.vx = f.oil > 0 ? f.vx * 0.97 : 0; if (f.state !== 'idle') setState(f, 'idle'); }
    }
    function pickNormal(f, inp, cancel) {
      var c = inp.down;
      if (inp.lp) return c ? 'clp' : 'lp';
      if (inp.hp) return c ? 'chp' : 'hp';
      if (inp.lk) return c ? 'clk' : 'lk';
      if (inp.hk) return c ? 'chk' : 'hk';
      return null;
    }
    function pickSpecialP(f, inp) {
      if (inp.down && f.meter >= 100) return VIXEN_SP.super;
      if (inp.down && inp.sp) { announce('', 'NEED A FULL METER', 0.8); return null; }
      if (inp.fwd) return VIXEN_SP.slam;
      return VIXEN_SP.blast;
    }

    // ------------------------------------------------ projectiles, fire and oil on the floor
    function fireProj(f, p) {
      var n = p.burst || 1;
      for (var i = 0; i < n; i++) {
        (function (k) {
          setTimeout(function () {
            if (!D || D.over) return;
            var mesh = new X.Mesh(p.ring ? new X.Torus(p.r, p.r * 0.22, 8, 24) : new X.Sphere(p.r, 12, 10), new X.Basic({ color: p.color, transparent: true, opacity: 0.9, blending: 2, depthWrite: false, fog: false }));
            mesh.userData.gmKeep = true; scene.add(mesh);
            D.projs.push({ f: f, x: f.x + f.dir * 0.8, y: p.burst ? 1.35 : 1.25, v: p.speed * f.dir, p: p, mesh: mesh, life: 2.2 });
          }, k * 110);
        })(i);
      }
    }
    function addFloor(kind, x0, x1) {
      var len = Math.abs(x1 - x0) + 0.4, mid = (x0 + x1) / 2;
      var mesh = new X.Mesh(new X.Plane(1, 1).rotateX(-Math.PI / 2), new X.Basic({ color: kind === 'fire' ? 0xff5a10 : 0x101820, transparent: true, opacity: kind === 'fire' ? 0.75 : 0.85, blending: kind === 'fire' ? 2 : 1, depthWrite: false, fog: false }));
      mesh.scale.set(1.4, 1, len); mesh.userData.gmKeep = true; scene.add(mesh);
      worldOf({ x: mid, y: 0.04 }, _w1); mesh.position.copy(_w1); mesh.rotation.y = Math.atan2(D.A.x, D.A.z);
      D.floors.push({ kind: kind, a: Math.min(x0, x1) - 0.2, b: Math.max(x0, x1) + 0.2, life: kind === 'fire' ? 2.8 : 5, mesh: mesh, tick: 0 });
    }

    // ------------------------------------------------ hitting
    function tryHit(a, b, m) {
      if (b.inv > 0 || b.state === 'kd' || b.state === 'ko' || (b.state === 'getup' && b.t < 0.35)) return false;
      var d = (b.x - a.x) * a.dir, by = b.y, reachUp = m.air ? 2.4 : m.aa ? 2.6 : 1.9;
      if (d < -0.3 || d > m.reach + 0.45) return false;
      if (by > reachUp && !m.dive) return false;
      if (m.lvl === 'high' && b.crouch && by <= 0.01) return false;         // highs whiff over a crouch
      if (m.grab) {
        if (by > 0.01 || b.state === 'hit') return false;
        if (m.cmd || true) return grabStart(a, b, m);
      }
      resolveHit(a, b, m);
      return true;
    }
    function blockedBy(b, m) {
      if (!(b.blocking || b.state === 'block' || b.state === 'bstun')) return false;
      if (b.y > 0.01) return false;
      if (m.lvl === 'low' && !b.crouch) return false;
      if (m.lvl === 'over' && b.crouch) return false;
      return true;
    }
    function resolveHit(a, b, m, projHit) {
      var mul = a.isP ? (S.stance === 'fury' ? 1.2 : 1) : (a.prof.dmgMul || 1) * (D.enraged ? 1.1 : 1);
      var takeMul = b.isP ? (S.stance === 'cold' ? 0.8 : S.stance === 'fury' ? 1.1 : 1) : 1;
      _w1.copy(D.C).addScaledVector(D.A, (a.x + b.x) / 2 + (b.x - a.x) * 0.25).setY(Math.max(0.8, b.y + 1.1));
      if (blockedBy(b, m)) {
        var chip = (m.name || m.proj) && !(b.isP && S.stance === 'cold') ? (m.dmg || (m.proj && m.proj.dmg) || 0) * 0.15 : 0;
        b.hp = Math.max(1, b.hp - chip);
        setState(b, 'bstun'); b.stun = m.bs || 0.2; b.vx = (m.push || 0.6) * a.dir * 2.2;
        a.meter = Math.min(100, a.meter + 2); b.meter = Math.min(100, b.meter + 4);
        spark(_w1, 0xffffff, 10, 4); snd(function () { PA.clang(); });
        D.hitstop = 0.04; a.mvHit = true;
        if (!b.isP) b.ai.blockedCount = (b.ai.blockedCount || 0) + 1;
        return 'block';
      }
      if (b.armor > 0 && b.state === 'atk' && !m.grab) {      // super armor eats one hit
        b.armor--; var ad = (m.dmg || (m.proj && m.proj.dmg) || 5) * mul * takeMul * 0.7; b.hp -= ad;
        spark(_w1, 0xffd36a, 12, 5); snd(function () { PA.impact(); }); D.hitstop = 0.05; a.mvHit = true;
        checkKO(a, b); return 'armor';
      }
      var inCombo = b.state === 'hit' || b.state === 'air';
      a.combo = inCombo ? a.combo + 1 : 1;
      var scale = Math.pow(0.86, Math.max(0, a.combo - 1));
      var dmg = (m.dmg || (m.proj && m.proj.dmg) || 5) * mul * takeMul * scale;
      b.hp -= dmg; b.combo = 0;
      a.meter = Math.min(100, a.meter + 7 * (a.isP && S.stance === 'mother' ? 1.25 : 1)); b.meter = Math.min(100, b.meter + 5);
      a.mvHit = true;
      var big = dmg >= 9;
      spark(_w1, a.isP ? 0xff2a4a : (a.prof.color || 0xff7a1f), big ? 22 : 12, big ? 8 : 5);
      snd(function () { PA.impact(); });
      D.hitstop = big ? 0.09 : 0.05; shake(big ? 0.35 : 0.15, big ? 0.25 : 0.12);
      hitFlash(b, 0xffffff, 0.1);
      if (b.state === 'atk') b.mv = null;
      var air = b.y > 0.01 || m.ln;
      if (m.kd || (air && b.juggle >= 3)) { knockdown(b, a.dir, m.ln || 4); }
      else if (air) { setState(b, 'air'); b.vy = Math.max(b.vy, m.ln || 3.5); b.y = Math.max(b.y, 0.02); b.vx = 1.6 * a.dir; b.juggle++; }
      else { setState(b, 'hit'); b.stun = m.hs || 0.35; b.vx = (m.push || 0.6) * a.dir * 2.4; b.hitPose = m.lvl === 'low' ? 'hitLow' : 'hit'; }
      if (m.shove) b.vx = m.shove * a.dir * 2;
      if (m.oil) { addFloor('oil', b.x - 1.2, b.x + 1.2); }
      showCombo(a);
      checkKO(a, b);
      return 'hit';
    }
    function knockdown(b, dir, up) { setState(b, 'kd'); b.vy = Math.max(3, up || 4); b.y = Math.max(0.02, b.y); b.vx = 3 * dir; b.juggle = 0; snd(function () { PA.impact(); }); shake(0.3, 0.2); }
    function checkKO(a, b) {
      if (b.hp > 0) return;
      b.hp = 0;
      if (b === D.o && D.o2 && D.o2.hp > 0 && !D.finish && !D.swap) {
        b.dead = true; knockdown(b, a.dir, 5); D.swap = { t: 0 };
        announce('SISTER DOWN!', D.o2.prof.name + ' SNAPS', 1.6); snd(function () { PA.scream(); }); return;
      }
      if (b === D.o && !D.finish) { D.finish = { t: 0 }; setState(b, 'daze'); b.vx = 0; b.vy = 0; b.y = 0; D.p.mv = null; setState(D.p, 'idle');
        announce(D.prof.boss ? 'FINISH HER!' : 'FINISH HIM!', 'SPECIAL UP CLOSE — DEAD AIR', 3.6); snd(function () { PA.tone('square', 90, 60, 0.8, 0.3); }); D.timeScale = 0.6; return; }
      if (b === D.p) { D.result = 'lose'; b.dead = true; knockdown(b, a.dir, 4); D.over = true; D.endT = 0; }
    }
    function grabStart(a, b, m) {
      if (b.state === 'atk' && b.mvKey === 'throw' && b.t < 0.2) { techBreak(a, b); return true; }
      setState(a, 'grab'); setState(b, 'grabbed'); a.mv = m; a.grabDmg = m.dmg || 12; b.vx = 0; a.vx = 0; D.grabTech = b.isP ? 0.28 : 0;
      snd(function () { PA.clang(); }); return true;
    }
    function techBreak(a, b) {
      setState(a, 'bstun'); setState(b, 'bstun'); a.stun = b.stun = 0.25; a.vx = -3 * a.dir; b.vx = -3 * b.dir; announce('', 'THROW BREAK', 0.7); snd(function () { PA.clang(); });
    }

    // ------------------------------------------------ the fight's update
    function stepFighter(f, dt) {
      var o = f === D.p ? D.o : D.p;
      f.t += dt; f.inv = Math.max(0, f.inv - dt);
      var grounded = f.y <= 0.001;
      if (grounded && ['idle', 'walk', 'crouch', 'block', 'bstun', 'hit'].indexOf(f.state) >= 0 || f.state === 'atk' && !f.mv) f.dir = o.x > f.x ? 1 : -1;
      if (f.state === 'atk' && f.mv) {
        var m = f.mv, t = f.t;
        if (m.lunge && t >= m.st * 0.5 && t < m.st + m.act) f.vx = m.lunge * f.dir; else if (m.lunge) f.vx *= 0.8;
        if (m.dive && t >= m.st && grounded === false && !f.dived) { f.dived = 1; f.vy = -15; f.vx = 4 * f.dir; }
        if (m.skyDive) {
          if (t < m.st && grounded) { f.vy = 11; f.y = 0.02; f.vx = 0; }
          if (t >= m.st && !f.dived) { f.dived = 1; f.vy = -14; f.vx = clamp((o.x - f.x) * 1.4, -9, 9); }
        }
        if (m.fire && t >= m.st && t < m.st + m.act) { f.fireFrom = f.fireFrom == null ? f.x : f.fireFrom; }
        if (t >= m.st && !f.fired && m.proj) { f.fired = 1; fireProj(f, m.proj); }
        var active = t >= m.st && t < m.st + m.act && !m.noHit;
        if (active && (!f.mvHit || (m.multi && f.hits < m.multi && t - (f.lastHitT || 0) > m.act / m.multi))) {
          var mm = m;
          if (m.multi) { mm = Object.assign({}, m); if (f.hits < m.multi - 1) { mm.kd = 0; mm.ln = 0; } }
          if (m.proj) {} else if (tryHit(f, o, mm)) { f.hits++; f.lastHitT = t; if (!m.multi) {} }
          if (m.multi) { f.mvHit = false; if (f.hits >= m.multi) f.mvHit = true; }
          if (m.multi && active && Math.random() < 0.5) { worldOf(f, _w2); _w2.y = 1.3; try { G.trans.ring(_w2, 0xff1fcf, 0.3, 3.2, 0.35); } catch (e) {} }
        }
        if (m.dive || m.skyDive) { if (grounded && f.dived) { shake(0.4, 0.25); worldOf(f, _w2); try { G.trans.ring(_w2, m.skyDive ? 0xffd36a : 0xff1fcf, 0.3, 3, 0.4); } catch (e) {} f.mv = null; setState(f, 'rec'); f.recT = m.rec; f.dived = 0; } }
        else if (t >= m.st + m.act + m.rec || (m.air && grounded && t > m.st)) {
          if (m.fire && f.fireFrom != null) { addFloor('fire', f.fireFrom, f.x); f.fireFrom = null; }
          f.mv = null; f.fired = 0; f.dived = 0; setState(f, grounded ? 'idle' : 'jump');
        }
      } else if (f.state === 'rec') { f.vx *= 0.8; if (f.t > f.recT) setState(f, 'idle'); }
      else if (f.state === 'hit' || f.state === 'bstun') { f.vx *= 0.86; if (f.t > f.stun) setState(f, f.crouch && f.state === 'bstun' ? 'crouch' : 'idle'); }
      else if (f.state === 'dash') { f.vx *= 0.88; if (f.t > 0.3) setState(f, 'idle'); }
      else if (f.state === 'kd') { if (grounded && f.t > 0.25) { f.vx *= 0.8; if (f.t > 1.0 && !f.dead) { setState(f, 'getup'); f.inv = 0.5; try { f.actor.anim.once('Knockdown_Recover', 0.55); } catch (e) {} } } }
      else if (f.state === 'getup') { if (f.t > 0.55) setState(f, 'idle'); }
      else if (f.state === 'tagin') {
        f.inv = 0.3; f.vx = 0; var tk = clamp(f.t / 0.45, 0, 1); f.x = lerp(f.tagFrom, f.tagTo, tk); f.zb = 1.8 * (1 - tk);
        if (tk >= 1) { f.zb = 0; setState(f, 'idle'); f.dir = D.p.x > f.x ? 1 : -1; if (f.prof.sp.tagin) startMove(f, f.prof.sp.tagin, 'tagin'); }
      }
      else if (f.state === 'air') { if (grounded && f.t > 0.1) knockdown(f, -f.dir, 1); }
      else if (f.state === 'grab') {
        if (f.t > 0.12 && D.grabTech > 0 && o.isP) { D.grabTech -= dt; if (D.pInp && D.pInp.thr) { techBreak(f, o); } }
        if (!o.isP && f.t > 0.08 && f.t < 0.12 && Math.random() < (D.prof.block * 0.35)) techBreak(f, o);
        if (f.state === 'grab' && f.t > 0.65) {
          var dm = (f.grabDmg || 12) * (f.isP ? (S.stance === 'fury' ? 1.2 : 1) : (f.prof.dmgMul || 1) * (S.stance === 'cold' ? 0.8 : 1));
          o.hp -= dm; o.x = f.x + f.dir * -1.1; knockdown(o, -f.dir, 6); setState(f, 'rec'); f.recT = 0.3;
          worldOf(o, _w2); _w2.y = 0.4; spark(_w2, f.isP ? 0xff2a4a : f.prof.color, 26, 7); shake(0.5, 0.3); D.hitstop = 0.1;
          f.meter = Math.min(100, f.meter + 8); checkKO(f, o);
        }
      } else if (f.state === 'grabbed') { var g = f === D.p ? D.o : D.p; f.x = g.x + g.dir * 0.75; f.y = Math.sin(clamp(g.t / 0.65, 0, 1) * Math.PI) * 1.6; }
      // physics
      if (f.state !== 'grabbed') {
        if (!grounded || f.vy > 0) { f.vy -= 24 * dt; f.y += f.vy * dt; if (f.y <= 0) { f.y = 0; f.vy = 0; if (f.state === 'jump') setState(f, 'idle'); } }
        f.x += f.vx * dt;
        if (grounded && f.state === 'idle' && f.oil <= 0) f.vx = 0;
      }
      if (f.state !== 'tagin') f.x = clamp(f.x, -D.half, D.half);
      f.oil = Math.max(0, f.oil - dt); f.burn = Math.max(0, f.burn - dt);
    }
    function separate() {
      var p = D.p, o = D.o, dx = o.x - p.x;
      if (Math.abs(dx) < 0.72 && Math.abs(p.y - o.y) < 1.5 && p.state !== 'grabbed' && o.state !== 'grabbed') {
        var push = (0.72 - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
        p.x -= push; o.x += push;
        if (Math.abs(p.x) >= D.half) o.x = p.x + 0.72 * (dx >= 0 ? 1 : -1);
        if (Math.abs(o.x) >= D.half) p.x = o.x - 0.72 * (dx >= 0 ? 1 : -1);
      }
    }
    function stepProjectiles(dt) {
      D.projs = D.projs.filter(function (q) {
        q.x += q.v * dt; q.life -= dt;
        worldOf({ x: q.x, y: q.y }, _w1); q.mesh.position.copy(_w1); q.mesh.rotation.y = Math.atan2(D.A.x, D.A.z); q.mesh.rotation.z += dt * 8;
        var tgt = q.f === D.p ? D.o : D.p, gone = q.life <= 0 || Math.abs(q.x) > D.half + 1;
        // clash with an opposing projectile
        D.projs.forEach(function (r) { if (r !== q && r.f !== q.f && Math.abs(r.x - q.x) < 0.5 && !r.dead) { r.dead = q.dead = 1; spark(_w1, 0xffffff, 18, 6); } });
        if (!gone && !q.dead && Math.abs(tgt.x - q.x) < 0.5 + q.p.r && tgt.y < 1.9 && tgt.inv <= 0 && tgt.state !== 'kd') {
          var m = { dmg: q.p.dmg, lvl: 'mid', hs: 0.4, bs: 0.2, push: 0.8, proj: q.p, shove: q.p.shove, name: 1 };
          resolveHit(q.f, tgt, m, true); q.dead = 1;
        }
        if (gone || q.dead) { scene.remove(q.mesh); return false; }
        return true;
      });
      D.floors = D.floors.filter(function (z) {
        z.life -= dt; z.mesh.material.opacity = Math.min(z.kind === 'fire' ? 0.75 : 0.85, z.life);
        if (z.kind === 'fire') { z.mesh.material.opacity *= 0.7 + Math.random() * 0.3; if (Math.random() < 0.3) { worldOf({ x: lerp(z.a, z.b, Math.random()), y: 0.2 }, _w1); spark(_w1, 0xff7a1f, 2, 2); } }
        [D.p, D.o].forEach(function (f) {
          if (f.x > z.a && f.x < z.b && f.y < 0.2) {
            if (z.kind === 'oil') f.oil = 0.4;
            else if (z.kind === 'fire' && f.burn <= 0 && f !== D.o) { f.burn = 0.5; f.hp -= 3 * (S.stance === 'cold' ? 0.8 : 1); hitFlash(f, 0xff7a1f, 0.12); spark(_w1, 0xff7a1f, 8, 3); checkKO(D.o, f); }
          }
        });
        if (z.life <= 0) { scene.remove(z.mesh); return false; }
        return true;
      });
    }

    // ------------------------------------------------ the AI
    function aiStep(f, dt) {
      var p = D.p, A = f.ai, d = Math.abs(p.x - f.x), prof = D.prof, inp = { fwd: 0, back: 0, up: 0, down: 0, lp: 0, hp: 0, lk: 0, hk: 0, thr: 0, sp: 0, blk: 0 };
      A.t -= dt; A.holdBlock = Math.max(0, A.holdBlock - dt);
      var pAtk = p.state === 'atk' && p.mv && p.t < p.mv.st + p.mv.act && d < (p.mv.reach || 1.3) + 0.9;
      var pProj = D.projs.some(function (q) { return q.f === p && Math.abs(q.x - f.x) < 3.2 && Math.sign(q.v) === Math.sign(f.x - q.x); });
      if ((pAtk || pProj) && !A.decidedBlock) { A.decidedBlock = 1; if (Math.random() < prof.block * (D.enraged ? 1.2 : 1)) { A.holdBlock = 0.45; A.crouchBlock = p.mv && p.mv.lvl === 'low'; } }
      if (!pAtk && !pProj) A.decidedBlock = 0;
      if (A.holdBlock > 0 && canAct(f)) { inp.blk = 1; inp.down = A.crouchBlock ? 1 : 0; return inp; }
      if (A.plan) { var pl = A.plan; pl.t -= dt; Object.keys(pl.inp).forEach(function (k) { inp[k] = pl.inp[k]; }); if (pl.t <= 0) A.plan = null; return inp; }
      if (A.t > 0 || !canAct(f)) {
        if (canAct(f) && f.state === 'walk') inp.fwd = d > 1.1 ? 1 : 0;
        return inp;
      }
      A.t = prof.react + Math.random() * 0.25 * (D.enraged ? 0.6 : 1);
      var sp = prof.sp, r = Math.random(), use = function (key) { var m = sp[key]; if (!m || (f.cd[key] || 0) > D.clock) return false; f.cd[key] = D.clock + 2.2 + Math.random() * 1.5; f.chainN = 0; startMove(f, m, key); return true; };
      if (p.y > 0.6 && d < 2.6 && p.vy < 3 && Math.random() < 0.5) { f.chainN = 1; startMove(f, NORMALS.chp, 'chp'); return inp; }   // anti-air
      if (d > 3.6) {
        if (r < 0.32 && (use('cannon') || use('rifle') || use('gust'))) return inp;
        if (r < 0.45 && (use('dive') || use('inferno') || use('tackle'))) return inp;
        A.plan = { t: 0.5 + Math.random() * 0.5, inp: { fwd: 1 } }; return inp;
      }
      if (d > 1.55) {
        if (r < 0.2 && (use('lance') || use('traction') || use('inferno') || use('tackle'))) return inp;
        if (r < 0.3 && (use('cannon') || use('rifle') || use('gust'))) return inp;
        if (r < 0.4) { A.plan = { t: 0.4, inp: { up: 1, fwd: 1 } }; A.jumpAtk = 1; return inp; }
        if (r < 0.48) { f.chainN = 1; startMove(f, NORMALS.hk, 'hk'); return inp; }
        A.plan = { t: 0.35 + Math.random() * 0.4, inp: r < 0.9 ? { fwd: 1 } : { back: 1 } }; return inp;
      }
      // close
      var pBlocks = (f.ai.blockedCount || 0) > 2 || p.state === 'block';
      if (pBlocks && r < 0.35) { f.ai.blockedCount = 0; if (use('clinch')) return inp; f.chainN = 0; startMove(f, NORMALS.throw, 'throw'); return inp; }
      if (r < 0.28) { f.chainN = 1; startMove(f, NORMALS.lp, 'lp'); A.chainNext = Math.random() < 0.7 ? (Math.random() < 0.5 ? 'hp' : 'hk') : null; return inp; }
      if (r < 0.42) { f.chainN = 1; startMove(f, NORMALS.chk, 'chk'); return inp; }
      if (r < 0.54) { f.chainN = 1; startMove(f, NORMALS.hp, 'hp'); return inp; }
      if (r < 0.62) { f.chainN = 1; startMove(f, NORMALS.clk, 'clk'); A.chainNext = 'chk'; return inp; }
      if (r < 0.72 && (use('lance') || use('clinch') || use('tackle') || use('traction'))) return inp;
      if (r < 0.84) { A.holdBlock = 0.5; return inp; }
      A.plan = { t: 0.35, inp: { back: 1 } }; return inp;
    }
    function aiChain(f) {           // follow-ups after a connected normal
      var A = f.ai;
      if (A.chainNext && f.state === 'atk' && f.mv && f.mvHit && f.t > f.mv.st + f.mv.act * 0.5 && f.chainN < 3) {
        var k = A.chainNext; A.chainNext = null; f.chainN++; startMove(f, NORMALS[k], k);
      }
      if (A.jumpAtk && f.state === 'jump' && f.vy < 1.5 && !f.airAtk) { A.jumpAtk = 0; f.airAtk = 1; startMove(f, NORMALS.jhk, 'jhk'); }
    }

    // ------------------------------------------------ how a fighter looks this frame
    function poseFor(f) {
      var s = f.state, m = f.mv, crouchy = f.crouch;
      if (s === 'atk' && m) {
        var t = f.t, wP = POSE[m.w] || POSE.guard, hP = POSE[m.pose] || POSE.guard;
        if (t < m.st) return mix(crouchy && m.crouch ? POSE.crouch : POSE.guard, wP, clamp(t / Math.max(0.01, m.st * 0.8), 0, 1));
        if (t < m.st + m.act) return mix(wP, hP, clamp((t - m.st) / Math.max(0.03, Math.min(0.08, m.act)), 0, 1));
        return mix(hP, m.crouch ? POSE.crouch : POSE.guard, clamp((t - m.st - m.act) / Math.max(0.05, m.rec), 0, 1));
      }
      if (s === 'block' || (s === 'bstun' && f.blocking !== false)) return crouchy ? POSE.cblock : POSE.block;
      if (s === 'bstun') return crouchy ? POSE.cblock : POSE.block;
      if (s === 'crouch') return POSE.crouch;
      if (s === 'hit') return POSE[f.hitPose] || POSE.hit;
      if (s === 'air' || s === 'kd' || s === 'ko') return POSE.hit;
      if (s === 'jump') return POSE.jump;
      if (s === 'grab') return f.t < 0.3 ? POSE.grab : POSE.heave;
      if (s === 'grabbed') return POSE.hit;
      if (s === 'daze' || s === 'fin') return POSE.daze;
      if (s === 'win') return POSE.win;
      if (s === 'bench' || s === 'tagout') return f.assistT && D && D.clock < (f.assistPoseT || 0) ? POSE.cannon : POSE.guard;
      if (s === 'tagin') return POSE.jump;
      if (s === 'dash') return mix(POSE.guard, POSE.slam, 0.4);
      return POSE.guard;
    }
    function setFlash(f, v, col) { (f.actor.gm4mats || []).forEach(function (m) { if (!m.emissive) return; if (m.userData.e0 == null) { m.userData.e0 = m.emissive.getHex(); m.userData.ei0 = m.emissiveIntensity; } if (v > 0) { if (col != null) m.emissive.setHex(col); m.emissiveIntensity = v * 1.6; } else { m.emissive.setHex(m.userData.e0); m.emissiveIntensity = m.userData.ei0; } }); (f.actor.cm.mats || []).forEach(function (m) { var u = m.userData; if (u && u.flash) { u.flash.value = v; if (col != null && u.flashColor) u.flashColor.value.setHex(col); } }); }
    function hitFlash(f, col, t) { f.flashT = t; f.flashMax = t; setFlash(f, 0.85, col); }
    function flashTick(f, dt) { if (f.flashT > 0) { f.flashT -= dt; setFlash(f, f.flashT > 0 ? 0.85 * f.flashT / f.flashMax : 0); } }
    var _wp = new V3();
    function render(f, dt) {
      var a = f.actor, cm = a.cm;
      worldOf(f, _wp); if (f.zb) _wp.addScaledVector(D.N, -f.zb);
      a.pos.set(_wp.x, 0, _wp.z); a.y = f.y;
      var head = Math.atan2(D.A.x, D.A.z) + (f.dir > 0 ? 0 : Math.PI);
      if (f.state === 'atk' && f.mv && f.mv.spin && f.t > f.mv.st && f.t < f.mv.st + f.mv.act) head += (f.t - f.mv.st) / f.mv.act * Math.PI * 4;
      a.heading = head; cm.root.rotation.y = head;
      cm.root.position.set(_wp.x, f.y, _wp.z);
      // lying down
      var lie = 0;
      if (f.state === 'kd' || f.state === 'ko' || (f.dead && f === (D && D.o2))) lie = f.state === 'kd' || f.state === 'ko' ? clamp((f.t - 0.05) / 0.25, 0, 1) * (f.y < 0.3 ? 1 : 0.6) : 1;
      else if (f.state === 'getup') lie = 1 - clamp(f.t / 0.5, 0, 1);
      else if (f.state === 'air') lie = 0.45;
      cm.pivot.rotation.x = -1.45 * lie; cm.pivot.position.y = 0.15 * lie;
      if (f.state === 'daze' || f.state === 'fin') cm.pivot.rotation.z = Math.sin(D.clock * 3) * 0.08; else cm.pivot.rotation.z = 0;
      animTick(a, dt);
      pinHips(a);
      var target = poseFor(f);
      f.poseNow = mix(f.poseNow || target, target, Math.min(1, dt * (f.state === 'atk' ? 30 : 14)));
      var extra = f.state === 'daze' ? { tw: Math.sin(D.clock * 2.4) * 0.25 } : null;
      if (!(S.dbgNoPose && S.dbgNoPose[f.isP ? 'p' : 'o'])) applyPose(a, f.poseNow, lie > 0.5 ? 0.6 : 0.92, extra);
      flashTick(f, dt);
      // keep the skates on the floor
      cm.root.updateMatrixWorld(true);
      if (f.y <= 0.001 && lie < 0.05 && f.state !== 'grabbed') {
        if (f.baseLow == null) f.baseLow = lowestY(a) - cm.root.position.y;
        var low = lowestY(a) - cm.root.position.y;
        cm.root.position.y = f.y + (f.baseLow - low) * 0.9;
      }
    }

    // ------------------------------------------------ the fight
    function updHud() {
      var p = D.p, o = D.o;
      p.lagHp = Math.max(p.hp, p.lagHp - 30 * 0.016); o.lagHp = Math.max(o.hp, o.lagHp - 30 * 0.016);
      hud.p1h.style.width = (clamp(p.hp / p.maxHp, 0, 1) * 100) + '%'; hud.p1s.style.width = (clamp(p.lagHp / p.maxHp, 0, 1) * 100) + '%';
      hud.p2h.style.width = (clamp(o.hp / o.maxHp, 0, 1) * 100) + '%'; hud.p2s.style.width = (clamp(o.lagHp / o.maxHp, 0, 1) * 100) + '%';
      hud.p1h.style.background = p.hp / p.maxHp < 0.25 ? '#ff2a4a' : '#ffd36a'; hud.p2h.style.background = o.hp / o.maxHp < 0.25 ? '#ff2a4a' : '#ffd36a';
      hud.p1m.querySelector('em').style.width = p.meter + '%'; hud.p2m.querySelector('em').style.width = o.meter + '%';
      hud.p1m.classList.toggle('full', p.meter >= 100); hud.p2m.classList.toggle('full', o.meter >= 100);
      tmEl.textContent = Math.max(0, Math.ceil(D.timer));
      if (D.o2) {
        hud.tg.classList.add('on'); hud.tg.classList.toggle('out', D.o2.hp <= 0);
        hud.tgn.textContent = D.o2.prof.name + (D.o2.state === 'bench' && D.o2.hp > 0 ? ' · APRON' : ''); hud.tgn.style.color = '#' + D.o2.prof.color.toString(16).padStart(6, '0');
        hud.p3h.style.width = (clamp(D.o2.hp / D.o2.maxHp, 0, 1) * 100) + '%';
      } else hud.tg.classList.remove('on');
      if (D.spBtn) D.spBtn.classList.toggle('full', p.meter >= 100);
    }
    function duelCam(dt) {
      var p = D.p, o = D.o, mid = (p.x + o.x) / 2, sep = Math.abs(p.x - o.x);
      var portrait = innerHeight > innerWidth, hs = D.hs || 1, fov = portrait ? 66 : 50, fr = fov * Math.PI / 360, aspect = innerWidth / Math.max(1, innerHeight);
      var hHalf = Math.atan(Math.tan(fr) * aspect), needW = (sep / 2 + 0.95 * hs) / Math.tan(hHalf), needH = 1.45 * hs / Math.tan(fr);
      var dist = clamp(Math.max(needW, needH), 3 * hs, 12), hy = 1.08 * hs + Math.max(p.y, o.y) * 0.4;
      if (D.camOverride) { D.camOverride(dt); return; }
      camLookT.copy(D.C).addScaledVector(D.A, mid).setY(hy);
      camPosT.copy(camLookT).addScaledVector(D.N, dist); camPosT.y = hy + 0.22;
      camRate = 5; S.fov = fov;
    }
    function duelFrame(rawDt) {
      if (!D) return;
      var dt = rawDt * (D.timeScale || 1);
      D.clock += dt;
      if (D.intro > 0) { D.intro -= rawDt; render(D.p, dt); render(D.o, dt); if (D.o2) render(D.o2, dt); duelCam(dt); camTick(rawDt); updHud(); return; }
      if (D.hitstop > 0) { D.hitstop -= rawDt; render(D.p, 0); render(D.o, 0); if (D.o2) render(D.o2, 0); camTick(rawDt); return; }
      var p = D.p, o = D.o;
      if (!D.over && !D.finish) {
        D.timer -= dt;
        if (D.timer <= 0) { D.timer = 0; var oT = D.o2 ? (o.hp + D.o2.hp) / (o.maxHp + D.o2.maxHp) : o.hp / o.maxHp; if (p.hp / p.maxHp >= oT) { o.hp = 0; o.dead = true; D.result = 'win'; D.over = true; D.endT = 0; knockdown(o, p.dir, 3); announce('TIME', 'VIXEN WINS', 2); } else { D.result = 'lose'; p.dead = true; D.over = true; D.endT = 0; knockdown(p, o.dir, 3); announce('TIME', '', 2); } }
      }
      var pin = readInput(p); D.pInp = pin;
      if (!D.over) {
        if (D.finish) {
          D.finish.t += rawDt;
          if (canAct(p) && pin.sp && Math.abs(o.x - p.x) < 3.2) { startFinisher(); }
          else doAction(p, pin);
          if (!D.fin && D.finish.t > 4.5) { o.dead = true; D.result = 'win'; D.over = true; D.endT = 0; knockdown(o, p.dir, 3); announce('VIXEN WINS', '', 2); D.timeScale = 1; }
          if (!D.fin && (o.state === 'hit' || o.state === 'kd' || o.state === 'air')) { o.dead = true; D.result = 'win'; D.over = true; D.endT = 0; if (o.state !== 'kd') knockdown(o, p.dir, 4); announce('VIXEN WINS', '', 2); D.timeScale = 1; }
        } else {
          doAction(p, pin);
          var ain = aiStep(o, dt); doAction(o, ain); aiChain(o);
          if (D.o2) tagTick(dt);
        }
      }
      o = D.o;      // a tag can swap who's in the ring
      stepFighter(p, dt); if (!D.fin) stepFighter(o, dt);
      if (D.o2) benchStep(D.o2, dt);
      separate(); stepProjectiles(dt);
      if (!D.enraged && D.prof.boss && !D.prof.noEnrage && o.hp / o.maxHp < 0.4 && o.hp > 0) { D.enraged = true; announce('', 'FALCON TAKES TO THE SKY', 1.6); snd(function () { PA.scream(); }); }
      if (D.fin) D.fin(rawDt);
      render(p, dt); render(o, dt); if (D.o2) render(D.o2, dt);
      duelCam(dt); camTick(rawDt); updHud();
      if (D.over) {
        D.endT += rawDt;
        if (D.endT > 0.6 && !D.winPosed) { D.winPosed = 1; var w = D.result === 'win' ? p : o; w.mv = null; w.y = 0; setState(w, 'win'); try { w.actor.anim.once('Taunt', 1.6); } catch (e) {} if (D.result === 'lose') enemyFinisher(); }
        if (D.endT > (D.result === 'lose' ? 3.4 : 2.4) && !D.resolved) { D.resolved = 1; D.done(D.result); }
      }
    }
    // ------------------------------------------------ tag team: one sister in the ring, one on the apron
    function doTag(forced) {
      var out = D.o, inn = D.o2;
      if (!forced) { setState(out, 'tagout'); out.tagFrom = out.x; out.mv = null; out.vx = 0; out.vy = 0; out.y = 0; out.regenCap = Math.min(out.maxHp, out.hp + out.maxHp * 0.18); out.assistT = D.clock + 5; }
      else { out.zb = out.zb || 0; }
      setState(inn, 'tagin'); inn.tagFrom = D.benchX; inn.tagTo = clamp(D.p.x + (D.benchX > D.p.x ? 2.4 : -2.4), -D.half + 0.6, D.half - 0.6); inn.vx = 0; inn.vy = 0; inn.y = 0; inn.mv = null;
      D.o = inn; D.o2 = out; D.prof = inn.prof;
      hud.p2n.textContent = inn.prof.name; hud.p2n.style.color = '#' + inn.prof.color.toString(16).padStart(6, '0');
      announce(forced ? 'NO MERCY!' : 'TAG!', inn.prof.name + ' IN', 0.9); snd(function () { PA.clang(); PA.hop(); });
      D.tagCd = D.clock + 7; D.nextTag = D.clock + 15 + Math.random() * 8;
    }
    function tagTick(dt) {
      var o = D.o, o2 = D.o2, p = D.p;
      if (D.swap) { D.swap.t += dt; if (D.swap.t > 1.1) { D.swap = null; D.enraged = true; o.zb = 0; doTag(true); } return; }
      if (o2.state === 'bench' && o2.hp > 0 && !D.finish && canAct(o) && o.y <= 0.001 && D.clock > (D.tagCd || 0) && Math.abs(p.x - o.x) > 1.3 &&
        ((o.hp / o.maxHp < 0.42 && o2.hp > o.hp + 10) || D.clock > (D.nextTag || 0))) doTag(false);
    }
    function benchStep(f, dt) {
      f.t += dt; f.inv = 1; f.vx = 0;
      if (f.dead) { setState(f, 'ko'); f.t = 1; f.zb = Math.min(1.6, (f.zb || 0) + dt * 0.8); f.y = 0; return; }
      f.dir = D.p.x > f.x ? 1 : -1;
      if (f.state === 'tagout') { var k = clamp(f.t / 0.5, 0, 1); f.x = lerp(f.tagFrom, D.benchX, k); f.zb = 1.8 * k; f.y = 0; if (k >= 1) setState(f, 'bench'); return; }
      if (f.state !== 'bench') return;
      if (f.hp > 0 && f.hp < (f.regenCap || 0)) f.hp = Math.min(f.regenCap, f.hp + 2.2 * dt);       // she catches her breath on the apron
      var as = f.prof.sp.assist;
      if (as && f.hp > 0 && !D.finish && !D.over && D.clock > (f.assistT || 0) && p0(D.p)) {
        f.assistT = D.clock + 8 + Math.random() * 4; f.assistPoseT = D.clock + 0.9;
        hitFlash(f, f.prof.color, 0.35); announceMove(f, 'SISTER ASSIST · ' + as.name);
        setTimeout(function () { if (D && !D.over && D.o2 === f && f.state === 'bench') { var x0 = f.x; f.x = clamp(f.x, -D.half, D.half); fireProj(f, as.proj); f.x = x0; } }, 380);
      }
    }
    function p0(p) { return p.state !== 'kd' && p.state !== 'grabbed' && !p.dead; }
    function startFinisher() {
      var p = D.p, o = D.o, t = 0, phase = 0;
      D.fin = function (dt) {
        t += dt;
        if (phase === 0) { phase = 1; setState(p, 'atk'); p.mv = { pose: 'scream', w: 'blastW', st: 0.4, act: 2.2, rec: 0.5, noHit: 1 }; setState(o, 'fin'); D.timeScale = 1; announce('DEAD AIR', 'FINISHER', 2.2); snd(function () { PA.tone('sine', 60, 30, 1.2, 0.4); }); }
        if (t > 0.4 && t < 1.6) { o.y = Math.min(2.2, o.y + dt * 2.2); o.x += (p.dir * 1.6 + p.x - o.x) * dt * 0.5; if (Math.random() < 0.5) { worldOf(p, _w2); _w2.y = 1.3; try { G.trans.ring(_w2, 0xff1fcf, 0.4, 4, 0.4); } catch (e) {} } shake(0.12, 0.1); }
        if (t > 1.0 && phase === 1) { phase = 2; snd(function () { PA.scream(); }); }
        if (t > 1.6 && phase === 2) { phase = 3; flashWhite(0.18); worldOf(o, _w2); _w2.y = o.y + 1; spark(_w2, 0xffffff, 40, 10); spark(_w2, 0xff1fcf, 40, 8); shake(0.8, 0.5); snd(function () { PA.impact(); PA.clang(); }); hitFlash(o, 0xffffff, 0.35); }
        if (t > 1.8 && phase === 3) { phase = 4; o.dead = true; knockdown(o, p.dir, 2); }
        if (t > 2.0) { if (o.y > 0) { o.vy -= 24 * dt; o.y = Math.max(0, o.y + o.vy * dt); } }
        if (t > 2.6 && phase === 4) { phase = 5; D.result = 'win'; D.over = true; D.endT = 0.3; announce('VIXEN WINS', 'DEAD AIR', 2); D.fin = null; }
        // camera swings low around the two of them
        D.camOverride = phase < 5 ? function () { var mid = (p.x + o.x) / 2; camLookT.copy(D.C).addScaledVector(D.A, mid).setY((1.25 + o.y * 0.7) * (D.hs || 1)); camPosT.copy(camLookT).addScaledVector(D.N, (4.6 - t * 0.4) * (D.hs || 1)).addScaledVector(D.A, -p.dir * (0.8 + t * 0.7)); camPosT.y = 0.7 + t * 0.25; camRate = 3; } : null;
      };
    }
    function enemyFinisher() {
      var o = D.o, p = D.p, name = D.prof.finisher || 'FINISHED';
      announce(name, D.prof.name + ' WINS', 2.6);
      setState(o, 'atk'); o.mv = { pose: D.prof.id === 'falcon' || D.prof.id === 'twist' ? 'lance' : 'cannon', w: 'heave', st: 0.5, act: 1.2, rec: 0.4, noHit: 1 };
      setTimeout(function () {
        if (!D) return;
        worldOf(p, _w2); _w2.y = 0.6;
        spark(_w2, D.prof.color, 50, 9); try { G.trans.ring(_w2, D.prof.color, 0.4, 5, 0.6); G.trans.flash(_w2, D.prof.color, 0.4, 2.6, 0.3); } catch (e) {}
        if (D.prof.id === 'cinder' || D.prof.id === 'slick' || D.prof.id === 'tangle') addFloor('fire', p.x - 1.5, p.x + 1.5);
        shake(0.6, 0.4); snd(function () { PA.impact(); PA.tone('sawtooth', 160, 40, 0.8, 0.35); });
      }, 650);
    }
    var whiteEl = document.createElement('div'); whiteEl.style.cssText = 'position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .25s;z-index:27'; app.appendChild(whiteEl);
    function flashWhite(s) { whiteEl.style.transition = 'none'; whiteEl.style.opacity = '0.92'; requestAnimationFrame(function () { whiteEl.style.transition = 'opacity ' + (s * 4) + 's'; whiteEl.style.opacity = '0'; }); }

    // start a fight with an arena actor; resolves 'win' or 'lose'
    function duel(oppActor, prof, partner) {
      return new Promise(function (resolve) {
        // fight line: along the dock lane, centred near Vixen, camera toward the open middle
        var C0 = new V3(clamp(V.pos.x, -4, 4), 0, V.pos.z + 1.4);
        var N = new V3(C0.x > 0 ? -1 : 1, 0, 0), A = new V3().crossVectors(new V3(0, 1, 0), N);
        D = {
          A: A, C: C0, N: N, half: 5.6, clock: 0, timer: 75, prof: prof, projs: [], floors: [], hitstop: 0, intro: 2.4, timeScale: 1, over: false, finish: null,
          p: makeFighter(V, true, null), o: makeFighter(oppActor, false, prof), done: null
        };
        D.hs = Math.max(1, (oppActor.cm.height || 1.8) / 1.9);
        var st = innerHeight > innerWidth ? 1.5 : 2.2; D.p.x = -st; D.o.x = st; D.p.dir = 1; D.o.dir = -1;
        if (partner) {           // tag team: the partner waits on the apron behind her sister's corner
          D.o2 = makeFighter(partner.actor, false, partner.prof); D.benchX = D.half + 0.9;
          D.o2.x = D.benchX; D.o2.zb = 1.8; D.o2.dir = -1; setState(D.o2, 'bench'); D.o2.assistT = 6; D.o2.regenCap = 0;
          D.timer = 99; D.nextTag = 13 + Math.random() * 5; D.tagCd = 6;
        }
        if (S.stance === 'mother') D.p.meter = 50;
        stEl.textContent = S.stance ? TAG[S.stance][0] + ' · ' + (S.stance === 'cold' ? 'TAKE LESS DAMAGE' : S.stance === 'fury' ? 'HIT HARDER' : 'METER HALF FULL') : '';
        stEl.style.color = S.stance ? TAG[S.stance][1] : '#fff';
        hud.p2n.textContent = prof.name; hud.p2n.style.color = '#' + prof.color.toString(16).padStart(6, '0');
        $('.p1n').style.color = COL.vixen;
        var fighters = partner ? [V, oppActor, partner.actor] : [V, oppActor];
        fighters.forEach(function (a) { resetVisual(a); a.cm.root.visible = true; a.vel.set(0, 0, 0); a.gm4rig = null; });
        isolate(fighters); hideDecor(fighters.slice(1));
        document.body.classList.remove('gm4-story'); document.body.classList.add('gm4-duel'); keyOn(true);
        G.setState('gm4_duel');
        buildPad(); padState = {}; padHit = {};
        announce('VIXEN <span style="color:#ff1fcf">vs</span> ' + (partner ? prof.name + ' & ' + partner.prof.name : prof.name), prof.full + (partner ? ' · TAG TEAM' : ''), 1.7);
        setTimeout(function () { if (D) { announce('FIGHT!', '', 0.8); snd(function () { PA.waveStart(); }); } }, 1750);
        render(D.p, 0); render(D.o, 0); if (D.o2) render(D.o2, 0); duelCam(0); camSnap();
        D.done = function (res) {
          D.projs.forEach(function (q) { scene.remove(q.mesh); }); D.floors.forEach(function (z) { scene.remove(z.mesh); });
          document.body.classList.remove('gm4-duel'); annEl.classList.remove('on'); cmbEl.classList.remove('on'); setFlash(D.p, 0); setFlash(D.o, 0); if (D.o2) setFlash(D.o2, 0); hud.tg.classList.remove('on');
          var r = res; D = null; resolve(r);
        };
        runLoop('duel', duelFrame);
      });
    }

    // ============================================================ the story
    var CAST = { vixen: 'VIXEN', kailee: 'KAILEE', brianna: 'BRIANNA', payton: 'PAYTON', cinder: 'CINDER', slick: 'SLICK', falcon: 'FALCON', twist: 'TWIST', tangle: 'TANGLE', echo: 'ECHO', juno: 'JUNO' };
    function L(id, text, o) { var r = { speakerId: id, speakerName: CAST[id] || id.toUpperCase(), text: text, emotion: (o && o.emotion) || 'tactical' }; if (o) Object.keys(o).forEach(function (k) { r[k] = o[k]; }); return r; }
    var SCRIPT = {
      intro: [
        { narr: 'Twenty years ago, Vixen hung up her wheels.' },
        { narr: 'Then the Iron Rose Syndicate wrote her daughters’ names on Blood Contracts — signed into the Circuit, payable in blood.' },
        { narr: 'Kailee. Brianna. Payton.\nTonight, their mother comes out of retirement.' },
        L('vixen', 'Iron Rose! You put my girls’ names in blood. I came to tear those contracts up.', { emotion: 'fury' }),
        L('kailee', 'Mama… you weren’t supposed to come. They’ll write your name next.', { emotion: 'scared' }),
        { choice: [
          { stance: 'cold', text: 'Let them try. I’ve buried better than the Iron Rose.', reply: [L('kailee', 'There she is. The one they still whisper about.')] },
          { stance: 'fury', text: 'Then they’d better write fast. I’m not leaving without you.', reply: [L('kailee', 'Okay. Okay — we ride.')] },
          { stance: 'mother', text: 'Look at me, baby. We go home together, or nobody goes home.', reply: [L('kailee', '…Together. Like before.')] }
        ] },
        L('brianna', 'Three contracts, three holders. Cinder’s got Payton’s. Slick’s got mine.'),
        L('payton', 'And Falcon holds Kailee’s. Beat a holder one-on-one and the contract burns.'),
        L('vixen', 'Then we take them one at a time. Stay on my wheels, girls.', { keep: 1 })
      ],
      cinder: {
        pre: [
          L('cinder', 'Dolls! Off the boards — this one’s mine.'),
          L('cinder', 'Retired, right? Should’ve stayed in the rocking chair, Vixen. Your girl’s contract is burning a hole in my pocket.'),
          L('payton', 'Mama, that’s him. He’s got my name.', { emotion: 'scared' }),
          { choice: [
            { stance: 'cold', text: 'Hand it over and you walk off this dock.', reply: [L('cinder', 'Walk? I’m gonna melt your wheels to the planks.')] },
            { stance: 'fury', text: 'You touched my daughter’s name. Now I touch you.', reply: [L('cinder', 'Ha! There’s the old Vixen. Come get burned.')] },
            { stance: 'mother', text: 'Payton, baby, look away. Mama’s handling this.', reply: [L('cinder', 'Sweet. I’ll make it quick, then.')] }
          ] }
        ],
        post: [
          L('cinder', 'It’s… just paper…'),
          L('vixen', 'It’s my daughter.', { keep: 1 }),
          L('payton', 'It’s burning — my contract’s burning! Mama, I’m free!', { emotion: 'hyped' })
        ]
      },
      slick: {
        pre: [
          L('slick', 'Smooth work on Cinder. Shame the floor’s about to get slippery.'),
          L('brianna', 'Slick holds my contract, Mama. He fights dirty. Watch the oil.'),
          { choice: [
            { stance: 'cold', text: 'I’ve skated on worse than oil.', reply: [L('slick', 'Not on my track you haven’t.')] },
            { stance: 'fury', text: 'Bri, hold my earrings.', reply: [L('brianna', 'Oh, she’s mad mad.'), L('slick', '…Uh-oh.')] },
            { stance: 'mother', text: 'Bombshell, you stay behind me this time.', reply: [L('slick', 'Behind you is where she’ll watch you fall.')] }
          ] }
        ],
        post: [
          L('slick', 'Traction… lost…'),
          L('brianna', 'Contract’s ash! Mama, that was beautiful.', { emotion: 'hyped' }),
          L('vixen', 'One more. Where’s Falcon?', { keep: 1 })
        ]
      },
      falcon: {
        pre: [
          L('falcon', 'The retired queen. The Circuit loves a comeback, Vixen. It loves a funeral more.'),
          L('kailee', 'She signed me the night they took the others, Mama. I watched her do it.'),
          { choice: [
            { stance: 'cold', text: 'You built your wings on my daughters’ backs. I’m here to clip them.', reply: [L('falcon', 'Then come, Vixen. The sky’s the limit.')] },
            { stance: 'fury', text: 'Get down here.', reply: [L('falcon', 'Make me.')] },
            { stance: 'mother', text: 'Kailee, behind me. Whatever happens, you run home.', reply: [L('kailee', 'Not without you. Not this time.'), L('falcon', 'How touching. I’ll take you both.')] }
          ] }
        ],
        post: [
          L('falcon', 'You think… this ends with me? Thorn holds the Circuit…'),
          L('kailee', 'It’s burning! Mama — all three of us are free!', { emotion: 'hyped' }),
          L('juno', 'Hyperdrive gate’s open. The Pink Vipers run that deck — and they work for Thorn.', { radio: 1 }),
          L('vixen', 'Then the Vipers are next. Generation Mayhem — roll out.', { keep: 1 })
        ]
      },
      // LEVEL 3 · THE FOUNDRY — placeholder dialogue (Misty: rewrite freely)
      sisters: {
        pre: [
          L('twist', 'Look, Tangle. The retired queen skated all the way down to the furnace.'),
          L('tangle', 'Cinder’s dolls couldn’t stop her. Cute. We’re not dolls.'),
          L('payton', 'Mama, that’s the Twisted Sisters. They tag in and out — you never fight a fresh one twice.', { emotion: 'scared' }),
          { choice: [
            { stance: 'cold', text: 'Two of you. Should’ve brought more.', reply: [L('tangle', 'Ooh. She’s funny, Twist.')] },
            { stance: 'fury', text: 'You want my girls? You go through me. Both of you.', reply: [L('twist', 'That’s the idea, Mama.')] },
            { stance: 'mother', text: 'Girls, stay back. Whatever happens, you look after each other.', reply: [L('twist', 'Sisters looking out for sisters. We do that too.')] }
          ] },
          L('tangle', 'Tag in, tag out, Vixen. We never get tired. You will.')
        ],
        post: [
          L('twist', 'Tangle… get up…', { wide: 1 }),
          L('tangle', 'Can’t… she hits like a mother…', { wide: 1 }),
          L('kailee', 'The furnace is going dark, Mama. Whatever they were forging down here — it’s done.', { emotion: 'hyped' }),
          L('vixen', 'Nobody chains my family. Not in blood, not in fire.', { keep: 1 })
        ]
      }
    };

    function cast(opp, extra) {
      var list = [V, G.kailee].concat((G.allies || []).map(function (a) { return a.a; }));
      if (opp) list.push(opp);
      (extra || []).forEach(function (a) { list.push(a); });
      return list.filter(Boolean);
    }
    function stageScene(opp, extra) {            // everyone faces the right way for the conversation
      var c = cast(opp, extra);
      if (opp) {
        faceTo(V, opp); faceTo(opp, V); (extra || []).forEach(function (a) { faceTo(a, V); });
        [G.kailee].concat((G.allies || []).map(function (a) { return a.a; })).forEach(function (a) { if (a) faceTo(a, opp); });
      } else {
        V.heading = 0; V.cm.root.rotation.y = 0;
        [G.kailee].concat((G.allies || []).map(function (a) { return a.a; })).forEach(function (a) { if (a) faceTo(a, V); });
      }
      c.forEach(function (a) { resetVisual(a); a.cm.root.position.set(a.pos.x, a.y || 0, a.pos.z); });
      isolate(c); hideDecor(opp ? [opp].concat(extra || []) : []);
      camPosT.copy(cam.position); camLookT.copy(V.pos).setY(1.2); camSnap();
    }
    function backToArena() {
      stopLoop(); unisolate(); keyOn(false); hipWheels(true);
      document.body.classList.remove('gm4-story', 'gm4-duel');
      [V, G.kailee].concat((G.allies || []).map(function (a) { return a.a; })).forEach(function (a) { if (a) { resetVisual(a); a.vel.set(0, 0, 0); a.y = 0; a.vy = 0; } });
      G.camInit = false; G.setState('playing');
    }
    async function runIntro() {
      S.busy = true;
      stageScene(null); storyMode(true, cast(null));
      await playScene(SCRIPT.intro, null);
      S.intro = true; backToArena(); S.busy = false;
    }
    async function runBeat(id, enemy) {
      S.busy = true; S.stance = null;
      enemy.vel.set(0, 0, 0); enemy.state = 'idle';
      // bring the brute in front of Vixen so the conversation is face to face
      var fx = clamp(V.pos.x, -4, 4);
      enemy.pos.set(fx, 0, V.pos.z + 4.2); enemy.y = 0; V.pos.x = fx;
      stageScene(enemy); storyMode(true, cast(enemy));
      await playScene(SCRIPT[id].pre, enemy);
      if (!S.stance) S.stance = 'cold';
      var res = await duel(enemy, PROFILES[id]);
      if (res === 'win') {
        stageScene(enemy); enemy.cm.pivot.rotation.x = -1.45; enemy.cm.pivot.position.y = 0.15;
        storyMode(true, cast(null));
        await playScene(SCRIPT[id].post, enemy);
        S.done[id] = true;
        burnContract(id);
        backToArena();
        try { G.killEnemy(enemy, 'vixen'); } catch (e) { enemy.hp = 0; }
        if (id === 'falcon') {
          G.enemies.forEach(function (e) { if (e.state !== 'dead') try { G.killEnemy(e, 'vixen'); } catch (er) {} });
          S.busy = false;
          setTimeout(function () { if (G.state === 'playing') G.win(); }, 400);
          return;
        }
        G.banner(id === 'cinder' ? 'PAYTON’S CONTRACT' : 'BRIANNA’S CONTRACT', 'BURNED', 2.2);
      } else {
        backToArena(); G.lose();
      }
      S.busy = false;
    }
    // LEVEL 3: the Twisted Sisters — tag-team 1-on-1 in the Foundry. Resolves 'win' or 'lose'.
    // noDuels: the contract holders fight in the open arena (no close-up scenes, no 1-on-1) until the movie scenes are ready
    var HOLDS = { slick: ['SLICK', 'HE HOLDS PAYTON’S CONTRACT', 'PAYTON’S CONTRACT'], falcon: ['FALCON', 'SHE HOLDS KAILEE’S CONTRACT', 'KAILEE’S CONTRACT'] };
    function bossUp(e, k) { e.hp = e.maxHp = Math.round((e.maxHp || 120) * k); }
    function arenaBeat(beat, e) {
      if (e.state !== 'dead' && G.enemies.indexOf(e) < 0) { delete S.marked[beat]; return; }
      if (e.state === 'dead') {
        delete S.marked[beat]; S.done[beat] = true; burnContract(beat);
        G.banner(HOLDS[beat][2], 'BURNED', 2.4);
        if (beat === 'falcon') {
          G.enemies.forEach(function (o) { if (o.state !== 'dead') try { G.killEnemy(o, 'vixen'); } catch (er) {} });
          setTimeout(function () { if (G.state === 'playing') G.win(); }, 1600);
        }
        return;
      }
      if (!e.gm4boss && e.state !== 'spawn') {
        e.gm4boss = e.gmBoss = true; if (beat !== 'falcon') bossUp(e, 2);
        G.banner(HOLDS[beat][0], HOLDS[beat][1], 2.4); try { G.shake(0.3); } catch (er) {}
      }
    }
    function arenaSisters(a, b) {
      S.done.sisters = false; [a, b].forEach(function (e) { bossUp(e, 1.8); e.gmBoss = true; });
      return new Promise(function (res) { S.sisWatch = { a: a, b: b, res: res }; });
    }
    function sisWatchTick() {
      var w = S.sisWatch; if (!w) return;
      function out(e) { return e.state === 'dead'; }      // swept away by a retry is not a knockout
      if (out(w.a) && out(w.b)) { S.sisWatch = null; S.done.sisters = true; burnContract('sisters'); w.res('win'); }
    }
    async function runSisters(a, b) {
      if (S.noDuels) return arenaSisters(a, b);
      S.busy = true; S.stance = null; S.sisA = a; S.sisB = b;
      [a, b].forEach(function (e) { e.vel.set(0, 0, 0); e.state = 'idle'; e.y = 0; });
      var fx = clamp(V.pos.x, -4, 4);
      a.pos.set(fx - 1.25, 0, V.pos.z + 4.4); b.pos.set(fx + 1.45, 0, V.pos.z + 5.4); V.pos.x = fx;
      stageScene(a, [b]); storyMode(true, cast(a, [b]));
      await playScene(SCRIPT.sisters.pre, a);
      if (!S.stance) S.stance = 'cold';
      var res = await duel(a, PROFILES.twist, { actor: b, prof: PROFILES.tangle });
      if (res === 'win') {
        stageScene(a, [b]); [a, b].forEach(function (e) { e.cm.pivot.rotation.x = -1.45; e.cm.pivot.position.y = 0.15; });
        storyMode(true, cast(null, [a, b]));
        await playScene(SCRIPT.sisters.post, a);
        S.done.sisters = true;
        burnContract('sisters');
        backToArena();
        [a, b].forEach(function (e) { try { G.killEnemy(e, 'vixen'); } catch (er) { e.hp = 0; } });
      } else backToArena();
      S.busy = false; S.sisA = S.sisB = null;
      return res;
    }
    function burnContract(id) {
      worldOf2(V.pos, _w1); _w1.y = 1.4;
      try { G.particles.burst(_w1, 40, new X.Color(0xff7a1f), 6, 0.2, 0.9, 4, 1.2); G.trans.ring(_w1, 0xff7a1f, 0.3, 4, 0.6); } catch (e) {}
      snd(function () { PA.tone('sawtooth', 200, 60, 0.6, 0.2); });
    }
    function worldOf2(p, out) { return out.copy(p); }

    // ============================================================ triggers in the arena
    var O = { resetRun: G.resetRun, retryWave: G.retryWave, spawnEnemy: G.spawnEnemy, update: G.update };
    G.resetRun = function () { var r = O.resetRun.apply(this, arguments); hipWheels(true); S.pendingIntro = true; S.done = {}; S.marked = {}; S.intro = false; S.cdN = 0; S.bigWave = null; S.sisWatch = null; return r; };
    var CD_KEYS = ['cd06', 'cd04', 'cd03', 'cd02', 'cd01'];        // Cinder's crew skates the Dockyard wave before his 1-on-1
    G.retryWave = function () { var r = O.retryWave.apply(this, arguments); if (!S.mode) hipWheels(true); S.marked = {}; S.bigWave = null; S.sisWatch = null; return r; };
    var BEAT_FOR_WAVE = S.noDuels ? { 2: 'slick', 3: 'falcon' } : { 1: 'cinder', 2: 'slick', 3: 'falcon' };   // Cinder waits in the Foundry (levels/foundry.js)
    G.spawnEnemy = function (letter, pos) {
      var e = O.spawnEnemy.apply(this, arguments);
      try {
        var lvl = G.gm3 ? G.gm3.level : 1, beat = BEAT_FOR_WAVE[G.wave];
        if (e && lvl === 1 && beat && !S.done[beat] && !S.marked[beat] && ((beat === 'falcon' && letter === 'f') || (beat !== 'falcon' && letter === 'e'))) {
          S.marked[beat] = e; e.gm4beat = beat; e.gm4T = 0;
        }
        if (e && lvl === 1 && letter === 'e') {
          if (e.gm4beat === 'slick') dress(e, 'slick');
          else if (!e.gm4beat && S.bigWave !== G.wave) {          // first regular enforcer of the wave = the big guy
            S.bigWave = G.wave; e.gm4big = true;
            e.hp = e.maxHp = Math.round((e.maxHp || 120) * 1.8); e.radius = Math.max(e.radius || 0.6, 0.85);
            if (!dress(e, 'syndicate')) e.gm4want = 'syndicate';
            try { if (G.banner) G.banner('IRON SYNDICATE ENFORCER', 'THE BIG GUY IS ON THE FLOOR', 1.6); G.shake && G.shake(0.25); } catch (er2) {}
          }
          else if (!e.gm4beat) dress(e, 'grunt');
        }
        if (e && !S.noDuels && lvl === 1 && letter === 'v' && G.wave === 1) {
          var ck = CD_KEYS[(S.cdN = (S.cdN || 0) + 1) % CD_KEYS.length];
          if (!dress(e, ck)) e.gm4want = ck;          // still downloading: dressed as soon as it lands
        }
      } catch (er) {}
      return e;
    };
    G.update = function (A) {
      var r = O.update.apply(this, arguments);
      for (var wi = 0; wi < this.enemies.length; wi++) { var we = this.enemies[wi]; if (we.gm4want && we.state !== 'dead' && dress(we, we.gm4want)) we.gm4want = null; }
      if (this.state !== 'playing' || S.busy || S.mode) return r;
      if (S.noDuels) sisWatchTick();
      var L3 = this.gm3;
      if (L3 && (L3.level !== 1 || L3.starting)) { S.pendingIntro = false; return r; }
      if (S.pendingIntro) { S.pendingIntro = false; if (!S.noIntro) runIntro(); return r; }
      if (this.sling && this.sling.phase !== 'none') return r;
      if (document.body.classList.contains('gm2-cine')) return r;
      Object.keys(S.marked).forEach(function (beat) {
        var e = S.marked[beat]; if (!e || S.busy) return;
        if (S.noDuels) { arenaBeat(beat, e); return; }
        if (e.state === 'dead' || G.enemies.indexOf(e) < 0) { delete S.marked[beat]; return; }      // knocked out in the arena first: the next one takes the contract
        e.gm4T += A;
        var d = Math.hypot(e.pos.x - V.pos.x, e.pos.z - V.pos.z);
        if (e.state !== 'spawn' && (d < 13 || e.gm4T > 3.5) && V.hp > 0) runBeat(beat, e);
      });
      return r;
    };

    // ============================================================ Misty's models (auto-rigged): Slick = Armored Sentinel, Dock grunts = Rusted Sentinel
    var MODELS = { slick: { url: 'story/models/slick_armored_sentinel.glb?v=1216c', height: 2.0 }, grunt: { url: 'story/models/grunt_rusted_sentinel.glb?v=1216c', height: 2.25 },
      // the Cinderdolls (Cinder's skate crew) and the Crimson Viper Titan (Hyperdrive's big brute, ex-Hive)
      cd06: { url: 'story/models/cinderdoll_06.glb?v=1216d', height: 1.85, skate: 1, glow: 0xff6a1a }, cd04: { url: 'story/models/cinderdoll_04.glb?v=1216d', height: 1.85, skate: 1, glow: 0xff6a1a },
      cd03: { url: 'story/models/cinderdoll_03.glb?v=1216d', height: 1.85, skate: 1, glow: 0xff6a1a }, cd02: { url: 'story/models/cinderdoll_02.glb?v=1216d', height: 1.85, skate: 1, glow: 0xff6a1a },
      cd01: { url: 'story/models/cinderdoll_01.glb?v=1216d', height: 1.85, skate: 1, glow: 0xff6a1a },
      titan: { url: 'story/models/titan_crimson_viper.glb?v=1216d', height: 3.0, brute: 1, glow: 0xff2a6a },
      // the Iron Syndicate Enforcer: the Dockyard's big guy, one per wave, on his own
      syndicate: { url: 'story/models/iron_syndicate_enforcer.glb?v=1229a', height: 3.0, brute: 1, glow: 0xff2030 },
      twist: { url: 'story/models/twisted_sister.glb?v=1216e', height: 1.85, skate: 1, glow: 0xff1fcf },
      tangle: { src: 'twist', map: 'story/models/twisted_sister_b.webp?v=1216e', height: 1.85, skate: 1, glow: 0xff7a1f }
    };
    function loadModel(key) {
      var M = MODELS[key]; if (M.p) return M.p;
      if (M.src) {            // same body, its own texture
        M.p = Promise.all([loadModel(M.src), new Promise(function (res) {
          new X.TexLoader().load(M.map, function (t) { t.flipY = false; t.colorSpace = 'srgb'; M.tex = t; res(t); }, undefined, function () { res(null); });
        })]).then(function (r) { M.scene = r[0]; return r[0]; });
        return M.p;
      }
      M.p = new Promise(function (res) {
        var ld = new X.GLTF(); if (window.MeshoptDecoder) ld.setMeshoptDecoder(window.MeshoptDecoder);
        ld.load(M.url, function (g) { M.scene = g.scene; res(g.scene); }, undefined, function (e) { console.warn('[gm-story] model failed', key, e); res(null); });
      });
      return M.p;
    }
    function cloneSkinned(src) {       // shares geometry + textures, gets its own bones and materials
      var clone = src.clone(true), sm = [], cm = [], bones = {};
      src.traverse(function (o) { if (o.isSkinnedMesh) sm.push(o); });
      clone.traverse(function (o) { if (o.isSkinnedMesh) cm.push(o); if (o.isBone) bones[o.name] = o; });
      cm.forEach(function (m, i) {
        var sk = sm[i].skeleton, list = sk.bones.map(function (b) { return bones[b.name]; });
        m.bind(new sk.constructor(list, sk.boneInverses), sm[i].bindMatrix);
        m.material = m.material.clone(); m.frustumCulled = false; m.castShadow = true;
        var mt = m.material; if (mt.metalness != null) { mt.metalness = Math.min(mt.metalness, 0.3); mt.envMapIntensity = 0.3; if (mt.roughness != null) mt.roughness = Math.max(mt.roughness, 0.62); }
      });
      return clone;
    }
    var _bb0 = new V3(), _bb1 = new V3();
    function dress(actor, key) {
      var M = MODELS[key]; if (!M) return false;
      if (!M.scene) { loadModel(key); return false; }
      if (actor.gm4model) return true;
      var m = cloneSkinned(M.scene), lo = 1e9, hi = -1e9;
      if (M.tex) m.traverse(function (o) { if (o.isMesh && o.material && o.material.map) { var t0 = o.material.map; M.tex.wrapS = t0.wrapS; M.tex.wrapT = t0.wrapT; M.tex.channel = t0.channel; o.material.map = M.tex; o.material.needsUpdate = true; } });
      m.updateMatrixWorld(true);
      m.traverse(function (o) { if (o.isMesh) { o.geometry.computeBoundingBox(); var b = o.geometry.boundingBox; lo = Math.min(lo, b.min.y); hi = Math.max(hi, b.max.y); } });
      var sc = M.height / Math.max(0.1, hi - lo); m.scale.setScalar(sc); m.position.y = -lo * sc;
      actor.cm.model.visible = false;
      actor.cm.pivot.add(m);
      actor.gm4model = m; actor.gm4key = key; actor.gm4rig = null; actor.cm.height = M.height; actor.gm4y0 = m.position.y; actor.gm4low0 = null;
      actor.gm4mats = []; m.traverse(function (o) { if (o.isMesh) actor.gm4mats.push(o.material); });
      actor.cm.root.traverse(function (o) {           // the stand-in's body glow washes the textures out: dim it, lift it, tint it to the crew
        if (o.isLight || o.isGmVLight) { o.intensity *= 0.3; o.position.y = Math.max(o.position.y, M.height + 0.6); if (M.glow != null && o.color && o.color.setHex) o.color.setHex(M.glow); }
      });
      var of = actor.flash; actor.flash = function (c) { this.gm4fc = c == null ? 0xffffff : (c.getHex ? c.getHex() : c); return of.apply(this, arguments); };   // keep the telegraph colour
      // arena life: skate/walk cycle, swings, hits
      var sv = actor.syncVisual;
      actor.syncVisual = function (dt, t) { sv.call(this, dt, t); if (!S.mode) arenaAnim(this, dt); };
      return true;
    }
    // skaters: crouched derby stride — one skate pushes out and back while the other carries the weight
    var SK_SUP = [0.5, -0.82, 0.12], SK_SUPc = [-0.32, -1, 0.04], SK_PUSH = [-0.32, -1, 0.5], SK_PUSHc = [-0.42, -1, 0.58];
    function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
    function skatePose(sw, sp) {
      var pl = Math.max(0, sw), pr = Math.max(0, -sw);
      return P({ thL: lerp3(SK_SUP, SK_PUSH, pl), caL: lerp3(SK_SUPc, SK_PUSHc, pl), thR: lerp3(SK_SUP, SK_PUSH, pr), caR: lerp3(SK_SUPc, SK_PUSHc, pr),
        uaL: [0.15 - 0.55 * sw, -0.85, 0.3], laL: [0.55, -0.25, 0.1 + 0.3 * sw], uaR: [0.15 + 0.55 * sw, -0.85, 0.3], laR: [0.55, -0.25, 0.1 - 0.3 * sw],
        ln: 0.34 + Math.min(0.16, sp * 0.015), tw: sw * 0.22 });
    }
    var SK_COIL = null, SK_CHECK = null;
    function arenaAnim(e, dt) {
      if (!e.gm4model) return;
      var M = MODELS[e.gm4key] || {}, m = e.gm4model;
      restPose(e); m.position.y = e.gm4y0;
      var sp = Math.hypot(e.vel.x, e.vel.z), A = e.gm4anim || (e.gm4anim = { ph: Math.random() * 6 });
      A.ph += dt * (M.skate ? 1.6 + sp * 0.55 : M.brute ? 1.5 + sp * 1.1 : 2 + sp * 1.6);
      var sw = Math.sin(A.ph) * Math.min(1, sp / (M.skate ? 2.5 : 3)), pose;
      if (M.skate) {
        if (!SK_COIL) { SK_COIL = mix(skatePose(0, 0), POSE.crossW, 0.6); SK_COIL.tw = -0.75; SK_COIL.ln = 0.5; SK_CHECK = mix(skatePose(0, 0), POSE.slam, 0.75); SK_CHECK.tw = 0.8; }
        if (e.state === 'windup') pose = SK_COIL;
        else if (e.state === 'attack' || e.state === 'dash') pose = SK_CHECK;
        else if (e.state === 'pounce') pose = POSE.jump;
        else if (e.state === 'stagger' || e.state === 'recover') pose = POSE.hit;
        else if (e.state === 'pin') pose = POSE.grab;
        else if (e.state === 'dead') pose = POSE.daze;
        else pose = skatePose(sw, sp);
      } else {
        if (e.state === 'windup') pose = M.brute ? POSE.lanceW : POSE.crossW;
        else if (e.state === 'attack') pose = M.brute ? POSE.slam : POSE.cross;
        else if (e.state === 'stagger' || e.state === 'recover') pose = POSE.hit;
        else if (e.state === 'pin') pose = POSE.grab;
        else if (e.state === 'dead') pose = POSE.daze;
        else {
          pose = P({ thL: [0.55 * sw, -1, 0.05], caL: [0.25 * sw - 0.1, -1, 0], thR: [-0.55 * sw, -1, 0.05], caR: [-0.25 * sw - 0.1, -1, 0],
            uaL: [-0.45 * sw, -1, 0.25], laL: [0.4, -0.6, 0], uaR: [0.45 * sw, -1, 0.25], laR: [0.4, -0.6, 0], ln: (M.brute ? 0.22 : 0.12) + sp * 0.02, tw: sw * (M.brute ? 0.25 : 0.15) });
        }
      }
      // blend between states so a check or a stagger doesn't snap
      A.pose = mix(A.pose || pose, pose, Math.min(1, dt * 14));
      applyPose(e, A.pose, 0.9);
      // keep the skates/feet on the floor when the knees bend
      if (e.y <= 0.02 && e.state !== 'dead') {
        e.cm.root.updateMatrixWorld(true);
        var low = lowestY(e) - e.cm.root.position.y;
        if (e.gm4low0 == null) { restPose(e); e.cm.root.updateMatrixWorld(true); e.gm4low0 = lowestY(e) - e.cm.root.position.y; applyPose(e, A.pose, 0.9); }
        else m.position.y = e.gm4y0 + (e.gm4low0 - low) * 0.9;
      }
      // hit flash on her own materials (the stand-in's flash only reaches its hidden model)
      var fv = e.flashT > 0 ? 0.32 : 0;
      if (fv !== e.gm4fv || (fv && e.gm4fc !== e.gm4fcNow)) { e.gm4fv = fv; e.gm4fcNow = e.gm4fc; setFlash({ actor: e }, fv, e.gm4fc != null ? e.gm4fc : 0xffffff); }
    }
    loadModel('slick'); loadModel('grunt'); loadModel('syndicate');
    CD_KEYS.forEach(function (k) { loadModel(k); });     // ~4 MB; on the wire long before wave 2

    // ============================================================ arena camera: closer, so the characters read
    function camFit() {
      var portrait = innerHeight > innerWidth;
      window.gmCamD = portrait ? 6.6 : 5.5; window.gmCamH = portrait ? 2.9 : 2.45; window.gmCamL = 3.2; window.gmCamY = 1.15; window.gmCamF = portrait ? 66 : 60;
    }
    camFit(); addEventListener('resize', function () { camFit(); if (D) buildPad(); });

    // ============================================================ test hooks
    window.__gm4 = {
      S: S, SCRIPT: SCRIPT, PROFILES: PROFILES,
      load: function (k) { return MODELS[k] ? loadModel(k) : Promise.resolve(null); }, dress: function (a, k) { return dress(a, k); }, MODELS: MODELS,
      sisters: function (a, b) { return runSisters(a, b); }, CD_KEYS: CD_KEYS, busy: function () { return !!S.busy; },
      tag: function () { if (D && D.o2) doTag(false); },
      D: function () { return D; }, NORMALS: NORMALS, POSE: POSE, VSP: VIXEN_SP, startMove: function (f, m, k) { return startMove(f, m, k); },
      intro: function () { runIntro(); },
      fight: function (id) {        // jump straight into a fight: spawns the holder next to Vixen
        id = id || 'cinder';
        var e = O.spawnEnemy.call(G, id === 'falcon' ? 'f' : 'e', new V3(V.pos.x, 0, V.pos.z + 5));
        e.state = 'idle'; if (id === 'slick') dress(e, 'slick'); runBeat(id, e); return e;
      },
      info: function () {
        if (!D) return { mode: S.mode, busy: S.busy, state: G.state, stance: S.stance, done: S.done };
        return { mode: S.mode, t: +D.clock.toFixed(2), timer: Math.round(D.timer), p: { x: +D.p.x.toFixed(2), y: +D.p.y.toFixed(2), hp: Math.round(D.p.hp), st: D.p.state, m: Math.round(D.p.meter) }, o: { x: +D.o.x.toFixed(2), y: +D.o.y.toFixed(2), hp: Math.round(D.o.hp), st: D.o.state }, over: D.over, finish: !!D.finish, result: D.result, rig: [rigOf(D.p.actor).ok, rigOf(D.o.actor).ok], who: D.prof.id, o2: D.o2 ? { id: D.o2.prof.id, hp: Math.round(D.o2.hp), st: D.o2.state, x: +D.o2.x.toFixed(2) } : null };
      },
      press: function (k) { padHit[k] = true; },
      hold: function (k, on) { padState[k] = !!on; },
      advance: function () { if (advanceFn) advanceFn(); },
      pick: function (n) { var b = dlgCh.querySelectorAll('button')[n || 0]; if (b) b.click(); }
    };
    console.info('[gm-story] story + 1-on-1 fights ready');
  }
})();
