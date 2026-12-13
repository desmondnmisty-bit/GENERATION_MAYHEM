// Copyright Dark Logic Studios. Generation Mayhem.
// Oct 30 Dock Contracts additions (Misty 12-13), mirroring Godot scripts/match/dock_contracts_kit.gd: Vixen's SONIC SCREAM
// whirlwind (G / L3), the slingshot-ready aura, chaos-surge feedback when a daughter is hit, Misty's sound slots and the
// score / combo feed for DockContractsHUD. Also hosts the small FX helpers the ally signatures use (tracer, POW text,
// pulse ring, camera shake, hit-stop, ally callouts).

using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using GenerationMayhem.Combat;
using GenerationMayhem.Player;

namespace GenerationMayhem.Match
{
    [DefaultExecutionOrder(1000)]
    public class DockContractsKit : MonoBehaviour
    {
        public static DockContractsKit Instance { get; private set; }
        /// <summary>(title, sub, colour, seconds) — DockContractsHUD shows it under the title plate.</summary>
        public static event System.Action<string, string, Color, float> AllyCallout;

        const float WhirlModelLength = 13f, WhirlModelRadius = 3.4f;

        [Header("Refs")]
        public SkatePawnController vixen;
        public Health vixenHealth;
        public MomsChaosMeter chaos;
        public ShatterSlingshotStub stub;
        [Header("Sonic Scream")]
        public float screamCooldown = 1.5f, screamRange = 7.5f, screamHalfAngle = 0.62f, screamDamage = 16f, screamKnock = 14f, screamAimRange = 9f, screamAimAngle = 0.9f, screamSwatRadius = 7.5f, targetRadius = 0.5f;
        [Header("Whirlwind")]
        public float whirlSeconds = 0.95f, whirlHitWindow = 0.6f, whirlLength = 13f, whirlMaxLength = 20f, whirlPastDaughter = 7f, whirlDaughterAngle = 0.35f, whirlHalfWidth = 1.6f, whirlSpread = 0.16f;
        public float whirlDamage = 18f, whirlKnock = 16f, whirlPush = 34f, whirlSidePush = 14f, whirlUp = 3.5f, whirlStun = 1.6f;
        [Header("Aura")]
        public Color auraPink = new Color(1f, 0.12f, 0.81f), auraCyan = new Color(0.31f, 0.94f, 1f);
        public float auraFadeIn = 3f, auraFadeOut = 5f;
        [Header("Surge")] public float surgeShake = 0.09f;
        [Header("Score")] public int koPoints = 100, slingKoPoints = 50, splashKoPoints = 50; public float comboSeconds = 2.5f;

        public int Score { get; private set; }
        public int Kos, SlingKos, SplashKos, Combo, MaxCombo;
        public float ScreamCd { get; private set; }
        /// <summary>Enemy shots the SONIC SCREAM has destroyed this match.</summary>
        public int ShotsSwatted { get; private set; }
        public float AuraK { get; private set; }

        float _comboT, _auraT, _shakeStrength, _shakeUntil, _shakeTotal;
        Transform _aura, _pinkRing, _cyanRing; readonly List<Material> _auraMats = new List<Material>(); readonly List<ParticleSystem> _motes = new List<ParticleSystem>();
        Mesh _whirlMesh; Shader _whirlShader, _addShader; Vector3 _shakeApplied; Camera _shakeCam;
        readonly Dictionary<string, AudioClip> _clips = new Dictionary<string, AudioClip>(); readonly List<AudioSource> _voices = new List<AudioSource>(); int _nextVoice;
        class Whirl { public GameObject node; public Material mat; public Vector3 origin, dir; public float len, t; public HashSet<Health> hit = new HashSet<Health>(); }
        readonly List<Whirl> _whirls = new List<Whirl>();

