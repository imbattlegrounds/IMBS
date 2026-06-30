'use strict';
/* ===========================================================
   UI — HUD update + minimap
   =========================================================== */

function esc(s) { return String(s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])); }

function lootLabel(it) {
  if (it.type === 'weapon') return WEAPONS[it.key].name;
  if (it.type === 'ammo') return 'Ammo +' + it.amount;
  if (it.type === 'armor') return 'Armor Lv' + it.level;
  if (it.type === 'helmet') return 'Helmet Lv' + (it.level || 1);
  if (it.type === 'heal') return it.heal === 'medkit' ? 'Med Kit' : 'Bandage';
  if (it.type === 'scope') return 'Scope 🔭';
  if (it.type === 'molotov') return 'Molotov 🔥';
  if (it.type === 'backpack') return 'Backpack Lv' + (it.level || 1);
  return 'Item';
}

const _q = (id) => document.getElementById(id);
// only touch innerHTML when the content actually changed (avoids per-frame reparse)
function setHTML(el, html) { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } }

function updateHUD() {
  const p = G.player; if (!p) return;
  renderGearPanel(); renderPickupFeed();
  _q('hpFill').style.width = clamp(p.hp / (p.maxhp || 100) * 100, 0, 100) + '%';
  _q('hpNum').textContent = Math.max(0, Math.ceil(p.hp)) + (p.maxhp > 100 ? ' / ' + p.maxhp : '');
  _q('armFill').style.width = clamp((p.maxhp - 100) / 100 * 100, 0, 100) + '%';   // bonus HP from gear

  const w = WEAPONS[p.curWeapon];
  _q('wpnName').textContent = w.name;
  if (w.mag > 0) { _q('ammoMag').textContent = p.mag; _q('ammoRes').textContent = '/ ' + p.reserveNow(); }
  else { _q('ammoMag').textContent = '∞'; _q('ammoRes').textContent = ''; }
  // 🔄 touch RELOAD button: only for guns, pulse when the mag is empty (needs a reload)
  const tR = _q('tReload');
  if (tR) {
    const isGun = w.mag > 0;
    tR.style.display = isGun ? '' : 'none';
    tR.classList.toggle('needs', isGun && p.mag <= 0 && !p.reloading);
  }

  for (let i = 0; i < 2; i++) {
    const el = _q('slot' + (i + 1)); const s = p.slots[i];
    el.textContent = (i + 1) + ' ' + (s ? WEAPONS[s.key].name : '—');
    el.className = 'slot' + (p.active === i ? ' on' : '');
  }
  _q('healBox').textContent = '🦺 Lv' + p.armor + '   ⛑ Lv' + p.helmet + (p.maxhp > 100 ? '   ❤ ' + p.maxhp : '');

  _q('aliveN').textContent = G.aliveCount;
  const sN = _q('slotN'); if (sN) sN.textContent = G.filled + '/' + G.maxSlots;
  _q('killN').textContent = p.kills || 0;
  _q('zoneTxt').textContent = Zone.statusText();

  // prompt: pet ride OR vehicle enter/exit OR loot pickup
  const pr = _q('prompt');
  let nearVeh = null;
  if (!G.inVehicle && !G.onPet && World.vehicles) {
    let bd = 4.2 * 4.2;
    for (const v of World.vehicles) { const d = dist2(p.x, p.z, v.x, v.z); if (d < bd) { bd = d; nearVeh = v; } }
  }
  const petName = (G.pet && typeof petDef === 'function' && petDef(G.pet.type)) ? petDef(G.pet.type).name : 'Pet';
  const nearPet = (!G.inVehicle && !G.onPet && G.pet && typeof petRideable === 'function' && petRideable(G.pet) && dist2(p.x, p.z, G.pet.x, G.pet.z) < (G.pet.r + 2.6) * (G.pet.r + 2.6)) ? G.pet : null;
  if (G.moloMode && !G.inVehicle && !G.onPet) { pr.style.display = 'block'; pr.innerHTML = Input.touch ? '🔥 <b>Hold 🔫 FIRE</b> to charge · release to <b>THROW</b> · tap 🔥 to cancel' : '🔥 <b>Hold CLICK</b> to charge · release to <b>THROW</b> · <b>G</b> cancel'; }
  else if (G.onPet) { pr.style.display = 'block'; pr.innerHTML = '<b>F</b> &nbsp;Dismount ' + esc(petName) + ' 🐾 &nbsp;·&nbsp; <b>WASD</b> ride' + (G.pet && G.pet.flying ? ' &nbsp;·&nbsp; <b>SPACE</b>/<b>S</b> climb/dive' : ''); }
  else if (G.inVehicle) { pr.style.display = 'block'; pr.innerHTML = '<b>F</b> &nbsp;Exit ' + G.inVehicle.type + ' &nbsp;·&nbsp; <b>WASD</b> drive'; }
  else if (nearVeh && G.state === 'play') { pr.style.display = 'block'; pr.innerHTML = '<b>F</b> &nbsp;Enter ' + nearVeh.type + ' 🚗'; }
  else if (nearPet) { pr.style.display = 'block'; pr.innerHTML = '<b>F</b> &nbsp;Ride ' + esc(petName) + ' 🐾 &nbsp;·&nbsp; <b>T</b> ' + (G.petStay ? 'follow' : 'stay'); }
  else if (G.nearLoot) {
    pr.style.display = 'block';
    pr.innerHTML = '<b>F</b> &nbsp;Pick up ' + esc(lootLabel(G.nearLoot));
  } else pr.style.display = 'none';

  const hbar = _q('healBar');
  if (p.healChan) { hbar.style.display = 'block'; const fi = hbar.querySelector('i'); if (fi) fi.style.width = ((1 - p.healChan.t / p.healChan.dur) * 100) + '%'; }
  else hbar.style.display = 'none';

  const mbar = _q('moloBar');
  if (mbar) { if (G.moloMode) { mbar.style.display = 'block'; const mf = mbar.querySelector('i'); if (mf) mf.style.width = ((G.moloCharge || 0) * 100) + '%'; } else mbar.style.display = 'none'; }

  const zoneOut = !!G.outZone && G.state === 'play';
  const lh = _q('lowhp'); if (lh) lh.classList.toggle('show', !!G.lowHp && !zoneOut && !G.player.downed);   // don't stack red vignettes
  const zw = _q('zoneWarn'); if (zw) zw.classList.toggle('show', zoneOut);
  updateSquadHud();
  // room chat: show only in an online room; refresh the log when new messages arrive
  const cw = _q('chatWrap');
  if (cw) {
    const showChat = (typeof MP !== 'undefined' && MP.on && (G.state === 'play' || G.state === 'lobby' || G.state === 'drop'));
    cw.classList.toggle('show', showChat);
    if (showChat && MP.chatDirty) {
      MP.chatDirty = false;
      const log = _q('chatLog');
      if (log) log.innerHTML = MP.chatLog.slice(-6).map(m => '<div class="chatMsg"><b>' + esc(m.name) + ':</b> ' + esc(m.msg) + '</div>').join('');
    }
  }
  const mn = _q('mpNotice');
  if (mn) { if (typeof MP !== 'undefined' && MP.on && MP.notice && (G.state === 'play' || G.state === 'drop')) { mn.textContent = MP.notice; mn.style.display = 'block'; } else mn.style.display = 'none'; }
  _q('hurt').style.opacity = clamp(G.hurtFlash * 1.5, 0, 0.65);
  _q('hitmarker').style.opacity = clamp(G.hitMarker * 5, 0, 1);
  _q('pauseHint').style.display = (!Input.touch && (G.state === 'play' || G.state === 'drop') && !Input.locked) ? 'flex' : 'none';

  // gear (heals / molotov / scope / backpack / prone)
  setHTML(_q('gearBox'),
    '<span style="color:#9be8a0">🥤' + p.heals.bandage + ' 🧰' + p.heals.medkit + '</span> <small>(H)</small> ' +
    (p.molotovs > 0 ? '<span style="color:#ff8a3c">🔥' + p.molotovs + '</span> ' : '') +
    (p.hasScope ? '🔭 ' : '') +
    '🎒Lv' + p.backpack + ' ' +
    (p.camoT > 0 ? '<span style="color:#9bffb0">🫥 ' + Math.ceil(p.camoT) + 's</span> ' : '') +
    (G.prone ? '<span style="color:#ffd23f">🛐</span>' : ''));

  // scope overlay + crosshair
  _q('scopeOverlay').style.display = G.scoped ? 'block' : 'none';
  _q('cross').style.opacity = G.scoped ? '0' : '1';

  // lobby / drop banner
  const di = _q('dropInfo');
  if (G.state === 'lobby') {
    di.style.display = 'flex';
    di.innerHTML = '<div class="dropbig">LOBBY — ' + Math.max(0, Math.ceil(G.lobbyTimer)) + 's</div>' +
      '<div class="dropsub">🎮 <b>' + G.filled + ' / ' + G.maxSlots + '</b> players in lobby · plane departs soon ✈️</div>' +
      '<div class="dropsub" style="font-size:12px;opacity:.9">🕹️ Warm up: <b>click</b> to look · <b>WASD</b> move · <b>Space</b> jump · <b>Z</b> prone · <b>Shift</b>/dbl-tap sprint</div>';
  } else if (G.state === 'drop') {
    di.style.display = 'flex';
    const aboard = (typeof botsAboard === 'function') ? botsAboard() : 0;
    di.innerHTML = G.jumped
      ? '<div class="dropsub">🪂 Steer <b>WASD</b> · turn <b>← →</b> · ✈️ ' + aboard + ' still aboard</div>'
      : '<div class="dropbig">✈️ ' + aboard + ' / ' + G.filled + ' ABOARD · ' + Math.max(0, Math.ceil(G.dropTimer)) + 's</div><div class="dropsub">Press <b>SPACE</b> to skydive — jump early to land first!</div>';
  } else di.style.display = 'none';

  // $IMBG launch countdown — only shows in the final hour before launch
  const gi = _q('ginfo');
  const st = tokenStatus(Date.now());
  if (st.phase === 'soon') { gi.style.display = 'flex'; gi.innerHTML = '🚀 ' + TOKEN.ticker + ' LAUNCHING SOON'; }
  else if (st.phase === 'live') { gi.style.display = 'flex'; gi.innerHTML = '🟢 ' + TOKEN.ticker + ' LIVE · CA: ' + TOKEN.ca; }
  else gi.style.display = 'none';

  renderKillfeed();
  renderMissions();
  updateZoneArrow();
  drawMini();
}

