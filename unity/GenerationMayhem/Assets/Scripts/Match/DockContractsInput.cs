// Copyright Dark Logic Studios. Generation Mayhem.
// Dock Contracts touch buttons (Misty 12-13): Input.action_press / action_release equivalent for the legacy Input Manager.
// SONIC SCREAM: G / L3 (JoystickButton8 on the standard Windows mapping).

using System.Collections.Generic;
using UnityEngine;

namespace GenerationMayhem.Match
{
    public static class DockContractsInput
    {
        static readonly HashSet<string> _held = new HashSet<string>();
        static readonly Dictionary<string, int> _pressFrame = new Dictionary<string, int>();

        public static void Press(string action) { if (_held.Add(action)) _pressFrame[action] = Time.frameCount; }
        public static void Release(string action) { _held.Remove(action); }
        public static bool Held(string action) => _held.Contains(action);
        /// <summary>True on the frame the button went down (or the next one, so Update order can't drop it).</summary>
        public static bool Pressed(string action) => _pressFrame.TryGetValue(action, out int f) && Time.frameCount - f <= 1 && Time.frameCount - f >= 0 && Consume(action);
        static bool Consume(string action) { _pressFrame.Remove(action); return true; }

        public static bool SonicScreamPressed() => GMBindings.Down("sonic_scream");   // G / L3 by default, rebindable (GMBindings includes the touch-button presses)
    }
}
