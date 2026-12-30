/* Generation Mayhem: Death Derby — LEVEL 2 · HYPERDRIVE (for the Oct 30 Dock Contracts build)
   Dark Logic Studios, 2026-12-14.

   Beat Falcon on the Dock and the family rolls straight into Hyperdrive: the 190 m deck from the
   Dec 13 build (its world, Pink Vipers and Slither), played the Oct 30 way — same Vixen, Kailee,
   Brianna, Payton, HUD, controls, ground pound, slingshot and finishers.

   Level layout comes from levels/hyperdrive/level.json (made from the Dec 13 world data, turned 180°
   so the lane runs north like the Dock). Models were shrunk for phones (one mesh + one texture each).

   Pink Vipers:  SWARM (fast, lobs grenades) · FANG (fastest, lunges) · COBRA (sniper: red laser, then a shot)
                 HIVE (big 180 HP brute). They wake as you skate up.
   Slither:      waits at the Apex. Phase 1 Venom-Lash + Venom-Mist · Phase 2 adds Viper-Lock (grab) ·
                 ENRAGE at 35% · Phase 3 faster · LAST STAND at 10%. Only a SHATTER-SLINGSHOT can KO him.
                 Break a Viper-Lock with a heavy hit (3rd punch, sonic cone, ground pound) = SHATTER WINDOW:
                 a slingshot in the window takes 20% of his HP, outside it only 6%.
   Deck:         kicker ramps launch you (KICKER AIR), sandbags/crates smash (CLUTTER SMASH). Both fill Chaos.

   Test hooks: window.__gm3.start() jumps straight to Level 2.                                        */
