// GENERATION MAYHEM - Payton's Meshy shoulder-cannon harness (01-01)
// In the arena Payton wears the Meshy chest plate + twin shoulder cannons. Her War Rig's own built-in gatlings are
// shrunk away (their bones are scaled to nothing after every animation frame), and her four muzzle flashes move to
// the four barrel tips, so her shots and her Area Clear signature fire from the new cannons.
// Nothing in the core game changes. window.__gmGear shows the state; __gmGearTune nudges the fit.
(function () {
  'use strict';
  var FILE = 'models/GM_Payton_ShoulderCannons_v001.glb?v=0101a';
  // harness measurements (its own units): cannon barrel tips, shoulder-pad centres
  var TIPS = { y: [0.405, 0.305], x: 0.363, z: 0.83 };
  var PAD = { x: 0.75, y: -0.11 };
  var T = window.__gmGearTune = { scale: 1.6, up: 0.01, fwd: 0.0 };   // checked in the arena 01-01
  var S = window.__gmGear = { ready: false, err: null, applied: 0 };
  var gltf = null, loading = false, cur = null;
  S.refit = function () { if (S.harness && S.harness.parent) S.harness.parent.remove(S.harness); cur = null; S.ready = false; };

  function payton(G) { return G && G.allies && G.allies.filter(function (a) { return a.key === 'payton'; })[0]; }

  (function watch() {
    setTimeout(watch, 500);
    var G = window.__gmGame, X = window.__gmX, al = payton(G);
    if (!X || !al || !al.a || !al.a.cm || !al.a.cm.bones || !al.a.anim) return;
    if (!al.warRig) { S.err = 'Payton is not on the War Rig model'; return; }
    if (cur === al.a) return;                       // already wearing it
    if (!gltf) { load(X); return; }
    apply(X, al);
  })();

  function load(X) {
    if (loading) return; loading = true;
    fetch(FILE).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
      var ld = new X.GLTF(); if (window.MeshoptDecoder) ld.setMeshoptDecoder(window.MeshoptDecoder);
      ld.parse(buf, '', function (g) { gltf = g; }, function (e) { S.err = String(e); console.warn('[gm-gear] parse failed', e); });
    }).catch(function (e) { S.err = String(e); console.warn('[gm-gear] load failed', e); });
  }

  function apply(X, al) {
    var A = al.a, cm = A.cm, R = cm.root, B = cm.bones;
    var chest = B.Chest || B.Spine, LU = B.LeftUpperArm, RU = B.RightUpperArm;
    if (!chest || !LU || !RU) { S.err = 'missing Chest/UpperArm bones'; cur = A; return; }
    R.updateMatrixWorld(true);
    var loc = function (b) { return R.worldToLocal(b.getWorldPosition(new X.V3())); };
    var l = loc(LU), r = loc(RU), c = loc(chest), hd = B.Head ? loc(B.Head) : null, hp = B.Hips ? loc(B.Hips) : null;
    var unit = (hd && hp) ? hd.distanceTo(hp) / 0.62 : 1;   // ~1 m in the rig's own units
    var half = Math.abs(l.x - r.x) / 2;
    var s = (half / (PAD.x * 0.9)) * T.scale;
    var H = gltf.scene.clone(true);
    H.name = 'gm_payton_cannons';
    H.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    H.scale.setScalar(s);
    H.position.set((l.x + r.x) / 2, (l.y + r.y) / 2 - PAD.y * s + (0.03 + T.up) * unit, c.z + (0.02 + T.fwd) * unit);
    R.add(H); H.updateMatrixWorld(true);
    chest.attach(H);                                 // rides the torso from here on

    // her muzzle flashes: 0,1 = left gatling (upper, lower), 2,3 = right gatling
    var leftSign = Math.sign(l.x - r.x) || 1;
    (al.muzzles || []).forEach(function (m, i) {
      var side = i < 2 ? leftSign : -leftSign;
      H.add(m);
      m.position.set(side * TIPS.x, TIPS.y[i % 2], TIPS.z);
      m.quaternion.identity(); m.scale.setScalar(1 / s);
    });

    // the old built-in gatlings: scaled away after every animation update (her clips animate their scale)
    var hide = [B.LeftGatling, B.RightGatling].filter(Boolean);
    var tiny = function () { for (var k = 0; k < hide.length; k++) hide[k].scale.setScalar(1e-4); };
    var o = A.anim, up = o.update;
    if (!o.__gmGear) { o.update = function (dt) { var res = up.apply(this, arguments); tiny(); return res; }; o.__gmGear = true; }
    tiny();

    cur = A; S.harness = H; S.scale = s; S.ready = true; S.applied++;
  }
})();
