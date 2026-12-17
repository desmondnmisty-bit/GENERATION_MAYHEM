// Copyright Dark Logic Studios. Generation Mayhem.
// AI family fighters for this match: Kailee (Slingshot partner, Check-revive, breaks Viper-Lock, Blue Blaze Blitz),
// Brianna (thermal bolts, Overwatch Lock) and Payton (shoulder cannons, Afterburn Volley). Payton sits this match out.

using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using GenerationMayhem.Combat;
using GenerationMayhem.Traversal;

namespace GenerationMayhem.Match
{
    public enum AllyRole { Kailee, Brianna, Payton }

    [RequireComponent(typeof(Health))]
    public class AllyAI : MonoBehaviour
    {
        public AllyRole role = AllyRole.Kailee;
        public Transform leader;
        public Vector3 followOffset = new Vector3(-2f, 0f, -2f);
        public float speed = 10f;
        public float engageRadius = 14f;

        [Header("Basic attack")]
        public float range = 1.8f;
        public float damage = 14f;
        public float cooldown = 0.8f;

        [Header("Finishers (pay Kinetic Synergy)")]
        public float finisherCooldown = 14f;
        public float blitzCost = 35f, overwatchCost = 30f, volleyCost = 40f;

        public bool Scripted { get; set; }   // Slingshot flight etc.
        public Health Hp { get; private set; }
        public string Status { get; private set; } = "";

        NavMeshAgent _agent;
        KnockbackBody _kb;
        FighterAnimator _anim;
        ShatterSlingshotStub _stub;
        Health _leaderHp;
        float _nextAttack, _nextFinisher, _nextPath, _reviveTimer, _breakTimer;
        bool _busy;
        int _combo;

        bool AgentReady => _agent != null && _agent.enabled && _agent.isOnNavMesh;
        SlitherBoss Boss => SlitherBoss.Instance;

        void Awake()
        {
            Hp = GetComponent<Health>();
            _agent = GetComponent<NavMeshAgent>();
            _kb = GetComponent<KnockbackBody>();
            _anim = GetComponent<FighterAnimator>();
        }

        void Start()
        {
            _stub = FindFirstObjectByType<ShatterSlingshotStub>();
            if (leader != null) _leaderHp = leader.GetComponent<Health>();
            if (role == AllyRole.Kailee && _stub != null) _stub.onShatterWindowOpen.AddListener(OnShatterWindowOpen);
            _nextFinisher = Time.time + 12f;
            _nextSignature = Time.time + (role == AllyRole.Payton ? areaClearFirstDelay : chestBusterFirstDelay);
            switch (role)
            {
                case AllyRole.Kailee: range = 1.8f; damage = 14f; cooldown = 0.75f; break;      // flaming wrist-blade
                case AllyRole.Brianna: range = 11f; damage = 12f; cooldown = 1.1f; break;       // thermal coil bolts
                case AllyRole.Payton: range = 12f; damage = 15f; cooldown = 1.6f; break;       // shoulder cannon shells
            }
        }

        void OnDestroy() { if (_stub != null) _stub.onShatterWindowOpen.RemoveListener(OnShatterWindowOpen); }

        // Solo: the AI partner accepts the tether (boss spec §6).
        void OnShatterWindowOpen()
        {
            if (!Hp.IsAlive || _kb != null && _kb.Pinned || leader == null) return;
            if ((leader.position - transform.position).sqrMagnitude > 30f * 30f) return;
            _stub.TryAcceptLaunch(gameObject);
        }

        void Update()
        {
            Status = "";
            if (Scripted || MatchDirector.IsOver) { if (MatchDirector.IsOver) Stop(); return; }
            if (!Hp.IsAlive) { Status = "DOWN"; Stop(); return; }
            if (_busy || _kb != null && (_kb.InKnockback || _kb.IsStunned) || !AgentReady) return;
            _agent.speed = speed * MistCloud.SlowFactorAt(transform.position, true);

            if (role == AllyRole.Kailee && KaileeDuties()) return;
            if (TrySignature()) return;
            if (TryFinisher()) return;

            var target = PickTarget();
            if (target != null) { Engage(target); return; }
            Follow();
        }

