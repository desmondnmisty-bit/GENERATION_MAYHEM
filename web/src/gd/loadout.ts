// LoadoutCatalog (scripts/upgrades/loadout_catalog.gd) + GameFlow loadout state (session-wide, not saved) +
// UpgradeApplier (scripts/match/upgrade_applier.gd).
import type { SkatePawn } from './pawn';
import type { AllyAI } from './ai';

export enum UpgradeId { KAILEE_BLADE_HEAT, KAILEE_BLADE_QUICK, BRIANNA_COIL_OVERCHARGE, BRIANNA_COIL_RAPID, VIXEN_RESONATOR_PUNCH, VIXEN_RESONATOR_SNAP, VIXEN_WHEELS_PACE, PAYTON_DRUM_SHELLS }
const KAILEE_BLUE = [0.15, 0.45, 1], VIXEN_RED = [0.9, 0.12, 0.12], BRIANNA_GREEN = [0.1, 0.7, 0.4], PAYTON_YELLOW = [1, 0.85, 0.1];
/** id -> [owner, weapon, title, line, color] (dictionary order = enum order) */
const DEFS: [string, string, string, string, number[]][] = [
  ['Kailee', 'Thermal Blades', 'WHITE-HOT EDGE', 'Hotter. Stabbier.', KAILEE_BLUE],
  ['Kailee', 'Thermal Blades', 'QUICK DRAW', 'Faster than your mouth.', KAILEE_BLUE],
  ['Brianna', 'Thermal Coil Gauntlets', 'COIL OVERCHARGE', 'Coils are cooking.', BRIANNA_GREEN],
  ['Brianna', 'Thermal Coil Gauntlets', 'RAPID COIL', 'Click. Click. Boom.', BRIANNA_GREEN],
  ['Vixen', 'Sonic Resonator', 'RESONANT HITS', 'Feel that in your teeth.', VIXEN_RED],
  ['Vixen', 'Sonic Resonator', 'SNAP COMBO', "Blink and you're down.", VIXEN_RED],
  ['Vixen', 'Chaos Wheels', 'WHEELS PACE', 'Catch me.', VIXEN_RED],
  ['Payton', 'DRUM-100', 'BIG DRUM', 'Loading the big ones.', PAYTON_YELLOW],
];
const f1 = (v: number) => { const s = v.toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };
export const LoadoutCatalog = {
  MAX_LEVEL: 3, ids: DEFS.map((_, i) => i as UpgradeId),
  kaileeDamageMul: (l: number) => 1 + 0.25 * l, kaileeCooldownMul: (l: number) => Math.pow(0.85, l),
  ownerOf: (id: UpgradeId) => DEFS[id][0], weaponOf: (id: UpgradeId) => DEFS[id][1], titleOf: (id: UpgradeId) => DEFS[id][2], lineOf: (id: UpgradeId) => DEFS[id][3], colorOf: (id: UpgradeId) => DEFS[id][4],
  describe(id: UpgradeId, l: number): string {
    switch (id) {
      case UpgradeId.KAILEE_BLADE_HEAT: return `Blade dmg 14 → ${f1(14 * this.kaileeDamageMul(l))}`;
      case UpgradeId.KAILEE_BLADE_QUICK: return `Swing every 0.75s → ${(0.75 * this.kaileeCooldownMul(l)).toFixed(2)}s`;
      case UpgradeId.BRIANNA_COIL_OVERCHARGE: return `Bolt dmg 12 → ${f1(12 * (1 + 0.3 * l))}, range 11 → ${11 + 2 * l}`;
      case UpgradeId.BRIANNA_COIL_RAPID: return `Fire every 1.1s → ${(1.1 * Math.pow(0.82, l)).toFixed(2)}s`;
      case UpgradeId.VIXEN_RESONATOR_PUNCH: return `All Vixen hits +${20 * l}% (Heavy Kick 45 → ${Math.round(45 * (1 + 0.2 * l))})`;
      case UpgradeId.VIXEN_RESONATOR_SNAP: return `Windup/recovery -${Math.round((1 - Math.pow(0.88, l)) * 100)}%`;
      case UpgradeId.VIXEN_WHEELS_PACE: return `Top speed +${10 * l}%`;
      default: return `Shell dmg 15 → ${f1(15 * (1 + 0.25 * l))}, fire 1.6s → ${(1.6 * Math.pow(0.9, l)).toFixed(2)}s`;
    }
  },
  rollOffers(levels: Map<UpgradeId, number>, count = 3, rand: () => number = Math.random): UpgradeId[] {
    const pool = this.ids.filter((id) => (levels.get(id) ?? 0) < this.MAX_LEVEL); const out: UpgradeId[] = [];
    while (out.length < count && pool.length) { const i = Math.floor(rand() * pool.length); out.push(pool[i]); pool.splice(i, 1); }
    return out;
  },
};

