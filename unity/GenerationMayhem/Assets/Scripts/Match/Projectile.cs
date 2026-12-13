// Copyright Dark Logic Studios. Generation Mayhem.
// Simple greybox projectile (Brianna's thermal bolts, Payton's cannon shells, Swarm grenades).

using System;
using UnityEngine;

namespace GenerationMayhem.Match
{
    public class Projectile : MonoBehaviour
    {
        Vector3 _from, _to; Transform _follow; float _dur, _t, _apex; Action<Vector3> _onImpact; bool _hostile;
        /// <summary>Live shots so the SONIC SCREAM can swat enemy shots (Godot group "projectiles").</summary>
        public static readonly System.Collections.Generic.List<Projectile> Live = new System.Collections.Generic.List<Projectile>();
        void OnEnable() { Live.Add(this); }
        void OnDisable() { Live.Remove(this); }
        /// <summary>True for enemy shots: flagged hostile (Swarm grenades fly at a fixed point, no follow target) or homing on a family fighter. The SONIC SCREAM swats these.</summary>
        public bool IsHostileShot()
        {
            if (_hostile) return true;
            if (_follow == null || !_follow.gameObject.activeInHierarchy) return false;
            var h = _follow.GetComponentInParent<GenerationMayhem.Combat.Health>();
            return h != null && h.team == GenerationMayhem.Combat.Team.Family;
        }

        public static Projectile Fire(Vector3 from, Vector3 to, Transform follow, float speed, float apex, Color color, float size, Action<Vector3> onImpact, bool hostile = false)
        {
            var go = FxUtil.Sphere(from, size, color, 0f, 2.5f);
            go.name = "Projectile";
            var p = go.AddComponent<Projectile>();
            p._from = from; p._to = to; p._follow = follow; p._apex = apex; p._onImpact = onImpact; p._hostile = hostile;
            p._dur = Mathf.Max(0.08f, Vector3.Distance(from, to) / Mathf.Max(1f, speed));
            return p;
        }

        void Update()
        {
            if (_follow != null && _follow.gameObject.activeInHierarchy) _to = _follow.position + Vector3.up * 1f;
            _t += Time.deltaTime;
            float u = Mathf.Clamp01(_t / _dur);
            Vector3 p = Vector3.Lerp(_from, _to, u);
            p.y += 4f * _apex * u * (1f - u);
            transform.position = p;
            if (u >= 1f)
            {
                _onImpact?.Invoke(_to);
                Destroy(gameObject);
            }
        }
    }
}