        // ---------------- Kailee: break Viper-Lock, Check-revive ----------------
        bool KaileeDuties()
        {
            var boss = Boss;
            if (boss != null && boss.LockVictim != null && boss.LockVictim != Hp)
            {
                Status = "BREAKING THE LOCK";
                float d = Flat(boss.transform.position);
                if (d > 2.8f) { _breakTimer = 0f; MoveTo(boss.transform.position); return true; }
                Stop(); Face(boss.transform.position);
                _breakTimer += Time.deltaTime;
                if (_breakTimer >= 0.6f) { _breakTimer = 0f; if (_anim != null) _anim.Play("Check_R", 0.5f); boss.BreakLock(gameObject); }
                return true;
            }
            foreach (var h in Health.All)
            {
                if (h == null || h == Hp || h.team != Team.Family || !h.IsDown || Flat(h.transform.position) > 20f) continue;
                Status = "REVIVING";
                if (Flat(h.transform.position) > 1.8f) { _reviveTimer = 0f; MoveTo(h.transform.position); return true; }
                Stop();
                _reviveTimer += Time.deltaTime;
                if (_reviveTimer >= 1.2f)
                {
                    _reviveTimer = 0f;
                    if (_anim != null) _anim.Play("Check_L", 0.5f);
                    h.Revive(0.5f);
                    MatchDirector.Say("Kailee", "Up, up, we're not done.");
                }
                return true;
            }
            return false;
        }

        // ---------------- Targeting / basic attacks ----------------
        Health PickTarget()
        {
            Vector3 anchor = leader != null ? leader.position : transform.position;
            var boss = Boss;
            if (boss != null && boss.Health.IsAlive && boss.WindowOpen && Flat(boss.transform.position) < 20f) return boss.Health;
            Health best = null; float bestD = engageRadius * engageRadius;
            foreach (var h in Health.All)
            {
                if (h == null || h.team == Team.Family || !h.IsAlive || h.Identity == null) continue;
                if (boss != null && h == boss.Health && boss.OnGantry && role == AllyRole.Kailee) continue; // can't reach him up there
                float d = (h.transform.position - anchor).sqrMagnitude;
                if (d < bestD) { bestD = d; best = h; }
            }
            return best;
        }

        void Engage(Health target)
        {
            float d = Flat(target.transform.position);
            bool ranged = role != AllyRole.Kailee;
            if (d > range * 0.9f) { MoveTo(target.transform.position); return; }
            if (ranged && d < range * 0.35f) { MoveTo(transform.position - (target.transform.position - transform.position).normalized * 4f); return; }
            Stop(); Face(target.transform.position);
            if (Time.time < _nextAttack) return;
            _nextAttack = Time.time + cooldown;
            if (role == AllyRole.Kailee)
            {
                _combo = (_combo + 1) % 3;
                if (_anim != null) _anim.Play(_combo == 2 ? "Attack_Kick_L" : (_combo == 1 ? "Attack_Punch_R" : "Attack_Punch_L"), 0.4f);
                var info = DamageInfo.Make(_combo == 2 ? damage * 1.6f : damage, gameObject, "kailee_blade");
                info.knockDir = transform.forward; info.knockForce = _combo == 2 ? 6f : 2f; info.stun = 0.3f; info.shove = _combo == 2;
                if (CombatQuery.Strike(Team.Family, transform.position + Vector3.up + transform.forward * 1.1f, 1.1f, info) > 0 && _stub != null) _stub.ContributeSynergy(2f);
            }
            else
            {
                Color c = role == AllyRole.Brianna ? new Color(1f, 0.5f, 0.1f) : new Color(1f, 0.85f, 0.1f);
                float apex = role == AllyRole.Payton ? 1.5f : 0f;
                float aoe = role == AllyRole.Payton ? 1.5f : 0.8f;
                var tgt = target;
                if (_anim != null) _anim.Play("Attack_Punch_R", 0.4f);
                Projectile.Fire(transform.position + Vector3.up * 1.6f, tgt.transform.position + Vector3.up, tgt.transform, 26f, apex, c, 0.3f, p =>
                {
                    var info = new DamageInfo { amount = damage, source = gameObject, kind = role == AllyRole.Brianna ? "thermal_bolt" : "cannon_shell", origin = transform.position, knockForce = 1.5f, stun = 0.15f };
                    if (CombatQuery.Strike(Team.Family, p, aoe, info) > 0 && _stub != null) _stub.ContributeSynergy(1.5f);
                });
            }
        }