/** GameFlow._loadout_levels / total_picks / loadout_changed (autoload: lives for the whole session) */
export const Loadout = {
  levels: new Map<UpgradeId, number>(), totalPicks: 0, listeners: new Set<() => void>(),
  level(id: UpgradeId) { return this.levels.get(id) ?? 0; },
  add(id: UpgradeId) { this.levels.set(id, Math.min(this.level(id) + 1, LoadoutCatalog.MAX_LEVEL)); this.totalPicks++; for (const f of this.listeners) f(); },
  reset() { this.levels.clear(); this.totalPicks = 0; for (const f of this.listeners) f(); },
  summary() { const p: string[] = []; for (const id of LoadoutCatalog.ids) { const l = this.level(id); if (l > 0) p.push(`${LoadoutCatalog.titleOf(id)} ${l}`); } return p.length ? p.join('  ') : 'No upgrades yet'; },
};

/** UpgradeApplier: captured ally bases, re-applied on loadout_changed. */
export class UpgradeApplier {
  private base = new Map<AllyAI, [number, number, number]>(); private off: () => void;
  constructor(public vixen: SkatePawn, public allies: AllyAI[]) {
    for (const a of allies) this.base.set(a, [a.attackRange, a.damage, a.cooldown]);
    const f = () => this.apply(); Loadout.listeners.add(f); this.off = () => Loadout.listeners.delete(f);
    this.apply();
  }
  dispose() { this.off(); }
  apply() {
    const dmg = 1 + 0.2 * Loadout.level(UpgradeId.VIXEN_RESONATOR_PUNCH), spd = Math.pow(0.88, Loadout.level(UpgradeId.VIXEN_RESONATOR_SNAP));
    this.vixen.combat.applyLoadout(dmg, spd, dmg);
    this.vixen.upgradeSpeedScale = 1 + 0.1 * Loadout.level(UpgradeId.VIXEN_WHEELS_PACE);
    for (const a of this.allies) {
      const b = this.base.get(a); if (!b) continue;
      if (a.allyRole === 0) { a.damage = b[1] * LoadoutCatalog.kaileeDamageMul(Loadout.level(UpgradeId.KAILEE_BLADE_HEAT)); a.cooldown = b[2] * LoadoutCatalog.kaileeCooldownMul(Loadout.level(UpgradeId.KAILEE_BLADE_QUICK)); }
      else if (a.allyRole === 1) { const o = Loadout.level(UpgradeId.BRIANNA_COIL_OVERCHARGE); a.damage = b[1] * (1 + 0.3 * o); a.attackRange = b[0] + 2 * o; a.cooldown = b[2] * Math.pow(0.82, Loadout.level(UpgradeId.BRIANNA_COIL_RAPID)); }
      else { const j = Loadout.level(UpgradeId.PAYTON_DRUM_SHELLS); a.damage = b[1] * (1 + 0.25 * j); a.cooldown = b[2] * Math.pow(0.9, j); }
    }
  }
}
