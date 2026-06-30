'use strict';
/* ===========================================================
   ENTITIES — Player, Bot, AI, hitscan combat, damage/death
   =========================================================== */

const _ray = new THREE.Raycaster();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();

function losClear(a, b) {
  _o.set(a.x, 1.4, a.z);
  _d.set(b.x - a.x, 0, b.z - a.z);
  const len = _d.length();
  if (len < 0.001) return true;
  _d.normalize();
  _ray.set(_o, _d);
  _ray.far = len - 0.8;
  const hits = _ray.intersectObjects(World.solids, true);
  return hits.length === 0;
}

/* ---------------- Player ---------------- */
class Player {
  constructor(x, z, name) {
    this.isPlayer = true;
    this.name = name || 'YOU';
    this.x = x; this.z = z; this.y = 0;
    this.r = CFG.PLAYER_R;
    this.hp = 100; this.maxhp = 100;
    this.ang = 0;
    this.dead = false;
    this.kills = 0; this.headshots = 0;
    this.armor = 0; this.helmet = 0; this.helmetMesh = null; this.armorMesh = null;
    this.camoT = 0; this.camoMesh = null;   // 🫥 camo cloak (airdrop)
    this.slots = [null, null];
    this.active = 0;
    this.curWeapon = 'pan';
    this.mag = 0;
    this.reloading = false; this.reloadT = 0;
    this.fireCD = 0; this.muzzleT = 0; this.hurtT = 0; this.swingT = 0;
    this.heals = { bandage: 0, medkit: 0 };
    this.healT = 0; this.healType = null;
    this.vy = 0; this.grounded = true; this.alt = 0;
    this.walkPhase = 0;
    this.hasScope = false;
    this.backpack = 0; this.backpackMesh = null;
    this.molotovs = 0;
    this.fireOverride = null;                                 // B fire-mode: null=weapon default, true=auto, false=single
    this.team = 0;                                            // squad: 0 = your team
    this.downed = false; this.bleed = 0; this.reviveProg = 0; this.knockedBy = null;
    this.mesh = makeCharacter(G.charConfig || {});
    applyCosmetics(this.mesh, G.equipped);
    World.scene.add(this.mesh);
  }
  equip() {
    const s = this.slots[this.active];
    if (s) { this.curWeapon = s.key; this.mag = s.mag; }
    else { this.curWeapon = 'pan'; this.mag = 0; }
    this.reloading = false; this.reloadT = 0; this.fireOverride = null;
  }
  pickWeapon(key) {
    const wpn = WEAPONS[key];
    let idx = this.slots.indexOf(null);
    let dropped = null;
    if (idx === -1) { idx = this.active; dropped = this.slots[idx]; }
    this.slots[idx] = { key, mag: wpn.mag, reserve: wpn.reserve };
    this.active = idx;
    this.equip();
    return dropped;
  }
  switchSlot(i) {
    if (i === this.active || !this.slots[i]) return;
    if (this.slots[this.active]) this.slots[this.active].mag = this.mag;
    this.active = i; this.equip();
  }
  drawSlot(i) { if (this.slots[i]) { this.active = i; this.equip(); return true; } return false; }   // force-equip a gun slot (even from melee)
  swap() {
    if (this.curWeapon === 'pan' && this.slots[this.active]) { this.equip(); return; }   // holding melee → re-draw the active gun
    const o = this.active === 0 ? 1 : 0; this.switchSlot(o);
  }
  ammoCap(key) { return Math.round(WEAPONS[key].reserve * (AMMO_MULT[this.backpack] || 1)); }
  healCap() { return CAP_HEALS[this.backpack] || 2; }
  molotovCap() { return CAP_MOLOTOV[this.backpack] || 1; }
  addAmmo(n) { const s = this.slots[this.active]; if (!s) return; s.reserve = Math.min(this.ammoCap(s.key), s.reserve + Math.round(n * (AMMO_MULT[this.backpack] || 1))); }
  // armor/helmet ADD max HP (extra nyawa) + instantly grant the gained HP
  recalcMaxHp() {
    const nm = 100 + (ARMOR_HP[this.armor] || 0) + (HELM_HP[this.helmet] || 0);
    const gain = nm - this.maxhp; this.maxhp = nm;
    if (gain > 0) this.hp = Math.min(this.maxhp, this.hp + gain);
  }
  addArmor(lvl) {
    lvl = lvl || 1; if (lvl <= this.armor) return;
    this.armor = lvl;
    if (this.armorMesh) this.mesh.remove(this.armorMesh);
    this.armorMesh = makeArmorAttachment(lvl); this.mesh.add(this.armorMesh);
    this.recalcMaxHp();
  }
  addHelmet(lvl) {
    lvl = lvl || 1; if (lvl <= this.helmet) return;
    this.helmet = lvl;
    if (this.helmetMesh) this.mesh.remove(this.helmetMesh);
    this.helmetMesh = makeHelmetAttachment(this.mesh.userData.headY, this.mesh.userData.headS, lvl); this.mesh.add(this.helmetMesh);
    this.recalcMaxHp();
  }
  heal(amt) { this.hp = Math.min(this.maxhp, this.hp + amt); }
  // heals are now STORED (capacity limited by your backpack) and used with H
  addHeal(t) { if ((this.heals.bandage + this.heals.medkit) >= this.healCap()) return false; this.heals[t === 'medkit' ? 'medkit' : 'bandage']++; return true; }
  addScope() { this.hasScope = true; }
  addMolotov(n) { this.molotovs = Math.min(this.molotovCap(), (this.molotovs || 0) + (n || 1)); }
  addBackpack(lvl) {
    this.backpack = Math.max(this.backpack, lvl || 1);
    if (!this.backpackMesh) { this.backpackMesh = makeBackpackAttachment(); this.mesh.add(this.backpackMesh); }
  }
  reserveNow() { const s = this.slots[this.active]; return s ? s.reserve : 0; }
}