        void Follow()
        {
            if (leader == null) return;
            Vector3 slot = leader.position + leader.rotation * followOffset;
            if (Flat(slot) > 1.5f) MoveTo(slot); else Stop();
        }

        // ---------------- Finishers ----------------
        bool TryFinisher()
        {
            if (Time.time < _nextFinisher || _stub == null) return false;
            var boss = Boss;
            bool bossNearWindow = boss != null && boss.Health.IsAlive && boss.WindowOpen && Flat(boss.transform.position) < 12f;
            switch (role)
            {
                case AllyRole.Kailee:
                    if ((CombatQuery.CountEnemies(Team.Family, transform.position, 8f) >= 2 || bossNearWindow) && _stub.TrySpendSynergy(blitzCost))
                    { StartCoroutine(BlueBlazeBlitz()); return true; }
                    break;
                case AllyRole.Brianna:
                    if ((CombatQuery.CountEnemies(Team.Family, transform.position, 16f) >= 2 || bossNearWindow) && _stub.TrySpendSynergy(overwatchCost))
                    { OverwatchLock(); return true; }
                    break;
                case AllyRole.Payton:
                    bool wallNear = false;
                    foreach (var w in MistWall.All) if (w != null && Flat(w.transform.position) < 14f) { wallNear = true; break; }
                    if ((CombatQuery.CountEnemies(Team.Family, transform.position, 16f) >= 2 || bossNearWindow || wallNear) && _stub.TrySpendSynergy(volleyCost))
                    { StartCoroutine(AfterburnVolley()); return true; }
                    break;
            }
            return false;
        }

        /// <summary>Kailee: dash through a Viper line. On Slither the final X-slash shoves him ~3 m along the dash line.</summary>
        IEnumerator BlueBlazeBlitz()
        {
            _busy = true; _nextFinisher = Time.time + finisherCooldown;
            MatchDirector.Say("Kailee", "BLUE BLAZE BLITZ!");
            var t0 = PickTarget();
            Vector3 dir = t0 != null ? CombatQuery.Flat(t0.transform.position - transform.position).normalized : transform.forward;
            if (dir.sqrMagnitude < 0.01f) dir = transform.forward;
            transform.rotation = Quaternion.LookRotation(dir);
            Stop();
            var hit = new HashSet<Health>();
            float t = 0f, dur = 0.35f;
            var trailFrom = transform.position;
            while (t < dur)
            {
                t += Time.deltaTime;
                if (AgentReady) _agent.Move(dir * (9f / dur) * Time.deltaTime);
                foreach (var h in Health.All.ToArray())
                {
                    if (h == null || h.team == Team.Family || !h.IsAlive || hit.Contains(h)) continue;
                    if ((h.transform.position - transform.position).sqrMagnitude > 1.8f * 1.8f) continue;
                    hit.Add(h);
                    bool isBoss = Boss != null && h == Boss.Health;
                    var d = new DamageInfo
                    {
                        amount = isBoss ? h.maxHP * (Boss.WindowOpen ? 0.08f : 0.03f) : 40f,
                        source = gameObject, kind = "blue_blaze_blitz", origin = transform.position,
                        knockDir = dir, knockForce = isBoss ? 7f : 9f, knockUp = 1f, stun = 0.5f, shove = true, aiFinisher = true
                    };
                    h.TakeDamage(d);
                }
                yield return null;
            }
            FxUtil.Strip(trailFrom, transform.position, 0.8f, new Color(0.2f, 0.5f, 1f), 1.5f);
            yield return new WaitForSeconds(0.3f);
            _busy = false;
        }

