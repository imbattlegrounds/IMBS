'use strict';
/* ===========================================================
   GAME — state, loop, camera, drop, player control, HUD
   =========================================================== */

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _dir = new THREE.Vector3(), _end = new THREE.Vector3();
const MOVE_KEYS = ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

const G = {
  state: 'menu',
  player: null,
  bots: [],
  loot: [], lootTable: null,
  nearLoot: null,
  shootTargets: [],
  aliveCount: 0,
  numBots: 39,
  maxSlots: 100, filled: 0,
  clock: 0,           // always-advancing clock (for double-tap timing in lobby & play)
  pName: 'YOU',
  killfeed: [],
  matchTime: 0,
  placement: 0,
  yaw: 0, pitch: 0.55,
  shake: 0, hurtFlash: 0, hitMarker: 0,
  jumped: false, chute: null, plane: null,
  mini: null,
  charConfig: { type: 'human', skin: 0xf1c27d, shirt: 0x27ae60, pants: 0x2c3e50, hair: 0x2b1700 },
  fov: 72, ads: false, scoped: false, dropTimer: 30, lobbyTimer: 30,
  inVehicle: null, prone: false, pux: 0,
  teaser: [], teaserT: 0,
  throwables: [], fires: [], wTapT: -9, dblSprint: false, lastTapKey: null, sprintKey: null,
  owned: [], equipped: [],
  wallet: null, guest: false,
  // combat juice + progression + onboarding
  killStreak: 0, lastKillT: -9, hbT: 0, lowHp: false, wasOutside: false, prevZoneSub: '',
  moloMode: false, moloCharge: 0, _moloCharging: false, _prevMdown: false, _fireLock: false, _prevMoloMode: false, outZone: false,
  squadSize: 1, squadMates: 0, squadNames: [], reviveTarget: null, _reviving: false, reviveHasHeal: false, downedCount: 0,
  supply: null, supplyTimer: 0,
  missions: [], treesChopped: 0, enteredHouse: false, rodeVehicle: false, gotSupply: false,
  level: 1, xp: 0, sens: 1, matchToken: null,
  presenceId: null, lobbyReal: 0, lobbyPollT: 0,
  fillTarget: 0, fillMin: 0, fillMax: 0, joinT: 0, airClock: 0,
};

/* ---- identity (Phantom wallet / guest) ---- */
// guests do NOT persist progress; a connected wallet keys all saved data.
function balKey() { return G.wallet ? ('gums_bal_' + G.wallet) : null; }   // no wallet → no balance key (don't read the legacy global)
function loadIdentity() { try { const w = localStorage.getItem('gums_wallet'); if (w) { G.wallet = w; G.guest = false; loadName(); } } catch (e) { } }
function nameKey() { return G.wallet ? ('gums_name_' + G.wallet) : null; }
function loadName() { const k = nameKey(); if (!k) return; try { const n = localStorage.getItem(k); if (n) G.pName = n; } catch (e) { } }   // restore the wallet's locked name
function saveName() { const k = nameKey(); if (!k || G.guest || !G.pName || G.pName === 'YOU') return; try { if (!localStorage.getItem(k)) localStorage.setItem(k, G.pName); } catch (e) { } }   // 1 wallet = 1 name (write once)
function setWallet(addr) { G.wallet = addr; G.guest = false; try { localStorage.setItem('gums_wallet', addr); } catch (e) { } loadPux(); loadCosmetics(); loadXP(); loadName(); loadPets(); }
function setGuest() { G.wallet = null; G.guest = true; G.pux = 0; G.owned = []; G.equipped = []; G.level = 1; G.xp = 0; G.pets = []; G.activePet = null; try { localStorage.removeItem('gums_wallet'); } catch (e) { } }
function shortWallet(w) { return w ? (w.slice(0, 4) + '…' + w.slice(-4)) : ''; }

function xpKey() { return G.wallet ? ('gums_xp_' + G.wallet) : null; }
function loadXP() {
  if (G.guest) { G.level = 1; G.xp = 0; return; }
  const k = xpKey(); if (!k) { G.level = 1; G.xp = 0; return; }
  try { const d = JSON.parse(localStorage.getItem(k) || '{}'); G.level = d.level || 1; G.xp = d.xp || 0; } catch (e) { G.level = 1; G.xp = 0; }
}
function saveXP() { if (G.guest || !G.wallet) return; try { localStorage.setItem(xpKey(), JSON.stringify({ level: G.level, xp: G.xp })); } catch (e) { } }
// award XP, roll over levels; returns # of levels gained
function awardXP(amount) {
  G.xp += amount; let gained = 0;
  while (G.xp >= xpForLevel(G.level)) { G.xp -= xpForLevel(G.level); G.level++; gained++; }
  saveXP(); return gained;
}
// ---- settings (sensitivity + volume) ----
function loadSettings() {
  try { const d = JSON.parse(localStorage.getItem('gums_settings') || '{}'); G.sens = d.sens || 1; Sound.master = (d.vol != null) ? d.vol : 0.9; Music.vol = (d.music != null) ? d.music : 0.6; } catch (e) { G.sens = 1; Sound.master = 0.9; Music.vol = 0.6; }
}
function saveSettings() { try { localStorage.setItem('gums_settings', JSON.stringify({ sens: G.sens, vol: Sound.master, music: Music.vol })); } catch (e) { } }

/* ---------------- 🎵 background music (assets/backsound.mp3) ----------------
   LOUD on the hero / character-creator / WELCOME BACK; DUCKED soft during gameplay
   (so sound effects stand out). Volume + mute live in ⚙️ Settings. */
const Music = {
  el: null, vol: 0.6, duck: 1, started: false,
  init() { if (this.el) return; try { this.el = new Audio('assets/backsound.mp3'); this.el.loop = true; this.el.preload = 'auto'; this.el.volume = 0; } catch (e) { this.el = null; } },
  apply() { if (this.el) this.el.volume = Math.max(0, Math.min(1, this.vol * this.duck)); },
  start() { this.init(); if (!this.el) return; this.started = true; this.apply(); const pr = this.el.play(); if (pr && pr.catch) pr.catch(() => { }); },   // call on first user gesture (autoplay unlock)
  setDuck(loud) { this.duck = loud ? 1 : 0.32; this.apply(); },   // loud=hero/menu, soft=in-game
  setVol(v) { this.vol = Math.max(0, Math.min(1, v)); this.apply(); saveSettings(); },
};

// apply an authoritative profile fetched from the server (overrides local cache)
function applyServerProfile(prof) {
  if (!prof || !prof.ok) return;
  G.pux = Number(prof.balance) || 0;
  G.level = prof.level || 1; G.xp = prof.xp || 0;
  G.owned = prof.owned || []; G.equipped = prof.equipped || [];
  savePux(); saveXP(); saveCosmetics();
  if (typeof refreshHeroBar === 'function') refreshHeroBar();
  if (G.player && G.player.mesh && typeof refreshCosmetics === 'function') refreshCosmetics(G.player.mesh, G.equipped);
  if (typeof Preview !== 'undefined' && Preview.char) Preview.rebuild();
}

/* ---- per-match missions ---- */
function initMissions() {
  const pool = MISSIONS.slice(); G.missions = [];
  for (let i = 0; i < 3 && pool.length; i++) { G.missions.push(Object.assign({}, pool.splice((Math.random() * pool.length) | 0, 1)[0], { prog: 0, done: false })); }
}
function missionEvent(track, n, set) {
  if (!G.missions) return;
  for (const m of G.missions) {
    if (m.done || m.track !== track) continue;
    m.prog = (set != null) ? Math.max(m.prog, set) : (m.prog + (n || 1));
    if (m.prog >= m.goal) {
      m.done = true; G.pux = (G.pux || 0) + m.reward; savePux();
      if (typeof bigBanner === 'function') bigBanner('killBanner', '✅ ' + m.name + '  +' + m.reward + ' $IMBG', 1.8);
      Sound.pickup();
    }
  }
}

/* ---- supply drop (airdrop crate + red smoke beacon) ---- */
function spawnSupply() {
  const a = rand(0, TAU), rr = rand(0, Zone.r * 0.7);
  const x = clamp(Zone.cx + Math.cos(a) * rr, -CFG.HALF + 8, CFG.HALF - 8);
  const z = clamp(Zone.cz + Math.sin(a) * rr, -CFG.HALF + 8, CFG.HALF - 8);
  const crate = makeSupplyCrate(); crate.position.set(x, 120, z);
  const chute = makeParachute(); crate.add(chute);
  World.scene.add(crate);
  const smoke = makeSmokeBeacon(); smoke.position.set(x, 0, z); smoke.visible = false; World.scene.add(smoke);
  const flare = makeFlareBeam(); flare.position.set(x, 0, z); World.scene.add(flare);   // 🔴 red flare = the signal
  for (let i = 0; i < 3; i++) World.tracer(x, 0.5, z, x, 60 - i * 4, z, 0xff2840);        // launch flash
  G.supply = { x, z, y: 120, crate, chute, smoke, flare, phase: 'fall', t: 0 };
  Sound.airdrop();
  if (typeof bigBanner === 'function') bigBanner('streakBanner', '🔴 RED FLARE — AIRDROP INBOUND! 📦', 2.2);
}
function updateSupply(dt) {
  // schedule the next drop — a FIXED number per match (3/3/4), at random times
  if (!G.supply) {
    if ((G.airdropsLeft || 0) > 0) {
      G.supplyTimer -= dt;
      if (G.supplyTimer <= 0 && G.aliveCount > 1) {
        spawnSupply(); G.airdropsLeft--;
        if (G.airdropsLeft > 0) G.supplyTimer = (G.airdropGap || 90) * rand(0.6, 1.4);   // next drop at a random time
      }
    }
    return;
  }
  const s = G.supply; s.t += dt;
  if (s.flare && s.flare.children[1]) s.flare.children[1].material.opacity = 0.6 + 0.4 * Math.sin(s.t * 12);   // flicker
  if (s.phase === 'fall') {
    s.y -= 26 * dt;
    if (s.y <= 0) {
      s.y = 0; s.phase = 'landed'; s.t = 0;
      if (s.chute) { s.crate.remove(s.chute); s.chute = null; }
      if (s.flare) { World.scene.remove(s.flare); s.flare = null; }   // flare done; red smoke marks the crate
      s.smoke.visible = true;
      // drop a premium SUPPLY pickup at the landing site (reuses the loot system)
      const item = { type: 'supply', x: s.x, z: s.z, bob: 0, taken: false, mesh: s.crate };
      addLootBeam(s.crate, item);
      G.loot.push(item); s.item = item;
    }
    s.crate.position.set(s.x, s.y, s.z);
    if (s.chute) s.chute.position.set(0, 0, 0);
  } else {
    // beacon flicker; clear once looted or after a while
    for (const c of s.smoke.children) { c.userData.ph += dt * 4; c.material.opacity = (0.28) * (0.6 + 0.4 * Math.sin(c.userData.ph)); c.position.y += dt * 1.2; if (c.position.y > 12) c.position.y = 1; }
    if ((s.item && s.item.taken) || s.t > 75) {
      if (s.item) s.item.taken = true;
      World.scene.remove(s.smoke);
      World.scene.remove(s.crate);
      if (s.flare) World.scene.remove(s.flare);
      G.supply = null;
    }
  }
}

