// GENERATION MAYHEM - Vixen's Meshy model (12-28)
// Arena: the new Meshy Vixen (skate animation from Meshy, big tires that roll with her speed).
// Story scenes and 1-on-1 fights keep the old inline-skate Vixen, because the fight poses are built for her rig and
// the big tires were taken out of fights on purpose.
// The game's own animation calls (setBase / once / update) drive both models, so nothing in the core game changes.
(function () {
  'use strict';
  var FILE = 'characters/GM_Vixen_Meshy_v001.glb?v=1228a';
  var TIRE_BONE = { GM_Tire_L: 'foot_l', GM_Tire_R: 'foot_r' };   // Meshy calls the calf bone "foot"
  var LONG = { Taunt: 1.6, Knockdown_Recover: 1.2 };              // one-shots that look wrong squeezed into the game's short timings

  function ready() { var G = window.__gmGame; return G && window.__gmX && G.vixen && G.vixen.cm && G.vixen.anim && G.vixen.cm.pivot; }
  (function wait() { if (!ready()) { setTimeout(wait, 250); return; } init(); })();

  function init() {
    var G = window.__gmGame, X = window.__gmX, V = G.vixen, cm = V.cm;
    var S = window.__gmVixen = { ready: false, model: null, tires: [], err: null };
    fetch(FILE).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
      var ld = new X.GLTF(); if (window.MeshoptDecoder) ld.setMeshoptDecoder(window.MeshoptDecoder);
      ld.parse(buf, '', build, function (e) { S.err = String(e); console.warn('[gm-vixen] parse failed', e); });
    }).catch(function (e) { S.err = String(e); console.warn('[gm-vixen] load failed', e); });

    // idle = her standing pose, with the upper body easing a little toward a skating pose and back
    function breathe(idle, skate, X) {
      var src = {}; skate.tracks.forEach(function (t) { src[t.name] = t; });
      var tracks = idle.tracks.map(function (t) {
        var n = t.getValueSize(), q0 = Array.prototype.slice.call(t.values, 0, n), o = src[t.name];
        if (n === 4 && o && /spine|chest|neck|head|arm|shoulder|clav/i.test(t.name)) {
          var v = o.createInterpolant(new Float32Array(4)).evaluate(0.2), a = new X.Quat(q0[0], q0[1], q0[2], q0[3]), b = new X.Quat(v[0], v[1], v[2], v[3]);
          a.slerp(b, 0.13);
          return new t.constructor(t.name, [0, 1.3, 2.6], q0.concat([a.x, a.y, a.z, a.w], q0));
        }
        return new t.constructor(t.name, [0, 2.6], q0.concat(q0));
      });
      return new idle.constructor('Idle_Skate', 2.6, tracks);
    }

    function build(gl) {
      var m = gl.scene, bones = {}, tires = [], mats = [];
      m.name = 'gm_vixen_meshy';
      m.traverse(function (o) {
        if (o.isBone) bones[o.name] = o;
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
          if (o.material) { o.material = o.material.clone(); mats.push(o.material); }
          if (o.userData && o.userData.gmTire) tires.push(o);
        }
      });
      // same height fit the game uses for every character: head height + 12 cm = target height
      m.updateMatrixWorld(true);
      var hy = 0, p = new X.V3();
      if (bones.head) { bones.head.getWorldPosition(p); hy = p.y + 0.12; }
      if (!(hy > 0.2)) hy = 1.9;
      var sc = (cm.height || 1.78) / hy;
      m.scale.setScalar(sc);
      cm.pivot.add(m); m.updateMatrixWorld(true);

      // tires: a pivot on the axle, riding on the calf bone, spinning around its own X (the axle)
      tires.forEach(function (t) {
        var axle = t.userData.axle || [0, 0, 0], r = t.userData.radius || 0.28;
        var piv = new X.Group(); piv.name = t.name + '_axle';
        piv.position.set(axle[0], axle[1], axle[2]);
        m.add(piv); m.updateMatrixWorld(true);
        piv.attach(t);
        var bone = bones[TIRE_BONE[t.name]] || nearestBone(piv, bones);
        if (bone) bone.attach(piv);
        S.tires.push({ piv: piv, q0: piv.quaternion.clone(), r: r * sc, ang: 0, bone: bone && bone.name });
      });

      // animation: the game's own controller class, fed the same calls as the old model's
      var Mixer = cm.mixer && cm.mixer.constructor;
      if (!Mixer) { S.err = 'no mixer class'; return; }
      var mixer = new Mixer(m), actions = {};
      // Meshy's idle doesn't move at all, and the animation mixer skips a bone whose value never changes, so the controller's
      // per-frame reset to the rest pose won and she stood with her arms straight out. Two fixes: a breathing idle, and no reset.
      var byName = {}; gl.animations.forEach(function (c) { byName[c.name] = c; });
      try { if (byName.Idle_Skate && byName.Locomotion_Fwd) byName.Idle_Skate = breathe(byName.Idle_Skate, byName.Locomotion_Fwd, X); } catch (e) { console.warn('[gm-vixen] idle', e); }
      Object.keys(byName).forEach(function (n) { actions[n] = mixer.clipAction(byName[n]); });
      var A2 = new V.anim.constructor({ actions: actions, mixer: mixer, bones: bones });
      A2.rest = [];          // every clip drives every bone, so nothing needs resetting
      var o = V.anim, sb = o.setBase, on = o.once, up = o.update;
      o.setBase = function (n, s) { sb.call(this, n, s); A2.setBase(n, s); };
      o.once = function (n, d) { on.call(this, n, d); A2.once(n, Math.max(d || 0, LONG[n] || 0)); };
      o.update = function (dt) { up.call(this, dt); A2.update(dt); };

      // hit flash: the game flashes the old model's shader; give the new one a quick emissive flash
      var oflash = V.flash, flashT = 0, flashC = new X.Color(1, 1, 1);
      if (typeof oflash === 'function') V.flash = function (c, d) { flashT = d || 0.1; flashC.set(c === undefined ? 0xffffff : c); return oflash.apply(this, arguments); };
      var baseEm = mats.map(function (mt) { return mt.emissive ? mt.emissive.clone() : null; });

      S.model = m; S.bones = bones; S.actions = actions; S.anim = A2; S.scale = sc; S.ready = true;
      var last = performance.now(), fwd = new X.V3();
      (function tick() {
        requestAnimationFrame(tick);
        var now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
        var b = document.body.classList, story = b.contains('gm4-story') || b.contains('gm4-duel');
        cm.model.visible = story; m.visible = !story;
        if (story) return;
        // roll: forward speed along her heading / tire radius
        var h = V.heading || 0; fwd.set(Math.sin(h), 0, Math.cos(h));
        var sp = V.vel ? V.vel.x * fwd.x + V.vel.z * fwd.z : 0;
        S.tires.forEach(function (t) {
          t.ang += sp * dt / Math.max(0.05, t.r);
          t.piv.quaternion.copy(t.q0); t.piv.rotateX(t.ang);
        });
        if (flashT > 0) {
          flashT -= dt;
          mats.forEach(function (mt, i) { if (mt.emissive) { if (flashT > 0) mt.emissive.copy(flashC).multiplyScalar(0.6); else if (baseEm[i]) mt.emissive.copy(baseEm[i]); } });
        }
      })();
      console.log('[gm-vixen] Meshy Vixen in: scale', sc.toFixed(3), 'tires', S.tires.map(function (t) { return t.bone; }).join(','), 'clips', Object.keys(actions).length);
    }

    function nearestBone(obj, bones) {
      var wp = new X.V3(), bp = new X.V3(), best = null, bd = 1e9; obj.getWorldPosition(wp);
      Object.keys(bones).forEach(function (k) { bones[k].getWorldPosition(bp); var d = bp.distanceTo(wp); if (d < bd) { bd = d; best = bones[k]; } });
      return best;
    }
  }
})();