        /// <summary>Brianna: heat-tag up to 5 targets. A heated target takes ×1.5.</summary>
        void OverwatchLock()
        {
            _nextFinisher = Time.time + finisherCooldown;
            MatchDirector.Say("Brianna", "Five tagged. Overwatch Lock, now!");
            var list = new List<Health>();
            foreach (var h in Health.All) if (h != null && h.team != Team.Family && h.IsAlive && h.Identity != null && Flat(h.transform.position) < 18f) list.Add(h);
            list.Sort((a, b) => Flat(a.transform.position).CompareTo(Flat(b.transform.position)));
            bool bossTagged = false;
            for (int i = 0; i < Mathf.Min(5, list.Count); i++)
            {
                var h = list[i];
                h.HeatedUntil = Time.time + 8f;
                FxUtil.Sphere(h.transform.position + Vector3.up * 2.6f, 0.35f, new Color(1f, 0.4f, 0f), 8f, 3f).transform.SetParent(h.transform, true);
                h.TakeDamage(new DamageInfo { amount = 25f, source = gameObject, kind = "overwatch_lock", origin = transform.position, stun = 0.3f, aiFinisher = true });
                if (Boss != null && h == Boss.Health) bossTagged = true;
            }
            if (bossTagged) MatchDirector.Say("Brianna", "He's running hot. Hit him!");
        }

        /// <summary>Payton: 4-tube barrage. Shreds lanes, bursts mist walls, recoil push can shove Slither (Toxic Slip setup).</summary>
        IEnumerator AfterburnVolley()
        {
            _busy = true; _nextFinisher = Time.time + finisherCooldown;
            Stop();
            MatchDirector.Say("Payton", "All four tubes hot. AFTERBURN VOLLEY!");
            var targets = new List<Transform>();
            foreach (var w in MistWall.All) if (w != null && Flat(w.transform.position) < 16f) { targets.Add(w.transform); break; }
            foreach (var h in Health.All)
                if (h != null && h.team != Team.Family && h.IsAlive && h.Identity != null && Flat(h.transform.position) < 18f && targets.Count < 4) targets.Add(h.transform);
            if (targets.Count == 0) { _busy = false; yield break; }
            bool burst = false;
            for (int i = 0; i < 4; i++)
            {
                var tgt = targets[i % targets.Count];
                if (tgt == null) continue;
                Face(tgt.position);
                Vector3 from = transform.position + Vector3.up * 2f + transform.right * (i % 2 == 0 ? -0.4f : 0.4f);
                Projectile.Fire(from, tgt.position, tgt, 24f, 2f, new Color(1f, 0.85f, 0.1f), 0.4f, p =>
                {
                    FxUtil.Sphere(p, 2.5f, new Color(1f, 0.6f, 0.1f, 0.5f), 0.3f, 2f, true);
                    foreach (var h in Health.All.ToArray())
                    {
                        if (h == null || h.team == Team.Family || !h.IsAlive || (h.transform.position - p).sqrMagnitude > 2.8f * 2.8f) continue;
                        bool isBoss = Boss != null && h == Boss.Health;
                        bool isWall = h.GetComponent<MistWall>() != null;
                        var d = new DamageInfo
                        {
                            amount = isBoss ? h.maxHP * 0.0125f : (isWall ? 50f : 35f),
                            source = gameObject, kind = "afterburn_volley", origin = transform.position,
                            knockDir = CombatQuery.Flat(p - transform.position), knockForce = isBoss ? 5f : 6f, knockUp = 1f,
                            stun = 0.3f, shove = true, aiFinisher = true
                        };
                        if (h.TakeDamage(d) > 0f && isWall && !h.IsAlive) burst = true;
                    }
                });
                yield return new WaitForSeconds(0.15f);
            }
            yield return new WaitForSeconds(0.8f);
            if (burst) MatchDirector.Say("Payton", "Fog's gone. You're welcome.");
            _busy = false;
        }