function loadPux() { if (G.guest) return; const k = balKey(); if (!k) { G.pux = 0; return; } try { G.pux = parseInt(localStorage.getItem(k) || '0', 10) || 0; } catch (e) { G.pux = 0; } }
function savePux() { const k = balKey(); if (G.guest || !k) return; try { localStorage.setItem(k, String(G.pux)); } catch (e) { } }
function loadCosmetics() {
  const suf = G.wallet ? ('_' + G.wallet) : '';
  try { G.owned = JSON.parse(localStorage.getItem('gums_owned' + suf) || '[]') || []; } catch (e) { G.owned = []; }
  try { G.equipped = JSON.parse(localStorage.getItem('gums_equipped' + suf) || '[]') || []; } catch (e) { G.equipped = []; }
}
function saveCosmetics() {
  if (G.guest) return;
  const suf = G.wallet ? ('_' + G.wallet) : '';
  try { localStorage.setItem('gums_owned' + suf, JSON.stringify(G.owned)); localStorage.setItem('gums_equipped' + suf, JSON.stringify(G.equipped)); } catch (e) { }
}
/* ---------------- PETS: ownership + persistence ---------------- */
function loadPets() {
  const suf = G.wallet ? ('_' + G.wallet) : '';
  try { G.pets = JSON.parse(localStorage.getItem('gums_pets' + suf) || '[]') || []; } catch (e) { G.pets = []; }
  try { G.activePet = localStorage.getItem('gums_actpet' + suf) || null; } catch (e) { G.activePet = null; }
  if (G.activePet && !G.pets.includes(G.activePet)) G.activePet = null;
}
function savePets() {
  if (G.guest) return;
  const suf = G.wallet ? ('_' + G.wallet) : '';
  try { localStorage.setItem('gums_pets' + suf, JSON.stringify(G.pets || [])); localStorage.setItem('gums_actpet' + suf, G.activePet || ''); } catch (e) { }
}
function petUnlocked() { return (G.level || 1) >= PET_LEVEL; }   // pets unlock at level 5
async function buyPet(id) {
  const d = petDef(id); if (!d) return { ok: false, error: 'bad_pet' };
  if (!petUnlocked()) return { ok: false, error: 'locked' };
  if (!G.pets) G.pets = [];
  if (G.pets.includes(id)) return { ok: false, error: 'owned' };
  if ((G.pux || 0) < d.price) return { ok: false, error: 'insufficient' };
  // server-validated when online + wallet; else local
  if (typeof Net !== 'undefined' && Net.online && G.wallet && !G.guest && Net.buyPet) {
    const res = await Net.buyPet(G.wallet, id);
    if (!res || !res.ok) return res || { ok: false, error: 'server' };
    G.pux = Number(res.balance); G.pets = res.pets || G.pets;
  } else {
    G.pux -= d.price; G.pets.push(id); savePux();
  }
  if (!G.activePet) G.activePet = id;
  savePets();
  return { ok: true };
}
function setActivePet(id) { G.activePet = (G.pets && G.pets.includes(id)) ? id : null; savePets(); }

/* ---- claim ($IMBG airdrop) — needs a CONNECTED wallet (not guest), after launch, ≥CLAIM_MIN ---- */
function claimable() { return !!G.wallet && !G.guest && tokenStatus(Date.now()).phase === 'live' && (G.pux || 0) >= CLAIM_MIN; }
function genClaimCode() {
  const s = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = '';
  for (let i = 0; i < 12; i++) { if (i && i % 4 === 0) c += '-'; c += s[(Math.random() * s.length) | 0]; }
  return 'GUMS-' + c;
}
function doClaim(walletAddr) {
  if (!claimable()) return null;   // defense-in-depth: never record an ineligible claim
  const amount = G.pux || 0;
  const code = genClaimCode();
  const rec = { wallet: walletAddr, amount, code, ts: Date.now() };
  try { const arr = JSON.parse(localStorage.getItem('gums_claims') || '[]'); arr.push(rec); localStorage.setItem('gums_claims', JSON.stringify(arr)); } catch (e) { }
  G.pux = 0; savePux();   // points consumed by the claim
  return rec;
}

/* ---------------- tiny WebAudio SFX ---------------- */
const Sound = {
  ctx: null,
  master: 0.9,   // 0..1, set by Settings
  ensure() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  _b(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.master <= 0) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime((vol || 0.05) * this.master, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  // filtered noise burst — the "bang" body of a real gunshot
  _n(dur, vol, cutFrom, cutTo) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, (this.ctx.sampleRate * dur) | 0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol * this.master, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cutFrom || 2000, t);
    if (cutTo) f.frequency.exponentialRampToValueAtTime(Math.max(80, cutTo), t + dur);
    src.connect(f).connect(g).connect(this.ctx.destination); src.start(t); src.stop(t + dur);
  },
  // punchy gunshot: sharp transient crack + noise bang + low thump
  shoot(w) {
    const heavy = w.tier >= 4;
    this._b(heavy ? 150 : 260, 0.05, 'square', 0.05, 50);            // crack transient
    this._n(heavy ? 0.24 : 0.13, heavy ? 0.18 : 0.12, heavy ? 2600 : 3400, heavy ? 260 : 600); // bang
    this._b(heavy ? 64 : 100, heavy ? 0.2 : 0.1, 'sine', 0.09, 38);  // low thump
  },
  shotFar(w, d) { const v = clamp(0.09 * (1 - d / 64), 0.005, 0.09); this._n(0.16, v, 1200, 200); },
  hit() { this._b(820, 0.05, 'sine', 0.05, 520); },
  hurt() { this._b(180, 0.12, 'sawtooth', 0.05, 90); },
  death() { this._b(120, 0.3, 'sawtooth', 0.06, 40); },
  explosion() { this._b(90, 0.5, 'sawtooth', 0.1, 28); this._b(200, 0.34, 'square', 0.07, 44); this._n(0.5, 0.2, 1400, 90); },
  lob() { this._b(360, 0.16, 'sine', 0.05, 140); },
  fire() { this._n(0.5, 0.05, 900, 300); },
  reload() { this._b(300, 0.05, 'square', 0.03, 200); },
  pickup() { this._b(680, 0.07, 'triangle', 0.05, 900); this._b(920, 0.07, 'triangle', 0.04, 1200); },
  click() { this._b(440, 0.06, 'square', 0.05, 440); },
  killConfirm() { this._b(880, 0.09, 'triangle', 0.06, 1320); this._b(1320, 0.1, 'sine', 0.05, 1760); },
  streak(n) { const base = 520 + n * 90; this._b(base, 0.09, 'square', 0.06, base * 1.5); this._b(base * 1.5, 0.12, 'triangle', 0.05, base * 2); },
  heartbeat() { this._b(70, 0.12, 'sine', 0.12, 45); },
  siren() { this._b(620, 0.22, 'sawtooth', 0.05, 880); this._b(880, 0.22, 'sawtooth', 0.04, 620); },
  airdrop() { this._b(330, 0.5, 'sine', 0.05, 220); this._n(0.5, 0.04, 700, 200); },
};

/* ---------------- match setup ---------------- */
// `maxSlots` = lobby capacity (the chip value). Slots fill PARTIALLY with a mix of
// the real user + bots, so the lobby shows "filled / max" like a real server.
function startMatch(maxSlots, name) {
  G.maxSlots = maxSlots;
  // HONEST fill: real players (from the VPS server) come FIRST, then bots fill the rest.
  // the count shown = real players + bots that actually exist (no fake inflation).
  G.fillMin = 1; G.fillMax = maxSlots;
  const realN = (typeof MP !== 'undefined' && MP.rt && typeof RT !== 'undefined' && RT.connected) ? Math.max(1, RT.count) : 1;
  const numBots = Math.max(0, Math.min(botFillFor(maxSlots), maxSlots - realN));   // bots give way so real players always fit
  G.numBots = numBots;
  G.filled = Math.min(maxSlots, realN + numBots);
  G.lobbyReal = 0; G.lobbyPollT = 0;
  if (!G.presenceId) G.presenceId = 'p' + Math.floor(rand(0, 1e9)).toString(36) + Math.floor(rand(0, 1e9)).toString(36);
  G.pName = name || 'YOU';
  if (G.wallet && !G.guest) { loadName(); saveName(); }   // logged-in: keep the wallet's permanent name (restore if set, else lock this one in)
  G.lootTable = lootTableFor(maxSlots);
  G.bots = []; G.loot = []; G.killfeed = []; G.nearLoot = null; G.pickupFeed = [];
  if (G.pet && G.pet.mesh && World.scene) World.scene.remove(G.pet.mesh); G.pet = null; G.onPet = false;
  G.matchTime = 0; G.placement = 0; G.shake = 0; G.hurtFlash = 0;
  G.celebrating = false; G.celebrateT = 0; { const wc = document.getElementById('winCele'); if (wc) wc.style.display = 'none'; }
  G.yaw = 0; G.pitch = 0.4; G.jumped = false; G.chute = null;
  G.fov = 72; G.ads = false; G.scoped = false; G.dropTimer = 30; G.lobbyTimer = 30;
  G.inVehicle = null; G.prone = false;
  G.throwables = []; G.fires = []; G.dblSprint = false; G.wTapT = -9; G.lastTapKey = null; G.sprintKey = null;
  G.killStreak = 0; G.lastKillT = -9; G.hbT = 0; G.lowHp = false; G.wasOutside = false; G.prevZoneSub = '';
  G.moloMode = false; G.moloCharge = 0; G._moloCharging = false; G._prevMdown = false; G._fireLock = false; G._prevMoloMode = false; G.outZone = false;
  // squad: reset to solo each match; the lobby panel sets size + invited mates within the 30s
  G.squadSize = 1; G.squadMates = 0; G.squadNames = []; G.reviveTarget = null; G._reviving = false; G.downedCount = 0; G._sqSig = ''; G._sqT = -1;
  G.supply = null; G.treesChopped = 0; G.enteredHouse = false; G.rodeVehicle = false; G.gotSupply = false;
  // airdrops: fixed count per match (10–12 min = 5, 15 min = 6) at random times. Bazooka comes ONLY from these.
  // FIRST drop always within 1:10 (≤70s); the rest spread randomly across the match.
  { const mins = G.matchMins || 10; G.airdropsLeft = mins >= 14 ? 6 : 5; G.airdropGap = (mins * 60) / (G.airdropsLeft + 1); G.supplyTimer = rand(25, 68); }
  initMissions();

  World.build();
  if (typeof MP !== 'undefined') MP.clearGhosts();   // scene was rebuilt; ghosts re-spawn from the next poll
  World.camera.fov = 72; World.camera.updateProjectionMatrix();
  Zone.build(World.scene);
  Zone.init();   // full-size zone so the drop/lobby minimap looks right

  // LOBBY: everyone clustered near center so you "meet" the others
  G.player = new Player(rand(-7, 7), rand(-7, 7), G.pName);
  G.player.mesh.userData.entity = G.player;
  for (let i = 0; i < numBots; i++) {
    const a = rand(0, TAU), rr = rand(6, 28);
    const b = new Bot(Math.cos(a) * rr, Math.sin(a) * rr, BOT_NAMES[i % BOT_NAMES.length] + (i >= BOT_NAMES.length ? i : ''));
    b.mesh.userData.entity = b;
    updateCharMesh(b, false);
    G.bots.push(b);
  }
  G.aliveCount = numBots + 1;

  Input.flush();
  setState('lobby');
}

// a small green floating diamond above your squadmates so you never shoot your own team
function addTeamMarker(e) {
  if (e._teamMark || !e.mesh) return;
  const m = box(0.42, 0.42, 0.42, 0x46e06a);
  m.material = new THREE.MeshBasicMaterial({ color: 0x46e06a, transparent: true, opacity: 0.95, depthWrite: false });
  m.position.set(0, (e.mesh.userData.headY || 2.2) + 1.05, 0); m.rotation.set(0.6, Math.PI / 4, 0);
  e.mesh.add(m); e._teamMark = m;
}
// assign teams just before the drop: YOU + invited mates = team 0; enemies grouped into squads of varied size
function assignTeams() {
  G.player.team = 0;
  const mateGoal = Math.min(G.squadMates, Math.max(0, G.bots.length - 1));   // always leave ≥1 enemy
  let mi = 0;
  for (const b of G.bots) {
    if (mi < mateGoal) { b.isMate = true; b.team = 0; b.name = G.squadNames[mi] || ('Mate' + (mi + 1)); addTeamMarker(b); mi++; }
    else { b.isMate = false; b.team = -1; }   // -1 = unassigned enemy, grouped below
  }
  // partition the enemies into squads sized randomly in [1..squadSize] (full, partial, or solo)
  let team = 1;
  const enemies = G.bots.filter(b => !b.isMate);
  let i = 0;
  while (i < enemies.length) {
    const size = G.squadSize <= 1 ? 1 : randInt(1, G.squadSize);
    for (let k = 0; k < size && i < enemies.length; k++, i++) enemies[i].team = team;
    team++;
  }
}

