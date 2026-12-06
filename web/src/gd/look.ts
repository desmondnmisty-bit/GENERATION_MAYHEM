// Godot Dockyard / Hyperdrive WorldEnvironment + lights on three.js (values come from world_data.json):
// - tonemap_mode ACES (Godot 4 tonemap_aces, exposure_bias 1.8, white 1.0) + linear->sRGB in a final ShaderPass (OutputPass has no custom tonemap)
// - Dockyard (2026-12-05 brighten): ambient SKY energy 1.35, tonemap_exposure 1.55, background_energy 1.25,
//   sky shader exposure 1.45, sun energy 1.7, fill energy 0.75, fog_density 0.004
// - Hyperdrive: COLOR ambient energy 1.15, background_energy 1.0, tonemap_exposure 1.2, moon 1.15, accents 2.8, fog 0.0055
// - exponential depth fog (fog_mode 0): 1 - exp(-density * length(view)), colour fog_light_color * energy
// - glow: additive, threshold 1.0, intensity 0.6 Dock / 0.8 Hyperdrive, levels 2/3/4 = 0.8/0.4/0.1 -> UnrealBloom mip factors
// - SSAO (radius 1, intensity 2, power 1.5) -> GTAOPass (Dockyard only)
// - lights: energy * PI (three physically-based units); omni/spot falloff = Godot get_omni_attenuation with decay = attenuation
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { gcol } from './core';
import { xfMatrix, type WorldData } from './world';

let patched = false;
/** One-time ShaderChunk patch. Only affects materials rendered with a FogExp2 whose density is negative (the Godot flag). */
export function patchGodotChunks() {
  if (patched) return; patched = true;
  const C = THREE.ShaderChunk as any;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying float vFogDist;\n#endif\n';
  C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogDist = length( mvPosition.xyz );\n#endif\n';
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth; varying float vFogDist;');
  // ambient_light_source COLOR (Hyperdrive): materials carrying GD_NO_IBL_DIFFUSE skip the sky irradiance and get the
  // flat ambient colour (an AmbientLight) while keeping sky reflections (reflected_light_source BG = sky).
  C.lights_fragment_maps = C.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '#ifndef GD_NO_IBL_DIFFUSE\n\t\tiblIrradiance += getIBLIrradiance( geometryNormal );\n\t#endif');
  C.fog_fragment = C.fog_fragment.replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );', 'float fogFactor = fogDensity < 0.0 ? 1.0 - exp( fogDensity * vFogDist ) : 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );');
}

