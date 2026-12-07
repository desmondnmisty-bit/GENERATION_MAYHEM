// LOCAL ONLY — Misty lockstep 2026-11-04: mirror Three.js web/src/game.ts addTruckTires R/T/X exactly.
// Soft Soft Soft Soft mesh GO (Misty pt456u 2026-11-05): stamped Tripo war-rig meshes hung from Assets/Resources/WarRigs (same GLBs as web/src/assets/models/warrig). Requires com.unity.cloud.gltfast to import .glb.
using UnityEngine;

namespace GenerationMayhem.Art
{
    public enum WarRigWho { Vixen, Payton, Brianna, Kailee }

    /// <summary>
    /// Procedural side-of-leg war-rig tire stand-ins. Numbers lockstep with
    /// generation-mayhem/web/src/game.ts addTruckTires (SIZE LADDER v001).
    /// </summary>
    public static class WarRigTireStandIn
    {
        // R, T, X — meters, Misty tire SIZE LADDER (GM_WARRIG_TIRE_SIZE_LADDER_v001.md) lockstep w/ Three.js
        public static readonly Vector3 VixenRTX = new Vector3(0.30f, 0.12f, 0.32f);      // biggest tank
        public static readonly Vector3 PaytonRTX = new Vector3(0.27f, 0.105f, 0.29f);    // tank #2
        public static readonly Vector3 BriannaRTX = new Vector3(0.22f, 0.09f, 0.24f);     // mid
        public static readonly Vector3 KaileeRTX = new Vector3(0.16f, 0.06f, 0.18f);     // bigger striker (still under Brianna)

        public static readonly Color VixenHub = new Color(1f, 0.122f, 0.812f);      // 0xff1fcf
        public static readonly Color PaytonHub = new Color(0.604f, 0.298f, 1f);     // 0x9a4cff
        public static readonly Color BriannaHub = new Color(0.122f, 0.820f, 0.541f); // 0x1fd18a
        public static readonly Color KaileeHub = new Color(1f, 0.310f, 0.627f);      // 0xff4fa0 (Three.js stand-in; Soft Soft Soft Soft blue hubs later)

        public static Vector3 Rtx(WarRigWho who) =>
            who == WarRigWho.Vixen ? VixenRTX :
            who == WarRigWho.Payton ? PaytonRTX :
            who == WarRigWho.Brianna ? BriannaRTX : KaileeRTX;

        public static Color Hub(WarRigWho who) =>
            who == WarRigWho.Vixen ? VixenHub :
            who == WarRigWho.Payton ? PaytonHub :
            who == WarRigWho.Brianna ? BriannaHub : KaileeHub;

        /// <summary>Hide baked WarRig/hip wheels, hang L/R stand-in tires on <paramref name="root"/>.</summary>
        public static Transform Apply(Transform root, WarRigWho who)
        {
            if (root == null) return null;
            HideBakedWheels(root);
            HangWarRigMesh(root, who);
            var old = root.Find("WarRigTireStandIn");
            if (old) Object.DestroyImmediate(old.gameObject);

            var v = Rtx(who);
            float R = v.x, T = v.y, X = v.z;
            var hub = Hub(who);
            var kit = new GameObject("WarRigTireStandIn").transform;
            kit.SetParent(root, false);

            var spinner = kit.gameObject.AddComponent<WarRigWheelSpin>();
            for (int s = -1; s <= 1; s += 2)
            {
                // Wheel fix (Misty 1207, lockstep w/ web game.ts addTruckTires): clean zero-rotation pivot at the hub,
                // the tire sits inside it at (0,0,0), and ONLY the pivot spins (about the X axle) in WarRigWheelSpin.
                var pivot = new GameObject(s < 0 ? "Tire_L_SpinPivot" : "Tire_R_SpinPivot").transform;
                pivot.SetParent(kit, false);
                pivot.localPosition = new Vector3(s * X, R + T, 0f);
                pivot.localRotation = Quaternion.identity;
                var w = new GameObject(s < 0 ? "Tire_L" : "Tire_R").transform;
                w.SetParent(pivot, false);
                w.localPosition = Vector3.zero;
                spinner.Add(pivot, Vector3.right, R + T);

                // Rubber torus approx: thin cylinder as tire carcass (axis = local X)
                var tire = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                tire.name = "Rubber";
                Object.DestroyImmediate(tire.GetComponent<Collider>());
                tire.transform.SetParent(w, false);
                tire.transform.localRotation = Quaternion.Euler(0f, 0f, 90f);
                tire.transform.localScale = new Vector3(R * 2f, T, R * 2f);
                SetMat(tire, new Color(0.05f, 0.05f, 0.05f), Color.black, 0f);

                // Hub cap
                var cap = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                cap.name = "Hub";
                Object.DestroyImmediate(cap.GetComponent<Collider>());
                cap.transform.SetParent(w, false);
                cap.transform.localRotation = Quaternion.Euler(0f, 0f, 90f);
                cap.transform.localScale = new Vector3(R * 0.44f, T * 0.7f, R * 0.44f);
                SetMat(cap, hub, hub, 2.2f);
            }
            return kit;
        }

