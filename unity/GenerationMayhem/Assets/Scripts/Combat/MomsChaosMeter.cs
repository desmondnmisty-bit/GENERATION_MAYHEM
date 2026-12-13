// Copyright Dark Logic Studios. Generation Mayhem.
// Mom's Chaos — ONE team meter (design answer Oct 12, 2026). Powers Vixen's Shatter-Slingshot (chaos_meter: 1.0).

using UnityEngine;
using UnityEngine.Events;

namespace GenerationMayhem.Combat
{
    [System.Serializable] public class ChaosChangedEvent : UnityEvent<float> { }

    /// <summary>
    /// Scene singleton, normalized 0..1. Fills mainly when Kailee takes hits (ReportDamage); other family
    /// fighters' hits add a smaller amount; tricks/grinds add a little through TrickChaosGain (capped there).
    /// ShatterSlingshotStub checks IsFull before Vixen can plant, and calls Spend() on launch.
    /// </summary>
    public class MomsChaosMeter : MonoBehaviour
    {
        public static MomsChaosMeter Instance { get; private set; }

        [SerializeField, Range(0f, 1f)] float current;
        [Tooltip("Normalized gain per 1 damage Kailee takes (Kailee HP 300, ~220 damage taken = full). Misty 12-13: original value, no surge, no going-down bonus.")]
        [SerializeField] float kaileeHitGainPerDamage = 1f / 220f;
        [Tooltip("Normalized gain per 1 damage Vixen (Mom) takes.")]
        [SerializeField] float otherFamilyHitGainPerDamage = 1f / 1500f;
        [Header("Dock Contracts Surge (Oct 30 build, Misty 12-13)")]
        [Tooltip("Every point of damage Brianna or Payton takes adds 1.6 of 100.")]
        [SerializeField] float daughterHitGainPerDamage = 1.6f / 100f;
        [Tooltip("Brianna or Payton going down adds 20 of 100.")]
        [SerializeField] float daughterDownGain = 20f / 100f;

        /// <summary>Dock Contracts chaos surge (amount, the daughter who was hit) for the HUD flash / camera shake.</summary>
        public static event System.Action<float, Transform> Surge;

        public ChaosChangedEvent onChanged = new ChaosChangedEvent();
        public UnityEvent onFull = new UnityEvent();

        public float Normalized => current;
        public bool IsFull => current >= 1f - 1e-4f;

        void Awake()
        {
            if (Instance != null && Instance != this) { Debug.LogWarning("[MomsChaos] Second meter in scene; disabling " + name); enabled = false; return; }
            Instance = this;
        }

        void OnEnable() { CombatEvents.Downed += OnDowned; }
        void OnDisable() { CombatEvents.Downed -= OnDowned; }
        void OnDestroy() { if (Instance == this) Instance = null; }

        public static bool IsDaughter(Health h) => h != null && h.team == Team.Family && h.GetComponent<GenerationMayhem.Match.AllyAI>() != null;

        void OnDowned(Health h) { if (IsDaughter(h) && !h.IsKailee) DoSurge(daughterDownGain, h.transform); }

        /// <summary>Dock Contracts ignores chaos while the slingshot is being planted or the shatter window is open.</summary>
        public void DoSurge(float amount, Transform who)
        {
            var stub = FindFirstObjectByType<ShatterSlingshotStub>();
            if (amount <= 0f || (stub != null && (stub.IsPlanting || stub.IsShatterWindowOpen))) return;
            Add(amount);
            Surge?.Invoke(amount, who);
        }

        // Health.TakeDamage is the ONE reporter (combat hits AND hazard damage such as the Phase 3 oil DoT),
        // so the meter no longer listens to TraversalEvents.HazardDamage itself (that would double-count).

        /// <summary>Call from the damage system whenever a family fighter takes damage.</summary>
        public void ReportDamage(Health victim, float damage)
        {
            if (damage <= 0f || victim == null) return;
            if (victim.IsKailee) Add(damage * kaileeHitGainPerDamage);
            else if (IsDaughter(victim)) DoSurge(damage * daughterHitGainPerDamage, victim.transform);
            else Add(damage * otherFamilyHitGainPerDamage);
        }

        /// <summary>Raw normalized add (TrickChaosGain uses this after its own cap).</summary>
        public void Add(float normalized)
        {
            if (normalized <= 0f) return;
            bool wasFull = IsFull;
            current = Mathf.Clamp01(current + normalized);
            onChanged.Invoke(current);
            if (!wasFull && IsFull) onFull.Invoke();
        }

        public void Spend()
        {
            current = 0f;
            onChanged.Invoke(current);
        }
    }
}