/* ---------- $IMBG token helpers ---------- */
function tokenStatus(now) {
  const L = TOKEN.launchMs, P = TOKEN.preMs;
  if (now >= L) return { phase: 'live' };
  if (now >= L - P) return { phase: 'soon', ms: L - now };
  return { phase: 'pre' };
}
function fmtCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60), ss = s % 60;
  return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
}
function updateHeroToken() {
  const el = _q('tkLaunch'); if (!el) return;
  const st = tokenStatus(Date.now());
  if (st.phase === 'live') el.innerHTML = '🟢 <span style="color:#2ee6a0">LIVE NOW</span>';
  else el.textContent = 'LAUNCH · JUL 5, 2026';   // date only — no clock
}
let _toastTimer = null;
function showToast(msg) {
  const el = _q('tkToast'); if (!el) return;
  el.textContent = msg; el.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
}

/* ---------- hero shooting FX (two voxel gunmen dueling) ---------- */
const HeroFX = {
  renderer: null, scene: null, cam: null, a: null, b: null, beam: null,
  t: 0, aT: 0.35, bT: 0.85, fireA: 0, fireB: 0,
  init(canvas) {
    if (!canvas) return;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(42, 3.4, 0.1, 100);
    this.cam.position.set(0, 2.5, 8.6); this.cam.lookAt(0, 1.4, 0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.25));
    const d = new THREE.DirectionalLight(0xffffff, 0.55); d.position.set(2, 6, 5); this.scene.add(d);
    this.a = makeCharacter({ type: 'human' }); this.a.position.set(-3.5, 0, 0); this.a.rotation.y = Math.PI / 2; setArmed(this.a, true); this.scene.add(this.a);
    this.b = makeCharacter({ type: choice(['alien', 'animal', 'human']) }); this.b.position.set(3.5, 0, 0); this.b.rotation.y = -Math.PI / 2; setArmed(this.b, true); this.scene.add(this.b);
    this.beam = new THREE.Mesh(UNIT_CYL, new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.beam.rotation.z = Math.PI / 2; this.beam.scale.set(0.07, 6.2, 0.07); this.beam.position.set(0, 1.42, 0.35);
    this.scene.add(this.beam);
    this.resize();
  },
  resize() {
    if (!this.renderer) return;
    const c = this.renderer.domElement;
    const w = c.clientWidth || 680, h = c.clientHeight || 190;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  },
  render(dt) {
    if (!this.renderer) return;
    this.t += dt;
    this.aT -= dt; if (this.aT <= 0) { this.aT = 0.45 + Math.random() * 0.5; this.fireA = 0.12; }
    this.bT -= dt; if (this.bT <= 0) { this.bT = 0.45 + Math.random() * 0.5; this.fireB = 0.12; }
    this.fireA -= dt; this.fireB -= dt;
    this.a.userData.flash.visible = this.fireA > 0;
    this.b.userData.flash.visible = this.fireB > 0;
    this.a.position.x = -3.5 - (this.fireA > 0 ? 0.14 : 0);
    this.b.position.x = 3.5 + (this.fireB > 0 ? 0.14 : 0);
    const bob = Math.sin(this.t * 3.5) * 0.05;
    this.a.position.y = bob; this.b.position.y = -bob;
    const swing = Math.sin(this.t * 5) * 0.18;
    this.a.userData.legL.rotation.x = swing; this.a.userData.legR.rotation.x = -swing;
    this.b.userData.legL.rotation.x = -swing; this.b.userData.legR.rotation.x = swing;
    const lit = (this.fireA > 0 || this.fireB > 0) ? 0.9 : 0;
    this.beam.material.opacity += (lit - this.beam.material.opacity) * 0.5;
    this.renderer.render(this.scene, this.cam);
  },
};

/* ---------- intro NPC portrait (voxel commander) ---------- */
const Talker = {
  renderer: null, scene: null, cam: null, char: null, t: 0,
  init(canvas) {
    if (!canvas) return;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.cam.position.set(0, 2.05, 4.0); this.cam.lookAt(0, 1.75, 0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.2));
    const d = new THREE.DirectionalLight(0xffffff, 0.6); d.position.set(2, 6, 5); this.scene.add(d);
    this.char = makeCharacter({ type: 'human', shirt: 0x2e6b4a, skin: 0xe0ac69, hair: 0x2b1700 });
    setArmed(this.char, true);
    const helm = makeHelmetAttachment(this.char.userData.headY, this.char.userData.headS);
    this.char.add(helm);
    this.scene.add(this.char);
    this.resize();
  },
  resize() {
    if (!this.renderer) return;
    const c = this.renderer.domElement;
    const w = c.clientWidth || 200, h = c.clientHeight || 220;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  },
  render(dt) {
    if (!this.renderer || !this.char) return;
    this.t += dt;
    this.char.rotation.y = Math.sin(this.t * 0.6) * 0.18;
    this.char.position.y = Math.sin(this.t * 1.6) * 0.04;
    const u = this.char.userData;
    u.armR.rotation.x = -1.2 + Math.sin(this.t * 2.2) * 0.12;   // gesture while talking
    this.renderer.render(this.scene, this.cam);
  },
};

