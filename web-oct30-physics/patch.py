import re, sys, os
D = '/workspace/generation-mayhem/oct30_physics_1207'
src = open(D + '/analysis/pretty.js', encoding='utf-8').read()
helpers = open(D + '/src/gm_helpers.js', encoding='utf-8').read()

def rep(old, new, count=1):
    global src
    n = src.count(old)
    if n != count: sys.exit(f'PATCH FAIL ({n}x): {old[:120]!r}')
    src = src.replace(old, new)

# 1 helpers before the Game class
rep('\nclass ke {\n', '\n' + helpers + '\nclass ke {\n')

# 2 Actor.integrate: substeps (anti-tunnel: Vixen no longer rides through thin walls at speed) + wall contacts for the skate bounce
rep('''  integrate(A, P) {
    this.pos.x += this.vel.x * A, this.pos.z += this.vel.z * A,''', '''  integrate(A, P) {
    this.contacts || (this.contacts = []), this.contacts.length = 0;
    const gmN = Math.max(1, Math.min(8, Math.ceil(Math.hypot(this.vel.x, this.vel.z) * A / Math.max(0.05, this.radius * 0.5))));
    for (let gmI = 0; gmI < gmN; gmI++) this.integrateStep(A / gmN, P);
  }
  integrateStep(A, P) {
    this.pos.x += this.vel.x * A, this.pos.z += this.vel.z * A,''')
rep('B < 0 && (this.vel.x -= B * s * 1.3, this.vel.z -= B * C * 1.3, this.onWallHit(-B));',
    'B < 0 && (this.vel.x -= B * s * (this.wallSlide ?? 1.3), this.vel.z -= B * C * (this.wallSlide ?? 1.3), this.contacts.push({ nx: s, nz: C }), this.onWallHit(-B));')

# 3 player movement -> split-vector skate controller
a = src.index('    let g = (w.down("KeyD") ? 1 : 0) - (w.down("KeyA") ? 1 : 0) + w.touchMove.x, z = (w.down("KeyW")')
end_marker = 'P.vy = 7.2, P.grounded = false, P.y = 0.01, oA.hop(), P.squash = 0.3);\n'
b = src.index(end_marker, a) + len(end_marker)
assert b - a < 4000
new_move = '''    // ===== SPLIT-VECTOR SKATE (Godot SkatePawn + SkaterStats.tres; ported 12-07 from the newer web build) =====
    // W/S throttle, A/D steer relative to her heading, Shift or hold Space = brake, tap Space = hop, C = power-slide drift -> derby whip.
    const C = this.sling.phase !== "none" && this.sling.phase !== "land", B = 8;
    let c = 0;
    const sk = this.sk || (this.sk = new GmSkate()), gmPin = !!this.pinnedBy(P), gmNo = C || gmPin, pm = w.padMove || { x: 0, y: 0 };
    const thr = gmNo ? 0 : gmDeadzone(Uw.clamp((w.down("KeyW") ? 1 : 0) - (w.down("KeyS") ? 1 : 0) + w.touchMove.y + gmDeadzone(pm.y), -1, 1));
    const str = gmNo ? 0 : gmDeadzone(Uw.clamp((w.down("KeyD") ? 1 : 0) - (w.down("KeyA") ? 1 : 0) + w.touchMove.x + gmDeadzone(pm.x), -1, 1));
    w.down("Space") ? D.spaceT += A : D.spaceT = 0;
    sk.speedMultiplier = P.stunT > 0 ? 0.45 : 1;
    this.skEv = {}, this.skPre = null;
    if (gmPin) P.vel.set(0, 0, 0), P.vy = Math.min(P.vy, 0), sk.endDrift(true, false, this.skEv), sk.forwardSpeed = 0, sk.lateralSpeed = 0;
    else if (!C) {
      const h0 = P.heading;
      this.skPre = sk.preStep(A, { throttle: thr, steer: str, brakeHeld: w.down("ShiftLeft", "ShiftRight") || D.spaceT > 0.2, driftHeld: w.down("KeyC"), sprint: false }, P, P.grounded, false, this.skEv);
      c = Vw(h0, P.heading) / Math.max(A, 1e-4);
    }
    if (D.braking = sk.braking && P.grounded && !gmPin && !C, D.braking && P.speed > 3) {
      D.brakeSfxT -= A, D.brakeSfxT <= 0 && (oA.brake(), D.brakeSfxT = 0.25);
      const L = P.forward(kP).multiplyScalar(-2);
      this.particles.emit(_P.copy(P.pos).setY(0.1), L.add(new b((Math.random() - 0.5) * 3, 2, (Math.random() - 0.5) * 3)), PP.yel, 0.12, 0.3, -9, 1);
    }
    D.fwdSpeed = sk.forwardSpeed, D.turn = c, this.skateTurnRate = c;
    w.hit("Space") && P.grounded && !C && !gmPin && (P.vy = 7.2, P.grounded = false, P.y = 0.01, oA.hop(), P.squash = 0.3);
'''
src = src[:a] + new_move + src[b:]