        // ---------------- Dock Contracts signatures (Oct 30 build, Misty 12-13; mirrors Godot ally_ai.gd) ----------------
        [Header("Dock Contracts Signature")]
        public bool signatureEnabled = true;
        [Tooltip("The ally only fires a signature while she is this close to Vixen.")] public float signatureLeash = 22f;
        public Color paytonColor = new Color(0.604f, 0.298f, 1f), paytonTextColor = new Color(0.753f, 0.545f, 1f);
        public Color briannaColor = new Color(0.122f, 0.82f, 0.541f), briannaTextColor = new Color(0.176f, 1f, 0.62f);
        [Header("Payton AREA CLEAR")]
        public float areaClearFirstDelay = 5f, areaClearCooldown = 11f, areaClearCooldownJitter = 3f, areaClearTriggerRange = 15f, areaClearSpinSeconds = 0.55f, areaClearFireSeconds = 3.2f;
        public int areaClearRounds = 400;
        public float areaClearRoundDamage = 2.5f, areaClearSweep = 0.5f, areaClearSweepRate = 2.3f, areaClearPulseSeconds = 0.4f, areaClearPulseDamage = 6f, areaClearPulseRange = 16f, areaClearPulseDot = 0.75f;
        public float areaClearBoomDamage = 14f, areaClearBoomRadius = 6f, areaClearBoomAhead = 6f;
        [Header("Brianna CHEST BUSTER")]
        public float chestBusterFirstDelay = 4f, chestBusterCooldown = 10f, chestBusterCooldownJitter = 3f, chestBusterTriggerRange = 7f, chestBusterRideSpeed = 15f, chestBusterRideMax = 1.6f;
        public float chestBusterContact = 1.7f, chestBusterContactDamage = 8f, chestBusterOverSeconds = 0.35f, chestBusterPowInterval = 0.3f, chestBusterPowDamage = 12f, chestBusterFinalPowDamage = 24f;
        public float chestBusterSmirkSeconds = 0.75f, chestBusterAwaySeconds = 0.8f, chestBusterAwaySpeed = 11f;
        float _nextSignature;

        static float YawOf(Vector3 d) => Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg;
        float Yaw { get => transform.eulerAngles.y; set => transform.rotation = Quaternion.Euler(0f, value, 0f); }
        void AgentMove(Vector3 delta) { if (AgentReady) _agent.Move(delta); }

        bool TrySignature()
        {
            if (!signatureEnabled || role == AllyRole.Kailee || Time.time < _nextSignature || leader == null) return false;
            if (Flat(leader.position) > signatureLeash) return false;
            var target = PickTarget();
            if (target == null) return false;
            float d = Flat(target.transform.position);
            if (role == AllyRole.Payton) { if (d >= areaClearTriggerRange) return false; StartCoroutine(AreaClear(target)); }
            else { if (d >= chestBusterTriggerRange) return false; StartCoroutine(ChestBuster(target)); }
            return true;
        }

        List<Health> HostileFighters()
        {
            var o = new List<Health>();
            foreach (var h in Health.All) if (h != null && h.team != Team.Family && h.IsAlive && h.Identity != null) o.Add(h);
            return o;
        }

        float SigHit(Health h, float amount, string kind, Vector3 dir, float force, float up, float stun)
        {
            var d = DamageInfo.Make(amount, gameObject, kind);
            d.knockDir = CombatQuery.Flat(dir).normalized; d.knockForce = force; d.knockUp = up; d.stun = stun; d.aiFinisher = true;
            return h.TakeDamage(d);
        }