/* ---------- intro conversation ---------- */
const INTRO_LINES = [
  "Welcome to ISOMETRIC BATTLE GROUND, recruit! 🎖️ I'm your commander.",
  "100 gunmen parachute onto one island — only the LAST one standing wins. 🪂",
  "You drop with just a frying PAN 🍳. Loot guns, ammo, armor & helmets off the map.",
  "The blue zone 🔵 keeps shrinking — stay inside it or the gas eats your HP.",
  "WIN the match for +10,000 $IMBG 🏆 · finish TOP 3 for +1,000 · below top 3 = nothing!",
  "Spend $IMBG in the lobby SHOP 🛒 — and stack 100,000 to CLAIM real $IMBG after launch! 🎁",
  "Now build your gunman and DEPLOY. Make me proud, soldier. 🫡",
];
const Intro = { i: 0 };
function introStart() {
  Intro.i = 0;
  if (typeof Talker !== 'undefined' && !Talker.renderer) Talker.init(document.getElementById('talkerCanvas'));
  if (typeof Talker !== 'undefined') Talker.resize();
  introRender();
}
function introRender() {
  const t = _q('introText'); if (t) t.textContent = INTRO_LINES[Intro.i] || '';
  const dots = _q('introDots');
  if (dots) dots.innerHTML = INTRO_LINES.map((_, k) => '<i class="' + (k === Intro.i ? 'on' : '') + '"></i>').join('');
  const nb = _q('introNext'); if (nb) nb.textContent = (Intro.i >= INTRO_LINES.length - 1) ? 'BUILD GUNMAN ►' : 'NEXT ►';
  Sound.click && Sound.click();
}
// returns true when the conversation is finished
function introAdvance() {
  if (Intro.i >= INTRO_LINES.length - 1) return true;
  Intro.i++; introRender(); return false;
}

/* ---------- hero top bar (balance / identity / claim) ---------- */
function refreshHeroBar() {
  const pb = _q('puxHero'); if (pb) pb.textContent = '💎 ' + (G.pux || 0).toLocaleString() + ' $IMBG';
  const rb = _q('rankBadge');
  if (rb) { const r = rankFor(G.level || 1); rb.innerHTML = '🎖️ <b style="color:' + r.col + '">' + r.name + '</b> · Lv ' + (G.level || 1); rb.classList.add('show'); }
  const ib = _q('idBadge');
  if (ib) {
    if (G.wallet) { ib.textContent = '👻 ' + shortWallet(G.wallet); ib.classList.add('show'); }
    else if (G.guest) { ib.textContent = '🎮 GUEST'; ib.classList.add('show'); }
    else ib.classList.remove('show');
  }
  const cb = _q('claimBtn'); if (cb) cb.classList.toggle('show', claimable());
  // SHOP / accessories + LOGOUT: only once a wallet is connected
  const sb = _q('profileShopBtn'); if (sb) sb.classList.toggle('show', !!G.wallet && !G.guest);
  const lo = _q('logoutBtn'); if (lo) lo.classList.toggle('show', !!G.wallet && !G.guest);
  const pb2 = _q('petsBtn'); if (pb2) pb2.classList.toggle('show', !!G.wallet && !G.guest);
  // name can only be set ONCE (it's tied to your wallet) — lock it after it's chosen
  const pn = _q('pname');
  const named = !!G.wallet && !G.guest && G.pName && G.pName !== 'YOU';
  if (pn) {
    pn.readOnly = named;
    pn.classList.toggle('locked', named);
    if (named && pn.value !== G.pName) pn.value = G.pName;
  }
  // logged-in returning player → this screen is their DASHBOARD (name locked); new player → create flow
  const ct = _q('crTitle'), tg = _q('crTag');
  if (ct) ct.innerHTML = named ? ('WELCOME BACK, <span>' + esc(G.pName) + '</span>') : 'CREATE YOUR <span>GUNMAN</span>';
  if (tg) tg.textContent = named ? 'your saved commander · 1 wallet = 1 name · pick a room & deploy' : 'name your gunman · pick your look · choose a room';
}

/* ---------- claim modal ---------- */
function renderClaim() {
  const amt = _q('claimAmt'); if (amt) amt.textContent = (G.pux || 0).toLocaleString();
  const req = _q('claimReq');
  const st = tokenStatus(Date.now());
  const enough = (G.pux || 0) >= CLAIM_MIN;
  const live = st.phase === 'live';
  const hasWallet = !!G.wallet && !G.guest;
  if (req) {
    if (!hasWallet) { req.className = 'claimReq no'; req.textContent = '👻 Connect a wallet to claim — guest progress isn\'t saved.'; }
    else if (!live) { req.className = 'claimReq no'; req.textContent = '⏳ Claim opens after $IMBG launches (30 Jun 2026 · 7PM UTC).'; }
    else if (!enough) { req.className = 'claimReq no'; req.textContent = '🔒 Need ' + CLAIM_MIN.toLocaleString() + ' $IMBG to claim — keep playing!'; }
    else { req.className = 'claimReq ok'; req.textContent = '✅ Eligible to claim ' + (G.pux || 0).toLocaleString() + ' $IMBG!'; }
  }
  const go = _q('claimGo'); if (go) go.disabled = !claimable();
  const wIn = _q('claimWallet'); if (wIn && G.wallet) wIn.value = G.wallet;
  const cv = _q('claimView'), cd = _q('claimDone');
  if (cv) cv.style.display = 'block'; if (cd) cd.style.display = 'none';
}

/* ---------- combat juice: floating damage, banners ---------- */
const _pv = new THREE.Vector3();
function worldToScreen(x, y, z) {
  _pv.set(x, y, z).project(World.camera);
  return { x: (_pv.x * 0.5 + 0.5) * innerWidth, y: (-_pv.y * 0.5 + 0.5) * innerHeight, front: _pv.z < 1 };
}
function floatDamage(wx, wy, wz, amount) {
  const fx = _q('fx'); if (!fx) return;
  const s = worldToScreen(wx, wy, wz); if (!s.front) return;
  const el = document.createElement('div');
  el.className = 'dmgNum'; el.textContent = amount;
  el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
  fx.appendChild(el);
  setTimeout(() => el.remove(), 850);
}
const _bannerT = {};
function bigBanner(id, text, dur) {
  const el = _q(id); if (!el) return;
  el.textContent = text; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  if (_bannerT[id]) clearTimeout(_bannerT[id]);
  _bannerT[id] = setTimeout(() => el.classList.remove('show'), (dur || 1.1) * 1000);
}
function renderMissions() {
  const el = _q('missionHud'); if (!el) return;
  if ((G.state !== 'play' && G.state !== 'lobby') || !G.missions || !G.missions.length) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  setHTML(el, '<div class="mTitle">🎯 MISSIONS</div>' + G.missions.map(m => {
    const prog = m.track === 'survive' ? Math.min(m.goal, Math.floor(G.matchTime)) : Math.min(m.prog, m.goal);
    return '<div class="mRow' + (m.done ? ' done' : '') + '">' + (m.done ? '✅' : '▫️') + ' ' + esc(m.name) + ' <b>' + prog + '/' + m.goal + '</b></div>';
  }).join(''));
}
function showControlsHint() {
  const el = _q('controlsHint'); if (!el) return;
  el.innerHTML = '<b>WASD</b> move · <b>Mouse</b> aim · <b>Click</b> shoot · <b>F</b> interact/pick-up · <b>Q</b>/<b>E</b> lean · <b>1-5</b> weapons · <b>R</b> reload · <b>H</b> heal · <b>G</b> molotov 🔥 · <b>Ctrl</b> crouch · <b>Tab</b> bag · <b>M</b> map · <b>Enter</b> chat';
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  if (window._ctrlT) clearTimeout(window._ctrlT);
  window._ctrlT = setTimeout(() => el.classList.remove('show'), 6500);
}
function updateZoneArrow() {
  const el = _q('zoneArrow'); if (!el) return;
  const p = G.player;
  if (!p || G.state !== 'play' || !Zone.outside(p.x, p.z)) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const rel = Math.atan2(Zone.cx - p.x, Zone.cz - p.z) - G.yaw;   // 0 = straight ahead
  el.style.transform = 'translate(-50%,-50%) rotate(' + rel + 'rad)';
}