# 4 after movement: skate post-step (bounce / whip slam), skate events, out-of-bounds safety
rep('!C && this.sling.phase !== "land" && P.integrate(A, this.world.colliders),',
    '!C && this.sling.phase !== "land" && (P.wallSlide = 1, P.integrate(A, this.world.colliders), this.skPre && this.sk.postStep(A, this.skPre, P.contacts, P, this.skEv)), this.handleSkateEvents(this.skEv || {}, A), this.gmSafety(),')

# 5 punch / cone turn the skate velocity with her (aim snap no longer deletes momentum)
rep('P.heading = Rg(P.heading, A.aimYaw, 0.85), A.fwdSpeed = Math.max(A.fwdSpeed, 3) + 2,',
    'this.aimTurn(Rg(P.heading, A.aimYaw, 0.85)), this.skLunge(Math.max(this.sk ? this.sk.forwardSpeed : 0, 3) + 2),')
rep('A.coneCd = 1.5, P.heading = A.aimYaw;', 'A.coneCd = 1.5, this.aimTurn(A.aimYaw);')
# splash respawn clears drift/whip state
rep('A === this.vixen) A.pos.copy(this.p.lastSafe),', 'A === this.vixen) this.sk && this.sk.reset(), A.pos.copy(this.p.lastSafe),')
# new run / retry: camera re-snaps behind her, skate state cleared
rep('this.p.lastSafe.copy(P.pos), this.camYaw = 0,', 'this.p.lastSafe.copy(P.pos), this.camYaw = 0, this.camInit = false, this.camYawVel = 0, this.sk && this.sk.reset(),')