(function () {
  'use strict';
  // Any game error shows as a small red line at the bottom of the screen, so a freeze can be screenshotted instead of guessed at
  (function () {
    var shown = {}, box = null;
    function show(msg) {
      if (shown[msg] || Object.keys(shown).length > 4) return; shown[msg] = 1;
      if (!box) { box = document.createElement('div'); box.id = 'gm-err'; box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:100001;max-width:70vw;font:12px/1.35 monospace;color:#ff5a7a;background:#000c;padding:4px 7px;border-left:3px solid #ff0080;pointer-events:none;white-space:pre-wrap'; document.body.appendChild(box); }
      box.textContent += (box.textContent ? '\n' : '') + 'ERROR: ' + msg.slice(0, 220);
    }
    window.__gmErr = show;
    window.addEventListener('error', function (e) {
      var f = String(e.filename || '');
      if (!/oct30-next|github\.io|app:\/\/|localhost/.test(f)) return;            // ignore browser extensions
      show((e.message || 'error') + ' @ ' + f.split('/').pop().split('?')[0] + ':' + e.lineno);
    });
  })();
  var BASE = 'levels/hyperdrive/';
  var PORTAL_Z = 213.5;          // the portal stands against the Apex back wall
  var FILES = { world: 'hd_world.glb', slither: 'hd_slither_cyber.glb', swarm: 'hd_viper_swarm.glb', fang: 'hd_viper_fang.glb', cobra: 'hd_viper_cobra.glb', hive: 'hd_viper_hive.glb', portal: 'hd_portal.glb', sky: 'hd_sky.jpg', data: 'level.json' };

  function boot() {
    if (!(window.__gm && window.__gm.ready && window.__gmGame && window.__gmX && window.__gmGame.gm2)) { setTimeout(boot, 150); return; }
    try { install(window.__gmGame, window.__gmX); } catch (err) { console.error('[gm-hyperdrive] failed to install', err); }
  }
  boot();

  function install(G, X) {
    if (G.gm3) return;
    var V3 = X.V3, PA = X.PA, LP = X.lP;
    var V = G.vixen, K = G.kailee, scene = G.scene;
    var TAU = Math.PI * 2;
    var C = { toxic: 0x66ff1f, orange: 0xff7310, pink: 0xff1fcf, red: 0xff2030, white: 0xffffff, purple: 0xb07cff, cyan: 0x50f0ff };
    var PCOL = {}; Object.keys(C).forEach(function (k) { PCOL[k] = new X.Color(C[k]); });
    var T1 = new V3(), T2 = new V3(), T3 = new V3();
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function flat(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
    function wrapA(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
    function snd(f) { try { f(); } catch (e) {} }
    function sayLine(who, line, dur) { G.banner(who, '“' + line + '”', dur || 2.4); }

    var L = G.gm3 = {
      level: 1, ready: false, loading: null, bufs: null, built: false, data: null,
      models: {}, world: null, sky: null, hidden: [], saved: null,
      spawned: {}, zoneIdx: 0, slither: null, tricks: 0, chain: 0, chainUntil: 0, smashes: 0, air: null,
      mists: [], grenades: [], lasers: [], won: false
    };

    // ---------------------------------------------------------------- page bits
    var css = document.createElement('style');
    css.textContent = [
      '#gm3-load{position:absolute;inset:0;z-index:30;background:#05020a;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#fff;text-align:center;opacity:0;transition:opacity .45s}',
      '#gm3-load.on{display:flex}#gm3-load.vis{opacity:1}',
      '#gm3-load b{font:900 clamp(28px,min(8vh,11vw),64px) Impact,Arial Black,sans-serif;letter-spacing:.08em;color:#ff1fcf;text-shadow:0 0 18px #ff1fcf88}',
      '#gm3-load small{font:700 clamp(12px,2.4vh,18px) Impact,Arial Black,sans-serif;letter-spacing:.3em;color:#cfc6e6}',
      '#gm3-load i{display:block;width:min(60vw,420px);height:8px;background:#1d1230;border:1px solid #ff1fcf55}',
      '#gm3-load i em{display:block;height:100%;width:0;background:#ff1fcf;box-shadow:0 0 10px #ff1fcf;transition:width .2s}',
      '#gm3-mist{position:absolute;inset:0;z-index:3;pointer-events:none;opacity:0;transition:opacity .3s;background:radial-gradient(ellipse at center,rgba(60,255,40,0) 30%,rgba(60,255,40,.38) 100%)}',
      '#boss .gm3-tick{position:absolute;top:-4px;bottom:-4px;left:10%;width:3px;background:#fff;box-shadow:0 0 4px #000}',
      '#boss .gm3-move{font:700 13px Impact,Arial Black,sans-serif;letter-spacing:.08em;color:#b6ff9a;display:flex;justify-content:space-between;gap:12px;margin-top:3px;text-shadow:0 1px 0 #000}',
      '#boss .gm3-win{margin-top:4px;display:none}#boss .gm3-win.on{display:block}',
      '#boss .gm3-win span{display:block;font:900 13px Impact,Arial Black,sans-serif;letter-spacing:.12em;color:#ff7310;text-shadow:0 0 6px #ff7310}',
      '#boss .gm3-win div{height:6px;background:#0008;margin-top:2px}#boss .gm3-win div em{display:block;height:100%;background:#ff7310;box-shadow:0 0 8px #ff7310}'
    ].join('\n');
    document.head.appendChild(css);
    var app = document.getElementById('app') || document.body;
    var load = document.createElement('div'); load.id = 'gm3-load';
    load.innerHTML = '<small>LEVEL 2</small><b>HYPERDRIVE</b><small class="s">LOADING</small><i><em></em></i>';
    app.appendChild(load);
    var loadBar = load.querySelector('em'), loadSub = load.querySelector('.s');
    var mistTint = document.createElement('div'); mistTint.id = 'gm3-mist'; app.appendChild(mistTint);
    var bossEl = document.getElementById('boss'), bossName = bossEl && bossEl.querySelector('.bn'), bossBar = bossEl && bossEl.querySelector('.bar');
    var oldBossName = bossName ? bossName.textContent : '';
    var tick = document.createElement('i'); tick.className = 'gm3-tick'; tick.style.display = 'none';
    if (bossBar) { bossBar.style.position = 'relative'; bossBar.appendChild(tick); }
    var moveLine = document.createElement('div'); moveLine.className = 'gm3-move'; moveLine.innerHTML = '<span></span><span></span>'; moveLine.style.display = 'none';
    var winEl = document.createElement('div'); winEl.className = 'gm3-win'; winEl.innerHTML = '<span>SHATTER WINDOW</span><div><em></em></div>';
    if (bossEl) { bossEl.appendChild(moveLine); bossEl.appendChild(winEl); }

    // ---------------------------------------------------------------- dock world snapshot (what gets hidden in Level 2)
    var dockObjs = (function () {
      var keep = new Set(), seen = new Set();
      function visit(v, depth) {
        if (!v || typeof v !== 'object' || depth > 5 || seen.has(v)) return; seen.add(v);
        if (v.isObject3D) { keep.add(v); if (depth > 2) return; }
        if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) visit(v[i], depth + 1); return; }
        if (v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture) return;
        for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) visit(v[k], depth + 1); }
      }
      Object.keys(G).forEach(function (k) { if (['world', 'scene', 'camera', 'input', 'hud', 'hudCache', 'gm3'].indexOf(k) < 0) visit(G[k], 0); });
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
    function fetchBuf(name, onProgress, retry) {
      // a download that stops moving for 25 s is cancelled and tried once more, instead of leaving the loading screen up forever
      var ac = window.AbortController ? new AbortController() : null, dog = 0;
      function kick() { clearTimeout(dog); if (ac) dog = setTimeout(function () { ac.abort(); }, 25000); }
      kick();
      var ver = name === 'portal' ? '?v=1216f' : name === 'slither' ? '?v=1229a' : name === 'world' ? '?v=1217b' : '?v=1214d';
      return fetch(BASE + FILES[name] + ver, ac ? { signal: ac.signal } : undefined).then(function (r) {
        if (!r.ok) throw new Error(FILES[name] + ' ' + r.status);
        var total = Number(r.headers.get('content-length')) || 0;
        if (!r.body || !total) return r.arrayBuffer().then(function (b) { onProgress(b.byteLength, b.byteLength); return b; });
        var reader = r.body.getReader(), chunks = [], got = 0;
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) { clearTimeout(dog); var out = new Uint8Array(got), o = 0; chunks.forEach(function (c) { out.set(c, o); o += c.length; }); return out.buffer; }
            kick(); chunks.push(res.value); got += res.value.length; onProgress(Math.min(got, total), total); return pump();
          });
        }
        return pump();
      }).then(function (b) { clearTimeout(dog); return b; }, function (e) {
        clearTimeout(dog);
        if (!retry) { console.warn('[gm-hyperdrive] retrying ' + FILES[name], e); return fetchBuf(name, onProgress, true); }
        throw e;
      });
    }
    var progress = {};
    function setProgress() {
      var got = 0, tot = 0; Object.keys(progress).forEach(function (k) { got += progress[k][0]; tot += progress[k][1] || 1; });
      var f = tot ? got / tot : 0; loadBar.style.width = Math.round(f * 100) + '%';
      loadSub.textContent = L.ready ? 'READY' : 'LOADING ' + Math.round(f * 100) + '%';
    }
    function prefetch() {
      if (L.loading) return L.loading;
      var names = Object.keys(FILES);
      L.loading = Promise.all(names.map(function (n) {
        progress[n] = [0, 0];
        return fetchBuf(n, function (g, t) { progress[n] = [g, t]; setProgress(); }).then(function (b) { return [n, b]; });
      })).then(function (pairs) { L.bufs = {}; pairs.forEach(function (p) { L.bufs[p[0]] = p[1]; }); return L.bufs; });
      L.loading.catch(function (e) { console.error('[gm-hyperdrive] download failed', e); L.loading = null; });
      return L.loading;
    }
    function parseGLB(buf) {
      return new Promise(function (res, rej) {
        var ld = new X.GLTF(); if (window.MeshoptDecoder) ld.setMeshoptDecoder(window.MeshoptDecoder);
        ld.parse(buf, BASE, res, rej);
      });
    }
    function prepare() {      // parse everything once
      if (L.ready) return Promise.resolve();
      return prefetch().then(function (b) {
        L.data = JSON.parse(new TextDecoder().decode(b.data));
        var jobs = ['world', 'slither', 'swarm', 'fang', 'cobra', 'hive', 'portal'].map(function (n) { return parseGLB(b[n]).then(function (g) { L.models[n] = g.scene; }); });
        if (window.__gm4 && window.__gm4.load) jobs.push(window.__gm4.load('titan'));
        jobs.push(new Promise(function (res) {
          var img = new Image(); var url = URL.createObjectURL(new Blob([b.sky], { type: 'image/jpeg' }));
          img.onload = function () { var t = new X.TexLoader().load(url, function () { res(); }); t.mapping = 303; t.colorSpace = 'srgb'; L.sky = t; };
          img.onerror = function () { res(); }; img.src = url;
        }));
        return Promise.all(jobs);
      }).then(function () {
        // world: turned 180° so the lane runs north; no shadows cast by the deck (phones)
        var w = new X.Group(); w.name = 'gm3_hyperdrive_world'; w.rotation.y = Math.PI; w.userData.gmKeep = true;
        w.add(L.models.world);
        // Misty's sci-fi portal at the back of the Apex: dark until Slither falls, then it's the way to The Foundry
        if (L.models.portal) {
          var pm = L.models.portal; pm.updateMatrixWorld(true);
          var lo = 1e9, hi = -1e9; pm.traverse(function (o) { if (o.isMesh) { o.geometry.computeBoundingBox(); lo = Math.min(lo, o.geometry.boundingBox.min.y); hi = Math.max(hi, o.geometry.boundingBox.max.y); } });
          var pg = new X.Group(), ps = 7.5 / Math.max(0.01, hi - lo); pm.scale.setScalar(ps); pm.position.y = -lo * ps; pg.add(pm);
          pg.position.set(0, 0, -PORTAL_Z); w.add(pg);             // (the world group is turned 180°: local -z is world +z)
          var core = new X.Mesh(new X.Sphere(1, 20, 14), new X.Basic({ color: 0xb050ff, transparent: true, opacity: 0, blending: 2, depthWrite: false, fog: false }));
          core.scale.set(2.3, 2.6, 0.5); core.position.set(0, 3.6, -PORTAL_Z + 0.6); w.add(core);
          L.portal = { group: pg, core: core };
        }
        w.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } if (o.isLight) o.visible = false; });
        L.world = w;
        L.smashNodes = (L.data.smashables || []).map(function (s) { return s.gid != null ? L.models.world.getObjectByName('G' + s.gid) : null; });
        L.ready = true; setProgress();
      });
    }

    // ---------------------------------------------------------------- swap Dock <-> Hyperdrive
    function enterWorld() {
      if (L.built) return;
      var D = L.data, W = G.world;
      L.hidden = dockObjs.map(function (o) { var v = o.visible; o.visible = false; return [o, v]; });
      scene.add(L.world);
      var hemi = scene.children.find(function (c) { return c.isHemisphereLight; });
      L.saved = {
        colliders: W.colliders, anchors: W.lightAnchors, puddles: W.puddles, bounds: X.getBounds(), z0: window.__gmZ0, z1: window.__gmZ1,
        fogCol: scene.fog ? scene.fog.color.getHex() : 0, fogDen: scene.fog ? scene.fog.density : 0, bg: scene.background,
        moonCol: W.moon ? W.moon.color.getHex() : 0, moonInt: W.moon ? W.moon.intensity : 0,
        hemi: hemi ? [hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity] : null
      };
      // collision: walls, rails and clutter (clutter can be smashed)
      var cols = D.colliders.concat(D.rails).filter(function (c) { return !(c.y0 > 2.2); }).map(function (c) {   // overhead beams (door lintels) don't block skaters
       return { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, h: c.h, active: true, gm3: c.name }; });
      L.decks = [];
      cols.forEach(function (c) { if (DECK.test(c.gm3 || '')) { var d = { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, top: c.h }; L.decks.push(d); c.h = c.h - 0.35; } });
      L.smashCols = D.smashables.map(function (s, i) { var c = { minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ, h: s.h, active: true, gm3: 'smash', idx: i }; cols.push(c); return c; });
      W.colliders = cols; W.puddles = [];
      X.setBounds(D.bounds.minX - 1, D.bounds.maxX + 1); window.__gmZ0 = D.bounds.minZ - 12; window.__gmZ1 = D.bounds.maxZ + 14;
      // look: the Dec 13 Hyperdrive palette (violet ambient, cyan key light, pink accents)
      var acc = D.accentColor ? new X.Color(D.accentColor[0], D.accentColor[1], D.accentColor[2]).getHex() : C.pink;
      var anchors = (D.accents || []).map(function (p) { return { pos: new V3(p[0], p[1], p[2]), color: acc, intensity: 18, dist: 20 }; });
      for (var z = 6; z < 215; z += 22) { anchors.push({ pos: new V3(z % 44 < 22 ? -9 : 9, 4.5, z), color: 0x6a5cff, intensity: 10, dist: 16 }); }
      W.lightAnchors = anchors;
      if (scene.fog) { scene.fog.color.setRGB(0.102, 0.063, 0.188); scene.fog.density = 0.011; }
      if (L.sky) scene.background = L.sky;
      if (W.moon) { W.moon.color.setRGB(0.42, 0.91, 1); W.moon.intensity = 1.6; }
      if (hemi) { hemi.color.setRGB(0.44, 0.32, 0.75); hemi.groundColor.setHex(0x120a1c); hemi.intensity = 1.5; }
      L.built = true;
    }
    function leaveWorld() {
      if (!L.built) return;
      var W = G.world, s = L.saved;
      scene.remove(L.world);
      L.hidden.forEach(function (p) { p[0].visible = p[1]; }); L.hidden = [];
      W.colliders = s.colliders; W.lightAnchors = s.anchors; W.puddles = s.puddles;
      X.setBounds(s.bounds[0], s.bounds[1]); window.__gmZ0 = s.z0; window.__gmZ1 = s.z1;
      if (scene.fog) { scene.fog.color.setHex(s.fogCol); scene.fog.density = s.fogDen; }
      scene.background = s.bg;
      if (W.moon) { W.moon.color.setHex(s.moonCol); W.moon.intensity = s.moonInt; }
      var hemi = scene.children.find(function (c) { return c.isHemisphereLight; });
      if (hemi && s.hemi) { hemi.color.setHex(s.hemi[0]); hemi.groundColor.setHex(s.hemi[1]); hemi.intensity = s.hemi[2]; }
      L.built = false;
    }

    // ---------------------------------------------------------------- start / restart / leave Level 2
    function resetLevelState() {
      L.spawned = {}; L.zoneIdx = 0; L.tricks = 0; L.chain = 0; L.smashes = 0; L.air = null; L.won = false; L.koT = 0; L.portalOpen = null; if (L.portal) L.portal.core.material.opacity = 0;
      L.mists.forEach(function (m) { scene.remove(m.mesh); }); L.mists = [];
      L.grenades.forEach(function (g) { scene.remove(g.mesh); scene.remove(g.ring); }); L.grenades = [];
      L.lasers.forEach(function (b) { b.visible = false; });
      (L.smashCols || []).forEach(function (c) { c.active = true; });
      (L.smashNodes || []).forEach(function (n) { if (n) n.visible = true; });
      mistTint.style.opacity = '0';
      if (L.lineMesh) L.lineMesh.visible = false;
    }
    function placeFamily() {
      var F = L.data.family, back = 2.6;   // just behind Kicker 1
      G.placeHeroes(F.Vixen[2] - back);
      V.pos.set(F.Vixen[0], 0, F.Vixen[2] - back); V.heading = 0; V.y = 0; V.vel.set(0, 0, 0);
      K.pos.set(F.Kailee[0], 0, F.Kailee[2] - back);
      (G.allies || []).forEach(function (A) {
        var p = A.key === 'brianna' ? F.Brianna : F.Payton;
        A.a.pos.set(p[0], 0, p[2] - back); A.a.vel.set(0, 0, 0); A.a.y = 0; A.a.vy = 0; A.a.heading = 0; A.downed = false; A.a.hp = A.a.maxHp; A.sig = null;
      });
      G.camYaw = 0; G.camInit = false;
    }
    function begin(fresh) {
      G.clearDynamic();
      resetLevelState();
      enterWorld();
      L.level = 2; setScreens(true);
      G.wave = 3; G.waveActive = false; G.waveCleared = false; G.gateOpen = false; G.introT = 1e9; G.batch = 0;
      V.hp = V.maxHp; K.hp = K.maxHp; G.k.downed = false; G.k.downT = 0;
      G.chaos = fresh ? Math.max(G.chaos, 35) : Math.max(G.chaos, 50); G.chaosReadyAnnounced = G.chaos >= 100;
      placeFamily();
      spawnSlither();
      G.hud.boss.classList.add('hidden');
      G.setObjective('Skate the Hyperdrive. Slither waits at the Apex.');
      L.introLineT = 0.4;
    }
    // The world has ~700 textures and ~250 materials. Doing all of that on the first frame froze some PCs and blacked out phones,
    // so it happens here in small slices while the loading bar is still up.
    var R = null, probe = new X.Mesh(new X.Box(0.001, 0.001, 0.001), new X.Basic({ colorWrite: false, depthWrite: false, depthTest: false }));
    probe.frustumCulled = false; probe.renderOrder = -999; probe.name = 'gm3_probe'; probe.userData.gmKeep = true;
    probe.onBeforeRender = function (r) { R = r; }; scene.add(probe);
    function warmUp() {
      if (L.warm) return Promise.resolve();
      var texs = [], seen = new Set(), roots = [L.world].concat(Object.keys(L.models).map(function (k) { return L.models[k]; }));
      roots.forEach(function (root) {
        if (root) root.traverse(function (o) {
          if (!o.isMesh) return;
          (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
            if (m) for (var k in m) { var t = m[k]; if (t && t.isTexture && !seen.has(t)) { seen.add(t); texs.push(t); } }
          });
        });
      });
      var i = 0, total = texs.length + 1, tW = performance.now();
      function say() { loadSub.textContent = 'BUILDING HYPERDRIVE ' + Math.round(i / total * 100) + '%'; loadBar.style.width = Math.round(i / total * 100) + '%'; }
      return new Promise(function (res) {
        (function step() {
          if (!R) { setTimeout(step, 50); return; }            // renderer not seen yet (first frame) - wait a moment
          var t0 = performance.now();
          while (i < texs.length && performance.now() - t0 < 10) { try { R.initTexture(texs[i]); } catch (e) {} i++; }
          say();
          if (i < texs.length) setTimeout(step, 0); else res();
        })();
      }).then(function () { i = total; say(); L.warm = true; L.tTex = performance.now() - tW; });
    }
    function warmShaders() {                // after begin(): the world is in the scene with Hyperdrive's lights
      var t0 = performance.now();
      loadSub.textContent = 'BUILDING SHADERS';
      var done = new Promise(function (res) {
        try {
          if (!R) return res();
          if (R.compileAsync) R.compileAsync(scene, G.camera).then(res, res);
          else { R.compile(scene, G.camera); res(); }
        } catch (e) { res(); }
      });
      return Promise.race([done, new Promise(function (res) { setTimeout(res, 20000); })]).then(function () { L.tShader = performance.now() - t0; });
    }
    function startLevel2(fromWin) {
      if (L.level === 2 || L.starting) return;
      L.starting = true;
      G.setState('gm3_loading');
      load.classList.add('on'); requestAnimationFrame(function () { load.classList.add('vis'); });
      setProgress();
      snd(function () { PA.tone('sine', 55, 110, 1.4, 0.5); });
      var t0 = performance.now();
      prepare().then(warmUp).then(function () {
        begin(true);
        return warmShaders();
      }).then(function () {
        var wait = Math.max(0, 1600 - (performance.now() - t0));
        setTimeout(function () {
          L.starting = false;
          G.setState('playing');
          load.classList.remove('vis'); setTimeout(function () { load.classList.remove('on'); }, 500);
          G.banner('HYPERDRIVE', 'LEVEL 2 · “Stay on my wheels, girls.”', 3);
          snd(function () { PA.waveStart(); });
        }, wait);
      }).catch(function (e) {
        console.error('[gm-hyperdrive] could not start Level 2', e);
        L.starting = false; load.classList.remove('vis', 'on');
        if (!fromWin) { G.setState('title'); var ls = document.getElementById('load-status'); if (ls) ls.textContent = 'Hyperdrive didn\u2019t load. Check your connection and try again.'; return; }
        G.state = 'playing'; O.win.call(G);
      });
    }
    (function () {
      var cv = document.getElementById('c'); if (!cv) return;
      cv.addEventListener('webglcontextlost', function (ev) {
        ev.preventDefault();
        var d = document.getElementById('gm-gl-lost'); if (d) return;
        d = document.createElement('div'); d.id = 'gm-gl-lost';
        d.style.cssText = 'position:fixed;inset:0;z-index:100000;background:#000;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:600 15px Arial,sans-serif;text-align:center;padding:20px';
        d.innerHTML = '<div style="font:900 26px Impact,Arial Black,sans-serif;letter-spacing:.12em;color:#ff0080">GRAPHICS RESET</div>' +
          '<div>This device ran out of graphics memory.<br>Close other tabs or apps, then reload. Your level choice stays on the title screen.</div>' +
          '<button style="font:900 16px Impact,Arial Black,sans-serif;letter-spacing:.15em;background:#ff0080;color:#000;border:0;padding:12px 30px;cursor:pointer">RELOAD</button>';
        d.querySelector('button').onclick = function () { location.reload(); };
        document.body.appendChild(d);
        console.error('[gm-hyperdrive] WebGL context lost', L.level);
      }, false);
    })();
    function backToDock() {
      if (L.level !== 2) return;
      G.clearDynamic(); resetLevelState(); leaveWorld(); L.level = 1; L.slither = null; setScreens(false); L.trickTotal = 0;
      if (bossName) bossName.textContent = oldBossName; tick.style.display = 'none'; moveLine.style.display = 'none'; winEl.classList.remove('on');
    }

    L.leave = function () { backToDock(); };
    L.openPortal = function () { openPortal(); };      // test hook          // Level 3 (The Foundry) leaves Hyperdrive this way
    var winH = document.querySelector('#screen-win h2'), winSub = document.querySelector('#screen-win .sub'), loseSub = document.querySelector('#screen-lose .sub');
    var oldText = [winH && winH.textContent, winSub && winSub.textContent, loseSub && loseSub.textContent];
    function setScreens(l2) {
      if (winH) winH.textContent = l2 ? 'HYPERDRIVE CLEARED' : oldText[0];
      if (winSub) winSub.textContent = l2 ? 'Slither is down. The Pink Vipers are done. The family rides home.' : oldText[1];
      if (loseSub) loseSub.textContent = l2 ? 'Slither keeps what he takes.' : oldText[2];
    }
    var O = {};
    ['win', 'resetRun', 'retryWave', 'updateHazards', 'updateEnemy', 'hurt', 'updatePlayer', 'updateKailee', 'gmAlliesUpdate', 'updateHud', 'update', 'startPunch', 'sonicCone', 'killEnemy', 'statsHtml'].forEach(function (n) { O[n] = G[n]; });
    G.statsHtml = function () { var h = O.statsHtml.call(this); return L.level === 2 ? 'LEVEL 2 \u00b7 HYPERDRIVE<br>' + h + '<br>TRICKS ' + L.tricks.toLocaleString() + ' \u00b7 CLUTTER SMASHED ' + L.smashes : h; };

    G.win = function () {
      if (L.level === 1) { if (this.state === 'playing') startLevel2(true); return; }
      if (L.won) return O.win.apply(this, arguments);
    };
    G.resetRun = function () { backToDock(); return O.resetRun.apply(this, arguments); };
    G.retryWave = function () {
      if (L.level !== 2) return O.retryWave.apply(this, arguments);
      begin(false); this.setObjective('Retry: Hyperdrive');
    };
    G.updateHazards = function (dt) { if (L.level === 2) return; return O.updateHazards.call(this, dt); };

    // ---------------------------------------------------------------- Pink Vipers
    var VIPER = {
      swarm: { letter: 'v', hp: 45, speed: 6.8, height: 2, label: 'SCAR SWARM' },
      fang: { letter: 'v', hp: 60, speed: 7.6, height: 2, label: 'JET FANG' },
      cobra: { letter: 'v', hp: 50, speed: 5.6, height: 2, label: 'HOOD STRIKE' },
      hive: { letter: 'e', hp: 180, speed: 4.8, height: 3, label: 'CRIMSON TITAN' },
      slither: { letter: 'e', hp: 900, speed: 6, height: 3.1, label: 'SLITHER' }
    };
    function dressEnemy(e, kind) {
      var cfg = VIPER[kind], src = L.models[kind];
      e.gmHD = kind; e.def = Object.assign({}, e.def, { speed: cfg.speed, hp: cfg.hp, poise: kind === 'slither' ? 999 : kind === 'hive' ? 40 : e.def.poise });
      e.hp = e.maxHp = cfg.hp;
      if (kind === 'hive') e.radius = 0.75; if (kind === 'slither') e.radius = 1.15;
      // the Hive is now Misty's Crimson Viper Titan: rigged, posed by the story module
      if (kind === 'hive' && window.__gm4 && window.__gm4.dress && window.__gm4.dress(e, 'titan')) return;
      if (!src) return;
      var skinned = false; src.traverse(function (o) { if (o.isSkinnedMesh) skinned = true; });
      var m = skinned ? cloneSkinned(src) : src.clone(true);
      // fit to height from the geometry bounds
      var minY = 1e9, maxY = -1e9; m.updateMatrixWorld(true);
      m.traverse(function (o) { if (o.isMesh) { o.geometry.computeBoundingBox(); var bb = o.geometry.boundingBox; T1.set(0, bb.min.y, 0).applyMatrix4(o.matrixWorld); T2.set(0, bb.max.y, 0).applyMatrix4(o.matrixWorld); minY = Math.min(minY, T1.y, T2.y); maxY = Math.max(maxY, T1.y, T2.y); o.castShadow = true; o.frustumCulled = false; } });
      var s = cfg.height / Math.max(0.1, maxY - minY);
      m.scale.setScalar(s); m.position.y = -minY * s;
      if (e.cm.model) e.cm.model.visible = false;
      (e.cm.pivot || e.cm.root).add(m);
      e.gmModel = m; e.cm.height = cfg.height;
      if (skinned && kind === 'slither') {          // Misty's Pink Serpent Warrior: serpent rig, posed in serpentAnimate()
        var B = {}; m.traverse(function (o) { if (o.isBone) B[o.name] = o; });
        e.gmRig = B.tail_1 ? { B: B, cur: {} } : null;
        if (!e.gmRig) snakeBody(e, m, s);            // the cybernetic snake (12-29): no tail bones, so the tail slithers in the shader
        e.cm.root.traverse(function (o) { if (o.isLight || o.isGmVLight) { o.intensity *= 0.3; o.position.y = Math.max(o.position.y, cfg.height + 0.6); } });
        m.traverse(function (o) { if (o.isMesh && o.material && o.material.emissive) { o.material.emissive.setHex(0x5a2a44); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.5; } });   // reads pink, not purple, in the dark
      }
    }
    // ---------------------------------------------------------------- the cybernetic snake: an S-wave runs down the tail
    // Raw model: torso column stands at x 0.26, z 0.15; the tail lies on the ground (y < 0.2) curling out from its base.
    var SNAKE = { base: [0.26, 0.15], tailTop: 0.24 };
    function snakeBody(e, m, s) {
      m.position.x = -SNAKE.base[0] * s; m.position.z = -SNAKE.base[1] * s;      // torso over the actor, not the tail
      var U = e.gmSnake = { t: { value: 0 }, a: { value: 0.05 }, lean: 0, sway: 0 };
      m.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        var mt = o.material;
        if (mt.emissive) mt.emissiveIntensity = 0.32;
        mt.onBeforeCompile = function (sh) {
          U.compiled = (U.compiled || 0) + 1;
          sh.uniforms.uSlT = U.t; sh.uniforms.uSlA = U.a;
          sh.vertexShader = 'uniform float uSlT;\nuniform float uSlA;\n' + sh.vertexShader.replace('#include <skinning_vertex>',
            '#include <skinning_vertex>\n{ vec2 dv = position.xz - vec2(' + SNAKE.base[0].toFixed(3) + ',' + SNAKE.base[1].toFixed(3) + '); float d = length(dv);' +
            ' vec2 tg = d > 0.001 ? vec2(-dv.y, dv.x) / d : vec2(0.0);' +
            ' float w = (1.0 - smoothstep(' + (SNAKE.tailTop - 0.1).toFixed(2) + ', ' + SNAKE.tailTop.toFixed(2) + ', position.y)) * smoothstep(0.03, 0.5, d);' +
            ' transformed.xz += tg * uSlA * w * sin(d * 12.0 - uSlT); transformed.y += uSlA * 0.25 * w * cos(d * 12.0 - uSlT); }');
        };
        mt.customProgramCacheKey = function () { return 'gm-snake'; };
        mt.needsUpdate = true;
      });
    }
    function snakeAnimate(e, m, dt) {
      var U = e.gmSnake, S = e.gmS || {}, md = S.moveData, kind = md ? md.kind : '', t = md ? md.t : 0;
      var sp = Math.hypot(e.vel.x, e.vel.z);
      U.t.value += dt * (4.5 + sp * 1.6);                                   // the wave travels faster when he moves
      U.a.value += ((0.05 + Math.min(1, sp / 4) * 0.06) - U.a.value) * Math.min(1, dt * 4);
      var lean = 0;                                                        // + strikes forward, - rears back
      if (kind === 'lash' && !md.done) lean = -0.3 * Math.min(1, t / 0.8);
      if (kind === 'recover' && S.lastMove === 'lash' && t < 0.5) lean = 0.42 * (1 - t / 0.5);
      if (kind === 'mist') lean = t < 1.2 ? -0.25 * Math.min(1, t / 1.2) : 0.2 * Math.max(0, 1 - (t - 1.2) / 0.4);
      if (kind === 'lock') lean = 0.2;
      if (kind === 'enrage' || kind === 'stagger') lean = -0.22;
      if (e.state === 'windup') lean = -0.2; else if (e.state === 'attack') lean = 0.3;
      U.lean += (lean - U.lean) * Math.min(1, dt * 7);
      U.sway += dt * (1.6 + sp * 0.4);
      m.rotation.x = U.lean;
      m.rotation.z = Math.sin(U.sway) * 0.05;
      m.rotation.y = (S.lock ? Math.sin(G.time * 9) * 0.12 : 0) + Math.sin(U.sway * 0.5) * 0.06;
    }
    function cloneSkinned(src) {       // own bones + materials per copy
      var clone = src.clone(true), sm = [], cm = [], bones = {};
      src.traverse(function (o) { if (o.isSkinnedMesh) sm.push(o); });
      clone.traverse(function (o) { if (o.isSkinnedMesh) cm.push(o); if (o.isBone) bones[o.name] = o; });
      cm.forEach(function (mm, i) {
        var sk = sm[i].skeleton; mm.bind(new sk.constructor(sk.bones.map(function (b) { return bones[b.name]; }), sk.boneInverses), sm[i].bindMatrix);
        mm.material = mm.material.clone(); mm.frustumCulled = false;
        var mt = mm.material; if (mt.metalness != null) { mt.metalness = Math.min(mt.metalness, 0.3); mt.envMapIntensity = 0.35; if (mt.roughness != null) mt.roughness = Math.max(mt.roughness, 0.55); }
      });
      return clone;
    }
    // ---------------------------------------------------------------- Slither's body: no legs, all serpent
    var _qa = new X.Quat(), _qb = new X.Quat(), _qc = new X.Quat(), AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
    function setBone(R, name, x, y, z, dt) {        // smooth toward (pitch x, yaw y, roll z), applied roll -> pitch -> yaw
      var b = R.B[name]; if (!b) return;
      var c = R.cur[name] || (R.cur[name] = [0, 0, 0]), k = Math.min(1, dt * 12);
      c[0] += (x - c[0]) * k; c[1] += (y - c[1]) * k; c[2] += (z - c[2]) * k;
      _qa.setFromAxisAngle(AY, c[1]); _qb.setFromAxisAngle(AX, c[0]); _qc.setFromAxisAngle(AZ, c[2]);
      b.quaternion.copy(_qa).multiply(_qb).multiply(_qc);
    }
    function serpentAnimate(e, dt) {
      var R = e.gmRig, S = e.gmS || {}, a = e.gmAnim || (e.gmAnim = { ph: Math.random() * 6 });
      var sp = Math.hypot(e.vel.x, e.vel.z), md = S.moveData, t = md ? md.t : 0, kind = md ? md.kind : '';
      a.ph += dt * (2 + sp * 0.55);
      var amp = 0.55 + Math.min(1, sp / 5) * 0.9, ph = a.ph;
      // the slither: an S-wave runs up the rising tail, the head stays level
      var P = { tail_1: [0, 0, Math.sin(ph) * 0.1 * amp], tail_2: [0, 0, Math.sin(ph - 0.9) * 0.16 * amp], tail_3: [0, 0, Math.sin(ph - 1.8) * 0.14 * amp],
        spine_01: [Math.sin(ph * 0.5) * 0.03, 0, Math.sin(ph - 2.6) * 0.08 * amp], spine_02: [0.06, 0, 0], neck_01: [0, 0, 0], head: [0.1, 0, 0] };
      P.neck_01[2] = -(P.tail_1[2] + P.tail_2[2] + P.tail_3[2] + P.spine_01[2]) * 0.7;
      var armDown = 1.0, armFwd = 0.55, elbow = 0.9, sw = Math.sin(ph * 0.5) * 0.12;
      var lean = 0, rear = 0, reach = 0, shake = 0;
      if (kind === 'lash' && !md.done) { var k = clamp(t / 0.8, 0, 1); rear = 0.55 * k; armFwd = 0.55 - 0.8 * k; }   // coils back...
      if (kind === 'recover' && S.lastMove === 'lash' && t < 0.5) { var k2 = 1 - t / 0.5; lean = 0.85 * k2; reach = k2; }  // ...and strikes
      if (kind === 'mist') { if (t < 1.2) rear = 0.5 * clamp(t / 1.2, 0, 1); else lean = 0.5 * clamp(1 - (t - 1.2) / 0.4, 0, 1); }
      if (kind === 'lock') { lean = 0.35; reach = 1; if (S.lock) { shake = 1; armFwd = 1.5; elbow = 1.7; armDown = 0.45; } }
      if (kind === 'enrage') { rear = 0.5; armDown = -0.6; shake = 1; }
      if (kind === 'stagger') { rear = 0.45 * Math.max(0, 1 - t * 1.2); shake = 0.5; }
      if (S.phase === 'intro') { armDown = 0.85; }
      if (reach) { armFwd = Math.max(armFwd, 0.55 + 0.9 * reach); armDown = Math.min(armDown, 1.0 - 0.6 * reach); elbow = Math.min(elbow, 0.9 - 0.6 * reach); }
      // pitch: + leans forward, - rears back
      P.tail_2[0] += lean * 0.25 - rear * 0.2; P.tail_3[0] += lean * 0.35 - rear * 0.3; P.spine_01[0] += lean * 0.3 - rear * 0.2; P.neck_01[0] += lean * 0.1 - rear * 0.3; P.head[0] += lean * 0.15 + rear * 0.25;
      if (shake) { var sh = Math.sin(G.time * 34) * 0.05 * shake; P.spine_01[2] += sh; P.neck_01[2] -= sh; }
      for (var n in P) setBone(R, n, P[n][0], P[n][1], P[n][2], dt);
      // arms: down from the T-pose, forward into a claw
      setBone(R, 'upperarm_l', 0, -armFwd + sw, -armDown, dt); setBone(R, 'upperarm_r', 0, armFwd + sw, armDown, dt);
      setBone(R, 'lowerarm_l', 0, -elbow, 0, dt); setBone(R, 'lowerarm_r', 0, elbow, 0, dt);
      setBone(R, 'hand_l', 0, -0.3, 0, dt); setBone(R, 'hand_r', 0, 0.3, 0, dt);
    }
    function spawnViper(v) {
      var e = G.spawnEnemy(VIPER[v.kind].letter, new V3(v.pos[0], 0, v.pos[2]));
      if (!e) return null;
      dressEnemy(e, v.kind);
      e.gmGrenadeT = 2 + Math.random() * 2; e.gmShotT = 1.5;
      return e;
    }
    function spawnWave(kinds, around) {
      kinds.forEach(function (k, i) {
        var p = [clamp(around.x - 6 + 6 * i, -15, 15), 0, around.z - 4];
        var e = spawnViper({ kind: k, pos: p }); if (e) { e.stateT = 0.4 + i * 0.2; }
      });
    }

    // COBRA: keeps 8–16 m away, paints you with a red laser for 1.2 s, then fires
    function laserMesh() {
      var b = L.lasers.find(function (q) { return !q.visible; });
      if (!b) { b = new X.Mesh(new X.Cyl(0.035, 0.035, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), new X.Basic({ color: 0xff1010, transparent: true, opacity: 0.85, blending: 2, depthWrite: false, fog: false })); b.userData.gmKeep = true; scene.add(b); L.lasers.push(b); }
      b.visible = true; return b;
    }
    function nearestFamily(from, range) {
      var best = null, bd = range || 1e9, list = [V];
      if (!G.k.downed) list.push(K);
      (G.allies || []).forEach(function (A) { if (!A.downed) list.push(A.a); });
      list.forEach(function (a) { var d = flat(a.pos, from); if (d < bd) { bd = d; best = a; } });
      return best;
    }
    function cobraBrain(e, dt) {
      var t = nearestFamily(e.pos, 40); if (!t) return;
      var dx = t.pos.x - e.pos.x, dz = t.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
      if (e.gmAim) {
        var a = e.gmAim; a.t += dt; e.vel.set(0, 0, 0);
        if (a.t < 1.2) a.to.set(t.pos.x, t.y + 1.1, t.pos.z);
        e.heading = Math.atan2(a.to.x - e.pos.x, a.to.z - e.pos.z);
        T1.set(e.pos.x, e.y + 1.5, e.pos.z); a.beam.position.copy(T1); a.beam.lookAt(a.to); a.beam.scale.set(1, 1, T1.distanceTo(a.to));
        a.beam.material.opacity = a.t < 1.2 ? 0.45 + Math.sin(a.t * 30) * 0.25 : 1;
        if (a.t >= 1.45) {
          a.beam.visible = false; e.gmAim = null; e.gmShotT = 4.5;
          G.trans.flash(T2.copy(a.to), C.red, 0.2, 1, 0.2); snd(function () { PA.zap(); PA.tone('square', 900, 120, 0.18, 0.3); });
          [V, K].concat((G.allies || []).map(function (A) { return A.a; })).forEach(function (f) {
            if (flat(f.pos, a.to) < 1.1 && Math.abs(f.y + 1.1 - a.to.y) < 1.6) G.hurt(f, f === V ? 10 : 14, T3.set(dx / d, 0, dz / d).clone(), 6, { source: 'enemy', stagger: 0.3 });
          });
        }
        return;
      }
      e.gmShotT -= dt;
      var want = 0;
      if (d < 8) want = -1; else if (d > 16) want = 1;
      e.heading = Math.atan2(dx, dz);
      var sp = e.def.speed * want;
      e.vel.x += (dx / d * sp - e.vel.x) * Math.min(1, dt * 5); e.vel.z += (dz / d * sp - e.vel.z) * Math.min(1, dt * 5);
      e.integrate(dt, G.world.colliders);
      if (!want && e.gmShotT <= 0) {
        e.gmAim = { t: 0, to: new V3(t.pos.x, t.y + 1.1, t.pos.z), beam: laserMesh() };
        if (!L.saidCobra) { L.saidCobra = true; sayLine('BRIANNA', 'Sniper, corridor mouth! Red line!', 2.2); }
      }
    }
    // SWARM: lobs a pink grenade every 7 s when you're 5–12 m away (landing ring shows where)
    function lobGrenade(e) {
      var t = nearestFamily(e.pos, 12); if (!t) return;
      var d = flat(t.pos, e.pos); if (d < 5) return;
      var to = new V3(t.pos.x + t.vel.x * 0.5, 0, t.pos.z + t.vel.z * 0.5);
      var mesh = new X.Mesh(new X.Sphere(0.22, 10, 8), new X.Basic({ color: 0xff4dcc, fog: false })); mesh.userData.gmKeep = true; scene.add(mesh);
      var ring = new X.Mesh(new X.Ring(2.2, 2.5, 36).rotateX(-Math.PI / 2), new X.Basic({ color: 0xff4dcc, transparent: true, opacity: 0.6, blending: 2, depthWrite: false, fog: false })); ring.position.set(to.x, 0.06, to.z); ring.userData.gmKeep = true; scene.add(ring);
      L.grenades.push({ mesh: mesh, ring: ring, from: new V3(e.pos.x, 1.4, e.pos.z), to: to, t: 0, dur: 0.9 });
      snd(function () { PA.whiff(); });
    }
    function grenadesTick(dt) {
      L.grenades = L.grenades.filter(function (g) {
        g.t += dt; var u = Math.min(1, g.t / g.dur);
        g.mesh.position.lerpVectors(g.from, g.to, u); g.mesh.position.y = g.from.y * (1 - u) + 3 * 4 * u * (1 - u);
        g.ring.material.opacity = 0.35 + Math.sin(g.t * 20) * 0.25;
        if (u < 1) return true;
        scene.remove(g.mesh); scene.remove(g.ring);
        G.trans.ring(g.to, 0xff4dcc, 0.3, 5, 0.4); G.particles.burst(T1.copy(g.to).setY(0.4), 18, PCOL.pink, 6, 0.2, 0.4, -8, 0.8); snd(function () { PA.impact(); });
        [V, K].concat((G.allies || []).map(function (A) { return A.a; })).forEach(function (f) {
          if (flat(f.pos, g.to) < 2.5 && f.y < 1.5) G.hurt(f, f === V ? 6 : 9, T2.set(f.pos.x - g.to.x, 0, f.pos.z - g.to.z).normalize().clone(), 5, { source: 'enemy', stagger: 0.3, up: 2 });
        });
        return false;
      });
    }

    // ---------------------------------------------------------------- SLITHER
    function spawnSlither() {
      var p = L.data.slither, e = G.spawnEnemy('e', new V3(p[0], 0, p[2]));
      dressEnemy(e, 'slither');
      e.heading = Math.PI; e.gmNoFinish = true; e.state = 'idle'; e.stateT = 0;
      e.gmS = { phase: 'intro', busy: false, move: '', mt: 0, moveData: null, nextMist: 0, window: 0, windowTotal: 1, lock: null, lastMove: '', wave1: false, wave3: false, enraged: false, invuln: true, retargetAt: 0, tgt: null, speedMul: 1, tickT: 0 };
      L.slither = e;
      if (!L.lineMesh) {
        L.lineMesh = new X.Mesh(new X.Plane(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new X.Basic({ color: C.toxic, transparent: true, opacity: 0.55, blending: 2, depthWrite: false, fog: false, side: 2 }));
        L.lineMesh.visible = false; L.lineMesh.userData.gmKeep = true; scene.add(L.lineMesh);
      }
      return e;
    }
    function phaseName(S) { return { intro: 'Waiting at the Apex', p1: 'Phase 1', p2: 'Phase 2', p3: 'Phase 3 · Enraged', last: 'Last Stand', ko: 'KO' }[S.phase] || ''; }
    function fwd(e) { return T3.set(Math.sin(e.heading), 0, Math.cos(e.heading)); }
    function faceTo(e, p, rate, dt) { var want = Math.atan2(p.x - e.pos.x, p.z - e.pos.z); e.heading += clamp(wrapA(want - e.heading), -rate * dt, rate * dt); }
    function familyList() { var l = [V]; if (!G.k.downed) l.push(K); (G.allies || []).forEach(function (A) { if (!A.downed) l.push(A.a); }); return l; }
    function openWindow(e, s) { var S = e.gmS; S.window = s; S.windowTotal = s; G.banner('SHATTER WINDOW', 'SLINGSHOT HIM NOW', 1.6); G.addChaos(15); }
    function stagger(e, s, why) { var S = e.gmS; releaseLock(e, 0); S.busy = true; S.move = 'STAGGERED — ' + why; S.moveData = { kind: 'stagger', t: 0, dur: s }; e.vel.set(0, 0, 0); openWindow(e, s); }
    function releaseLock(e, throwSpeed) {
      var S = e.gmS, l = S.lock; if (!l) return; S.lock = null;
      var v = l.victim; var f = fwd(e);
      v.vel.set(f.x * throwSpeed, 0, f.z * throwSpeed); if (throwSpeed > 0) { v.vy = 4; v.grounded = false; v.y = Math.max(v.y, 0.01); }
    }
    function slitherBrain(e, dt) {
      var S = e.gmS; e.stateT = 99; if (e.state !== 'dead') e.state = 'idle';
      if (S.window > 0 && G.sling.phase === 'none') S.window = Math.max(0, S.window - dt);
      if (S.phase === 'ko') { koTick(e, dt); return; }
      if (S.phase === 'intro') {
        e.vel.set(0, 0, 0);
        if (familyList().some(function (a) { return flat(a.pos, e.pos) < 22; })) {
          S.phase = 'p1'; S.invuln = false; S.nextMist = G.time + 4;
          G.hud.boss.classList.remove('hidden'); if (bossName) bossName.textContent = 'SLITHER — PINK VIPER BOSS';
          tick.style.display = ''; moveLine.style.display = '';
          sayLine('SLITHER', 'Watch the eyes, mama.', 2.6); snd(function () { PA.scream(); }); G.shake(0.3);
          G.setObjective('Beat Slither. Only a SHATTER-SLINGSHOT can KO him.');
        }
        return;
      }
      if (S.busy) { moveTick(e, dt); return; }
      // pick a target (Vixen most of the time)
      if (!S.tgt || G.time > S.retargetAt || (S.tgt === K && G.k.downed)) {
        S.retargetAt = G.time + 5; var best = null, bs = 0;
        familyList().forEach(function (a) { var d = flat(a.pos, e.pos); if (d > 35) return; var w = a === V ? 2 : a === K ? 1.5 : 1; var sc = (w / (1 + d * 0.12)) * (0.75 + Math.random() * 0.5); if (sc > bs) { bs = sc; best = a; } });
        S.tgt = best;
      }
      var t = S.tgt; if (!t) { e.vel.multiplyScalar(0.8); return; }
      var d = flat(t.pos, e.pos), mv = chooseMove(S, d);
      if (!mv) {
        faceTo(e, t.pos, 9, dt);
        var sp = e.def.speed * S.speedMul, dx = t.pos.x - e.pos.x, dz = t.pos.z - e.pos.z, n = Math.hypot(dx, dz) || 1;
        e.vel.x += (dx / n * sp - e.vel.x) * Math.min(1, dt * 4); e.vel.z += (dz / n * sp - e.vel.z) * Math.min(1, dt * 4);
        e.integrate(dt, G.world.colliders);
        return;
      }
      S.lastMove = mv; S.busy = true; e.vel.set(0, 0, 0); S.moveData = { kind: mv, t: 0, target: t, hit: 0 };
      e.heading = Math.atan2(t.pos.x - e.pos.x, t.pos.z - e.pos.z);
      if (mv === 'lash') { S.move = 'Venom-Lash'; L.lineMesh.visible = true; snd(function () { PA.tone('sawtooth', 120, 260, 0.8, 0.18); }); }
      if (mv === 'mist') { S.move = 'Venom-Mist Blind'; S.nextMist = G.time + 9; S.moveData.at = t.pos.clone(); G.trans.ring(S.moveData.at, C.toxic, 6.8, 7, 1.2, 0.8); snd(function () { PA.tone('sine', 300, 120, 1.2, 0.2); }); }
      if (mv === 'lock') { S.move = 'Corrosive Viper-Lock'; G.trans.ring(e.pos, C.toxic, 13.5, 14, 1, 0.8); snd(function () { PA.tone('sawtooth', 90, 200, 1, 0.25); }); }
    }
    function chooseMove(S, d) {
      var mistReady = G.time >= S.nextMist && d >= 4 && d <= 20, lockOk = S.phase !== 'p1' && S.lastMove !== 'lock' && d <= 7.5, lashOk = d <= 6.5, r = Math.random();
      if (S.phase === 'p1') { if (lashOk) return mistReady && r < 0.3 ? 'mist' : 'lash'; return mistReady && r < 0.15 ? 'mist' : ''; }
      if (lashOk || lockOk) { if (r < 0.4) return lashOk ? 'lash' : lockOk ? 'lock' : ''; if (r < 0.7 && mistReady) return 'mist'; if (lockOk) return 'lock'; return lashOk ? 'lash' : ''; }
      return mistReady && r < 0.2 ? 'mist' : '';
    }
    function recover(e, s) { var S = e.gmS; S.move = ''; S.moveData = { kind: 'recover', t: 0, dur: s * (S.phase === 'p3' || S.phase === 'last' ? 0.75 : 1) }; }
    function moveTick(e, dt) {
      var S = e.gmS, m = S.moveData; if (!m) { S.busy = false; return; }
      m.t += dt; e.vel.multiplyScalar(0.85); e.integrate(dt, G.world.colliders);
      if (m.kind === 'recover' || m.kind === 'stagger') { if (m.t >= m.dur) { S.busy = false; S.move = ''; S.moveData = null; } return; }
      if (m.kind === 'enrage') {
        G.trauma = Math.min(1, G.trauma + dt * 0.6);
        if (m.t >= 2.5) { S.invuln = false; S.phase = 'p3'; S.speedMul = 1.15; S.busy = false; S.move = ''; S.moveData = null; sayLine('SLITHER', 'Faster now, mama. Keep up.', 2.4); }
        return;
      }
      if (m.kind === 'lash') {
        if (m.t < 0.4 && m.target) faceTo(e, m.target.pos, 4.2, dt);
        var f = fwd(e);
        L.lineMesh.position.set(e.pos.x, 0.05, e.pos.z); L.lineMesh.rotation.y = e.heading; L.lineMesh.scale.set(1.4, 1, 6);
        L.lineMesh.material.opacity = 0.3 + 0.4 * (m.t / 0.8);
        if (m.t >= 0.8 && !m.done) {
          m.done = true; L.lineMesh.visible = false;
          var start = e.pos.clone();
          e.vel.set(f.x * 24, 0, f.z * 24); for (var i = 0; i < 6; i++) e.integrate(1 / 60, G.world.colliders); e.vel.set(0, 0, 0);
          var hits = 0;
          familyList().forEach(function (a) {
            var rx = a.pos.x - start.x, rz = a.pos.z - start.z, along = rx * f.x + rz * f.z, side = Math.abs(rx * f.z - rz * f.x);
            if (along > -0.5 && along < 6.5 && side < 1.7 && a.y < 2) { hits++; G.hurt(a, a === V ? 9 : 14, T2.set(f.x, 0, f.z).clone(), 6, { source: 'enemy', stagger: 0.35, up: 2, heavy: true }); }
          });
          for (var k = 0; k < 6; k++) G.trans.ring(T1.copy(start).addScaledVector(f, k * 1.1), C.toxic, 0.3, 1.6, 0.35, 0.7);
          G.particles.burst(T1.copy(start).addScaledVector(f, 3).setY(0.3), 24, PCOL.toxic, 7, 0.2, 0.5, -6, 1);
          snd(function () { PA.whiff(); PA.impact(); }); G.shake(0.2);
          if (S.phase === 'p3' && Math.random() < 0.5 && m.target && flat(m.target.pos, e.pos) < 7.5) { S.lastMove = 'lock'; S.moveData = { kind: 'lock', t: 0.99, target: m.target }; S.move = 'Corrosive Viper-Lock'; return; }
          recover(e, hits ? 0.9 : 1.12);
        }
        return;
      }
      if (m.kind === 'mist') {
        if (m.t >= 1.2 && !m.done) {
          m.done = true; addMist(m.at);
          if (!L.saidMist) { L.saidMist = true; sayLine('SLITHER', 'Can’t hit what you can’t see.', 2.2); }
          recover(e, 0.9);
        }
        return;
      }
      if (m.kind === 'lock') {
        if (!S.lock && m.t >= 1 && !m.done) {
          m.done = true; var f2 = fwd(e), victim = null;
          familyList().forEach(function (a) { if (victim) return; var dx = a.pos.x - e.pos.x, dz = a.pos.z - e.pos.z, dd = Math.hypot(dx, dz) || 1; if (dd <= 7 && (dx * f2.x + dz * f2.z) / dd > 0.6) victim = a; });
          if (!victim) { recover(e, 1.4); return; }
          S.lock = { victim: victim, t: 0 }; sayLine('SLITHER', 'Hold still, sweetheart.', 2);
          if (victim === V) G.banner('VIPER-LOCK', 'HIT HIM HARD TO BREAK FREE — 3RD PUNCH, CONE OR POUND', 2.2);
          snd(function () { PA.clang(); });
        }
        if (S.lock) {
          var l = S.lock; l.t += dt;
          G.hurt(l.victim, (l.victim === V ? 5 : 9) * dt, T2.set(0, 0, 0).clone(), 0, { source: 'enemy', stagger: 0 });
          if (Math.random() < 0.5) G.particles.emit(T1.set(l.victim.pos.x, l.victim.y + 1.2, l.victim.pos.z), T2.set((Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2), PCOL.toxic, 0.18, 0.4);
          if (l.t >= 4 || (l.victim === V && V.hp <= 0)) { releaseLock(e, 6); recover(e, 0.9); }
        }
      }
    }
    function holdVictim(a) {
      var e = L.slither; if (!e || !e.gmS.lock || e.gmS.lock.victim !== a) return;
      var f = fwd(e); a.pos.set(e.pos.x + f.x * 1.4, 0, e.pos.z + f.z * 1.4); a.vel.set(0, 0, 0); a.y = 0.4; a.vy = 0;
    }
    function addMist(at) {
      var m = new X.Mesh(new X.Sphere(1, 18, 12), new X.Basic({ color: C.toxic, transparent: true, opacity: 0.32, depthWrite: false, fog: false }));
      m.scale.set(7, 3.2, 7); m.position.set(at.x, 0.8, at.z); m.userData.gmKeep = true; scene.add(m);
      L.mists.push({ mesh: m, pos: at.clone(), r: 3.5, die: G.time + 8 });
      G.particles.burst(T1.copy(at).setY(0.6), 30, PCOL.toxic, 5, 0.3, 1.2, 0, 1);
    }
    function mistsTick() {
      var inMist = false;
      L.mists = L.mists.filter(function (m) {
        if (G.time >= m.die) { scene.remove(m.mesh); return false; }
        m.mesh.material.opacity = 0.32 * Math.min(1, (m.die - G.time) / 1.2);
        if (flat(V.pos, m.pos) < m.r) inMist = true;
        return true;
      });
      mistTint.style.opacity = inMist ? '1' : '0';
      return inMist;
    }
    function slitherHurt(e, dmg, dir, kb, opts) {
      var S = e.gmS;
      if (S.phase === 'intro' || S.phase === 'ko' || S.invuln) { e.flash(0xffffff, 0.05); return; }
      if (opts && opts.source === 'sling') { slitherSling(e, dir); return; }
      var floor = e.maxHp * 0.1 + 0.001;
      dmg = Math.min(dmg, e.hp - floor);
      if (opts && opts.source === 'vixen') G.addChaos(1.5);
      if (opts && /^(kailee|brianna|payton)$/.test(opts.source || '')) dmg *= 0.5;     // the girls chip, Vixen leads
      // a heavy hit while he holds someone breaks the lock
      if (S.lock && opts && (opts.heavy || opts.source === 'vixen' && opts.stagger >= 1)) { stagger(e, 3, 'LOCK BROKEN'); sayLine('SLITHER', 'Gah!', 1.2); }
      if (dmg > 0) O.hurt.call(G, e, dmg, dir, (kb || 0) * 0.35, Object.assign({}, opts, { stagger: 0 }));
      else e.flash(0xffffff, 0.05);
      if (e.state === 'dead') { e.state = 'idle'; e.hp = floor; }
      e.state = 'idle';
      thresholds(e);
    }
    function thresholds(e) {
      var S = e.gmS, n = e.hp / e.maxHp;
      if (!S.wave1 && n <= 0.85) { S.wave1 = true; sayLine('SLITHER', 'Vipers! Take them!', 2); spawnWave(['swarm', 'fang'], e.pos); }
      if (S.phase === 'p1' && n <= 0.7) { S.phase = 'p2'; G.banner('SLITHER — PHASE 2', '', 1.6); }
      if (S.phase === 'p2' && n <= 0.35 && !S.enraged) {
        S.enraged = true; releaseLock(e, 0); S.invuln = true; S.busy = true; S.move = 'ENRAGE'; S.moveData = { kind: 'enrage', t: 0 }; G.shake(0.5); snd(function () { PA.scream(); });
      }
      if (S.phase === 'p3' && !S.wave3 && n <= 0.25) { S.wave3 = true; sayLine('SLITHER', 'Tail! Swarm! Bury them!', 2); spawnWave(['swarm', 'swarm', 'fang'], e.pos); }
      if (n <= 0.1 + 0.002 && S.phase !== 'last' && S.phase !== 'ko') {
        S.phase = 'last'; releaseLock(e, 0); S.busy = true; S.move = 'LAST STAND'; S.moveData = { kind: 'recover', t: 0, dur: 1e9 };
        G.banner('LAST STAND', '“If I go down, she comes with me!” — SLINGSHOT HIM!', 2.8);
        openWindow(e, 12); if (G.chaos < 100) G.addChaos(100 - G.chaos);
        if (e.gmModel) e.gmModel.scale.y *= 0.8;
      }
    }
    function slitherSling(e, dir) {
      var S = e.gmS;
      if (e.hp <= e.maxHp * 0.1 + 0.01) { beginKO(e, dir); return; }
      var inWin = S.window > 0; S.window = 0;
      var dmg = e.maxHp * (inWin ? 0.2 : 0.06);
      dmg = Math.min(dmg, e.hp - e.maxHp * 0.1 - 0.001);
      if (dmg > 0) O.hurt.call(G, e, dmg, dir, 0, { source: 'sling', stagger: 0, color: 16736480 });
      e.state = 'idle';
      G.dmg.spawn(T1.set(e.pos.x, 3.4, e.pos.z), inWin ? 'WINDOW HIT -20%' : 'TICKLED -6%', 'big');
      if (inWin) { sayLine('SLITHER', 'Gah!', 1.2); S.busy = true; S.move = 'KNOCKED DOWN'; S.moveData = { kind: 'recover', t: 0, dur: 1.6 }; }
      else sayLine('SLITHER', 'That tickled.', 1.4);
      thresholds(e);
    }
    function beginKO(e, dir) {
      var S = e.gmS; releaseLock(e, 0); S.phase = 'ko'; S.busy = true; S.move = 'KNOCKOUT'; S.window = 0;
      var d = dir ? dir.clone().setY(0) : new V3(0, 0, 1); if (d.lengthSq() < 0.01) d.set(0, 0, 1); d.normalize();
      S.ko = { t: 0, from: e.pos.clone(), to: e.pos.clone().addScaledVector(d, 16) };
      S.ko.to.x = clamp(S.ko.to.x, -16, 16);
      sayLine('SLITHER', 'THIS ISN’T OVERRRR—', 2.2); G.shake(1); G.hitstop = 0.12;
      snd(function () { PA.impact(); PA.scream(); });
    }
    function koTick(e, dt) {
      var k = e.gmS.ko; if (!k) return; k.t += dt; var u = clamp(k.t / 1.4, 0, 1);
      e.pos.lerpVectors(k.from, k.to, u); e.y = 24 * u * (1 - u); e.vy = 0; e.vel.set(0, 0, 0);
      if (e.gmModel) e.gmModel.rotation.x += TAU * dt;
      if (u >= 1 && !k.done) {
        k.done = true; e.y = 0;
        G.trans.ring(e.pos, C.toxic, 1, 8, 1); G.trans.ring(e.pos, C.white, 0.5, 5, 0.6);
        G.particles.burst(T1.copy(e.pos).setY(0.6), 50, PCOL.toxic, 9, 0.3, 0.9, -8, 1.2);
        e.cm.root.visible = false; e.hp = 0; O.killEnemy.call(G, e, 'sling');
        G.hud.boss.classList.add('hidden'); tick.style.display = 'none'; moveLine.style.display = 'none'; winEl.classList.remove('on');
        G.banner('KNOCKOUT!', 'THE FAMILY TAKES THE MATCH', 2.6);
        for (var i = 0; i < G.enemies.length; i++) { var o = G.enemies[i]; if (o !== e && o.state !== 'dead') G.hurt(o, 999, T2.set(0, 0, 1).clone(), 6, { source: 'vixen', stagger: 1 }); }
        if (L.portal) setTimeout(function () { if (L.level === 2 && G.state === 'playing') openPortal(); }, 2400);
        else setTimeout(function () { if (L.level === 2 && G.state === 'playing') { L.won = true; G.win(); } }, 2600);
      }
    }

    // ---------------------------------------------------------------- the portal out (to Level 3 · The Foundry)
    function openPortal() {
      L.portalOpen = { t: 0, done: false };
      G.banner('THE PORTAL’S OPEN', 'SKATE IN — THE FOUNDRY IS WAITING', 3.2);
      G.setObjective('Skate into the portal at the back of the Apex.');
      G.world.lightAnchors.push({ pos: new V3(0, 3.6, PORTAL_Z - 2), color: 0xa040ff, intensity: 34, dist: 24 });
      snd(function () { PA.tone('sine', 80, 520, 1.6, 0.4); PA.waveStart(); });
    }
    function portalTick(dt) {
      var P = L.portalOpen; if (!P || P.done) return;
      P.t += dt;
      var c = L.portal.core, k = Math.min(1, P.t / 1.2);
      c.material.opacity = k * (0.55 + Math.sin(P.t * 6) * 0.12); c.rotation.z += dt * 1.5;
      if (Math.random() < 0.6) G.particles.burst(T1.set((Math.random() - 0.5) * 4, 1 + Math.random() * 5, PORTAL_Z - 0.8), 2, new X.Color(0xc070ff), 2.5, 0.18, 0.7, 0, 1);
      var inside = Math.abs(V.pos.x) < 3.4 && V.pos.z > PORTAL_Z - 3.2;
      if (inside || P.t > 22) {
        P.done = true;
        G.trans.ring(T1.set(0, 0.2, PORTAL_Z - 1.5), new X.Color(0xc070ff), 0.8, 10, 0.8);
        snd(function () { PA.tone('sine', 900, 60, 0.9, 0.45); });
        G.banner('TO THE FOUNDRY', '', 1.2);
        setTimeout(function () { if (L.level === 2 && G.state === 'playing') { L.won = true; G.win(); } }, 500);
      }
    }

    // ---------------------------------------------------------------- hooks into the game
    function animate(e, dt) {
      var m = e.gmModel; if (!m) return;
      if (e.gmRig) { serpentAnimate(e, dt); if (!(e.gmS && e.gmS.phase === 'ko')) { m.rotation.x *= 0.85; m.rotation.z *= 0.85; } return; }
      if (e.gmSnake) { if (!(e.gmS && e.gmS.phase === 'ko')) snakeAnimate(e, m, dt); return; }      // no hopping: he slithers
      var a = e.gmAnim || (e.gmAnim = { ph: Math.random() * 6, lean: 0, y0: m.position.y });
      var sp = Math.hypot(e.vel.x, e.vel.z), att = e.state === 'attack' || e.state === 'windup' || (e.gmS && e.gmS.busy && e.gmS.moveData && /lash|lock/.test(e.gmS.moveData.kind));
      a.ph += dt * (4 + sp * 1.4);
      var wantLean = clamp(sp * 0.035, 0, 0.3) + (att ? 0.28 : 0);
      a.lean += (wantLean - a.lean) * Math.min(1, dt * 8);
      m.rotation.x = a.lean;
      m.rotation.z = Math.sin(a.ph * 0.5) * (0.04 + sp * 0.006);
      m.position.y = a.y0 + Math.abs(Math.sin(a.ph)) * (0.03 + sp * 0.012);
      if (e.gmHD === 'slither' && e.gmS && e.gmS.lock) m.rotation.y = Math.sin(G.time * 9) * 0.12; else m.rotation.y *= 0.8;
    }
    function enemyBrain(e, dt) {
      if (e.gmHD === 'slither') { slitherBrain(e, dt); return; }
      if (e.state === 'spawn' || e.state === 'stagger' || e.state === 'recover') return O.updateEnemy.call(G, e, dt);
      if (e.gmHD === 'cobra') { cobraBrain(e, dt); return; }
      O.updateEnemy.call(G, e, dt);
      if (e.gmHD === 'swarm') { e.gmGrenadeT -= dt; if (e.gmGrenadeT <= 0) { e.gmGrenadeT = 7; lobGrenade(e); } }
    }
    G.updateEnemy = function (e, dt) {
      if (L.level !== 2 || !e.gmHD || e.state === 'dead') return O.updateEnemy.call(this, e, dt);
      if (e.gmModel && !(e.gmS && e.gmS.phase === 'ko')) animate(e, dt);
      enemyBrain(e, dt);
      if (e.state !== 'dead' && e.state !== 'pin' && e.gmHD !== 'slither') rideRamps(e, false, true);   // Vipers ride ramps and decks too
    };
    G.hurt = function (A, P, D, w, g) {
      if (L.level === 2 && A && A.gmHD === 'slither' && A.state !== 'dead') { slitherHurt(A, P, D, w, g); return; }
      if (L.level === 2 && A && A.gmAim && A.state !== 'dead') { A.gmAim.beam.visible = false; A.gmAim = null; A.gmShotT = 1.5; }
      return O.hurt.call(this, A, P, D, w, g);
    };
    G.killEnemy = function (A, P) {
      if (A && A.gmAim) { A.gmAim.beam.visible = false; A.gmAim = null; }
      return O.killEnemy.call(this, A, P);
    };

    // kicker ramps: ride up, launch off the lip, land = KICKER AIR
    function rampHeight(k, x, z) {
      if (x < k.minX || x > k.maxX || z < k.minZ || z > k.maxZ) return -1;
      var t = k.axis === 'z' ? (k.sign > 0 ? (z - k.minZ) / (k.maxZ - k.minZ) : (k.maxZ - z) / (k.maxZ - k.minZ)) : (k.sign > 0 ? (x - k.minX) / (k.maxX - k.minX) : (k.maxX - x) / (k.maxX - k.minX));
      return k.lip * clamp(t, 0, 1);
    }
    // decks you can ride on top of (fun boxes, ledges, landings); their walls still block from the side
    var DECK = /^(FunBox|ScrapFunBox|RingLedge[EW]|Landing|SideDeck)_/;
    function support(x, z) {
      var best = 0, src = null, ks = L.data.kickers, ds = L.decks || [];
      for (var i = 0; i < ks.length; i++) { var h = rampHeight(ks[i], x, z); if (h > best) { best = h; src = ks[i]; } }
      for (var j = 0; j < ds.length; j++) { var d = ds[j]; if (x > d.minX + 0.05 && x < d.maxX - 0.05 && z > d.minZ + 0.05 && z < d.maxZ - 0.05 && d.top > best) { best = d.top; src = d; } }
      return { h: best, src: src };
    }
    function rideRamps(a, isV, noLaunch) {
      if (!L.data) return;
      var sp0 = support(a.pos.x, a.pos.z), h = sp0.h, src = sp0.src;
      var prev = a.gmPrev || (a.gmPrev = new V3().copy(a.pos));
      if (src && h > 0.02) {
        if (h - a.y > 0.45 && !a.gmOn && src.axis) {          // ran into the side or tall end of a kicker: it's a wall
          a.pos.x = prev.x; a.pos.z = prev.z; a.vel.multiplyScalar(-0.2); if (isV && G.sk) G.sk.forwardSpeed *= 0.3;
        } else if (a.y <= h + 0.3 && a.vy <= 2.5) {
          a.y = h; a.vy = 0; a.grounded = true; a.gmOn = src;
        } else a.gmOn = null;
      } else if (a.gmOn) {
        var k = a.gmOn; a.gmOn = null;
        if (k.axis && !noLaunch) {
          var dirV = k.axis === 'z' ? a.vel.z * k.sign : a.vel.x * k.sign, sp = Math.hypot(a.vel.x, a.vel.z);
          if (a.y > k.lip * 0.55 && dirV > 2 && sp >= Math.min(6, k.minLaunch || 6)) {
            a.vy = clamp(sp * 0.42, 3.5, 8.5); a.grounded = false;
            if (isV) { L.air = { k: k, t: 0 }; snd(function () { PA.hop(); }); }
          }
        }
      }
      prev.copy(a.pos);
    }
    function trick(label, pts, chaos, at) {
      if (G.time > L.chainUntil) L.chain = 0;
      L.chain++; L.chainUntil = G.time + 3; var mult = Math.min(5, L.chain), got = pts * mult; L.tricks += got; L.trickTotal = (L.trickTotal || 0) + got;
      G.dmg.spawn(T1.copy(at).setY(2.6), label + ' +' + got + (mult > 1 ? ' x' + mult : ''), 'big');
      G.addChaos(chaos);
    }
    // smash clutter: skate into it fast, punch it, scream at it, or pound near it
    function smash(i, why) {
      var c = L.smashCols[i]; if (!c || !c.active) return;
      c.active = false; var n = L.smashNodes[i]; if (n) n.visible = false;
      var cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
      T1.set(cx, 0.6, cz);
      G.particles.burst(T1, 26, PCOL.orange, 7, 0.22, 0.6, -10, 1.2); G.particles.burst(T1, 14, PCOL.white, 5, 0.14, 0.4, -8, 1);
      G.trans.ring(T1, C.orange, 0.3, 3, 0.35);
      snd(function () { PA.clang(); PA.impact(); });
      L.smashes++; trick('CLUTTER SMASH', 500, 5, T1);
    }
    function smashNear(x, z, r, fwdYaw, cone) {
      (L.smashCols || []).forEach(function (c, i) {
        if (!c.active) return;
        var cx = clamp(x, c.minX, c.maxX), cz = clamp(z, c.minZ, c.maxZ), d = Math.hypot(cx - x, cz - z);
        if (d > r) return;
        if (cone != null && d > 0.6) { var a = Math.atan2(cx - x, cz - z); if (Math.abs(wrapA(a - fwdYaw)) > cone) return; }
        smash(i);
      });
    }
    G.startPunch = function () { var r = O.startPunch.apply(this, arguments); if (L.level === 2) smashNear(V.pos.x, V.pos.z, 2.4, this.p.aimYaw, 0.9); return r; };
    G.sonicCone = function () { var r = O.sonicCone.apply(this, arguments); if (L.level === 2) smashNear(V.pos.x, V.pos.z, 7, this.p.aimYaw, 0.55); return r; };

    G.updatePlayer = function (dt) {
      O.updatePlayer.call(this, dt);
      if (L.level !== 2) return;
      rideRamps(V, true);
      holdVictim(V);
      if (L.mists.length && mistsTick()) { V.vel.multiplyScalar(0.93); if (G.sk) G.sk.forwardSpeed *= 0.93; }
    };
    G.updateKailee = function (dt) { O.updateKailee.call(this, dt); if (L.level === 2) { rideRamps(K, false); holdVictim(K); } };
    G.gmAlliesUpdate = function (dt) {
      O.gmAlliesUpdate.call(this, dt);
      if (L.level !== 2 || !this.allies) return;
      this.allies.forEach(function (A) { if (!A.downed) { rideRamps(A.a, false); holdVictim(A.a); } });
    };

    G.updateHud = function () {
      O.updateHud.call(this);
      if (L.level !== 2) return;
      this.setT('wave-label', 'LEVEL 2 · HYPERDRIVE');
      var n = this.enemies.filter(function (e) { return e.state !== 'dead' && e.gmHD !== 'slither'; }).length;
      this.setT('enemy-count', 'VIPERS ' + n + '  ·  TRICKS ' + L.tricks.toLocaleString());
      var e = L.slither;
      if (e && e.gmS && e.gmS.phase !== 'intro' && e.gmS.phase !== 'ko' && e.state !== 'dead') {
        var S = e.gmS; this.setW('hp-boss', e.hp / e.maxHp);
        var heated = e.hp / e.maxHp < 0.35; var fill = document.getElementById('hp-boss'); if (fill) fill.style.background = heated ? '#ff8a1f' : '#66ff1f';
        moveLine.firstChild.textContent = S.move || ''; moveLine.lastChild.textContent = phaseName(S);
        var w = S.window > 0; winEl.classList.toggle('on', w);
        if (w) { winEl.firstChild.textContent = S.phase === 'last' ? 'LAST STAND — SLINGSHOT HIM!' : 'SHATTER WINDOW ' + S.window.toFixed(1) + 's'; winEl.querySelector('em').style.width = Math.round(S.window / Math.max(0.01, S.windowTotal) * 100) + '%'; }
      }
    };

    // per-frame: zones, wake-ups, smashing, landings, Slither's last-stand loop
    G.update = function (A) {
      if (L.level === 1 && this.state === 'playing' && this.wave >= 1 && !L.loading && !L.ready) prefetch();
      if (L.level !== 2 || this.state !== 'playing') return O.update.call(this, A);
      var dt = Math.min(A, 1 / 30), D = L.data;
      // zones
      while (L.zoneIdx < D.zones.length && V.pos.z > D.zones[L.zoneIdx].z + 3) {
        var z = D.zones[L.zoneIdx++]; if (L.zoneIdx > 1) G.banner(z.title.replace('HYPERDRIVE · ', ''), 'HYPERDRIVE', 2.2);
      }
      // Pink Vipers wake as the family gets close
      D.vipers.forEach(function (v, i) { if (!L.spawned[i] && Math.abs(V.pos.z - v.pos[2]) < 34) { L.spawned[i] = true; spawnViper(v); } });
      // skate through clutter fast and it breaks
      if (V.speed > 5.5 || V.y > 0.4 || (this.p.atkT > 0)) smashNear(V.pos.x + V.vel.x * dt * 2, V.pos.z + V.vel.z * dt * 2, V.radius + 0.35, null, null);
      if (this.gm2 && this.gm2.stats && this.gm2.stats.pounds !== L.lastPounds) { if (L.lastPounds != null) smashNear(V.pos.x, V.pos.z, 4.5, null, null); L.lastPounds = this.gm2.stats.pounds; }
      // kicker air lands
      if (L.air) { L.air.t += dt; if (V.grounded && V.y <= 0.001 && L.air.t > 0.2) { trick('KICKER AIR', 250, 6, V.pos); L.air = null; } else if (L.air.t > 4) L.air = null; }
      if (L.introLineT > 0) { L.introLineT -= dt; }
      grenadesTick(dt);
      portalTick(dt);
      if (L.slither && L.slither.gmS && L.slither.gmS.phase === 'last' && L.slither.gmS.window <= 0) openWindow(L.slither, 12);
      return O.update.call(this, A);
    };
    var hdUpdate = G.update;
    G.update = function (A) {
      if (L.level !== 2) return hdUpdate.apply(this, arguments);
      try { return hdUpdate.apply(this, arguments); }
      catch (err) {
        L.errN = (L.errN || 0) + 1;
        if (L.errN <= 3) { console.error('[gm-hyperdrive] frame error', err); if (window.__gmErr) window.__gmErr('Hyperdrive: ' + (err && err.message || err) + ' ' + String(err && err.stack || '').split('\n')[1]); }
      }
    };

    // ---------------------------------------------------------------- Level Select (title screen)
    var playBtn = document.getElementById('btn-play');
    if (playBtn && !document.getElementById('btn-level2')) {
      var lvlBtn = document.createElement('button');
      lvlBtn.id = 'btn-level2'; lvlBtn.className = 'btn ghost'; lvlBtn.textContent = 'LEVEL 2 \u00b7 HYPERDRIVE';
      lvlBtn.style.cssText = 'border-color:#ff1fcf;color:#ff1fcf;box-shadow:0 0 10px #ff1fcf44';
      playBtn.insertAdjacentElement('afterend', lvlBtn);
      lvlBtn.addEventListener('click', function () {
        var ls = document.getElementById('load-status'); if (ls) ls.textContent = '';
        playBtn.click();                     // same start as PLAY (sound on, fresh run), then skip the Dock
        startLevel2(false);
      });
    }

    // ---------------------------------------------------------------- test hooks
    window.__gm3 = {
      L: L,
      start: function () { if (G.state !== 'playing') G.setState('playing'); startLevel2(false); },
      prefetch: prefetch,
      info: function () {
        var e = L.slither, S = e && e.gmS;
        return { level: L.level, ready: L.ready, built: L.built, state: G.state, vixen: [+V.pos.x.toFixed(1), +V.y.toFixed(2), +V.pos.z.toFixed(1)], hp: Math.round(V.hp),
          enemies: G.enemies.filter(function (q) { return q.state !== 'dead'; }).map(function (q) { return (q.gmHD || q.def.kind) + ':' + Math.round(q.hp); }),
          slither: S ? { phase: S.phase, hp: Math.round(e.hp), move: S.move, window: +S.window.toFixed(1), lock: !!S.lock } : null,
          tricks: L.tricks, smashes: L.smashes, zone: L.zoneIdx, chaos: Math.round(G.chaos), hidden: L.hidden.length, cols: G.world.colliders.length };
      }
    };
    console.info('[gm-hyperdrive] Level 2 ready to load after Falcon');
  }
})();
