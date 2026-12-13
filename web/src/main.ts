import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { loadAll, lockupUrl } from './assets';
import { sfx } from './audio';
import { Game, type GameState } from './game';
import { Input } from './input';
import type { GdGame } from './gd/game';
import { StartMenu, ColdOpen, Layer, full, label, WHITE } from './gd/ui';
import { WeaponUpgradeScreen } from './gd/upgrade';
import { ControlsRemapOverlay } from './gd/remap';

const $ = (id: string) => document.getElementById(id)!;
const canvas = $('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.15, 400); // LOCKSTEP 1107: Unity FOV 50 / near clip 0.15 m
const input = new Input(canvas);

// PERF: phones / low-core machines start on LOW so Carl/Jessica don't hit the mid-game auto-downgrade hitch
const lowEnd = (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) || (navigator.hardwareConcurrency || 8) <= 4;
let quality: 'HIGH' | 'LOW' = lowEnd ? 'LOW' : 'HIGH';
renderer.shadowMap.enabled = quality === 'HIGH';
let composer: EffectComposer | null = null;
let bloom: UnrealBloomPass | null = null;
const GODOT_GLOW = { threshold: 1.0, dock: 0.6, hyperdrive: 0.8 };

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = quality === 'HIGH' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); }
  if (bloom) bloom.resolution.set(w / 2, h / 2);
  game?.particles.setScale(h);
  gd?.resize(w, h, pr);
}
function setupComposer() {
  const db = renderer.getDrawingBufferSize(new THREE.Vector2()); // MSAA target: the composer's default target has no multisampling, so canvas antialias never applied
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(Math.max(1, db.x), Math.max(1, db.y), { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  // Godot WorldEnvironment glow (dockyard.tscn / hyperdrive.tscn): additive, glow_hdr_threshold 1.0, glow_intensity 0.6 Dock / 0.8 Hyperdrive (radius kept)
  bloom = new UnrealBloomPass(new THREE.Vector2(640, 360), GODOT_GLOW.dock, 0.55, GODOT_GLOW.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}
/** soft=true: runtime auto-fallback — drop bloom + pixel ratio + freeze shadow updates WITHOUT recompiling every shader (that recompile was a multi-second freeze). */
function applyQuality(soft = false) {
  if (soft) { renderer.shadowMap.autoUpdate = quality === 'HIGH'; renderer.shadowMap.needsUpdate = true; $('btn-quality').textContent = 'GRAPHICS: ' + quality; resize(); return; }
  renderer.shadowMap.autoUpdate = true;
  renderer.shadowMap.enabled = quality === 'HIGH';
  scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
  $('btn-quality').textContent = 'GRAPHICS: ' + quality;
  resize();
}

let game: Game | null = null;
// ---- Godot port (src/gd): PLAY -> GdGame Dockyard; Hyperdrive = GdGame level 'hyperdrive' (pause LEVEL: HYPERDRIVE / Dock win) ----
let gd: GdGame | null = null; let gdLoading = false;
// Godot flow (scripts/autoload/game_flow.gd): boot = cold open -> Dockyard; QUIT TO MENU -> StartMenu; PLAY / CONTINUE -> Dockyard.
let dockPromise: Promise<GdGame | null> | null = null; let dockFrac = 0; let loadingEl: HTMLDivElement | null = null;
function preloadDock(level: 'dockyard' | 'hyperdrive' = 'dockyard'): Promise<GdGame | null> {
  if (!dockPromise) dockPromise = (async () => {
    const { GdGame } = await import('./gd/game');
    const g = new GdGame(renderer, document.body, { ssao: quality === 'HIGH', level });
    await g.load((f) => { dockFrac = f; if (loadingEl) loadingEl.textContent = `LOADING DOCKYARD… ${Math.round(f * 100)}%`; });
    return g;
  })().catch((e) => { console.error(e); if (loadingEl) loadingEl.textContent = 'Failed to load Dockyard: ' + e; dockPromise = null; return null; });
  return dockPromise;
}
async function startDock(level: 'dockyard' | 'hyperdrive' = 'dockyard') {
  if (gd || gdLoading) return;
  gdLoading = true; sfx.init(); closeStartMenu();
  if (game && game.state !== 'title') { game.resetRun(); game.setState('title'); }
  show(null); $('hud').classList.add('hidden'); input.exitLock();
  const ov = loadingEl = document.createElement('div'); ov.id = 'gd-loading'; ov.style.cssText = 'position:fixed;inset:0;z-index:60;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font:700 28px sans-serif;letter-spacing:2px'; ov.textContent = `LOADING DOCKYARD… ${Math.round(dockFrac * 100)}%`; document.body.appendChild(ov);
  const g = await preloadDock(level); dockPromise = null;
  if (!g) { gdLoading = false; return; }
  g.onQuit = () => leaveDock('title'); g.onUpgrade = () => leaveDock('upgrade'); // Dock win -> GdGame.onHyperdrive (reload('hyperdrive'))
  g.audio.setMuted(sfx.muted); g.flushInput();
  gd = g; (window as any).__gmd = g.debugApi(); (window as any).__gmd.ready = true;
  canvas.focus();
  ov.remove(); loadingEl = null; dockFrac = 0; gdLoading = false; clock.getDelta();
}
function leaveDock(to: 'title' | 'hyperdrive' | 'upgrade') {
  if (!gd) return; gd.dispose(); gd = null; (window as any).__gmd = null;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  if (to === 'title') { openStartMenu(); return; }
  if (to === 'upgrade') { renderer.setRenderTarget(null); renderer.clear(); const u = new WeaponUpgradeScreen(document.body, () => { (window as any).__gmUpgrade = null; void startDock(); }); (window as any).__gmUpgrade = u; (window as any).__gmUpgradeAt = performance.now(); return; }
  void legacyReady.then(() => { if (!game) return; game.resetRun(); game.startLevel2(); game.setState('playing'); input.requestLock(); canvas.focus(); });
}
let startMenu: StartMenu | null = null;
function openStartMenu() {
  if (startMenu) return; input.exitLock(); sfx.stopMusic(); show(null); $('hud').classList.add('hidden');
  startMenu = new StartMenu(document.body, {
    play: () => void startDock(), cont: () => void startDock(),
    settings: (parent, onClosed) => { const o = ControlsRemapOverlay.open(parent); o.closed = onClosed; },
    quit: quitGame,
  });
  (window as any).__gmMenu = startMenu;
}
function closeStartMenu() { startMenu?.dispose(); startMenu = null; (window as any).__gmMenu = null; }
/** StartMenu QUIT = get_tree().quit(). A page can't close itself unless script opened it, so the web build blanks to a closed screen. */
function quitGame() {
  closeStartMenu(); try { window.close(); } catch { /* */ }
  const l = new Layer(document.body, 9000, 'Quit'); const r = full(l.root, 'Closed'); r.classList.add('stop'); r.style.background = '#000'; r.style.cursor = 'pointer';
  label(r, 'GENERATION MAYHEM HAS CLOSED\n\nCLICK TO RETURN TO THE MENU', 30, [WHITE[0], WHITE[1], WHITE[2], 0.6], 'center', false);
  r.addEventListener('click', () => { l.dispose(); openStartMenu(); });
}
const screens = ['screen-title', 'screen-howto', 'screen-credits', 'screen-pause', 'screen-win', 'screen-lose'];
let creditsBackTo = 'screen-title';
function show(id: string | null) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== id);
}
function onState(s: GameState) {
  $('hud').classList.toggle('hidden', s === 'title');
  if (s === 'playing') { show(null); sfx.startMusic(); }
  if (s === 'paused') { show('screen-pause'); input.exitLock(); }
  if (s === 'win') { show('screen-win'); $('win-stats').innerHTML = game!.statsHtml(); input.exitLock(); sfx.stopMusic(); }
  if (s === 'lose') { show('screen-lose'); $('lose-stats').innerHTML = game!.statsHtml(); input.exitLock(); sfx.stopMusic(); }
  if (s === 'title') { show(null); input.exitLock(); sfx.stopMusic(); if (!gd && !gdLoading) openStartMenu(); }
  if (s === 'cutscene') { try { localStorage.setItem('gm_l2_unlocked', '1'); } catch { /* */ } show(null); input.exitLock(); playDockToHyperdrive().then(() => { if (!game) return; game.startLevel2(); game.setState('playing'); input.requestLock(); canvas.focus(); }); }
}

// ---- Dock → Hyperdrive cutscene (storyboard v001 plates; P04/P05/P08 re-done v003: Soft small handgun, blue blades, readable wing).
// Spoken lines = stub TTS (sfx.say) under music; party/fast beat drops to suspense at the skate-out.
type Beat = { img: string; who?: string; line?: string; card?: string; sub?: string; music?: 'dock' | 'hyperdrive'; hold?: number };
const CUTSCENE: Beat[] = [
  { img: 'P01', who: 'VIXEN', line: "Contract's paid. Breathe, babies.", music: 'dock' },
  { img: 'P01', who: 'KAILEE', line: 'Everybody good? Payton?' },
  { img: 'P02', who: 'PAYTON', line: "I'm good, Mom. Guns are hot." },
  { img: 'P02', who: 'BRIANNA', line: "Next one's HyperDrive. Pink Viper den. Their turf." },
  { img: 'P03', who: 'KAMYRN', line: "Hyperdrive's crawling with Vipers." },
  { img: 'P03', who: 'LILI', line: "Skate fast. Don't stop. Come home." },
  { img: 'P04', who: 'KAILEE', line: 'Smells like burnt metal.', music: 'hyperdrive' },
  { img: 'P04', who: 'VIXEN', line: "Stay on my wheels. Nobody touches my girls." },
  { img: 'P05', who: 'VIXEN', line: "Hyperdrive Base. Sophisticated Brutality. Let's go." },
  { img: 'P06', card: 'PINK VIPERS', sub: 'SWARM — SCAR SWARM  ·  COBRA — HOOD STRIKE', who: 'COBRA', line: 'Sssso the old lady brought her babies.' },
  { img: 'P07', card: 'PINK VIPERS', sub: 'FANG — JET FANG  ·  HIVE — HEX NEST', who: 'FANG', line: 'Fresh meat on wheels.' },
  { img: 'P08', card: 'LEVEL 2 — HYPERDRIVE', sub: 'GENERATION MAYHEM', hold: 2200 },
];
function playDockToHyperdrive(): Promise<void> {
  return new Promise((resolve) => {
    sfx.init(); sfx.setArena('dock'); sfx.startMusic();
    const wrap = document.createElement('div'); wrap.id = 'cutscene';
    const imgs: Record<string, HTMLImageElement> = {};
    for (const b of CUTSCENE) if (!imgs[b.img]) { const im = new Image(); im.src = `cutscene/${b.img}.jpg`; wrap.appendChild(im); imgs[b.img] = im; }
    const card = document.createElement('div'); card.className = 'card';
    const cap = document.createElement('div'); cap.className = 'cap'; cap.style.opacity = '0'; cap.style.display = 'none';
    const skip = document.createElement('div'); skip.className = 'skip'; skip.textContent = 'CLICK / ANY KEY TO SKIP';
    wrap.append(card, cap, skip); document.body.appendChild(wrap);
    let done = false;
    const finish = () => { if (done) return; done = true; sfx.stopVoice(); window.removeEventListener('keydown', onKey); wrap.remove(); resolve(); };
    const onKey = () => finish();
    wrap.addEventListener('click', finish); setTimeout(() => window.addEventListener('keydown', onKey), 600);
    (async () => {
      let cur = '';
      for (const b of CUTSCENE) {
        if (done) return;
        if (b.img !== cur) { for (const k in imgs) imgs[k].classList.toggle('on', k === b.img); cur = b.img; }
        if (b.music) sfx.setArena(b.music);
        card.innerHTML = b.card ? `${b.card}<small>${b.sub ?? ''}</small>` : '';
        if (b.card) sfx.impact();
        if (b.line) { cap.innerHTML = `<b>${b.who}:</b>${b.line}`; cap.style.opacity = '1'; await sfx.say(b.who!, b.line); await new Promise((r) => setTimeout(r, 350)); }
        else { cap.style.opacity = '0'; await new Promise((r) => setTimeout(r, b.hold ?? 1500)); }
      }
      finish();
    })();
  });
}

function startPlaying(kind: 'new' | 'retry' | 'resume') {
  if (!game) return;
  sfx.init(); sfx.ui();
  if (kind === 'new') game.resetRun();
  if (kind === 'retry') game.retryWave();
  game.setState('playing');
  input.requestLock();
  canvas.focus();
}
function toggleMute() { sfx.setMuted(!sfx.muted); $('btn-mute').textContent = sfx.muted ? '🔇 MUTED [M]' : '🔊 SOUND [M]'; }
$('btn-mute').addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });
$('btn-pause').addEventListener('click', (e) => { e.stopPropagation(); pause(); });
function pause() { if (gd) { if (!gd.paused && !gd.director.isOver()) gd.pause(); return; } if (game && game.state === 'playing') game.setState('paused'); }