/** Godot 4 tonemap_aces (tone_mapper.glsl) then the sRGB OETF. Matrices applied as R * c (row dot products). */
export const GODOT_OUTPUT = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: 1 }, white: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure; uniform float white; varying vec2 vUv;
vec3 crv(vec3 x) { return (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081); }
float crv1(float x) { return (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main() {
  vec4 t = texture2D(tDiffuse, vUv); vec3 c = max(t.rgb * exposure, vec3(0.0)); const float b = 1.8;
  vec3 r = b * vec3(dot(vec3(0.59719, 0.35458, 0.04823), c), dot(vec3(0.07600, 0.90834, 0.01566), c), dot(vec3(0.02840, 0.13383, 0.83777), c));
  vec3 m = crv(r);
  vec3 o = vec3(dot(vec3(1.60475, -0.53108, -0.07367), m), dot(vec3(-0.10208, 1.10813, -0.00605), m), dot(vec3(-0.00327, -0.07276, 1.07602), m));
  o /= crv1(white * b);
  gl_FragColor = vec4(srgb(clamp(o, 0.0, 1.0)), t.a);
}`,
};

export class GodotLook {
  output!: ShaderPass; fxaa: ShaderPass | null = null; composer!: EffectComposer; bloom!: UnrealBloomPass; gtao: GTAOPass | null = null; sun!: THREE.DirectionalLight; lights: THREE.Light[] = [];
  private sunOffset = new THREE.Vector3(); ambient: THREE.AmbientLight | null = null; noIblDiffuse = false;
  /** COLOR ambient: flag every lit material under root (call after hanging new meshes) */
  prep(root: THREE.Object3D) {
    if (!this.noIblDiffuse) return;
    root.traverse((o) => { const m = (o as THREE.Mesh).material; if (!m) return; for (const mm of Array.isArray(m) ? m : [m]) { if (!(mm as any).isMeshStandardMaterial) continue; const d = ((mm as any).defines ??= {}); if (!('GD_NO_IBL_DIFFUSE' in d)) { d.GD_NO_IBL_DIFFUSE = ''; mm.needsUpdate = true; } } });
  }
  constructor(public renderer: THREE.WebGLRenderer, public scene: THREE.Scene, public camera: THREE.PerspectiveCamera, public data: WorldData) {}
  async build(skyUrl: string, opts: { ssao: boolean }) {
    patchGodotChunks();
    const env = this.data.env;
    const fc = env.fog_light_color as number[]; const fogCol = gcol(fc[0], fc[1], fc[2]).multiplyScalar(env.fog_light_energy ?? 1);
    this.scene.fog = new THREE.FogExp2(fogCol.getHex(THREE.LinearSRGBColorSpace), -(env.fog_density ?? 0.006));
    (this.scene.fog as THREE.FogExp2).color.copy(fogCol);
    this.scene.background = fogCol.clone(); // sky_affect 1 at z_far
    // ambient + reflections from the sky panorama
    const tex = await new THREE.TextureLoader().loadAsync(skyUrl);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(this.renderer); const rt = pm.fromEquirectangular(tex); pm.dispose();
    this.scene.environment = rt.texture;
    if (env.sky_material?.class === 'PanoramaSkyMaterial') {
      // Hyperdrive: background = panorama * background_energy, fogged by fog_sky_affect at infinity (baked, linear);
      // ambient = ambient_light_color * energy (COLOR source); reflections = panorama * energy_multiplier * ambient energy
      const sky = env.sky_material.energy_multiplier ?? 1, bg = (env.background_energy_multiplier ?? 1) * sky, fa = env.fog_sky_affect ?? 1;
      this.scene.background = bakeSkyBackground(tex, bg * (1 - fa), fogCol.clone().multiplyScalar(fa));
      this.scene.backgroundRotation.set(0, -Math.PI / 2, 0);
      this.scene.environmentIntensity = sky * (env.ambient_light_energy ?? 1);
      if (env.ambient_light_source === 2) {
        const ac = env.ambient_light_color as number[]; this.ambient = new THREE.AmbientLight(gcol(ac[0], ac[1], ac[2]), (env.ambient_light_energy ?? 1) * Math.PI);
        this.ambient.name = 'GD_AmbientColor'; this.scene.add(this.ambient); this.lights.push(this.ambient); this.noIblDiffuse = true;
      }
      tex.dispose();
    } else {
      tex.dispose();
      const p = env.sky_material?.params ?? { tint: [0.5, 0.5, 0.5], exposure: 1.45 };
      const skyGain = new THREE.Color().setRGB(p.tint?.[0] ?? 0.5, 0, 0, THREE.SRGBColorSpace).r * 2 * (p.exposure ?? 1.45); // dock_night_sky: COLOR = tex * tint(source_color, linearised) * 2 * exposure
      this.scene.environmentIntensity = (env.ambient_light_energy ?? 0.6) * skyGain;
    }
    // Godot sky u = atan(d.x, -d.z)/2PI + 0.5; three equirect u = atan(d.z, d.x)/2PI + 0.5 -> rotate -90 deg about Y
    this.scene.environmentRotation.set(0, -Math.PI / 2, 0);
    // lights
    for (const l of this.data.lights) {
      const c = gcol(l.light_color[0], l.light_color[1], l.light_color[2]); const e = (l.light_energy ?? 1) * Math.PI; const m = xfMatrix(l.xf);
      const pos = new THREE.Vector3().setFromMatrixPosition(m); const fwd = new THREE.Vector3(-m.elements[8], -m.elements[9], -m.elements[10]).normalize();
      let light: THREE.Light;
      if (l.class === 'DirectionalLight3D') {
        const d = new THREE.DirectionalLight(c, e); d.castShadow = !!l.shadow_enabled; this.sun = d; this.sunOffset.copy(fwd).multiplyScalar(-60);
        d.shadow.mapSize.set(4096, 4096); const s = d.shadow.camera as THREE.OrthographicCamera; s.left = -45; s.right = 45; s.top = 45; s.bottom = -45; s.near = 1; s.far = 160; d.shadow.bias = -0.0004; d.shadow.normalBias = 0.04;
        this.scene.add(d.target); light = d;
      } else if (l.class === 'OmniLight3D') { light = new THREE.PointLight(c, e, l.omni_range, l.omni_attenuation ?? 1); light.position.copy(pos); }
      else { const s = new THREE.SpotLight(c, e, l.spot_range, THREE.MathUtils.degToRad(l.spot_angle), 1, l.spot_attenuation ?? 1); s.position.copy(pos); s.target.position.copy(pos.clone().add(fwd)); this.scene.add(s.target); light = s; }
      light.name = 'GD_' + l.path; this.scene.add(light); this.lights.push(light);
    }
    // post
    const g = env;
    // Smoothing (Misty 1206 'characters look blocky, can see the lines'): the composer's default HDR target has NO multisampling, so the
    // canvas antialias:true never applied to the Godot-port levels. Render into a 4x MSAA half-float target (2x on LOW), then FXAA on the sRGB result.
    const db = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const msaaRt = new THREE.WebGLRenderTarget(Math.max(1, db.x), Math.max(1, db.y), { type: THREE.HalfFloatType, samples: opts.ssao ? 4 : 2 });
    this.composer = new EffectComposer(this.renderer, msaaRt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (opts.ssao && g.ssao_enabled) {
      this.gtao = new GTAOPass(this.scene, this.camera, 640, 360);
      this.gtao.updateGtaoMaterial({ radius: g.ssao_radius ?? 1, distanceExponent: 1, thickness: 1, scale: 1, samples: 12 });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.gtao.blendIntensity = 0.75; // Godot: intensity 2 / power 1.5 on ambient only (light_affect 0); GTAO darkens the whole pixel, so it is blended down
      this.composer.addPass(this.gtao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(640, 360), g.glow_intensity ?? 0.6, 0, g.glow_hdr_threshold ?? 1);
    const f = [1, 2, 3, 4, 5].map((i) => g[`glow_levels/${i}`] ?? 0);
    (this.bloom as any).compositeMaterial.uniforms.bloomFactors.value = f;
    this.composer.addPass(this.bloom);
    this.output = new ShaderPass(GODOT_OUTPUT); this.output.uniforms.exposure.value = g.tonemap_exposure ?? 1; this.output.uniforms.white.value = g.tonemap_white ?? 1;
    this.composer.addPass(this.output);
    this.fxaa = new ShaderPass(FXAAShader); this.fxaa.uniforms['resolution'].value.set(1 / Math.max(1, db.x), 1 / Math.max(1, db.y));
    this.composer.addPass(this.fxaa);
  }
  setSize(w: number, h: number, pr: number) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.bloom.resolution.set(w / 2, h / 2); this.fxaa?.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr)); }
  /** keep the single shadow cascade centred on the action (Godot: PSSM 4 splits over 100 m) */
  follow(target: THREE.Vector3) { if (!this.sun) return; this.sun.target.position.copy(target); this.sun.position.copy(target).add(this.sunOffset); }
  render(dt: number) {
    const prevTM = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping;
    this.output.uniforms.exposure.value = this.data.env.tonemap_exposure ?? 1;
    this.composer.render(dt);
    this.renderer.toneMapping = prevTM;
  }
  dispose() { this.composer.dispose(); this.gtao?.dispose(); (this.scene.environment as THREE.Texture | null)?.dispose(); }
}

/** linear(sky) * gain + add, back to an sRGB equirect (Godot fog_sky_affect mixes the fog colour into the sky at infinity) */
function bakeSkyBackground(tex: THREE.Texture, gain: number, add: THREE.Color) {
  const img = tex.image as HTMLImageElement | ImageBitmap; const w = img.width, h = img.height;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d')!; ctx.drawImage(img as any, 0, 0);
  const id = ctx.getImageData(0, 0, w, h); const px = id.data;
  const lut = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lut[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const enc = (l: number) => { l = Math.min(1, Math.max(0, l)); return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); };
  const ad = [add.r, add.g, add.b];
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) px[i + k] = enc(lut[px[i + k]] * gain + ad[k]);
  ctx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
