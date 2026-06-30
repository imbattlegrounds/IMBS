'use strict';
/* ===========================================================
   MP — multiplayer presence + combat sync.
   Transport priority:
     1) RT  — real-time WebSocket (Railway/Node)  → smooth, no lag
     2) Net — PHP polling fallback (mp.php / Hostinger)
     3) single-player (offline / file://)
   Teams: your squad = GREEN (revivable friends), enemies = RED
   (shootable). Solo = everyone is an enemy. All fail-soft.
   =========================================================== */
function _mpAngLerp(a, b, t) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return a + d * t; }

const MP = {
  pid: null, room: null, baseRoom: null, on: false, pvp: false, count: 0,
  cap: 99, shard: 0, notice: '', failCount: 0,
  rt: false, myTeam: 0, teamSize: 1, _rtWait: 0,
  chatLog: [], lastChatId: 0, chatDirty: false,
  ghosts: new Map(), pollT: 0, _busy: false,

  ensurePid() {
    if (this.pid) return this.pid;
    let id = null; try { id = localStorage.getItem('gums_mppid'); } catch (e) { }
    if (!id) { id = 'g' + Math.floor(Math.random() * 1e9).toString(36) + Math.floor(Math.random() * 1e9).toString(36); try { localStorage.setItem('gums_mppid', id); } catch (e) { } }
    this.pid = id; return id;
  },

  start(room, pvp, cap, teamSize) {
    this.ensurePid();
    this.baseRoom = String(room || 'PUBLIC').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14) || 'PUBLIC';
    this.cap = cap || 99; this.shard = 0; this.room = this.baseRoom;
    this.pvp = !!pvp; this.notice = ''; this.failCount = 0;
    this.chatLog = []; this.lastChatId = 0; this.chatDirty = true;
    this.on = true; this.pollT = 0; this._rtWait = 0; this.clearGhosts();
    this.teamSize = Math.max(1, Math.min(4, teamSize || 1));
    this.myTeam = (G.player && G.player.team) || 1;
    // prefer real-time WebSocket; fall back to PHP polling if no socket server
    this.rt = (typeof RT !== 'undefined' && RT.available());
    if (this.rt) {
      // SOLO by default: join as host of YOUR OWN code. If you chose to join a friend's
      // code, switch to it (server hops you to their room + team).
      RT.join(this.pid, this.baseRoom, (G.pName || 'Player'), this.teamSize, this.pvp, this.cap, this.partyCode());
      if (this._joinedParty && this._joinedParty !== this.partyCode()) RT.setParty(this._joinedParty);
      return true;
    }
    if (typeof Net === 'undefined' || !Net.online) { this.on = false; return false; }   // no transport → single-player
    return true;
  },

  // your shareable squad code (persistent). Friends enter it to team up; nobody enters it → you stay SOLO.
  partyCode() {
    if (this._party) return this._party;
    let c = null; try { c = localStorage.getItem('imbg_party'); } catch (e) { }
    if (!c || !/^[A-Z0-9]{4,12}$/.test(c)) {
      const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c = '';
      for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)];
      try { localStorage.setItem('imbg_party', c); } catch (e) { }
    }
    this._party = c; return c;
  },
  // join a friend's squad code. Works in the lobby (applies now) AND the menu (applies on deploy).
  joinParty(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (!code || code === this.partyCode()) return false;
    this._joinedParty = code;
    if (typeof RT !== 'undefined' && RT.connected) RT.setParty(code);   // in a lobby → hop now
    return (typeof RT !== 'undefined' && RT.available());
  },

  stop() {
    if (this.on) {
      if (this.rt && typeof RT !== 'undefined') RT.leave();
      else if (this.pid && typeof Net !== 'undefined') Net.mpLeave(this.pid);
    }
    this.on = false; this.pvp = false; this.rt = false; this.room = null; this.count = 0; this.notice = ''; this.clearGhosts();
  },

  _shardRoom() { return (this.shard ? (this.baseRoom + this.shard) : this.baseRoom).slice(0, 16); },
  clearGhosts() {
    for (const g of this.ghosts.values()) { if (g.mesh && World.scene) World.scene.remove(g.mesh); }
    this.ghosts.clear();
  },
  myState() {
    const p = G.player; if (!p) return {};
    return { x: +(+p.x).toFixed(2), z: +(+p.z).toFixed(2), a: +(+(p.ang || 0)).toFixed(2),
      h: Math.max(0, Math.round(p.hp || 0)), m: Math.round(p.maxhp || 100),
      w: p.curWeapon || 'pan', d: p.downed ? 1 : 0, x2: p.dead ? 1 : 0, ph: p.phase || 'ground', s: G.state,
      f: (p.fireMark > 0 ? 1 : 0) };   // firing → revealed on others' maps
  },

  tick(dt) {
    if (!this.on) return;
    if (this.rt && typeof RT !== 'undefined') {
      if (RT.connected) { this._rtWait = 0; this._tickRT(dt); }
      else {
        this._rtWait += dt;
        if (this._rtWait > 3 && typeof Net !== 'undefined' && Net.online) { this.rt = false; this.notice = ''; }  // give up → PHP fallback
        else this.notice = '🔌 Connecting…';
      }
    } else if (typeof Net !== 'undefined' && Net.online) {
      this._tickPoll(dt);
    }
    this._interp(dt);
  },

  // ---- real-time transport ----
  _tickRT(dt) {
    this.pollT -= dt;
    if (this.pollT <= 0) { this.pollT = 0.066; RT.state(this.myState()); }   // push ~15Hz
    this.room = RT.room; this.count = RT.count; this.notice = RT.notice;
    this.myTeam = RT.myTeam || this.myTeam;
    this.applyRoster(RT.peerArray());
    if (RT.chat.length) { for (const c of RT.chat) this.chatLog.push(c); if (this.chatLog.length > 40) this.chatLog = this.chatLog.slice(-40); RT.chat.length = 0; this.chatDirty = true; }
    if (RT.revived) { RT.revived = false; if (G.player && G.player.downed && typeof reviveEntity === 'function') reviveEntity(G.player); }
    if (RT.hits.length) {
      if (G.player && !G.player.dead && typeof applyDamage === 'function') {
        for (const h of RT.hits) { const atk = { name: h.by || 'Enemy', team: -999, isPlayer: false }; applyDamage(G.player, h.head ? 9999 : (h.amt || 0), atk, 'pvp', !!h.head); if (G.player.dead) break; }
      }
      RT.hits.length = 0;
    }
  },

  // ---- PHP polling fallback ----
  _tickPoll(dt) {
    this.pollT -= dt;
    if (this.pollT <= 0 && !this._busy) {
      this.pollT = 0.33; this._busy = true;
      Net.mpState(this.pid, this.room, (G.pName || 'Player'), G.player ? (G.player.team || 0) : 0, this.myState(), this.lastChatId)
        .then(j => {
          this._busy = false;
          if (!j) { this.failCount++; if (this.failCount >= 3) this.notice = '🔴 Server busy · slow connection…'; return; }
          if (j && j.ok) {
            this.failCount = 0;
            if (j.chat && j.chat.length) { for (const m of j.chat) { if (m.id > this.lastChatId) { this.chatLog.push({ name: m.name, msg: m.msg }); this.lastChatId = m.id; } } if (this.chatLog.length > 40) this.chatLog = this.chatLog.slice(-40); this.chatDirty = true; }
            if (this.cap && (j.count || 0) > this.cap) { this.shard++; this.room = this._shardRoom(); this.clearGhosts(); this.notice = '⚠️ Room full — moving you to ' + this.room; return; }
            if (this.notice) this.notice = '';
            this.count = j.count || 0;
            this.applyRoster(j.players || []);
            if (j.revived && G.player && G.player.downed && typeof reviveEntity === 'function') reviveEntity(G.player);
            if (j.hits && j.hits.length && G.player && !G.player.dead && typeof applyDamage === 'function') {
              for (const h of j.hits) { const atk = { name: h.by || 'Enemy', team: -999, isPlayer: false }; applyDamage(G.player, h.head ? 9999 : (h.amt || 0), atk, 'pvp', !!h.head); if (G.player.dead) break; }
            }
          }
        })
        .catch(() => { this._busy = false; this.failCount++; if (this.failCount >= 3) this.notice = '🔴 Server busy · slow connection…'; });
    }
  },

  // ---- shared: interpolate ghosts toward their latest reported positions ----
  _interp(dt) {
    const k = Math.min(1, dt * 8);
    for (const [pid, g] of this.ghosts) {
      g.x += (g.tx - g.x) * k; g.z += (g.tz - g.z) * k;
      g.ang = _mpAngLerp(g.ang, g.tang, k);
      g.y += (((g.tdowned ? 0.35 : 0)) - g.y) * k;
      g.stale += dt;
      if (g.mesh) {
        g.mesh.visible = g.stale < 4 && !g.tdead;
        g.mesh.position.set(g.x, g.y, g.z);
        g.mesh.rotation.y = g.ang;
        g.mesh.rotation.x = g.tdowned ? Math.PI / 2 : 0;
        this._weaponLook(g);
      }
      if (g.stale > 8) { if (g.mesh && World.scene) World.scene.remove(g.mesh); this.ghosts.delete(pid); }
    }
  },

  _weaponLook(g) {
    const u = g.mesh && g.mesh.userData; if (!u || !u.gun) return;
    const wk = g.wpn || 'pan'; const w = (typeof WEAPONS !== 'undefined') ? WEAPONS[wk] : null;
    const ranged = !!(w && !w.melee); const isBaz = wk === 'bazooka';
    u.gun.visible = ranged && !isBaz; if (u.gunTip) u.gunTip.visible = u.gun.visible;
    if (u.gun.visible && u.gun.material && w.col != null) u.gun.material.color.setHex(w.col);
    if (u.baz) u.baz.visible = isBaz;
    if (u.pan) u.pan.visible = !ranged;
  },

  applyRoster(players) {
    for (const pl of players) {
      const st = pl.st || {};
      const team = pl.team || 0;
      // RT: friend = same team. Poll: friend = co-op room (not pvp).
      const friend = this.rt ? (!!team && !!this.myTeam && team === this.myTeam) : !this.pvp;
      let g = this.ghosts.get(pl.pid);
      if (!g) {
        const mesh = makeCharacter({});
        const col = friend ? 0x46e06a : 0xff5a5a;       // GREEN friend / RED enemy
        const mark = box(0.42, 0.42, 0.42, col);
        mark.material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthWrite: false });
        mark.position.set(0, (mesh.userData.headY || 2.2) + 1.05, 0); mark.rotation.set(0.6, Math.PI / 4, 0); mesh.add(mark);
        if (World.scene) World.scene.add(mesh);
        g = { pid: pl.pid, mesh, mark, x: st.x || 0, z: st.z || 0, y: 0, ang: st.a || 0, tx: st.x || 0, tz: st.z || 0, tang: st.a || 0, stale: 0, reviveProg: 0 };
        mesh.userData.mpGhost = g;
        this.ghosts.set(pl.pid, g);
      }
      g.team = team; g.friend = friend;
      if (g.mark && g.mark.material) g.mark.material.color.setHex(friend ? 0x46e06a : 0xff5a5a);
      if (typeof st.x === 'number') g.tx = st.x;
      if (typeof st.z === 'number') g.tz = st.z;
      if (typeof st.a === 'number') g.tang = st.a;
      g.tdowned = !!st.d; g.tdead = !!st.x2; g.name = pl.name; g.wpn = st.w || 'pan'; g.firing = !!st.f;
      g.hp = (typeof st.h === 'number') ? st.h : (g.hp || 100); g.maxhp = (typeof st.m === 'number') ? st.m : (g.maxhp || 100);
      g.stale = 0;
    }
  },

  // nearest DOWNED teammate avatar you could revive
  nearestDownedGhost(px, pz, range) {
    let best = null, bd = range * range;
    for (const g of this.ghosts.values()) {
      if (!g.tdowned || g.tdead || !g.friend) continue;
      const d = (g.x - px) * (g.x - px) + (g.z - pz) * (g.z - pz);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  },
  reviveGhost(g) {
    if (!this.on || !g || !g.pid) return;
    if (this.rt && typeof RT !== 'undefined') RT.revive(g.pid);
    else if (typeof Net !== 'undefined') Net.mpRevive(this.pid, g.pid, this.room);
  },
  sendChat(msg) {
    if (!this.on || !msg) return;
    if (this.rt && typeof RT !== 'undefined') RT.chatMsg(msg);
    else if (typeof Net !== 'undefined') Net.mpChat(this.pid, this.room, (G.pName || 'Player'), String(msg).slice(0, 160));
  },
  // ---- GLOBAL chat (cross-room, for recruiting real squadmates by code) ----
  globalChat() { return (typeof RT !== 'undefined') ? RT.gchat : []; },
  sendGlobal(msg) { if (typeof RT !== 'undefined') RT.gsend(msg); },
  shareCode() { if (typeof RT !== 'undefined') RT.gsend('🔗 Join my squad — room ' + (this.baseRoom || this.room || '') + ' · code ' + this.partyCode(), this.partyCode()); },
  // connect global chat early (menu/lobby) without joining a match room
  ensureGlobal(name) { if (typeof RT !== 'undefined' && RT.available()) RT.ensure(name || (G.pName || 'Player')); },
  // living teammate avatars for the HUD
  squadList() { const a = []; for (const g of this.ghosts.values()) if (!g.tdead && g.friend) a.push(g); return a; },
  // report a shot that hit another player
  hit(pid, amt, head) {
    if (!this.on || !pid) return;
    if (this.rt && typeof RT !== 'undefined') RT.hit(pid, amt, head);
    else if (this.pvp && typeof Net !== 'undefined') Net.mpHit(this.pid, pid, Math.round(amt), head ? 1 : 0, (G.pName || 'Player'), this.room);
  },
  // meshes the player's bullets can hit (enemies only — never teammates)
  shootMeshes(out) {
    if (!this.rt && !this.pvp) return out;                 // poll co-op: peers aren't targets
    for (const g of this.ghosts.values()) {
      if (!g.mesh || !g.mesh.visible || g.tdead || g.tdowned || g.friend) continue;
      out.push(g.mesh);
    }
    return out;
  },
};
function ghostOf(obj) { while (obj) { if (obj.userData && obj.userData.mpGhost) return obj.userData.mpGhost; obj = obj.parent; } return null; }