        void Awake()
        {
            Instance = this;
            _whirlShader = Resources.Load<Shader>("DockContracts/DockContractsWhirlwind");
            _addShader = Resources.Load<Shader>("DockContracts/DockContractsAdditive");
            foreach (var n in new[] { "brianna_pow", "muzzle_whirlwind", "payton_gatling_loop", "punch_hit", "sling_snap" }) { var c = Resources.Load<AudioClip>("DockContracts/Audio/" + n); if (c != null) _clips[n] = c; }
            for (int i = 0; i < 12; i++) { var s = gameObject.AddComponent<AudioSource>(); s.playOnAwake = false; s.spatialBlend = 0f; _voices.Add(s); }
            BuildAura();
        }

        void Start()
        {
            if (vixen == null) vixen = FindFirstObjectByType<SkatePawnController>();
            if (vixen != null && vixenHealth == null) vixenHealth = vixen.GetComponent<Health>();
            if (chaos == null) chaos = MomsChaosMeter.Instance;
            if (stub == null) stub = FindFirstObjectByType<ShatterSlingshotStub>();
            if (stub != null) stub.onLaunchAccepted.AddListener(OnLaunchAccepted);
            var vc = vixen != null ? vixen.GetComponent<VixenCombat>() : null;
            if (vc != null) vc.AttackLanded += OnAttackLanded;
        }

        void OnEnable()
        {
            CombatEvents.Damaged += OnFighterDamaged; CombatEvents.Died += OnFighterDied;
            GenerationMayhem.Traversal.TraversalEvents.GruntOutOfMatch += OnOutOfMatch; MomsChaosMeter.Surge += OnChaosSurge;
        }
        void OnDisable()
        {
            CombatEvents.Damaged -= OnFighterDamaged; CombatEvents.Died -= OnFighterDied;
            GenerationMayhem.Traversal.TraversalEvents.GruntOutOfMatch -= OnOutOfMatch; MomsChaosMeter.Surge -= OnChaosSurge;
            if (stub != null) stub.onLaunchAccepted.RemoveListener(OnLaunchAccepted);
        }
        void OnDestroy() { if (Instance == this) Instance = null; }

        void Update()
        {
            float dt = Time.deltaTime;
            ScreamCd = Mathf.Max(0f, ScreamCd - dt);
            if (_comboT > 0f) { _comboT -= dt; if (_comboT <= 0f && Combo != 0) Combo = 0; }
            TickAura(dt); TickWhirls(dt);
            if (DockContractsInput.SonicScreamPressed()) TryScream();
        }

        void LateUpdate()
        {
            // additive camera shake on top of whatever the rig placed this frame
            var cam = Camera.main; if (cam == null) return;
            if (_shakeCam == cam && _shakeApplied != Vector3.zero && cam.transform.position == _lastShaken) cam.transform.position -= _shakeApplied;
            _shakeApplied = Vector3.zero; _shakeCam = cam;
            if (Time.time < _shakeUntil) { float k = (_shakeUntil - Time.time) / Mathf.Max(0.01f, _shakeTotal); _shakeApplied = cam.transform.rotation * (Vector3)(Random.insideUnitCircle * _shakeStrength * 0.35f * k); cam.transform.position += _shakeApplied; }
            _lastShaken = cam.transform.position;
        }
        Vector3 _lastShaken;

        public bool ScreamReady => ScreamCd <= 0f && CanAct();
        public bool SlingshotAuraOn => chaos != null && chaos.IsFull && !SlingPhase();
        bool SlingPhase() => stub != null && (stub.IsPlanting || stub.IsShatterWindowOpen);
        bool CanAct() => vixen != null && vixenHealth != null && vixenHealth.IsAlive && !MatchDirector.IsOver && !SlingPhase();

        static List<Health> Hostiles()
        {
            var o = new List<Health>();
            foreach (var h in Health.All) if (h != null && h.team != Team.Family && h.IsAlive && h.Identity != null) o.Add(h);
            return o;
        }
        static float Angle(Vector3 a, Vector3 b) => Vector3.Angle(CombatQuery.Flat(a), CombatQuery.Flat(b)) * Mathf.Deg2Rad;