# 6 new Game methods
methods = '''  aimTurn(h) {
    const v = this.vixen, d = Vw(v.heading, h), c = Math.cos(d), sn = Math.sin(d), vx = v.vel.x, vz = v.vel.z;
    v.vel.x = vx * c + vz * sn, v.vel.z = -vx * sn + vz * c, v.heading = h;
  }
  skLunge(min) {
    const v = this.vixen, fx = Math.sin(v.heading), fz = Math.cos(v.heading), fs = v.vel.x * fx + v.vel.z * fz;
    fs < min && (v.vel.x += fx * (min - fs), v.vel.z += fz * (min - fs));
  }
  handleSkateEvents(ev, dt) {
    const sk = this.sk, v = this.vixen;
    if (!sk) return;
    const st = sk.st;
    ev.driftStarted && (oA.brake(), this.gmScreechT = 0.3);
    ev.whipFired !== void 0 && (oA.hop(), this.gmFov = 5, this.shake(0.12), this.particles.burst(_P.copy(v.pos).setY(0.3), 14, PP.mag, 6, 0.12, 0.35, -6, 0.6));
    ev.slammed !== void 0 && (this.hitstop = Math.max(this.hitstop, st.whip_slam_hit_stop), this.shake(st.whip_slam_shake_strength), oA.impact());
    ev.bounced && !ev.bounced.slam && this.shake(st.bounce_shake_strength * Uw.clamp(ev.bounced.normalSpeed / st.max_forward_speed, 0.3, 1.5) * 0.6);
    if (sk.isDrifting && v.grounded) {
      this.gmScreechT = (this.gmScreechT || 0) - dt, this.gmScreechT <= 0 && (oA.brake(), this.gmScreechT = 0.3);
      const rx = -Math.cos(v.heading), rz = Math.sin(v.heading), side = sk.steerInput > 0 ? -1 : 1;
      for (let i = 0; i < 2; i++) this.particles.emit(_P.set(v.pos.x + rx * side * 0.35, 0.08, v.pos.z + rz * side * 0.35), new b((Math.random() - 0.5) * 2 - v.vel.x * 0.15, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2 - v.vel.z * 0.15), sk.driftCharged ? PP.mag : PP.yel, 0.09, 0.3, -9, 1);
    }
    this.gmFov = Math.max(0, (this.gmFov || 0) - dt * 12);
  }
  gmSafety() {
    // fall / respawn: never lose her outside the berths (NaN, under the quay, past the ends or the west wall)
    const v = this.vixen, p = v.pos;
    if (!isFinite(p.x) || !isFinite(p.z) || !isFinite(v.y) || v.y < -3 || p.z < -24 || p.z > 200 || p.x < zP - 2) {
      p.copy(this.p.lastSafe), isFinite(p.x) || p.set(0, 0, 0), v.vel.set(0, 0, 0), v.y = 0, v.vy = 0, v.grounded = true, this.sk && this.sk.reset(), this.camInit = false;
    }
    const k = this.kailee;
    (!isFinite(k.pos.x) || !isFinite(k.pos.z) || !isFinite(k.y)) && (k.pos.copy(p).add(hA.set(-1.5, 0, -1.5)), k.vel.set(0, 0, 0), k.y = 0, k.vy = 0, k.grounded = true);
  }
  prewarm(renderer) {
    // compile every enemy look once at boot so the first spawn of each kind doesn't stall on shader compile
    const tmp = [];
    for (const k of Object.keys(Ue)) try { tmp.push(new be(k, this.scene, new b(0, -60, 0))); } catch (e) {}
    const fx = [];
    for (const e of tmp) try { const f = this.ensurePounceFx(e); f.visible = true, f.position.y = -60, fx.push(f); } catch (e2) {}
    try { renderer.compile(this.scene, this.camera); } catch (e) {}
    for (const e of tmp) e.dispose(this.scene);
    for (const f of fx) this.scene.remove(f);
  }
  startPunch() {'''
rep('  startPunch() {', methods)

# 7 camera: Godot follow (yaw SmoothDamp 0.2 toward her heading; frames the fight when 3+ enemies or the boss are close).
#    Distance / height / FOV / look point stay exactly the Oct 30 values.
rep('''    w.locked && (this.camYaw -= w.mouseDX * 24e-4, this.camPitch = Uw.clamp(this.camPitch + w.mouseDY * 18e-4, -0.15, 0.7));
    let z = false;''', '''    let z = false;
    {
      let wantYaw = this.sling.phase === "none" ? D.heading : this.camYaw, n = 0, boss = false, cx = D.pos.x, cz = D.pos.z, kk = 1;
      for (const e of this.enemies) e.state !== "dead" && Math.hypot(e.pos.x - D.pos.x, e.pos.z - D.pos.z) < 10 && (n++, e.def.kind === "falcon" && (boss = true), cx += e.pos.x, cz += e.pos.z, kk++);
      if (this.sling.phase === "none" && (boss || n >= 3)) { cx /= kk, cz /= kk; const tx = cx - D.pos.x, tz = cz - D.pos.z; tx * tx + tz * tz > 0.25 && (wantYaw = Math.atan2(tx, tz)); }
      this.camInit || (this.camYaw = D.heading, this.camYawVel = 0, this.camInit = true);
      const y = gmSmoothDampAngle(this.camYaw, wantYaw, this.camYawVel || 0, 0.2, A);
      this.camYaw = Math.atan2(Math.sin(y[0]), Math.cos(y[0])), this.camYawVel = y[1];
    }''')
rep('w.down("ArrowLeft") && (this.camYaw += 2.4 * A, z = true), w.down("ArrowRight") && (this.camYaw -= 2.4 * A, z = true), ', '')
rep(', !w.locked && !z && D.speed > 2 && this.sling.phase === "none" && (this.camYaw = Rg(this.camYaw, D.heading, Math.min(1, A * 1.8)));', ';')
rep('const B = 64 + Math.min(8, D.speed) * 0.6 + this.fovKick;', 'const B = 64 + Math.min(8, D.speed) * 0.6 + this.fovKick + (this.gmFov || 0);')