function startPlane() {
  // ONLINE ROOM: real players take the slots first — trim bots to leave room for them (rest filled by bots)
  if (typeof MP !== 'undefined' && MP.on) {
    const realN = MP.count || 0;
    const want = Math.max(3, (G.maxSlots - 1) - realN);   // keep a few bots minimum so it's never empty
    while (G.bots.length > want) { const b = G.bots.pop(); if (b && b.mesh && World.scene) World.scene.remove(b.mesh); }
    G.numBots = G.bots.length; G.aliveCount = G.bots.length + 1;
  }
  G.filled = G.aliveCount;   // plane departs: the count = everyone actually aboard (you + bots + real players)
  G.airClock = 0;
  assignTeams();             // lock in squads now (lobby invites are closed)
  // FAIR DROP: everyone is still ABOARD — each bot jumps at a staggered time, parachutes down,
  // and is only active once it lands (so nobody is hunting while you're still in the air).
  for (const b of G.bots) {
    const s = World.randomSpawn();
    b.land = { x: s.x, z: s.z };
    b.x = s.x; b.z = s.z; b.y = 200; b.mesh.visible = false;
    b.phase = 'air'; b.jumpT = rand(1.5, 27); b.target = null; b.lootTarget = null;
    if (b.isMate) { b.jumpT = rand(0.8, 2.2); const a = rand(0, TAU), rr = rand(6, 20); b.land = { x: Math.cos(a) * rr, z: Math.sin(a) * rr }; b.x = b.land.x; b.z = b.land.z; }  // mates drop early & near center, then regroup on you
    if (b.chute) { World.scene.remove(b.chute); b.chute = null; }
  }
  const a = rand(0, TAU);
  G.plane = {
    sx: -Math.cos(a) * (CFG.HALF + 40), sz: -Math.sin(a) * (CFG.HALF + 40),
    dx: Math.cos(a), dz: Math.sin(a), speed: 16, t: 0, entered: false, mesh: makePlane(),
  };
  World.scene.add(G.plane.mesh);
  G.jumped = false; G.dropTimer = 30;
  Input.flush();
  setState('drop');
}

// bots jump from the plane at their staggered time, parachute down, then become active on landing.
// runs during BOTH the drop and early play (some are still coming down after you land).
function updateAir(dt) {
  G.airClock += dt;
  for (const b of G.bots) {
    if (b.dead) continue;
    if (b.phase === 'air') {
      if (G.airClock >= b.jumpT) { b.phase = 'falling'; b.y = 150; b.mesh.visible = true; b.chute = makeParachute(); World.scene.add(b.chute); }
      continue;
    }
    if (b.phase === 'falling') {
      const fast = b.y > 45;
      b.y -= (fast ? 70 : 22) * dt;
      if (b.y <= 0) { b.y = 0; b.phase = 'ground'; if (b.chute) { World.scene.remove(b.chute); b.chute = null; } }
      updateCharMesh(b, false);
      if (b.chute) { b.chute.visible = b.y > 0.6; b.chute.position.set(b.x, b.y, b.z); }
    }
  }
}
function botsAboard() { let n = G.jumped ? 0 : 1; for (const b of G.bots) if (!b.dead && b.phase === 'air') n++; return n; }

function enterPlay() {
  if (G.plane) { World.scene.remove(G.plane.mesh); G.plane = null; }
  Zone.init();
  if (typeof spawnPet === 'function') spawnPet();   // your equipped pet drops in beside you
  Input.flush();
  setState('play');
  if (typeof showControlsHint === 'function') showControlsHint();
  // online: get a server match-start token (ties the result to a real, timed match)
  G.matchToken = null;
  if (typeof Net !== 'undefined' && Net.online && G.wallet && !G.guest) Net.matchStart(G.wallet).then(r => { if (r && r.ok) G.matchToken = r.token; });
}

/* ---------------- animated teaser background (title / menu) ---------------- */
function buildTeaser() {
  World.build();
  G.teaser = []; G.teaserT = 0;
  for (let i = 0; i < 18; i++) {
    const a = rand(0, TAU), rr = rand(8, 75);
    const t = {
      mesh: makeCharacter({ type: choice(CHAR_TYPES) }),
      x: Math.cos(a) * rr, z: Math.sin(a) * rr,
      ang: rand(-Math.PI, Math.PI), wanderAng: rand(-Math.PI, Math.PI), wanderT: rand(1, 3),
      walkPhase: rand(0, TAU), curWeapon: chance(0.55) ? choice(WEAPON_KEYS) : 'pan',
      isPlayer: false, muzzleT: 0, swingT: 0, y: 0,
    };
    World.scene.add(t.mesh);
    updateCharMesh(t, false);
    G.teaser.push(t);
  }
}

function updateTeaser(dt) {
  if (typeof updateHeroToken === 'function') updateHeroToken();
  G.teaserT += dt;
  const ang = G.teaserT * 0.07, r = 86;
  const cam = World.camera;
  cam.position.set(Math.cos(ang) * r, 42 + Math.sin(G.teaserT * 0.3) * 4, Math.sin(ang) * r);
  cam.lookAt(0, 5, 0);
  const lim = CFG.HALF - 20;
  for (const t of G.teaser) {
    t.wanderT -= dt; if (t.wanderT <= 0) { t.wanderAng = rand(-Math.PI, Math.PI); t.wanderT = rand(1.5, 3.5); }
    t.ang = angLerp(t.ang, t.wanderAng, 0.04);
    const nx = t.x + Math.sin(t.ang) * 3.2 * dt, nz = t.z + Math.cos(t.ang) * 3.2 * dt;
    if (Math.abs(nx) > lim || Math.abs(nz) > lim) t.wanderAng = Math.atan2(-t.x, -t.z);
    else { t.x = nx; t.z = nz; }
    t.walkPhase += dt * 7;
    updateCharMesh(t, true);
  }
}

/* ---------------- DROP / parachute ---------------- */
function moveAxes() {
  // forward = (sin yaw, cos yaw); screen-right = (-cos yaw, sin yaw)  [fixes A/D reversal]
  let ix, iz;
  const j = Input.joy;
  if (j && (Math.abs(j.x) > 0.12 || Math.abs(j.y) > 0.12)) { ix = j.x; iz = -j.y; }   // virtual joystick (up = forward)
  else {
    // W/S + Up/Down = forward/back · A/D = strafe · (← → arrows TURN the camera, handled in update)
    iz = ((Input.down('w') || Input.down('ArrowUp')) ? 1 : 0) - ((Input.down('s') || Input.down('ArrowDown')) ? 1 : 0);
    ix = ((Input.down('d')) ? 1 : 0) - ((Input.down('a')) ? 1 : 0);
  }
  const fx = Math.sin(G.yaw), fz = Math.cos(G.yaw), rx = -Math.cos(G.yaw), rz = Math.sin(G.yaw);
  return { mvx: fx * iz + rx * ix, mvz: fz * iz + rz * ix, moving: (Math.abs(ix) > 0.01 || Math.abs(iz) > 0.01) };
}
// ← → arrows rotate the camera (keyboard turning; mouse still aims)
function keyTurn(dt) { return (((Input.down('ArrowLeft')) ? 1 : 0) - ((Input.down('ArrowRight')) ? 1 : 0)) * 2.3 * dt; }

function lobbyPaused() {
  const s = document.getElementById('shop'), h = document.getElementById('howto');
  return (s && s.classList.contains('show')) || (h && h.classList.contains('show'));
}

function updateLobby(dt) {
  const p = G.player;
  G.lobbyTimer -= dt;   // ⏱️ real-time MMO: the lobby clock NEVER stops — not even with a panel open
  // refresh squad panel countdown once a second
  if (G._sqT !== Math.ceil(G.lobbyTimer) && typeof renderSquadPanel === 'function') { G._sqT = Math.ceil(G.lobbyTimer); renderSquadPanel(); }
  if (G.lobbyTimer <= 0) { startPlane(); return; }
  if (lobbyPaused()) { updateCamera(0); return; }   // a panel is open → freeze MOVEMENT only (time already advanced above)
  // HONEST live count: REAL players (from the VPS WebSocket) FIRST + the bots that actually exist. No fake inflation.
  const _rt = (typeof MP !== 'undefined' && MP.rt && typeof RT !== 'undefined' && RT.connected);
  G.lobbyPollT -= dt;
  if (G.lobbyPollT <= 0 && !_rt && typeof Net !== 'undefined' && Net.online) { G.lobbyPollT = 2; Net.lobby(G.presenceId).then(j => { if (j && j.ok) G.lobbyReal = j.count; }); }   // PHP fallback only
  const realN = _rt ? Math.max(1, RT.count) : Math.max(1, (G.lobbyReal || 1));
  G.numBots = Math.max(0, Math.min(botFillFor(G.maxSlots), G.maxSlots - realN));   // bots give way so real players always fit
  G.filled = clamp(realN + G.numBots, 1, G.maxSlots);
  G.yaw -= Input.mdx * 0.0024 * (G.sens || 1);
  G.yaw += keyTurn(dt);
  G.pitch += Input.mdy * 0.0024 * (G.sens || 1); G.pitch = clamp(G.pitch, 0.0, 1.1);
  // ---- PRACTICE your moves in the lobby: walk / sprint / jump / prone ----
  if (Input.hit('z')) G.prone = !G.prone;
  const fwdDown = Input.down('w') || Input.down('ArrowUp');
  if (Input.hit('w') || Input.hit('ArrowUp')) { if (G.clock - G.wTapT < 0.32) G.dblSprint = true; G.wTapT = G.clock; }
  if (!fwdDown) G.dblSprint = false;
  const ax = moveAxes();
  const sprint = !G.prone && ax.moving && (Input.down('Shift') || G.dblSprint);
  const spd = CFG.PLAYER_SPEED * (G.prone ? 0.42 : (sprint ? CFG.SPRINT : 1));
  if (ax.moving) {
    const l = Math.hypot(ax.mvx, ax.mvz) || 1;
    let nx = p.x + ax.mvx / l * spd * dt, nz = p.z + ax.mvz / l * spd * dt;
    const d = Math.hypot(nx, nz); if (d > 42) { nx = nx / d * 42; nz = nz / d * 42; }
    p.x = nx; p.z = nz; p.walkPhase += dt * (sprint ? 14 : 10);
  }
  if (Input.hit(' ') && p.grounded && !G.prone) { p.vy = CFG.JUMP; p.grounded = false; }
  p.vy -= CFG.GRAV * dt; p.y += p.vy * dt;
  if (p.y <= 0) { p.y = 0; p.vy = 0; p.grounded = true; }
  p.ang = G.yaw;
  updateCharMesh(p, ax.moving);
  for (const b of G.bots) {
    b.wanderT -= dt; if (b.wanderT <= 0) { b.wanderAng = rand(-Math.PI, Math.PI); b.wanderT = rand(1, 3); }
    b.ang = angLerp(b.ang, b.wanderAng, 0.05);
    let nx = b.x + Math.sin(b.ang) * 3.2 * dt, nz = b.z + Math.cos(b.ang) * 3.2 * dt;
    if (Math.hypot(nx, nz) > 42) b.wanderAng = Math.atan2(-b.x, -b.z);
    else { b.x = nx; b.z = nz; }
    b.walkPhase += dt * 7;
    updateCharMesh(b, true);
  }
  updateCamera(dt);
}