// ---- button wiring (bound exactly once) ----
$('btn-howto').addEventListener('click', () => { sfx.init(); sfx.ui(); show('screen-howto'); });
$('btn-howto-back').addEventListener('click', () => { sfx.ui(); show('screen-title'); });
$('btn-credits').addEventListener('click', () => { sfx.init(); sfx.ui(); creditsBackTo = 'screen-title'; show('screen-credits'); });
$('btn-credits-w').addEventListener('click', () => { sfx.ui(); creditsBackTo = 'screen-win'; show('screen-credits'); });
$('btn-credits-back').addEventListener('click', () => { sfx.ui(); show(creditsBackTo); });
$('btn-resume').addEventListener('click', () => startPlaying('resume'));
$('btn-replay-p').addEventListener('click', () => startPlaying('new'));
$('btn-replay-w').addEventListener('click', () => startPlaying('new'));
$('btn-replay-l').addEventListener('click', () => startPlaying('new'));
$('btn-retry-l').addEventListener('click', () => startPlaying('retry'));
for (const id of ['btn-menu-p', 'btn-menu-w', 'btn-menu-l']) $(id).addEventListener('click', () => { sfx.ui(); game?.resetRun(); game?.setState('title'); });
$('btn-quality').addEventListener('click', () => { quality = quality === 'HIGH' ? 'LOW' : 'HIGH'; applyQuality(); });
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && (gd || game)) { toggleMute(); gd?.audio.setMuted(sfx.muted); return; }
  if (!game || gd || gdLoading || startMenu) return; // the Dockyard port reads its own InputConfig (Esc / Start = PauseMenu)
  if ((e.code === 'Escape' || e.code === 'KeyP') && game.state === 'playing') pause();
  else if ((e.code === 'KeyP' || e.code === 'Escape') && game.state === 'paused' && $('screen-pause').classList.contains('hidden') === false) startPlaying('resume');
});
canvas.addEventListener('mousedown', () => { if (!gd && game?.state === 'playing' && !input.locked) input.requestLock(); });
let lockedOnce = false;
input.onLockChange = (locked) => { if (locked) lockedOnce = true; else if (lockedOnce && game?.state === 'playing') pause(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('resize', resize);
($('lockup') as HTMLImageElement).src = lockupUrl;

// ---- boot ----
async function boot() {
  const status = $('load-status');
  await loadAll((d, t, l) => { status.textContent = `Loading ${l}… ${Math.round((d / t) * 100)}%`; });
  game = new Game(scene, camera, renderer, input);
  game.onStateChange = onState;
  if (input.isTouch) input.bindTouch(pause);
  setupComposer();
  resize();
  // warm up shaders so the first frame of play doesn't hitch
  game.prewarm(renderer);
  renderer.compile(scene, camera);
  status.textContent = '';
  (window as any).__gm = game.debugApi();
  (window as any).__gm.ready = true;
  (window as any).__gmAudioProbe = () => sfx.levels(); // LOCKSTEP 1107 audio probe
  (window as any).__gm.quality = () => quality;
  (window as any).__gm.renderInfo = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures });
  (window as any).__gm.setQuality = (q: 'HIGH' | 'LOW') => { quality = q; applyQuality(); };
  (window as any).__gm.startDock = () => startDock();
  (window as any).__gm.openStartMenu = () => openStartMenu();
  (window as any).__gm.startLegacy = () => startPlaying('new'); // web Game (Hyperdrive engine) for the legacy skate/v002 tests
}