# 8 lights: fixed pool (no light-count change -> no shader-recompile freezes)
rep('const j = new v9(g, w.kind === "falcon" ? 2 : 6, 4.5, 2);', 'const j = new GmVLight(g, w.kind === "falcon" ? 2 : 6, 4.5, 2);')
rep('const T = new v9(P, 0, 6, 2);', 'const T = new GmVLight(P, 0, 6, 2);')

# 9 debug api: skate readout for tests
rep('''    }, setInvuln: (P) => {''', '''    }, skate: () => ({ fs: A.sk ? A.sk.forwardSpeed : 0, ls: A.sk ? A.sk.lateralSpeed : 0, speed: A.vixen.speed, x: A.vixen.pos.x, z: A.vixen.pos.z, y: A.vixen.y, heading: A.vixen.heading, drifting: !!(A.sk && A.sk.isDrifting), charged: !!(A.sk && A.sk.driftCharged), bounces: A.sk ? A.sk.bounceCount : 0, whips: A.sk ? A.sk.whipCount : 0, drifts: A.sk ? A.sk.driftCount : 0, camYaw: A.camYaw, lights: GmLightPool.lights.length }), setInvuln: (P) => {''')

# 10 gamepad (W3C standard mapping), polled every frame
rep('''  requestLock() {
    if (!this.isTouch) try {''', '''  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [], gp = Array.from(pads || []).find((p) => p && p.connected) || null;
    this.padMove || (this.padMove = { x: 0, y: 0 }), this.padHeld || (this.padHeld = /* @__PURE__ */ new Set());
    const want = /* @__PURE__ */ new Set();
    if (gp) {
      const bt = (i) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
      this.padMove.x = gp.axes[0] ?? 0, this.padMove.y = -(gp.axes[1] ?? 0);
      bt(0) && want.add("Space"), bt(1) && want.add("KeyF"), bt(2) && want.add("KeyJ"), bt(3) && want.add(bt(4) ? "KeyE" : "KeyK"), (bt(6) || bt(7)) && want.add("ShiftLeft"), (bt(5) || bt(11)) && want.add("KeyC"), bt(9) && want.add("Escape"), bt(12) && want.add("KeyW"), bt(13) && want.add("KeyS"), bt(14) && want.add("KeyA"), bt(15) && want.add("KeyD");
    } else this.padMove.x = 0, this.padMove.y = 0;
    for (const c of want) this.padHeld.has(c) || (this.padHeld.add(c), window.dispatchEvent(new KeyboardEvent("keydown", { code: c, key: c === "Space" ? " " : c })));
    for (const c of Array.from(this.padHeld)) want.has(c) || (this.padHeld.delete(c), window.dispatchEvent(new KeyboardEvent("keyup", { code: c, key: c })));
  }
  requestLock() {
    if (!this.isTouch) try {''')

# 11 boot: light pool + enemy shader prewarm; frame: gamepad poll + light sync; auto-quality without the recompile freeze
rep('dP.compile(_8, Yw), v.textContent = ""', 'GmLightPool.init(_8), iP.prewarm(dP), dP.compile(_8, Yw), v.textContent = ""')
rep('if (iP && (iP.update(v), dP.info.reset(),', 'if (cD.pollGamepad(), iP && (iP.update(v), GmLightPool.sync(_8, Yw), dP.info.reset(),')
rep('(Og++, Og >= 4 && (hD = "LOW", Lz(), Og = 0))', '(Og++, Og >= 4 && (hD = "LOW", tP("btn-quality").textContent = "GRAPHICS: " + hD, az(), Og = 0))')