function updateDrop(dt) {
  const p = G.player, plane = G.plane;
  updateAir(dt);   // other players jump & parachute down (you can see them)
  if (!G.jumped) {
    G.dropTimer -= dt;
    plane.t += dt;
    const px = plane.sx + plane.dx * plane.speed * plane.t;
    const pz = plane.sz + plane.dz * plane.speed * plane.t;
    plane.mesh.position.set(px, 140, pz);
    plane.mesh.rotation.y = Math.atan2(plane.dx, plane.dz);
    p.x = px; p.z = pz; p.y = 140; p.mesh.visible = false;
    const cam = World.camera;
    cam.position.set(px - plane.dx * 22, 168, pz - plane.dz * 22);
    cam.lookAt(px + plane.dx * 14, 120, pz + plane.dz * 14);
    if (Math.abs(px) < CFG.HALF - 16 && Math.abs(pz) < CFG.HALF - 16) plane.entered = true;
    const out = plane.entered && (Math.abs(px) > CFG.HALF - 16 || Math.abs(pz) > CFG.HALF - 16);
    if (Input.mpressed || Input.hit(' ') || out || G.dropTimer <= 0) {   // click OR space jumps (no pointer-lock needed); also auto-jumps at the edge / when time's up
      G.jumped = true; p.vy = 0; p.mesh.visible = true;
      G.chute = makeParachute(); World.scene.add(G.chute);
    }
  } else {
    G.yaw -= Input.mdx * 0.0024; G.yaw += keyTurn(dt);
    const ax = moveAxes();
    const gx = ax.mvx, gz = ax.mvz;
    const glide = 16;
    p.x = clamp(p.x + gx * glide * dt, -CFG.HALF + 5, CFG.HALF - 5);
    p.z = clamp(p.z + gz * glide * dt, -CFG.HALF + 5, CFG.HALF - 5);
    const fast = p.y > 45;
    p.y -= (fast ? 62 : 15) * dt;
    if (p.y < 0) p.y = 0;
    p.ang = G.yaw;
    p.mesh.position.set(p.x, p.y, p.z); p.mesh.rotation.y = p.ang;
    if (G.chute) { G.chute.visible = p.y < 55 && p.y > 0.5; G.chute.position.set(p.x, p.y, p.z); }
    updateCamera(0);
    if (p.y <= 0) { if (G.chute) { World.scene.remove(G.chute); G.chute = null; } enterPlay(); }
  }
}

/* ---------------- PLAY ---------------- */
function updatePlay(dt) {
  const p = G.player;
  p._dmgTick = false;

  // PAUSE while an in-match screen (Inventory / Map / System) is open — freeze the whole sim
  if (typeof screensOpen === 'function' && screensOpen()) { updateCamera(0); return; }

  // 🏆 VICTORY LAP: after winning, keep the game running ~8s (run/shoot/celebrate) then show the result screen
  if (G.celebrating) {
    const before = G.celebrateT;
    G.celebrateT -= dt;
    if (Math.ceil(before) !== Math.ceil(G.celebrateT)) { G.shake = Math.max(G.shake || 0, 0.6); Sound.killConfirm && Sound.killConfirm(); }   // a celebratory pop each second
    if (G.celebrateT <= 0) { G.celebrating = false; const b = document.getElementById('winCele'); if (b) b.style.display = 'none'; setState('win'); return; }
  }

  // ---- DOWNED: you bleed out unless a squadmate revives you (can still crawl + look) ----
  if (p.downed) {
    p.bleed -= dt;
    if (p.bleed <= 0) { killEntity(p, p.knockedBy, 'bleed'); return; }
  }

  // ---- aim / zoom (teropong): hold C or right-click (not while driving / downed) ----
  G.ads = !G.inVehicle && !p.downed && (Input.down('c') || Input.mdownR);
  G.scoped = G.ads && p.hasScope;
  const targetFov = G.ads ? (p.hasScope ? (p.curWeapon === 'sniper' ? 22 : 32) : 56) : (G.sprinting ? 84 : 72);   // wider FOV while sprinting = clear "speed" feel
  G.fov += (targetFov - G.fov) * Math.min(1, dt * 12);
  World.camera.fov = G.fov; World.camera.updateProjectionMatrix();

  // ---- look · hold ALT = FREE-LOOK (orbit the camera without turning your aim) ----
  const sens = 0.0024 * (G.fov / 72) * (G.sens || 1);
  G.freeLook = !G.inVehicle && !p.downed && Input.down('Alt');
  if (G.freeLook) {
    G.freeYaw = (G.freeYaw || 0) - Input.mdx * sens;
    G.freePitch = clamp((G.freePitch || 0) + Input.mdy * sens, -0.5, 0.7);
  } else {
    G.freeYaw = 0; G.freePitch = 0;
    G.yaw -= Input.mdx * sens;
    G.yaw += keyTurn(dt);
    G.pitch += Input.mdy * sens;
    G.pitch = clamp(G.pitch, G.onPet ? -1.15 : -0.55, 1.15);   // riding (esp. eagle) → aim much higher up
  }
  // ---- LEAN (Q = left · E = right) — peek around cover ----
  const leanWant = (!G.inVehicle && !p.downed) ? ((Input.down('q') ? -1 : 0) + (Input.down('e') ? 1 : 0)) : 0;
  G.lean = (G.lean || 0) + (leanWant - (G.lean || 0)) * Math.min(1, dt * 12);
  // ---- T = tell your PET to STAY (stop following) / FOLLOW again ----
  if (Input.hit('t') && G.pet && !G.pet.dead && G.pet.owner === 'me') {
    G.petStay = !G.petStay;
    if (typeof showToast === 'function') showToast(G.petStay ? '🐾 Pet: STAY — waiting here' : '🐾 Pet: FOLLOW — coming with you');
    Sound.click && Sound.click();
  }

  updateTimers(p, dt);

  if (G.inVehicle) {
    G.prone = false;
    driveVehicle(p, dt);
  } else if (G.onPet && G.pet && !G.pet.dead) {
    G.prone = false;
    drivePet(p, dt);
  } else {
    if (Input.hit('z') || Input.hit('Control')) G.prone = !G.prone;   // Z / Ctrl = crouch / prone
    // double-tap ANY movement key, then KEEP HOLDING that same key = sprint / lari kencang
    for (const k of MOVE_KEYS) {
      if (Input.hit(k)) {
        if (G.lastTapKey === k && (G.clock - G.wTapT) < 0.32) { G.dblSprint = true; G.sprintKey = k; }
        G.lastTapKey = k; G.wTapT = G.clock;
      }
    }
    // sprint ends as soon as the key that started it is released (so it can't "bleed" onto other keys)
    if (G.dblSprint && (!G.sprintKey || !Input.down(G.sprintKey))) { G.dblSprint = false; G.sprintKey = null; }
    // ---- walk (WASD + arrows; A=left, D=right) ----
    const ax = moveAxes();
    let mvx = ax.mvx, mvz = ax.mvz; const moving = ax.moving; p.moving = moving;
    const sprint = !G.prone && !p.downed && moving && (Input.down('Shift') || G.dblSprint);
    G.sprinting = sprint;   // drives the sprint FOV "speed" effect
    const speed = CFG.PLAYER_SPEED * (p.downed ? 0.32 : (G.prone ? 0.42 : (sprint ? CFG.SPRINT : 1)));   // crawl while downed
    if (moving) {
      const l = Math.hypot(mvx, mvz) || 1; mvx /= l; mvz /= l;
      const c = World.collide(p.x + mvx * speed * dt, p.z + mvz * speed * dt, p.r, p.y);   // y-aware: walls don't block on the roof
      p.x = c.x; p.z = c.z;
      p.walkPhase += dt * (sprint ? 14 : 9);
    }
    const gy = (World.groundY ? World.groundY(p.x, p.z, p.y) : 0);   // walkable surface height (rooftops / ramps)
    if (Input.hit(' ') && p.grounded && !G.prone && !p.downed) { p.vy = CFG.JUMP; p.grounded = false; }  // Space = jump
    p.vy -= CFG.GRAV * dt; p.y += p.vy * dt;
    if (p.y <= gy) { p.y = gy; p.vy = 0; p.grounded = true; }        // land on ground / ramp / roof
    else if (p.y > gy + 0.06) { p.grounded = false; }               // stepped off an edge → fall
    p.ang = G.yaw;
    updateCharMesh(p, moving);
  }

  // ---- weapons: 1/2 = gun slots · 3 = pistol · 4 = melee · 5 = throwable · wheel = quick swap ----
  if (Input.hit('1')) { p.drawSlot(0); p.fireOverride = null; G.moloMode = false; Sound.click(); }
  if (Input.hit('2')) { p.drawSlot(1); p.fireOverride = null; G.moloMode = false; Sound.click(); }
  if (Input.hit('3')) { const pi = p.slots.findIndex(s => s && WEAPONS[s.key] && WEAPONS[s.key].tier === 1); if (pi >= 0) { p.drawSlot(pi); p.fireOverride = null; G.moloMode = false; Sound.click(); } }  // pistol
  if (Input.hit('4')) { p.curWeapon = 'pan'; p.mag = 0; p.fireOverride = null; G.moloMode = false; Sound.click(); }   // melee
  if (Input.wheel !== 0) { p.swap(); p.fireOverride = null; G.moloMode = false; Sound.click(); }
  if (Input.hit('r')) doReload(p);
  // B = fire-mode toggle (single / auto) for guns with a magazine
  if (Input.hit('b')) { const ww = WEAPONS[p.curWeapon]; if (ww && ww.mag > 0 && !ww.rocket) { p.fireOverride = (p.fireOverride == null) ? !ww.auto : !p.fireOverride; if (typeof bigBanner === 'function') bigBanner('streakBanner', p.fireOverride ? '🔁 AUTO' : '🎯 SINGLE', 0.8); } }

  // mouse-button EDGES (Input.mdown is a persistent held-state, so we detect press/release ourselves)
  const mDownEdge = Input.mdown && !G._prevMdown;
  const mUpEdge = !Input.mdown && G._prevMdown;
  const canClick = Input.locked || Input.touchMode;

  // ---- MOLOTOV: G (or 🔥) readies a bomb in hand; HOLD a FRESH click to charge, RELEASE to throw ----
  if (G.inVehicle || p.downed) { G.moloMode = false; G.moloCharge = 0; G._moloCharging = false; }
  else {
    if (Input.hit('g') || Input.hit('5')) {
      if (G.moloMode) { G.moloMode = false; G.moloCharge = 0; G._moloCharging = false; }
      else if (p.molotovs > 0) { G.moloMode = true; G.moloCharge = 0; G._moloCharging = false; Sound.click(); }
      else if (typeof bigBanner === 'function') bigBanner('streakBanner', 'No molotov! 🔥', 1.0);
    }
    if (G.moloMode && p.molotovs > 0) {
      if (!canClick) { G.moloCharge = 0; G._moloCharging = false; }        // lost pointer lock → pause/reset
      else {
        if ((mDownEdge || Input.mpressed)) G._moloCharging = true;         // only a FRESH press starts a throw (held button is ignored)
        if (G._moloCharging && Input.mdown) G.moloCharge = Math.min(1, G.moloCharge + dt / 0.85);
        const tap = Input.mpressed && !Input.mdown;                        // sub-frame tap (press+release same frame, common on touch)
        if (G._moloCharging && (mUpEdge || tap)) {                         // release → throw (floor so quick taps still lob)
          throwMolotov(p, Math.max(0.12, G.moloCharge));
          G.moloCharge = 0; G._moloCharging = false;
          if (p.molotovs <= 0) G.moloMode = false;                         // out of bombs → back to your gun
        }
      }
    } else { G.moloMode = false; G.moloCharge = 0; G._moloCharging = false; }
  }
  // if molotov mode just ended with the button still held, don't let an auto weapon insta-fire — wait for a release
  if (G._prevMoloMode && !G.moloMode && Input.mdown) G._fireLock = true;
  if (mUpEdge) G._fireLock = false;
  G._prevMoloMode = G.moloMode;

  if (!p.downed) handleHeal(p, dt, p._dmgTick);   // H = use a stored heal (can't self-heal while downed)
  else { p.healChan = null; }

  // ---- REVIVE: hold E near a downed squadmate (costs one heal from your bag, ~3s) ----
  const prevRevive = G.reviveTarget;
  G.reviveTarget = null; G._reviving = false; G.reviveHasHeal = false; G._reviveGhost = false;
  if (!p.downed && !G.inVehicle) {
    let best = null, bd = REVIVE_RANGE * REVIVE_RANGE, isGhost = false;
    if (G.downedCount > 0) for (const b of G.bots) if (!b.dead && b.downed && b.team === p.team) { const d = dist2(p.x, p.z, b.x, b.z); if (d < bd) { bd = d; best = b; isGhost = false; } }
    if (typeof MP !== 'undefined' && MP.on && !MP.pvp) { const gd = MP.nearestDownedGhost(p.x, p.z, REVIVE_RANGE); if (gd) { const d = dist2(p.x, p.z, gd.x, gd.z); if (d < bd) { bd = d; best = gd; isGhost = true; } } }   // co-op: revive real friend
    G.reviveTarget = best; G._reviveGhost = isGhost;
    if (best) {
      const hasHeal = (p.heals.bandage + p.heals.medkit) > 0; G.reviveHasHeal = hasHeal;
      if (hasHeal && Input.down('f')) {           // HOLD F to revive
        best.reviveProg = (best.reviveProg || 0) + dt; G._reviving = true;
        if (best.reviveProg >= REVIVE_TIME) {
          if (p.heals.medkit > 0) p.heals.medkit--; else p.heals.bandage--;
          if (isGhost) { MP.reviveGhost(best); best.reviveProg = 0; best.tdowned = false; if (typeof bigBanner === 'function') bigBanner('killBanner', '✅ Revived ' + (best.name || 'friend') + '!', 1.1); }
          else reviveEntity(best);
        }
      } else { best.reviveProg = 0; }
    }
  }
  if (prevRevive && prevRevive !== G.reviveTarget) prevRevive.reviveProg = 0;   // reset if you stepped to a different/none mate

  updateThrowables(dt);
  updateFires(dt);
  updatePet(dt);
  if (p.camoT > 0) p.camoT -= dt;
  updateCamoVisual(p);

  // ---- INTERACT: F = revive (hold, above) / enter-exit vehicle / pick up loot (context-sensitive) ----
  handlePickup(p);
  let didPickup = false;
  const fTap = Input.hit('f') && !p.downed;
  const reviveActionable = G.reviveTarget && G.reviveHasHeal;   // hold-F is busy reviving
  if (fTap && !reviveActionable) {
    let nearVeh = null;
    if (!G.inVehicle && !G.onPet && World.vehicles) { let bd = 4.2 * 4.2; for (const v of World.vehicles) { const d = dist2(p.x, p.z, v.x, v.z); if (d < bd) { bd = d; nearVeh = v; } } }
    const nearPet = (!G.inVehicle && !G.onPet && G.pet && petRideable(G.pet) && dist2(p.x, p.z, G.pet.x, G.pet.z) < (G.pet.r + 2.6) * (G.pet.r + 2.6)) ? G.pet : null;
    if (G.onPet) dismountPet(p);
    else if (G.inVehicle || nearVeh) toggleVehicle(p);
    else if (nearPet) mountPet(p);
    else if (G.nearLoot) { doPickup(p, G.nearLoot); didPickup = true; }
  }

  // ---- fire: left-click / touch FIRE button (disabled while a molotov is readied or just thrown) ----
  const w = WEAPONS[p.curWeapon];
  const eauto = (p.fireOverride != null) ? p.fireOverride : w.auto;   // B can flip single/auto
  const wantFire = (eauto ? Input.mdown : Input.mpressed) && !didPickup && !G.moloMode && !G._fireLock && !p.downed && !G.freeLook && (Input.locked || Input.touchMode);
  if (wantFire && p.fireCD <= 0 && !p.reloading) {
    if (w.melee) meleeAttack(p);
    else if (w.mag > 0 && p.mag <= 0) doReload(p);
    else playerShoot();
  }
  G._prevMdown = Input.mdown;   // remember held-state for next frame's press/release edges

  Zone.update(dt);
  applyZone(dt);

  // zone siren on shrink start / when you step outside the safe area
  if (Zone.sub === 'shrink' && G.prevZoneSub !== 'shrink') Sound.siren();
  G.prevZoneSub = Zone.sub;
  const outNow = Zone.outside(p.x, p.z);
  if (outNow && !G.wasOutside) Sound.siren();
  G.wasOutside = outNow;
  G.outZone = outNow;   // drives the red on-screen warning

  // low-HP heartbeat + red vignette
  if (p.hp > 0 && p.hp < 30) { G.lowHp = true; G.hbT -= dt; if (G.hbT <= 0) { Sound.heartbeat(); G.hbT = 0.5 + (p.hp / 30) * 0.5; } } else G.lowHp = false;

  // missions: survive timer + first time you get inside a house
  missionEvent('survive', null, Math.floor(G.matchTime));
  if (!G.enteredHouse) { for (const f of World.footprints) { if (f.house && Math.abs(p.x - f.x) < f.hw - 1 && Math.abs(p.z - f.z) < f.hd - 1) { G.enteredHouse = true; missionEvent('house', 1); break; } } }

  updateSupply(dt);

  updateAir(dt);   // bots still parachuting in
  for (const b of G.bots) if (b.phase === 'ground') botThink(b, dt);

  updateLoot(dt);
  World.updateTracers(dt);
  updateCamera(dt);

  if (G.hurtFlash > 0) G.hurtFlash -= dt;
  if (G.hitMarker > 0) G.hitMarker -= dt;
  G.matchTime += dt;
}