/* ---------- equipment guide (renders each item's 3D shape to an image) ---------- */
const EQUIP_DEFS = [
  { name: 'PAN 🍳', desc: 'Melee starter — everyone drops in with this. Loot a gun fast!', make: () => makeLoot('weapon', 'pan') },
  { name: 'UZI (SMG)', desc: 'Fast full-auto, short range. Deadly up close.', make: () => makeLoot('weapon', 'smg') },
  { name: 'M4 (Rifle)', desc: 'Balanced full-auto rifle — the all-rounder.', make: () => makeLoot('weapon', 'rifle') },
  { name: 'KAR98 (Sniper)', desc: 'Huge damage at long range. Body-hit hurts, headshot kills.', make: () => makeLoot('weapon', 'sniper') },
  { name: 'BAZOOKA 🚀', desc: 'Rocket with big splash damage. Rare — common in airdrops.', make: () => makeLoot('weapon', 'bazooka') },
  { name: 'MOLOTOV 🔥', desc: 'Press G to ready it in hand · hold-click to charge · release to throw → explodes into fire.', make: () => makeLoot('molotov') },
  { name: 'ARMOR Lv1', desc: 'Olive vest → +25 max HP.', make: () => makeArmorAttachment(1) },
  { name: 'ARMOR Lv2', desc: 'Navy plated vest → +50 max HP.', make: () => makeArmorAttachment(2) },
  { name: 'HELMET Lv1', desc: 'Green — covers the top → +15 max HP.', make: () => makeHelmetAttachment(0.45, 0.72, 1) },
  { name: 'HELMET Lv2', desc: 'Blue — top + sides + back → +30 max HP.', make: () => makeHelmetAttachment(0.45, 0.72, 2) },
  { name: 'HELMET Lv3', desc: 'Gold, sturdy — full guard (mouth open) → +50 max HP.', make: () => makeHelmetAttachment(0.45, 0.72, 3) },
  { name: 'HEALS', desc: '🥤 Drink = +HP · 🧰 Med Kit = full HP. Stored in your bag, use with H.', make: () => makeLoot('heal') },
  { name: 'SCOPE 🔭', desc: 'Hold C / right-click to aim & zoom for precise shots.', make: () => makeLoot('scope') },
  { name: 'BACKPACK 🎒', desc: 'Carry MORE ammo, heals & molotovs. No bag = limited!', make: () => makeLoot('backpack') },
  { name: 'AMMO', desc: 'Refills spare ammo for your current gun.', make: () => makeLoot('ammo') },
  { name: 'SUPPLY 📦', desc: 'Airdrop crate (red flare marks it). Bazooka + Lv3 gear!', make: () => makeSupplyCrate() },
];
const EquipGuide = {
  built: false,
  build() {
    if (this.built) return; this.built = true;
    const grid = _q('equipGrid'); if (!grid) return;
    const S = 150;
    let r;
    try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); }
    catch (e) { grid.innerHTML = '<div class="lbEmpty">3D preview unavailable.</div>'; return; }
    r.setPixelRatio(2); r.setSize(S, S, false);
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x44556a, 1.3));
    const dl = new THREE.DirectionalLight(0xffffff, 0.75); dl.position.set(3, 6, 4); sc.add(dl);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
    let html = '';
    for (const e of EQUIP_DEFS) {
      const mesh = e.make();
      const bb = new THREE.Box3().setFromObject(mesh); const c = bb.getCenter(new THREE.Vector3()); const sz = bb.getSize(new THREE.Vector3());
      mesh.position.sub(c);
      const grp = new THREE.Group(); grp.add(mesh); grp.rotation.set(0.22, 0.62, 0); sc.add(grp);
      const maxd = Math.max(sz.x, sz.y, sz.z) || 1;
      cam.position.set(0, maxd * 0.16, maxd * 1.5); cam.lookAt(0, 0, 0);
      r.render(sc, cam);
      let url = ''; try { url = r.domElement.toDataURL('image/png'); } catch (e2) { }
      sc.remove(grp);
      html += '<div class="eqItem">' + (url ? '<img src="' + url + '" alt="">' : '<div class="eqNoimg">📦</div>') + '<div class="eqName">' + esc(e.name) + '</div><div class="eqDesc">' + esc(e.desc) + '</div></div>';
    }
    grid.innerHTML = html;
    r.dispose();
  }
};

let _lbTab = 'solo';
async function renderLeaderboard(tab) {
  if (tab) _lbTab = tab;
  const body = _q('lbBody'); if (!body) return;
  const foot = _q('lbFoot');
  document.querySelectorAll('.lbTab').forEach(t => t.classList.toggle('on', t.dataset.tab === _lbTab));
  if (foot) foot.textContent = (_lbTab === 'squad')
    ? 'Top SQUADS by points (win + kills + survival, summed across members) — live 🌐'
    : 'Top players by 🍗 chicken dinners — live from the server 🌐';
  if (typeof Net === 'undefined' || !Net.online) {
    body.innerHTML = '<div class="lbEmpty">🌐 RANKS run on the online server.<br/>They activate once the game is deployed on your host — you\'re currently playing offline.</div>';
    return;
  }
  body.innerHTML = '<div class="lbEmpty">Loading…</div>';

  if (_lbTab === 'squad') {
    const j = await Net.squadLeaderboard();
    if (_lbTab !== 'squad') return;   // tab changed while loading
    if (!j || !j.ok || !j.list || !j.list.length) { body.innerHTML = '<div class="lbEmpty">No squads ranked yet — team up with a <b>squad code</b> and win together! 🛡️</div>'; return; }
    body.innerHTML = j.list.map((r, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
      return '<div class="lbRow"><span class="lbPos">' + medal + '</span>' +
        '<span class="lbName">🛡️ ' + esc(r.code || '???') + ' <small>led by ' + esc(r.leader || '—') + '</small>' +
        '<br/><small class="lbSlots">' + (r.wins || 0) + ' wins · ' + (r.matches || 0) + ' matches</small></span>' +
        '<span class="lbStat">💀 <b>' + (r.kills || 0) + '</b></span>' +
        '<span class="lbGums">⭐ <b>' + (Number(r.points) || 0).toLocaleString() + '</b><br/><small>squad pts</small></span></div>';
    }).join('');
    return;
  }

  const j = await Net.leaderboard();
  if (_lbTab !== 'solo') return;   // tab changed while loading
  if (!j || !j.ok || !j.list || !j.list.length) { body.innerHTML = '<div class="lbEmpty">No gunmen ranked yet — be the first! 🔫</div>'; return; }
  body.innerHTML = j.list.map((r, i) => {
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
    const rk = rankFor(r.level || 1);
    const bs = r.bySlot || {};
    const slotStr = Object.keys(bs).sort((a, b) => b - a).map(s => s + '×' + bs[s]).join(' ');
    return '<div class="lbRow"><span class="lbPos">' + medal + '</span>' +
      '<span class="lbName">' + esc(r.name || 'YOU') + ' <small>' + esc(r.wallet || '') + '</small>' +
      (slotStr ? '<br/><small class="lbSlots">slots: ' + esc(slotStr) + '</small>' : '') + '</span>' +
      '<span class="lbStat">🍗 <b>' + (r.dinners || 0) + '</b><br/>💀 ' + (r.headshots || 0) + '</span>' +
      '<span class="lbGums">💎 ' + (Number(r.balance) || 0).toLocaleString() + '<br/><small style="color:' + rk.col + '">' + rk.name + ' L' + (r.level || 1) + '</small></span></div>';
  }).join('');
}

