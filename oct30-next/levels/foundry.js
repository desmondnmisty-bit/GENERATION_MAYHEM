/* Generation Mayhem: Death Derby — LEVEL 3 · THE FOUNDRY (for the Oct 30 Dock Contracts build)
   Dark Logic Studios, 2026-12-16.

   Slither goes down in Hyperdrive and the family rolls into The Foundry: Cinder's furnace floor.
   Misty's models: the smokestacks, the molten troughs, the war mech (cut out of its crate diorama),
   the Cinderdolls (Cinder's skate crew) and the Twisted Sisters (one model, the twin recoloured).

   Floor:     two LAVA CHANNELS cross the floor. Skate through them and you burn — cross on the steel
              BRIDGES in the middle. Every ~14 s a trough tips: POUR! — the whole channel floods,
              bridge included, for a few seconds. Enemies burn in it too.
   Waves:     1 · THE CINDERDOLLS (4 skaters) · 2 · MOLTEN SHIFT (dolls + Iron Rose grunts)
   Finale:    THE TWISTED SISTERS — a tag-team 1-on-1 (story/gm_story.js): TWIST and TANGLE, one in
              the ring at a time, the other on the apron throwing assists. Beat both.

   Test hooks: window.__gm5.start() jumps straight to Level 3; __gm5.sisters() skips to the finale.   */