        public static string MeshName(WarRigWho who) =>
            who == WarRigWho.Vixen ? "GM_Vixen_WarRig_v010_Soft" :
            who == WarRigWho.Payton ? "GM_Payton_WarRig_v006_Soft" :
            who == WarRigWho.Brianna ? "GM_Brianna_WarRig_v005_Soft" : "GM_Kailee_WarRig_v006_Soft";

        /// <summary>Lockstep w/ Three.js hangWarRig: scale stamped mesh to hero height, feet on root, hide old capsule body.</summary>
        public static Transform HangWarRigMesh(Transform root, WarRigWho who, float height = 1.7f)
        {
            var old = root.Find("WarRigMesh");
            if (old) Object.DestroyImmediate(old.gameObject);
            var prefab = Resources.Load<GameObject>("WarRigs/" + MeshName(who));
            if (prefab == null) { Debug.LogError("[GM] WAR-RIG MESH FAILED to load Resources/WarRigs/" + MeshName(who) + " (glTFast installed?) — keeping stand-in body"); return null; }
            foreach (var r in root.GetComponents<Renderer>()) r.enabled = false; // capsule stand-in body
            var holder = new GameObject("WarRigMesh").transform;
            holder.SetParent(root, false);
            var inst = Object.Instantiate(prefab, holder, false);
            var rs = inst.GetComponentsInChildren<Renderer>();
            if (rs.Length > 0)
            {
                var b = rs[0].bounds; foreach (var r in rs) b.Encapsulate(r.bounds);
                float s = b.size.y > 1e-4f ? height / b.size.y : 1f;
                inst.transform.localScale = Vector3.one * s;
                var lc = holder.InverseTransformPoint(b.center); var lmin = holder.InverseTransformPoint(b.min);
                inst.transform.localPosition = new Vector3(-lc.x * s, -lmin.y * s, -lc.z * s);
            }
            Debug.Log("[GM] war-rig mesh hung: " + who);
            return holder;
        }