/* ---------------- Bot ---------------- */
class Bot {
  constructor(x, z, name) {
    this.isPlayer = false;
    this.name = name;
    this.x = x; this.z = z; this.y = 0;
    this.r = CFG.PLAYER_R;
    this.hp = 100; this.maxhp = 100;
    this.ang = rand(-Math.PI, Math.PI);
    this.dead = false;
    this.kills = 0;
    this.curWeapon = 'pan';   // everyone starts with only a pan — must loot a gun
    this.mag = 0;
    this.reloading = false; this.reloadT = 0;
    this.fireCD = rand(0, 0.6); this.muzzleT = 0; this.hurtT = 0; this.swingT = 0;
    this.armor = 0; this.helmet = 0;
    this.lootTarget = null; this.lootScanT = rand(0, 0.5); this.lootStuckT = 0;
    this.skill = rand(0.30, 0.62);
    this.view = rand(46, 70);
    this.strafeDir = choice([-1, 1]); this.strafeT = rand(0.6, 1.6);
    this.wanderAng = this.ang; this.wanderT = rand(1, 3);
    this.thinkT = rand(0, 0.25);
    this.target = null;
    this.healCD = 0;
    this.walkPhase = rand(0, TAU);
    this.moving = false;
    this.phase = 'ground';   // 'air' (in plane) | 'falling' (parachuting) | 'ground' (active)
    this.chute = null; this.land = null; this.jumpT = 0;
    this.team = 0; this.isMate = false;                       // squad: team id + "is on the player's squad"
    this.downed = false; this.bleed = 0; this.reviveProg = 0; this.knockedBy = null;
    this.reviveTargetT = 0; this.followT = 0;
    this.mesh = makeCharacter({});
    // some opponents spawn with armor/helmet → extra HP + visible gear (headshots still instakill them)
    if (chance(0.5)) { this.armor = randInt(1, 2); this.mesh.add(makeArmorAttachment(this.armor)); }
    if (chance(0.5)) { this.helmet = randInt(1, 3); this.mesh.add(makeHelmetAttachment(this.mesh.userData.headY, this.mesh.userData.headS, this.helmet)); }
    this.maxhp = 100 + (ARMOR_HP[this.armor] || 0) + (HELM_HP[this.helmet] || 0); this.hp = this.maxhp;
    World.scene.add(this.mesh);
  }
}