/* ---------------- vehicles ---------------- */
function toggleVehicle(p) {
  // never carry a stale sprint across entering/leaving a vehicle
  G.dblSprint = false; G.sprintKey = null; G.lastTapKey = null; G.wTapT = -9;
  if (G.inVehicle) {
    const v = G.inVehicle; G.inVehicle = null; v.speed = 0;
    const c = World.collide(v.x - Math.cos(v.ang) * (v.r + 1.4), v.z + Math.sin(v.ang) * (v.r + 1.4), p.r);
    p.x = c.x; p.z = c.z; p.y = 0; p.mesh.visible = true;
    return;
  }
  let best = null, bd = 4.2 * 4.2;
  for (const v of World.vehicles) { const d = dist2(p.x, p.z, v.x, v.z); if (d < bd) { bd = d; best = v; } }
  if (best) { G.inVehicle = best; best.ang = G.yaw; p.mesh.visible = false; Sound.pickup(); if (!G.rodeVehicle) { G.rodeVehicle = true; missionEvent('vehicle', 1); } }
}

function driveVehicle(p, dt) {
  const v = G.inVehicle;
  const accel = (Input.down('w') || Input.down('ArrowUp')) ? 1 : ((Input.down('s') || Input.down('ArrowDown')) ? -0.55 : 0);
  const steer = ((Input.down('a') || Input.down('ArrowLeft')) ? 1 : 0) - ((Input.down('d') || Input.down('ArrowRight')) ? 1 : 0);
  v.speed += accel * 150 * dt;   // strong engine so it actually REACHES maxSpeed (a vehicle should feel FAST)
  v.speed *= 0.965;
  v.speed = clamp(v.speed, -v.maxSpeed * 0.4, v.maxSpeed);
  v.ang += steer * 1.7 * dt * clamp(Math.abs(v.speed) / 5, 0, 1) * (v.speed < 0 ? -1 : 1);
  const fx = Math.sin(v.ang), fz = Math.cos(v.ang);
  const nx = v.x + fx * v.speed * dt, nz = v.z + fz * v.speed * dt;
  const c = World.collide(nx, nz, v.r);
  if (dist2(c.x, c.z, nx, nz) > 0.4) v.speed *= 0.3;
  v.x = c.x; v.z = c.z;
  v.mesh.position.set(v.x, 0, v.z); v.mesh.rotation.y = v.ang;
  if (Math.abs(v.speed) > 8) for (const b of G.bots) {
    if (!b.dead && dist2(b.x, b.z, v.x, v.z) < (v.r + 0.7) * (v.r + 0.7)) applyDamage(b, 55 * dt, p, 'car');
  }
  // driver sits in the OPEN-TOP vehicle — head pokes out
  p.x = v.x; p.z = v.z; p.y = v.seatY; p.ang = v.ang; p.moving = Math.abs(v.speed) > 4;
  p.mesh.visible = true;
  updateCharMesh(p, false);
}