function renderKillfeed() {
  setHTML(_q('killfeed'), G.killfeed.map(k => {
    const icon = (k.w === 'zone') ? '☠' : '➤';
    return '<div class="kf' + (k.hot ? ' hot' : '') + '">' + esc(k.killer) + ' <span>' + icon + '</span> ' + esc(k.victim) + '</div>';
  }).join(''));
}

/* ---------- character preview (menu) ---------- */
const Preview = {
  renderer: null, scene: null, cam: null, char: null, rotY: 0.5, dragging: false, lastX: 0,
  init(canvas) {
    if (!canvas) return;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.cam.position.set(0, 2.2, 6.4); this.cam.lookAt(0, 1.5, 0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.15));
    const d = new THREE.DirectionalLight(0xffffff, 0.6); d.position.set(3, 6, 5); this.scene.add(d);
    canvas.addEventListener('mousedown', (e) => { this.dragging = true; this.lastX = e.clientX; });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => { if (this.dragging) { this.rotY += (e.clientX - this.lastX) * 0.012; this.lastX = e.clientX; } });
    this.resize(); this.rebuild();
  },
  resize() {
    if (!this.renderer) return;
    const c = this.renderer.domElement;
    const w = c.clientWidth || 220, h = c.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  },
  rebuild() {
    if (!this.scene) return;
    if (this.char) {
      this.scene.remove(this.char);
      this.char.traverse(o => { if (o.isMesh && o.material && o.material.dispose) o.material.dispose(); });
    }
    this.char = makeCharacter(G.charConfig);
    setArmed(this.char, false);
    applyCosmetics(this.char, G.equipped);
    this.scene.add(this.char);
  },
  render() {
    if (!this.renderer) return;
    if (this.char) this.char.rotation.y = this.rotY;
    this.renderer.render(this.scene, this.cam);
  },
};

/* ---------- lobby SHOP (cosmetics) ---------- */
const COSMETIC_ICON = { cap: '🧢', tophat: '🎩', crown: '👑', shades: '🕶️', mask: '🥷', horns: '😈', halo: '😇', cig: '🚬' };

function refreshOwnedMeshes() {
  // update the live lobby character + the menu preview so changes show instantly
  if (G.player && G.player.mesh && typeof refreshCosmetics === 'function') refreshCosmetics(G.player.mesh, G.equipped);
  if (typeof Preview !== 'undefined' && Preview.char) Preview.rebuild();
}

async function shopAction(id) {
  const item = COSMETICS.find(c => c.id === id); if (!item) return;
  const owned = G.owned.includes(id);
  const online = (typeof Net !== 'undefined' && Net.online && G.wallet && !G.guest);
  if (!owned) {
    // BUY (server-authoritative when online — it deducts the balance)
    if (online) {
      const res = await Net.buy(G.wallet, id);
      if (!res || !res.ok) { showToast(res && res.error === 'insufficient' ? 'Not enough $IMBG' : 'Buy failed'); return; }
      G.pux = Number(res.balance) || 0; G.owned = res.owned || G.owned; G.equipped = res.equipped || G.equipped;
      savePux(); saveCosmetics(); Sound.pickup();
    } else {
      if (G.pux < item.price) { showToast('Not enough $IMBG'); return; }
      G.pux -= item.price; savePux(); G.owned.push(id); G.equipped.push(id); saveCosmetics(); Sound.pickup();
    }
  } else {
    // EQUIP / UNEQUIP
    if (G.equipped.includes(id)) G.equipped = G.equipped.filter(x => x !== id);
    else G.equipped.push(id);
    saveCosmetics(); Sound.click();
    if (online) Net.equip(G.wallet, G.equipped);   // best-effort mirror
  }
  refreshOwnedMeshes();
  renderShop();
  if (typeof refreshHeroBar === 'function') refreshHeroBar();
}

function renderShop() {
  const grid = _q('shopGrid'); if (!grid) return;
  const bal = _q('shopPux'); if (bal) bal.textContent = (G.pux || 0).toLocaleString();
  const lp = _q('lnPux'); if (lp) lp.textContent = (G.pux || 0).toLocaleString();
  grid.innerHTML = COSMETICS.map(c => {
    const owned = G.owned.includes(c.id);
    const equipped = G.equipped.includes(c.id);
    const afford = G.pux >= c.price;
    let cls = 'sbtn', label;
    if (equipped) { cls += ' equipped'; label = '✓ EQUIPPED'; }
    else if (owned) { cls += ' owned'; label = 'EQUIP'; }
    else if (afford) { label = 'BUY ' + c.price.toLocaleString(); }
    else { cls += ' locked'; label = '💎 ' + c.price.toLocaleString(); }
    return '<div class="shopItem' + (equipped ? ' on' : '') + '">' +
      '<div class="si">' + (COSMETIC_ICON[c.id] || '🎁') + '</div>' +
      '<div class="sn">' + esc(c.name) + '</div>' +
      '<div class="sp">' + (owned ? 'OWNED' : '💎 ' + c.price.toLocaleString() + ' $IMBG') + '</div>' +
      '<button class="' + cls + '" data-id="' + c.id + '">' + label + '</button>' +
      '</div>';
  }).join('');
  grid.querySelectorAll('.sbtn').forEach(b => {
    if (b.classList.contains('locked')) return;
    b.addEventListener('click', () => shopAction(b.dataset.id));
  });
}

