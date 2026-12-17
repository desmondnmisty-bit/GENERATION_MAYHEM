// Copyright Dark Logic Studios. Generation Mayhem.
// Per-player controls remap overlay (Misty 12-13): 1:1 layout + behavior port of Godot scripts/ui/controls_remap_overlay.gd
// (the web build's remap.ts is the same). Click a binding, then press the new key / button / trigger. Esc cancels a rebind
// (so Esc itself can't be rebound). RESET ALL / DONE. Overrides persist through GMBindings (PlayerPrefs).

using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using GenerationMayhem.Match;

namespace GenerationMayhem.UI
{
    public class ControlsRemapOverlay : MonoBehaviour
    {
        public const string Hint = "Click a binding, then press the new key / button. Esc cancels a rebind (so Esc itself can't be rebound).";

        public static bool AnyOpen;
        /// <summary>Frame the overlay last closed on: the pause menu ignores that frame's Esc (Godot set_input_as_handled).</summary>
        public static int ClosedFrame = -10;
        public event Action Closed;

        Text _hint;
        RectTransform _list;
        Button _first;
        string _listenAction; int _listenIndex; bool _listenPad; Text _listenLabel; int _startFrame = -10;
        bool _rebuildNext;
        static KeyCode[] _keys;

        /// <summary>Build under parent (a canvas child). Godot ControlsRemapOverlay.open(parent).</summary>
        public static ControlsRemapOverlay Open(Transform parent)
        {
            var root = GMUIKit.Rect(parent, "ControlsRemap", Vector2.zero, Vector2.one);
            var o = root.gameObject.AddComponent<ControlsRemapOverlay>();
            o.Build(root);
            return o;
        }

        static Sprite Plate(float border)
        {
            var t = Resources.Load<Texture2D>("GMUIKit/GMUI_Panel_Plate");
            if (t == null) return null;
            return Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, new Vector4(border, border, border, border));
        }

        void Build(RectTransform root)
        {
            AnyOpen = true;
            var blocker = root.gameObject.AddComponent<Image>(); blocker.color = new Color(0, 0, 0, 0);   // MOUSE_FILTER_STOP
            GMUIKit.Panel(root, "Dim", new Color(0, 0, 0, 0.92f), Vector2.zero, Vector2.one);
            var box = GMUIKit.Rect(root, "Box", new Vector2(0.14f, 0.06f), new Vector2(0.86f, 0.94f));
            var plate = GMUIKit.Panel(box, "BoxBG", Color.white, Vector2.zero, Vector2.one);
            var sp = Plate(60f);
            if (sp != null) { plate.sprite = sp; plate.type = Image.Type.Sliced; } else plate.color = GMUIKit.Steel;
            GMUIKit.Panel(box, "Bolt", GMUIKit.Pink, new Vector2(0.04f, 0.885f), new Vector2(0.96f, 0.892f));
            GMUIKit.Label(GMUIKit.Rect(box, "H", new Vector2(0, 0.9f), new Vector2(1, 0.99f)), "CONTROLS — PLAYER " + (GMBindings.PlayerIndex + 1), 54, GMUIKit.Pink);
            _hint = GMUIKit.Label(GMUIKit.Rect(box, "Hint", new Vector2(0, 0.845f), new Vector2(1, 0.885f)), Hint, 22, GMUIKit.Cyan, TextAnchor.MiddleCenter, FontStyle.Normal);

            var scrollRt = GMUIKit.Rect(box, "Scroll", new Vector2(0.04f, 0.12f), new Vector2(0.96f, 0.84f));
            var hit = scrollRt.gameObject.AddComponent<Image>(); hit.color = new Color(0, 0, 0, 0);
            var sr = scrollRt.gameObject.AddComponent<ScrollRect>();
            var vp = GMUIKit.Rect(scrollRt, "Viewport", Vector2.zero, Vector2.one); vp.gameObject.AddComponent<RectMask2D>();
            _list = GMUIKit.Rect(vp, "List", new Vector2(0, 1), new Vector2(1, 1)); _list.pivot = new Vector2(0.5f, 1f);
            var v = _list.gameObject.AddComponent<VerticalLayoutGroup>(); v.spacing = 8; v.childControlHeight = true; v.childControlWidth = true; v.childForceExpandHeight = false; v.childForceExpandWidth = true;
            var fit = _list.gameObject.AddComponent<ContentSizeFitter>(); fit.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            sr.viewport = vp; sr.content = _list; sr.horizontal = false; sr.vertical = true; sr.movementType = ScrollRect.MovementType.Clamped; sr.scrollSensitivity = 40f;
            RebuildRows();

            var footer = GMUIKit.Rect(box, "Footer", new Vector2(0, 0.015f), new Vector2(1, 0.11f));
            var h = footer.gameObject.AddComponent<HorizontalLayoutGroup>(); h.spacing = 40; h.childAlignment = TextAnchor.MiddleCenter; h.childControlWidth = true; h.childControlHeight = true; h.childForceExpandWidth = false; h.childForceExpandHeight = false;
            GMUIKit.Button(footer, "RESET ALL", GMUIKit.Toxic, ResetAll, 60f, 26, 360f);
            GMUIKit.Button(footer, "DONE", GMUIKit.Pink, Close, 60f, 26, 360f);
            if (_first != null && EventSystem.current != null) EventSystem.current.SetSelectedGameObject(_first.gameObject);
        }

