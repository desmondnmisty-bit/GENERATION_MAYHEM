// Copyright Dark Logic Studios. Generation Mayhem.
// Misty's Oct 30 Dock Contracts HUD (art cut from GM_HUD_sheet_misty.jpg), mirroring Godot scripts/ui/dock_contracts_hud.gd:
// title plate, chaos plate + score, radar, the Vixen panel (HP / 17-slot combo / speed / chaos ring), Kailee mini bar,
// ally callouts and the six touch buttons. Layout follows hud.js on a 1920x1080 "expand" canvas (Godot canvas_items/expand).
// MatchHUD keeps the subtitles, banners, wave count and end panel.

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using GenerationMayhem.Combat;
using GenerationMayhem.Player;

namespace GenerationMayhem.Match
{
    public class DockContractsHUD : MonoBehaviour
    {
        const string Art = "DockContracts/UI/";
        const float S = 0.75f, PanelW = 813f, PanelH = 286f;
        struct BarGeo { public float x0, x1, y0, y1, baked, cap, a, b; }
        static readonly BarGeo Pink = new BarGeo { x0 = 452, x1 = 788, y0 = 119, y1 = 161, baked = 751, cap = 8, a = 470, b = 700 };
        static readonly BarGeo CyanBar = new BarGeo { x0 = 292, x1 = 785, y0 = 249, y1 = 282, baked = 538, cap = 8, a = 330, b = 520 };
        const float SegX0 = 308f, SegPitch = 27.35f, SegW = 22f, SegY0 = 195f, SegY1 = 233f, SegLitX = 416f, SegEndX = 527f; const int SegN = 17;
        const float RingCX = 926.3f, RingCY = 194.1f, RingR0 = 67f, RingR1 = 88f, RadarCX = 209.6f, RadarCY = 208.5f, RadarR = 138f;
        static readonly string[] Buttons = { "slingshot", "scream", "drift", "brake", "pause", "volume" };
        static readonly Dictionary<string, float> ButtonNat = new Dictionary<string, float> { { "slingshot", 118 }, { "scream", 120 }, { "drift", 123 }, { "brake", 122 }, { "pause", 120 }, { "volume", 123 } };
        static readonly Dictionary<string, string> ButtonAction = new Dictionary<string, string> { { "slingshot", "shatter_slingshot" }, { "scream", "sonic_scream" }, { "drift", "drift" }, { "brake", "brake" }, { "pause", "pause" } };
        static readonly HashSet<string> ButtonHold = new HashSet<string> { "drift", "brake" };

        [Header("Refs")]
        public DockContractsKit kit; public SkatePawnController vixen; public Health vixenHealth; public MomsChaosMeter chaos; public AllyAI[] allies; public MatchHUD matchHud;
        [Tooltip("Hyperdrive only: its level strip and MOM'S FRENZY strip move out of the Dock Contracts art.")] public bool hyperdrive;
        [Header("Tuning")]
        public float radarRange = 40f, speedFull = 11f;
        public Color scoreColor = new Color(1f, 0.36f, 0.576f), enemyDot = new Color(1f, 0.882f, 0.29f), bossDot = new Color(1f, 0.478f, 0.102f);
        public Color kaileeDot = new Color(0.208f, 0.949f, 1f), paytonDot = new Color(0.69f, 0.486f, 1f), briannaDot = new Color(0.176f, 1f, 0.62f), ringDim = new Color(0.031f, 0.008f, 0.047f, 0.8f);

        public bool Muted { get; private set; }
        readonly Dictionary<string, Texture2D> _tex = new Dictionary<string, Texture2D>();
        RectTransform _root, _panel, _radarDots; RawImage _title, _chaosPlate, _radar, _panelBase; Text _score, _surge, _kaileeLabel, _calloutTitle, _calloutSub;
        RawImage _pinkBody, _pinkCap, _cyanBody, _cyanCap; readonly RawImage[] _segs = new RawImage[SegN]; Image _ringDim, _glowA, _glowB; RectTransform _glow;
        Image _kaileeBack; RawImage _kaileeFill; RectTransform _callout; CanvasGroup _calloutGroup;
        readonly Dictionary<string, RawImage> _buttons = new Dictionary<string, RawImage>(); readonly HashSet<string> _down = new HashSet<string>();
        readonly List<Image> _dots = new List<Image>(); Sprite _dotSprite;
        float _u = 1f, _panelK = 1f, _glowFlash, _calloutUntil, _scorePopAt = -1f, _surgeAt = -1f, _kaileeW; int _lastScore = -1; Vector2 _surgeBase, _lastSize;
        Canvas _canvas;