// ---- main loop with automatic quality fallback ----
const clock = new THREE.Clock();
let fpsAcc = 0, fpsFrames = 0, slowSecs = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);
  if (gd) { if (!(window as any).__gmHold) gd.frame(dt); renderer.info.reset(); return; }
  if (!game || gdLoading || startMenu) return;
  input.pollGamepad(); // Godot joypad bindings (standard mapping)
  if (bloom) bloom.strength = game.level === 2 ? GODOT_GLOW.hyperdrive : GODOT_GLOW.dock;
  if (!(window as any).__gmHold) game.update(dt); // __gmHold: headless tests step the sim themselves via __gm.sim()
  renderer.info.reset();
  if (game.state !== 'title') game.dmg.update(dt, camera, window.innerWidth, window.innerHeight);
  if (quality === 'HIGH' && composer) composer.render(dt); else renderer.render(scene, camera);
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 1) {
    const fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0;
    (window as any).__gmFps = fps;
    if (game.state === 'playing' && quality === 'HIGH' && fps < 38 && !(window as any).__gmNoAutoQuality) { slowSecs++; if (slowSecs >= 4) { quality = 'LOW'; applyQuality(true); slowSecs = 0; } }
    else slowSecs = 0;
  }
}
// Boot: cold open (the Dad-runs-off v004_nocrawl cut, the movie Godot ships) while the Dockyard loads, then the Dockyard.
// The legacy web Game (current Hyperdrive) boots after the Dockyard so it doesn't slow the first level.
const params = new URLSearchParams(location.search);
const bootLevel: 'dockyard' | 'hyperdrive' = params.get('level') === 'hyperdrive' ? 'hyperdrive' : 'dockyard';
let legacyResolve: () => void = () => {}; const legacyReady = new Promise<void>((r) => { legacyResolve = r; });
void preloadDock(bootLevel).finally(() => { boot().then(() => legacyResolve()).catch((e) => { console.error(e); $('load-status').textContent = 'Failed to load: ' + e; }); });
frame();
if (params.get('gd') === '1' || params.get('skip') === '1') void startDock(bootLevel);
else if (params.get('menu') === '1') openStartMenu(); // deep link = Godot running scenes/ui/start_menu.tscn directly
else new ColdOpen(document.body, () => void startDock());

// Global first-gesture audio unlock (phones keep AudioContext suspended until a tap)
const __unlock = () => { sfx.unlock(); (window as any).__gmAudio = () => sfx.ctx?.state; };
['pointerdown', 'touchend', 'keydown', 'click'].forEach((ev) => window.addEventListener(ev, __unlock, { capture: true, passive: true }));