(function () {
  'use strict';
  var BASE = 'levels/foundry/', VER = '?v=1216f';
  var FILES = { stacks: 'smokestacks.glb', trough: 'molten_trough.glb', mech: 'mech_torso.glb', catwalk: 'catwalk.glb' };

  function boot() {
    var G = window.__gmGame;
    if (!(window.__gm && window.__gm.ready && G && window.__gmX && G.gm2 && G.gm3 && window.__gm4 && window.__gm4.sisters)) { setTimeout(boot, 150); return; }
    try { install(G, window.__gmX); } catch (err) { console.error('[gm-foundry] failed to install', err); }
  }
  boot();

  function install(G, X) {
    if (G.gm5) return;
    var V3 = X.V3, PA = X.PA, V = G.vixen, K = G.kailee, scene = G.scene, L2 = G.gm3, G4 = window.__gm4;
    var C = { orange: 0xff6a10, hot: 0xffa030, pink: 0xff1fcf, red: 0xff2030, white: 0xffffff, steel: 0x2a2626 };
    var T1 = new V3(), T2 = new V3();
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function snd(f) { try { f(); } catch (e) {} }
    var ARENA = { minX: -14, maxX: 14, minZ: -1, maxZ: 63 };
    var CHANNELS = [{ z: 20, side: -1 }, { z: 40, side: 1 }], CH_HALF = 1.2, BRIDGE = 2.6;

    var F = G.gm5 = {
      active: false, ready: false, built: false, loading: null, models: {}, world: null, hidden: [], saved: null,
      stage: 'off', waveIdx: 0, batch: 0, waveT: 0, sisters: null, sisT: 0, won: false, pourIdx: 0, pourT: 9, pour: null,
      emberT: 0, smokeT: 0, cdN: 0, kills: 0, burns: 0
    };

    // ---------------------------------------------------------------- page bits
    var css = document.createElement('style');
    css.textContent = [
      '#gm5-load{position:absolute;inset:0;z-index:30;background:#0a0302;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#fff;text-align:center;opacity:0;transition:opacity .45s}',
      '#gm5-load.on{display:flex}#gm5-load.vis{opacity:1}',
      '#gm5-load b{font:900 clamp(28px,min(8vh,11vw),64px) Impact,Arial Black,sans-serif;letter-spacing:.08em;color:#ff6a10;text-shadow:0 0 18px #ff6a1088}',
      '#gm5-load small{font:700 clamp(12px,2.4vh,18px) Impact,Arial Black,sans-serif;letter-spacing:.3em;color:#e6cfc6}',
      '#gm5-load i{display:block;width:min(60vw,420px);height:8px;background:#2a1208;border:1px solid #ff6a1055}',
      '#gm5-load i em{display:block;height:100%;width:0;background:#ff6a10;box-shadow:0 0 10px #ff6a10;transition:width .2s}',
      '#gm5-heat{position:absolute;inset:0;z-index:3;pointer-events:none;opacity:0;transition:opacity .2s;background:radial-gradient(ellipse at center,rgba(255,90,10,0) 35%,rgba(255,90,10,.42) 100%)}'
    ].join('\n');
    document.head.appendChild(css);
    var app = document.getElementById('app') || document.body;
    var load = document.createElement('div'); load.id = 'gm5-load';
    load.innerHTML = '<small>LEVEL 3</small><b>THE FOUNDRY</b><small class="s">LOADING</small><i><em></em></i>';
    app.appendChild(load);
    var loadBar = load.querySelector('em'), loadSub = load.querySelector('.s');
    var heat = document.createElement('div'); heat.id = 'gm5-heat'; app.appendChild(heat);

    // ---------------------------------------------------------------- what belongs to the Dock (hidden here)
    var dockObjs = (function () {
      var keep = new Set(), seen = new Set();
      function visit(v, depth) {
        if (!v || typeof v !== 'object' || depth > 5 || seen.has(v)) return; seen.add(v);
        if (v.isObject3D) { keep.add(v); if (depth > 2) return; }
        if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) visit(v[i], depth + 1); return; }
        if (v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture) return;
        for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) visit(v[k], depth + 1); }
      }
      Object.keys(G).forEach(function (k) { if (['world', 'scene', 'camera', 'input', 'hud', 'hudCache', 'gm3', 'gm4', 'gm5'].indexOf(k) < 0) visit(G[k], 0); });
      (G.world.pointLights || []).forEach(function (l) { keep.add(l); });
      if (G.world.moon) { keep.add(G.world.moon); if (G.world.moon.target) keep.add(G.world.moon.target); }
      if (G.world.dust) keep.add(G.world.dust);
      return scene.children.filter(function (c) {
        if (keep.has(c) || c.isCamera || (c.userData && c.userData.gmKeep)) return false;
        if (c.isHemisphereLight || c.isAmbientLight || (c.name && /^gm_pool_light/.test(c.name))) return false;
        var hit = false; c.traverse(function (o) { if (keep.has(o)) hit = true; });
        return !hit;
      });
    })();

    // ---------------------------------------------------------------- loading
    var progress = {};
    function setProgress() {
      var got = 0, tot = 0; Object.keys(progress).forEach(function (k) { got += progress[k][0]; tot += progress[k][1] || 1; });
      var f = tot ? got / tot : 0; loadBar.style.width = Math.round(f * 100) + '%';
      loadSub.textContent = F.ready ? 'READY' : 'LOADING ' + Math.round(f * 100) + '%';
    }
    var glbP = {};
    function loadGLB(name) {
      if (glbP[name]) return glbP[name];
      progress[name] = [0, 1];
      return glbP[name] = new Promise(function (res, rej) {
        var ld = new X.GLTF(); if (window.MeshoptDecoder) ld.setMeshoptDecoder(window.MeshoptDecoder);
        ld.load(BASE + FILES[name] + VER, function (g) { progress[name] = [1, 1]; setProgress(); F.models[name] = g.scene; res(g.scene); },
          function (e) { if (e && e.total) { progress[name] = [e.loaded, e.total]; setProgress(); } }, rej);
      });
    }
    function prepare() {
      if (F.ready) return Promise.resolve();
      if (F.loading) return F.loading;
      var jobs = Object.keys(FILES).map(loadGLB);
      ['twist', 'tangle', 'grunt'].concat(G4.CD_KEYS).forEach(function (k) { progress['m_' + k] = [0, 1]; jobs.push(G4.load(k).then(function () { progress['m_' + k] = [1, 1]; setProgress(); })); });
      F.loading = Promise.all(jobs).then(function () { buildWorld(); F.ready = true; setProgress(); });
      F.loading.catch(function (e) { console.error('[gm-foundry] download failed', e); F.loading = null; });
      return F.loading;
    }

    // ---------------------------------------------------------------- the world (built in code around Misty's set pieces)
    var STD = null, TEX = null, lava = [], glows = [], furnace = null, pours = [], mech = null, sign = null;
    function findCtors() {
      F.models.stacks.traverse(function (o) { if (!STD && o.isMesh && o.material) { STD = o.material.constructor; if (o.material.map) TEX = o.material.map.constructor; } });
    }
    function canvasTex(w, h, draw, rx, ry) {
      var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
      var t = new TEX(c); t.needsUpdate = true; t.colorSpace = 'srgb'; t.wrapS = t.wrapT = 1000; t.repeat.set(rx || 1, ry || 1); t.anisotropy = 4;
      return t;
    }
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function floorTex() {      // scorched steel deck plates, rivets, slag stains
      return canvasTex(512, 512, function (g, w, h) {
        g.fillStyle = '#26201d'; g.fillRect(0, 0, w, h);
        for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) {
          var x = i * 256, y = j * 256, sh = 30 + Math.random() * 14;
          g.fillStyle = 'rgb(' + (sh + 6) + ',' + (sh) + ',' + (sh - 4) + ')'; g.fillRect(x + 3, y + 3, 250, 250);
          g.strokeStyle = '#0e0b0a'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, 252, 252);
          g.fillStyle = '#4a423c'; for (var r = 0; r < 4; r++) { var rx = x + (r % 2 ? 238 : 18), ry = y + (r < 2 ? 18 : 238); g.beginPath(); g.arc(rx, ry, 4, 0, 7); g.fill(); }
          for (var k = 0; k < 9; k++) { g.strokeStyle = 'rgba(80,70,62,' + rnd(0.08, 0.22) + ')'; g.lineWidth = 1; g.beginPath(); var sx = x + rnd(10, 246), sy = y + rnd(10, 246); g.moveTo(sx, sy); g.lineTo(sx + rnd(-60, 60), sy + rnd(-8, 8)); g.stroke(); }
        }
        for (var s = 0; s < 14; s++) { var gx = rnd(0, w), gy = rnd(0, h), gr = rnd(14, 60), gg = g.createRadialGradient(gx, gy, 0, gx, gy, gr); gg.addColorStop(0, 'rgba(8,4,2,.55)'); gg.addColorStop(1, 'rgba(8,4,2,0)'); g.fillStyle = gg; g.fillRect(gx - gr, gy - gr, gr * 2, gr * 2); }
        for (var e = 0; e < 5; e++) { var ex = rnd(0, w), ey = rnd(0, h), er = rnd(6, 16), eg = g.createRadialGradient(ex, ey, 0, ex, ey, er); eg.addColorStop(0, 'rgba(255,110,20,.35)'); eg.addColorStop(1, 'rgba(255,110,20,0)'); g.fillStyle = eg; g.fillRect(ex - er, ey - er, er * 2, er * 2); }
      }, 7, 16);
    }
    function lavaTex() {
      return canvasTex(256, 256, function (g, w, h) {
        g.fillStyle = '#b32a02'; g.fillRect(0, 0, w, h);
        for (var i = 0; i < 70; i++) { var x = rnd(0, w), y = rnd(0, h), r = rnd(8, 40), gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, Math.random() < 0.5 ? 'rgba(255,220,90,.9)' : 'rgba(255,120,20,.85)'); gr.addColorStop(1, 'rgba(255,80,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
        for (var j = 0; j < 30; j++) { g.fillStyle = 'rgba(40,8,0,' + rnd(0.3, 0.6) + ')'; g.beginPath(); g.ellipse(rnd(0, w), rnd(0, h), rnd(4, 18), rnd(2, 7), rnd(0, 3), 0, 7); g.fill(); }
      }, 6, 1);
    }
    function signTex() {
      return canvasTex(1024, 192, function (g, w, h) {
        g.clearRect(0, 0, w, h); g.font = '900 120px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = '#ff1fcf'; g.shadowBlur = 30; g.fillStyle = '#ff5ad8'; g.fillText('THE FOUNDRY', w / 2, h / 2 + 6);
        g.shadowBlur = 0; g.fillStyle = '#ffe6f8'; g.fillText('THE FOUNDRY', w / 2, h / 2 + 6);
      }, 1, 1);
    }
    function fitTo(obj, height) {          // scale a model to a height and stand it on y = 0
      obj.updateMatrixWorld(true);
      var lo = 1e9, hi = -1e9;
      obj.traverse(function (o) { if (o.isMesh) { o.geometry.computeBoundingBox(); var b = o.geometry.boundingBox; T1.set(0, b.min.y, 0).applyMatrix4(o.matrixWorld); T2.set(0, b.max.y, 0).applyMatrix4(o.matrixWorld); lo = Math.min(lo, T1.y, T2.y); hi = Math.max(hi, T1.y, T2.y); } });
      var s = height / Math.max(0.01, hi - lo), g = new X.Group(); obj.scale.setScalar(s); obj.position.y = -lo * s; g.add(obj); return g;
    }
    function steel(col, rough) { return new STD({ color: col == null ? 0x2b2522 : col, roughness: rough == null ? 0.78 : rough, metalness: 0.45 }); }
    function box(w, h, d, mat, x, y, z) { var m = new X.Mesh(new X.Box(w, h, d), mat); m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = true; return m; }
    function glowMat(col, op) { return new X.Basic({ color: col, transparent: true, opacity: op == null ? 0.9 : op, blending: 2, depthWrite: false, fog: false }); }

    function buildWorld() {
      findCtors();
      var w = new X.Group(); w.name = 'gm5_foundry_world'; w.userData.gmKeep = true;
      // deck
      var floor = new X.Mesh(new X.Plane(30, 68).rotateX(-Math.PI / 2), new STD({ map: floorTex(), roughness: 0.82, metalness: 0.35 }));
      floor.position.set(0, 0, 31); floor.receiveShadow = true; w.add(floor);
      // walls: dark steel with molten trim and a few hot-pink neon strips (DLS)
      var wm = steel(0x1d1817), trimO = glowMat(C.orange, 0.95), trimP = glowMat(C.pink, 0.95);
      w.add(box(1, 5, 68, wm, -15.5, 2.5, 31)); w.add(box(1, 5, 68, wm, 15.5, 2.5, 31));
      w.add(box(32, 5, 1, wm, 0, 2.5, -2.5));
      w.add(box(32, 7.5, 1.6, wm, 0, 3.75, 65));
      [-15, 15].forEach(function (x) { var t = box(0.12, 0.12, 68, trimO, x + (x < 0 ? 0.02 : -0.02), 4.2, 31); w.add(t); for (var z = 4; z < 62; z += 12) w.add(box(0.1, 1.6, 0.1, trimP, x + (x < 0 ? 0.04 : -0.04), 2.6, z)); });
      w.add(box(32, 0.14, 0.14, trimO, 0, 7.3, 64.1));
      // furnace mouth in the north wall
      furnace = new X.Mesh(new X.Plane(10, 4.2), new X.Basic({ color: 0xff4a10, fog: false })); furnace.position.set(0, 2.3, 64.15); furnace.rotation.y = Math.PI; w.add(furnace);
      var grate = steel(0x141010, 0.6);
      for (var gx = -4.6; gx <= 4.61; gx += 0.92) w.add(box(0.2, 4.4, 0.2, grate, gx, 2.3, 64.0));
      w.add(box(10.4, 0.3, 0.3, grate, 0, 4.5, 64.0)); w.add(box(10.4, 0.3, 0.3, grate, 0, 1.2, 64.0));
      var fglow = new X.Mesh(new X.Plane(12, 5.4), glowMat(0xff6a10, 0.1)); fglow.position.set(0, 2.8, 64.1); fglow.rotation.y = Math.PI; w.add(fglow); glows.push(fglow);
      sign = new X.Mesh(new X.Plane(12, 2.25), new X.Basic({ map: signTex(), transparent: true, depthWrite: false, fog: false })); sign.position.set(0, 5.95, 64.12); sign.rotation.y = Math.PI; w.add(sign);
      // lava channels with steel bridges in the middle
      var lt = lavaTex();
      CHANNELS.forEach(function (ch, i) {
        [-1, 1].forEach(function (sx) {
          var len = 15 - BRIDGE, cx = sx * (BRIDGE + len / 2);
          var m = new X.Mesh(new X.Plane(len, CH_HALF * 2).rotateX(-Math.PI / 2), new X.Basic({ map: lt, color: 0xffffff, fog: false })); m.position.set(cx, 0.03, ch.z); w.add(m);
          var gl = new X.Mesh(new X.Plane(len, CH_HALF * 2 + 1.4).rotateX(-Math.PI / 2), glowMat(0xff5a10, 0.28)); gl.position.set(cx, 0.06, ch.z); w.add(gl); glows.push(gl);
          lava.push(m);
          [-1, 1].forEach(function (sz) { w.add(box(len, 0.16, 0.22, steel(0x3a302a), cx, 0.08, ch.z + sz * (CH_HALF + 0.11))); });
        });
        // the bridge plate (floods during a pour)
        var br = new X.Mesh(new X.Plane(BRIDGE * 2, CH_HALF * 2 + 0.2).rotateX(-Math.PI / 2), new STD({ color: 0x4a403a, roughness: 0.6, metalness: 0.7 })); br.position.set(0, 0.04, ch.z); w.add(br);
        var bflood = new X.Mesh(new X.Plane(BRIDGE * 2, CH_HALF * 2 + 0.2).rotateX(-Math.PI / 2), new X.Basic({ map: lt, transparent: true, opacity: 0, fog: false, depthWrite: false })); bflood.position.set(0, 0.05, ch.z); w.add(bflood);
        [-1, 1].forEach(function (sx) { w.add(box(0.12, 0.9, CH_HALF * 2 + 0.4, steel(0x5a4c44, 0.5), sx * BRIDGE, 0.45, ch.z)); w.add(box(0.06, 0.06, CH_HALF * 2 + 0.4, trimP, sx * BRIDGE, 0.92, ch.z)); });
        // the trough that pours into this channel, up on the side platform
        var tr = fitTo(F.models.trough.clone(true), 3.2); tr.position.set(ch.side * 12.4, 0.6, ch.z); tr.rotation.y = ch.side > 0 ? Math.PI : 0;
        w.add(box(3.6, 0.6, 3.4, wm, ch.side * 12.6, 0.3, ch.z));
        w.add(tr);
        var stream = new X.Mesh(new X.Cyl(0.28, 0.42, 2.6, 10, 1, true), glowMat(0xffa030, 0.9)); stream.position.set(ch.side * 10.6, 1.3, ch.z); stream.visible = false; w.add(stream);
        pours.push({ ch: ch, trough: tr, stream: stream, flood: bflood, tilt: 0 });
      });
      // ingot pallets (cover) — glowing hot ingots on steel skids
      F.pallets = [[-7, 11], [7, 12], [-6.5, 30], [6.5, 30.5], [-11, 57], [11, 55]].map(function (p) {
        var g = new X.Group(); g.position.set(p[0], 0, p[1]);
        g.add(box(2.4, 0.3, 1.6, steel(0x3a302a), 0, 0.15, 0));
        for (var r = 0; r < 2; r++) for (var c = 0; c < 3; c++) g.add(box(0.7, 0.32, 0.5, new STD({ color: 0x2a1610, emissive: 0xff4a08, emissiveIntensity: 0.16 + Math.random() * 0.22, roughness: 0.55, metalness: 0.7 }), -0.8 + c * 0.8, 0.46 + r * 0.33, (r ? 0.15 : -0.15)));
        w.add(g);
        return { minX: p[0] - 1.25, maxX: p[0] + 1.25, minZ: p[1] - 0.85, maxZ: p[1] + 0.85, h: 1.0 };
      });
      // smokestacks at the corners, outside the walls
      [[-18.5, -5], [18.5, -5], [-18.5, 68], [18.5, 68]].forEach(function (p, i) {
        var s = fitTo(F.models.stacks.clone(true), 22 + (i % 2) * 3); s.position.set(p[0], 0, p[1]); s.rotation.y = i * 1.3; w.add(s);
      });
      F.stackTops = [[-18.5, 23.5, -5], [18.5, 26.5, -5], [-18.5, 23.5, 68], [18.5, 26.5, 68]];
      // Misty's hanging catwalks: one over each lava channel, two along the walls (set dressing, high over the floor)
      [[-4.5, 20, 0, 12, 4.2], [5, 40, 0, 12, 4.2], [-12.4, 30, Math.PI / 2, 14, 4.8], [12.4, 10, -Math.PI / 2, 14, 4.8]].forEach(function (c) {
        var cw = fitTo(F.models.catwalk.clone(true), c[3] * 0.59); cw.position.set(c[0], c[4], c[1]); cw.rotation.y = c[2]; w.add(cw);
        // bottom of the chains sits at y = c[4]; the deck is up top
      });
      // the war mech, dormant behind the furnace wall (only his top half rises over it)
      mech = fitTo(F.models.mech, 14); mech.position.set(0, 2.6, 69.5); mech.rotation.y = Math.PI; w.add(mech);
      mech.traverse(function (o) { if (o.isMesh && o.material) { var m = o.material = o.material.clone(); if (m.emissive) { m.emissive.setHex(0x6a3a4a); m.emissiveMap = m.map; m.emissiveIntensity = 0.55; } } });   // reads against the smoke even far from the lights
      w.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } if (o.isLight) o.visible = false; });
      F.world = w;
    }

    // ---------------------------------------------------------------- the same catwalks hang over the Dockyard (Level 1 only)
    var DOCK_CW = [[-12.2, 28, Math.PI / 2, 14, 5.4], [3, 70, 0, 12, 6.2], [-12.2, 112, Math.PI / 2, 14, 5.4], [-2, 160, 0, 12, 6.2]];
    var dockDress = null;
    setTimeout(function () {
      loadGLB('catwalk').then(function (m) {
        var g = new X.Group(); g.name = 'gm5_dock_catwalks'; g.userData.gmKeep = true;
        DOCK_CW.forEach(function (c) { var cw = fitTo(m.clone(true), c[3] * 0.59); cw.position.set(c[0], c[4], c[1]); cw.rotation.y = c[2]; g.add(cw); });
        g.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
        g.visible = L2.level === 1; scene.add(g); dockDress = g;
      }).catch(function (e) { console.warn('[gm-foundry] dock catwalks skipped', e); });
    }, 3500);

    // ---------------------------------------------------------------- swap Dock <-> Foundry
    function enterWorld() {
      if (F.built) return;
      var W = G.world;
      F.hidden = dockObjs.map(function (o) { var v = o.visible; o.visible = false; return [o, v]; });
      scene.add(F.world);
      var hemi = scene.children.find(function (c) { return c.isHemisphereLight; });
      F.saved = {
        colliders: W.colliders, anchors: W.lightAnchors, puddles: W.puddles, bounds: X.getBounds(), z0: window.__gmZ0, z1: window.__gmZ1,
        fogCol: scene.fog ? scene.fog.color.getHex() : 0, fogDen: scene.fog ? scene.fog.density : 0, bg: scene.background,
        moonCol: W.moon ? W.moon.color.getHex() : 0, moonInt: W.moon ? W.moon.intensity : 0,
        hemi: hemi ? [hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity] : null
      };
      var cols = F.pallets.map(function (c) { return { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, h: c.h, active: true, gm5: 'pallet' }; });
      CHANNELS.forEach(function (ch) { cols.push({ minX: ch.side * 12.6 - 1.8, maxX: ch.side * 12.6 + 1.8, minZ: ch.z - 1.7, maxZ: ch.z + 1.7, h: 2.5, active: true, gm5: 'trough' }); });
      W.colliders = cols; W.puddles = [];
      X.setBounds(ARENA.minX, ARENA.maxX); window.__gmZ0 = ARENA.minZ; window.__gmZ1 = ARENA.maxZ;
      // molten light: orange anchors along the channels and the furnace, hot pink on the mech
      var A = [];
      CHANNELS.forEach(function (ch) { [-9, -3, 3, 9].forEach(function (x) { A.push({ pos: new V3(x, 1.6, ch.z), color: C.orange, intensity: 16, dist: 13 }); }); });
      A.push({ pos: new V3(0, 3, 62), color: 0xff5a10, intensity: 30, dist: 22 });
      A.push({ pos: new V3(0, 9, 66), color: C.pink, intensity: 22, dist: 18 });
      [6, 30, 50].forEach(function (z) { A.push({ pos: new V3(-12, 4, z), color: 0xff7a30, intensity: 10, dist: 14 }); A.push({ pos: new V3(12, 4, z + 4), color: 0xff7a30, intensity: 10, dist: 14 }); });
      W.lightAnchors = A;
      if (scene.fog) { scene.fog.color.setRGB(0.1, 0.035, 0.02); scene.fog.density = 0.014; }
      scene.background = new X.Color(0x0b0302);
      if (W.moon) { W.moon.color.setRGB(1, 0.66, 0.45); W.moon.intensity = 1.15; }
      if (hemi) { hemi.color.setRGB(0.5, 0.28, 0.2); hemi.groundColor.setHex(0x0c0403); hemi.intensity = 1.35; }
      F.built = true;
    }
    function leaveWorld() {
      if (!F.built) return;
      var W = G.world, s = F.saved;
      scene.remove(F.world);
      F.hidden.forEach(function (p) { p[0].visible = p[1]; }); F.hidden = [];
      W.colliders = s.colliders; W.lightAnchors = s.anchors; W.puddles = s.puddles;
      X.setBounds(s.bounds[0], s.bounds[1]); window.__gmZ0 = s.z0; window.__gmZ1 = s.z1;
      if (scene.fog) { scene.fog.color.setHex(s.fogCol); scene.fog.density = s.fogDen; }
      scene.background = s.bg;
      if (W.moon) { W.moon.color.setHex(s.moonCol); W.moon.intensity = s.moonInt; }
      var hemi = scene.children.find(function (c) { return c.isHemisphereLight; });
      if (hemi && s.hemi) { hemi.color.setHex(s.hemi[0]); hemi.groundColor.setHex(s.hemi[1]); hemi.intensity = s.hemi[2]; }
      F.built = false; heat.style.opacity = '0';
    }

    // ---------------------------------------------------------------- waves
    var WAVES = [
      { title: 'THE CINDERDOLLS', sub: 'CINDER’S CREW WANTS PAYBACK', obj: 'Clear the smelting floor. Cross the lava on the bridges.', batches: [{ list: ['d', 'd', 'd', 'd'], when: -1 }] },
      { title: 'MOLTEN SHIFT', sub: 'CINDERDOLLS + IRON ROSE', obj: 'Hold the floor. Watch for the POUR.', batches: [{ list: ['d', 'd', 'g'], when: -1 }, { list: ['d', 'g', 'd'], when: 2 }] }
    ];
    function spawnOne(kind, i) {
      var x = clamp((i % 2 ? 1 : -1) * (2 + (i >> 1) * 3.2) + (Math.random() - 0.5) * 2, -11, 11), z = 52 + Math.random() * 6;
      var e = G.spawnEnemy(kind === 'g' ? 'e' : 'v', new V3(x, 0, z));
      if (!e) return null;
      var key = kind === 'g' ? 'grunt' : G4.CD_KEYS[(F.cdN++) % G4.CD_KEYS.length];
      if (!G4.dress(e, key)) e.gm4want = key;
      e.gm5 = kind; e.stateT = 0.3 + i * 0.25;
      return e;
    }
    function alive() { return G.enemies.filter(function (e) { return e.state !== 'dead'; }); }
    function startWave(i) {
      F.stage = 'wave'; F.waveIdx = i; F.batch = 0; F.waveT = 0;
      var w = WAVES[i]; G.banner(w.title, w.sub, 2.4); snd(function () { PA.waveStart(); }); G.setObjective(w.obj);
    }
    function wavesTick(dt) {
      if (F.stage === 'pre') { F.waveT -= dt; if (F.waveT <= 0) startWave(0); return; }
      if (F.stage === 'gap') { F.waveT -= dt; if (F.waveT <= 0) { if (F.waveIdx + 1 < WAVES.length) startWave(F.waveIdx + 1); else startSisters(); } return; }
      if (F.stage === 'wave') {
        var w = WAVES[F.waveIdx], n = alive().length; F.waveT += dt;
        if (F.spawnLock > 0) F.spawnLock -= dt;
        if (F.batch < w.batches.length) {
          if (F.pending || F.spawnLock > 0) return;          // let the last group land before counting heads
          var b = w.batches[F.batch];
          if (b.when < 0 || n <= b.when) { var run = F.run; b.list.forEach(function (k, i) { F.pending++; setTimeout(function () { F.pending = Math.max(0, F.pending - 1); if (F.active && F.run === run && F.stage === 'wave' && G.state !== 'title') spawnOne(k, i); }, i * 240); }); F.batch++; F.spawnLock = 1.2; }
          return;
        }
        if (F.spawnLock > 0 || F.pending) return;
        if (n === 0 && G.enemies.length === 0) {
          F.stage = 'gap'; F.waveT = 3.2;
          V.hp = Math.min(V.maxHp, V.hp + 30); K.hp = K.maxHp; if (G.k.downed) { G.k.downed = false; G.k.downT = 0; K.cm.pivot.rotation.x = 0; K.cm.pivot.position.y = 0; }
          snd(function () { PA.waveClear(); });
          G.banner('FLOOR CLEARED', F.waveIdx + 1 < WAVES.length ? '+30 HP · MORE COMING' : '+30 HP · SOMEBODY’S COMING DOWN THE CHUTE', 2.6);
        }
      }
      if (F.stage === 'sisters') sistersTick(dt);
      if (F.stage === 'cinder') cinderTick(dt);
    }
    // ---------------------------------------------------------------- the Twisted Sisters arrive
    function startSisters() {
      F.stage = 'sisters'; F.sisT = 0; F.pour = null;
      pours.forEach(function (p) { p.stream.visible = false; p.flood.material.opacity = 0; });
      var a = G.spawnEnemy('e', new V3(-2, 0, 56)), b = G.spawnEnemy('e', new V3(2, 0, 57));
      [a, b].forEach(function (e, i) { e.gm5 = 'sister'; e.def = Object.assign({}, e.def, { speed: 4.2 }); G4.dress(e, i ? 'tangle' : 'twist'); });
      F.sisters = [a, b];
      G.banner('THE TWISTED SISTERS', 'TAG TEAM · NO MERCY', 3); snd(function () { PA.scream(); });
      G.setObjective('The Twisted Sisters. Beat them both.');
    }
    function sistersTick(dt) {
      if (!F.sisters || F.fighting) return;
      F.sisT += dt;
      var a = F.sisters[0], d = Math.hypot(a.pos.x - V.pos.x, a.pos.z - V.pos.z);
      if ((d < 13 || F.sisT > 3.8) && a.state !== 'spawn' && V.hp > 0 && !(G.sling && G.sling.phase !== 'none') && !document.body.classList.contains('gm2-cine')) {
        F.fighting = true;
        // the ring: clear deck north of the second channel
        V.pos.set(clamp(V.pos.x, -3, 3), 0, 48.5); V.vel.set(0, 0, 0); V.y = 0;
        K.pos.set(V.pos.x - 1.7, 0, 47); (G.allies || []).forEach(function (A, i) { A.a.pos.set(V.pos.x + (i ? 1.9 : -3.2), 0, 46.6); A.a.vel.set(0, 0, 0); A.a.y = 0; });
        G4.sisters(F.sisters[0], F.sisters[1]).then(function (res) {
          F.fighting = false;
          if (res === 'win') cinderComing(4.6);
          else G.lose();
        });
      }
    }

    // ---------------------------------------------------------------- CINDER, the last contract (Brianna's)
    // Stand-in body until his panther-tank model is made: drop the GLB in story/models, add it to MODELS as 'cinder', change CINDER_BODY.
    var CINDER_BODY = 'syndicate', bossName = document.querySelector('#boss .bn'), bossWas = bossName && bossName.textContent;
    function bossBar(on) { G.hud.boss.classList.toggle('hidden', !on); if (bossName) bossName.textContent = on ? 'CINDER — IRON ROSE' : bossWas; }
    function cinderComing(wait) {
      F.stage = 'cinder'; F.cinder = null; F.cinT = wait; F.cinWait = wait; F.cinSaid = false; F.cinDolls = false; F.cinRoll = 0;
      V.hp = Math.min(V.maxHp, V.hp + 40); K.hp = K.maxHp;
      G.setObjective('Something big is moving in the dark.');
    }
    function cinderTick(dt) {
      if (F.cinT > 0) {
        F.cinT -= dt; F.cinRoll -= dt;
        if (!F.cinSaid && F.cinT < F.cinWait - 1.2) { F.cinSaid = true; G.banner('“YOU’LL HEAR ME', 'BEFORE YOU SEE ME.”', 2.6); }
        if (F.cinRoll <= 0) { F.cinRoll = 0.42; G.shake(0.16 + 0.3 * (1 - F.cinT / F.cinWait)); snd(function () { PA.tone('sawtooth', 46, 34, 0.4, 0.3); }); }   // treads
        if (F.cinT <= 0) {
          var c = F.cinder = G.spawnEnemy('e', new V3(0, 0, 57));
          c.gm5 = 'cinder'; c.gmBoss = true; c.hp = c.maxHp = 620; c.radius = Math.max(c.radius || 0.6, 0.95); c.def = Object.assign({}, c.def, { speed: 4.4 });
          if (!G4.dress(c, CINDER_BODY)) c.gm4want = CINDER_BODY;
          bossBar(true); G.banner('CINDER', 'HE HOLDS BRIANNA’S CONTRACT', 3); G.shake(0.7); snd(function () { PA.scream(); });
          G.setObjective('Put Cinder down. Burn the last contract.');
        }
        return;
      }
      var b = F.cinder; if (!b) return;
      G.setW('hp-boss', Math.max(0, b.hp) / b.maxHp);
      if (b.state !== 'dead' && !F.cinDolls && b.hp < b.maxHp * 0.5) {            // half health: his crew jumps in
        F.cinDolls = true; G.banner('“DOLLS! GET HER!”', '', 1.8);
        for (var i = 0; i < 3; i++) spawnOne('d', i);
      }
      if (b.state === 'dead') {
        F.won = true; F.stage = 'done'; bossBar(false);
        G.enemies.slice().forEach(function (e) { if (e !== b && e.state !== 'dead') try { G.killEnemy(e, 'vixen'); } catch (er) {} });
        try { G.particles.burst(T1.copy(b.pos).setY(1.4), 50, new X.Color(0xff7a1f), 7, 0.22, 1, 4, 1.2); } catch (er) {}
        G.shake(0.8); G.banner('BRIANNA’S CONTRACT', 'BURNED. THAT’S ALL THREE.', 3);
        var run = F.run; setTimeout(function () { if (F.active && F.run === run && G.state === 'playing') G.win(); }, 2600);
      }
    }

    // ---------------------------------------------------------------- the floor: lava + the pour
    function onLava(a, flooded) {
      if (a.y > 0.25) return null;
      for (var i = 0; i < CHANNELS.length; i++) {
        var ch = CHANNELS[i];
        if (Math.abs(a.pos.z - ch.z) < CH_HALF + (a.radius || 0.4) * 0.4 && Math.abs(a.pos.x) < 15 && (Math.abs(a.pos.x) > BRIDGE || flooded === i)) return ch;
      }
      return null;
    }
    function floorTick(dt) {
      var t = G.time;
      lava.forEach(function (m) { if (m.material.map) m.material.map.offset.x = (t * 0.03) % 1; });
      glows.forEach(function (g, i) { g.material.opacity = (i === 0 ? 0.1 : 0.24) + Math.sin(t * 3 + i) * (i === 0 ? 0.03 : 0.06); });
      if (furnace) furnace.material.color.setRGB(0.95, 0.27 + Math.sin(t * 7) * 0.04 + Math.random() * 0.03, 0.04);
      if (mech) mech.rotation.y = Math.PI + Math.sin(t * 0.25) * 0.05;
      // the pour cycle (paused while the sisters fight)
      if (F.stage === 'wave' || F.stage === 'gap') {
        if (!F.pour) {
          F.pourT -= dt;
          if (F.pourT <= 0) { F.pour = { i: F.pourIdx % 2, t: 0 }; F.pourIdx++; var P = pours[F.pour.i]; G.banner('POUR!', P.ch.z < 30 ? 'SOUTH CHANNEL FLOODS — GET OFF THE BRIDGE' : 'NORTH CHANNEL FLOODS — GET OFF THE BRIDGE', 1.6); snd(function () { PA.tone('sawtooth', 70, 40, 1.2, 0.35); PA.clang(); }); }
        } else {
          var p = pours[F.pour.i], u = F.pour.t += dt;
          p.tilt = u < 1.4 ? u / 1.4 : u < 4.2 ? 1 : Math.max(0, 1 - (u - 4.2) / 0.8);
          p.trough.rotation.z = p.ch.side * -0.55 * p.tilt;
          p.stream.visible = u > 1.2 && u < 4.4; p.stream.scale.y = 0.8 + Math.random() * 0.4;
          p.flood.material.opacity = u < 1.4 ? (Math.sin(u * 18) > 0 ? 0.25 : 0) : u < 4.2 ? 0.95 : Math.max(0, 0.95 - (u - 4.2) * 1.2);
          if (u > 1.4 && u < 4.2 && Math.random() < 0.5) G.particles.burst(T1.set((Math.random() - 0.5) * 22, 0.2, p.ch.z), 2, new X.Color(0xffa030), 3, 0.14, 0.5, -6, 1);
          F.pour.hot = u > 1.4 && u < 4.2;
          if (u > 5) { F.pour = null; F.pourT = 12 + Math.random() * 4; p.trough.rotation.z = 0; p.flood.material.opacity = 0; }
        }
      }
      // embers off the lava, smoke off the stacks
      F.emberT -= dt;
      if (F.emberT <= 0) { F.emberT = 0.12; var ch = CHANNELS[Math.random() < 0.5 ? 0 : 1]; G.particles.burst(T1.set((Math.random() < 0.5 ? -1 : 1) * (BRIDGE + Math.random() * 11), 0.2, ch.z + (Math.random() - 0.5) * 2), 1, new X.Color(0xffa040), 1.2, 0.1, 1.6, 2.5, 1); }
      F.smokeT -= dt;
      if (F.smokeT <= 0) { F.smokeT = 0.35; var st = F.stackTops[(Math.random() * 4) | 0]; G.particles.burst(T1.set(st[0], st[1], st[2]), 2, new X.Color(0x3a3230), 1.2, 0.9, 3, 1.5, 1); }
      // who's standing in it
      var floodI = F.pour && F.pour.hot ? F.pour.i : -1, hot = false;
      var list = [V].concat(G.k.downed ? [] : [K]).concat(G.enemies.filter(function (e) { return e.state !== 'dead' && e.gm5 !== 'sister' && e.gm5 !== 'cinder'; }));
      list.forEach(function (q) {
        if (q.hazardCd > 0) return;
        var ch = onLava(q, floodI >= 0 && CHANNELS[floodI] ? floodI : -1);
        if (!ch) return;
        if (q === V) hot = true;
        q.hazardCd = 0.4;
        G.hurt(q, q === V ? 6 : 10, T2.set(0, 0, Math.sign(q.pos.z - ch.z) || 1), 3, { source: 'hazard', stagger: 0.15, color: 0xff7a1f });
        try { q.flash(0xff7a1f, 0.15); } catch (e) {}
        G.particles.burst(T1.copy(q.pos).setY(0.4), 8, new X.Color(0xff7a1f), 4, 0.14, 0.35, -4, 1);
        if (q !== V && q !== K) { F.burns++; if (q.hp <= 0 || q.state === 'dead') G.addChaos(6); }
      });
      if (hot) { heat.style.opacity = '1'; F.heatT = 0.35; }
      else if (F.heatT > 0) { F.heatT -= dt; if (F.heatT <= 0) heat.style.opacity = '0'; }
    }

    // ---------------------------------------------------------------- start / restart / leave Level 3
    function placeFamily(z) {
      G.placeHeroes(z);
      V.pos.set(0, 0, z); V.heading = 0; V.y = 0; V.vel.set(0, 0, 0);
      K.pos.set(-1.6, 0, z - 1.2);
      (G.allies || []).forEach(function (A, i) { A.a.pos.set(i ? 1.8 : -3, 0, z - 1.8); A.a.vel.set(0, 0, 0); A.a.y = 0; A.a.vy = 0; A.a.heading = 0; A.downed = false; A.a.hp = A.a.maxHp; A.sig = null; });
      G.camYaw = 0; G.camInit = false;
    }
    function resetLevelState() {
      F.stage = 'off'; F.batch = 0; F.pending = 0; F.run = (F.run || 0) + 1; F.waveT = 0; F.sisters = null; F.cinder = null; F.fighting = false; F.won = false; bossBar(false); F.pour = null; F.pourT = 9; F.pourIdx = 0; F.burns = 0;
      pours.forEach(function (p) { p.stream.visible = false; p.flood.material.opacity = 0; p.trough.rotation.z = 0; });
      heat.style.opacity = '0';
    }
    function begin(fresh, atSisters) {
      G.clearDynamic();
      resetLevelState();
      enterWorld();
      F.active = true; L2.level = 3; setScreens(true);
      G.wave = 3; G.waveActive = false; G.waveCleared = false; G.gateOpen = false; G.introT = 1e9; G.batch = 0;
      V.hp = V.maxHp; K.hp = K.maxHp; G.k.downed = false; G.k.downT = 0;
      G.chaos = fresh ? Math.max(G.chaos, 35) : Math.max(G.chaos, 50); G.chaosReadyAnnounced = G.chaos >= 100;
      G.hud.boss.classList.add('hidden');
      if (atSisters === 'cinder') { placeFamily(46); F.waveIdx = WAVES.length - 1; cinderComing(3); }
      else if (atSisters) { placeFamily(46); F.waveIdx = WAVES.length - 1; F.stage = 'gap'; F.waveT = 1.2; }
      else { placeFamily(3); F.stage = 'pre'; F.waveT = 2.6; G.setObjective('The Foundry. Cinder’s furnace floor.'); }
    }
    function startFoundry(fromWin, atSisters) {
      if (F.active || F.starting) return;
      F.starting = true;
      G.setState('gm5_loading');
      load.classList.add('on'); requestAnimationFrame(function () { load.classList.add('vis'); });
      setProgress();
      snd(function () { PA.tone('sine', 45, 90, 1.4, 0.5); });
      var t0 = performance.now();
      prepare().then(function () {
        if (L2.level === 2 && L2.leave) L2.leave();
        begin(true, atSisters);
        var wait = Math.max(0, 1600 - (performance.now() - t0));
        setTimeout(function () {
          F.starting = false;
          G.setState('playing');
          load.classList.remove('vis'); setTimeout(function () { load.classList.remove('on'); }, 500);
          G.banner('THE FOUNDRY', 'LEVEL 3 · “Feel that heat, girls? That’s Cinder’s house.”', 3);
          snd(function () { PA.waveStart(); });
        }, wait);
      }).catch(function (e) {
        console.error('[gm-foundry] could not start Level 3', e);
        F.starting = false; load.classList.remove('vis', 'on');
        if (!fromWin) { G.setState('title'); var ls = document.getElementById('load-status'); if (ls) ls.textContent = 'The Foundry didn\u2019t load. Check your connection and try again.'; return; }
        G.state = 'playing'; F.won = true; O.win.call(G);
      });
    }
    function leaveFoundry() {
      if (!F.active) return;
      G.clearDynamic(); resetLevelState(); leaveWorld(); F.active = false; L2.level = 1; L2.won = false; setScreens(false);
    }

    var winH = document.querySelector('#screen-win h2'), winSub = document.querySelector('#screen-win .sub'), loseSub = document.querySelector('#screen-lose .sub');
    function setScreens(on) {
      if (on) {
        F.oldText = F.oldText || [winH && winH.textContent, winSub && winSub.textContent, loseSub && loseSub.textContent];
        if (winH) winH.textContent = 'THE FOUNDRY CLEARED';
        if (winSub) winSub.textContent = 'Cinder is down. The last contract is ash. The family rides home.';
        if (loseSub) loseSub.textContent = 'The Foundry keeps what it melts.';
      } else if (F.oldText) {
        if (winH) winH.textContent = F.oldText[0]; if (winSub) winSub.textContent = F.oldText[1]; if (loseSub) loseSub.textContent = F.oldText[2];
      }
    }

    // ---------------------------------------------------------------- hooks into the game
    var O = {};
    ['win', 'resetRun', 'retryWave', 'updateHazards', 'updateHud', 'update', 'statsHtml', 'killEnemy'].forEach(function (n) { O[n] = G[n]; });
    G.win = function () {
      if (F.active) { if (F.won) { L2.won = true; return O.win.apply(this, arguments); } return; }    // (Hyperdrive's win() only passes through once its level is 'won')
      if (L2.level === 2 && L2.won && this.state === 'playing') { startFoundry(true); return; }      // Hyperdrive cleared: on to The Foundry
      return O.win.apply(this, arguments);
    };
    G.resetRun = function () { leaveFoundry(); return O.resetRun.apply(this, arguments); };
    G.retryWave = function () {
      if (!F.active) return O.retryWave.apply(this, arguments);
      var atCin = F.stage === 'cinder' || F.stage === 'done', atSis = F.stage === 'sisters';
      begin(false, atCin ? 'cinder' : atSis); this.setObjective(atCin ? 'Retry: Cinder' : atSis ? 'Retry: the Twisted Sisters' : 'Retry: The Foundry');
    };
    G.updateHazards = function (dt) { if (F.active) return; return O.updateHazards.call(this, dt); };
    G.killEnemy = function (A, P) { var r = O.killEnemy.apply(this, arguments); if (F.active && A && A.gm5 && A.gm5 !== 'sister') F.kills++; return r; };
    G.statsHtml = function () { var h = O.statsHtml.call(this); return F.active ? 'LEVEL 3 \u00b7 THE FOUNDRY<br>' + h + '<br>ENEMIES BURNED IN THE LAVA ' + F.burns : h; };
    G.updateHud = function () {
      O.updateHud.call(this);
      if (!F.active) return;
      this.setT('wave-label', 'LEVEL 3 · THE FOUNDRY');
      var n = alive().length, pourIn = F.pour ? 'POURING' : (F.stage === 'wave' || F.stage === 'gap') ? 'POUR IN ' + Math.max(0, Math.ceil(F.pourT)) + 's' : '';
      this.setT('enemy-count', F.stage === 'sisters' ? 'THE TWISTED SISTERS' : F.stage === 'cinder' ? (F.cinder ? 'CINDER' : '. . .') : 'HOSTILES ' + n + (pourIn ? '  ·  ' + pourIn : ''));
    };
    G.update = function (A) {
      if (dockDress) dockDress.visible = L2.level === 1 && !F.active;
      if (!F.active || this.state !== 'playing') return O.update.call(this, A);
      var dt = Math.min(A, 1 / 30);
      floorTick(dt);
      wavesTick(dt);
      return O.update.call(this, A);
    };

    // ---------------------------------------------------------------- Level Select (title screen)
    var playBtn = document.getElementById('btn-play');
    if (playBtn && !document.getElementById('btn-level3')) {
      var lvlBtn = document.createElement('button');
      lvlBtn.id = 'btn-level3'; lvlBtn.className = 'btn ghost'; lvlBtn.textContent = 'LEVEL 3 \u00b7 THE FOUNDRY';
      lvlBtn.style.cssText = 'border-color:#ff6a10;color:#ff8a30;box-shadow:0 0 10px #ff6a1044';
      (document.getElementById('btn-level2') || playBtn).insertAdjacentElement('afterend', lvlBtn);
      lvlBtn.addEventListener('click', function () {
        var ls = document.getElementById('load-status'); if (ls) ls.textContent = '';
        playBtn.click();
        startFoundry(false);
      });
    }

    // ---------------------------------------------------------------- test hooks
    window.__gm5 = {
      F: F,
      start: function () { if (G.state !== 'playing') G.setState('playing'); startFoundry(false); },
      sisters: function () { if (G.state !== 'playing') G.setState('playing'); if (F.active) begin(false, true); else startFoundry(false, true); },
      cinder: function () { if (G.state !== 'playing') G.setState('playing'); if (F.active) begin(false, 'cinder'); else startFoundry(false, 'cinder'); },
      info: function () {
        return { active: F.active, ready: F.ready, built: F.built, stage: F.stage, wave: F.waveIdx, state: G.state, level2: L2.level, vixen: [+V.pos.x.toFixed(1), +V.y.toFixed(2), +V.pos.z.toFixed(1)], hp: Math.round(V.hp),
          enemies: alive().map(function (e) { return (e.gm4key || e.def.kind) + ':' + Math.round(e.hp); }), pour: F.pour ? { i: F.pour.i, hot: !!F.pour.hot } : null, pourT: +F.pourT.toFixed(1), burns: F.burns, kills: F.kills, won: F.won };
      }
    };
    console.info('[gm-foundry] Level 3 ready to load after Hyperdrive');
  }
})();
