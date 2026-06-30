'use strict';
/* ===========================================================
   DATA — config, weapons, loot tables, names
   =========================================================== */

const CFG = {
  WORLD: 480,            // half-extent: world spans [-480..480]? -> we use full size below
  HALF: 300,             // playable area is [-300 .. 300] (bigger battlefield)
  GRAV: 26,
  PLAYER_SPEED: 8.5,
  SPRINT: 1.9,
  PLAYER_R: 0.65,
  JUMP: 9.5,
  RENDER_SCALE: 0.62,    // internal res factor -> pixel-3D + lighter GPU
  CAM_DIST: 5.6,
  VIEW: 240,             // fog far
};

// Hitscan weapons. spread/recoil in radians. range in world units.
const WEAPONS = {
  pan:     { name: 'PAN', tier: 0, dmg: 38, rof: 0.55, mag: 0,  reserve: 0,   reload: 0,   spread: 0.0,   range: 3.8, pellets: 1, auto: false, recoil: 0.0,  col: 0x3a3a3a, melee: true },
  pistol:  { name: 'P92',   tier: 1, dmg: 24, rof: 0.28, mag: 12, reserve: 48,  reload: 1.4, spread: 0.030, range: 60,  pellets: 1, auto: false, recoil: 0.022, col: 0xd9c27a },
  smg:     { name: 'UZI',   tier: 2, dmg: 16, rof: 0.08, mag: 25, reserve: 100, reload: 1.8, spread: 0.060, range: 52,  pellets: 1, auto: true,  recoil: 0.026, col: 0x9ad97a },
  rifle:   { name: 'M4',    tier: 3, dmg: 26, rof: 0.10, mag: 30, reserve: 120, reload: 2.1, spread: 0.026, range: 95,  pellets: 1, auto: true,  recoil: 0.020, col: 0x7ab8d9 },
  shotgun: { name: 'S686',  tier: 2, dmg: 11, rof: 0.80, mag: 6,  reserve: 30,  reload: 2.2, spread: 0.10,  range: 28,  pellets: 8, auto: false, recoil: 0.07,  col: 0xd97a7a },
  sniper:  { name: 'KAR98', tier: 4, dmg: 92, rof: 1.35, mag: 5,  reserve: 20,  reload: 2.6, spread: 0.004, range: 220, pellets: 1, auto: false, recoil: 0.09,  col: 0xc77ad9 },
  bazooka: { name: 'BAZOOKA', tier: 5, dmg: 165, rof: 1.1, mag: 5, reserve: 10, reload: 3.2, spread: 0.012, range: 160, pellets: 1, auto: false, recoil: 0.16, col: 0x55642b, rocket: true, splash: 8.5 },
};

// firearms in the game: UZI (smg), M4 (rifle), KAR98 (sniper). bazooka stays a rare heavy pickup.
const WEAPON_KEYS = ['smg', 'rifle', 'sniper'];

// throwable molotov (not a weapon slot — thrown with G)
const MOLOTOV = { name: 'MOLOTOV', dmg: 90, splash: 9, fireDmg: 22, fireTime: 4 };

// NOTE: bazooka is NOT here — it's too brutal, so it ONLY comes from AIRDROPS (the flare-marked supply crate).
const LOOT_TABLE = [
  { w: 20, type: 'weapon', key: 'smg' },
  { w: 16, type: 'weapon', key: 'rifle' },
  { w: 9,  type: 'weapon', key: 'sniper' },
  { w: 16, type: 'ammo' },
  { w: 12, type: 'armor' },
  { w: 15, type: 'heal' },
  { w: 11, type: 'helmet' },
  { w: 10, type: 'molotov' },
  { w: 8,  type: 'scope' },
  { w: 7,  type: 'backpack' },
];

function lootTableFor(maxSlots) { return LOOT_TABLE.map(e => ({ ...e })); }   // bazooka excluded (airdrop-only)

