// Copyright Dark Logic Studios. Generation Mayhem.
// Rebindable gameplay input for the legacy Input Manager (Misty 12-13 "add pause"): the same 16 actions, defaults and
// deadzones as Godot scripts/util/input_defaults.gd + InputConfig, so the pause-menu CONTROLS overlay behaves like
// Godot's and the web's. Overrides persist in PlayerPrefs (Godot user://gm_bindings_p1.cfg / web localStorage).
//
// Pad notes (legacy Input Manager, Windows XInput numbering): buttons A0 B1 X2 Y3 LB4 RB5 Back6 Start7 L3 8 R3 9;
// the sticks / triggers are read through the joystick axes GM_LX GM_LY GM_LT GM_RT that Editor/GMInputAxesSetup.cs adds
// to ProjectSettings/InputManager.asset the first time the project opens (a missing axis simply reads 0).

using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;

namespace GenerationMayhem.Match
{
    public enum BindKind { Key = 0, Mouse = 1, PadButton = 2, PadAxis = 3 }

    public struct Bind
    {
        public BindKind kind; public int code; public int sign;
        public Bind(BindKind k, int c, int s = 1) { kind = k; code = c; sign = s; }
        public bool IsPad => kind == BindKind.PadButton || kind == BindKind.PadAxis;
        public static Bind Key(KeyCode k) => new Bind(BindKind.Key, (int)k);
        public static Bind Mouse(int b) => new Bind(BindKind.Mouse, b);
        public static Bind Pad(int b) => new Bind(BindKind.PadButton, b);
        /// <summary>axis: 0 = left stick X, 1 = left stick Y, 2 = left trigger, 3 = right trigger.</summary>
        public static Bind Axis(int axis, int sign) => new Bind(BindKind.PadAxis, axis, sign);
    }

    [DefaultExecutionOrder(-1000)]
    public class GMBindings : MonoBehaviour
    {
        public const string PrefKey = "gm_bindings_p1";
        public const float Deadzone = 0.3f, MoveDeadzone = 0.15f;
        public static readonly string[] AxisNames = { "GM_LX", "GM_LY", "GM_LT", "GM_RT" };

        /// <summary>Rebindable actions in overlay order: [action, pretty name] (Godot InputDefaults.REBINDABLE).</summary>
        public static readonly string[][] Rebindable =
        {
            new[] { "move_forward", "MOVE UP" }, new[] { "move_back", "MOVE DOWN" }, new[] { "move_left", "MOVE LEFT" }, new[] { "move_right", "MOVE RIGHT" },
            new[] { "brake", "BRAKE" }, new[] { "drift", "POWER-SLIDE / DERBY WHIP" }, new[] { "jump", "JUMP / FAST GEAR" }, new[] { "trick", "TRICK" },
            new[] { "light_attack", "LIGHT ATTACK" }, new[] { "heavy_attack", "HEAVY ATTACK" }, new[] { "check", "CHECK" },
            new[] { "sonic_scream", "SONIC SCREAM" }, new[] { "block", "BLOCK" }, new[] { "lock_on", "LOCK ON" }, new[] { "shatter_slingshot", "SHATTER-SLINGSHOT" }, new[] { "pause", "PAUSE" },
        };

        /// <summary>Gameplay actions are ignored while a menu owns the input (Godot InputConfig.set_gameplay_enabled).</summary>
        public static bool GameplayEnabled = true;
        public static int PlayerIndex = 0;

        static Dictionary<string, List<Bind>> _map;
        static readonly HashSet<string> _missingAxes = new HashSet<string>();
        static readonly bool[] _axisNow = new bool[8], _axisPrev = new bool[8];   // [axis*2 + (sign > 0 ? 1 : 0)]
        static int _tickFrame = -1;

