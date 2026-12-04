// WeaponUpgradeScreen (scripts/ui/weapon_upgrade.gd) + ScrapUpgradeCatalog (res://resources/upgrades/*.tres, DirAccess
// order) + Godot's RandomNumberGenerator (PCG32) so the seeded per-round cards are the same cards Godot deals.
// ARM UP between fights: spend scrap on one weapon upgrade card, CONFIRM or SKIP -> back to the Dockyard.
import { Layer, Focus, GMSave, PINK, CYAN, TOXIC, BLACK, STEEL, WHITE, GREY, css, full, panel, rect, label, button, setText, type RGBA } from './ui';

export enum Stat { DAMAGE, FIRE_RATE, CLIP_HEAT, SPECIAL_COOLDOWN, FINISHER_CHARGE, ARMOR_PIERCE }
export interface UpgradeDef { id: string; fighter: string; weapon: string; title: string; punch: string; stat: Stat; amount: number; cost: number; max: number }
const U = (id: string, fighter: string, weapon: string, title: string, punch: string, stat: Stat, amount: number, cost: number): UpgradeDef => ({ id, fighter, weapon, title, punch, stat, amount, cost, max: 5 });
/** resources/upgrades/*.tres in DirAccess.get_files() order (alphabetical) */
export const CATALOG: UpgradeDef[] = [
  U('bri_coil_dmg', 'Brianna', 'Thermal Coil Gauntlets', 'COIL DAMAGE+', '+15% punch', Stat.DAMAGE, 0.15, 130),
  U('kai_1911_clip', 'Kailee', 'K-1911', 'CLIP+', '+2 rounds', Stat.CLIP_HEAT, 2.0, 90),
  U('kai_1911_rof', 'Kailee', 'K-1911', 'FIRE RATE+', '+12% RPM', Stat.FIRE_RATE, 0.12, 110),
  U('kai_blade_ap', 'Kailee', 'Thermal Blades', 'ARMOR PIERCE', 'cuts Iron Rose Syndicate plate', Stat.ARMOR_PIERCE, 0.1, 180),
  U('kai_blade_dmg', 'Kailee', 'Thermal Blades', 'BLADE HEAT+', '+15% burn dmg', Stat.DAMAGE, 0.15, 120),
  U('pay_gat_heat', 'Payton', 'Gatling Drum', 'HEAT SINK+', '+20% spin time', Stat.CLIP_HEAT, 0.2, 130),
  U('vix_fin', 'Vixen', 'Slingshot', 'FINISHER CHARGE+', '+20% charge', Stat.FINISHER_CHARGE, 0.2, 160),
  U('vix_res_cd', 'Vixen', 'Sonic Resonator', 'PULSE COOLDOWN-', '-12% cooldown', Stat.SPECIAL_COOLDOWN, 0.12, 140),
  U('vix_res_dmg', 'Vixen', 'Sonic Resonator', 'DAMAGE+', '+15% hit', Stat.DAMAGE, 0.15, 120),
];
/** GameFlow.save_bonus */
export function saveBonus(fighter: string, stat: Stat) { let t = 0; for (const d of CATALOG) if (d.fighter === fighter && d.stat === stat) t += d.amount * GMSave.level(d.id); return t; }

/** Godot RandomPCG (pcg32, DEFAULT_INC 1442695040888963407) seeded like RandomNumberGenerator.seed = s */
export function godotRng(seed: number) {
  const M = (1n << 64n) - 1n, MUL = 6364136223846793005n, inc = ((1442695040888963407n << 1n) | 1n) & M; let st = 0n;
  const next = () => { const o = st; st = (o * MUL + inc) & M; const x = Number((((o >> 18n) ^ o) >> 27n) & 0xffffffffn) >>> 0; const rot = Number(o >> 59n); return ((x >>> rot) | (x << ((-rot) & 31))) >>> 0; };
  next(); st = (st + BigInt.asUintN(64, BigInt(seed))) & M; next(); return next;
}
/** WeaponUpgradeScreen.roll */
export function roll(round: number, who: string[], count: number): UpgradeDef[] {
  const pool = CATALOG.filter((u) => who.includes(u.fighter) && GMSave.level(u.id) < u.max);
  const rng = godotRng(round * 7919);
  const keyed = pool.map((u) => [rng(), u] as [number, UpgradeDef]).sort((a, b) => a[0] - b[0]);
  return keyed.slice(0, Math.min(Math.max(count, 3), 6)).map((k) => k[1]);
}
const KAILEE_BLUE: RGBA = [0.15, 0.45, 1], VIXEN_RED: RGBA = [0.9, 0.12, 0.12];
const lightened = (c: RGBA, t: number): RGBA => [c[0] + (1 - c[0]) * t, c[1] + (1 - c[1]) * t, c[2] + (1 - c[2]) * t, c[3] ?? 1];