/* ---------------- combat helpers ---------------- */
function updateTimers(e, dt) {
  if (e.fireCD > 0) e.fireCD -= dt;
  if (e.muzzleT > 0) e.muzzleT -= dt;
  if (e.fireMark > 0) e.fireMark -= dt;   // "recently fired" → shows as a yellow dot on the map
  if (e.hurtT > 0) e.hurtT -= dt;
  if (e.swingT > 0) e.swingT -= dt;
  if (e.reloading) { e.reloadT -= dt; if (e.reloadT <= 0) finishReload(e); }
}
function doReload(e) {
  const w = WEAPONS[e.curWeapon];
  if (!w || w.mag === 0 || e.reloading || e.mag >= w.mag) return;
  if (e.isPlayer) { const s = e.slots[e.active]; if (!s || s.reserve <= 0) return; }
  e.reloading = true; e.reloadT = w.reload;
  if (e.isPlayer) Sound.reload();
}
function finishReload(e) {
  const w = WEAPONS[e.curWeapon];
  if (e.isPlayer) {
    const s = e.slots[e.active]; const need = w.mag - e.mag; const take = Math.min(need, s.reserve);
    s.reserve -= take; e.mag += take; s.mag = e.mag;
  } else e.mag = w.mag;
  e.reloading = false;
}

function botShoot(bot, tgt, d) {
  const w = WEAPONS[bot.curWeapon];
  bot.fireCD = w.rof; bot.mag--; bot.muzzleT = 0.05; bot.fireMark = 1.4;   // gunfire reveals position on the map
  if (w.rocket) {
    const ix = tgt.x + rand(-2.2, 2.2), iz = tgt.z + rand(-2.2, 2.2);
    World.tracer(bot.x, 1.7, bot.z, ix, 1.0, iz, 0xffa040);
    explode(ix, iz, w, bot);
    if (bot.mag <= 0) doReload(bot);
    return;
  }
  World.tracer(bot.x, 1.6, bot.z, tgt.x, 1.3, tgt.z, 0xffb060);
  const near = dist(bot.x, bot.z, G.player.x, G.player.z);
  if (near < 60) Sound.shotFar(w, near);
  let acc = bot.skill * clamp(1 - d / (w.range * 1.05), 0.05, 1) * 0.72;
  if (tgt.moving) acc *= 0.5;   // moving targets are harder to hit → you can DODGE by strafing
  let hits = 0;
  for (let p = 0; p < w.pellets; p++) if (Math.random() < acc) hits++;
  if (hits > 0) applyDamage(tgt, w.dmg * hits, bot, bot.curWeapon);
  if (bot.mag <= 0) doReload(bot);
}