        /// <summary>Payton: skate up beside Mom, spin the four shoulder Gatlings for 0.55 s, then sweep 400 rounds over 3.2 s.</summary>
        IEnumerator AreaClear(Health first)
        {
            _busy = true; _nextSignature = Time.time + areaClearCooldown + Random.value * areaClearCooldownJitter; Stop();
            DockContractsKit.Callout("PAYTON — AREA CLEAR", "4 SHOULDER GATLINGS · 400 ROUNDS", paytonTextColor, 1.4f);
            DockContractsKit.Shake(0.3f, 0.3f);
            DockContractsKit.PulseRing(transform.position + Vector3.up * 0.05f, 0.8f, 12f, paytonColor, 0.6f);
            DockContractsKit.PlaySlot("payton_gatling_spinup", 0.8f);
            float side = Mathf.Abs(followOffset.x) > 0.01f ? Mathf.Sign(followOffset.x) : 1f;
            var tgt = first; float baseYaw = YawOf(CombatQuery.Flat(tgt.transform.position - transform.position));
            float total = areaClearSpinSeconds + areaClearFireSeconds, t = 0f, pulse = 0f, nextCount = 0f; int fired = 0, booms = 0; bool firing = false;
            while (t < total && isActiveAndEnabled && Hp.IsAlive)
            {
                float dt = Time.deltaTime; t += dt;
                if (tgt == null || !tgt.IsAlive) tgt = CombatQuery.NearestEnemy(Team.Family, transform.position, 18f);
                if (tgt != null) baseYaw = Mathf.LerpAngle(baseYaw, YawOf(CombatQuery.Flat(tgt.transform.position - transform.position)), Mathf.Min(1f, dt * 2f));
                float el = t - areaClearSpinSeconds;
                if (el < 0f)
                {
                    Vector3 lf = CombatQuery.Flat(leader.forward).normalized, lr = new Vector3(lf.z, 0f, -lf.x);
                    Vector3 goal = leader.position + lf * 2.6f + lr * side * 3.4f * 0.85f;
                    Vector3 toGoal = CombatQuery.Flat(goal - transform.position); float gd = toGoal.magnitude;
                    if (gd > 0.4f) AgentMove(toGoal / gd * Mathf.Min(16f, gd * 4f) * dt);
                    Yaw = Mathf.LerpAngle(Yaw, baseYaw, Mathf.Min(1f, dt * 14f));
                    yield return null; continue;
                }
                if (!firing)
                {
                    firing = true; DockContractsKit.PlaySlotLoop("payton_gatling_loop", areaClearFireSeconds, 0.9f);
                    if (_anim != null && _anim.Has("Gatling_AreaClear")) _anim.Play("Gatling_AreaClear", areaClearFireSeconds);
                }
                Yaw = Mathf.LerpAngle(Yaw, baseYaw + Mathf.Sin(el * areaClearSweepRate) * areaClearSweep * Mathf.Rad2Deg, Mathf.Min(1f, dt * 14f));
                Vector3 dir = transform.forward, right = transform.right;
                int want = Mathf.Min(areaClearRounds, Mathf.FloorToInt(el / areaClearFireSeconds * areaClearRounds));
                while (fired < want)
                {
                    fired++; int gun = fired % 4; float gunSide = gun < 2 ? -1f : 1f, gunUp = gun % 2 == 0 ? 2.05f : 1.75f;
                    Vector3 from = transform.position + Vector3.up * gunUp + right * gunSide * 0.45f + dir * 0.3f;
                    Vector3 shot = Quaternion.AngleAxis(Random.Range(-0.07f, 0.07f) * Mathf.Rad2Deg, Vector3.up) * dir;
                    if (fired % 3 == 0) GatlingRound(from, shot);
                    if (fired % 2 == 0) DockContractsKit.Tracer(from, from + shot * Random.Range(14f, 22f), new Color(1f, 0.85f, 0.3f), 0.06f);
                    if (fired % 4 == 0) FxUtil.Sphere(transform.position + shot * Random.Range(6f, 15f) + Vector3.up * 0.1f, 0.35f, new Color(0.75f, 0.7f, 0.62f, 0.6f), 0.25f, 0f, true);
                }
                if (t >= nextCount) { nextCount = t + 0.1f; DockContractsKit.Callout((areaClearRounds - fired) + " ROUNDS", "PAYTON · AREA CLEAR", paytonTextColor, 0.6f); }
                pulse += dt;
                if (pulse >= areaClearPulseSeconds)
                {
                    pulse -= areaClearPulseSeconds; DockContractsKit.Shake(0.12f, 0.12f);
                    foreach (var h in HostileFighters())
                    {
                        Vector3 to = CombatQuery.Flat(h.transform.position - transform.position); float dist = to.magnitude;
                        if (dist < areaClearPulseRange && dist > 0.01f && Vector3.Dot(to, dir) / dist > areaClearPulseDot) SigHit(h, areaClearPulseDamage, "area_clear", to, 5f, 0f, 0.45f);
                    }
                }
                if ((booms == 0 && el > areaClearFireSeconds * 0.5f) || (booms == 1 && el > areaClearFireSeconds - 0.15f))
                {
                    booms++; AreaClearBoom(transform.position + dir * areaClearBoomAhead);
                    if (booms == 2) DockContractsKit.Callout("AREA CLEARED", "PAYTON · 400 ROUNDS", paytonTextColor, 1.2f);
                }
                yield return null;
            }
            _busy = false;
        }

