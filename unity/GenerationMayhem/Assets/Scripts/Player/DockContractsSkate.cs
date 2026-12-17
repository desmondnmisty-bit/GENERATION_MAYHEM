// Copyright Dark Logic Studios. Generation Mayhem.
// Dock Contracts physics (Misty 12-13: "port Dock Contracts' physics"; skaters glide, never walk).
// 1:1 port of Godot scripts/player/skate_pawn.gd::_physics_split_vector + scripts/SkaterStats.tres, the same model the
// web build runs in web/src/skate.ts. Frame: Unity forward = transform.forward (+Z), right = transform.right, yaw clockwise
// from above, so Godot's rotate_y(-steer * turn * dt) is yaw += steer * turn * dt here.

using UnityEngine;
using System.Collections.Generic;

namespace GenerationMayhem.Player
{
    [System.Serializable]
    public class DockContractsSkaterStats
    {
        public float maxForwardSpeed = 15f, maxReverseSpeed = 6.5f, acceleration = 16f, coastDeceleration = 4f, brakeDeceleration = 44f;
        public float stopSnapSpeed = 0.45f, brakeEngageSpeed = 0.5f, sprintMultiplier = 1.2f;
        public float turnSpeed = 3.2f, brakeTurnBonus = 1.25f, lateralGrip = 20f, stickDeadzone = 0.15f;
        public float driftMinSpeed = 6.5f, driftLateralGrip = 3.8f, driftTurnMultiplier = 1.45f, driftDrag = 5.5f, driftMinWhipTime = 0.35f;
        public float driftWhipBoost = 3.5f, gripRecoveryRate = 45f, driftThrottleSpeedFraction = 0.85f, driftSustainFraction = 0.6f, driftGripTransfer = 0.85f;
        public float maxLeanAngle = 0.062f, driftLeanMultiplier = 1.3f;
        public float whipSlamWindow = 2.5f, whipSlamMinSpeed = 10f, whipSlamHitStop = 0.085f, whipSlamShakeStrength = 0.6f, whipSlamShakeSeconds = 0.25f;
        public float bounceRestitution = 0.35f, bounceMinNormalSpeed = 6f, bounceMinHeadOn = 0.4f, bounceGripSeconds = 0.2f, bounceLateralGrip = 3f;
        public float bounceCooldown = 0.25f, bounceShakeStrength = 0.3f, bounceShakeSeconds = 0.15f;
        public float gravity = 24f, floorSnap = 0.25f, floorMaxAngleDeg = 45f;
    }

    public struct DockContractsSkateInput { public float throttle, steer; public bool brakeHeld, driftHeld, sprint; }

    public class DockContractsSkate
    {
        public DockContractsSkaterStats st = new DockContractsSkaterStats();
        public bool IsDrifting, DriftCharged, Braking, WhipSlamArmed;
        public float DriftTime, ForwardSpeed, LateralSpeed, ThrottleInput, SteerInput;
        public int BounceCount, SlamCount;
        float _grip = 20f, _bounceLeft, _bounceCooldownLeft, _slamLeft;

        /// <summary>Fired with (normal speed, slam) when the skater bounces off a wall; (impact) on a whip slam; boost on a whip.</summary>
        public System.Action<float, bool> Bounced;
        public System.Action<float> Slammed, WhipFired;
        public System.Action DriftStarted;
        public System.Action<bool> DriftEnded;

        public static float Deadzone(float v, float dz) => Mathf.Abs(v) < dz ? 0f : v;

        public void Reset()
        {
            IsDrifting = DriftCharged = WhipSlamArmed = false; DriftTime = 0f; _grip = st.lateralGrip;
            ForwardSpeed = LateralSpeed = 0f; _bounceLeft = _bounceCooldownLeft = _slamLeft = 0f;
        }