        void RebuildRows()
        {
            for (int i = _list.childCount - 1; i >= 0; i--) Destroy(_list.GetChild(i).gameObject);
            _first = null;
            foreach (var row in GMBindings.Rebindable)
            {
                string action = row[0], pretty = row[1];
                var events = GMBindings.EventsFor(action);
                for (int p = 0; p < 2; p++)
                {
                    bool pad = p == 1;
                    int idx = -1;
                    for (int i = 0; i < events.Count; i++) if (events[i].IsPad == pad) { idx = i; break; }
                    var r = GMUIKit.Rect(_list, "Row_" + action + (pad ? "_PAD" : "_KB"), Vector2.zero, Vector2.one);
                    var hl = r.gameObject.AddComponent<HorizontalLayoutGroup>(); hl.spacing = 20; hl.childAlignment = TextAnchor.MiddleLeft; hl.childControlWidth = true; hl.childControlHeight = true; hl.childForceExpandWidth = false; hl.childForceExpandHeight = false;
                    var rle = r.gameObject.AddComponent<LayoutElement>(); rle.minHeight = 58; rle.preferredHeight = 58;
                    var holder = GMUIKit.Rect(r, "Name", Vector2.zero, Vector2.one);
                    var le = holder.gameObject.AddComponent<LayoutElement>(); le.preferredWidth = 760; le.preferredHeight = 54;
                    GMUIKit.Label(holder, pretty + (pad ? "   [PAD]" : "   [KB+M]"), 26, pad ? GMUIKit.Cyan : Color.white, TextAnchor.MiddleLeft, FontStyle.Normal);
                    string shown = idx >= 0 ? GMBindings.Describe(events[idx]) : "—";
                    string boundAction = action; int boundIndex = idx; bool boundPad = pad;
                    Button b = null;
                    b = GMUIKit.Button(r, shown, GMUIKit.Pink, () => StartRebind(boundAction, boundIndex, boundPad, b), 54f, 24, 440f);
                    if (_first == null) _first = b;
                }
            }
        }

        void StartRebind(string action, int index, bool pad, Button b)
        {
            if (_listenLabel != null) return;
            _listenAction = action; _listenIndex = index; _listenPad = pad; _listenLabel = b.GetComponentInChildren<Text>(); _startFrame = Time.frameCount;
            _listenLabel.text = pad ? "PRESS A BUTTON…" : "PRESS A KEY…";
            _hint.text = "Listening for " + (pad ? "a gamepad button or trigger" : "a key or mouse button") + ". Esc cancels.";
        }

        void Update()
        {
            if (_rebuildNext) { _rebuildNext = false; RebuildRows(); }
            if (_listenLabel == null)
            {
                // menu_back: Esc / Backspace / pad B
                if (Input.GetKeyDown(KeyCode.Escape) || Input.GetKeyDown(KeyCode.Backspace) || Input.GetKeyDown(KeyCode.JoystickButton1)) Close();
                return;
            }
            if (Time.frameCount == _startFrame) return;           // the click that started the rebind
            if (Input.GetKeyDown(KeyCode.Escape)) { Finish(null, false); return; }
            if (_listenPad)
            {
                for (int i = 0; i < 20; i++) if (Input.GetKeyDown(KeyCode.JoystickButton0 + i)) { Finish(Bind.Pad(i), true); return; }
                for (int a = 0; a < 4; a++) for (int s = -1; s <= 1; s += 2) if (GMBindings.AxisEdge(a, s)) { Finish(Bind.Axis(a, s), true); return; }
            }
            else
            {
                if (_keys == null) { var l = new List<KeyCode>(); foreach (KeyCode k in Enum.GetValues(typeof(KeyCode))) if (k != KeyCode.None && (int)k < (int)KeyCode.Mouse0) l.Add(k); _keys = l.ToArray(); }
                foreach (var k in _keys) if (Input.GetKeyDown(k)) { Finish(Bind.Key(k), true); return; }
                for (int m = 0; m < 5; m++) if (Input.GetMouseButtonDown(m)) { Finish(Bind.Mouse(m), true); return; }
            }
        }

        void Finish(Bind? accepted, bool apply)
        {
            if (accepted.HasValue && apply) { GMBindings.Replace(_listenAction, _listenIndex, accepted.Value); GMBindings.Save(); }
            _listenLabel = null; _hint.text = Hint; _rebuildNext = true;   // _rebuild_rows.call_deferred()
        }

        void ResetAll() { GMBindings.ResetOverrides(); RebuildRows(); }

        public void Close()
        {
            ClosedFrame = Time.frameCount;
            AnyOpen = false;
            var c = Closed; Closed = null;
            Destroy(gameObject);
            c?.Invoke();
        }

        void OnDestroy() { AnyOpen = false; }
    }
}