/* ---------------- SQUAD: lobby panel (invite mates during the 30s) ---------------- */
function setSquadSize(n) {
  G.squadSize = n;
  if (n <= 1) { G.squadMates = 0; G.squadNames = []; }
  else { while (G.squadMates > n - 1) { G.squadNames.pop(); G.squadMates--; } }
  Sound.click && Sound.click();
  renderSquadPanel();
}
function inviteMate() {
  const cap = Math.min(G.squadSize - 1, Math.max(0, (G.numBots || 0) - 1));   // leave ≥1 enemy
  if (G.squadSize <= 1 || G.squadMates >= cap) return;
  const used = new Set(G.squadNames);
  const pool = MATE_NAMES.filter(n => !used.has(n));
  const name = pool.length ? choice(pool) : ('Mate' + (G.squadMates + 1));
  G.squadNames.push(name); G.squadMates++;
  Sound.pickup && Sound.pickup();
  renderSquadPanel();
}
function removeMate(i) {
  if (i >= 0 && i < G.squadNames.length) { G.squadNames.splice(i, 1); G.squadMates--; renderSquadPanel(); Sound.click && Sound.click(); }
}
function renderSquadPanel() {
  const el = _q('squadPanel'); if (!el) return;
  if (G.state !== 'lobby') { el.classList.remove('show'); return; }
  el.classList.add('show');
  const secs = Math.max(0, Math.ceil(G.lobbyTimer || 0));
  const online = typeof MP !== 'undefined' && MP.on;
  const roomStat = () => online ? ('🟢 ' + MP.room + ' · ' + MP.count + ' online' + (MP.notice ? ' · ' + MP.notice : '')) : '🔌 Offline mode';
  const rtOn = online && typeof MP !== 'undefined' && MP.rt;
  const mates = (rtOn && typeof MP !== 'undefined' && MP.squadList) ? MP.squadList() : [];
  const sig = G.squadSize + ':' + G.maxSlots + ':' + (online ? 1 : 0) + ':' + (rtOn ? (MP.myTeam || 0) : 0) + ':' + mates.length + ':' + mates.map(g => g.name).join(',');
  if (sig === G._sqSig) {   // only refresh the live bits (don't clobber taps)
    const ts = _q('sqTimer'); if (ts) ts.textContent = secs + 's';
    const rs = _q('sqRoomStat'); if (rs) rs.textContent = roomStat();
    return;
  }
  G._sqSig = sig;
  const modeName = SQUAD_LABEL[G.squadSize] || 'SOLO';
  let slots = '';
  if (G.squadSize > 1) {
    slots += '<div class="sqMine">MY SQUAD <b>' + (mates.length + 1) + '/' + G.squadSize + '</b> · real players only 🟢</div><div class="sqSlots">';
    slots += '<div class="sqSlot you">🫡 ' + esc(G.pName || 'YOU') + ' <small>(you)</small></div>';
    for (const g of mates) slots += '<div class="sqSlot mate">🟢 ' + esc(g.name || 'Player') + '</div>';
    if (!mates.length) slots += '<div class="sqSlot empty">— solo · waiting for a friend to join your code —</div>';
    slots += '</div>';
    if (rtOn) {
      slots += '<div class="sqCode">🔗 CODE <b>' + esc(MP.partyCode()) + '</b>' +
        '<button class="sqCodeBtn" data-copycode="1">COPY</button>' +
        '<button class="sqCodeBtn" data-sharecode="1">📢 SHARE</button>' +
        '<button class="sqCodeBtn" data-joincode="1">JOIN</button></div>';
    }
    slots += '<div class="sqNote">Solo is fine in any room. Squad = <b>real players only</b> (no bots): share your CODE — or drop it in 🌐 GLOBAL chat — and have a friend tap JOIN.</div>';
  } else {
    slots = '<div class="sqNote">SOLO — everyone in the room is your enemy 🔴. Shoot to survive!</div>';
  }
  el.innerHTML = '<div class="sqHead">' + (G.squadSize > 1 ? '👥' : '🎯') + ' ROOM ' + modeName + ' ' + G.maxSlots + ' <small>· lobby <span id="sqTimer">' + secs + 's</span></small></div>' +
    '<div class="sqRoomStat" id="sqRoomStat">' + roomStat() + '</div>' + slots;
  const cc = el.querySelector('[data-copycode]');
  if (cc) cc.onclick = () => { const code = MP.partyCode(); try { navigator.clipboard.writeText(code); } catch (e) { } cc.textContent = 'COPIED ✓'; Sound.pickup && Sound.pickup(); setTimeout(() => { cc.textContent = 'COPY'; }, 1200); };
  const sc = el.querySelector('[data-sharecode]');
  if (sc) sc.onclick = () => { MP.shareCode && MP.shareCode(); sc.textContent = 'SHARED ✓'; Sound.pickup && Sound.pickup(); setTimeout(() => { sc.textContent = '📢 SHARE'; }, 1400); };
  const jc = el.querySelector('[data-joincode]');
  if (jc) jc.onclick = () => { const c = prompt("Enter a friend's SQUAD CODE to join their team (blank = stay solo):"); if (c && MP.joinParty(c)) { G._sqSig = ''; Sound.pickup && Sound.pickup(); renderSquadPanel(); } };
}

/* ---------------- GLOBAL chat (menu + lobby): recruit real squadmates by code ---------------- */
function hideGlobalChat() { const el = _q('gchatWrap'); if (el) el.classList.remove('show'); }
function renderGlobalChat() {
  const el = _q('gchatWrap'); if (!el) return;
  const rtOk = (typeof RT !== 'undefined' && RT.available());
  if (!rtOk) { el.classList.remove('show'); return; }
  el.classList.add('show');
  if (typeof MP !== 'undefined' && MP.ensureGlobal && !RT._wantConnect) MP.ensureGlobal(G.pName || 'Player');
  const list = (typeof MP !== 'undefined' && MP.globalChat) ? MP.globalChat() : [];
  const lastId = list.length ? list[list.length - 1].id : 0;
  if (lastId === G._gcLast && list.length === G._gcLen) return;   // nothing new → don't rebuild
  G._gcLast = lastId; G._gcLen = list.length;
  const log = _q('gchatLog'); if (!log) return;
  const myCode = (typeof MP !== 'undefined' && MP.partyCode) ? MP.partyCode() : '';
  log.innerHTML = list.slice(-40).map(m => {
    let s = '<div class="gcMsg"><b>' + esc(m.name || 'Player') + '</b> ' + esc(m.msg || '');
    if (m.code && m.code !== myCode) s += ' <button class="gcJoin" data-join="' + esc(m.code) + '">JOIN ' + esc(m.code) + '</button>';
    return s + '</div>';
  }).join('') || '<div class="gcMsg dim">No messages yet — say hi or share your squad code 🔗</div>';
  log.scrollTop = log.scrollHeight;
  log.querySelectorAll('[data-join]').forEach(b => b.onclick = () => {
    if (typeof MP !== 'undefined' && MP.joinParty(b.dataset.join)) {
      Sound.pickup && Sound.pickup();
      b.textContent = (G.state === 'lobby') ? 'JOINED ✓' : 'WILL JOIN ✓';
      if (typeof renderSquadPanel === 'function') { G._sqSig = ''; renderSquadPanel(); }
    }
  });
}

/* ---------------- SQUAD: in-match HUD (teammate health) + revive/downed ---------------- */
function updateSquadHud() {
  const el = _q('squadHud'); if (!el) return;
  const p = G.player;
  const live = (G.state === 'play' || G.state === 'drop');
  const mates = live ? G.bots.filter(b => b.isMate && !b.dead) : [];
  const ghosts = (live && typeof MP !== 'undefined' && MP.on && !MP.pvp) ? MP.squadList() : [];   // PvP players are enemies, not squad
  if (!mates.length && !ghosts.length) { el.style.display = 'none'; }
  else {
    el.style.display = 'block';
    const row = (name, hp, maxhp, dn, icon) => {
      const pct = Math.max(0, Math.min(100, (hp / (maxhp || 100)) * 100));
      return '<div class="sqRow' + (dn ? ' down' : '') + '"><span class="sqName">' + (dn ? '⬇️ ' : icon) + esc(name) + '</span>' +
        '<span class="sqBar"><i style="width:' + (dn ? 100 : pct) + '%"></i></span></div>';
    };
    let html = mates.map(m => row(m.name, m.hp, m.maxhp, m.downed, '🟢 ')).join('');
    html += ghosts.map(g => row(g.name || 'Friend', g.hp || 100, g.maxhp || 100, g.tdowned, '🌐 ')).join('');   // real players
    el.innerHTML = html;
  }
  // revive prompt + progress
  const rb = _q('reviveBar');
  if (rb) {
    if (G.reviveTarget && !p.downed) {
      rb.style.display = 'block';
      const hasHeal = (p.heals.bandage + p.heals.medkit) > 0;
      const prog = (G.reviveTarget.reviveProg || 0) / REVIVE_TIME;
      const tx = _q('reviveTxt'); const fi = rb.querySelector('i');
      if (tx) tx.innerHTML = hasHeal ? ('Hold ' + (Input.touch ? '✋' : '<b>F</b>') + ' to REVIVE ' + esc(G.reviveTarget.name)) : '⚠️ Need a heal to revive!';
      if (fi) fi.style.width = (hasHeal ? Math.min(100, prog * 100) : 0) + '%';
    } else rb.style.display = 'none';
  }
  // downed overlay
  const ov = _q('downedOverlay');
  if (ov) {
    if (p.downed && G.state === 'play') { ov.classList.add('show'); const t = _q('doTimer'); if (t) t.textContent = 'Bleeding out: ' + Math.max(0, Math.ceil(p.bleed)) + 's'; }
    else ov.classList.remove('show');
  }
}

