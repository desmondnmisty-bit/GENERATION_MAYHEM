// GENERATION MAYHEM - Meshy models for the family (12-29)
// Same approach as gm_vixen_meshy.js: in the arena the character wears the Meshy model with Meshy's skate animation;
// story scenes and 1-on-1 fights keep the old model (the fight poses are built for its rig).
// The game's own animation calls (setBase / once / update) drive both models, so nothing in the core game changes.
// Add another family member: one line in CAST, a GLB built with tnode/proc_meshy.mjs.
(function () {
  'use strict';
  var CAST = [
    { key: 'kailee', file: 'characters/GM_Kailee_Meshy_v001.glb?v=1229a', long: { Taunt: 2.4, Knockdown_Recover: 1.2, Slingshot_Release: 1.0 } }
  ];

  function ready(G, key) { var a = G && G[key]; return window.__gmX && a && a.cm && a.anim && a.cm.pivot; }
  window.__gmCast = {};
  CAST.forEach(function (c) {
    (function wait() { var G = window.__gmGame; if (!ready(G, c.key)) { setTimeout(wait, 250); return; } init(G, c); })();
  });

  function init(G, C) {
    var X = window.__gmX, A = G[C.key], cm = A.cm;
    var S = window.__gmCast[C.key] = { ready: false, model: null, err: null };
    fetch(C.file).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
      var ld = new X.GLTF(); if (window.MeshoptDecoder) ld.setMeshoptDecoder(window.MeshoptDecoder);
      ld.parse(buf, '', build, function (e) { S.err = String(e); console.warn('[gm-cast] ' + C.key + ' parse failed', e); });
    }).catch(function (e) { S.err = String(e); console.warn('[gm-cast] ' + C.key + ' load failed', e); });

    function build(gl) {
      var m = gl.scene, bones = {}, mats = [];
      m.name = 'gm_' + C.key + '_meshy';
      m.traverse(function (o) {
        if (o.isBone) bones[o.name] = o;
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; if (o.material) { o.material = o.material.clone(); mats.push(o.material); } }
      });
      // the game's height fit: head height + 12 cm = the character's target height
      m.updateMatrixWorld(true);
      var hy = 0, p = new X.V3();
      if (bones.head) { bones.head.getWorldPosition(p); hy = p.y + 0.12; }
      if (!(hy > 0.2)) hy = 1.9;
      var sc = (cm.height || 1.7) / hy;
      m.scale.setScalar(sc);
      cm.pivot.add(m); m.updateMatrixWorld(true);

      var Mixer = cm.mixer && cm.mixer.constructor;
      if (!Mixer) { S.err = 'no mixer class'; return; }
      var mixer = new Mixer(m), actions = {};
      gl.animations.forEach(function (c) { actions[c.name] = mixer.clipAction(c); });
      var A2 = new A.anim.constructor({ actions: actions, mixer: mixer, bones: bones });
      var o = A.anim, sb = o.setBase, on = o.once, up = o.update, LONG = C.long || {};
      o.setBase = function (n, s) { sb.call(this, n, s); A2.setBase(n, s); };
      o.once = function (n, d) { on.call(this, n, d); A2.once(n, Math.max(d || 0, LONG[n] || 0)); };
      o.update = function (dt) { up.call(this, dt); A2.update(dt); };

      var oflash = A.flash, flashT = 0, flashC = new X.Color(1, 1, 1);
      if (typeof oflash === 'function') A.flash = function (c, d) { flashT = d || 0.1; flashC.set(c === undefined ? 0xffffff : c); return oflash.apply(this, arguments); };
      var baseEm = mats.map(function (mt) { return mt.emissive ? mt.emissive.clone() : null; });

      S.model = m; S.bones = bones; S.actions = actions; S.anim = A2; S.scale = sc; S.ready = true;
      var last = performance.now();
      (function tick() {
        requestAnimationFrame(tick);
        var now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
        var b = document.body.classList, story = b.contains('gm4-story') || b.contains('gm4-duel');
        cm.model.visible = story; m.visible = !story;
        if (story) return;
        if (flashT > 0) {
          flashT -= dt;
          mats.forEach(function (mt, i) { if (mt.emissive) { if (flashT > 0) mt.emissive.copy(flashC).multiplyScalar(0.6); else if (baseEm[i]) mt.emissive.copy(baseEm[i]); } });
        }
      })();
      console.log('[gm-cast] Meshy ' + C.key + ' in: scale', sc.toFixed(3), 'clips', Object.keys(actions).length);
    }
  }
})();