        // ---------------------------------------------------------------- defaults / persistence
        public static Dictionary<string, List<Bind>> Defaults()
        {
            var d = new Dictionary<string, List<Bind>>();
            d["move_forward"] = new List<Bind> { Bind.Key(KeyCode.W), Bind.Axis(1, -1) };
            d["move_back"] = new List<Bind> { Bind.Key(KeyCode.S), Bind.Axis(1, 1) };
            d["move_left"] = new List<Bind> { Bind.Key(KeyCode.A), Bind.Axis(0, -1) };
            d["move_right"] = new List<Bind> { Bind.Key(KeyCode.D), Bind.Axis(0, 1) };
            d["brake"] = new List<Bind> { Bind.Key(KeyCode.Space), Bind.Pad(0) };
            d["drift"] = new List<Bind> { Bind.Key(KeyCode.C), Bind.Pad(9) };
            d["jump"] = new List<Bind> { Bind.Key(KeyCode.LeftShift), Bind.Axis(3, 1) };
            d["trick"] = new List<Bind> { Bind.Key(KeyCode.J), Bind.Axis(2, 1) };
            d["light_attack"] = new List<Bind> { Bind.Key(KeyCode.K), Bind.Mouse(0), Bind.Pad(2) };
            d["heavy_attack"] = new List<Bind> { Bind.Key(KeyCode.L), Bind.Mouse(1), Bind.Pad(3) };
            d["check"] = new List<Bind> { Bind.Key(KeyCode.E), Bind.Pad(1) };
            d["sonic_scream"] = new List<Bind> { Bind.Key(KeyCode.G), Bind.Pad(8) };
            d["block"] = new List<Bind> { Bind.Key(KeyCode.Q), Bind.Pad(4) };
            d["lock_on"] = new List<Bind> { Bind.Key(KeyCode.Tab), Bind.Mouse(2), Bind.Pad(5) };
            d["shatter_slingshot"] = new List<Bind> { Bind.Key(KeyCode.F), Bind.Key(KeyCode.Y) };
            d["pause"] = new List<Bind> { Bind.Key(KeyCode.Escape), Bind.Pad(7) };
            return d;
        }

        static void EnsureLoaded()
        {
            if (_map != null) return;
            _map = Defaults();
            string s = PlayerPrefs.GetString(PrefKey, "");
            if (string.IsNullOrEmpty(s)) return;
            foreach (string part in s.Split(';'))
            {
                int eq = part.IndexOf('=');
                if (eq <= 0 || !_map.ContainsKey(part.Substring(0, eq))) continue;
                var list = new List<Bind>();
                foreach (string b in part.Substring(eq + 1).Split('|'))
                {
                    string[] f = b.Split(',');
                    if (f.Length == 3 && int.TryParse(f[0], out int k) && int.TryParse(f[1], out int c) && int.TryParse(f[2], out int sg)) list.Add(new Bind((BindKind)k, c, sg));
                }
                if (list.Count > 0) _map[part.Substring(0, eq)] = list;
            }
        }

        public static void Save()
        {
            EnsureLoaded();
            var sb = new StringBuilder();
            foreach (var kv in _map)
            {
                if (sb.Length > 0) sb.Append(';');
                sb.Append(kv.Key).Append('=');
                for (int i = 0; i < kv.Value.Count; i++) { if (i > 0) sb.Append('|'); sb.Append((int)kv.Value[i].kind).Append(',').Append(kv.Value[i].code).Append(',').Append(kv.Value[i].sign); }
            }
            PlayerPrefs.SetString(PrefKey, sb.ToString()); PlayerPrefs.Save();
        }

        public static void ResetOverrides() { _map = Defaults(); PlayerPrefs.DeleteKey(PrefKey); }
        public static IList<Bind> EventsFor(string action) { EnsureLoaded(); return _map.TryGetValue(action, out var l) ? l : new List<Bind>(); }

        /// <summary>Godot InputConfig.replace_event: index -1 appends (the row had no binding of that kind).</summary>
        public static void Replace(string action, int index, Bind b)
        {
            EnsureLoaded();
            if (!_map.TryGetValue(action, out var l)) return;
            if (index >= 0 && index < l.Count) l[index] = b; else l.Add(b);
        }

        public static float DeadzoneFor(string action) => action == "move_forward" || action == "move_back" || action == "move_left" || action == "move_right" || action == "brake" ? MoveDeadzone : Deadzone;

        // ---------------------------------------------------------------- reading
        static float ReadAxis(int axis)
        {
            string n = AxisNames[axis];
            if (_missingAxes.Contains(n)) return 0f;
            try { return Input.GetAxisRaw(n); } catch (ArgumentException) { _missingAxes.Add(n); return 0f; }
        }

        static bool KeyHeld(KeyCode k) => Input.GetKey(k) || (k == KeyCode.LeftShift && Input.GetKey(KeyCode.RightShift)) || (k == KeyCode.RightShift && Input.GetKey(KeyCode.LeftShift));
        static bool KeyDown(KeyCode k) => Input.GetKeyDown(k) || (k == KeyCode.LeftShift && Input.GetKeyDown(KeyCode.RightShift)) || (k == KeyCode.RightShift && Input.GetKeyDown(KeyCode.LeftShift));

        public static float BindStrength(Bind b)
        {
            switch (b.kind)
            {
                case BindKind.Key: return KeyHeld((KeyCode)b.code) ? 1f : 0f;
                case BindKind.Mouse: return Input.GetMouseButton(b.code) ? 1f : 0f;
                case BindKind.PadButton: return Input.GetKey(KeyCode.JoystickButton0 + b.code) ? 1f : 0f;
                default: return Mathf.Clamp01(ReadAxis(b.code) * b.sign);
            }
        }