/* ---------------- in-match screens: inventory + big map ---------------- */
function renderInventory() {
  const el = _q('invBody'); if (!el) return; const p = G.player; if (!p) return;
  const slot = (i) => { const s = p.slots[i]; return s ? ('<div class="invRow"><b>' + (i + 1) + '</b>' + (WEAPONS[s.key] ? WEAPONS[s.key].name : s.key) + ' · ammo ' + (s.mag || 0) + '/' + (s.reserve || 0) + '</div>') : ('<div class="invRow dim"><b>' + (i + 1) + '</b>empty slot</div>'); };
  el.innerHTML = slot(0) + slot(1) +
    '<div class="invRow"><b>4</b>🍳 Melee (PAN)</div>' +
    '<div class="invRow"><b>5</b>🔥 Molotov × ' + (p.molotovs || 0) + '</div>' +
    '<div class="invRow">🥤 Drink × ' + p.heals.bandage + '   ·   🧰 Med Kit × ' + p.heals.medkit + '   <small>(H to use)</small></div>' +
    '<div class="invRow">🦺 Armor Lv' + p.armor + '   ·   ⛑ Helmet Lv' + p.helmet + '   ·   🎒 Backpack Lv' + p.backpack + (p.hasScope ? '   ·   🔭 Scope' : '') + '</div>' +
    '<div class="invRow">❤ HP ' + Math.round(p.hp) + ' / ' + p.maxhp + '</div>';
}
function renderBigMap() {
  const c = _q('bigMap'); if (!c) return; const x = c.getContext('2d'); const S = c.width;
  x.clearRect(0, 0, S, S); x.fillStyle = '#10210f'; x.fillRect(0, 0, S, S);
  const scale = S / (CFG.HALF * 2); const toX = wx => (wx + CFG.HALF) * scale, toY = wz => (wz + CFG.HALF) * scale;
  x.strokeStyle = '#4aa6ff'; x.lineWidth = 2.5; x.beginPath(); x.arc(toX(Zone.cx), toY(Zone.cz), Math.max(3, Zone.r * scale), 0, TAU); x.stroke();
  if (Zone.sub !== 'done') { x.strokeStyle = '#ffffff'; x.lineWidth = 1.5; x.beginPath(); x.arc(toX(Zone.ncx), toY(Zone.ncz), Math.max(3, Zone.nr * scale), 0, TAU); x.stroke(); }
  const p = G.player;
  // teammates = green (always). ENEMIES are HIDDEN — revealed only by GUNFIRE (yellow dot).
  for (const b of G.bots) {
    if (b.dead) continue; const mx = toX(b.x), my = toY(b.z);
    if (b.team === p.team && b.isMate) { x.fillStyle = '#46e06a'; x.beginPath(); x.arc(mx, my, 4, 0, TAU); x.fill(); }
    else if (b.fireMark > 0) { x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(mx, my, 4.5, 0, TAU); x.fill(); }
  }
  if (typeof MP !== 'undefined' && MP.on) for (const g of MP.ghosts.values()) {
    if (g.tdead) continue; const mx = toX(g.x), my = toY(g.z);
    if (g.friend) { x.fillStyle = '#7dffa0'; x.beginPath(); x.arc(mx, my, 4, 0, TAU); x.fill(); }
    else if (g.firing) { x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(mx, my, 4.5, 0, TAU); x.fill(); }
  }
  if (G.supply) { x.fillStyle = '#ffd23f'; x.fillRect(toX(G.supply.x) - 5, toY(G.supply.z) - 5, 10, 10); }
  x.fillStyle = '#fff'; x.beginPath(); x.arc(toX(p.x), toY(p.z), 5, 0, TAU); x.fill();
  x.strokeStyle = '#0a0f16'; x.lineWidth = 2; x.stroke();
}

function drawMini() {
  const c = G.mini; if (!c) return;
  const x = c.getContext('2d'); const S = c.width;
  x.clearRect(0, 0, S, S);
  x.fillStyle = '#10210f'; x.fillRect(0, 0, S, S);
  const scale = S / (CFG.HALF * 2);
  const toX = wx => (wx + CFG.HALF) * scale;
  const toY = wz => (wz + CFG.HALF) * scale;

  // safe zone (current)
  x.strokeStyle = '#4aa6ff'; x.lineWidth = 2;
  x.beginPath(); x.arc(toX(Zone.cx), toY(Zone.cz), Math.max(2, Zone.r * scale), 0, TAU); x.stroke();
  // next zone
  if (Zone.sub !== 'done') {
    x.strokeStyle = '#ffffff'; x.lineWidth = 1;
    x.beginPath(); x.arc(toX(Zone.ncx), toY(Zone.ncz), Math.max(2, Zone.nr * scale), 0, TAU); x.stroke();
  }
  const p = G.player;

  // squadmates — green dots (downed = hollow ring)
  for (const b of G.bots) {
    if (b.dead || b.team !== p.team || !b.isMate) continue;
    const mx = toX(b.x), my = toY(b.z);
    if (b.downed) { x.strokeStyle = '#46e06a'; x.lineWidth = 1.6; x.beginPath(); x.arc(mx, my, 3.2, 0, TAU); x.stroke(); }
    else { x.fillStyle = '#46e06a'; x.beginPath(); x.arc(mx, my, 3, 0, TAU); x.fill(); }
  }
  // real players: teammates green; ENEMIES revealed only by GUNFIRE (yellow)
  if (typeof MP !== 'undefined' && MP.on) {
    for (const g of MP.ghosts.values()) {
      if (g.tdead) continue; const mx = toX(g.x), my = toY(g.z);
      if (g.friend) {
        if (g.tdowned) { x.strokeStyle = '#46e06a'; x.lineWidth = 1.6; x.beginPath(); x.arc(mx, my, 3.2, 0, TAU); x.stroke(); }
        else { x.fillStyle = '#7dffa0'; x.beginPath(); x.arc(mx, my, 3, 0, TAU); x.fill(); }
      } else if (g.firing) { x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(mx, my, 3.6, 0, TAU); x.fill(); }
    }
  }

  // ENEMIES are HIDDEN on the map — a GUNSHOT flashes their position as a yellow dot (fades when they stop firing)
  for (const b of G.bots) {
    if (b.dead || (b.team === p.team && b.isMate) || !(b.fireMark > 0)) continue;
    const ex = toX(b.x), ey = toY(b.z);
    x.strokeStyle = 'rgba(255,210,63,0.5)'; x.lineWidth = 1.5; x.beginPath(); x.arc(ex, ey, 5.5, 0, TAU); x.stroke();
    x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(ex, ey, 3.4, 0, TAU); x.fill();
  }

  // supply drop marker (gold box)
  if (G.supply) {
    const sx = toX(G.supply.x), sy = toY(G.supply.z);
    x.fillStyle = '#ffd23f'; x.fillRect(sx - 3, sy - 3, 6, 6);
    x.strokeStyle = '#ff3b3b'; x.lineWidth = 1.5; x.strokeRect(sx - 4.5, sy - 4.5, 9, 9);
  }
  // player arrow
  x.save(); x.translate(toX(p.x), toY(p.z)); x.rotate(-p.ang);
  x.fillStyle = '#27d17a';
  x.beginPath(); x.moveTo(0, -6); x.lineTo(4.5, 5); x.lineTo(-4.5, 5); x.closePath(); x.fill();
  x.restore();
}