/* ---------------- PET in-match: ride like a vehicle, but it can DIE + has an owner lock ---------------- */
function spawnPet() {
  if (G.pet && G.pet.mesh && World.scene) World.scene.remove(G.pet.mesh);
  G.pet = null; G.onPet = false;
  if (G.guest || !G.activePet || !(G.pets || []).includes(G.activePet)) return;
  const d = petDef(G.activePet); if (!d) return;
  const p = G.player; const mesh = makePet(G.activePet); World.scene.add(mesh);
  const a = rand(0, TAU); const flying = G.activePet === 'eagle';
  G.pet = { type: G.activePet, x: p.x + Math.cos(a) * 3.2, z: p.z + Math.sin(a) * 3.2, ang: a, speed: 0,
    hp: d.hp, maxhp: d.hp, r: d.r, maxSpeed: d.maxSpeed, saddleY: d.saddleY, mesh,
    owner: 'me', ownerDead: false, dead: false, walk: 0, y: flying ? 5 : 0, vy: 0, flying };
  G.petStay = false;   // new pet starts in FOLLOW mode (press T to make it stay)
  mesh.userData.petEnt = G.pet; syncPetMesh();
}
function petRideable(pet) {
  if (!pet || pet.dead) return false;
  if (pet.owner === 'me') return !G.player.dead;   // YOUR pet: ride only while you're alive
  return pet.ownerDead;                              // someone else's pet: only after their owner dies
}
function mountPet(p) {
  if (!G.pet || !petRideable(G.pet)) return;
  G.dblSprint = false; G.sprintKey = null; G.lastTapKey = null; G.wTapT = -9;
  G.onPet = true; G.pet.ang = G.yaw; p.mesh.visible = false; G.prone = false; G.moloMode = false; Sound.pickup && Sound.pickup();
}
function dismountPet(p) {
  if (!G.onPet || !G.pet) return;
  G.onPet = false; G.pet.speed = 0; G.pet.vy = 0;
  const c = World.collide(G.pet.x - Math.cos(G.pet.ang) * (G.pet.r + 1.2), G.pet.z + Math.sin(G.pet.ang) * (G.pet.r + 1.2), p.r);
  p.x = c.x; p.z = c.z; p.y = 0; p.grounded = true; p.vy = 0; p.mesh.visible = true;   // hop off onto the ground
}
function drivePet(p, dt) {
  const v = G.pet;
  const fwd = (Input.down('w') || Input.down('ArrowUp')) ? 1 : 0;
  const rev = (!v.flying && (Input.down('s') || Input.down('ArrowDown'))) ? -0.5 : 0;   // ground pets reverse; eagle uses S to DIVE
  const steer = ((Input.down('a') || Input.down('ArrowLeft')) ? 1 : 0) - ((Input.down('d') || Input.down('ArrowRight')) ? 1 : 0);
  v.speed += (fwd + rev) * 150 * dt; v.speed *= 0.96;
  v.speed = clamp(v.speed, -v.maxSpeed * 0.35, v.maxSpeed);
  v.ang += steer * 1.9 * dt * clamp(Math.abs(v.speed) / 5, 0, 1) * (v.speed < 0 ? -1 : 1);
  const fx = Math.sin(v.ang), fz = Math.cos(v.ang);
  const nx = v.x + fx * v.speed * dt, nz = v.z + fz * v.speed * dt;
  const c = World.collide(nx, nz, v.r, v.y);
  if (dist2(c.x, c.z, nx, nz) > 0.4) v.speed *= 0.4;
  v.x = c.x; v.z = c.z; v.walk += Math.abs(v.speed) * dt;
  // ---- vertical: jump (ground pets) / fly (eagle) ----
  const terrainY = (World.groundY ? World.groundY(v.x, v.z, v.y) : 0);
  if (v.flying) {                                  // 🦅 eagle FLIES: SPACE climb · S/Ctrl dive · hovers otherwise
    const up = (Input.down(' ') ? 1 : 0) - ((Input.down('Control') || Input.down('s') || Input.down('ArrowDown')) ? 1 : 0);
    v.vy += up * 32 * dt; v.vy *= 0.9; v.vy = clamp(v.vy, -16, 14);
    v.y = clamp(v.y + v.vy * dt, terrainY + 1.5, 13);   // 🦅 low flight ceiling (was 36 — flew too high)
  } else {                                         // 🐎 ground pets: SPACE jumps
    if (Input.hit(' ') && v.y <= terrainY + 0.06) v.vy = CFG.JUMP * 0.98;
    v.vy -= CFG.GRAV * dt; v.y += v.vy * dt;
    if (v.y <= terrainY) { v.y = terrainY; v.vy = 0; }
  }
  if (Math.abs(v.speed) > 8 && v.y < terrainY + 1.5) for (const b of G.bots) { if (!b.dead && dist2(b.x, b.z, v.x, v.z) < (v.r + 0.8) * (v.r + 0.8)) applyDamage(b, 60 * dt, p, 'pet'); }
  p.x = v.x; p.z = v.z; p.y = v.y + v.saddleY; p.ang = v.ang; p.moving = Math.abs(v.speed) > 4;
  p.mesh.visible = true; updateCharMesh(p, false); syncPetMesh();
}
function syncPetMesh() {
  const v = G.pet; if (!v || !v.mesh) return;
  v.mesh.position.set(v.x, v.y || 0, v.z); v.mesh.rotation.y = v.ang; v.mesh.rotation.z = v.dead ? 1.4 : 0;
  const legs = v.mesh.userData.legs || []; const s = Math.sin(v.walk * 4);
  for (let i = 0; i < legs.length; i++) {
    if (v.type === 'eagle') legs[i].rotation.z = (i === 0 ? 0.35 : -0.35) + Math.sin(v.walk * 6) * 0.45 * (i === 0 ? 1 : -1);
    else legs[i].rotation.x = (i % 2 ? s : -s) * 0.5;
  }
}
function petTakeDamage(amt) { const v = G.pet; if (!v || v.dead) return; v.hp -= amt; if (v.hp <= 0) { v.hp = 0; v.dead = true; if (G.onPet) dismountPet(G.player); } }
// 🫥 camo cloak visual: a translucent shimmer around you while the cloak is active
function updateCamoVisual(p) {
  const on = p.camoT > 0 && !p.dead;
  if (on && !p.camoMesh) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.8, 1.1), new THREE.MeshLambertMaterial({ color: 0x5f7a4a, transparent: true, opacity: 0.45, depthWrite: false }));
    m.position.y = 1.4; p.camoMesh = m; if (p.mesh) p.mesh.add(m);
  } else if (!on && p.camoMesh) { if (p.mesh) p.mesh.remove(p.camoMesh); p.camoMesh = null; }
}
function petOf(obj) { while (obj) { if (obj.userData && obj.userData.petEnt) return obj.userData.petEnt; obj = obj.parent; } return null; }
function updatePet(dt) {
  const v = G.pet; if (!v) return;
  if (v.dead) { syncPetMesh(); return; }
  if (G.player.dead) v.ownerDead = true;   // owner down → pet freed (others can ride in MP)
  if (typeof Zone !== 'undefined' && Zone.outside && Zone.outside(v.x, v.z)) petTakeDamage((Zone.curDps || 1) * dt);   // pet bleeds in the gas
  if (!G.onPet) {
    // 🐾 FOLLOW the owner automatically (your own pet, while you're alive)
    if (v.owner === 'me' && !G.player.dead) {
      const p = G.player; const dx = p.x - v.x, dz = p.z - v.z, dd = Math.hypot(dx, dz);
      const want = 3.6;
      if (!G.petStay && dd > want) {                    // FOLLOW: walk toward you · STAY (T): hold position
        v.ang = angLerp(v.ang, Math.atan2(dx, dz), Math.min(1, dt * 5));
        const spd = Math.min(v.maxSpeed * 0.85, (dd - want) * 4.5);
        const c = World.collide(v.x + Math.sin(v.ang) * spd * dt, v.z + Math.cos(v.ang) * spd * dt, v.r, v.y);
        v.x = c.x; v.z = c.z; v.walk += spd * dt;
      }
      const terrainY = (World.groundY ? World.groundY(v.x, v.z, v.y) : 0);
      const hoverY = G.petStay ? (terrainY + 4) : ((p.y || 0) + 5);   // STAY: hover low in place · FOLLOW: match your height
      if (v.flying) { v.y += (hoverY - v.y) * Math.min(1, dt * 2); v.y = Math.max(v.y, terrainY + 2); }  // eagle hovers
      else { v.vy -= CFG.GRAV * dt; v.y += v.vy * dt; if (v.y <= terrainY) { v.y = terrainY; v.vy = 0; } }
    }
    syncPetMesh();
  }
}

function meleeAttack(p) {
  const w = WEAPONS[p.curWeapon];
  p.fireCD = w.rof; p.swingT = 0.22;
  Sound.shoot(w);
  let best = null, bd = w.range * w.range;
  for (const b of G.bots) {
    if (b.dead) continue;
    const dx = b.x - p.x, dz = b.z - p.z, d2 = dx * dx + dz * dz;
    if (d2 < bd && Math.abs(normAng(Math.atan2(dx, dz) - p.ang)) < 1.3) { bd = d2; best = b; }
  }
  if (best) { applyDamage(best, w.dmg, p, p.curWeapon); G.hitMarker = 0.2; Sound.hit(); }
}

function playerShoot() {
  const p = G.player, w = WEAPONS[p.curWeapon];
  p.fireCD = w.rof; p.muzzleT = 0.05; p.fireMark = 1.4;   // gunfire reveals you on the map (and to other players)
  if (w.mag > 0) { p.mag--; const s = p.slots[p.active]; if (s) s.mag = p.mag; }
  Sound.shoot(w);
  G.shake = Math.min(9, G.shake + (w.tier >= 4 ? 7 : 2.4));
  G.pitch = clamp(G.pitch - w.recoil * 0.5, -0.55, 1.15);

  const cam = World.camera;
  cam.getWorldDirection(_fwd);
  _right.copy(_fwd).cross(WORLD_UP).normalize();
  _up.copy(_right).cross(_fwd).normalize();
  const mx = p.x + Math.sin(p.ang) * 0.6, my = 1.5, mz = p.z + Math.cos(p.ang) * 0.6;

  G.shootTargets = World.solids.slice();
  for (const b of G.bots) if (!b.dead) G.shootTargets.push(b.mesh);
  if (typeof MP !== 'undefined' && MP.on && MP.pvp) MP.shootMeshes(G.shootTargets);   // real players (PvP)

  // BAZOOKA: single rocket that explodes on impact (area damage)
  if (w.rocket) {
    _dir.copy(_fwd);
    _ray.set(cam.position, _dir); _ray.far = w.range;
    const hits = _ray.intersectObjects(G.shootTargets, true);
    let wallDist = Infinity;
    _end.copy(cam.position).addScaledVector(_dir, w.range);
    if (hits.length) { _end.copy(hits[0].point); wallDist = hits[0].distance; }   // rocket flies exactly where you aim
    World.tracer(p.x + Math.sin(p.ang) * 0.6, 1.85, p.z + Math.cos(p.ang) * 0.6, _end.x, _end.y, _end.z, 0xffa040);
    explode(_end.x, _end.z, w, p);
    G.hitMarker = 0.2;
    if (p.mag <= 0 && w.mag > 0) doReload(p);
    return;
  }

  // ---- soft AIM-ASSIST: if an enemy sits within a small cone of your crosshair, nudge the shot
  // onto their chest. The raycast below still runs, so walls/cover keep blocking — this just makes
  // hitting forgiving (you only need to be ROUGHLY on target). Bazooka above is exempt (skill aim).
  {
    const cp = cam.position;
    let bestDot = Math.cos(0.17), aim = null;   // ~10° magnet cone
    const consider = (ex, ey, ez) => {
      const dx = ex - cp.x, dy = ey - cp.y, dz = ez - cp.z, dd = Math.hypot(dx, dy, dz);
      if (dd < 1.2 || dd > w.range) return;
      const dot = (dx * _fwd.x + dy * _fwd.y + dz * _fwd.z) / dd;
      if (dot > bestDot) { bestDot = dot; aim = { x: dx / dd, y: dy / dd, z: dz / dd }; }
    };
    for (const b of G.bots) if (!b.dead && (!b.phase || b.phase === 'ground')) consider(b.x, (b.y || 0) + 1.1, b.z);
    if (typeof MP !== 'undefined' && MP.on && MP.pvp && MP.ghosts) for (const g of MP.ghosts.values()) if (g.mesh && g.mesh.visible && !g.tdead && !g.tdowned && !g.friend) consider(g.x, (g.y || 0) + 1.1, g.z);
    if (aim) { _fwd.set(aim.x, aim.y, aim.z); _right.copy(_fwd).cross(WORLD_UP).normalize(); _up.copy(_right).cross(_fwd).normalize(); }
  }

  const sf = (G.ads ? 0.4 : 1) * (G.prone ? 0.6 : 1); // tighter spread while aiming / prone
  for (let pel = 0; pel < w.pellets; pel++) {
    const sx = (Math.random() - 0.5) * 2 * w.spread * sf, sy = (Math.random() - 0.5) * 2 * w.spread * sf;
    _dir.copy(_fwd).addScaledVector(_right, sx).addScaledVector(_up, sy).normalize();
    _ray.set(cam.position, _dir); _ray.far = w.range;
    const hits = _ray.intersectObjects(G.shootTargets, true);
    let ent = null; let gh = null; let hitObj = null; let headshot = false; let hitGround = false;
    _end.copy(cam.position).addScaledVector(_dir, w.range);
    // pure hitscan — you only hit what the crosshair is actually on (no auto-aim)
    if (hits.length) {
      _end.copy(hits[0].point); ent = entityOf(hits[0].object);
      if (!ent && typeof ghostOf === 'function') gh = ghostOf(hits[0].object);   // a real player (PvP)
      if (!ent && !gh) hitObj = hits[0].object;
      if (ent && !ent.isPlayer) headshot = (hits[0].point.y - (ent.y || 0)) >= 1.85;   // head zone → instakill
      else if (gh) headshot = (hits[0].point.y - (gh.y || 0)) >= 1.85;
    } else if (_dir.y < -0.01) {   // no solid hit — does it strike the ground?
      const tg = -cam.position.y / _dir.y;
      if (tg > 0 && tg < w.range) { _end.copy(cam.position).addScaledVector(_dir, tg); hitGround = true; }
    }
    World.tracer(mx, my, mz, _end.x, _end.y, _end.z, 0xfff2a0);
    if (ent && !ent.isPlayer && !ent.dead) {
      applyDamage(ent, w.dmg, p, p.curWeapon, headshot);
      G.hitMarker = 0.18; Sound.hit();
    } else if (gh) {
      MP.hit(gh.pid, w.dmg, headshot);   // tell the real player they got hit
      G.hitMarker = 0.18; Sound.hit();
      if (typeof floatDamage === 'function') floatDamage(gh.x, 1.9, gh.z, headshot ? 'HS' : Math.round(w.dmg));
    } else if (hitObj) {
      const broke = World.hitDestructible(hitObj, w.dmg);   // door / tree
      if (broke) G.hitMarker = 0.12;
      World.impact(_end.x, _end.y, _end.z, broke ? 0x9be86a : 0xdfe6ee);   // 💥 spark on tree (green) / wall (white)
    } else if (hitGround) {
      World.impact(_end.x, 0.06, _end.z, 0xc7a06a);   // 💨 dust on the ground
    }
  }
  if (p.mag <= 0 && w.mag > 0) doReload(p);
}