        static void HideBakedWheels(Transform root)
        {
            foreach (var t in root.GetComponentsInChildren<Transform>(true))
            {
                var n = t.name;
                if (System.Text.RegularExpressions.Regex.IsMatch(n, "WarRig_Wheel|HipTire|hip_tire|wheel_[lr]_02", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
                {
                    foreach (var r in t.GetComponentsInChildren<Renderer>(true)) r.enabled = false;
                }
            }
        }

        static void SetMat(GameObject go, Color albedo, Color emission, float eIntensity)
        {
            var r = go.GetComponent<Renderer>();
            if (r == null) return;
            var m = new Material(Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard"));
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", albedo);
            else if (m.HasProperty("_Color")) m.SetColor("_Color", albedo);
            if (eIntensity > 0f)
            {
                if (m.HasProperty("_EmissionColor"))
                {
                    m.EnableKeyword("_EMISSION");
                    m.SetColor("_EmissionColor", emission * eIntensity);
                }
            }
            r.sharedMaterial = m;
        }
    }

    /// <summary>
    /// Wheel fix (Misty 1207), lockstep with the Three.js pivot fix. Every wheel is spun through a clean pivot Transform:
    ///   1. pivot = new Transform at the wheel's position, rotation zero, under the wheel's mount;
    ///   2. the wheel goes inside the pivot with localPosition (0,0,0) and keeps its own baked rotation;
    ///   3. each frame only the pivot's localRotation changes: AngleAxis(angle, axle).
    /// Never <c>wheel.localRotation *=</c> / <c>Rotate()</c> on the wheel itself (that is what wobbles).
    /// Axle = the wheel's true axle in the PIVOT frame. Stand-in tires use X (Vector3.right); a model wheel whose baked rotation
    /// turns its own X axle elsewhere gets <c>wheel.localRotation * Vector3.right</c> (see <see cref="WrapExisting"/>).
    /// Roll rate = ground speed / radius, like web tickTires (speed capped at 40 m/s).
    /// </summary>
    public class WarRigWheelSpin : MonoBehaviour
    {
        struct Entry { public Transform pivot; public Vector3 axle; public float radius; public float angle; }
        readonly System.Collections.Generic.List<Entry> _wheels = new System.Collections.Generic.List<Entry>();
        Vector3 _last; bool _hasLast;

        /// <summary>Register an existing clean pivot (rotation zero) that spins about <paramref name="axle"/> (pivot-local).</summary>
        public void Add(Transform pivot, Vector3 axle, float radius)
        {
            if (pivot == null) return;
            _wheels.Add(new Entry { pivot = pivot, axle = axle.normalized, radius = Mathf.Max(radius, 0.01f), angle = 0f });
        }

        /// <summary>
        /// Wrap a model wheel (e.g. Wheel_L / Wheel_R) in a clean pivot at its position and register it.
        /// The wheel keeps its baked localRotation/scale; only its localPosition becomes zero.
        /// <paramref name="axleInWheelLocal"/> is the wheel's own axle (X for the war-rig GLBs); the axle used for spinning is
        /// that vector carried by the wheel's baked rotation, i.e. the true axle in the pivot frame.
        /// </summary>
        public Transform WrapExisting(Transform wheel, Vector3 axleInWheelLocal, float radius)
        {
            if (wheel == null || wheel.parent == null) return null;
            var pivot = new GameObject(wheel.name + "_SpinPivot").transform;
            pivot.SetParent(wheel.parent, false);
            pivot.localPosition = wheel.localPosition;
            pivot.localRotation = Quaternion.identity;
            pivot.localScale = Vector3.one;
            wheel.SetParent(pivot, false);   // keeps localRotation / localScale as shipped
            wheel.localPosition = Vector3.zero;
            Add(pivot, wheel.localRotation * axleInWheelLocal, radius);
            return pivot;
        }

        void LateUpdate()
        {
            float dt = Time.deltaTime;
            if (dt <= 0f || _wheels.Count == 0) return;
            Vector3 p = transform.position;
            float v = _hasLast ? Mathf.Sqrt((p.x - _last.x) * (p.x - _last.x) + (p.z - _last.z) * (p.z - _last.z)) / dt : 0f;
            _last = p; _hasLast = true;
            float sp = Mathf.Min(v, 40f);
            for (int i = 0; i < _wheels.Count; i++)
            {
                var e = _wheels[i];
                if (e.pivot == null) continue;
                e.angle = Mathf.Repeat(e.angle + (sp / e.radius) * dt * Mathf.Rad2Deg, 360f);
                e.pivot.localRotation = Quaternion.AngleAxis(e.angle, e.axle);   // the clean pivot is the ONLY thing that rotates
                _wheels[i] = e;
            }
        }
    }

    /// <summary>Drop on a Dock/HD hero root; picks who from name if unset.</summary>
    public class WarRigTireStandInBehaviour : MonoBehaviour
    {
        public WarRigWho who = WarRigWho.Vixen;
        public bool autoFromName = true;

        void Start()
        {
            if (autoFromName)
            {
                var n = gameObject.name.ToLowerInvariant();
                if (n.Contains("payton") || n.Contains("jessica")) who = WarRigWho.Payton;
                else if (n.Contains("brianna")) who = WarRigWho.Brianna;
                else if (n.Contains("kailee")) who = WarRigWho.Kailee;
                else who = WarRigWho.Vixen;
            }
            WarRigTireStandIn.Apply(transform, who);
        }
    }
}