/* ---------------- SQUAD: teams, knock-down & revive ---------------- */
function sameTeam(a, b) { return a && b && a.team === b.team; }
// is there a squadmate (same team, standing) who could revive `e`?
function hasLivingMate(e) {
  const ok = (o) => o && o !== e && !o.dead && !o.downed && o.team === e.team;
  if (ok(G.player)) return true;
  for (const b of G.bots) if (ok(b)) return true;
  return false;
}
function canBeDowned(target) { return hasLivingMate(target); }   // only knock if someone can revive
function knockDown(e, attacker) {
  if (!e.downed) G.downedCount = (G.downedCount || 0) + 1;
  e.downed = true; e.hp = DOWN_HP; e.bleed = BLEED_TIME; e.reviveProg = 0;
  e.target = null; e.reloading = false; e.knockedBy = attacker || e.knockedBy || null;
  if (e === G.player) { G.moloMode = false; G.prone = false; if (G.inVehicle) G.inVehicle = null; if (typeof bigBanner === 'function') bigBanner('killBanner', '⬇️ YOU ARE DOWNED — hang on!', 1.6); Sound.hurt(); }
  else if (attacker === G.player && typeof bigBanner === 'function') bigBanner('killBanner', 'ENEMY DOWNED', 0.9);
  if (e.team !== G.player.team) checkWin();   // downing the last standing enemy wins (no bleed-out stall)
}
function reviveEntity(e) {
  if (!e || !e.downed) return;
  G.downedCount = Math.max(0, (G.downedCount || 0) - 1);
  e.downed = false; e.bleed = 0; e.reviveProg = 0; e.hp = Math.min(e.maxhp, REVIVE_HP); e.knockedBy = null;
  if (e.mesh) e.mesh.rotation.x = 0;
  if (e === G.player) { if (typeof bigBanner === 'function') bigBanner('killBanner', '✅ REVIVED!', 1.2); Sound.pickup(); }
}
function nearestStandingMate(e) {
  let best = null, bd = 1e9;
  const ck = (o) => { if (o && o !== e && !o.dead && !o.downed && o.team === e.team) { const d = dist2(e.x, e.z, o.x, o.z); if (d < bd) { bd = d; best = o; } } };
  ck(G.player); for (const b of G.bots) ck(b); return best;
}
function nearestDownedMate(e, radius) {   // includes the player → AI squadmates revive YOU
  let best = null, bd = radius * radius;
  const ck = (o) => { if (o && o !== e && !o.dead && o.downed && o.team === e.team && (!o.phase || o.phase === 'ground')) { const d = dist2(e.x, e.z, o.x, o.z); if (d < bd) { bd = d; best = o; } } };
  ck(G.player); for (const b of G.bots) ck(b); return best;
}

function applyDamage(target, amt, attacker, wkey, headshot) {
  if (target.dead) return;
  if (target.isPlayer && G.celebrating) return;   // 🏆 invulnerable during the victory lap
  if (!target.isPlayer && target.phase && target.phase !== 'ground') return;   // invulnerable while parachuting in
  if (attacker && attacker !== target && sameTeam(attacker, target)) return;    // FRIENDLY FIRE OFF (your squad)
  let dmg = headshot ? 9999 : amt;   // armor/helmet add HP elsewhere; headshot ignores it all
  target.hp -= dmg;
  target.hurtT = 0.18;
  if (target.isPlayer) { G.hurtFlash = 0.45; target._dmgTick = true; Sound.hurt(); }
  // floating damage number when YOU hit an enemy (skip tiny fire/zone ticks)
  if (attacker === G.player && !target.isPlayer && !headshot && dmg >= 5 && typeof floatDamage === 'function') floatDamage(target.x, 1.9, target.z, Math.round(dmg));
  if (target.hp <= 0) {
    if (!target.downed && !headshot && canBeDowned(target)) knockDown(target, attacker);   // KNOCK (revivable) instead of dying
    else killEntity(target, attacker, headshot ? 'headshot' : wkey);
  }
}

function killEntity(e, attacker, wkey) {
  if (e.dead) return;
  attacker = attacker || e.knockedBy || null;   // bleed-out/zone deaths credit whoever knocked them
  if (e.downed) G.downedCount = Math.max(0, (G.downedCount || 0) - 1);
  e.dead = true; e.hp = 0; e.downed = false;
  if (e.mesh) e.mesh.visible = false;
  G.aliveCount--;
  addKill(attacker ? attacker.name : 'ZONE', e.name, wkey, attacker === G.player, e === G.player);
  spawnDrop2(e);
  if (attacker && attacker !== e) attacker.kills = (attacker.kills || 0) + 1;
  Sound.death();
  // YOUR kill → confirm sound, ENEMY DOWN banner, killstreak callout, mission progress
  if (attacker === G.player && e !== G.player) {
    if (G.matchTime - G.lastKillT < 4) G.killStreak++; else G.killStreak = 1;
    G.lastKillT = G.matchTime;
    const isHead = (wkey === 'headshot');
    if (isHead) { attacker.headshots = (attacker.headshots || 0) + 1; Sound.killConfirm(); Sound.hit(); }
    else Sound.killConfirm();
    if (typeof bigBanner === 'function') bigBanner('killBanner', isHead ? '💀 HEADSHOT!' : 'ENEMY DOWN', isHead ? 1.3 : 1.0);
    if (G.killStreak >= 2) {
      const names = ['', '', 'DOUBLE KILL!', 'TRIPLE KILL!', 'QUAD KILL!', 'MEGA KILL!'];
      if (typeof bigBanner === 'function') bigBanner('streakBanner', names[Math.min(G.killStreak, 5)], 1.3);
      Sound.streak(G.killStreak);
    }
    if (typeof missionEvent === 'function') missionEvent('kills', 1);
  }
  if (e === G.player) { G.placement = G.aliveCount + 1; setState('dead'); }
  else checkWin();
}

