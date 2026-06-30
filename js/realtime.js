'use strict';
/* ===========================================================
   RT — real-time multiplayer over WebSocket (talks to /ws on the
   Node/Railway server). This is the "no-lag" transport: state is
   pushed both ways instead of polled. Fail-soft: on file:// or when
   the socket can't connect, RT.connected stays false and MP falls
   back to PHP polling (or single-player).
   =========================================================== */
const RT = {
  ws: null, connected: false,
  pid: null, baseRoom: null, room: null, name: '', team: 0, myTeam: 0, teamSize: 1, pvp: true, cap: 16,
  peers: new Map(),                 // pid -> { pid, name, team, st }
  chat: [], hits: [], revived: false, count: 0, notice: '',
  gchat: [], gname: '',             // GLOBAL chat (cross-room, for sharing squad codes)
  roomCounts: {},                   // real players per base room (for honest menu cards)
  _wantJoin: null, _wantConnect: false, _retry: 0, _retryTimer: 0,

  available() { try { return location.protocol === 'http:' || location.protocol === 'https:'; } catch (e) { return false; } },
  _url() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; },

  connect() {
    if (!this.available()) return false;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return true;
    try { this.ws = new WebSocket(this._url()); } catch (e) { this.ws = null; return false; }
    this.ws.onopen = () => { this.connected = true; this._retry = 0; if (this._wantJoin) this._send(this._wantJoin); this._send({ t: 'ghist', name: this.gname || this.name }); };
    this.ws.onclose = () => {
      this.connected = false; this.ws = null;
      if (this._wantJoin || this._wantConnect) { this._retry++; clearTimeout(this._retryTimer); this._retryTimer = setTimeout(() => this.connect(), Math.min(4000, 400 * this._retry)); }
    };
    this.ws.onerror = () => { try { this.ws.close(); } catch (e) { } };
    this.ws.onmessage = (ev) => this._onMsg(ev.data);
    return true;
  },

  join(pid, room, name, team, pvp, cap, party) {
    this.pid = pid;
    this.baseRoom = room; this.room = room;
    this.name = name || 'Player'; this.team = team || 1; this.teamSize = team || 1;
    this.pvp = (pvp === undefined) ? true : !!pvp; this.cap = cap || 16;
    this.party = party || '';
    this.peers.clear(); this.chat.length = 0; this.hits.length = 0; this.revived = false;
    this.count = 0; this.notice = ''; this.myTeam = 0;
    // NOTE: server `team` field = TEAM SIZE (1 solo / 2 duo / 4 squad); `party` = squad code (solo if empty)
    this._wantJoin = { t: 'join', pid, room, name: this.name, team: this.teamSize, pvp: this.pvp, cap: this.cap, party: this.party };
    if (!this.connect()) return false;
    this._send(this._wantJoin);
    return true;
  },

  // join a friend's squad code (or leave a code empty to go solo)
  setParty(code) {
    this.party = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (this._wantJoin) this._wantJoin.party = this.party;
    this._send({ t: 'party', party: this.party });
  },

  leave() {
    this._send({ t: 'leave' }); this._wantJoin = null; this.peers.clear();
    clearTimeout(this._retryTimer);
    try { if (this.ws) this.ws.close(); } catch (e) { }
    this.ws = null; this.connected = false; this.myTeam = 0;
  },

  // GLOBAL chat: connect (even before joining a room) so codes can be shared/seen in the lobby & menu
  ensure(name) { if (name) this.gname = name; this._wantConnect = true; if (this.connected) this._send({ t: 'ghist', name: this.gname }); else this.connect(); },
  gsend(msg, code) { this._send({ t: 'gchat', msg: String(msg).slice(0, 160), code: code || '', name: this.gname || this.name }); },

  state(st, name, team) { this._send({ t: 'state', st }); },
  hit(target, amt, head) { this._send({ t: 'hit', target, amt: Math.round(amt), head: head ? 1 : 0 }); },
  revive(target) { this._send({ t: 'revive', target }); },
  chatMsg(msg) { this._send({ t: 'chat', msg: String(msg).slice(0, 160) }); },
  peerArray() { return Array.from(this.peers.values()); },

  _send(o) { try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); } catch (e) { } },

  _onMsg(data) {
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (m.t === 'joined') {
      this.room = m.room; this.myTeam = m.team || 0;
      if (m.room && m.room !== this.baseRoom) this.notice = '⚠️ Room full — moved to ' + m.room;
    } else if (m.t === 'roster') {
      this.peers.clear();
      if (m.players) for (const pl of m.players) this.peers.set(pl.pid, pl);
      this.count = m.count || 0;
      if (m.team) this.myTeam = m.team;
    } else if (m.t === 'chat') {
      this.chat.push({ name: m.name, msg: m.msg }); if (this.chat.length > 40) this.chat = this.chat.slice(-40);
    } else if (m.t === 'hit') {
      this.hits.push({ by: m.by, amt: m.amt, head: m.head });
    } else if (m.t === 'revive') {
      this.revived = true;
    } else if (m.t === 'gchat') {
      this.gchat.push({ id: m.id, name: m.name, msg: m.msg, code: m.code }); if (this.gchat.length > 60) this.gchat = this.gchat.slice(-60);
    } else if (m.t === 'ghist') {
      this.gchat = (m.list || []).map((e) => ({ id: e.id, name: e.name, msg: e.msg, code: e.code }));
    } else if (m.t === 'rooms') {
      this.roomCounts = m.counts || {};
    }
  },
};
