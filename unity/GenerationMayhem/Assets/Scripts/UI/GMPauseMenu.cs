// Copyright Dark Logic Studios. Generation Mayhem.
// Pause menu (Misty 12-13 "add pause"): 1:1 layout + behavior port of Godot scripts/ui/pause_menu.gd; the web build's
// Game.pause() is the same. Esc / Start toggles RESUME / CONTROLS / LEVEL: DOCKYARD / LEVEL: HYPERDRIVE / QUIT TO MENU.
// Ignored while the remap overlay is open and while the match is over (Retry owns Start then).
// Input is read through GMBindings so the "pause" action can be rebound like in the other builds.

using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using GenerationMayhem.Match;

namespace GenerationMayhem.UI
{
    public class GMPauseMenu : MonoBehaviour
    {
        public static GMPauseMenu Instance { get; private set; }
        public bool IsPaused { get; private set; }

        GameObject _overlay;
        Button _resume;
        float _prevTimeScale = 1f;

        /// <summary>Touch / HUD PAUSE button (Dock Contracts HUD) and Esc / Start all go through here.</summary>
        public static void Toggle()
        {
            if (Instance == null || ControlsRemapOverlay.AnyOpen || MatchDirector.IsOver) return;
            if (Instance.IsPaused) Instance.Resume(); else Instance.Pause();
        }

        void Awake() { Instance = this; }
        void OnDestroy() { if (Instance == this) Instance = null; if (IsPaused) Release(); }

        void Update()
        {
            if (ControlsRemapOverlay.ClosedFrame == Time.frameCount) return;       // Esc that closed the remap overlay
            if (GMBindings.Down("pause")) Toggle();
        }

        public void Pause()
        {
            IsPaused = true;
            _prevTimeScale = Time.timeScale > 0f ? Time.timeScale : 1f;
            Time.timeScale = 0f; AudioListener.pause = true;
            GMBindings.GameplayEnabled = false;
            BuildOverlay();
        }

        public void Resume()
        {
            if (!IsPaused) return;
            IsPaused = false;
            Release();
            if (_overlay != null) Destroy(_overlay);
            _overlay = null;
        }

        void Release()
        {
            Time.timeScale = _prevTimeScale; AudioListener.pause = false;
            GMBindings.GameplayEnabled = true;
        }

        void QuitToMenu() { Resume(); GMFlow.GoStart(); }
        void GoDock() { Resume(); GMFlow.GoFight(); }
        void GoHyperdrive() { Resume(); GMFlow.GoHyperdrive(); }

        void BuildOverlay()
        {
            var canvas = GMUIKit.ExpandCanvas("PauseMenu", 300);
            _overlay = canvas.gameObject;
            var root = GMUIKit.Rect(canvas.transform, "PauseOverlay", Vector2.zero, Vector2.one);
            var stop = root.gameObject.AddComponent<Image>(); stop.color = new Color(0, 0, 0, 0);
            GMUIKit.Panel(root, "Dim", new Color(0, 0, 0, 0.8f), Vector2.zero, Vector2.one);
            GMUIKit.Panel(root, "Bolt", GMUIKit.Pink, new Vector2(0.3f, 0.72f), new Vector2(0.7f, 0.727f));
            GMUIKit.Label(GMUIKit.Rect(root, "Title", new Vector2(0, 0.74f), new Vector2(1, 0.86f)), "PAUSED", 84, GMUIKit.Pink);
            var col = GMUIKit.Rect(root, "Buttons", new Vector2(0.5f, 0.08f), new Vector2(0.5f, 0.7f), new Vector2(-260, 0), new Vector2(260, 0));
            var v = col.gameObject.AddComponent<VerticalLayoutGroup>(); v.spacing = 22; v.childAlignment = TextAnchor.UpperCenter; v.childForceExpandHeight = false; v.childControlHeight = true; v.childControlWidth = true;
            _resume = GMUIKit.Button(col, "RESUME", GMUIKit.Cyan, Resume, 72f, 36);
            GMUIKit.Button(col, "CONTROLS", GMUIKit.Pink, OpenControls, 72f, 36);
            GMUIKit.Button(col, "LEVEL: DOCKYARD", GMUIKit.Cyan, GoDock, 72f, 36);
            GMUIKit.Button(col, "LEVEL: HYPERDRIVE", GMUIKit.Pink, GoHyperdrive, 72f, 36);
            GMUIKit.Button(col, "QUIT TO MENU", GMUIKit.Toxic, QuitToMenu, 72f, 36);
            if (EventSystem.current != null) EventSystem.current.SetSelectedGameObject(_resume.gameObject);
        }

        void OpenControls()
        {
            var o = ControlsRemapOverlay.Open(_overlay.transform);
            o.Closed += () => { if (_resume != null && EventSystem.current != null) EventSystem.current.SetSelectedGameObject(_resume.gameObject); };
        }
    }
}
