'use strict';
/* ===========================================================
   NET — talks to api.php when deployed (Hostinger). If the API
   isn't reachable (opened via file:// / offline), Net.online stays
   false and the game uses its local logic. All calls fail-soft.
   =========================================================== */
const Net = {
  base: 'api.php',
  online: false,
  ready: false,
  launchMs: null,
  session: null,   // signed-session token (set after Phantom signMessage)
  _prov: null,     // Phantom provider reference (for signMessage at claim time)

  async _get(action) {
    try { const r = await fetch(this.base + '?action=' + action, { cache: 'no-store' }); if (!r.ok) return null; return await r.json(); }
    catch (e) { return null; }
  },
  async _post(action, body) {
    try {
      const r = await fetch(this.base + '?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      if (!r.ok) return null; return await r.json();
    } catch (e) { return null; }
  },

  async ping() {
    const j = await this._get('ping');
    this.online = !!(j && j.ok);
    this.ready = true;
    if (this.online && j.launchMs) this.launchMs = j.launchMs;
    return j;
  },
  profile(wallet, name) { return this._post('profile', { wallet, name }); },
  matchStart(wallet) { return this._post('matchstart', { wallet }); },
  matchResult(p) { return this._post('matchresult', p); },
  buy(wallet, itemId) { return this._post('buy', { wallet, itemId }); },
  equip(wallet, equipped) { return this._post('equip', { wallet, equipped }); },
  challenge(wallet) { return this._post('challenge', { wallet }); },
  auth(wallet, signature) { return this._post('auth', { wallet, signature }); },
  claim(wallet, dest) { return this._post('claim', { wallet, dest, session: this.session }); },
  lobby(id) { return this._post('lobby', { id }); },
  leaderboard() { return this._get('leaderboard'); },
  squadLeaderboard() { return this._get('squadboard'); },
  stats() { return this._get('stats'); },

  // ---- multiplayer rooms (mp.php) — co-op presence via polling ----
  mpBase: 'mp.php',
  async _mp(action, body) {
    try {
      const r = await fetch(this.mpBase + '?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), cache: 'no-store' });
      if (!r.ok) return null; return await r.json();
    } catch (e) { return null; }
  },
  mpState(pid, room, name, team, st, cs) { return this._mp('mpstate', { pid, room, name, team, st, cs }); },
  mpRevive(pid, target, room) { return this._mp('mprevive', { pid, target, room }); },
  mpHit(pid, target, amt, head, name, room) { return this._mp('mphit', { pid, target, amt, head, name, room }); },
  mpChat(pid, room, name, msg) { return this._mp('mpchat', { pid, room, name, msg }); },
  mpLeave(pid) { return this._mp('mpleave', { pid }); },
};