function entityOf(obj) {
  while (obj) { if (obj.userData && obj.userData.entity) return obj.userData.entity; obj = obj.parent; }
  return null;
}

// rocket/bazooka area explosion: damage everyone within splash (falloff) + FX + shake
function explode(x, z, w, attacker) {
  World.explosion(x, 1.0, z, w.splash);
  const hit = (e) => {
    if (e.dead) return;
    const d = dist(e.x, e.z, x, z);
    if (d >= w.splash) return;
    const falloff = 1 - (d / w.splash) * 0.7;   // direct hit ≈ 1.0, edge ≈ 0.3
    // 💥 bazooka is brutal but NOT a one-shot: a DIRECT hit leaves a sliver (~12% HP).
    // armor/helmet raise max HP, so you survive with a bit more left.
    const dmg = w.rocket ? (e.maxhp * 0.88 * falloff) : (w.dmg * falloff);
    applyDamage(e, dmg, attacker, 'bazooka');
  };
  if (G.player && !G.player.dead) hit(G.player);
  for (const b of G.bots) hit(b);
  // blow apart doors & trees caught in the blast
  if (World.destructibles) for (const rec of World.destructibles.slice()) {
    if (!rec.dead && dist(rec.x, rec.z, x, z) < w.splash) World.hitDestructible(rec.owner, w.dmg);
  }
  const pd = G.player ? dist(G.player.x, G.player.z, x, z) : 999;
  if (pd < 45) G.shake = Math.min(16, G.shake + 13 * (1 - pd / 45));
  Sound.explosion();
}

/* ---------------- molotov (throwable G) ---------------- */
function throwMolotov(p, charge) {
  if (!p.molotovs || p.molotovs <= 0) return;
  p.molotovs--;
  charge = clamp(charge || 0, 0, 1);
  const cam = World.camera;
  cam.getWorldDirection(_fwd);
  const mesh = makeMolotovProj();
  const sx = p.x + Math.sin(p.ang) * 0.6, sy = 1.7, sz = p.z + Math.cos(p.ang) * 0.6;
  mesh.position.set(sx, sy, sz);
  World.scene.add(mesh);
  const power = 13 + charge * 22;                       // charge → throw distance
  G.throwables.push({
    mesh, x: sx, y: sy, z: sz,
    vx: _fwd.x * power, vy: _fwd.y * power + (4 + charge * 6), vz: _fwd.z * power,
    attacker: p, spin: rand(6, 11),
  });
  Sound.lob();
}

function updateThrowables(dt) {
  for (let i = G.throwables.length - 1; i >= 0; i--) {
    const t = G.throwables[i];
    t.vy -= 24 * dt;
    t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
    t.mesh.position.set(t.x, t.y, t.z);
    t.mesh.rotation.x += t.spin * dt; t.mesh.rotation.z += t.spin * 0.6 * dt;
    let blew = false;
    if (t.y <= 0.2) blew = true;                                   // hit ground
    else if (Math.abs(t.x) > CFG.HALF - 1 || Math.abs(t.z) > CFG.HALF - 1) blew = true;
    else for (const b of G.bots) { if (!b.dead && (!b.phase || b.phase === 'ground') && dist2(b.x, b.z, t.x, t.z) < 1.2 * 1.2) { blew = true; break; } }
    if (blew) {
      t.mesh.traverse(o => { if (o.material && o.material.dispose) o.material.dispose(); });
      World.scene.remove(t.mesh);
      molotovBurst(t.x, t.z, t.attacker);
      G.throwables.splice(i, 1);
    }
  }
}

function molotovBurst(x, z, attacker) {
  World.explosion(x, 0.6, z, MOLOTOV.splash * 0.6);
  Sound.explosion();
  // direct impact damage with falloff
  const hit = (e) => {
    if (!e || e.dead) return;
    const d = dist(e.x, e.z, x, z);
    if (d < MOLOTOV.splash) applyDamage(e, MOLOTOV.dmg * (1 - (d / MOLOTOV.splash) * 0.65), attacker, 'molotov');
  };
  hit(G.player);
  for (const b of G.bots) hit(b);
  // lingering fire field that burns over time
  const mesh = makeFireField(MOLOTOV.splash);
  mesh.position.set(x, 0, z);
  World.scene.add(mesh);
  G.fires.push({ mesh, x, z, r: MOLOTOV.splash, t: MOLOTOV.fireTime, attacker, tick: 0 });
}

function updateFires(dt) {
  for (let i = G.fires.length - 1; i >= 0; i--) {
    const f = G.fires[i];
    f.t -= dt;
    // flicker the flame cubes
    for (const c of f.mesh.children) {
      const u = c.userData; u.ph += dt * 10;
      const s = u.baseH * (0.7 + 0.3 * Math.sin(u.ph));
      c.scale.y = s; c.position.y = s / 2;
      c.material.opacity = clamp(0.5 + 0.4 * Math.sin(u.ph * 0.7), 0.2, 0.9) * clamp(f.t / 0.8, 0, 1);
    }
    // burn anyone standing in it (~5 ticks/sec)
    f.tick -= dt;
    if (f.tick <= 0) {
      f.tick = 0.2;
      const burn = (e) => { if (e && !e.dead && dist(e.x, e.z, f.x, f.z) < f.r) applyDamage(e, MOLOTOV.fireDmg * 0.2, f.attacker, 'molotov'); };
      burn(G.player);
      for (const b of G.bots) burn(b);
    }
    if (f.t <= 0) { f.mesh.traverse(o => { if (o.material && o.material.dispose) o.material.dispose(); }); World.scene.remove(f.mesh); G.fires.splice(i, 1); }
  }
}

function handleHeal(p, dt, took) {
  if (Input.hit('h') && !p.healChan && p.hp < p.maxhp) {
    if (p.heals.medkit > 0) p.healChan = { type: 'medkit', t: 3.0, dur: 3.0 };
    else if (p.heals.bandage > 0) p.healChan = { type: 'bandage', t: 2.0, dur: 2.0 };
  }
  if (p.healChan) {
    if (took) { p.healChan = null; return; }   // taking damage cancels the heal
    p.healChan.t -= dt;
    if (p.healChan.t <= 0) {
      if (p.healChan.type === 'medkit') { p.hp = p.maxhp; p.heals.medkit--; }
      else { p.hp = Math.min(p.maxhp, p.hp + 30); p.heals.bandage--; }
      p.healChan = null; Sound.pickup();
    }
  }
}

function handlePickup(p) {
  let near = null, nd = 3.0 * 3.0;
  for (const it of G.loot) { if (it.taken) continue; const d = dist2(p.x, p.z, it.x, it.z); if (d < nd) { nd = d; near = it; } }
  G.nearLoot = near;
}
function notePickup(icon, label) {
  if (!G.pickupFeed) G.pickupFeed = [];
  G.pickupFeed.push({ icon, label, until: G.clock + 3.4 });
  if (G.pickupFeed.length > 6) G.pickupFeed.shift();
}
function doPickup(p, near) {
  if (!near || near.taken) return;
  if (near.type === 'weapon') {
    const dropped = p.pickWeapon(near.key);   // if both slots full, the old gun drops to the ground
    if (dropped) { spawnDrop('weapon', dropped.key, p.x + rand(-1.2, 1.2), p.z + rand(-1.2, 1.2)); if (dropped.reserve > 0) spawnDrop('ammo', null, p.x + rand(-1.4, 1.4), p.z + rand(-1.4, 1.4), { amount: dropped.reserve }); }
    if (near.key === 'bazooka') missionEvent('baz', 1);
    notePickup(near.key === 'bazooka' ? '🚀' : '🔫', (WEAPONS[near.key] && WEAPONS[near.key].name) || 'Weapon');
  }
  else if (near.type === 'ammo') { p.addAmmo(near.amount); notePickup('🔸', '+' + near.amount + ' Ammo'); }
  else if (near.type === 'armor') { p.addArmor(near.level); notePickup('🦺', 'Armor Lv' + near.level); }
  else if (near.type === 'helmet') { p.addHelmet(near.level || 1); notePickup('⛑️', 'Helmet Lv' + (near.level || 1)); }
  else if (near.type === 'heal') { p.addHeal(near.heal); notePickup(near.heal === 'medkit' ? '🧰' : '🥤', near.heal === 'medkit' ? 'Med Kit' : 'Drink (heal)'); }
  else if (near.type === 'scope') { p.addScope(); notePickup('🔭', 'Scope'); }
  else if (near.type === 'molotov') { p.addMolotov(near.amount || 1); notePickup('🧨', 'Molotov ×' + (near.amount || 1)); }
  else if (near.type === 'backpack') { p.addBackpack(near.level || 1); notePickup('🎒', 'Backpack Lv' + (near.level || 1)); }
  else if (near.type === 'supply') {   // 📦 jackpot bundle
    p.pickWeapon('bazooka'); p.addArmor(3); p.addHelmet(3); p.addHeal('medkit'); p.addMolotov(2); p.addScope(); p.addAmmo(120);
    p.camoT = CAMO_TIME;   // 🫥 camo cloak — enemies can barely see you for a while
    G.gotSupply = true; missionEvent('supply', 1); missionEvent('baz', 1);
    if (typeof bigBanner === 'function') bigBanner('killBanner', '📦 SUPPLY SECURED! Bazooka + Camo Cloak 🫥', 1.8);
    notePickup('📦', 'SUPPLY: Bazooka · 🫥 Camo Cloak · Lv3 Armor');
    World.scene.remove(near.mesh);   // crate lives in the scene (not lootGroup) — remove it now
  }
  near.taken = true; World.lootGroup.remove(near.mesh); Sound.pickup();
}

function applyZone(dt) {
  const dps = Zone.curDps;
  const hit = (e) => {
    if (e.dead) return;
    if (e.isPlayer && G.celebrating) return;        // 🏆 no gas damage during the victory lap
    if (e.phase && e.phase !== 'ground') return;   // parachuting players don't take zone damage
    if (Zone.outside(e.x, e.z)) {
      e.hp -= dps * dt;
      if (e.hp <= 0) killEntity(e, null, 'zone');
      else if (e.isPlayer) G.hurtFlash = Math.max(G.hurtFlash, 0.12);
    }
  };
  hit(G.player);
  for (const b of G.bots) hit(b);
}

function updateLoot(dt) {
  for (const it of G.loot) {
    if (it.taken) continue;
    it.bob += dt; it.mesh.rotation.y += dt * 1.2; it.mesh.position.y = Math.sin(it.bob * 2) * 0.12;
  }
}

// in-match screens: Inventory (Tab/I) · Map (M) · System (P) — opening pauses the match
function screensOpen() { return ['screenInv', 'screenMap', 'screenSys'].some(i => { const m = document.getElementById(i); return m && m.classList.contains('show'); }); }
function toggleScreen(which) {
  const ids = { inv: 'screenInv', map: 'screenMap', sys: 'screenSys' };
  const id = ids[which]; if (!id) return;
  const el = document.getElementById(id); if (!el) return;
  const opening = !el.classList.contains('show');
  Object.values(ids).forEach(i => { const m = document.getElementById(i); if (m) m.classList.remove('show'); });   // only one at a time
  if (opening) {
    el.classList.add('show');
    if (which === 'inv' && typeof renderInventory === 'function') renderInventory();
    if (which === 'map' && typeof renderBigMap === 'function') renderBigMap();
    if (Input.unlock) Input.unlock();   // free the cursor while paused (any screen)
  } else if (G.state === 'play' && !Input.touch && Input.lock) {
    Input.lock();   // toggled the same screen off → resume + re-grab the mouse
  }
  if (typeof Sound !== 'undefined') Sound.click();
}
function closeScreens() {
  let any = false;
  ['screenInv', 'screenMap', 'screenSys'].forEach(i => { const m = document.getElementById(i); if (m && m.classList.contains('show')) { any = true; m.classList.remove('show'); } });
  if (any && G.state === 'play' && !Input.touch && Input.lock) Input.lock();   // resume play → re-grab the mouse
}