# 13 Misty's wheel spin: skate wheels roll with ground speed (spinWheelVerticesInPlace on the bind-pose geometry)
rep("    this.resetRun();\n  }\n  clearDynamic() {", """    this.resetRun(), this.gmWheelsInit();
  }
  gmWheelsInit() {
    // Vixen: big skate tires + hub glow are their own meshes (no body vertices inside the boxes) -> her function as written.
    const vt = gmFindWheels(this.vixen, (o) => /HipTire$/.test(o.material.name));
    const vh = gmFindWheels(this.vixen, (o) => /HipHubGlow$/.test(o.material.name));
    for (const h of vh) { const t = vt.find((q) => q.bone === h.bone); t && (h.min = t.min, h.max = t.max, h.radius = t.radius); }
    // Kailee: wheels are merged into her body mesh -> masked variant (see note in gm_helpers).
    const kw = gmFindWheels(this.kailee, (o) => /Kailee_Body$/.test(o.material.name));
    this.gmWheels = [...vt.map((w) => ({ ...w, who: this.vixen, masked: false })), ...vh.map((w) => ({ ...w, who: this.vixen, masked: false })), ...kw.map((w) => ({ ...w, who: this.kailee, masked: true }))];
    this.gmWheelRoll = { vixen: 0, kailee: 0 };
  }
  gmWheelsTick(dtV, dtK) {
    if (!this.gmWheels) return;
    for (const a of [this.vixen, this.kailee]) {
      const fs = a.vel.x * Math.sin(a.heading) + a.vel.z * Math.cos(a.heading), dt = a === this.vixen ? dtV : dtK, list = this.gmWheels.filter((w) => w.who === a);
      if (!list.length || Math.abs(fs) < 0.05 || !a.grounded) continue;
      a.cm.model.updateWorldMatrix(true, false);
      const sc = _P.setFromMatrixScale(list[0].mesh.matrixWorld).y || 1;
      for (const w of list) {
        const angleDelta = fs * dt / Math.max(1e-3, w.radius * sc);
        w.masked ? spinWheelVerticesInPlaceMasked(w.geo, w.min, w.max, angleDelta, 'x', w.mask) : spinWheelVerticesInPlace(w.geo, w.min, w.max, angleDelta, 'x');
        a === this.vixen ? this.gmWheelRoll.vixen += angleDelta : this.gmWheelRoll.kailee += angleDelta;
      }
    }
  }
  clearDynamic() {""")
rep("this.vixen.syncVisual(P, this.p.turn), this.kailee.syncVisual(D, 0);", "this.vixen.syncVisual(P, this.p.turn), this.kailee.syncVisual(D, 0), this.gmWheelsTick(P, D);")
rep("camYaw: A.camYaw, lights: GmLightPool.lights.length })", "camYaw: A.camYaw, lights: GmLightPool.lights.length, wheels: (A.gmWheels || []).map((w) => w.bone + ':' + w.mesh.material.name + ':r' + w.radius.toFixed(3)), wheelRoll: A.gmWheelRoll })")

# 14 wave bug fix: a berth could count as CLEARED before its delayed spawns landed (spawns are queued with setTimeout);
#    now the wave waits for every queued spawn.
rep("""          g.list.forEach((Q, I) => setTimeout(() => {
            z === this.runId && this.waveActive && this.state !== "title" && this.spawnEnemy(Q);
          }, I * 220)), this.batch++;""", """          g.list.forEach((Q, I) => (this.gmPending = (this.gmPending || 0) + 1, setTimeout(() => {
            this.gmPending = Math.max(0, (this.gmPending || 0) - 1), z === this.runId && this.waveActive && this.state !== "title" && this.spawnEnemy(Q);
          }, I * 220))), this.batch++;""")
rep("this.batch >= D.batches.length && w === 0 && this.enemies.length === 0 && (", "this.batch >= D.batches.length && w === 0 && this.enemies.length === 0 && !this.gmPending && (")
rep("  clearDynamic() {\n    this.runId++;", "  clearDynamic() {\n    this.runId++, this.gmPending = 0;")

# 12 phone audio unlock on first tap (silent buffer + resume; iOS playback session)
src = src.rstrip() + '''
(() => {
  const u = () => {
    try { const s = navigator.audioSession; s && (s.type = "playback"); } catch (e) {}
    try { oA.init(); } catch (e) {}
    const c = oA.ctx;
    if (!c) return;
    try { const bf = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = bf, s.connect(c.destination), s.start(0); } catch (e) {}
    c.state !== "running" && c.resume().catch(() => {});
    window.__gmAudio = () => c.state;
  };
  ["pointerdown", "touchend", "keydown", "click"].forEach((e) => window.addEventListener(e, u, { capture: true, passive: true }));
})();
'''
open(D + '/src/game_patched.js', 'w', encoding='utf-8').write(src)
print('patched ok', len(src))