function checkWin() {
  if (G.state !== 'play' || G.player.dead) return;   // idempotent: never end a match twice
  // last SQUAD standing: win once no STANDING enemy remains. (Downed enemies with no standing
  // teammate can't be revived → they'll bleed out, so don't stall the match waiting on them.)
  for (const b of G.bots) if (!b.dead && !b.downed && b.team !== G.player.team) return;
  G.placement = 1;
  if (typeof startWinCelebration === 'function') startWinCelebration();   // ~8s live victory lap, THEN the result screen
  else setState('win');
}

function spawnDrop(type, key, x, z, opts) {
  opts = opts || {};
  const item = { type, key, x, z, bob: rand(0, TAU), taken: false };
  if (type === 'ammo') item.amount = opts.amount || randInt(15, 30);
  if (type === 'armor' || type === 'helmet' || type === 'backpack') item.level = opts.level || 1;
  if (type === 'heal') item.heal = opts.heal || 'bandage';
  const mesh = makeLoot(type, key); mesh.position.set(x, 0, z); addLootBeam(mesh, item); item.mesh = mesh;
  World.lootGroup.add(mesh); G.loot.push(item);
}
function spawnDrop2(e) {
  const x = e.x + rand(-1, 1), z = e.z + rand(-1, 1);
  if (e.curWeapon && e.curWeapon !== 'pan') {
    spawnDrop('weapon', e.curWeapon, x, z);
    spawnDrop('ammo', null, x + rand(-1.4, 1.4), z + rand(-1.4, 1.4), { amount: randInt(15, 30) });
  }
  if (e.armor > 0 && chance(0.6)) spawnDrop('armor', null, x + rand(-1.4, 1.4), z + rand(-1.4, 1.4), { level: e.armor });
  if (e.helmet > 0 && chance(0.5)) spawnDrop('helmet', null, x + rand(-1.4, 1.4), z + rand(-1.4, 1.4), { level: e.helmet });
}