function updateCamera(dt) {
  const p = G.player;
  const vyaw = G.yaw + (G.freeYaw || 0);             // free-look orbits the view only
  const vpitch = clamp(G.pitch + (G.freePitch || 0), G.onPet ? -1.25 : -0.6, 1.4);   // match the wider up-aim while mounted
  const py = (G.prone ? 0.8 : 1.6) + p.y;
  const dist = CFG.CAM_DIST + (G.inVehicle ? 2.5 : 0) - (G.prone ? 0.8 : 0);
  const hd = dist * Math.cos(vpitch);
  const vy = dist * Math.sin(vpitch);
  // over-the-shoulder offset (screen-right) + LEAN peek (symmetric: Q leans fully left, E fully right)
  const baseSh = G.inVehicle ? 0 : 1.05;
  const ln = G.lean || 0;
  const sh = baseSh * (1 - Math.abs(ln) * 0.6) + ln * 2.0;
  const srx = -Math.cos(vyaw) * sh, srz = Math.sin(vyaw) * sh;
  let cx = p.x - Math.sin(vyaw) * hd + srx;
  let cz = p.z - Math.cos(vyaw) * hd + srz;
  let cy = py + vy + 1.1;
  if (G.shake > 0) {
    cx += rand(-0.12, 0.12) * G.shake; cy += rand(-0.12, 0.12) * G.shake;
    G.shake *= 0.86; if (G.shake < 0.05) G.shake = 0;
  }
  const cam = World.camera;
  cam.position.set(cx, cy, cz);
  cam.lookAt(p.x + srx, py + 0.6, p.z + srz);
}

/* ---------------- killfeed ---------------- */
function addKill(killer, victim, wkey, byPlayer, victimIsPlayer) {
  G.killfeed.unshift({ killer, victim, w: wkey, hot: byPlayer || victimIsPlayer });
  if (G.killfeed.length > 6) G.killfeed.pop();
}

/* ---------------- state + frame ---------------- */
// 🏆 begin the victory lap: stay in 'play' ~8s with a centered WINNER banner so the player can celebrate,
// THEN setState('win') reveals the result screen. (called from checkWin)
function startWinCelebration() {
  if (G.celebrating || G.state !== 'play' || G.player.dead) return;
  G.celebrating = true; G.celebrateT = 8;
  const b = document.getElementById('winCele'); if (b) b.style.display = 'flex';
  G.shake = Math.max(G.shake || 0, 1.4);
  Sound.streak && Sound.streak(5); Sound.killConfirm && Sound.killConfirm();   // triumphant stinger
}

function setState(s) {
  G.state = s;
  if (typeof Music !== 'undefined') Music.setDuck(s === 'title' || s === 'menu' || s === 'intro');   // 🎵 loud on hero/creator/welcome, soft in-game
  const hero = document.getElementById('hero');
  const menu = document.getElementById('menu');
  const end = document.getElementById('endScreen');
  const hud = document.getElementById('hud');
  if (hero) hero.style.display = (s === 'title') ? 'flex' : 'none';
  const intro = document.getElementById('intro');
  if (intro) intro.style.display = (s === 'intro') ? 'flex' : 'none';
  if ((s === 'title' || s === 'menu') && typeof refreshHeroBar === 'function') refreshHeroBar();
  if (menu) menu.style.display = (s === 'menu') ? 'flex' : 'none';
  if (hud) hud.style.display = (s === 'play' || s === 'drop' || s === 'lobby') ? 'block' : 'none';
  if (end) end.style.display = (s === 'dead' || s === 'win') ? 'flex' : 'none';
  const ctb = document.getElementById('cleanToggle');
  if (ctb) ctb.style.display = (s === 'play' || s === 'drop' || s === 'lobby') ? 'flex' : 'none';
  // lobby navbar (How to Play / Shop / Exit) + SQUAD panel
  const lnav = document.getElementById('lobbyNav');
  if (lnav) lnav.classList.toggle('show', s === 'lobby');
  if (s === 'lobby') { const lp = document.getElementById('lnPux'); if (lp) lp.textContent = (G.pux || 0).toLocaleString(); if (typeof renderSquadPanel === 'function') renderSquadPanel(); }
  // close lobby modals + squad panel whenever we leave the lobby
  if (s !== 'lobby') { ['shop', 'howto', 'squadPanel'].forEach(id => { const m = document.getElementById(id); if (m) m.classList.remove('show'); }); }
  // clear zoom/scope/juice state whenever we leave active play
  if (s !== 'play') {
    G.ads = false; G.scoped = false; G.fov = 72; G.lowHp = false;
    G.moloMode = false; G.moloCharge = 0; G._moloCharging = false; G._prevMdown = false; G._fireLock = false; G._prevMoloMode = false; G.outZone = false;
    G.reviveTarget = null; G._reviving = false;
    const so = document.getElementById('scopeOverlay'); if (so) so.style.display = 'none';
    const lh = document.getElementById('lowhp'); if (lh) lh.classList.remove('show');
    const zw = document.getElementById('zoneWarn'); if (zw) zw.classList.remove('show');
    const dov = document.getElementById('downedOverlay'); if (dov) dov.classList.remove('show');
    if (typeof closeScreens === 'function') closeScreens();
    const rb = document.getElementById('reviveBar'); if (rb) rb.style.display = 'none';
    const sh = document.getElementById('squadHud'); if (sh) sh.style.display = 'none';
    const za = document.getElementById('zoneArrow'); if (za) za.style.display = 'none';
    if (World.camera) { World.camera.fov = 72; World.camera.updateProjectionMatrix(); }
  }
  if (s === 'menu' || s === 'title') { if (typeof MP !== 'undefined' && MP.on) MP.stop(); }   // leave the room when you back out
  else if (typeof MP !== 'undefined') MP.clearGhosts();   // win/dead: clear avatars, keep the room membership
  if (s === 'dead' || s === 'win') { Input.unlock(); showEnd(s); }
}

function showEnd(s) {
  const total = G.numBots + 1;
  const win = (s === 'win');
  const kills = G.player.kills || 0;
  // end-of-match mission completions
  if (win) missionEvent('win', 1);
  if (win || G.placement <= 3) missionEvent('top3', 1);
  // PLACEMENT rewards: WIN scales by room size (3k→10k, max in the 100-player room), top 3 = 1k, below = nothing
  let earned = 0, note = '';
  if (win) { earned = winRewardFor(G.maxSlots); note = '🍗 WINNER — last gunman standing!'; }
  else if (G.placement <= 3) { earned = PUX_TOP3; note = '🥉 Top-3 finish — nice!'; }
  else { earned = 0; note = '💀 Finish in the top 3 to earn $IMBG.'; }
  G.pux = (G.pux || 0) + earned; savePux();
  // XP + level progression
  const xpGain = kills * XP_PER_KILL + (win ? XP_WIN : (G.placement <= 3 ? XP_TOP3 : 0)) + XP_PLAY;
  const lvls = awardXP(xpGain);
  const doneMissions = (G.missions || []).filter(m => m.done);
  const missionGums = doneMissions.reduce((a, m) => a + m.reward, 0);

  document.getElementById('endTitle').textContent = win ? 'WINNER WINNER CHICKEN DINNER!' : 'YOU DIED';
  document.getElementById('endTitle').className = win ? 'win' : 'lose';
  const hs = G.player.headshots || 0;
  document.getElementById('endStats').innerHTML =
    '#' + G.placement + ' / ' + total + '  &nbsp;•&nbsp;  ' + kills + ' kills' + (hs ? ' (💀' + hs + ' HS)' : '') + '  &nbsp;•&nbsp;  ' + Math.floor(G.matchTime) + 's survived' +
    (win ? '  &nbsp;•&nbsp;  🍗 CHICKEN DINNER @ slot ' + G.maxSlots : '');
  document.getElementById('endPux').innerHTML =
    '<span class="puxEarn">+' + earned.toLocaleString() + ' $IMBG</span>' +
    ' <span class="puxBonus">' + note + '</span>' +
    (missionGums ? '<div class="endMissions">🎯 ' + doneMissions.map(m => esc(m.name)).join(' · ') + ' <b>+' + missionGums.toLocaleString() + ' $IMBG</b></div>' : '') +
    '<div class="endXp">⭐ +' + xpGain + ' XP · ' + (lvls ? '<b style="color:var(--warn)">LEVEL UP → Lv ' + G.level + ' ' + rankFor(G.level).name + '!</b>' : 'Lv ' + G.level + ' ' + rankFor(G.level).name) + '</div>' +
    '<div class="puxTotal">💎 Total: ' + (G.pux || 0).toLocaleString() + ' $IMBG' +
    (claimable() ? ' · <b style="color:var(--warn)">CLAIM READY 🎁</b>' : ((G.pux || 0) >= CLAIM_MIN ? ' · claim after launch' : '')) +
    '</div>';

  // online: server is authoritative — submit the result, reconcile the displayed total
  if (typeof Net !== 'undefined' && Net.online && G.wallet && !G.guest) {
    const doneIds = (G.missions || []).filter(m => m.done).map(m => m.id);
    const sqCode = (typeof RT !== 'undefined' && RT.party) ? RT.party : '';   // credit the SQUAD leaderboard if you played in a squad
    Net.matchResult({ wallet: G.wallet, token: G.matchToken, placement: G.placement, total: total, kills: kills, slot: G.maxSlots, headshots: G.player.headshots || 0, missions: doneIds, squad: sqCode }).then(res => {
      G.matchToken = null;
      if (!res || !res.ok) return;
      G.pux = Number(res.balance) || 0; G.level = res.level || G.level; G.xp = res.xp || 0; savePux(); saveXP();
      const tot = document.querySelector('#endPux .puxTotal');
      if (tot) tot.innerHTML = '💎 Total: ' + (G.pux || 0).toLocaleString() + ' $IMBG' + (claimable() ? ' · <b style="color:var(--warn)">CLAIM READY 🎁</b>' : '');
      if (typeof refreshHeroBar === 'function') refreshHeroBar();
    });
  }
}

let _last = 0;
function frame(t) {
  requestAnimationFrame(frame);
  let dt = (t - _last) / 1000; _last = t;
  if (!dt || dt > 0.05) dt = Math.min(dt || 0.016, 0.05);
  G.clock += dt;

  if (G.state === 'play') updatePlay(dt);
  else if (G.state === 'drop') updateDrop(dt);
  else if (G.state === 'lobby') updateLobby(dt);
  else if (G.state === 'title' || G.state === 'menu' || G.state === 'intro') updateTeaser(dt);

  // multiplayer co-op presence (real players in your room) during the whole match
  if (typeof MP !== 'undefined' && MP.on && (G.state === 'lobby' || G.state === 'drop' || G.state === 'play')) MP.tick(dt);

  if (World.scene && World.camera) World.renderer.render(World.scene, World.camera);
  if (G.state === 'play' || G.state === 'drop' || G.state === 'lobby') updateHUD();
  if (typeof renderGlobalChat === 'function' && (G.state === 'menu' || G.state === 'lobby')) renderGlobalChat();
  else if (typeof hideGlobalChat === 'function') hideGlobalChat();
  if (G.state === 'menu' && typeof Preview !== 'undefined' && Preview.renderer) Preview.render(dt);
  if (G.state === 'title' && typeof HeroFX !== 'undefined' && HeroFX.renderer) HeroFX.render(dt);
  if (G.state === 'intro' && typeof Talker !== 'undefined' && Talker.renderer) Talker.render(dt);
  Input.endFrame();
}