// lobby shop cosmetics (worn on the head); price in $IMBG
const COSMETICS = [
  { id: 'cap',     name: 'Cap',        price: 200 },
  { id: 'tophat',  name: 'Top Hat',    price: 600 },
  { id: 'crown',   name: 'Gold Crown', price: 1500 },
  { id: 'shades',  name: 'Shades',     price: 400 },
  { id: 'mask',    name: 'Ninja Mask', price: 800 },
  { id: 'horns',   name: 'Devil Horns',price: 1000 },
  { id: 'halo',    name: 'Halo',       price: 1200 },
  { id: 'cig',     name: 'Cigar',      price: 300 },
  // ---- more accessories (pricier = more unique) ----
  { id: 'beanie',  name: 'Beanie',         price: 250 },
  { id: 'party',   name: 'Party Hat',      price: 350 },
  { id: 'bandana', name: 'Bandana',        price: 400 },
  { id: 'eyepatch',name: 'Eye Patch',      price: 550 },
  { id: 'clown',   name: 'Clown Nose',     price: 600 },
  { id: 'cowboy',  name: 'Cowboy Hat',     price: 800 },
  { id: 'phones',  name: 'Headphones',     price: 950 },
  { id: 'flower',  name: 'Flower Crown',   price: 1300 },
  { id: 'mohawk',  name: 'Neon Mohawk',    price: 1600 },
  { id: 'antenna', name: 'Alien Antenna',  price: 1800 },
  { id: 'gasmask', name: 'Gas Mask',       price: 2200 },
  { id: 'wizard',  name: 'Wizard Hat',     price: 2600 },
  { id: 'cape',    name: 'Hero Cape',      price: 3500 },
  { id: 'wings',   name: 'Angel Wings',    price: 6000 },
];

// ---- PETS: big rideable mounts. Unlock at level 5. Bought with $IMBG earned from fighting. ----
const PET_LEVEL = 5;
const PETS = [
  { id: 'dog',   name: 'War Dog',     emoji: '🐕', price: 30000,  hp: 170, maxSpeed: 44, r: 1.3, saddleY: 1.5, col: 0x8a6a3a, desc: 'Fastest to afford — a loyal hound.' },
  { id: 'horse', name: 'Stallion',    emoji: '🐎', price: 45000,  hp: 230, maxSpeed: 50, r: 1.7, saddleY: 2.0, col: 0x6b4a2a, desc: 'Classic fast mount.' },
  { id: 'bear',  name: 'Battle Bear', emoji: '🐻', price: 65000,  hp: 360, maxSpeed: 34, r: 2.0, saddleY: 2.0, col: 0x5a3a22, desc: 'Tanky bruiser, slower but tough.' },
  { id: 'eagle', name: 'War Eagle',   emoji: '🦅', price: 90000,  hp: 210, maxSpeed: 62, r: 1.7, saddleY: 1.7, col: 0x7a6038, desc: 'The fastest — glides over the map.' },
  { id: 'dino',  name: 'Raptor Rex',  emoji: '🦖', price: 120000, hp: 440, maxSpeed: 52, r: 2.3, saddleY: 2.6, col: 0x4a7a3a, desc: 'Huge & deadly — tramples everything.' },
];
function petDef(id) { return PETS.find(p => p.id === id) || null; }

// 🫥 CAMO CLOAK (airdrop only) — enemies can barely see you for this long
const CAMO_TIME = 45;

// armor & helmet now ADD HP (extra nyawa), not damage reduction.
const ARMOR_HP = [0, 25, 50];          // jaket: Lv1 +25, Lv2 +50 max HP
const HELM_HP  = [0, 15, 30, 50];      // helem: Lv1 +15, Lv2 +30, Lv3 +50 max HP
// inventory capacity by BACKPACK level (Lv0 = no bag → small). The bag lets you carry more.
const CAP_HEALS   = [2, 4, 6, 9];      // total heals (bandage+medkit) carried
const CAP_MOLOTOV = [1, 3, 5, 7];      // molotovs carried
const AMMO_MULT   = [1, 1.7, 2.4, 3.2];// spare-ammo capacity multiplier
const CHAR_TYPES = ['human', 'alien', 'animal'];