        // ---------------- SONIC SCREAM ----------------
        public bool TryScream()
        {
            if (!ScreamReady) return false;
            ScreamCd = screamCooldown;
            Vector3 fwd = CombatQuery.Flat(vixen.transform.forward).normalized, origin = vixen.transform.position, dir = fwd; float best = screamAimRange;
            foreach (var h in Hostiles())
            {
                Vector3 to = CombatQuery.Flat(h.transform.position - origin); float d = to.magnitude;
                if (d < best && d > 0.01f && Angle(fwd, to) < screamAimAngle) { best = d; dir = to / d; }
            }
            foreach (var h in Hostiles())
            {
                Vector3 to = CombatQuery.Flat(h.transform.position - origin); float d = to.magnitude;
                if (d < screamRange + targetRadius && d > 0.01f && Angle(dir, to) < screamHalfAngle)
                {
                    var info = DamageInfo.Make(screamDamage, vixen.gameObject, "sonic_scream");
                    info.knockDir = to / d; info.knockForce = Mathf.Max(0f, screamKnock * (1f - d / 10f)); info.knockUp = 3f; info.stun = 0.9f;
                    h.TakeDamage(info);
                }
            }
            foreach (var p in Projectile.Live.ToArray())
            {
                if (p == null || !p.IsHostileShot()) continue;
                if (CombatQuery.Flat(p.transform.position - origin).magnitude < screamSwatRadius)
                {
                    PulseRing(p.transform.position, 0.3f, 1.6f, auraCyan, 0.3f);
                    Destroy(p.gameObject);
                    ShotsSwatted++;
                }
            }
            var anim = vixen.GetComponent<FighterAnimator>();
            if (anim != null && anim.Has("Slingshot_Release")) anim.Play("Slingshot_Release", 0.4f);
            PlaySlot("muzzle_whirlwind", 1f); Shake(0.2f, 0.2f);
            SpawnWhirl(origin, dir);
            return true;
        }

        void SpawnWhirl(Vector3 origin, Vector3 dir)
        {
            float length = whirlLength;
            foreach (var ally in FindObjectsByType<AllyAI>(FindObjectsSortMode.None))
            {
                if (ally.Hp == null || !ally.Hp.IsAlive) continue;
                Vector3 to = CombatQuery.Flat(ally.transform.position - origin); float d = to.magnitude;
                if (d > 1f && d < whirlLength && Angle(dir, to) < whirlDaughterAngle) { length = Mathf.Min(whirlMaxLength, d + whirlPastDaughter); Callout("LANE CLEAR", "SONIC SCREAM", auraCyan, 1f); break; }
            }
            var go = new GameObject("FX_Whirlwind"); go.layer = 2;
            go.AddComponent<MeshFilter>().sharedMesh = WhirlCone();
            var mr = go.AddComponent<MeshRenderer>(); var mat = new Material(_whirlShader); mr.sharedMaterial = mat; mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            go.transform.position = origin + Vector3.up; go.transform.rotation = Quaternion.LookRotation(dir); go.transform.localScale = new Vector3(0.7f, 0.7f, length / WhirlModelLength);
            Shake(0.35f, 0.3f);
            _whirls.Add(new Whirl { node = go, mat = mat, origin = origin, dir = dir, len = length });
        }