export class WeaponUpgradeScreen {
  layer: Layer; root: HTMLDivElement; cardCount = 4; fighters = ['Vixen', 'Kailee'];
  private picked: UpgradeDef | null = null; private confirm: HTMLButtonElement; private scrap: HTMLDivElement; private cards: { def: UpgradeDef; b: HTMLButtonElement; neon: RGBA }[] = [];
  constructor(container: HTMLElement, public onDone: () => void) {
    this.layer = new Layer(container, 200, 'WeaponUpgrade'); const R = this.root = full(this.layer.root, 'WeaponUpgrade') as HTMLDivElement; R.classList.add('stop'); Focus.push(R);
    R.style.background = 'rgb(8,8,13)'; // Godot default_clear_color (0.03,0.03,0.05) — scene change clears the viewport
    panel(R, 'BG', BLACK, [0, 0], [1, 1]);
    panel(R, 'PinkBolt', PINK, [0.05, 0.835], [0.95, 0.84]);
    label(rect(R, 'Title', [0.05, 0.85], [0.7, 0.97]), `ARM UP  //  ROUND ${GMSave.round()}`, 72, PINK, 'left');
    this.scrap = label(rect(R, 'Scrap', [0.6, 0.85], [0.95, 0.97]), '', 54, TOXIC, 'right') as HTMLDivElement;
    label(rect(R, 'Loadout', [0.05, 0.72], [0.95, 0.82]), this.loadout(), 30, CYAN, 'left', false);
    const row = rect(R, 'Cards', [0.05, 0.2], [0.95, 0.7]); row.style.display = 'flex'; row.style.gap = '28px';
    for (const d of roll(GMSave.round(), this.fighters, this.cardCount)) this.makeCard(row, d);
    const bar = rect(R, 'Bar', [0.3, 0.05], [0.7, 0.15]); bar.style.display = 'flex'; bar.style.gap = '30px'; bar.style.alignItems = 'flex-start';
    const skip = button(bar, 'SKIP', GREY, () => this.finish(null)); skip.style.flex = '1 0 520px';
    this.confirm = button(bar, 'CONFIRM', PINK, () => this.finish(this.picked)); this.confirm.style.flex = '1 0 520px';
    this.refresh();
    (this.cards[0]?.b ?? skip).focus();
  }
  private loadout() {
    return this.fighters.map((f) => { const w: string[] = []; for (const u of CATALOG) if (u.fighter === f && !w.includes(u.weapon)) w.push(u.weapon); return f.toUpperCase() + ': ' + w.join(' + '); }).join('     |     ');
  }
  private makeCard(row: HTMLElement, d: UpgradeDef) {
    const b = document.createElement('button'); b.className = 'gdbtn gdcard'; b.dataset.n = 'Card_' + d.id; b.style.cssText = 'flex:1 1 0;min-width:0;height:100%;padding:0';
    const neon = d.fighter === 'Kailee' ? KAILEE_BLUE : VIXEN_RED;
    for (const k of ['n', 'h', 'p', 'f']) { const i = document.createElement('i'); i.className = k; i.style.border = '4px solid'; b.appendChild(i); }
    row.appendChild(b);
    label(rect(b, 'Who', [0, 0.82], [1, 0.96]), d.fighter.toUpperCase(), 30, neon);
    label(rect(b, 'Wep', [0.05, 0.68], [0.95, 0.82]), d.weapon, 28, WHITE, 'center', false);
    label(rect(b, 'Title', [0.05, 0.42], [0.95, 0.64]), d.title, 42, PINK);
    label(rect(b, 'Punch', [0.05, 0.28], [0.95, 0.42]), d.punch, 30, CYAN, 'center', false);
    label(rect(b, 'Lv', [0, 0.16], [1, 0.28]), `LV ${GMSave.level(d.id)} / ${d.max}`, 24, GREY);
    label(rect(b, 'Cost', [0, 0.02], [1, 0.16]), `${d.cost} SCRAP`, 36, TOXIC);
    b.addEventListener('mousedown', (e) => { if (e.button === 0) { b.classList.add('down'); b.focus(); } });
    const up = () => b.classList.remove('down'); b.addEventListener('mouseup', up); b.addEventListener('mouseleave', up);
    b.addEventListener('click', (e) => { e.stopPropagation(); this.picked = d; this.refresh(); });
    this.cards.push({ def: d, b, neon });
  }
  private refresh() {
    const scrap = GMSave.scrap(); this.scrap.textContent = `${scrap} SCRAP`;
    for (const c of this.cards) {
      const afford = scrap >= c.def.cost; const bg: RGBA = c.def === this.picked ? [0.35, 0.05, 0.22] : afford ? STEEL : [0.07, 0.07, 0.08];
      const [n, h, p, f] = [...c.b.querySelectorAll('i')] as HTMLElement[];
      n.style.background = css(bg); n.style.borderColor = css(c.neon); h.style.background = css(lightened(bg, 0.1)); h.style.borderColor = css(c.neon);
      f.style.background = 'transparent'; f.style.borderColor = '#fff'; p.style.background = css(bg); p.style.borderColor = '#fff';
    }
    const ok = !!this.picked && scrap >= this.picked.cost;
    this.confirm.disabled = !ok; setText(this.confirm, !this.picked ? 'PICK ONE' : ok ? 'CONFIRM' : 'NEED SCRAP');
  }
  private finish(d: UpgradeDef | null) {
    if (d && GMSave.scrap() >= d.cost) { GMSave.setScrap(GMSave.scrap() - d.cost); GMSave.setLevel(d.id, GMSave.level(d.id) + 1); }
    this.dispose(); this.onDone();
  }
  dispose() { Focus.pop(this.root); this.layer.dispose(); }
}