// lobby fill range per max-slot (believable partial fill; never looks full)
function lobbyFakeRange(maxSlots) {
  if (maxSlots >= 100) return [5, 67];
  if (maxSlots >= 60) return [5, 27];
  if (maxSlots >= 40) return [5, 19];
  return [1, 10]; // 20
}
// believable number of BOTS that fill a room — real players add on TOP (real-first). Stable per cap (no fake flicker).
function botFillFor(maxSlots) {
  if (maxSlots >= 100) return 52;
  if (maxSlots >= 60) return 28;
  if (maxSlots >= 30) return 14;
  return 9; // 20
}

/* ---------------- SQUAD MODE ---------------- */
// which squad sizes a lobby offers (1 = solo). 20/40 → duo, 60 → trio/squad, 100 → up to 4.
function squadSizesFor(maxSlots) {
  if (maxSlots >= 100) return [1, 2, 3, 4];
  if (maxSlots >= 60) return [1, 3, 4];
  return [1, 2]; // 20 & 40
}
const SQUAD_LABEL = { 1: 'SOLO', 2: 'DUO', 3: 'TRIO', 4: 'SQUAD' };
// team marker colors — index 0 = YOUR squad (green), rest = enemy squads
const TEAM_COLORS = [0x46e06a, 0xff5a5a, 0x5aa9ff, 0xffd23f, 0xc06bff, 0xff8a3c, 0x3ad6c0, 0xff6fae,
  0x9be86a, 0xe0e0e0, 0xff4040, 0x6a8cff, 0xffe066, 0xb060ff, 0xff9a4a, 0x40e0d0];
function teamColor(t) { return TEAM_COLORS[t % TEAM_COLORS.length]; }
// downed / revive tuning
const DOWN_HP = 30;        // HP you get back up with isn't this — this is the "downed" pool
const BLEED_TIME = 20;     // seconds a downed player bleeds out before truly dying
const REVIVE_TIME = 3.0;   // seconds to revive a teammate (matches the user's "3 detik")
const REVIVE_HP = 45;      // HP a revived teammate gets back
const REVIVE_RANGE = 2.6;  // how close you must be to revive
// friendly names for AI squadmates you recruit in the lobby
const MATE_NAMES = ['Rio', 'Bima', 'Tora', 'Galih', 'Niko', 'Ardi', 'Sena', 'Yuda', 'Dewa', 'Fajar', 'Aldo', 'Reza'];

// $IMBG reward currency — PLACEMENT based (no per-kill points)
const PUX_PER_KILL = 0;
const PUX_WIN_BONUS = 10000;              // 🏆 WIN (last gunman standing) — legacy max; actual win reward scales by room (winRewardFor)
const PUX_TOP3 = 1000;                    // 🥉 finish 2nd or 3rd
// 🏆 WIN reward scales with the ROOM SIZE — the bigger the lobby, the bigger the win (max 10k in the 100-player room)
function winRewardFor(slot) {
  slot = +slot || 20;
  if (slot >= 100) return 10000;
  if (slot >= 60) return 7000;
  if (slot >= 30) return 4500;
  return 3000;   // 20-player room
}
const PUX_KEY = 'gums_balance';          // legacy/global fallback balance key
const CLAIM_MIN = 100000;                 // need ≥100k $IMBG to claim (after launch)

// $IMBG token / launch info
const TOKEN = {
  ticker: '$IMBG',
  ca: 'SOON',
  launchMs: Date.UTC(2026, 6, 5, 19, 0, 0),  // 5 Jul 2026
  preMs: 60 * 60 * 1000,                       // show in-game countdown 1h before
  buyUrl: 'https://pump.fun',
};

// ---- progression (persistent XP / level / rank) ----
const XP_PER_KILL = 25;
const XP_WIN = 300;
const XP_TOP3 = 120;
const XP_PLAY = 40;
function xpForLevel(lv) { return 100 + (lv - 1) * 120; }   // XP to go lv → lv+1
const RANKS = [
  { name: 'BRONZE', min: 1, col: '#cd7f32' },
  { name: 'SILVER', min: 5, col: '#cdd3da' },
  { name: 'GOLD', min: 10, col: '#ffd23f' },
  { name: 'PLATINUM', min: 18, col: '#5fd6c0' },
  { name: 'DIAMOND', min: 28, col: '#7ab8ff' },
  { name: 'LEGEND', min: 40, col: '#ff5bd0' },
];
function rankFor(level) { let r = RANKS[0]; for (const x of RANKS) if (level >= x.min) r = x; return r; }