        void GatlingRound(Vector3 from, Vector3 dir)
        {
            Health best = null; float bestAlong = 30f;
            foreach (var h in HostileFighters())
            {
                Vector3 to = CombatQuery.Flat(h.transform.position - from); float along = Vector3.Dot(to, dir);
                if (along <= 0f || along >= bestAlong) continue;
                if ((to - dir * along).magnitude < 0.6f) { best = h; bestAlong = along; }
            }
            if (best != null) SigHit(best, areaClearRoundDamage, "area_clear_round", dir, 0.5f, 0f, 0f);
        }

        void AreaClearBoom(Vector3 at)
        {
            DockContractsKit.Shake(0.55f, 0.3f);
            DockContractsKit.PulseRing(at + Vector3.up * 0.05f, 1f, 16f, paytonColor, 0.5f);
            DockContractsKit.PulseRing(at + Vector3.up * 0.07f, 0.6f, 9f, Color.white, 0.35f);
            FxUtil.Sphere(at + Vector3.up * 0.8f, 3f, new Color(0.85f, 0.7f, 1f, 0.7f), 0.25f, 3f, true);
            foreach (var h in HostileFighters())
            {
                Vector3 to = CombatQuery.Flat(h.transform.position - at);
                if (to.magnitude < areaClearBoomRadius) SigHit(h, areaClearBoomDamage, "area_clear_boom", to.sqrMagnitude > 0.001f ? to : transform.forward, 10f, 3f, 0.9f);
            }
        }

