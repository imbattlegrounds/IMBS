'use strict';
/* ===========================================================
   ZONE — shrinking "blue zone" (the gas / safe circle)
   =========================================================== */

const ZONE_PHASES = [
  { wait: 22, shrink: 30, ratio: 0.62, dps: 0.2 },
  { wait: 18, shrink: 26, ratio: 0.58, dps: 0.6 },
  { wait: 15, shrink: 22, ratio: 0.55, dps: 2 },
  { wait: 13, shrink: 18, ratio: 0.50, dps: 4 },
  { wait: 11, shrink: 16, ratio: 0.46, dps: 7 },
  { wait: 9,  shrink: 14, ratio: 0.42, dps: 11 },
  { wait: 8,  shrink: 12, ratio: 0.40, dps: 16 },
];

const Zone = {
  cx: 0, cz: 0, r: 360,
  ncx: 0, ncz: 0, nr: 0,
  phase: -1, sub: 'wait', timer: 0,
  shrinkDur: 1, waitDur: 1, curDps: 1,
  sr: 0, scx: 0, scz: 0,
  wall: null, ring: null,

  build(scene) {
    const wallGeo = new THREE.CylinderGeometry(1, 1, 40, 48, 1, true);
    const wallMat = new THREE.MeshBasicMaterial({ color: 0x4aa6ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    this.wall = new THREE.Mesh(wallGeo, wallMat);
    this.wall.position.y = 20;
    scene.add(this.wall);

    const ringGeo = new THREE.RingGeometry(0.98, 1.0, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.4;
    scene.add(this.ring);
  },

  init() {
    this.cx = 0; this.cz = 0; this.r = 360;
    this.phase = -1;
    this.advance();
    this.sync();
  },

  advance() {
    this.phase++;
    if (this.phase >= ZONE_PHASES.length) {
      // ☠ SUDDEN DEATH: after the last phase the circle keeps creeping to a POINT and the gas ramps lethal,
      // so a match ALWAYS ends by last-player/last-squad-standing — never a frozen stand-off.
      this.sub = 'final';
      this.sr = this.r; this.scx = this.cx; this.scz = this.cz;
      this.nr = 0.5; this.ncx = this.cx; this.ncz = this.cz;
      this.timer = 45; this.shrinkDur = 45; this.curDps = 30;
      if (this.ring) this.ring.visible = false;
      return;
    }
    const p = ZONE_PHASES[this.phase];
    this.nr = this.r * p.ratio;
    const maxOff = Math.max(0, this.r - this.nr);
    const a = rand(0, TAU), off = rand(0, maxOff);
    this.ncx = clamp(this.cx + Math.cos(a) * off, -CFG.HALF + this.nr * 0.3, CFG.HALF - this.nr * 0.3);
    this.ncz = clamp(this.cz + Math.sin(a) * off, -CFG.HALF + this.nr * 0.3, CFG.HALF - this.nr * 0.3);
    const sc = (typeof G !== 'undefined' && G.zoneScale) ? G.zoneScale : 1;   // per-room match length (longer rooms = slower zone)
    this.sub = 'wait'; this.timer = p.wait * sc; this.waitDur = p.wait * sc; this.shrinkDur = p.shrink * sc; this.curDps = p.dps;
  },

  update(dt) {
    if (this.sub === 'done') return;
    if (this.sub === 'final') {                       // ☠ sudden death: creep to a point, ramp gas 30 → 100 dps
      this.timer -= dt;
      const p = clamp(1 - this.timer / this.shrinkDur, 0, 1);
      this.r = lerp(this.sr, this.nr, p);
      this.curDps = 30 + 70 * p;
      if (this.timer <= 0) { this.r = this.nr; this.sub = 'done'; }
      this.sync();
      return;
    }
    this.timer -= dt;
    if (this.sub === 'wait') {
      if (this.timer <= 0) { this.sub = 'shrink'; this.timer = this.shrinkDur; this.sr = this.r; this.scx = this.cx; this.scz = this.cz; }
    } else if (this.sub === 'shrink') {
      const p = clamp(1 - this.timer / this.shrinkDur, 0, 1);
      this.r = lerp(this.sr, this.nr, p);
      this.cx = lerp(this.scx, this.ncx, p);
      this.cz = lerp(this.scz, this.ncz, p);
      if (this.timer <= 0) { this.r = this.nr; this.cx = this.ncx; this.cz = this.ncz; this.advance(); }
    }
    this.sync();
  },

  sync() {
    if (this.wall) { this.wall.scale.set(this.r, 1, this.r); this.wall.position.set(this.cx, 20, this.cz); }
    if (this.ring && this.sub !== 'done' && this.sub !== 'final') {
      this.ring.visible = true;
      this.ring.scale.set(this.nr, this.nr, 1);
      this.ring.position.set(this.ncx, 0.4, this.ncz);
    }
  },

  outside(x, z) { return dist2(x, z, this.cx, this.cz) > this.r * this.r; },

  statusText() {
    if (this.sub === 'final') return '☠ SUDDEN DEATH — close in!';
    if (this.sub === 'done') return 'FINAL ZONE';
    if (this.sub === 'wait') return 'Zone shrinks in ' + Math.ceil(this.timer) + 's';
    return 'ZONE CLOSING!';
  },
};