        /// <summary>0..1 analog strength of an action (Godot Input.get_action_strength).</summary>
        public static float Strength(string action)
        {
            if (!GameplayEnabled && action != "pause") return 0f;
            float best = DockContractsInput.Held(action) ? 1f : 0f, dz = DeadzoneFor(action);
            foreach (var b in EventsFor(action)) { float v = BindStrength(b); if (v > dz && v > best) best = v; }
            return best;
        }

        public static bool Held(string action) => Strength(action) > 0f;

        /// <summary>Godot InputConfig.held_on_gamepad: only the pad bindings count (Y+LB shatter-slingshot chord).</summary>
        public static bool HeldOnGamepad(string action)
        {
            if (!GameplayEnabled) return false;
            float dz = DeadzoneFor(action);
            foreach (var b in EventsFor(action)) if (b.IsPad && BindStrength(b) > dz) return true;
            return false;
        }

        /// <summary>Move axis in -1..1 from two actions (Godot Input.get_axis).</summary>
        public static float Axis(string negative, string positive) => Mathf.Clamp(Strength(positive) - Strength(negative), -1f, 1f);

        public static bool Down(string action)
        {
            if (!GameplayEnabled && action != "pause") return false;
            if (DockContractsInput.Pressed(action)) return true;
            foreach (var b in EventsFor(action))
            {
                switch (b.kind)
                {
                    case BindKind.Key: if (KeyDown((KeyCode)b.code)) return true; break;
                    case BindKind.Mouse: if (Input.GetMouseButtonDown(b.code)) return true; break;
                    case BindKind.PadButton: if (Input.GetKeyDown(KeyCode.JoystickButton0 + b.code)) return true; break;
                    default: if (AxisEdge(b.code, b.sign)) return true; break;
                }
            }
            return false;
        }

        public static bool AxisEdge(int axis, int sign) { int i = axis * 2 + (sign > 0 ? 1 : 0); return _axisNow[i] && !_axisPrev[i]; }
        public static bool AxisHeld(int axis, int sign) => _axisNow[axis * 2 + (sign > 0 ? 1 : 0)];

        // ---------------------------------------------------------------- per-frame axis edge tracking
        static GMBindings _inst;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Boot()
        {
            if (_inst != null) return;
            var go = new GameObject("GMBindings"); DontDestroyOnLoad(go); _inst = go.AddComponent<GMBindings>();
            GameplayEnabled = true;
        }

        void Update() { Tick(); }

        static void Tick()
        {
            if (_tickFrame == Time.frameCount) return;
            _tickFrame = Time.frameCount;
            for (int a = 0; a < 4; a++)
            {
                float v = ReadAxis(a);
                for (int s = 0; s < 2; s++) { int i = a * 2 + s; _axisPrev[i] = _axisNow[i]; _axisNow[i] = v * (s == 1 ? 1 : -1) > 0.6f; }
            }
        }

        // ---------------------------------------------------------------- display (Godot InputDefaults.describe)
        static readonly string[] PadNames = { "A / CROSS", "B / CIRCLE", "X / SQUARE", "Y / TRIANGLE", "LB / L1", "RB / R1", "BACK", "START", "L3", "R3" };

        public static string Describe(Bind b)
        {
            switch (b.kind)
            {
                case BindKind.Key:
                    var k = (KeyCode)b.code;
                    switch (k)
                    {
                        case KeyCode.LeftShift: case KeyCode.RightShift: return "SHIFT";
                        case KeyCode.Escape: return "ESCAPE";
                        case KeyCode.Return: return "ENTER";
                        case KeyCode.Space: return "SPACE";
                        case KeyCode.Tab: return "TAB";
                        case KeyCode.Backspace: return "BACKSPACE";
                    }
                    string n = k.ToString().ToUpperInvariant();
                    if (n.StartsWith("ALPHA")) n = n.Substring(5);
                    if (n.EndsWith("ARROW")) n = n.Substring(0, n.Length - 5);
                    return n;
                case BindKind.Mouse: return b.code == 0 ? "LEFT CLICK" : b.code == 1 ? "RIGHT CLICK" : b.code == 2 ? "MIDDLE CLICK" : "MOUSE " + (b.code + 1);
                case BindKind.PadButton: return b.code >= 0 && b.code < PadNames.Length ? PadNames[b.code] : "PAD " + b.code;
                default:
                    if (b.code == 2) return "LT / L2";
                    if (b.code == 3) return "RT / R2";
                    return "LEFT STICK " + (b.code == 0 ? (b.sign < 0 ? "LEFT" : "RIGHT") : (b.sign < 0 ? "UP" : "DOWN"));
            }
        }
    }
}