/* ---------------- PICKUP toast + persistent GEAR panel ---------------- */
function renderPickupFeed() {
  const el = _q('pickupFeed'); if (!el) return;
  const now = (typeof G !== 'undefined') ? G.clock : 0;
  if (G.pickupFeed && G.pickupFeed.length) G.pickupFeed = G.pickupFeed.filter(x => x.until > now);
  const list = G.pickupFeed || [];
  const sig = list.map(x => x.icon + x.label).join('|');
  if (sig === G._pfSig) return; G._pfSig = sig;
  el.innerHTML = list.map(x => '<div class="pfRow"><span class="pfIco">' + x.icon + '</span><span>' + esc(x.label) + '</span></div>').join('');
}

const _GW_ICON = { bazooka: '🚀', sniper: '🎯', shotgun: '💥', pistol: '🔫', smg: '🔫', rifle: '🔫', pan: '🍳' };
function gwIcon(key) { return _GW_ICON[key] || (WEAPONS[key] && WEAPONS[key].melee ? '🍳' : '🔫'); }
function renderGearPanel() {
  const el = _q('gearPanel'); if (!el) return;
  const p = G.player;
  if (!p || G.state !== 'play') { if (el.innerHTML) { el.innerHTML = ''; G._gpSig = ''; } return; }
  if (!G._gpInit) { G._gpInit = true; if (typeof Input !== 'undefined' && Input.touch) el.classList.add('collapsed'); }   // mobile: collapsed so it never covers the controls; desktop: shown bottom-left (no overlap)
  let r = '<div class="gpHead" data-gptoggle="1">🎒 GEAR <span class="gpCaret">▾</span></div><div class="gpBody">';
  for (let i = 0; i < p.slots.length; i++) {
    const s = p.slots[i];
    const on = s && !G.moloMode && p.curWeapon !== 'pan' && p.active === i;
    if (s) r += '<div class="gpRow gpW' + (on ? ' on' : '') + '" data-gw="' + i + '"><span class="gpI">' + gwIcon(s.key) + '</span><b>' + (WEAPONS[s.key] ? WEAPONS[s.key].name : s.key) + '</b><span class="gpKey">' + (i + 1) + '</span><span class="gpAmmo">' + (s.mag || 0) + '/' + (s.reserve || 0) + '</span></div>';
    else r += '<div class="gpRow dim"><span class="gpI">▫️</span><b>empty</b><span class="gpAmmo">' + (i + 1) + '</span></div>';
  }
  r += '<div class="gpRow gpW' + (p.curWeapon === 'pan' && !G.moloMode ? ' on' : '') + '" data-gw="melee"><span class="gpI">🍳</span><b>Pan</b><span class="gpKey">4</span><span class="gpAmmo">melee</span></div>';
  r += '<div class="gpRow gpW' + (G.moloMode ? ' on' : '') + (p.molotovs > 0 ? '' : ' dim') + '" data-gw="throw"><span class="gpI">🧨</span><b>Molotov</b><span class="gpKey">5</span><span class="gpAmmo">×' + (p.molotovs || 0) + '</span></div>';
  r += '<div class="gpDiv"></div>';
  r += '<div class="gpRow"><span class="gpI">🥤</span><b>Drink</b><span class="gpKey">H</span><span class="gpAmmo">×' + p.heals.bandage + '</span></div>';
  r += '<div class="gpRow"><span class="gpI">🧰</span><b>Med Kit</b><span class="gpKey">H</span><span class="gpAmmo">×' + p.heals.medkit + '</span></div>';
  r += '<div class="gpRow"><span class="gpI">🦺</span><b>Armor</b><span class="gpAmmo">Lv' + p.armor + '</span></div>';
  r += '<div class="gpRow"><span class="gpI">⛑️</span><b>Helmet</b><span class="gpAmmo">Lv' + p.helmet + '</span></div>';
  r += '<div class="gpRow"><span class="gpI">🎒</span><b>Backpack</b><span class="gpAmmo">Lv' + p.backpack + '</span></div>';
  r += '<div class="gpRow' + (p.hasScope ? '' : ' dim') + '"><span class="gpI">🔭</span><b>Scope</b><span class="gpAmmo">' + (p.hasScope ? '✓' : '—') + '</span></div>';
  r += '</div>';   // .gpBody
  if (r === G._gpSig) return; G._gpSig = r;
  el.innerHTML = r;
}

/* ---------------- PET STORE ---------------- */
function renderPetShop() {
  const grid = _q('petGrid'); if (!grid || typeof PETS === 'undefined') return;
  const pp = _q('petPux'); if (pp) pp.textContent = (G.pux || 0).toLocaleString();
  const unlocked = (typeof petUnlocked === 'function') ? petUnlocked() : ((G.level || 1) >= 5);
  const hint = _q('petHint'); if (hint && !unlocked) hint.innerHTML = '🔒 Reach <b>Level 5</b> to unlock pets — you are Level ' + (G.level || 1) + '. Earn XP by playing!';
  const owned = G.pets || [];
  grid.innerHTML = PETS.map(d => {
    const own = owned.includes(d.id), active = G.activePet === d.id;
    let btn;
    if (!unlocked) btn = '<button class="petBtn lock" disabled>🔒 Lvl 5</button>';
    else if (active) btn = '<button class="petBtn on" data-petact="' + d.id + '">✓ ACTIVE</button>';
    else if (own) btn = '<button class="petBtn equip" data-petact="' + d.id + '">EQUIP</button>';
    else btn = '<button class="petBtn buy" data-petbuy="' + d.id + '">💎 ' + d.price.toLocaleString() + '</button>';
    return '<div class="petCard' + (active ? ' active' : '') + (own ? ' owned' : '') + '">' +
      '<div class="petEmoji">' + d.emoji + '</div><div class="petName">' + esc(d.name) + '</div>' +
      '<div class="petStats">❤ ' + d.hp + ' · 🏃 ' + d.maxSpeed + '</div><div class="petDesc">' + esc(d.desc) + '</div>' + btn + '</div>';
  }).join('');
  grid.querySelectorAll('[data-petbuy]').forEach(b => b.onclick = async () => {
    const r = await buyPet(b.dataset.petbuy);
    if (r && r.ok) { Sound.pickup && Sound.pickup(); showToast('🐾 Pet purchased & equipped!'); }
    else showToast(r && r.error === 'insufficient' ? '💸 Not enough $IMBG' : (r && r.error === 'locked' ? '🔒 Reach Level 5 first' : (r && r.error === 'owned' ? 'Already owned' : 'Buy failed')));
    renderPetShop(); if (typeof refreshHeroBar === 'function') refreshHeroBar();
  });
  grid.querySelectorAll('[data-petact]').forEach(b => b.onclick = () => { setActivePet(G.activePet === b.dataset.petact ? null : b.dataset.petact); Sound.click && Sound.click(); renderPetShop(); });
}