        void Awake()
        {
            foreach (var n in new[] { "title", "chaos", "radar", "panel_base_vixen", "panel_art", "btn_slingshot", "btn_scream", "btn_drift", "btn_brake", "btn_pause", "btn_volume" }) _tex[n] = Resources.Load<Texture2D>(Art + n);
            Build();
        }
        void OnEnable() { MomsChaosMeter.Surge += OnSurge; DockContractsKit.AllyCallout += OnCallout; }
        void OnDisable() { MomsChaosMeter.Surge -= OnSurge; DockContractsKit.AllyCallout -= OnCallout; foreach (var n in _down) if (ButtonAction.TryGetValue(n, out var a)) DockContractsInput.Release(a); }

        void Start()
        {
            if (kit == null) kit = DockContractsKit.Instance;
            if (vixen == null) vixen = FindFirstObjectByType<SkatePawnController>();
            if (vixen != null && vixenHealth == null) vixenHealth = vixen.GetComponent<Health>();
            if (chaos == null) chaos = MomsChaosMeter.Instance;
            if (allies == null || allies.Length == 0)
            {
                var all = new List<AllyAI>(FindObjectsByType<AllyAI>(FindObjectsSortMode.None));
                all.Sort((a, b) => a.role.CompareTo(b.role)); allies = all.ToArray();
            }
            if (matchHud == null) matchHud = FindFirstObjectByType<MatchHUD>();
            if (matchHud != null) matchHud.ApplyDockContractsSkin();
            if (FindFirstObjectByType<EventSystem>() == null) { var es = new GameObject("EventSystem"); es.AddComponent<EventSystem>(); es.AddComponent<StandaloneInputModule>(); }
            Layout();
        }

        Texture2D T(string n) => _tex.TryGetValue(n, out var t) ? t : null;
        Vector2 Nat(string n) { var t = T(n); return t != null ? new Vector2(t.width, t.height) : new Vector2(100, 100); }
        static RectTransform NewRect(string name, Transform parent)
        {
            var go = new GameObject(name, typeof(RectTransform)); var rt = (RectTransform)go.transform; rt.SetParent(parent, false);
            rt.anchorMin = rt.anchorMax = new Vector2(0, 1); rt.pivot = new Vector2(0, 1); return rt;
        }
        RawImage Raw(string tex, string name, Transform parent) { var r = NewRect(name, parent).gameObject.AddComponent<RawImage>(); r.texture = T(tex); r.raycastTarget = false; return r; }
        Text Txt(string name, Transform parent, Color c, int outline, Color outlineColor, TextAnchor a = TextAnchor.UpperCenter)
        {
            var t = NewRect(name, parent).gameObject.AddComponent<Text>(); t.font = GenerationMayhem.UI.GMUIKit.Font; t.fontStyle = FontStyle.Bold; t.color = c; t.alignment = a; t.raycastTarget = false;
            t.horizontalOverflow = HorizontalWrapMode.Overflow; t.verticalOverflow = VerticalWrapMode.Overflow;
            if (outline > 0) { var o = t.gameObject.AddComponent<Outline>(); o.effectColor = outlineColor; o.effectDistance = new Vector2(outline / 4f, -outline / 4f); }
            return t;
        }
        static void Place(RectTransform rt, float left, float top, float w, float h) { rt.anchoredPosition = new Vector2(Mathf.Round(left), -Mathf.Round(top)); rt.sizeDelta = new Vector2(Mathf.Round(w), Mathf.Round(h)); }
        static void Box(Graphic g, float left, float top, float w, Vector2 nat) => Place(g.rectTransform, left, top, w, w * nat.y / nat.x);