// ---- per-match missions (pick 3 at random; reward = bonus $IMBG) ----
const MISSIONS = [
  { id: 'kill3', name: 'Get 3 kills', goal: 3, reward: 300, track: 'kills' },
  { id: 'kill5', name: 'Get 5 kills', goal: 5, reward: 600, track: 'kills' },
  { id: 'top3', name: 'Finish in the top 3', goal: 1, reward: 400, track: 'top3' },
  { id: 'win', name: 'Win the match 🍗', goal: 1, reward: 800, track: 'win' },
  { id: 'house', name: 'Break into a house', goal: 1, reward: 200, track: 'house' },
  { id: 'baz', name: 'Loot a bazooka 🚀', goal: 1, reward: 300, track: 'baz' },
  { id: 'tree', name: 'Chop down 3 trees 🌲', goal: 3, reward: 150, track: 'tree' },
  { id: 'survive', name: 'Survive 120 seconds', goal: 120, reward: 250, track: 'survive' },
  { id: 'vehicle', name: 'Ride a vehicle 🚗', goal: 1, reward: 150, track: 'vehicle' },
  { id: 'supply', name: 'Grab a supply drop 📦', goal: 1, reward: 400, track: 'supply' },
];

// ---- loot rarity → glow beam color ----
const RARITY_COL = { common: 0x9ad97a, rare: 0x4aa6ff, epic: 0xb06bff, legend: 0xffd23f };
function lootRarity(item) {
  if (item.type === 'weapon') { if (item.key === 'bazooka') return 'legend'; const t = WEAPONS[item.key] ? WEAPONS[item.key].tier : 1; return t >= 4 ? 'epic' : (t >= 3 ? 'rare' : 'common'); }
  if (item.type === 'supply') return 'legend';
  if (item.type === 'molotov' || item.type === 'scope') return 'rare';
  if (item.type === 'armor' || item.type === 'helmet' || item.type === 'backpack') return (item.level >= 3) ? 'epic' : (item.level >= 2 ? 'rare' : 'common');
  if (item.type === 'heal') return item.heal === 'medkit' ? 'rare' : 'common';
  return 'common';
}

const BOT_NAMES = [
  'Ghost', 'Viper', 'Reaper', 'Wolf', 'Echo', 'Blaze', 'Hunter', 'Frost', 'Zero', 'Nova',
  'Spike', 'Rogue', 'Fang', 'Shadow', 'Ace', 'Bolt', 'Crow', 'Diesel', 'Edge', 'Flint',
  'Gator', 'Havoc', 'Ivy', 'Jinx', 'Kilo', 'Lynx', 'Maverick', 'Onyx', 'Pyro', 'Quake',
  'Raven', 'Sable', 'Titan', 'Ursa', 'Vortex', 'Wraith', 'Xeno', 'Yuki', 'Zephyr', 'Ash',
  'Brick', 'Cobra', 'Dusk', 'Ember', 'Forge', 'Grim', 'Hex', 'Iron', 'Jet', 'Krait',
  'Loki', 'Mako', 'Nyx', 'Orca', 'Phantom', 'Quartz', 'Rex', 'Slate', 'Talon', 'Volt',
  'Wasp', 'Yara', 'Zane', 'Bane', 'Comet', 'Drake', 'Falcon', 'Goro', 'Hawk', 'Inferno',
  'Jade', 'Knox', 'Lance', 'Storm', 'Razor', 'Saber', 'Tusk', 'Wedge', 'Vega', 'Blitz',
];

const SHIRT_COLS = [0xc0392b, 0x2e86de, 0x27ae60, 0xf39c12, 0x8e44ad, 0x16a085, 0xd35400, 0x2c3e50, 0x7f8c8d, 0xe84393];
const PANTS_COLS = [0x2c3e50, 0x34495e, 0x4b3621, 0x5d6d7e, 0x1b2631, 0x6e2c00];
const SKIN_COLS  = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const HAIR_COLS  = [0x2b1700, 0x3b2200, 0x000000, 0x5b3a00, 0x7a4a00, 0x999999];
