// Copyright Dark Logic Studios. Generation Mayhem.
// Dock Contracts (Misty 12-13): every match scene (Dockyard / City Block match and Hyperdrive L2) gets the Dock Contracts kit
// and HUD, the same way Godot's dockyard.tscn and hyperdrive.tscn carry Systems/DockContractsKit + Systems/DockContractsHUD.
// Runs after each scene load so scenes saved before this change (e.g. the 383bcf0 copy) get them too.

using UnityEngine;
using UnityEngine.SceneManagement;
using GenerationMayhem.Player;

namespace GenerationMayhem.Match
{
    public static class DockContractsBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Init() { SceneManager.sceneLoaded -= OnLoaded; SceneManager.sceneLoaded += OnLoaded; Ensure(); }
        static void OnLoaded(Scene s, LoadSceneMode m) => Ensure();

        static void Ensure()
        {
            if (Object.FindFirstObjectByType<SkatePawnController>() == null) return;          // menus / intro: no Vixen
            if (Object.FindFirstObjectByType<GenerationMayhem.UI.GMPauseMenu>() == null) new GameObject("GMPauseMenu").AddComponent<GenerationMayhem.UI.GMPauseMenu>();
            if (Object.FindFirstObjectByType<DockContractsKit>() != null) return;
            var go = new GameObject("DockContracts");
            go.AddComponent<DockContractsKit>();
            var hud = go.AddComponent<DockContractsHUD>();
            hud.hyperdrive = Object.FindFirstObjectByType<GenerationMayhem.Hyperdrive.HyperdriveHUD>() != null || Object.FindFirstObjectByType<GenerationMayhem.Hyperdrive.MomsFrenzy>() != null;
        }
    }
}