        static Texture2D Disc(int size, float inner, float outer)
        {
            var t = new Texture2D(size, size, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp }; float c = (size - 1) * 0.5f;
            for (int y = 0; y < size; y++) for (int x = 0; x < size; x++) { float r = Mathf.Sqrt((x - c) * (x - c) + (y - c) * (y - c)) / c; float a = Mathf.Clamp01((outer - r) * c) * Mathf.Clamp01((r - inner) * c + (inner <= 0f ? 1f : 0f)); t.SetPixel(x, y, new Color(1, 1, 1, a)); }
            t.Apply(); return t;
        }
        static Sprite SpriteOf(Texture2D t) => Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f));
        /// <summary>The three glow arcs (outer 4 px, halo 6 px at 40%, inner 3 px) baked into one texture; colours come from the vertex tint.</summary>
        static Texture2D GlowRings(int size, bool inner)
        {
            var t = new Texture2D(size, size, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp }; float c = (size - 1) * 0.5f, R = c; float px = size / 200f;
            for (int y = 0; y < size; y++) for (int x = 0; x < size; x++)
            {
                float r = Mathf.Sqrt((x - c) * (x - c) + (y - c) * (y - c)); float a;
                if (inner) a = Mathf.Clamp01(1.5f * px - Mathf.Abs(r - (R - 6f * px)));
                else a = Mathf.Max(Mathf.Clamp01(2f * px - Mathf.Abs(r - (R - 2f * px))), 0.4f * Mathf.Clamp01(3f * px - Mathf.Abs(r - (R + 2f * px))));
                t.SetPixel(x, y, new Color(1, 1, 1, a));
            }
            t.Apply(); return t;
        }

        void Build()
        {
            var cgo = new GameObject("DC_Canvas"); cgo.transform.SetParent(transform, false);
            _canvas = cgo.AddComponent<Canvas>(); _canvas.renderMode = RenderMode.ScreenSpaceOverlay; _canvas.sortingOrder = 51;
            var scaler = cgo.AddComponent<CanvasScaler>(); scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize; scaler.referenceResolution = new Vector2(1920, 1080);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand; // Godot canvas_items + expand: scale = min(W/1920, H/1080)
            cgo.AddComponent<GraphicRaycaster>();
            _root = NewRect("DC_Root", cgo.transform); _root.anchorMin = Vector2.zero; _root.anchorMax = Vector2.one; _root.pivot = new Vector2(0.5f, 0.5f); _root.offsetMin = _root.offsetMax = Vector2.zero;
            _title = Raw("title", "Title", _root); _chaosPlate = Raw("chaos", "ChaosPlate", _root);
            _score = Txt("Score", _root, scoreColor, 6, Color.black); _score.text = "000000";
            var sh = _score.gameObject.AddComponent<Shadow>(); sh.effectColor = new Color(1f, 0.12f, 0.416f, 0.8f); sh.effectDistance = new Vector2(1, -1);
            _radar = Raw("radar", "Radar", _root); _radarDots = NewRect("RadarDots", _root);
            _dotSprite = SpriteOf(Disc(64, 0f, 1f));
            _panel = NewRect("VixenPanel", _root);
            _panelBase = Raw("panel_base_vixen", "Base", _panel);
            _pinkBody = Raw("panel_art", "HP", _panel); _pinkCap = Raw("panel_art", "HPCap", _panel); _cyanBody = Raw("panel_art", "Speed", _panel); _cyanCap = Raw("panel_art", "SpeedCap", _panel);
            for (int i = 0; i < SegN; i++) _segs[i] = Raw("panel_art", "Seg" + i, _panel);
            _ringDim = NewRect("RingDim", _panel).gameObject.AddComponent<Image>(); _ringDim.sprite = SpriteOf(Disc(256, RingR0 / RingR1, 1f)); _ringDim.color = ringDim; _ringDim.raycastTarget = false;
            _ringDim.type = Image.Type.Filled; _ringDim.fillMethod = Image.FillMethod.Radial360; _ringDim.fillOrigin = (int)Image.Origin360.Top; _ringDim.fillClockwise = true;
            _glow = NewRect("RingGlow", _root); _glow.pivot = new Vector2(0.5f, 0.5f);
            _glowA = NewRect("Outer", _glow).gameObject.AddComponent<Image>(); _glowA.sprite = SpriteOf(GlowRings(256, false)); _glowA.raycastTarget = false;
            _glowB = NewRect("Inner", _glow).gameObject.AddComponent<Image>(); _glowB.sprite = SpriteOf(GlowRings(256, true)); _glowB.raycastTarget = false;
            foreach (var g in new[] { _glowA, _glowB }) { var r = g.rectTransform; r.anchorMin = Vector2.zero; r.anchorMax = Vector2.one; r.offsetMin = new Vector2(-4, -4); r.offsetMax = new Vector2(4, 4); }
            _surge = Txt("Surge", _root, new Color(1f, 0.878f, 0.439f), 4, new Color(1f, 0.24f, 0.12f), TextAnchor.MiddleCenter); _surge.color = new Color(1f, 0.878f, 0.439f, 0f);
            _kaileeLabel = Txt("KaileeLabel", _root, new Color(1f, 0.69f, 0.439f), 3, Color.black, TextAnchor.UpperLeft); _kaileeLabel.text = "KAILEE"; _kaileeLabel.fontSize = 11;
            _kaileeBack = NewRect("KaileeBar", _root).gameObject.AddComponent<Image>(); _kaileeBack.color = new Color(0.039f, 0.016f, 0.031f, 0.8f); _kaileeBack.raycastTarget = false;
            var grad = new Texture2D(64, 1, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
            for (int x = 0; x < 64; x++) grad.SetPixel(x, 0, Color.Lerp(new Color(1f, 0.353f, 0.122f), new Color(1f, 0.69f, 0.439f), x / 63f)); grad.Apply();
            _kaileeFill = NewRect("Fill", _kaileeBack.transform).gameObject.AddComponent<RawImage>(); _kaileeFill.texture = grad; _kaileeFill.raycastTarget = false;
            _callout = NewRect("Callout", _root); _calloutGroup = _callout.gameObject.AddComponent<CanvasGroup>(); _calloutGroup.alpha = 0f; _calloutGroup.blocksRaycasts = false;
            var vl = _callout.gameObject.AddComponent<VerticalLayoutGroup>(); vl.childAlignment = TextAnchor.MiddleCenter; vl.childControlHeight = false; vl.childControlWidth = true; vl.childForceExpandHeight = false;
            _calloutTitle = Txt("Title", _callout, Color.white, 6, Color.black, TextAnchor.MiddleCenter); _calloutSub = Txt("Sub", _callout, Color.white, 6, Color.black, TextAnchor.MiddleCenter);
            foreach (var n in Buttons)
            {
                var b = Raw("btn_" + n, "Btn_" + n, _root); b.raycastTarget = true; b.rectTransform.pivot = new Vector2(0.5f, 0.5f);
                var et = b.gameObject.AddComponent<EventTrigger>(); string nn = n;
                var down = new EventTrigger.Entry { eventID = EventTriggerType.PointerDown }; down.callback.AddListener(_ => OnButton(nn, true)); et.triggers.Add(down);
                var up = new EventTrigger.Entry { eventID = EventTriggerType.PointerUp }; up.callback.AddListener(_ => OnButton(nn, false)); et.triggers.Add(up);
                _buttons[n] = b;
            }
        }

        /// <summary>hud.js layout(): landscape u = clamp(min(vw / 1150, vh / 640), 0.55, 1.15); portrait u = clamp(vw / 760, 0.4, 0.8).</summary>
        void Layout()
        {
            Canvas.ForceUpdateCanvases();
            Vector2 vs = _root.rect.size; _lastSize = new Vector2(Screen.width, Screen.height);
            float vw = vs.x, vh = vs.y; bool portrait = vh > vw * 1.05f; const float m = 10f;
            Vector2 tr = Nat("title"), cr = Nat("chaos"), rr = Nat("radar"); const float titleTop = 6f;
            float titleW, titleLeft, chaosW, chaosL, chaosT, radarW, panelW, tile; int cols;
            if (!portrait)
            {
                _u = Mathf.Clamp(Mathf.Min(vw / 1150f, vh / 640f), 0.55f, 1.15f); titleW = 300f * _u; titleLeft = (vw - titleW) / 2f; chaosW = 190f * _u; chaosL = titleLeft + titleW + 2f * _u;
                chaosT = titleTop + 0.08f * titleW * tr.y / tr.x; radarW = 200f * _u; panelW = 430f * _u * 0.6f; tile = Mathf.Max(46f, 63f * _u); cols = 3;
            }
            else
            {
                _u = Mathf.Clamp(vw / 760f, 0.4f, 0.8f); titleW = 0.4f * vw; titleLeft = 8f; chaosW = 0.27f * vw; chaosL = 8f + (titleW - chaosW) / 2f; chaosT = titleTop + titleW * tr.y / tr.x + 2f;
                radarW = 0.3f * vw; panelW = Mathf.Min(0.62f * vw, 430f) * 0.6f; tile = Mathf.Max(46f, Mathf.Min(56f, 0.14f * vw)); cols = 2;
            }
            float chaosH = chaosW * cr.y / cr.x;
            Box(_title, titleLeft, titleTop, titleW, tr); Box(_chaosPlate, chaosL, chaosT, chaosW, cr);
            float fs = Mathf.Max(14f, chaosW * 0.17f);
            Place(_score.rectTransform, chaosL, chaosT + chaosH + 1f, chaosW, fs * 1.2f); _score.fontSize = Mathf.RoundToInt(fs); _score.rectTransform.pivot = new Vector2(0.5f, 0.5f);
            Place(_score.rectTransform, chaosL + chaosW * 0.5f, chaosT + chaosH + 1f + fs * 0.6f, chaosW, fs * 1.2f);
            float radarL = vw - radarW - 6f; Box(_radar, radarL, 6f, radarW, rr); Place(_radarDots, radarL, 6f, radarW, radarW * rr.y / rr.x);
            float tlLeft = m, tlTop = m; if (portrait) { tlLeft = 8f; tlTop = chaosT + chaosH + fs + 8f; }
            float panelL = tlLeft - 4f, panelT = tlTop + 42f; _panelK = panelW / PanelW; Place(_panel, panelL, panelT, panelW, panelW * PanelH / PanelW);
            Place(_panelBase.rectTransform, 0, 0, PanelW * _panelK, PanelH * _panelK); _panelBase.uvRect = new Rect(0, 0, 1, 1);
            float rk = S * _panelK; Place(_ringDim.rectTransform, (RingCX - RingR1) * rk, (RingCY - RingR1) * rk, RingR1 * 2f * rk, RingR1 * 2f * rk);
            float ringR = (RingR1 + 6f) * S * _panelK, gx = panelL + RingCX * S * _panelK, gy = panelT + RingCY * S * _panelK;
            Place(_glow, gx, gy, ringR * 2f, ringR * 2f); _glow.anchoredPosition = new Vector2(gx, -gy);
            _surgeBase = new Vector2(gx, -(gy - ringR * 2.1f + ringR * 0.6f));
            _surge.rectTransform.pivot = new Vector2(0.5f, 0.5f); _surge.rectTransform.sizeDelta = new Vector2(ringR * 2f, ringR * 1.2f); _surge.rectTransform.anchoredPosition = _surgeBase; _surge.fontSize = Mathf.RoundToInt(Mathf.Max(22f, ringR * 1.1f));
            float gap = Mathf.Max(3f, tile * 0.04f); int rows = Mathf.CeilToInt(6f / cols); float btnW = cols * tile + (cols - 1) * gap, btnH = rows * tile + (rows - 1) * gap, x0 = vw - m - btnW, y0 = vh - m - btnH;
            for (int i = 0; i < Buttons.Length; i++)
            {
                string n = Buttons[i]; int c = i % cols, r = i / cols; float w = tile * ButtonNat[n] / 120f; var nat = Nat("btn_" + n); float h = w * nat.y / nat.x;
                var rt = _buttons[n].rectTransform; rt.sizeDelta = new Vector2(Mathf.Round(w), Mathf.Round(h));
                rt.anchoredPosition = new Vector2(Mathf.Round(x0 + c * (tile + gap) + (tile - w) / 2f) + w * 0.5f, -(Mathf.Round(y0 + r * (tile + gap)) + h * 0.5f));
            }
            float panelH = panelW * PanelH / PanelW, kw = Mathf.Max(90f, panelW * 0.5f), kTop = panelT + panelH + 2f;
            Place(_kaileeLabel.rectTransform, panelL + panelW * 0.28f, kTop, kw, 13f);
            _kaileeW = Mathf.Round(kw); Place(_kaileeBack.rectTransform, panelL + panelW * 0.28f, kTop + 14f, _kaileeW, 7f);
            float calloutY = vh * 0.19f;
            if (hyperdrive)
            {
                float belowTitle = titleTop + titleW * tr.y / tr.x + 6f;
                float k = Screen.height / Mathf.Max(1f, vh); // design px -> screen px for the OnGUI HyperdriveHUD
                GenerationMayhem.Hyperdrive.HyperdriveHUD.DockContractsLayout = new Vector2(tlLeft * k, (kTop + 26f) * k);
                calloutY = Mathf.Max(vh * 0.19f, belowTitle + 130f);
            }
            Place(_callout, 0f, calloutY, vw, 80f * _u);
            _calloutTitle.fontSize = Mathf.RoundToInt(30f * _u); _calloutSub.fontSize = Mathf.RoundToInt(15f * _u);
            _calloutTitle.rectTransform.sizeDelta = new Vector2(vw, 30f * _u * 1.3f); _calloutSub.rectTransform.sizeDelta = new Vector2(vw, 15f * _u * 1.3f);
            if (matchHud != null) matchHud.PlaceWaveCount(new Vector2(tlLeft, tlTop), new Vector2(Mathf.Max(120f, (vw - titleW) / 2f - 20f), 30f));
            DrawPanel(1f, 0f, 0f, 0);
        }

        void Update()
        {
            if (Screen.width != (int)_lastSize.x || Screen.height != (int)_lastSize.y) Layout();
            _root.gameObject.SetActive(matchHud == null || matchHud.isActiveAndEnabled);
            if (vixen == null || vixenHealth == null) return;
            float hp = vixenHealth.Normalized, spd = Mathf.Clamp01(vixen.PlanarSpeed / speedFull), cv = chaos != null ? chaos.Normalized : 0f; int cmb = kit != null ? kit.Combo : 0;
            DrawPanel(hp, spd, cv, cmb);
            bool full = chaos != null && chaos.IsFull;
            _glowFlash = Mathf.Max(0f, _glowFlash - Time.deltaTime / 0.9f);
            float steady = full ? 0.25f + 0.75f * Mathf.PingPong(Time.time / 0.55f, 1f) : 0f, ga = Mathf.Max(steady, _glowFlash);
            Color outer = Color.Lerp(new Color(1f, 0.122f, 0.812f, 0.9f), new Color(1f, 0.35f, 0.16f, 1f), _glowFlash), inner = Color.Lerp(new Color(0.314f, 0.941f, 1f, 0.6f), new Color(1f, 0.86f, 0.31f, 0.9f), _glowFlash);
            _glowA.color = new Color(outer.r, outer.g, outer.b, outer.a * ga); _glowB.color = new Color(inner.r, inner.g, inner.b, inner.a * ga); _glow.localScale = Vector3.one * (1f + 0.35f * _glowFlash);
            int sc = kit != null ? kit.Score : 0;
            if (sc != _lastScore) { _score.text = sc.ToString().PadLeft(Mathf.Max(6, sc.ToString().Length), '0'); if (_lastScore >= 0) _scorePopAt = Time.unscaledTime; _lastScore = sc; }
            if (_scorePopAt >= 0f) { float u = Mathf.Clamp01((Time.unscaledTime - _scorePopAt) / 0.25f); _score.rectTransform.localScale = Vector3.one * (1.25f - 0.25f * (1f - (1f - u) * (1f - u))); if (u >= 1f) _scorePopAt = -1f; }
            TickSurge();
            var kai = allies != null && allies.Length > 0 ? allies[0] : null;
            if (kai != null && kai.Hp != null)
            {
                var kh = kai.Hp; float kf = kh.IsDown ? 1f - kh.DownedTimeLeft / Mathf.Max(0.01f, kh.downedRecoverSeconds) : kh.Normalized;
                var fr = _kaileeFill.rectTransform; fr.sizeDelta = new Vector2(Mathf.Round(Mathf.Clamp01(kf) * _kaileeW), 7f);
                _kaileeFill.color = kh.IsDown ? new Color(0.46f, 0.33f, 0.33f) : Color.white;
                _kaileeLabel.text = kh.IsDown ? "KAILEE DOWN " + Mathf.CeilToInt(kh.DownedTimeLeft) + "s" : "KAILEE";
            }
            _calloutGroup.alpha = Mathf.Clamp01((_calloutUntil - Time.time) / 0.25f);
            StyleButton("slingshot", full, !full); StyleButton("scream", false, kit != null && kit.ScreamCd > 0.05f); StyleButton("volume", false, Muted);
            DrawRadar();
        }

        void StyleButton(string n, bool glowing, bool dim)
        {
            var b = _buttons[n];
            if (_down.Contains(n)) { b.color = new Color(1.35f, 1.35f, 1.35f); b.rectTransform.localScale = Vector3.one * 0.92f; return; }
            b.rectTransform.localScale = Vector3.one;
            if (glowing) { float p = Mathf.PingPong(Time.time / 0.6f, 1f); b.color = new Color(1f + 0.2f * p, 1f + 0.05f * p, 1f + 0.2f * p); }
            else b.color = dim ? new Color(0.55f, 0.55f, 0.55f) : Color.white;
        }

        void OnButton(string n, bool pressed)
        {
            if (n == "volume") { if (pressed) ToggleMute(); return; }
            if (n == "pause") { if (pressed) { _down.Add(n); Time.timeScale = Time.timeScale > 0f ? 0f : 1f; Invoke(nameof(ReleasePause), 0.07f); } return; }
            string action = ButtonAction[n];
            if (pressed) { _down.Add(n); DockContractsInput.Press(action); if (!ButtonHold.Contains(n)) StartCoroutine(ReleaseLater(n, action)); }
            else if (ButtonHold.Contains(n)) { _down.Remove(n); DockContractsInput.Release(action); }
        }
        void ReleasePause() => _down.Remove("pause");
        System.Collections.IEnumerator ReleaseLater(string n, string action) { yield return new WaitForSecondsRealtime(0.07f); _down.Remove(n); DockContractsInput.Release(action); }
        void ToggleMute() { Muted = !Muted; AudioListener.volume = Muted ? 0f : 1f; }
        void LateUpdate() { if (Input.GetKeyDown(KeyCode.M)) ToggleMute(); }

        void OnSurge(float amount, Transform who)
        {
            _glowFlash = 1f; int pts = Mathf.RoundToInt(amount * 100f); if (pts <= 0) return;
            _surge.text = "+" + pts; _surgeAt = Time.unscaledTime;
        }
        void TickSurge()
        {
            if (_surgeAt < 0f) return; float t = Time.unscaledTime - _surgeAt, sc, dy, a;
            if (t < 0.98f) { float u = t / 0.98f; sc = 1.6f - 0.5f * u; dy = 8f - 12f * u; a = 1f; }
            else if (t < 1.4f) { float u = (t - 0.98f) / 0.42f; sc = 1.1f; dy = -4f - 10f * u; a = 1f - u; }
            else { var c0 = _surge.color; c0.a = 0f; _surge.color = c0; _surgeAt = -1f; return; }
            var c = _surge.color; c.a = a; _surge.color = c; _surge.rectTransform.anchoredPosition = _surgeBase + new Vector2(0f, -dy); _surge.rectTransform.localScale = Vector3.one * sc;
        }
        void OnCallout(string title, string sub, Color c, float seconds)
        {
            _calloutTitle.text = title; _calloutSub.text = sub; _calloutSub.color = c;
            var o = _calloutTitle.GetComponent<Outline>(); if (o != null) o.effectColor = Color.Lerp(c, Color.black, 0.6f);
            _calloutUntil = Time.time + seconds;
        }

        // ---------------- drawing ----------------
        void FillBar(RawImage body, RawImage cap, BarGeo g, float frac)
        {
            var art = T("panel_art"); float f = Mathf.Clamp01(frac), w = (g.x1 - g.x0) * f; bool show = w >= 1f && art != null;
            body.enabled = cap.enabled = show; if (!show) return;
            float k = _panelK, y0 = g.y0 * S, h = (g.y1 - g.y0) * S, capW = Mathf.Min(g.cap, w) * S, dx = g.x0 * S, aw = art.width, ah = art.height;
            Place(body.rectTransform, dx * k, y0 * k, Mathf.Max(0f, w * S - capW + 1f) * k, h * k);
            body.uvRect = new Rect(g.a * S / aw, 1f - (y0 + h) / ah, (g.b - g.a) * S / aw, h / ah);
            Place(cap.rectTransform, (dx + w * S - capW) * k, y0 * k, capW * k, h * k);
            cap.uvRect = new Rect((g.baked - g.cap) * S / aw, 1f - (y0 + h) / ah, capW / aw, h / ah);
        }
        void DrawPanel(float hp, float speed, float chaosV, int combo)
        {
            FillBar(_pinkBody, _pinkCap, Pink, hp); FillBar(_cyanBody, _cyanCap, CyanBar, speed);
            var art = T("panel_art"); int lit = Mathf.Clamp(combo, 0, SegN); float sy = SegY0 * S, sh = (SegY1 - SegY0) * S, k = _panelK;
            for (int i = 0; i < SegN; i++)
            {
                var s = _segs[i]; s.enabled = i < lit && art != null; if (!s.enabled) continue;
                float sx = i == lit - 1 ? SegEndX : SegLitX;
                Place(s.rectTransform, (SegX0 + SegPitch * i) * S * k, sy * k, SegW * S * k, sh * k);
                s.uvRect = new Rect(sx * S / art.width, 1f - (sy + sh) / art.height, SegW * S / art.width, sh / art.height);
            }
            float f = Mathf.Clamp01(chaosV); _ringDim.enabled = f < 0.999f; _ringDim.fillAmount = 1f - f; _ringDim.color = ringDim;
        }
        void DrawRadar()
        {
            var cam = Camera.main; int used = 0;
            if (cam != null && vixen != null)
            {
                float k = _radarDots.rect.width / Nat("radar").x;
                Vector3 fwd = CombatQuery.Flat(cam.transform.forward); if (fwd.sqrMagnitude < 0.01f) fwd = Vector3.forward; fwd.Normalize();
                foreach (var h in Health.All)
                {
                    if (h == null || !h.IsAlive || h.Identity == null || h.team == Team.Family) continue;
                    if (h.Identity.role == GenerationMayhem.Traversal.FighterRole.Boss) Dot(ref used, k, h.transform.position, fwd, 8.5f, bossDot);
                    else Dot(ref used, k, h.transform.position, fwd, 5f, enemyDot);
                }
                if (allies != null) foreach (var a in allies)
                {
                    if (a == null || a.Hp == null || a.Hp.IsDown) continue;
                    Dot(ref used, k, a.transform.position, fwd, 5f, a.role == AllyRole.Kailee ? kaileeDot : (a.role == AllyRole.Payton ? paytonDot : briannaDot));
                }
            }
            for (int i = used; i < _dots.Count; i++) _dots[i].enabled = false;
        }
        void Dot(ref int used, float k, Vector3 p, Vector3 fwd, float r, Color c)
        {
            float dx = p.x - vixen.transform.position.x, dz = p.z - vixen.transform.position.z;
            float up = dx * fwd.x + dz * fwd.z, rt = dx * fwd.z - dz * fwd.x, d = Mathf.Sqrt(rt * rt + up * up);
            float kk = d > radarRange ? radarRange / d : 1f, sc = RadarR / radarRange, alpha = d > radarRange ? 0.55f : 1f;
            if (used >= _dots.Count) { var im = NewRect("Dot", _radarDots).gameObject.AddComponent<Image>(); im.sprite = _dotSprite; im.raycastTarget = false; im.rectTransform.pivot = new Vector2(0.5f, 0.5f); _dots.Add(im); }
            var dot = _dots[used++]; dot.enabled = true; dot.color = new Color(c.r, c.g, c.b, c.a * alpha);
            dot.rectTransform.sizeDelta = Vector2.one * (r * 2f + 1.5f) * k; dot.rectTransform.anchoredPosition = new Vector2((RadarCX + rt * kk * sc) * k, -(RadarCY - up * kk * sc) * k);
        }
    }
}