        /// <summary>Brianna: ride in at 15 m/s, three POWs (the third heavy), smirk, ride away.</summary>
        IEnumerator ChestBuster(Health target)
        {
            _busy = true; _nextSignature = Time.time + chestBusterCooldown + Random.value * chestBusterCooldownJitter; Stop();
            DockContractsKit.Callout("BRIANNA — CHEST BUSTER", "POW POW POW", briannaTextColor, 3f);
            DockContractsKit.Shake(0.2f, 0.2f);
            DockContractsKit.PulseRing(transform.position + Vector3.up * 0.05f, 0.6f, 7f, briannaColor, 0.45f);
            float t = 0f; bool contact = false; int frame = 0;
            while (t < chestBusterRideMax && isActiveAndEnabled && Hp.IsAlive && target.IsAlive)
            {
                float dt = Time.deltaTime; t += dt; frame++;
                Vector3 to = CombatQuery.Flat(target.transform.position - transform.position); float d = to.magnitude;
                if (d < chestBusterContact) { contact = true; break; }
                Yaw = YawOf(to); AgentMove(to / Mathf.Max(d, 0.001f) * chestBusterRideSpeed * dt);
                if (frame % 3 == 0) FxUtil.Sphere(transform.position + Vector3.up * 0.3f, 0.3f, new Color(briannaColor.r, briannaColor.g, briannaColor.b, 0.7f), 0.4f, 2f, true);
                yield return null;
            }
            if (contact && target.IsAlive)
            {
                DockContractsKit.PlaySlot("brianna_pow", 1f);
                SigHit(target, chestBusterContactDamage, "chest_buster", transform.forward, 0f, 3.5f, 3f);
                yield return new WaitForSeconds(chestBusterOverSeconds);
                if (_anim != null && _anim.Has("Chest_Buster")) _anim.Play("Chest_Buster", chestBusterPowInterval * 3f + 0.2f);
                for (int i = 0; i < 3; i++)
                {
                    if (!isActiveAndEnabled || !Hp.IsAlive) break;
                    bool heavy = i == 2;
                    if (_anim != null && !_anim.Has("Chest_Buster")) _anim.Play(i % 2 == 0 ? "Attack_Punch_R" : "Attack_Punch_L", chestBusterPowInterval);
                    DockContractsKit.PlaySlot("brianna_pow", 1f, heavy ? 0.85f : 1f);
                    if (target.IsAlive)
                    {
                        Face(target.transform.position); Vector3 at = target.transform.position;
                        SigHit(target, heavy ? chestBusterFinalPowDamage : chestBusterPowDamage, "chest_buster", transform.forward, heavy ? 8f : 1f, heavy ? 3f : 0f, heavy ? 1.2f : 0.6f);
                        DockContractsKit.PulseRing(at + Vector3.up * 1.1f, 0.4f, heavy ? 3f : 1.8f, briannaColor, 0.3f);
                        FxUtil.Sphere(at + Vector3.up * 1.1f, heavy ? 1.4f : 0.8f, new Color(0.75f, 1f, 0.88f, 0.8f), 0.15f, 3f, true);
                        DockContractsKit.Text3D(at + Vector3.up * (2.4f + i * 0.25f), "POW", briannaTextColor, 0.6f, heavy ? 96 : 72);
                    }
                    DockContractsKit.HitStop(heavy ? 0.06f : 0.03f); DockContractsKit.Shake(heavy ? 0.45f : 0.25f, 0.2f);
                    yield return new WaitForSeconds(chestBusterPowInterval);
                }
                if (isActiveAndEnabled && Hp.IsAlive)
                {
                    if (_anim != null && _anim.Has("Taunt")) _anim.Play("Taunt", chestBusterSmirkSeconds);
                    yield return new WaitForSeconds(chestBusterSmirkSeconds);
                }
            }
            Vector3 f = transform.forward; float awaySide = Random.value < 0.5f ? -1f : 1f;
            Vector3 away = (new Vector3(f.z, 0f, -f.x) * awaySide + f * 0.4f).normalized;
            t = 0f;
            while (t < chestBusterAwaySeconds && isActiveAndEnabled && Hp.IsAlive)
            {
                float dt2 = Time.deltaTime; t += dt2;
                Yaw = Mathf.LerpAngle(Yaw, YawOf(away), Mathf.Min(1f, dt2 * 10f)); AgentMove(away * chestBusterAwaySpeed * dt2);
                yield return null;
            }
            _busy = false;
        }

        // ---------------- helpers ----------------
        void MoveTo(Vector3 p)
        {
            if (!AgentReady || Time.time < _nextPath) return;
            _nextPath = Time.time + 0.25f;
            _agent.isStopped = false;
            _agent.SetDestination(p);
        }

        void Stop()
        {
            if (!AgentReady) return;
            _agent.isStopped = true;
            _agent.ResetPath();
        }

        void Face(Vector3 p)
        {
            Vector3 d = CombatQuery.Flat(p - transform.position);
            if (d.sqrMagnitude > 1e-4f) transform.rotation = Quaternion.RotateTowards(transform.rotation, Quaternion.LookRotation(d.normalized), 720f * Time.deltaTime);
        }

        float Flat(Vector3 p) => CombatQuery.Flat(p - transform.position).magnitude;
    }
}