        void TickWhirls(float dt)
        {
            for (int i = _whirls.Count - 1; i >= 0; i--)
            {
                var w = _whirls[i]; w.t += dt; float t = w.t;
                if (t >= whirlSeconds || w.node == null) { if (w.node != null) Destroy(w.node); if (w.mat != null) Destroy(w.mat); _whirls.RemoveAt(i); continue; }
                float k = t / whirlSeconds, alpha = Mathf.Min(1f, t / 0.1f) * (1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.6f, 1f, k)));
                w.mat.SetFloat("_UT", t); w.mat.SetFloat("_UA", alpha);
                float sw = 0.7f + 0.5f * k; w.node.transform.localScale = new Vector3(sw, sw, w.len / WhirlModelLength);
                if (t > whirlHitWindow) continue;
                foreach (var h in Hostiles())
                {
                    Vector3 rel = CombatQuery.Flat(h.transform.position - w.origin); float along = Vector3.Dot(rel, w.dir);
                    if (along <= 0f || along >= w.len) continue;
                    Vector3 lat = rel - w.dir * along;
                    if (lat.magnitude >= whirlHalfWidth + along * whirlSpread + targetRadius || w.hit.Contains(h)) continue;
                    w.hit.Add(h);
                    Vector3 side = lat.sqrMagnitude > 0.0001f ? lat.normalized : Vector3.zero; float left = whirlHitWindow - t;
                    var info = DamageInfo.Make(whirlDamage, vixen.gameObject, "sonic_whirlwind");
                    info.knockDir = (w.dir * (whirlKnock + whirlPush * left) + side * whirlSidePush * left).normalized;
                    info.knockForce = whirlKnock + whirlPush * left * 0.5f; info.knockUp = whirlUp; info.stun = whirlStun;
                    h.TakeDamage(info);
                }
            }
        }

        /// <summary>Open cone, apex at the origin, axis +Z, radius 3.4 at 13 m (same local space as the Dock Contracts shader).</summary>
        Mesh WhirlCone()
        {
            if (_whirlMesh != null) return _whirlMesh;
            const int radial = 32, rings = 8; var v = new List<Vector3>(); var idx = new List<int>();
            for (int j = 0; j < rings; j++)
            {
                float z0 = WhirlModelLength * j / rings, z1 = WhirlModelLength * (j + 1) / rings, r0 = WhirlModelRadius * z0 / WhirlModelLength, r1 = WhirlModelRadius * z1 / WhirlModelLength;
                for (int i = 0; i < radial; i++)
                {
                    float a0 = Mathf.PI * 2f * i / radial, a1 = Mathf.PI * 2f * (i + 1) / radial;
                    var p00 = new Vector3(Mathf.Cos(a0) * r0, Mathf.Sin(a0) * r0, z0); var p01 = new Vector3(Mathf.Cos(a1) * r0, Mathf.Sin(a1) * r0, z0);
                    var p10 = new Vector3(Mathf.Cos(a0) * r1, Mathf.Sin(a0) * r1, z1); var p11 = new Vector3(Mathf.Cos(a1) * r1, Mathf.Sin(a1) * r1, z1);
                    foreach (var p in new[] { p00, p10, p11, p00, p11, p01 }) { idx.Add(v.Count); v.Add(p); }
                }
            }
            _whirlMesh = new Mesh { name = "DC_WhirlCone" }; _whirlMesh.SetVertices(v); _whirlMesh.SetTriangles(idx, 0); _whirlMesh.RecalculateBounds();
            return _whirlMesh;
        }

        // ---------------- slingshot-ready aura ----------------
        Material AuraMat(Color c) { var m = new Material(_addShader); m.SetColor("_Color", new Color(c.r, c.g, c.b, 0f)); _auraMats.Add(m); return m; }
        static Mesh Annulus(float inner, float outer)
        {
            const int seg = 48; var v = new List<Vector3>(); var idx = new List<int>();
            for (int i = 0; i < seg; i++)
            {
                float a0 = Mathf.PI * 2f * i / seg, a1 = Mathf.PI * 2f * (i + 1) / seg;
                var i0 = new Vector3(Mathf.Cos(a0) * inner, 0, Mathf.Sin(a0) * inner); var i1 = new Vector3(Mathf.Cos(a1) * inner, 0, Mathf.Sin(a1) * inner);
                var o0 = new Vector3(Mathf.Cos(a0) * outer, 0, Mathf.Sin(a0) * outer); var o1 = new Vector3(Mathf.Cos(a1) * outer, 0, Mathf.Sin(a1) * outer);
                foreach (var p in new[] { i0, o0, o1, i0, o1, i1 }) { idx.Add(v.Count); v.Add(p); }
            }
            var m = new Mesh(); m.SetVertices(v); m.SetTriangles(idx, 0); m.RecalculateBounds(); return m;
        }
        static Mesh OpenCylinder(float top, float bottom, float height, int seg)
        {
            var v = new List<Vector3>(); var idx = new List<int>();
            for (int i = 0; i < seg; i++)
            {
                float a0 = Mathf.PI * 2f * i / seg, a1 = Mathf.PI * 2f * (i + 1) / seg, h = height * 0.5f;
                var b0 = new Vector3(Mathf.Cos(a0) * bottom, -h, Mathf.Sin(a0) * bottom); var b1 = new Vector3(Mathf.Cos(a1) * bottom, -h, Mathf.Sin(a1) * bottom);
                var t0 = new Vector3(Mathf.Cos(a0) * top, h, Mathf.Sin(a0) * top); var t1 = new Vector3(Mathf.Cos(a1) * top, h, Mathf.Sin(a1) * top);
                foreach (var p in new[] { b0, t0, t1, b0, t1, b1 }) { idx.Add(v.Count); v.Add(p); }
            }
            var m = new Mesh(); m.SetVertices(v); m.SetTriangles(idx, 0); m.RecalculateBounds(); return m;
        }
        Transform Piece(Mesh mesh, Material m, float y, string n)
        {
            var go = new GameObject(n); go.layer = 2; go.transform.SetParent(_aura, false); go.transform.localPosition = new Vector3(0, y, 0);
            go.AddComponent<MeshFilter>().sharedMesh = mesh; var mr = go.AddComponent<MeshRenderer>(); mr.sharedMaterial = m; mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return go.transform;
        }
        /// <summary>CPUParticles3D twin: 24 motes, lifetime 1.2, ring r 0.6..0.9 (height 0.1), 1.2..2 m/s up, spread 12 deg, 0.07 m quads x 0.7..1.3.</summary>
        void Motes(Color c)
        {
            var go = new GameObject("Motes"); go.transform.SetParent(_aura, false); go.transform.localRotation = Quaternion.Euler(-90f, 0f, 0f);
            var ps = go.AddComponent<ParticleSystem>(); ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main; main.loop = true; main.startLifetime = 1.2f; main.startSpeed = new ParticleSystem.MinMaxCurve(1.2f, 2f); main.startSize = new ParticleSystem.MinMaxCurve(0.07f * 0.7f, 0.07f * 1.3f);
            main.startColor = new Color(c.r, c.g, c.b, 0.8f); main.maxParticles = 24; main.simulationSpace = ParticleSystemSimulationSpace.Local; main.gravityModifier = 0f; main.playOnAwake = false;
            var em = ps.emission; em.rateOverTime = 24f / 1.2f;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Donut; sh.radius = 0.75f; sh.donutRadius = 0.15f; sh.angle = 12f; sh.arc = 360f;
            var r = go.GetComponent<ParticleSystemRenderer>(); var m = new Material(_addShader); m.SetColor("_Color", Color.white); r.sharedMaterial = m; r.renderMode = ParticleSystemRenderMode.Billboard;
            _motes.Add(ps);
        }
        void BuildAura()
        {
            _aura = new GameObject("SlingshotAura").transform; _aura.SetParent(transform, false); _aura.gameObject.SetActive(false);
            _pinkRing = Piece(Annulus(0.75f, 1.05f), AuraMat(auraPink), 0.05f, "PinkRing");
            _cyanRing = Piece(Annulus(1.15f, 1.25f), AuraMat(auraCyan), 0.06f, "CyanRing");
            Piece(OpenCylinder(0.85f, 0.95f, 2.4f, 32), AuraMat(auraPink), 1.2f, "Column");
            Motes(auraPink); Motes(auraCyan);
        }
        void SetA(int i, float a) { var c = _auraMats[i].GetColor("_Color"); c.a = a; _auraMats[i].SetColor("_Color", c); }
        void TickAura(float dt)
        {
            bool on = SlingshotAuraOn && vixen != null;
            AuraK = Mathf.MoveTowards(AuraK, on ? 1f : 0f, dt * (on ? auraFadeIn : auraFadeOut));
            bool vis = AuraK > 0.001f; if (_aura.gameObject.activeSelf != vis) _aura.gameObject.SetActive(vis);
            foreach (var p in _motes) { bool e = AuraK > 0.05f; if (e && !p.isEmitting) p.Play(); else if (!e && p.isEmitting) p.Stop(false, ParticleSystemStopBehavior.StopEmitting); }
            if (!vis) return;
            _auraT += dt; _aura.position = vixen.transform.position;
            float pulse = Mathf.Sin(_auraT * 9f) * 0.5f + 0.5f;
            SetA(0, AuraK * (0.55f + 0.4f * pulse)); SetA(1, AuraK * (0.35f + 0.4f * (1f - pulse))); SetA(2, AuraK * 0.16f * (0.6f + 0.4f * pulse));
            // Godot rotation.y is counter-clockwise from above; Unity's Euler y is clockwise
            _pinkRing.localRotation = Quaternion.Euler(0f, -_auraT * 1.6f * Mathf.Rad2Deg, 0f); _cyanRing.localRotation = Quaternion.Euler(0f, _auraT * 1.1f * Mathf.Rad2Deg, 0f);
        }

        // ---------------- surge / sounds / score ----------------
        void OnChaosSurge(float amount, Transform who)
        {
            Shake(surgeShake, 0.12f);
            if (who != null) PulseRing(who.position + Vector3.up * 0.1f, 0.5f, 3.2f, auraPink, 0.45f);
        }
        void OnLaunchAccepted() => PlaySlot("sling_snap", 1f);
        void OnAttackLanded(string attackName, int hits) { if (hits > 0) PlaySlot("punch_hit", 0.8f); }
        void OnFighterDamaged(Health h, DamageInfo info, float applied)
        {
            if (applied <= 0f) return;
            if (h == vixenHealth) { if (Combo != 0) Combo = 0; return; }
            if (h.team == Team.Family || info.source == null) return;
            Combo++; _comboT = comboSeconds; MaxCombo = Mathf.Max(MaxCombo, Combo);
            if (h.Current <= 0f && info.kind != null && info.kind.Contains("sling")) { SlingKos++; Rescore(); }
        }
        void OnFighterDied(Health h) { if (h.team != Team.Family) { Kos++; Rescore(); } }
        void OnOutOfMatch(GameObject g) { SplashKos++; Rescore(); }
        void Rescore() => Score = Kos * koPoints + SlingKos * slingKoPoints + SplashKos * splashKoPoints;

        // ---------------- static helpers (ally signatures) ----------------
        public static void Callout(string title, string sub, Color c, float seconds) => AllyCallout?.Invoke(title, sub, c, seconds);
        public static void Shake(float strength, float seconds)
        {
            var k = Instance; if (k == null) return;
            if (Time.time >= k._shakeUntil || strength >= k._shakeStrength) { k._shakeStrength = strength; k._shakeTotal = seconds; k._shakeUntil = Time.time + seconds; }
        }
        public static void HitStop(float seconds) { if (Instance != null) Instance.StartCoroutine(Instance.HitStopRoutine(seconds)); }
        IEnumerator HitStopRoutine(float seconds)
        {
            if (Time.timeScale <= 0f) yield break;
            float was = Time.timeScale; Time.timeScale = 0.05f;
            yield return new WaitForSecondsRealtime(seconds);
            if (Time.timeScale > 0f) Time.timeScale = was;
        }
        public static void PlaySlot(string slot, float volume, float pitch = 1f) { if (Instance != null) Instance.Play(slot, volume, pitch, -1f); }
        public static void PlaySlotLoop(string slot, float seconds, float volume) { if (Instance != null) Instance.Play(slot, volume, 1f, seconds); }
        void Play(string slot, float volume, float pitch, float loopSeconds)
        {
            // payton_gatling_spinup never shipped; Godot falls back to the restored gatling clip, which this Unity build doesn't carry
            if (!_clips.TryGetValue(slot, out var clip)) return;
            var v = _voices[_nextVoice]; _nextVoice = (_nextVoice + 1) % _voices.Count;
            v.clip = clip; v.pitch = pitch; v.volume = Mathf.Clamp01(volume * 0.9f); v.loop = loopSeconds > 0f; v.Play();
            if (loopSeconds > 0f) StartCoroutine(StopAfter(v, clip, loopSeconds));
        }
        IEnumerator StopAfter(AudioSource v, AudioClip clip, float seconds) { yield return new WaitForSeconds(seconds); if (v.clip == clip) { v.Stop(); v.loop = false; } }

        public static void Tracer(Vector3 a, Vector3 b, Color c, float seconds)
        {
            var lr = FxUtil.Line(null, c, 0.05f); lr.SetPosition(0, a); lr.SetPosition(1, b); lr.enabled = true; Destroy(lr.gameObject, seconds);
        }
        public static void PulseRing(Vector3 at, float from, float to, Color c, float seconds)
        {
            if (Instance == null) return;
            var go = FxUtil.Ring(at, from, c, 0f); Instance.StartCoroutine(Instance.Pulse(go.transform, at, from, to, seconds));
        }
        IEnumerator Pulse(Transform t, Vector3 at, float from, float to, float seconds)
        {
            float e = 0f;
            while (t != null && e < seconds) { e += Time.deltaTime; float u = Mathf.Clamp01(e / seconds), k = 1f - Mathf.Pow(1f - u, 3f), d = Mathf.Lerp(from, to, k); t.localScale = new Vector3(d, 0.01f, d); yield return null; }
            if (t != null) Destroy(t.gameObject);
        }
        /// <summary>Floating billboard word that rises 0.9 m and fades after 40% of its life (Godot FxUtil.text3d, pixel_size 0.004).</summary>
        public static void Text3D(Vector3 at, string text, Color c, float seconds, int fontSize)
        {
            if (Instance == null) return;
            var go = new GameObject("FX_Text"); var tm = go.AddComponent<TextMesh>();
            tm.text = text; tm.color = c; tm.fontSize = fontSize; tm.characterSize = 0.04f; // TextMesh glyph height ~ fontSize * characterSize / 10 m: 72 px -> 0.288 m like Godot pixel_size 0.004 tm.anchor = TextAnchor.MiddleCenter; tm.fontStyle = FontStyle.Bold;
            tm.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); go.GetComponent<MeshRenderer>().sharedMaterial = tm.font.material;
            go.transform.position = at; Instance.StartCoroutine(Instance.RiseFade(go, tm, at, c, seconds));
        }
        IEnumerator RiseFade(GameObject go, TextMesh tm, Vector3 at, Color c, float seconds)
        {
            float e = 0f;
            while (go != null && e < seconds * 1.4f)
            {
                e += Time.deltaTime; float u = Mathf.Clamp01(e / seconds);
                go.transform.position = at + Vector3.up * 0.9f * (1f - (1f - u) * (1f - u));
                var cam = Camera.main; if (cam != null) go.transform.rotation = cam.transform.rotation;
                tm.color = new Color(c.r, c.g, c.b, e < seconds * 0.4f ? 1f : 1f - Mathf.Clamp01((e - seconds * 0.4f) / seconds));
                yield return null;
            }
            if (go != null) Destroy(go);
        }
    }
}
