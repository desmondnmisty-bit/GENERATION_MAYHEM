// GENERATION MAYHEM - PlayStation / Xbox controller support (12-17)
// Arena: the game's own pad code (left stick skate, face buttons) keeps running; this adds right-stick camera tilt and rumble.
// 1-on-1 fights, story scenes and menus: this file takes the pad over so buttons don't double up with the arena mapping.
(function () {
  'use strict';
  var PAD = window.__gmPad = { st: {}, hit: {}, connected: false, kind: '' };
  var G = null, prev = [], prevDir = {}, repeatT = {}, lastT = 0, toastEl = null, lastHp = null, focusIdx = 0, focusScope = null;
  var DEAD = 0.5, eaten = new Set();

  var LAYOUT = {
    ps:   { lp: '□', hp: '△', lk: '✕', hk: '○', blk: 'L1', thr: 'R1', sp: 'R2', ok: '✕', back: '○', start: 'OPTIONS' },
    xbox: { lp: 'X', hp: 'Y', lk: 'A', hk: 'B', blk: 'LB', thr: 'RB', sp: 'RT', ok: 'A', back: 'B', start: 'MENU' }
  };
  function L() { return LAYOUT[PAD.kind === 'ps' ? 'ps' : 'xbox']; }

  function css() {
    var s = document.createElement('style');
    s.textContent = [
      '.gp-focus{outline:3px solid #ff3ea5!important;outline-offset:3px;box-shadow:0 0 18px #ff3ea5aa!important}',
      'body.gm-pad.gm4-duel #gm4 .keys{display:block!important}',
      '#gm-padtoast{position:fixed;left:50%;bottom:14%;transform:translateX(-50%);z-index:99999;background:#0b0b0fee;border:1px solid #ff3ea5;color:#fff;',
      'font:600 13px "Segoe UI",Arial,sans-serif;padding:10px 16px;border-radius:6px;text-align:center;pointer-events:none;opacity:0;transition:opacity .3s;max-width:92vw}',
      '#gm-padtoast b{color:#ff3ea5;font:900 14px Impact,Arial Black,sans-serif;letter-spacing:.12em}',
      '#gm-padtoast.on{opacity:1}'
    ].join('');
    document.head.appendChild(s);
  }
  function toast(html, ms) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.id = 'gm-padtoast'; document.body.appendChild(toastEl); }
    toastEl.innerHTML = html; toastEl.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.classList.remove('on'); }, ms || 4200);
  }

  function getPad() {
    var a = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < (a || []).length; i++) if (a[i] && a[i].connected) return a[i];
    return null;
  }
  function kindOf(gp) { return /054c|dualshock|dualsense|playstation|wireless controller/i.test(gp.id) ? 'ps' : 'xbox'; }
  function btn(gp, i) { var b = gp.buttons[i]; return !!b && (b.pressed || b.value > 0.5); }

  // ---------------------------------------------------------------- which part of the game has the pad
  function visibleScreen() {
    var list = document.querySelectorAll('.screen');
    for (var i = 0; i < list.length; i++) { var el = list[i]; if (!el.classList.contains('hidden') && el.offsetParent !== null && getComputedStyle(el).display !== 'none') return el; }
    return null;
  }
  function mode() {
    var b = document.body.classList;
    if (b.contains('gm4-duel')) return 'duel';
    if (b.contains('gm4-story')) return 'story';
    if (G && G.state !== 'playing' && visibleScreen()) return 'menu';
    return 'arena';
  }

  // the game's own pollGamepad sends Space / J / K / F etc. - keep it out of fights, scenes and menus
  function hookInput() {
    var I = G.input; if (!I || I.__gmPadHooked || typeof I.pollGamepad !== 'function') return;
    var orig = I.pollGamepad;
    I.pollGamepad = function () {
      try { return padPoll.call(this); }
      catch (err) { if (!I.__padErr) { I.__padErr = 1; console.error('[gm-pad]', err); if (window.__gmErr) window.__gmErr('Controller: ' + (err && err.message || err)); } }
    };
    var padPoll = function () {        // the game polls the pad first thing every frame: an error here must never stop the frame
      if (mode() !== 'arena') {
        if (this.padHeld) for (var k of Array.from(this.padHeld)) { this.padHeld.delete(k); window.dispatchEvent(new KeyboardEvent('keyup', { code: k, key: k })); }
        if (this.padMove) { this.padMove.x = 0; this.padMove.y = 0; }
        return;
      }
      if (!eaten.size) return orig.call(this);
      // buttons still held from a menu, scene or fight read as released until let go (Options to resume must not pause again)
      var real = navigator.getGamepads;
      navigator.getGamepads = function () {
        return Array.from(real.call(navigator) || []).map(function (g) {
          if (!g) return g;
          return { id: g.id, index: g.index, connected: g.connected, mapping: g.mapping, axes: g.axes,
            buttons: Array.prototype.map.call(g.buttons, function (b, i) { return eaten.has(i) ? { pressed: false, value: 0, touched: false } : b; }) };
        });
      };
      try { return orig.call(this); } finally { navigator.getGamepads = real; }
    };
    I.__gmPadHooked = true;
  }

  // ---------------------------------------------------------------- d-pad / stick as 4 digital directions, with menu auto-repeat
  function dirs(gp) {
    var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    return {
      up: btn(gp, 12) || ay < -DEAD, down: btn(gp, 13) || ay > DEAD,
      left: btn(gp, 14) || ax < -DEAD, right: btn(gp, 15) || ax > DEAD
    };
  }
  function pressedNow(gp, i) { return btn(gp, i) && !prev[i]; }
  function dirTap(d, name, dt) {         // first press, then repeat after 0.38 s every 0.14 s
    if (!d[name]) { repeatT[name] = 0; return false; }
    if (!prevDir[name]) { repeatT[name] = -0.38; return true; }
    repeatT[name] += dt; if (repeatT[name] >= 0.14) { repeatT[name] = 0; return true; }
    return false;
  }

  // ---------------------------------------------------------------- focus moving for menus and dialogue choices
  function focusables(scope) {
    var els = scope.querySelectorAll('button, .btn, [role="button"]'), out = [];
    for (var i = 0; i < els.length; i++) {
      var e = els[i]; if (e.disabled || e.offsetParent === null) continue;
      var r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
      if (out.indexOf(e) < 0) out.push(e);
    }
    return out;
  }
  function setFocus(list, i) {
    document.querySelectorAll('.gp-focus').forEach(function (e) { e.classList.remove('gp-focus'); });
    if (!list.length) return;
    focusIdx = (i + list.length) % list.length;
    var el = list[focusIdx]; el.classList.add('gp-focus'); try { el.focus({ preventScroll: true }); } catch (e) {}
  }
  function moveFocus(list, dx, dy) {        // nearest button in the pushed direction
    var cur = list[focusIdx]; if (!cur) return setFocus(list, 0);
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = -1, bestD = 1e9;
    for (var i = 0; i < list.length; i++) {
      if (i === focusIdx) continue;
      var r = list[i].getBoundingClientRect(), x = r.left + r.width / 2 - ax, y = r.top + r.height / 2 - ay;
      var along = x * dx + y * dy; if (along <= 2) continue;
      var d = along + Math.abs(x * dy + y * dx) * 2.2; if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) best = focusIdx + (dx + dy > 0 ? 1 : -1);
    setFocus(list, best);
  }
  function clearFocus() { focusScope = null; document.querySelectorAll('.gp-focus').forEach(function (e) { e.classList.remove('gp-focus'); }); }

  // ---------------------------------------------------------------- rumble
  function rumble(gp, strong, weak, ms) {
    try { var v = gp.vibrationActuator; if (v && v.playEffect) v.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch (e) {}
  }
  function hpNow(m) {
    try {
      if (m === 'duel' && window.__gm4) { var inf = window.__gm4.info(); return inf.p ? inf.p.hp : null; }
      if (m === 'arena' && G.vixen) return G.vixen.hp;
    } catch (e) {}
    return null;
  }

  // ---------------------------------------------------------------- per-frame
  function tick(t) {
    requestAnimationFrame(tick);
    var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 1 / 60; lastT = t;
    if (!G) { G = window.__gmGame || null; if (!G) return; }
    hookInput();
    var gp = getPad();
    if (!gp) {
      if (PAD.connected) { PAD.connected = false; document.body.classList.remove('gm-pad'); clearFocus(); }
      PAD.st = {}; prev = []; prevDir = {}; return;
    }
    if (!PAD.connected) {
      PAD.connected = true; PAD.kind = kindOf(gp); document.body.classList.add('gm-pad'); setHint();
      toast('<b>' + (PAD.kind === 'ps' ? 'PLAYSTATION' : 'XBOX') + ' CONTROLLER</b><br>Left stick skate · ' + L().ok + ' hop · ' + L().lp + ' punch · ' + L().hp + ' sonic cone · ' + L().hk + ' finisher · ' + L().start + ' pause');
    }
    var m = mode(), d = dirs(gp), k = L();
    var co = document.getElementById('cold-open');      // opening video: any button skips it, like any key
    if (co) {
      for (var ci = 0; ci < gp.buttons.length; ci++) if (pressedNow(gp, ci)) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); break; }
      m = 'none';                                      // nothing else reacts to this press
    }

    if (m === 'duel') {
      clearFocus();
      PAD.st = { left: d.left, right: d.right, up: d.up, down: d.down, blk: btn(gp, 4) || btn(gp, 6) };
      var h = PAD.hit, now = performance.now();
      // a press counts for 0.25 s: presses made while the fight can't read them (ROUND 1 / FIGHT, hit-stop) don't pile up and fire later
      var ttl = Math.max(250, dt * 2500);         // and at least 2.5 frames on a slow device
      for (var hk in h) if (now - h[hk] > ttl) delete h[hk];
      if (d.up && !prevDir.up) h.up = now;
      if (pressedNow(gp, 2)) h.lp = now;           // Square / X
      if (pressedNow(gp, 3)) h.hp = now;           // Triangle / Y
      if (pressedNow(gp, 0)) h.lk = now;           // Cross / A
      if (pressedNow(gp, 1)) h.hk = now;           // Circle / B
      if (pressedNow(gp, 5)) h.thr = now;          // R1 / RB
      if (pressedNow(gp, 7)) h.sp = now;           // R2 / RT
    } else {
      PAD.st = {}; PAD.hit = {};
    }

    if (m === 'story') {
      var ch = document.querySelector('#gm4 .dlg .ch');
      var opts = ch ? focusables(ch) : [];
      if (opts.length) {
        if (focusScope !== ch || !opts[focusIdx] || !opts[focusIdx].classList.contains('gp-focus')) { focusScope = ch; setFocus(opts, 0); }
        if (dirTap(d, 'up', dt) || dirTap(d, 'left', dt)) setFocus(opts, focusIdx - 1);
        if (dirTap(d, 'down', dt) || dirTap(d, 'right', dt)) setFocus(opts, focusIdx + 1);
        if (pressedNow(gp, 0)) { var pick = opts[focusIdx]; clearFocus(); if (pick) pick.click(); }
      } else {
        if (focusScope) clearFocus();
        if (pressedNow(gp, 0) && window.__gm4 && window.__gm4.advance) window.__gm4.advance();
      }
      if (pressedNow(gp, 9)) { var sk = document.querySelector('#gm4 .skip'); if (sk) sk.click(); }
    }

    if (m === 'menu') {
      var scr = visibleScreen(), list = scr ? focusables(scr) : [];
      if (list.length) {
        if (focusScope !== scr || !list[focusIdx] || !list[focusIdx].classList.contains('gp-focus')) { focusScope = scr; setFocus(list, Math.max(0, list.findIndex(function (e) { return !e.classList.contains('ghost'); }))); }
        if (dirTap(d, 'up', dt)) moveFocus(list, 0, -1);
        if (dirTap(d, 'down', dt)) moveFocus(list, 0, 1);
        if (dirTap(d, 'left', dt)) moveFocus(list, -1, 0);
        if (dirTap(d, 'right', dt)) moveFocus(list, 1, 0);
        if (pressedNow(gp, 0)) { var el = list[focusIdx]; clearFocus(); if (el) el.click(); }
      }
      if (pressedNow(gp, 1)) {                      // back
        var back = scr && scr.querySelector('#btn-credits-back, #btn-resume, [id*="back"], .back');
        if (back && back.offsetParent !== null) { clearFocus(); back.click(); }
      }
      if (pressedNow(gp, 9)) { var res = document.getElementById('btn-resume'); if (res && res.offsetParent !== null) { clearFocus(); res.click(); } else { var pl = document.getElementById('btn-play'); if (pl && pl.offsetParent !== null && !pl.disabled) { clearFocus(); pl.click(); } } }
    } else if (m !== 'story' && focusScope) clearFocus();

    if (m === 'arena') {
      var ry = gp.axes[3] || 0;                    // right stick up / down tilts the chase camera
      if (Math.abs(ry) > 0.25 && typeof G.camPitch === 'number') G.camPitch = Math.max(-0.15, Math.min(0.7, G.camPitch + ry * dt * 1.4));
    }

    var hp = hpNow(m);
    if (hp != null && lastHp != null && hp < lastHp - 0.5) { var big = lastHp - hp > 12; rumble(gp, big ? 0.9 : 0.5, big ? 0.6 : 0.35, big ? 260 : 140); }
    lastHp = hp;

    for (var i = 0; i < gp.buttons.length; i++) {
      prev[i] = btn(gp, i);
      if (!prev[i]) eaten.delete(i); else if (m !== 'arena') eaten.add(i);
    }
    prevDir = d;
  }

  function setHint() {
    var el = document.querySelector('#gm4 .keys'); if (!el) return;
    if (!el.dataset.kb) el.dataset.kb = el.textContent;
    if (!PAD.connected) { el.textContent = el.dataset.kb; return; }
    var k = L();
    el.textContent = 'Stick move/jump/crouch · ' + k.lp + ' / ' + k.hp + ' punch · ' + k.lk + ' / ' + k.hk + ' kick · ' + k.blk + ' block · ' + k.thr + ' throw · ' + k.sp + ' special (fwd+' + k.sp + ' slam, air ' + k.sp + ' crush, down+' + k.sp + ' overdrive)';
  }

  window.addEventListener('gamepadconnected', function () { lastT = 0; });
  window.addEventListener('gamepaddisconnected', function () { if (!getPad()) { PAD.connected = false; document.body.classList.remove('gm-pad'); setHint(); clearFocus(); } });
  css();
  setInterval(function () { if (PAD.connected) setHint(); }, 1500);
  requestAnimationFrame(tick);
})();