/* ---------------- bot AI ---------------- */
function botFindWeaponLoot(bot, radius) {
  let best = null, bd = radius * radius;
  for (const it of G.loot) {
    if (it.taken || it.type !== 'weapon') continue;
    const d = dist2(bot.x, bot.z, it.x, it.z);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
function botPickup(bot, it) {
  if (it.taken) return;
  it.taken = true; World.lootGroup.remove(it.mesh);
  if (it.type === 'weapon') { bot.curWeapon = it.key; bot.mag = WEAPONS[it.key].mag; }
}

function botThink(bot, dt) {
  if (bot.dead) return;
  updateTimers(bot, dt);

  // DOWNED: bleed out over time, crawl slowly toward a squadmate, can't fight
  if (bot.downed) {
    bot.bleed -= dt;
    if (bot.bleed <= 0) { killEntity(bot, bot.knockedBy, 'bleed'); return; }
    const ally = nearestStandingMate(bot);
    let mx = 0, mz = 0;
    if (ally && dist2(bot.x, bot.z, ally.x, ally.z) > 3 * 3) { const a = Math.atan2(ally.x - bot.x, ally.z - bot.z); bot.ang = angLerp(bot.ang, a, 0.1); mx = Math.sin(bot.ang); mz = Math.cos(bot.ang); }
    if (mx || mz) { const l = Math.hypot(mx, mz) || 1; const c = World.collide(bot.x + (mx / l) * 2.4 * dt, bot.z + (mz / l) * 2.4 * dt, bot.r); bot.x = c.x; bot.z = c.z; bot.walkPhase += dt * 4; bot.moving = true; } else bot.moving = false;
    updateCharMesh(bot, bot.moving);
    return;
  }

  // REVIVE a downed squadmate (your mates revive you & each other; enemy squads revive their own)
  const down = (G.downedCount > 0) ? nearestDownedMate(bot, 55) : null;   // skip the O(N) scan when nobody is down
  if (down) {
    const d = dist(bot.x, bot.z, down.x, down.z);
    bot.thinkT = Math.min(bot.thinkT, 0.12);   // refresh target often while diverting so a new threat aborts the revive
    const danger = bot.target && !bot.target.dead && !bot.target.downed && dist2(bot.x, bot.z, bot.target.x, bot.target.z) < 15 * 15;
    if (d <= REVIVE_RANGE) {
      bot.reviveTargetT += dt; bot.moving = false;
      const a = Math.atan2(down.x - bot.x, down.z - bot.z); bot.ang = angLerp(bot.ang, a, 0.3);
      if (bot.reviveTargetT >= REVIVE_TIME) { reviveEntity(down); bot.reviveTargetT = 0; }
      updateCharMesh(bot, false); bot.healCD -= dt; return;
    } else if (!danger) {
      bot.reviveTargetT = 0;
      const a = Math.atan2(down.x - bot.x, down.z - bot.z); bot.ang = angLerp(bot.ang, a, 0.22);
      let mx = Math.sin(bot.ang), mz = Math.cos(bot.ang); const l = Math.hypot(mx, mz) || 1;
      const c = World.collide(bot.x + (mx / l) * 7 * dt, bot.z + (mz / l) * 7 * dt, bot.r); bot.x = c.x; bot.z = c.z; bot.walkPhase += dt * 9; bot.moving = true;
      updateCharMesh(bot, true); bot.healCD -= dt; return;
    }
  }
  bot.reviveTargetT = 0;

  const unarmed = bot.curWeapon === 'pan';

  // re-evaluate target periodically (throttled, staggered)
  bot.thinkT -= dt;
  if (bot.thinkT <= 0) {
    bot.thinkT = 0.22 + rand(0, 0.1);
    let nearest = null, nd = bot.view * bot.view;
    // only ENEMIES (different team) that are standing (not downed / not parachuting)
    if (!G.player.dead && !G.player.downed && G.player.team !== bot.team) {
      const dd = dist2(bot.x, bot.z, G.player.x, G.player.z);
      const pr = (G.player.camoT > 0) ? bot.view * 0.28 : bot.view;   // 🫥 camo cloak: enemies only spot you up close
      if (dd < pr * pr && dd < nd) { nd = dd; nearest = G.player; }
    }
    for (const b of G.bots) if (b !== bot && !b.dead && !b.downed && b.phase === 'ground' && b.team !== bot.team) { const dd = dist2(bot.x, bot.z, b.x, b.z); if (dd < nd) { nd = dd; nearest = b; } }
    bot.target = (nearest && losClear(bot, nearest)) ? nearest : null;
  }
  if (bot.target && bot.target.dead) bot.target = null;

  let mvx = 0, mvz = 0;
  const tgt = bot.target;
  const isArmed = (e) => e && e.curWeapon && e.curWeapon !== 'pan';

  if (unarmed) {
    // scramble for a weapon; flee only from an ARMED nearby threat
    const threatNear = tgt && isArmed(tgt) && dist2(bot.x, bot.z, tgt.x, tgt.z) < 20 * 20;
    bot.lootScanT -= dt;
    if (bot.lootScanT <= 0 || !bot.lootTarget || bot.lootTarget.taken) {
      bot.lootScanT = 0.5 + rand(0, 0.4);
      bot.lootTarget = botFindWeaponLoot(bot, 100);
      bot.lootStuckT = 0;
    }
    if (threatNear) {
      const a = Math.atan2(bot.x - tgt.x, bot.z - tgt.z); bot.ang = angLerp(bot.ang, a, 0.25);
      mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang);
    } else if (bot.lootTarget && !bot.lootTarget.taken) {
      const it = bot.lootTarget;
      if (dist2(bot.x, bot.z, it.x, it.z) < 2.4 * 2.4) { botPickup(bot, it); bot.lootTarget = null; }
      else {
        bot.lootStuckT += dt;                       // give up on unreachable loot
        if (bot.lootStuckT > 3.5) { bot.lootTarget = null; bot.lootScanT = 1.0; bot.wanderAng = rand(-Math.PI, Math.PI); bot.wanderT = 1.2; }
        const a = Math.atan2(it.x - bot.x, it.z - bot.z); bot.ang = angLerp(bot.ang, a, 0.2);
        mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang);
      }
    } else {
      bot.wanderT -= dt; if (bot.wanderT <= 0) { bot.wanderAng = rand(-Math.PI, Math.PI); bot.wanderT = rand(1, 2.5); }
      const az = Math.atan2(Zone.cx - bot.x, Zone.cz - bot.z);
      bot.ang = angLerp(bot.ang, Zone.outside(bot.x, bot.z) ? az : bot.wanderAng, 0.06);
      mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang);
    }
  } else {
    const w = WEAPONS[bot.curWeapon];
    if (bot.hp < 30 && bot.healCD <= 0 && (!tgt || dist(bot.x, bot.z, tgt.x, tgt.z) > 26)) {
      bot.hp = Math.min(bot.maxhp, bot.hp + 16 * dt);  // self-heal while disengaged
      if (tgt) { const a = Math.atan2(bot.x - tgt.x, bot.z - tgt.z); bot.ang = angLerp(bot.ang, a, 0.2); mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang); }
      if (bot.hp >= bot.maxhp - 1) bot.healCD = rand(8, 14);
    } else if (tgt) {
      const dx = tgt.x - bot.x, dz = tgt.z - bot.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const a = Math.atan2(dx, dz);
      bot.ang = angLerp(bot.ang, a, 0.22);
      const pref = w.range * 0.5;
      const toward = d > pref ? 1 : (d < pref * 0.55 ? -1 : 0);
      const fx = Math.sin(bot.ang), fz = Math.cos(bot.ang);
      const rx = Math.cos(bot.ang), rz = -Math.sin(bot.ang);
      bot.strafeT -= dt; if (bot.strafeT <= 0) { bot.strafeDir = choice([-1, 1]); bot.strafeT = rand(0.7, 1.7); }
      mvx = fx * toward + rx * bot.strafeDir * 0.7;
      mvz = fz * toward + rz * bot.strafeDir * 0.7;
      if (d < w.range && bot.fireCD <= 0 && !bot.reloading && bot.mag > 0 && Math.abs(normAng(a - bot.ang)) < 0.35) botShoot(bot, tgt, d);
      if (bot.mag <= 0 && !bot.reloading) doReload(bot);
    } else if (bot.isMate && !G.player.dead) {
      // AI squadmate with no enemy in sight → stick near the player (regroup)
      const d = dist(bot.x, bot.z, G.player.x, G.player.z);
      if (d > 11) { const a = Math.atan2(G.player.x - bot.x, G.player.z - bot.z); bot.ang = angLerp(bot.ang, a, 0.16); mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang); }
      else { bot.wanderT -= dt; if (bot.wanderT <= 0) { bot.wanderAng = rand(-Math.PI, Math.PI); bot.wanderT = rand(1.5, 3); } bot.ang = angLerp(bot.ang, bot.wanderAng, 0.05); if (d > 6) { mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang); } }
    } else {
      const towardZone = Zone.outside(bot.x, bot.z) || dist(bot.x, bot.z, Zone.cx, Zone.cz) > Zone.r * 0.72;
      if (towardZone) {
        const a = Math.atan2(Zone.cx - bot.x, Zone.cz - bot.z);
        bot.ang = angLerp(bot.ang, a, 0.12);
      } else {
        bot.wanderT -= dt; if (bot.wanderT <= 0) { bot.wanderAng = rand(-Math.PI, Math.PI); bot.wanderT = rand(1.5, 3.5); }
        bot.ang = angLerp(bot.ang, bot.wanderAng, 0.05);
      }
      mvx = Math.sin(bot.ang); mvz = Math.cos(bot.ang);
    }
  }

  const moving = (mvx !== 0 || mvz !== 0);
  bot.moving = moving;
  if (moving) {
    const len = Math.hypot(mvx, mvz) || 1; mvx /= len; mvz /= len;
    const speed = tgt ? 7.2 : 6.0;
    const px = bot.x, pz = bot.z;
    const nx = bot.x + mvx * speed * dt, nz = bot.z + mvz * speed * dt;
    const p = World.collide(nx, nz, bot.r); bot.x = p.x; bot.z = p.z;
    bot.walkPhase += dt * 9;
    // generic anti-stuck: if a wall (e.g. a house) keeps blocking us, veer off and re-plan
    if (dist(bot.x, bot.z, px, pz) < speed * dt * 0.4) {
      bot.stuckT = (bot.stuckT || 0) + dt;
      if (bot.stuckT > 0.8) { bot.ang += (chance(0.5) ? 1 : -1) * (1.4 + rand(0, 0.8)); bot.wanderAng = bot.ang; bot.target = null; bot.lootTarget = null; bot.thinkT = 0.45; bot.stuckT = 0; }
    } else bot.stuckT = 0;
  }
  bot.healCD -= dt;
  updateCharMesh(bot, moving);
}