        void EndDrift(bool instantGrip, bool whipPaid)
        {
            if (!IsDrifting) return;
            IsDrifting = false; DriftCharged = false;
            if (instantGrip) _grip = st.lateralGrip;
            DriftEnded?.Invoke(whipPaid);
        }

        /// <summary>Phase 1 (before the CharacterController move). Mutates yawDeg and planar velocity; returns the pre-collision planar velocity.</summary>
        public Vector3 PreStep(float dt, DockContractsSkateInput inp, ref float yawDeg, ref Vector3 planar, bool grounded, bool external,
                               float speedScale, float speedMultiplier, float tractionMultiplier)
        {
            float traction = Mathf.Max(0.05f, tractionMultiplier);
            ThrottleInput = inp.throttle; SteerInput = inp.steer;
            _bounceLeft = Mathf.Max(_bounceLeft - dt, 0f);
            _bounceCooldownLeft = Mathf.Max(_bounceCooldownLeft - dt, 0f);
            float h = yawDeg * Mathf.Deg2Rad;
            Vector3 fwd = new Vector3(Mathf.Sin(h), 0f, Mathf.Cos(h));
            float fs = Vector3.Dot(planar, fwd);
            bool reverseBrake = ThrottleInput < 0f && fs > st.brakeEngageSpeed;
            bool brakeCmd = inp.brakeHeld || reverseBrake;
            Braking = brakeCmd;
            bool releasedWhip = false;
            if (IsDrifting)
            {
                if (brakeCmd) EndDrift(true, false);
                else if (!grounded || planar.magnitude < st.driftSustainFraction * st.driftMinSpeed) EndDrift(false, false);
                else if (!inp.driftHeld) { releasedWhip = DriftCharged && ThrottleInput >= 0f; EndDrift(false, releasedWhip); }
                else { DriftTime += dt; DriftCharged = DriftTime >= st.driftMinWhipTime; }
            }
            else if (inp.driftHeld && !brakeCmd && grounded && Mathf.Abs(SteerInput) > 0f && fs >= st.driftMinSpeed && !external)
            {
                IsDrifting = true; DriftCharged = false; DriftTime = 0f; _grip = st.driftLateralGrip; DriftStarted?.Invoke();
            }
            float turn = st.turnSpeed * traction;
            if (brakeCmd) turn *= st.brakeTurnBonus;
            if (IsDrifting) turn *= st.driftTurnMultiplier;
            yawDeg += SteerInput * turn * dt * Mathf.Rad2Deg;
            h = yawDeg * Mathf.Deg2Rad;
            fwd = new Vector3(Mathf.Sin(h), 0f, Mathf.Cos(h));
            Vector3 right = new Vector3(Mathf.Cos(h), 0f, -Mathf.Sin(h));
            fs = Vector3.Dot(planar, fwd);
            float ls = Vector3.Dot(planar, right);
            float gear = inp.sprint ? st.sprintMultiplier : 1f;
            float top = st.maxForwardSpeed * gear * speedScale * speedMultiplier;
            if (IsDrifting)
            {
                float driftTarget = ThrottleInput > 0f ? st.driftThrottleSpeedFraction * st.maxForwardSpeed : 0f;
                fs = Mathf.MoveTowards(fs, driftTarget, st.driftDrag * dt);
            }
            else if (releasedWhip)
            {
                fs = Mathf.Min(fs + st.driftWhipBoost, st.maxForwardSpeed * speedScale + st.driftWhipBoost);
                WhipFired?.Invoke(st.driftWhipBoost);
                WhipSlamArmed = true; _slamLeft = st.whipSlamWindow;
            }
            else if (brakeCmd) fs = Mathf.MoveTowards(fs, 0f, st.brakeDeceleration * traction * dt);
            else if (ThrottleInput > 0f)
            {
                float target = top * ThrottleInput;
                float rate = fs < target ? st.acceleration * traction : st.coastDeceleration;
                fs = Mathf.MoveTowards(fs, target, rate * dt);
            }
            else if (ThrottleInput < 0f) fs = Mathf.MoveTowards(fs, st.maxReverseSpeed * ThrottleInput, st.acceleration * traction * dt);
            else
            {
                fs = Mathf.MoveTowards(fs, 0f, st.coastDeceleration * traction * dt);
                if (Mathf.Abs(fs) < st.stopSnapSpeed) fs = 0f;
            }
            if (IsDrifting) _grip = st.driftLateralGrip;
            else if (_bounceLeft > 0f) _grip = st.bounceLateralGrip;
            else _grip = Mathf.MoveTowards(_grip, st.lateralGrip, st.gripRecoveryRate * dt);
            float lsBefore = ls;
            ls = ls + (0f - ls) * (1f - Mathf.Exp(-_grip * traction * dt));
            if (IsDrifting && st.driftGripTransfer > 0f)
            {
                float speedSq = fs * fs + lsBefore * lsBefore;
                float fwdBefore = Mathf.Sqrt(Mathf.Max(speedSq - lsBefore * lsBefore, 0f));
                float fwdAfter = Mathf.Sqrt(Mathf.Max(speedSq - ls * ls, 0f));
                fs += (fwdAfter - fwdBefore) * st.driftGripTransfer;
            }
            if (Mathf.Abs(ls) < 0.01f) ls = 0f;
            if (ThrottleInput == 0f && !brakeCmd && !IsDrifting && Mathf.Abs(fs) < st.stopSnapSpeed) ls = 0f;
            ForwardSpeed = fs; LateralSpeed = ls;
            planar = fwd * fs + right * ls;
            return planar;
        }

