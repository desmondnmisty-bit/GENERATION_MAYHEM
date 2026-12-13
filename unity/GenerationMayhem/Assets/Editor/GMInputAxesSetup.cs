// Copyright Dark Logic Studios. Generation Mayhem.
// Adds the four joystick axes GMBindings reads (left stick X / Y, left + right trigger) to ProjectSettings/InputManager.asset
// the first time the project opens in the editor. Windows XInput numbering (axis 1 / 2 = left stick, 9 / 10 = triggers);
// on macOS or other pads change the axis numbers in the Input Manager (Project Settings > Input Manager > GM_*).
#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

namespace GenerationMayhem.EditorTools
{
    [InitializeOnLoad]
    public static class GMInputAxesSetup
    {
        static readonly string[] Names = { "GM_LX", "GM_LY", "GM_LT", "GM_RT" };
        static readonly int[] JoyAxis = { 1, 2, 9, 10 };   // 1-based Input Manager "axis" numbers

        static GMInputAxesSetup() { EditorApplication.delayCall += Ensure; }

        [MenuItem("Generation Mayhem/Add GM_* joystick axes to Input Manager")]
        static void Ensure()
        {
            var assets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/InputManager.asset");
            if (assets == null || assets.Length == 0) return;
            var so = new SerializedObject(assets[0]);
            var axes = so.FindProperty("m_Axes");
            if (axes == null) return;
            bool changed = false;
            for (int i = 0; i < Names.Length; i++)
            {
                if (Has(axes, Names[i])) continue;
                axes.arraySize++;
                var p = axes.GetArrayElementAtIndex(axes.arraySize - 1);
                p.FindPropertyRelative("m_Name").stringValue = Names[i];
                p.FindPropertyRelative("descriptiveName").stringValue = "";
                p.FindPropertyRelative("descriptiveNegativeName").stringValue = "";
                p.FindPropertyRelative("negativeButton").stringValue = "";
                p.FindPropertyRelative("positiveButton").stringValue = "";
                p.FindPropertyRelative("altNegativeButton").stringValue = "";
                p.FindPropertyRelative("altPositiveButton").stringValue = "";
                p.FindPropertyRelative("gravity").floatValue = 0f;
                p.FindPropertyRelative("dead").floatValue = 0.1f;
                p.FindPropertyRelative("sensitivity").floatValue = 1f;
                p.FindPropertyRelative("snap").boolValue = false;
                p.FindPropertyRelative("invert").boolValue = false;
                p.FindPropertyRelative("type").intValue = 2;                 // joystick axis
                p.FindPropertyRelative("axis").intValue = JoyAxis[i] - 1;
                p.FindPropertyRelative("joyNum").intValue = 0;               // any joystick
                changed = true;
            }
            if (changed) { so.ApplyModifiedProperties(); AssetDatabase.SaveAssets(); Debug.Log("[GM] Added GM_LX / GM_LY / GM_LT / GM_RT joystick axes to the Input Manager."); }
        }

        static bool Has(SerializedProperty axes, string name)
        {
            for (int i = 0; i < axes.arraySize; i++)
                if (axes.GetArrayElementAtIndex(i).FindPropertyRelative("m_Name").stringValue == name) return true;
            return false;
        }
    }
}
#endif
