'use strict';
/* ===========================================================
   WORLD — scene, lights, ground, procedural map, collisions
   =========================================================== */

const _tdir = new THREE.Vector3();
const _tup = new THREE.Vector3(0, 1, 0);

const World = {
  scene: null,
  renderer: null,
  camera: null,
  solids: [],     // meshes for raycasting (buildings, trees, rocks, ground)
  rects: [],      // AABB colliders {x,z,hw,hd}
  circles: [],    // {x,z,r}
  footprints: [], // big building/crate rects — used ONLY to keep tree/loot spawns clear
  destructibles: [],   // shootable doors & trees: {hp,kind,owner,rect|circle,x,z,dead,loot}
  lootGroup: null,
  tracerGroup: null,
  vehicles: [],

  initRenderer(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.resize();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 600);
  },

  resize() {
    const w = Math.max(1, (innerWidth * CFG.RENDER_SCALE) | 0);
    const h = Math.max(1, (innerHeight * CFG.RENDER_SCALE) | 0);
    this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
  },

  // free the PREVIOUS scene's GPU resources before building a new one (no VRAM leak across matches).
  // shared singletons (UNIT_BOX/UNIT_CYL geometries, MAT.*/TEX.* atlas) are kept.
  disposeScene(scene) {
    if (!scene) return;
    const keep = new Set([UNIT_BOX, UNIT_CYL]);
    for (const k in MAT) { const m = MAT[k]; keep.add(m); if (m && m.map) keep.add(m.map); }
    for (const k in TEX) keep.add(TEX[k]);
    scene.traverse(o => {
      if (o.geometry && !keep.has(o.geometry) && o.geometry.dispose) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || keep.has(m)) continue;
          if (m.map && !keep.has(m.map) && m.map.dispose) m.map.dispose();
          if (m.dispose) m.dispose();
        }
      }
    });
  },

  build() {
    if (this.scene) this.disposeScene(this.scene);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fd0e8);
    scene.fog = new THREE.Fog(0x9fd0e8, 70, CFG.VIEW);
    this.scene = scene;
    this.solids = [];   // reset so restarts don't accumulate colliders
    this.vehicles = [];

    // lights
    const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a6a3a, 1.0);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(60, 120, 40);
    scene.add(sun);

    // ground
    const size = CFG.HALF * 2;
    const gtex = TEX.grass.clone();
    gtex.needsUpdate = true;
    gtex.wrapS = gtex.wrapT = THREE.RepeatWrapping;
    gtex.repeat.set(size / 4, size / 4);
    gtex.magFilter = THREE.NearestFilter; gtex.minFilter = THREE.NearestFilter;
    const gmat = new THREE.MeshLambertMaterial({ map: gtex });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), gmat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    scene.add(ground);
    this.solids.push(ground);

    // border wall (visual + keeps things in)
    const bh = 6;
    const wallMat = MAT.stone;
    const mkWall = (w, d, x, z) => { const m = box(w, bh, d, 0, wallMat); m.position.set(x, bh / 2, z); scene.add(m); };
    mkWall(size, 2, 0, -CFG.HALF); mkWall(size, 2, 0, CFG.HALF);
    mkWall(2, size, -CFG.HALF, 0); mkWall(2, size, CFG.HALF, 0);

    this.lootGroup = new THREE.Group(); scene.add(this.lootGroup);
    this.tracerGroup = new THREE.Group(); scene.add(this.tracerGroup);

    this.generateMap();
  },

  generateMap() {
    this.rects = []; this.circles = []; this.footprints = []; this.destructibles = []; this.walk = [];
    const H = CFG.HALF - 10;

    // building clusters (towns) -> denser loot
    const townCount = 9;
    const towns = [];
    for (let t = 0; t < townCount; t++) {
      const tx = rand(-H + 25, H - 25), tz = rand(-H + 25, H - 25);
      towns.push({ x: tx, z: tz });
      const n = randInt(3, 6);
      for (let i = 0; i < n; i++) {
        const isTower = chance(0.4);                 // ~40% are 2-storey towers with a walkable roof + ramp
        const b = isTower ? makeTower() : makeBuilding();
        const u0 = b.userData;
        // find a spot that doesn't overlap another house (so doorways stay clear & enterable)
        let bx, bz, placed = false;
        for (let tryI = 0; tryI < 14; tryI++) {
          bx = tx + rand(-26, 26); bz = tz + rand(-26, 26);
          if (!this._overlapsFootprint(bx, bz, u0.hw + (isTower ? 5 : 3), u0.hd + 3)) { placed = true; break; }   // extra room for the ramp
        }
        if (!placed) continue;       // town too crowded here — skip this house
        b.position.set(bx, 0, bz);   // no rotation: door faces +z so colliders stay axis-aligned
        this.scene.add(b);
        this.solids.push(b);
        const u = b.userData;
        // wall colliders (hollow → you can walk inside through the doorway). Tower walls get a `top` so they stop blocking on the roof.
        for (const wl of u.walls) this.rects.push({ x: bx + wl.x, z: bz + wl.z, hw: wl.hw, hd: wl.hd, top: u.tower ? u.h : null });
        // walkable rooftop + ramp surfaces (towers only)
        if (u.tower && u.roof) {
          this.walk.push({ x: bx + u.roof.x, z: bz + u.roof.z, hw: u.roof.hw, hd: u.roof.hd, top: u.roof.top });
          if (u.ramp) this.walk.push({ x: bx + u.ramp.x, z: bz + u.ramp.z, hw: u.ramp.hw, hd: u.ramp.hd, ramp: true, axis: u.ramp.axis, dir: u.ramp.dir, loY: u.ramp.loY, hiY: u.ramp.hiY });
        }
        // destructible door (shoot it to break in)
        const dr = u.door;
        const drect = { x: bx + dr.x, z: bz + dr.z, hw: dr.hw, hd: dr.hd };
        this.rects.push(drect);
        const rec = { hp: dr.hp, kind: 'door', owner: dr.mesh, rect: drect, x: bx + dr.x, z: bz + dr.z, dead: false, loot: false };
        dr.mesh.userData.destructible = rec;
        this.destructibles.push(rec);
        // keep spawns off the building footprint (house:true so the mission can tell houses from crates)
        this.footprints.push({ x: bx, z: bz, hw: u.hw + 0.4, hd: u.hd + 0.4, house: true });
        // loot INSIDE (reward for breaking in) + a little around
        this.spawnLoot(bx + rand(-u.hw * 0.4, u.hw * 0.4), bz + rand(-u.hd * 0.4, u.hd * 0.4));
        if (chance(0.6)) this.spawnLoot(bx + rand(-u.hw * 0.4, u.hw * 0.4), bz + rand(-u.hd * 0.4, u.hd * 0.4));
        for (let k = 0; k < randInt(1, 3); k++) this.spawnLoot(bx + rand(-u.hw - 4, u.hw + 4), bz + rand(-u.hd - 4, u.hd + 4));
      }
      // crates in town
      for (let c = 0; c < randInt(2, 5); c++) {
        const cr = makeCrate();
        const cx = tx + rand(-26, 26), cz = tz + rand(-26, 26);
        cr.position.set(cx, 0, cz); this.scene.add(cr); this.solids.push(cr);
        this.rects.push({ x: cx, z: cz, hw: cr.userData.hw + 0.1, hd: cr.userData.hd + 0.1 });
        this.footprints.push({ x: cx, z: cz, hw: cr.userData.hw + 0.5, hd: cr.userData.hd + 0.5 });
      }
    }

    // MOUNTAINS — big climbable hills: walk up the ramp, go PRONE on the rocky summit for high ground
    const mtnCount = 5;
    for (let mi = 0; mi < mtnCount; mi++) {
      const m = makeMountain(); const u = m.userData;
      let mx, mz, placed = false;
      for (let tryI = 0; tryI < 22; tryI++) {
        mx = rand(-H + u.hw + 6, H - u.hw - 6); mz = rand(-H + u.hd + 12, H - u.hd - 6);
        if (!this._overlapsFootprint(mx, mz, u.hw + 12, u.hd + 12)) { placed = true; break; }
      }
      if (!placed) continue;
      m.position.set(mx, 0, mz); this.scene.add(m); this.solids.push(m);
      this.rects.push({ x: mx + u.body.x, z: mz + u.body.z, hw: u.body.hw, hd: u.body.hd, top: u.body.top });
      this.walk.push({ x: mx + u.summit.x, z: mz + u.summit.z, hw: u.summit.hw, hd: u.summit.hd, top: u.summit.top });
      this.walk.push({ x: mx + u.ramp.x, z: mz + u.ramp.z, hw: u.ramp.hw, hd: u.ramp.hd, ramp: true, axis: u.ramp.axis, dir: u.ramp.dir, loY: u.ramp.loY, hiY: u.ramp.hiY });
      this.footprints.push({ x: mx, z: mz, hw: u.hw + 1.5, hd: u.hd + 1.5 });
    }

    // trees — DESTRUCTIBLE: shoot them down to drop an item
    for (let i = 0; i < 210; i++) {
      const tx = rand(-H, H), tz = rand(-H, H);
      if (this._nearRect(tx, tz, 3)) continue;
      const tr = makeTree(); tr.position.set(tx, 0, tz);
      this.scene.add(tr); this.solids.push(tr);
      const circ = { x: tx, z: tz, r: tr.userData.r + 0.2 };
      this.circles.push(circ);
      const rec = { hp: 55, kind: 'tree', owner: tr, circle: circ, x: tx, z: tz, dead: false, loot: true };
      tr.userData.destructible = rec;
      this.destructibles.push(rec);
    }
    // rocks (solid cover, not destructible)
    for (let i = 0; i < 50; i++) {
      const tx = rand(-H, H), tz = rand(-H, H);
      if (this._nearRect(tx, tz, 3)) continue;
      const rk = makeRock(); rk.position.set(tx, 0, tz);
      this.scene.add(rk); this.solids.push(rk);
      this.circles.push({ x: tx, z: tz, r: rk.userData.r + 0.2 });
    }
    // scattered loot — a bit more for bigger lobbies
    const scatter = 70 + Math.round(((G.maxSlots || 40) - 20) * 0.5);
    for (let i = 0; i < scatter; i++) {
      this.spawnLoot(rand(-H, H), rand(-H, H));
    }

    // ---- decoration: roads, ponds, bushes, lamps ----
    for (const t of towns) this._road(0, 0, t.x, t.z);
    for (let i = 0; i < 5; i++) this._pond(rand(-H, H), rand(-H, H));
    for (let i = 0; i < 70; i++) {
      const x = rand(-H, H), z = rand(-H, H);
      if (this._nearRect(x, z, 2)) continue;
      const b = makeBush(); b.position.set(x, 0, z); this.scene.add(b);
    }
    for (const t of towns) for (let k = 0; k < 3; k++) {
      const lp = makeLamp(); lp.position.set(t.x + rand(-26, 26), 0, t.z + rand(-26, 26)); this.scene.add(lp);
    }

    // ---- vehicles ----
    this.spawnVehicles(towns, H);
  },

  _road(ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az);
    const r = box(5, 0.06, len, 0x4a4a44);
    r.position.set((ax + bx) / 2, 0.03, (az + bz) / 2);
    r.rotation.y = Math.atan2(bx - ax, bz - az);
    this.scene.add(r);
  },
  _pond(x, z) {
    const s = rand(9, 17);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(s, s), MAT.water);
    w.rotation.x = -Math.PI / 2; w.position.set(x, 0.05, z);
    this.scene.add(w);
  },
  spawnVehicles(towns, H) {
    for (let i = 0; i < 6; i++) {
      const near = choice(towns);
      const x = clamp(near.x + rand(-28, 28), -H, H), z = clamp(near.z + rand(-28, 28), -H, H);
      const mesh = chance(0.55) ? makeCar() : makeMotor();
      const ang = rand(0, TAU);
      mesh.position.set(x, 0, z); mesh.rotation.y = ang;
      this.scene.add(mesh);
      this.vehicles.push({ mesh, x, z, ang, type: mesh.userData.type, maxSpeed: mesh.userData.maxSpeed, r: mesh.userData.r, seatY: mesh.userData.seatY, speed: 0 });
    }
  },

  spawnLoot(x, z) {
    const pick = weighted(G.lootTable || LOOT_TABLE);
    const item = { type: pick.type, key: pick.key, x, z, bob: rand(0, TAU), taken: false };
    if (pick.type === 'ammo') item.amount = randInt(15, 40);
    if (pick.type === 'armor') item.level = weighted([{ w: 5, v: 1 }, { w: 3, v: 2 }, { w: 1.5, v: 3 }]).v;
    if (pick.type === 'helmet') item.level = weighted([{ w: 5, v: 1 }, { w: 3, v: 2 }, { w: 1.5, v: 3 }]).v;
    if (pick.type === 'backpack') item.level = weighted([{ w: 5, v: 1 }, { w: 3, v: 2 }, { w: 1.2, v: 3 }]).v;
    if (pick.type === 'heal') item.heal = chance(0.5) ? 'medkit' : 'bandage';
    const mesh = makeLoot(pick.type, pick.key);
    mesh.position.set(x, 0, z);
    addLootBeam(mesh, item);
    item.mesh = mesh;
    this.lootGroup.add(mesh);
    G.loot.push(item);
  },

  _nearRect(x, z, pad) {
    for (const r of this.footprints) {
      if (x > r.x - r.hw - pad && x < r.x + r.hw + pad && z > r.z - r.hd - pad && z < r.z + r.hd + pad) return true;
    }
    return false;
  },
  // AABB overlap of a candidate box against existing building/crate footprints
  _overlapsFootprint(x, z, hw, hd) {
    for (const r of this.footprints) {
      if (Math.abs(x - r.x) < hw + r.hw && Math.abs(z - r.z) < hd + r.hd) return true;
    }
    return false;
  },

  // bullet/rocket hits a destructible (door / tree). Returns true if one was hit.
  hitDestructible(obj, dmg) {
    let o = obj, rec = null, owner = null;
    while (o) { if (o.userData && o.userData.destructible) { rec = o.userData.destructible; owner = o; break; } o = o.parent; }
    if (!rec || rec.dead) return false;
    rec.hp -= dmg;
    if (rec.hp <= 0) this.killDestructible(rec, owner);
    return true;
  },
  killDestructible(rec, owner) {
    if (rec.dead) return;
    rec.dead = true;
    owner = owner || rec.owner;
    if (rec.rect) { const i = this.rects.indexOf(rec.rect); if (i >= 0) this.rects.splice(i, 1); }
    if (rec.circle) { const i = this.circles.indexOf(rec.circle); if (i >= 0) this.circles.splice(i, 1); }
    if (rec.kind === 'tree') { const si = this.solids.indexOf(owner); if (si >= 0) this.solids.splice(si, 1); }
    if (owner) { if (owner.parent) owner.parent.remove(owner); else if (this.scene) this.scene.remove(owner); }
    this.explosion(rec.x, 1.0, rec.z, rec.kind === 'tree' ? 2.2 : 1.8);   // debris puff
    if (typeof Sound !== 'undefined' && Sound.fire) Sound.fire();
    if (rec.kind === 'tree' && typeof missionEvent === 'function') missionEvent('tree', 1);
    if (rec.loot) this.spawnLoot(rec.x, rec.z);   // trees drop an item
  },

  // collide a circle entity (x,z,r) against world; returns resolved {x,z}
  collide(x, z, r, y) {
    y = y || 0;
    for (const c of this.circles) {
      const dx = x - c.x, dz = z - c.z;
      const d = Math.hypot(dx, dz), min = r + c.r;
      if (d < min && d > 0.0001) { const o = (min - d); x += dx / d * o; z += dz / d * o; }
    }
    for (const rc of this.rects) {
      if (rc.top != null && y >= rc.top - 0.45) continue;   // standing on the roof — walls don't block up here
      const cx = clamp(x, rc.x - rc.hw, rc.x + rc.hw);
      const cz = clamp(z, rc.z - rc.hd, rc.z + rc.hd);
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 0.0001) { const d = Math.sqrt(d2), o = r - d; x += dx / d * o; z += dz / d * o; }
        else {
          // center inside -> push out on nearest axis
          const left = Math.abs(x - (rc.x - rc.hw)), right = Math.abs((rc.x + rc.hw) - x);
          const up = Math.abs(z - (rc.z - rc.hd)), down = Math.abs((rc.z + rc.hd) - z);
          const m = Math.min(left, right, up, down);
          if (m === left) x = rc.x - rc.hw - r; else if (m === right) x = rc.x + rc.hw + r;
          else if (m === up) z = rc.z - rc.hd - r; else z = rc.z + rc.hd + r;
        }
      }
    }
    const lim = CFG.HALF - 1.5;
    x = clamp(x, -lim, lim); z = clamp(z, -lim, lim);
    return { x, z };
  },

  // height of the walkable surface under (x,z): rooftops (flat platforms) + ramps. 0 = ground.
  // curY lets you only step UP onto a surface you can reach (so you don't teleport onto high roofs).
  groundY(x, z, curY) {
    let gy = 0;
    const surfaces = this.walk || [];
    for (const s of surfaces) {
      if (x < s.x - s.hw || x > s.x + s.hw || z < s.z - s.hd || z > s.z + s.hd) continue;   // outside footprint
      let top;
      if (s.ramp) {
        const p = s.axis === 'x' ? (x - (s.x - s.hw)) / (s.hw * 2) : (z - (s.z - s.hd)) / (s.hd * 2);
        const pr = s.dir < 0 ? 1 - p : p;
        top = s.loY + clamp(pr, 0, 1) * (s.hiY - s.loY);
      } else top = s.top;
      // only count a surface you could be standing on / step up to (within reach of your current height)
      if (top <= (curY || 0) + 1.2 && top > gy) gy = top;
    }
    return gy;
  },

  // valid spawn point not inside an obstacle
  randomSpawn() {
    for (let i = 0; i < 60; i++) {
      const x = rand(-CFG.HALF + 14, CFG.HALF - 14), z = rand(-CFG.HALF + 14, CFG.HALF - 14);
      if (this._nearRect(x, z, 2)) continue;   // don't spawn inside / right next to a house
      const p = this.collide(x, z, CFG.PLAYER_R);
      if (dist2(p.x, p.z, x, z) < 0.01) return { x, z };
    }
    return { x: 0, z: 0 };
  },

  // thick glowing tracer BEAM from a->b + a muzzle-flash burst at a
  tracer(ax, ay, az, bx, by, bz, col) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    _tdir.set(dx / len, dy / len, dz / len);
    const beam = new THREE.Mesh(UNIT_CYL, new THREE.MeshBasicMaterial({ color: col || 0xfff2a0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.scale.set(0.11, len, 0.11);
    beam.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    beam.quaternion.setFromUnitVectors(_tup, _tdir);
    beam.userData = { life: 0.085, max: 0.085, kind: 'beam', baseR: 0.11 };
    this.tracerGroup.add(beam);
    // muzzle burst
    const burst = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    burst.scale.set(0.9, 0.9, 0.9);
    burst.position.set(ax, ay, az);
    burst.userData = { life: 0.07, max: 0.07, kind: 'burst' };
    this.tracerGroup.add(burst);
  },

  // voxel explosion: bright cube flash + expanding smoke cube
  explosion(x, y, z, r) {
    const core = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.position.set(x, y + 0.6, z); core.userData = { life: 0.4, max: 0.4, kind: 'boom', r: r };
    this.tracerGroup.add(core);
    const smoke = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0x33302a, transparent: true, opacity: 0.7, depthWrite: false }));
    smoke.position.set(x, y + 0.9, z); smoke.userData = { life: 0.8, max: 0.8, kind: 'smoke', r: r };
    this.tracerGroup.add(smoke);
    for (let i = 0; i < 6; i++) {
      const deb = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
      const a = Math.random() * TAU, sp = 0.6 + Math.random();
      deb.position.set(x, y + 0.6, z); deb.scale.set(0.4, 0.4, 0.4);
      deb.userData = { life: 0.5, max: 0.5, kind: 'deb', vx: Math.cos(a) * sp * r * 0.4, vz: Math.sin(a) * sp * r * 0.4, vy: 2 + Math.random() * 3 };
      this.tracerGroup.add(deb);
    }
  },

  // small bullet-impact puff (wall / tree / ground): a flash + a few flying sparks
  impact(x, y, z, col) {
    col = col || 0xffd27a;
    const flash = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.position.set(x, y, z); flash.scale.set(0.32, 0.32, 0.32);
    flash.userData = { life: 0.13, max: 0.13, kind: 'burst' };
    this.tracerGroup.add(flash);
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU, sp = 1.1 + Math.random() * 1.6;
      const s = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.position.set(x, y, z); s.scale.set(0.15, 0.15, 0.15);
      s.userData = { life: 0.26, max: 0.26, kind: 'deb', vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 1.2 + Math.random() * 2 };
      this.tracerGroup.add(s);
    }
  },

  updateTracers(dt) {
    const g = this.tracerGroup;
    for (let i = g.children.length - 1; i >= 0; i--) {
      const t = g.children[i], u = t.userData;
      u.life -= dt;
      const f = Math.max(0, u.life / u.max);
      t.material.opacity = (u.kind === 'smoke') ? f * 0.7 : f;
      if (u.kind === 'burst') { const s = 0.4 + (1 - f) * 1.4; t.scale.set(s, s, s); }
      else if (u.kind === 'boom') { const s = 0.6 + (1 - f) * u.r * 2.0; t.scale.set(s, s, s); }
      else if (u.kind === 'smoke') { const s = 1 + (1 - f) * u.r * 1.6; t.scale.set(s, s, s); t.position.y += dt * 2.5; }
      else if (u.kind === 'deb') { t.position.x += u.vx * dt; t.position.z += u.vz * dt; t.position.y += u.vy * dt; u.vy -= 9 * dt; }
      else { const r = u.baseR * (0.5 + f * 0.5); t.scale.x = r; t.scale.z = r; }
      if (u.life <= 0) { g.remove(t); t.material.dispose(); }
    }
  },
};