        /// <summary>Phase 2 (after the move). wallNormals point away from the walls hit this tick. Returns true when a bounce replaced the slide.</summary>
        public bool PostStep(float dt, Vector3 pre, List<Vector3> wallNormals, float yawDeg, ref Vector3 planar)
        {
            float impact = new Vector2(pre.x, pre.z).magnitude;
            bool onWall = wallNormals.Count > 0, slammed = false;
            if (WhipSlamArmed)
            {
                _slamLeft -= dt;
                if (_slamLeft <= 0f) WhipSlamArmed = false;
                else if (onWall && impact >= st.whipSlamMinSpeed) { slammed = true; WhipSlamArmed = false; SlamCount++; Slammed?.Invoke(impact); }
            }
            return TryWallBounce(pre, wallNormals, slammed, yawDeg, ref planar);
        }

        bool TryWallBounce(Vector3 pre, List<Vector3> normals, bool slammed, float yawDeg, ref Vector3 planar)
        {
            pre.y = 0f;
            float preLen = pre.magnitude;
            if (_bounceCooldownLeft > 0f || preLen * preLen < 0.0001f) return false;
            float best = 0f; Vector3 bn = Vector3.zero;
            foreach (var c in normals)
            {
                Vector3 n = new Vector3(c.x, 0f, c.z); if (n.magnitude < 0.01f) continue; n.Normalize();
                float ns = -Vector3.Dot(pre, n);
                if (ns > best) { best = ns; bn = n; }
            }
            if (best < st.bounceMinNormalSpeed || best / preLen < st.bounceMinHeadOn) return false;
            Vector3 t = pre + bn * best;
            planar = t + bn * best * st.bounceRestitution;
            float h = yawDeg * Mathf.Deg2Rad;
            ForwardSpeed = Vector3.Dot(planar, new Vector3(Mathf.Sin(h), 0f, Mathf.Cos(h)));
            LateralSpeed = Vector3.Dot(planar, new Vector3(Mathf.Cos(h), 0f, -Mathf.Sin(h)));
            _bounceLeft = st.bounceGripSeconds; _bounceCooldownLeft = st.bounceCooldown; _grip = st.bounceLateralGrip;
            EndDrift(false, false);
            BounceCount++;
            Bounced?.Invoke(best, slammed);
            return true;
        }
    }
}