function updateCharMesh(e, moving) {
  const u = e.mesh.userData;
  const prone = e.isPlayer && G.prone;
  const lying = prone || e.downed;                 // downed players/bots lie on the ground
  e.mesh.position.set(e.x, (e.y || 0) + (lying ? 0.35 : 0), e.z);
  e.mesh.rotation.order = 'YXZ';                    // yaw FIRST, then tilt → a lying body still turns left/right correctly
  e.mesh.rotation.y = e.ang;
  // face/eyes are at local +Z, head at +Y → +90° about X lays the body head-FORWARD, face-DOWN (tengkurep).
  e.mesh.rotation.x = prone ? Math.PI / 2 : (e.downed ? -Math.PI / 2 : 0);   // prone = tengkurep (face down); downed = on back
  const w = WEAPONS[e.curWeapon];
  const ranged = !!(w && !w.melee);
  const isBaz = e.curWeapon === 'bazooka';
  const moloOut = !!(e.isPlayer && G.moloMode);     // molotov equipped to the hand
  if (u.molo) u.molo.visible = moloOut;
  u.gun.visible = ranged && !isBaz && !moloOut; u.gunTip.visible = ranged && !isBaz && !moloOut;
  if (!moloOut && ranged && !isBaz && u.gun.material && w.col != null) u.gun.material.color.setHex(w.col);   // colorful per-weapon body
  if (u.baz) u.baz.visible = isBaz && !moloOut;
  if (u.pan) u.pan.visible = !ranged && !moloOut;
  const hold = -1.2;   // right arm reaches forward (weapon itself is body-mounted & always forward)
  if (moving) {
    const s = Math.sin(e.walkPhase);
    u.legL.rotation.x = s * 0.7; u.legR.rotation.x = -s * 0.7;
    u.armL.rotation.x = -s * 0.55;
  } else {
    u.legL.rotation.x *= 0.7; u.legR.rotation.x *= 0.7; u.armL.rotation.x *= 0.7;
  }
  // right arm holds forward; pan adds a swing on attack; molotov winds back as you charge
  if (moloOut) u.armR.rotation.x = -1.05 - (G.moloCharge || 0) * 1.7;
  else if (e.swingT > 0) u.armR.rotation.x = hold + Math.sin((1 - e.swingT / 0.22) * Math.PI) * 1.1;
  else u.armR.rotation.x = hold;
  u.flash.visible = e.muzzleT > 0;
}
