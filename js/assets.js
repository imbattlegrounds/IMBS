'use strict';
/* ===========================================================
   ASSETS — procedural voxel textures + blocky model builders
   (no external files; everything drawn in-code -> works offline)
   =========================================================== */

const TEX = {};
const MAT = {};

function _mkTex(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const x = c.getContext('2d');
  draw(x);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function _noise(x, base, spots) {
  x.fillStyle = base; x.fillRect(0, 0, 16, 16);
  for (const s of spots) {
    x.fillStyle = s.c;
    for (let k = 0; k < s.n; k++) x.fillRect((Math.random() * 16) | 0, (Math.random() * 16) | 0, 1, 1);
  }
}

function buildAssets() {
  TEX.grass = _mkTex(x => _noise(x, '#5aa84b', [{ c: '#4f9a41', n: 60 }, { c: '#6cbf5a', n: 40 }, { c: '#3f8035', n: 20 }]));
  TEX.dirt  = _mkTex(x => _noise(x, '#8a5a35', [{ c: '#7a4d2c', n: 60 }, { c: '#9a6a45', n: 30 }]));
  TEX.stone = _mkTex(x => _noise(x, '#8d9298', [{ c: '#7d8288', n: 70 }, { c: '#9da2a8', n: 30 }, { c: '#6d7278', n: 14 }]));
  TEX.wood  = _mkTex(x => { _noise(x, '#9c6b3f', [{ c: '#8a5d35', n: 40 }]); x.fillStyle = '#7a4f2c'; for (let i = 0; i < 16; i += 5) x.fillRect(i, 0, 1, 16); });
  TEX.plank = _mkTex(x => { _noise(x, '#b07a45', [{ c: '#9c6b3f', n: 30 }]); x.fillStyle = '#7a4f2c'; for (let i = 0; i < 16; i += 4) x.fillRect(0, i, 16, 1); });
  TEX.leaf  = _mkTex(x => _noise(x, '#2f7d34', [{ c: '#27692c', n: 80 }, { c: '#3a9440', n: 36 }]));
  TEX.roof  = _mkTex(x => { _noise(x, '#b03a2e', [{ c: '#9c322a', n: 40 }]); x.fillStyle = '#8a2c24'; for (let i = 0; i < 16; i += 4) x.fillRect(0, i, 16, 1); });
  TEX.water = _mkTex(x => _noise(x, '#2e86c1', [{ c: '#2876ac', n: 50 }, { c: '#3a96d1', n: 30 }]));

  MAT.grass = new THREE.MeshLambertMaterial({ map: TEX.grass });
  MAT.dirt  = new THREE.MeshLambertMaterial({ map: TEX.dirt });
  MAT.stone = new THREE.MeshLambertMaterial({ map: TEX.stone });
  MAT.wood  = new THREE.MeshLambertMaterial({ map: TEX.wood });
  MAT.plank = new THREE.MeshLambertMaterial({ map: TEX.plank });
  MAT.leaf  = new THREE.MeshLambertMaterial({ map: TEX.leaf });
  MAT.roof  = new THREE.MeshLambertMaterial({ map: TEX.roof });
  MAT.water = new THREE.MeshLambertMaterial({ map: TEX.water, transparent: true, opacity: 0.85 });
}

// reusable unit box
const _BOX = () => new THREE.BoxGeometry(1, 1, 1);
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 6);

function box(w, h, d, color, mat) {
  const m = mat ? mat : new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(UNIT_BOX, m);
  mesh.scale.set(w, h, d);
  return mesh;
}

/* ---------- blocky Minecraft/Roblox-style character ---------- */
function makeCharacter(opt) {
  opt = opt || {};
  const type = opt.type || 'human';
  let shirt = opt.shirt != null ? opt.shirt : choice(SHIRT_COLS);
  let pants = opt.pants != null ? opt.pants : choice(PANTS_COLS);
  let skin  = opt.skin  != null ? opt.skin  : choice(SKIN_COLS);
  const hair = opt.hair != null ? opt.hair : choice(HAIR_COLS);
  if (type === 'alien') skin = 0x7fd66a;
  if (type === 'animal' && opt.skin == null) skin = 0xd9923f;

  const g = new THREE.Group();
  const headY = 2.18;
  const headS = type === 'alien' ? 0.88 : 0.72;

  const torso = box(0.78, 0.95, 0.42, shirt); torso.position.y = 1.32; g.add(torso);
  const head = box(headS, headS, headS, skin); head.position.y = headY; g.add(head);

  const eyeS = type === 'alien' ? 0.22 : 0.12;
  const ez = headS / 2 + 0.02;
  const eyeCol = type === 'alien' ? 0x0a0a14 : 0x222222;
  const eyeL = box(eyeS, eyeS, 0.04, eyeCol); eyeL.position.set(-headS * 0.22, headY + 0.03, ez); g.add(eyeL);
  const eyeR = box(eyeS, eyeS, 0.04, eyeCol); eyeR.position.set(headS * 0.22, headY + 0.03, ez); g.add(eyeR);

  if (type === 'human') {
    const cap = box(headS + 0.06, 0.2, headS + 0.06, hair); cap.position.y = headY + headS / 2 - 0.04; g.add(cap);
  } else if (type === 'alien') {
    const sL = box(0.06, 0.4, 0.06, skin); sL.position.set(-0.2, headY + headS / 2 + 0.2, 0); g.add(sL);
    const sR = box(0.06, 0.4, 0.06, skin); sR.position.set(0.2, headY + headS / 2 + 0.2, 0); g.add(sR);
    const kL = box(0.15, 0.15, 0.15, 0xff5db0); kL.position.set(-0.2, headY + headS / 2 + 0.42, 0); g.add(kL);
    const kR = box(0.15, 0.15, 0.15, 0xff5db0); kR.position.set(0.2, headY + headS / 2 + 0.42, 0); g.add(kR);
  } else if (type === 'animal') {
    const eL = box(0.18, 0.28, 0.12, skin); eL.position.set(-0.22, headY + headS / 2 + 0.1, 0); g.add(eL);
    const eR = box(0.18, 0.28, 0.12, skin); eR.position.set(0.22, headY + headS / 2 + 0.1, 0); g.add(eR);
    const snout = box(0.26, 0.2, 0.18, 0xffe6c4); snout.position.set(0, headY - 0.12, headS / 2 + 0.08); g.add(snout);
    const nose = box(0.1, 0.1, 0.06, 0x222222); nose.position.set(0, headY - 0.05, headS / 2 + 0.18); g.add(nose);
    const tail = box(0.14, 0.14, 0.55, skin); tail.position.set(0, 1.05, -0.36); tail.rotation.x = 0.7; g.add(tail);
  }

  const legL = new THREE.Group(); legL.position.set(-0.2, 0.88, 0);
  const legLm = box(0.34, 0.9, 0.34, pants); legLm.position.y = -0.45; legL.add(legLm); g.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.2, 0.88, 0);
  const legRm = box(0.34, 0.9, 0.34, pants); legRm.position.y = -0.45; legR.add(legRm); g.add(legR);

  const armCol = (type === 'human') ? shirt : skin;
  const armL = new THREE.Group(); armL.position.set(-0.56, 1.78, 0);
  const armLm = box(0.26, 0.82, 0.3, armCol); armLm.position.y = -0.4; armL.add(armLm); g.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.56, 1.78, 0);
  const armRm = box(0.26, 0.82, 0.3, armCol); armRm.position.y = -0.4; armR.add(armRm); g.add(armR);

  // molotov held in the right hand (shown only when in throw mode) — rides on the arm so it winds up
  const molo = new THREE.Group();
  const moloBottle = box(0.22, 0.36, 0.22, 0x3a7a3a); molo.add(moloBottle);
  const moloNeck = box(0.1, 0.12, 0.1, 0x2e5e2e); moloNeck.position.y = 0.22; molo.add(moloNeck);
  const moloFlame = box(0.15, 0.22, 0.15, 0xff7a2a);
  moloFlame.material = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  moloFlame.position.y = 0.36; molo.add(moloFlame);
  molo.position.set(0, -0.92, 0.18); molo.visible = false; armR.add(molo);

  // Weapon mounted to the BODY (not the arm) so it always points FORWARD (+Z), held at the right hand in front.
  const HX = 0.42, HY = 1.36, HZ = 0.62;
  const gun = box(0.2, 0.22, 1.0, 0x2b2b30); gun.position.set(HX, HY, HZ + 0.2);
  const gunTip = box(0.12, 0.12, 0.22, 0x111114); gunTip.position.set(HX, HY, HZ + 0.78);
  gun.visible = false; gunTip.visible = false; g.add(gun); g.add(gunTip);

  // pan (melee) — visible by default (everyone starts with a pan), also forward
  const pan = new THREE.Group();
  const panH = box(0.1, 0.1, 0.5, 0x2a2a2a); panH.position.set(HX, HY - 0.04, HZ - 0.08);
  const panP = box(0.46, 0.13, 0.46, 0x161616); panP.position.set(HX, HY - 0.04, HZ + 0.28);
  pan.add(panH); pan.add(panP); g.add(pan);

  const flash = box(0.6, 0.6, 0.6, 0xfff0a0); flash.position.set(HX, HY, HZ + 1.05); flash.visible = false; g.add(flash);

  // bazooka — carried on the right shoulder, points forward (shown only when equipped)
  const baz = new THREE.Group();
  const tube = box(0.32, 0.32, 1.8, 0x55642b); tube.position.set(0, 0, 0.35);
  const mouth = box(0.46, 0.46, 0.26, 0x2c3416); mouth.position.set(0, 0, 1.28);
  const back = box(0.36, 0.36, 0.22, 0x2c3416); back.position.set(0, 0, -0.6);
  const grip = box(0.12, 0.3, 0.16, 0x222222); grip.position.set(0, -0.28, 0.1);
  baz.add(tube); baz.add(mouth); baz.add(back); baz.add(grip);
  baz.position.set(0.52, 1.86, 0); baz.visible = false; g.add(baz);

  g.userData = { legL, legR, armL, armR, gun, gunTip, pan, baz, molo, flash, head, type, headY, headS, helmet: null };
  g.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
  return g;
}

function setArmed(charGroup, armed) {
  const u = charGroup.userData;
  u.gun.visible = !!armed; u.gunTip.visible = !!armed;
  if (u.pan) u.pan.visible = !armed;
  u.armR.rotation.x = -1.35;
}

/* ---------- props ---------- */
function makeTree() {
  const g = new THREE.Group();
  const h = rand(2.6, 4.2);
  const trunk = box(0.55, h, 0.55, 0, MAT.wood); trunk.position.y = h / 2; g.add(trunk);
  const s1 = rand(2.0, 2.8);
  const l1 = box(s1, s1, s1, 0, MAT.leaf); l1.position.y = h + 0.4; g.add(l1);
  const l2 = box(s1 * 0.7, s1 * 0.7, s1 * 0.7, 0, MAT.leaf); l2.position.y = h + s1 * 0.7; g.add(l2);
  g.userData = { r: 0.55 };
  return g;
}

function makeRock() {
  const w = rand(1.2, 2.6), h = rand(0.8, 1.8);
  const r = box(w, h, w * rand(0.8, 1.2), 0, MAT.stone);
  r.position.y = h / 2;
  r.userData = { r: w * 0.55 };
  return r;
}

// HOLLOW, enterable building: 4 walls (front split around a doorway) + roof + a
// destructible DOOR. Door faces +z. userData exposes wall colliders + door info.
function makeBuilding() {
  const g = new THREE.Group();
  const w = rand(8, 15), d = rand(8, 15), h = rand(4.6, 7.2);
  const t = 0.6;                                  // wall thickness
  const dw = 2.8;                                 // doorway width
  const doorH = Math.min(h - 0.4, 3.2);
  const segW = (w - dw) / 2;                      // each front segment beside the door
  const wallMat = chance(0.5) ? MAT.plank : MAT.stone;
  const mk = (ww, dd, x, z) => { const m = box(ww, h, dd, 0, wallMat); m.position.set(x, h / 2, z); g.add(m); return m; };
  mk(w, t, 0, -d / 2 + t / 2);                    // back
  mk(t, d, -w / 2 + t / 2, 0);                    // left
  mk(t, d, w / 2 - t / 2, 0);                     // right
  mk(segW, t, -(dw / 2 + segW / 2), d / 2 - t / 2);  // front-left
  mk(segW, t, (dw / 2 + segW / 2), d / 2 - t / 2);   // front-right
  if (h > doorH + 0.2) { const lin = box(dw, h - doorH, t, 0, wallMat); lin.position.set(0, (doorH + h) / 2, d / 2 - t / 2); g.add(lin); }  // lintel (no collider)
  const roof = box(w + 0.8, 0.8, d + 0.8, 0, MAT.roof); roof.position.y = h + 0.3; g.add(roof);

  // destructible door filling the doorway
  const door = box(dw - 0.1, doorH, t, 0x6b4a2a); door.position.set(0, doorH / 2, d / 2 - t / 2);
  const handle = box(0.12, 0.12, 0.1, 0xd9c27a); handle.position.set(dw * 0.3, doorH * 0.5, d / 2 - t / 2 + 0.1); door.add(handle);
  g.add(door);

  const walls = [
    { x: 0, z: -d / 2 + t / 2, hw: w / 2, hd: t / 2 },
    { x: -w / 2 + t / 2, z: 0, hw: t / 2, hd: d / 2 },
    { x: w / 2 - t / 2, z: 0, hw: t / 2, hd: d / 2 },
    { x: -(dw / 2 + segW / 2), z: d / 2 - t / 2, hw: segW / 2, hd: t / 2 },
    { x: (dw / 2 + segW / 2), z: d / 2 - t / 2, hw: segW / 2, hd: t / 2 },
  ];
  g.userData = { hw: w / 2, hd: d / 2, walls, door: { mesh: door, x: 0, z: d / 2 - t / 2, hw: dw / 2, hd: t / 2, hp: 120 } };
  return g;
}

// 2-storey building with a WALKABLE rooftop reached by an external ramp (stairs area)
function makeTower() {
  const g = new THREE.Group();
  const w = rand(9, 13), d = rand(9, 13), h = rand(7.6, 10.5);
  const t = 0.6, dw = 2.8, doorH = 3.2, segW = (w - dw) / 2;
  const wallMat = chance(0.5) ? MAT.plank : MAT.stone;
  const mk = (ww, dd, x, z) => { const m = box(ww, h, dd, 0, wallMat); m.position.set(x, h / 2, z); g.add(m); return m; };
  mk(w, t, 0, -d / 2 + t / 2);                       // back
  mk(t, d, -w / 2 + t / 2, 0);                       // left
  mk(t, d, w / 2 - t / 2, 0);                        // right
  mk(segW, t, -(dw / 2 + segW / 2), d / 2 - t / 2);  // front-left
  mk(segW, t, (dw / 2 + segW / 2), d / 2 - t / 2);   // front-right
  if (h > doorH + 0.2) { const lin = box(dw, h - doorH, t, 0, wallMat); lin.position.set(0, (doorH + h) / 2, d / 2 - t / 2); g.add(lin); }
  // mid-floor band (gives the 2-storey look)
  const band = box(w + 0.25, 0.34, d + 0.25, 0, MAT.roof); band.position.y = h * 0.5; g.add(band);
  // walkable roof slab
  const roofTop = h + 0.5;
  const roof = box(w, 0.5, d, 0, MAT.roof); roof.position.y = h + 0.25; g.add(roof);
  // low parapet (visual only)
  const par = (ww, dd, x, z) => { const m = box(ww, 0.7, dd, 0, wallMat); m.position.set(x, h + 0.85, z); g.add(m); };
  par(w, 0.3, 0, -d / 2); par(w, 0.3, 0, d / 2); par(0.3, d, -w / 2, 0); par(0.3, d, w / 2, 0);
  // external RAMP on the right (+x): front (low) → back (high), up to the roof
  const rw = 2.8, rampX = w / 2 + rw / 2 + 0.05;
  const ang = Math.atan2(roofTop, d);
  const slab = box(rw, 0.4, Math.hypot(d, roofTop), 0, wallMat);
  slab.rotation.x = ang; slab.position.set(rampX, roofTop / 2, 0); g.add(slab);
  const post = (z, hh) => { const m = box(rw, hh, 0.4, 0, wallMat); m.position.set(rampX, hh / 2, z); g.add(m); };
  post(-d / 2, roofTop * 0.92);   // tall support at the high end
  // door (destructible)
  const door = box(dw - 0.1, doorH, t, 0x6b4a2a); door.position.set(0, doorH / 2, d / 2 - t / 2);
  const handle = box(0.12, 0.12, 0.1, 0xd9c27a); handle.position.set(dw * 0.3, doorH * 0.5, d / 2 - t / 2 + 0.1); door.add(handle);
  g.add(door);
  g.userData = {
    hw: w / 2, hd: d / 2, h, tower: true,
    walls: [
      { x: 0, z: -d / 2 + t / 2, hw: w / 2, hd: t / 2 },
      { x: -w / 2 + t / 2, z: 0, hw: t / 2, hd: d / 2 },
      { x: w / 2 - t / 2, z: 0, hw: t / 2, hd: d / 2 },
      { x: -(dw / 2 + segW / 2), z: d / 2 - t / 2, hw: segW / 2, hd: t / 2 },
      { x: (dw / 2 + segW / 2), z: d / 2 - t / 2, hw: segW / 2, hd: t / 2 },
    ],
    door: { mesh: door, x: 0, z: d / 2 - t / 2, hw: dw / 2, hd: t / 2, hp: 120 },
    roof: { x: 0, z: 0, hw: w / 2, hd: d / 2, top: roofTop },
    ramp: { x: rampX, z: 0, hw: rw / 2, hd: d / 2, axis: 'z', dir: -1, loY: 0, hiY: roofTop },
  };
  return g;
}

/* ---------- MOUNTAIN — big climbable hill: ramp up one side, flat rocky summit to go prone on ---------- */
function makeMountain() {
  const g = new THREE.Group();
  const hw = rand(13, 19), hd = rand(13, 19), H = rand(7, 9.5);
  const grass = 0x4e8a3a, rock = 0x6b6f76, rockD = 0x53565c;
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const f = 0.5 + 0.5 * (1 - i / tiers);            // each tier smaller toward the top
    const m = box(hw * 2 * f, H / tiers + 0.25, hd * 2 * f, i === 0 ? grass : rock);
    m.position.set(0, (H / tiers) * i + (H / tiers) / 2, 0); g.add(m);
  }
  const roofTop = H + 0.6;
  const cap = box(hw * 0.95, 0.6, hd * 0.95, rockD); cap.position.set(0, H + 0.3, 0); g.add(cap);
  for (let i = 0; i < 5; i++) { const b = box(rand(1, 2.2), rand(0.9, 1.7), rand(1, 2.2), rockD); b.position.set(rand(-hw * 0.35, hw * 0.35), H + 0.7, rand(-hd * 0.35, hd * 0.35)); g.add(b); }   // boulders = cover on the summit
  // RAMP up the +x side (front low → back high), like the tower roof ramp
  const rw = 3.6, rampX = hw + rw / 2 + 0.1;
  const slab = box(rw, 0.5, Math.hypot(hd * 2, roofTop), rockD);
  slab.rotation.x = Math.atan2(roofTop, hd * 2); slab.position.set(rampX, roofTop / 2, 0); g.add(slab);
  const post = box(rw, roofTop * 0.92, 0.5, rockD); post.position.set(rampX, roofTop * 0.46, -hd); g.add(post);
  g.userData = {
    mountain: true, hw, hd, h: H,
    body: { x: 0, z: 0, hw, hd, top: roofTop },                              // collider: blocks at ground, walk on top
    summit: { x: 0, z: 0, hw: hw * 0.85, hd: hd * 0.85, top: roofTop },      // flat summit (lie prone for high ground)
    ramp: { x: rampX, z: 0, hw: rw / 2, hd, axis: 'z', dir: -1, loY: 0, hiY: roofTop },
  };
  return g;
}

function makeCrate() {
  const s = rand(1.0, 1.8);
  const c = box(s, s, s, 0, MAT.plank); c.position.y = s / 2;
  c.userData = { hw: s / 2, hd: s / 2 };
  return c;
}

/* ---------- loot pickups ---------- */
// distinct weapon silhouette per gun (barrel points +Z, sits on the ground ~y0.6)
function makeWeaponMesh(key) {
  const g = new THREE.Group();
  const col = (typeof WEAPONS !== 'undefined' && WEAPONS[key] && WEAPONS[key].col) || 0x9ad97a;
  const dk = 0x26262e, dk2 = 0x141418, wood = 0x6b4a24;
  const P = (w, h, d, c, x, y, z) => g.add(_p(box(w, h, d, c), x, y, z));
  const Y = 0.62;
  if (key === 'pan') {
    P(0.6, 0.5, 0.05, 0x2a2a2e, 0, Y, 0.18);                 // pan disc
    P(0.46, 0.46, 0.06, col, 0, Y + 0.02, 0.2);             // colored face
    P(0.12, 0.1, 0.55, 0x1c1c20, 0, Y, -0.3);               // handle
    P(0.16, 0.14, 0.1, 0x1c1c20, 0, Y, -0.58);              // handle end
  } else if (key === 'pistol') {
    P(0.2, 0.2, 0.5, col, 0, Y, 0.06);                      // slide
    P(0.1, 0.1, 0.2, dk2, 0, Y, 0.34);                      // muzzle
    P(0.18, 0.34, 0.18, dk, 0, Y - 0.24, -0.16);            // grip
  } else if (key === 'smg') {
    P(0.22, 0.24, 0.64, col, 0, Y, 0.04);                   // chunky short body
    P(0.1, 0.1, 0.34, dk2, 0, Y + 0.02, 0.5);              // stubby barrel
    P(0.16, 0.36, 0.16, dk, 0, Y - 0.26, -0.02);           // magazine
    P(0.14, 0.24, 0.16, dk, 0, Y - 0.16, -0.26);           // grip
    P(0.13, 0.13, 0.26, dk, 0, Y, -0.42);                  // folded stock
  } else if (key === 'rifle') {
    P(0.2, 0.26, 1.0, col, 0, Y, 0.0);                      // long body
    P(0.1, 0.1, 0.48, dk2, 0, Y + 0.02, 0.72);            // long barrel
    P(0.18, 0.4, 0.16, dk, 0, Y - 0.3, 0.06);             // magazine
    P(0.14, 0.22, 0.16, dk, 0, Y - 0.14, -0.18);          // grip
    P(0.17, 0.18, 0.36, dk, 0, Y, -0.64);                 // stock
    P(0.07, 0.15, 0.1, dk2, 0, Y + 0.21, 0.24);           // iron sight
  } else if (key === 'shotgun') {
    P(0.24, 0.22, 1.0, col, 0, Y, 0.0);                     // receiver
    P(0.14, 0.22, 0.56, dk2, 0, Y + 0.02, 0.68);          // wide double barrel
    P(0.22, 0.34, 0.38, wood, 0, Y - 0.06, -0.56);        // wood stock
    P(0.14, 0.12, 0.42, wood, 0, Y - 0.16, 0.3);          // pump
  } else if (key === 'sniper') {
    P(0.16, 0.2, 1.5, col, 0, Y, 0.06);                    // very long body
    P(0.1, 0.1, 0.52, dk2, 0, Y + 0.02, 0.96);            // muzzle
    P(0.24, 0.36, 0.52, wood, 0, Y - 0.08, -0.62);        // wood stock
    P(0.15, 0.15, 0.55, dk, 0, Y + 0.27, 0.02);           // scope tube on top
    P(0.1, 0.2, 0.1, dk, 0, Y + 0.14, 0.02);              // scope mount
    P(0.18, 0.1, 0.16, dk, 0, Y + 0.29, 0.32);            // eyepiece
  } else if (key === 'bazooka') {
    P(0.34, 0.34, 1.62, col, 0, Y + 0.06, 0.0);            // thick tube
    P(0.48, 0.48, 0.22, 0x3a4420, 0, Y + 0.06, 0.88);     // flared muzzle
    P(0.42, 0.42, 0.2, 0x3a4420, 0, Y + 0.06, -0.78);     // back end
    P(0.14, 0.32, 0.18, dk, 0, Y - 0.24, -0.05);          // grip
    P(0.1, 0.2, 0.12, dk2, 0, Y + 0.32, 0.15);            // sight
  } else {
    P(0.22, 0.24, 1.0, col, 0, Y, 0);
    P(0.16, 0.26, 0.18, dk, 0, Y - 0.16, -0.28);
  }
  return g;
}

function makeLoot(type, key) {
  const g = new THREE.Group();
  let col = 0xffffff;
  if (type === 'weapon') col = WEAPONS[key].col;
  else if (type === 'ammo') col = 0xe6c34a;
  else if (type === 'armor') col = 0x4aa3e6;
  else if (type === 'heal') col = 0xffffff;
  else if (type === 'scope') col = 0x2bd6c0;
  else if (type === 'backpack') col = 0xb5862f;
  else if (type === 'helmet') col = 0x4a7a4a;
  else if (type === 'molotov') col = 0xff7a2a;

  if (type === 'molotov') {
    const bottle = box(0.3, 0.55, 0.3, 0x3a7a3a); bottle.position.y = 0.55; g.add(bottle);
    const neck = box(0.14, 0.18, 0.14, 0x2e5e2e); neck.position.y = 0.88; g.add(neck);
    const rag = box(0.12, 0.18, 0.12, 0xffd28a); rag.position.y = 1.04; g.add(rag);
    const flame = box(0.18, 0.22, 0.18, 0xff7a2a); flame.position.y = 1.2; g.add(flame);
  } else if (type === 'helmet') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 9, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3b8e4a }));
    dome.position.y = 0.56; g.add(dome);                                   // rounded helmet shell
    const rim = box(0.62, 0.1, 0.62, 0x2f562f); rim.position.y = 0.52; g.add(rim);
  } else if (type === 'scope') {
    const l = box(0.22, 0.22, 0.55, 0x1f2a2a); l.position.set(-0.16, 0.6, 0); g.add(l);
    const r = box(0.22, 0.22, 0.55, 0x1f2a2a); r.position.set(0.16, 0.6, 0); g.add(r);
    const lens = box(0.12, 0.12, 0.06, col); lens.position.set(-0.16, 0.6, 0.3); g.add(lens);
    const lens2 = box(0.12, 0.12, 0.06, col); lens2.position.set(0.16, 0.6, 0.3); g.add(lens2);
  } else if (type === 'backpack') {
    const b = box(0.6, 0.7, 0.4, col); b.position.y = 0.6; g.add(b);
    const flap = box(0.62, 0.3, 0.06, 0x8a6420); flap.position.set(0, 0.72, 0.22); g.add(flap);
  } else if (type === 'weapon') {
    g.add(makeWeaponMesh(key));                                                                   // distinct shape per gun
  } else if (type === 'heal') {
    const b = box(0.6, 0.45, 0.5, 0xf4f4f4); b.position.y = 0.55; g.add(b);
    const cv = box(0.4, 0.12, 0.04, 0xd64545); cv.position.set(0, 0.6, 0.27); g.add(cv);
    const ch = box(0.12, 0.4, 0.04, 0xd64545); ch.position.set(0, 0.6, 0.27); g.add(ch);
  } else if (type === 'armor') {
    const b = box(0.62, 0.55, 0.3, col); b.position.y = 0.6; g.add(b);
  } else {
    const b = box(0.5, 0.4, 0.5, col); b.position.y = 0.55; g.add(b);
  }
  // glow base
  const ring = box(0.9, 0.06, 0.9, col); ring.position.y = 0.05;
  ring.material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 });
  g.add(ring);
  return g;
}

// a backpack worn on a character's back (added to the character group)
function makeBackpackAttachment() {
  const b = box(0.55, 0.7, 0.28, 0xb5862f);
  b.position.set(0, 1.35, -0.32);
  return b;
}
// helmet worn on the head — PUBG-style Lv1-3, each a different color & coverage.
// Lv1 = top only · Lv2 = top + sides + back · Lv3 = full (top/sides/back/face, mouth open). Lv3 = sturdy.
function makeHelmetAttachment(headY, headS, level) {
  level = level || 1;
  headY = headY || 2.18; headS = headS || 0.72;
  const g = new THREE.Group();
  const s = headS, top = headY + s / 2, t = 0.14;
  const COL = { 1: 0x3b8e4a, 2: 0x3f74c4, 3: 0xc9962e };   // green / blue / gold (sturdy)
  const col = COL[level] || COL[1];
  // ROUNDED TOP dome (all levels) — looks like a real helmet shell
  const R = s * 0.66;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: col }));
  dome.position.y = headY + s * 0.14; g.add(dome);
  g.add(_p(box(s + 0.2, 0.08, s + 0.2, col), 0, headY + s * 0.12, 0));    // brim band at the dome base
  if (level >= 2) {                                          // sides + back
    const h2 = s * 0.62, y2 = headY + 0.14;
    g.add(_p(box(t, h2, s + 0.16, col), -(s / 2 + t / 2 - 0.02), y2, 0));
    g.add(_p(box(t, h2, s + 0.16, col), (s / 2 + t / 2 - 0.02), y2, 0));
    g.add(_p(box(s + 0.16, h2, t, col), 0, y2, -(s / 2 + t / 2 - 0.02)));
  }
  if (level >= 3) {                                          // full face guard down to above the mouth
    const fh = s * 0.6, fy = headY + 0.18;
    g.add(_p(box(s + 0.16, fh, t, col), 0, fy, (s / 2 + t / 2 - 0.02)));
    g.add(_p(box(s + 0.24, 0.06, s + 0.24, 0x141418), 0, headY + s * 0.08, 0));     // sturdy dark band
    g.add(_p(box(0.12, 0.16, 0.06, 0xfff0a0), 0, headY + s * 0.14 + R + 0.02, 0));  // gold crest on the dome
  }
  return g;
}
// bulletproof jacket worn on the torso — Lv1/Lv2 different look & color.
function makeArmorAttachment(level) {
  level = level || 1;
  const g = new THREE.Group();
  const col = level >= 2 ? 0x2f6f8f : 0x6a7f4a;   // Lv1 olive vest · Lv2 navy plate
  g.add(_p(box(0.9, 1.0, 0.5, col), 0, 1.32, 0));                       // chest vest
  g.add(_p(box(0.96, 0.16, 0.54, level >= 2 ? 0x1f4a60 : 0x4a5a33), 0, 1.62, 0)); // shoulder line
  if (level >= 2) {                                                      // Lv2: extra plates + collar
    g.add(_p(box(0.34, 0.34, 0.08, 0x8fb6c8), 0, 1.42, 0.27));          // chest plate
    g.add(_p(box(0.3, 0.85, 0.34, 0x1f4a60), -0.56, 1.5, 0));           // L shoulder pad
    g.add(_p(box(0.3, 0.85, 0.34, 0x1f4a60), 0.56, 1.5, 0));            // R shoulder pad
  } else {
    g.add(_p(box(0.5, 0.3, 0.08, 0x3a4a2a), 0, 1.2, 0.27));             // Lv1: pouch
  }
  return g;
}

/* ---------- vehicles (OPEN-TOP so the driver's head pokes out) ---------- */
function makeCar() {
  const g = new THREE.Group();
  const col = choice([0xcf3b3b, 0x2e7dce, 0xe0a82e, 0x57a04a]);
  const base = box(2.3, 0.6, 4.1, col); base.position.y = 0.7; g.add(base);
  const hood = box(2.3, 0.42, 1.3, col); hood.position.set(0, 1.05, 1.35); g.add(hood);
  const trunk = box(2.3, 0.5, 0.9, col); trunk.position.set(0, 1.05, -1.5); g.add(trunk);
  const rimL = box(0.2, 0.55, 2.0, col); rimL.position.set(-1.05, 1.15, -0.1); g.add(rimL);
  const rimR = box(0.2, 0.55, 2.0, col); rimR.position.set(1.05, 1.15, -0.1); g.add(rimR);
  const wind = box(1.9, 0.5, 0.12, 0xafe0f5); wind.position.set(0, 1.5, 0.7); g.add(wind);
  const seat = box(0.95, 0.4, 0.95, 0x1a1a1a); seat.position.set(0, 1.05, -0.5); g.add(seat);
  for (const [x, z] of [[-1.06, -1.35], [1.06, -1.35], [-1.06, 1.35], [1.06, 1.35]]) {
    const w = box(0.45, 0.85, 0.85, 0x161616); w.position.set(x, 0.45, z); g.add(w);
  }
  g.userData = { r: 2.4, type: 'car', maxSpeed: 40, seatY: 0.45 };
  return g;
}
function makeMotor() {
  const g = new THREE.Group();
  const body = box(0.5, 0.5, 2.2, 0x2b2b30); body.position.y = 0.85; g.add(body);
  const seat = box(0.62, 0.26, 0.95, 0x161616); seat.position.set(0, 1.05, -0.2); g.add(seat);
  const wF = box(0.3, 1.05, 1.05, 0x161616); wF.position.set(0, 0.52, 1.0); g.add(wF);
  const wB = box(0.3, 1.05, 1.05, 0x161616); wB.position.set(0, 0.52, -1.0); g.add(wB);
  const bar = box(0.85, 0.12, 0.12, 0x333333); bar.position.set(0, 1.3, 0.95); g.add(bar);
  g.userData = { r: 1.3, type: 'motor', maxSpeed: 56, seatY: 0.6 };   // motor = the FASTEST vehicle
  return g;
}

/* ---------- PETS — big rideable mounts (5 types) ---------- */
function makePet(id) {
  const d = (typeof petDef === 'function' && petDef(id)) || { col: 0x8a6a3a, r: 1.5, maxSpeed: 44, saddleY: 1.8 };
  const col = d.col;
  const shade = (c, f) => { let r = (c >> 16) & 255, g2 = (c >> 8) & 255, b = c & 255; r = Math.max(0, Math.min(255, r * f | 0)); g2 = Math.max(0, Math.min(255, g2 * f | 0)); b = Math.max(0, Math.min(255, b * f | 0)); return (r << 16) | (g2 << 8) | b; };
  const legc = shade(col, 0.7), belly = shade(col, 1.25);
  const g = new THREE.Group(); const legs = [];
  const P = (w, h, dp, c, x, y, z) => { const m = box(w, h, dp, c); m.position.set(x, y, z); g.add(m); return m; };
  const eye = (x, y, z) => P(0.12, 0.12, 0.05, 0x111111, x, y, z);
  if (id === 'dog') {
    P(1.0, 0.9, 2.0, col, 0, 1.15, 0);                 // body
    P(0.8, 0.8, 0.8, col, 0, 1.5, 1.15);               // head
    P(0.42, 0.4, 0.45, belly, 0, 1.38, 1.62);          // snout
    P(0.22, 0.4, 0.12, col, -0.28, 1.95, 1.05); P(0.22, 0.4, 0.12, col, 0.28, 1.95, 1.05); // ears
    eye(-0.2, 1.62, 1.5); eye(0.2, 1.62, 1.5);
    P(0.2, 0.22, 0.8, col, 0, 1.35, -1.2).rotation.x = -0.5; // tail
    for (const [x, z] of [[-0.36, 0.7], [0.36, 0.7], [-0.36, -0.7], [0.36, -0.7]]) legs.push(P(0.28, 1.0, 0.28, legc, x, 0.5, z));
  } else if (id === 'horse') {
    P(1.0, 1.0, 2.4, col, 0, 1.7, 0);                  // body
    P(0.6, 1.2, 0.6, col, 0, 2.1, 1.15).rotation.x = -0.45; // neck
    P(0.6, 0.6, 1.1, col, 0, 2.55, 1.7);               // head
    P(0.45, 0.4, 0.45, belly, 0, 2.45, 2.15);          // muzzle
    eye(-0.22, 2.62, 2.0); eye(0.22, 2.62, 2.0);
    P(0.16, 1.2, 0.7, shade(col, 0.5), 0, 2.2, 0.95);  // mane
    P(0.18, 1.2, 0.18, shade(col, 0.5), 0, 1.8, -1.3).rotation.x = 0.5; // tail
    for (const [x, z] of [[-0.4, 0.95], [0.4, 0.95], [-0.4, -0.95], [0.4, -0.95]]) legs.push(P(0.3, 1.5, 0.3, legc, x, 0.75, z));
  } else if (id === 'bear') {
    P(1.7, 1.6, 2.3, col, 0, 1.6, 0);                  // bulky body
    P(1.1, 1.1, 1.0, col, 0, 2.2, 1.25);               // head
    P(0.5, 0.45, 0.45, belly, 0, 2.0, 1.85);           // snout
    P(0.34, 0.34, 0.2, col, -0.4, 2.85, 1.1); P(0.34, 0.34, 0.2, col, 0.4, 2.85, 1.1); // ears
    eye(-0.26, 2.35, 1.7); eye(0.26, 2.35, 1.7);
    for (const [x, z] of [[-0.55, 0.8], [0.55, 0.8], [-0.55, -0.8], [0.55, -0.8]]) legs.push(P(0.55, 0.95, 0.55, legc, x, 0.48, z));
  } else if (id === 'eagle') {
    P(0.9, 0.9, 1.8, col, 0, 1.5, 0);                  // body
    P(0.7, 0.7, 0.7, col, 0, 1.85, 1.0);               // head
    P(0.26, 0.26, 0.55, 0xffcc33, 0, 1.72, 1.5);       // beak
    eye(-0.2, 1.95, 1.3); eye(0.2, 1.95, 1.3);
    const wl = P(2.3, 0.16, 1.3, belly, -1.4, 1.7, 0); wl.rotation.z = 0.35;   // wings
    const wr = P(2.3, 0.16, 1.3, belly, 1.4, 1.7, 0); wr.rotation.z = -0.35;
    legs.push(wl); legs.push(wr);                       // flap the wings as "legs"
    P(0.9, 0.16, 0.9, belly, 0, 1.5, -1.1);            // tail fan
    P(0.18, 0.7, 0.18, 0xffcc33, -0.25, 0.7, 0); P(0.18, 0.7, 0.18, 0xffcc33, 0.25, 0.7, 0); // talons
  } else { // dino (raptor)
    P(1.5, 1.5, 2.4, col, 0, 1.9, 0);                  // big body
    P(0.5, 0.5, 2.4, col, 0, 1.6, -1.9).rotation.x = 0.35; // tail
    P(0.7, 1.3, 0.7, col, 0, 2.5, 1.1).rotation.x = -0.25; // neck
    P(0.95, 0.95, 1.4, col, 0, 2.95, 1.7);             // head
    P(0.9, 0.22, 0.9, 0xf2f2f2, 0, 2.55, 1.95);        // teeth/jaw
    eye(-0.32, 3.15, 2.0); eye(0.32, 3.15, 2.0);
    P(0.22, 0.6, 0.22, col, -0.45, 2.0, 1.2); P(0.22, 0.6, 0.22, col, 0.45, 2.0, 1.2); // tiny arms
    for (const [x, z] of [[-0.5, -0.1], [0.5, -0.1]]) legs.push(P(0.65, 1.8, 0.85, legc, x, 0.9, z)); // 2 big legs
  }
  g.userData = { type: id, r: d.r, maxSpeed: d.maxSpeed, saddleY: d.saddleY, legs };
  return g;
}

/* ---------- head cosmetics (lobby shop) ---------- */
function _p(m, x, y, z) { m.position.set(x, y, z); return m; }
function makeCosmetic(id, hy, hs) {
  hy = hy || 2.18; hs = hs || 0.72;
  const top = hy + hs / 2, fz = hs / 2 + 0.02;
  const g = new THREE.Group();
  if (id === 'cap') {
    g.add(_p(box(hs + 0.06, 0.2, hs + 0.06, 0xc0392b), 0, top + 0.04, 0));
    g.add(_p(box(hs + 0.02, 0.08, 0.5, 0xc0392b), 0, top - 0.02, hs / 2 + 0.22));
  } else if (id === 'tophat') {
    g.add(_p(box(hs + 0.16, 0.12, hs + 0.16, 0x141414), 0, top + 0.04, 0));
    g.add(_p(box(hs * 0.78, 0.85, hs * 0.78, 0x141414), 0, top + 0.5, 0));
    g.add(_p(box(hs * 0.8, 0.12, hs * 0.8, 0xc0392b), 0, top + 0.18, 0));
  } else if (id === 'crown') {
    g.add(_p(box(hs + 0.06, 0.2, hs + 0.06, 0xffd23f), 0, top + 0.08, 0));
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; g.add(_p(box(0.13, 0.28, 0.13, 0xffd23f), Math.cos(a) * hs * 0.42, top + 0.26, Math.sin(a) * hs * 0.42)); }
  } else if (id === 'shades') {
    g.add(_p(box(hs + 0.06, 0.18, 0.06, 0x0a0a0a), 0, hy + 0.05, fz));
  } else if (id === 'mask') {
    g.add(_p(box(hs + 0.04, 0.34, 0.06, 0x202020), 0, hy - 0.18, fz));
  } else if (id === 'horns') {
    g.add(_p(box(0.13, 0.34, 0.13, 0xb02020), -hs * 0.3, top + 0.18, 0));
    g.add(_p(box(0.13, 0.34, 0.13, 0xb02020), hs * 0.3, top + 0.18, 0));
  } else if (id === 'halo') {
    const t = new THREE.Mesh(new THREE.TorusGeometry(hs * 0.5, 0.06, 8, 18), new THREE.MeshBasicMaterial({ color: 0xfff3a0 }));
    t.rotation.x = Math.PI / 2; t.position.set(0, top + 0.55, 0); g.add(t);
  } else if (id === 'cig') {
    g.add(_p(box(0.07, 0.07, 0.32, 0xf2f2f2), hs * 0.22, hy - 0.2, hs / 2 + 0.16));
    g.add(_p(box(0.09, 0.09, 0.07, 0xff5a2a), hs * 0.22, hy - 0.2, hs / 2 + 0.34));
  } else if (id === 'beanie') {
    g.add(_p(box(hs + 0.1, 0.32, hs + 0.1, 0x2f6fb0), 0, top - 0.02, 0));
    g.add(_p(box(hs + 0.14, 0.12, hs + 0.14, 0xe8f0ff), 0, top - 0.16, 0));
  } else if (id === 'party') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(hs * 0.5, 0.75, 10), new THREE.MeshLambertMaterial({ color: 0xff5db0 }));
    cone.position.set(0, top + 0.42, 0); g.add(cone);
    g.add(_p(box(0.12, 0.12, 0.12, 0xfff05a), 0, top + 0.82, 0));
  } else if (id === 'bandana') {
    g.add(_p(box(hs + 0.06, 0.2, hs + 0.06, 0xcc2b2b), 0, hy + 0.16, 0));
    g.add(_p(box(0.12, 0.22, 0.4, 0xcc2b2b), -hs * 0.4, hy + 0.12, -hs / 2 - 0.1));
  } else if (id === 'eyepatch') {
    g.add(_p(box(0.22, 0.22, 0.05, 0x0a0a0a), hs * 0.22, hy + 0.05, fz));
    g.add(_p(box(hs + 0.1, 0.05, 0.05, 0x0a0a0a), 0, hy + 0.12, 0));
  } else if (id === 'clown') {
    g.add(_p(box(0.18, 0.18, 0.18, 0xff2b2b), 0, hy - 0.04, fz + 0.04));
    g.add(_p(box(0.2, 0.3, 0.2, 0xff5db0), -hs * 0.55, hy, 0));
    g.add(_p(box(0.2, 0.3, 0.2, 0x5db0ff), hs * 0.55, hy, 0));
  } else if (id === 'cowboy') {
    g.add(_p(box(hs + 0.55, 0.08, hs + 0.55, 0x6b4a2a), 0, top, 0));
    g.add(_p(box(hs * 0.72, 0.4, hs * 0.72, 0x5a3e22), 0, top + 0.24, 0));
    g.add(_p(box(hs + 0.55, 0.06, 0.12, 0x3a2814), 0, top + 0.06, 0));
  } else if (id === 'phones') {
    g.add(_p(box(hs + 0.12, 0.1, 0.2, 0x1a1a1a), 0, top + 0.04, 0));
    g.add(_p(box(0.16, 0.32, 0.32, 0x1a1a1a), -hs / 2 - 0.06, hy + 0.05, 0));
    g.add(_p(box(0.16, 0.32, 0.32, 0x1a1a1a), hs / 2 + 0.06, hy + 0.05, 0));
  } else if (id === 'flower') {
    const cols = [0xff5db0, 0xfff05a, 0xff8a3c, 0x9b5dff, 0x5dff9b];
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.add(_p(box(0.16, 0.16, 0.16, cols[i % cols.length]), Math.cos(a) * hs * 0.5, hy + 0.36, Math.sin(a) * hs * 0.5)); }
  } else if (id === 'mohawk') {
    for (let i = 0; i < 5; i++) { const t = (i - 2) * 0.12; const h = 0.5 - Math.abs(i - 2) * 0.08; g.add(_p(box(0.1, h, 0.14, 0x39ff14), 0, top + 0.04 + h / 2, t)); }
  } else if (id === 'antenna') {
    g.add(_p(box(0.05, 0.4, 0.05, 0x2a2a2a), -hs * 0.25, top + 0.2, 0));
    g.add(_p(box(0.05, 0.4, 0.05, 0x2a2a2a), hs * 0.25, top + 0.2, 0));
    const m1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: 0x7fff5a })); m1.position.set(-hs * 0.25, top + 0.46, 0); g.add(m1);
    const m2 = m1.clone(); m2.position.x = hs * 0.25; g.add(m2);
  } else if (id === 'gasmask') {
    g.add(_p(box(hs + 0.06, 0.42, 0.14, 0x39402a), 0, hy - 0.06, fz - 0.02));
    g.add(_p(box(0.16, 0.16, 0.16, 0x20261a), -hs * 0.22, hy - 0.16, fz + 0.06));
    g.add(_p(box(0.16, 0.16, 0.16, 0x20261a), hs * 0.22, hy - 0.16, fz + 0.06));
  } else if (id === 'wizard') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(hs * 0.6, 1.1, 12), new THREE.MeshLambertMaterial({ color: 0x4b2e83 }));
    cone.position.set(0, top + 0.62, 0); g.add(cone);
    g.add(_p(box(hs + 0.3, 0.08, hs + 0.3, 0x4b2e83), 0, top + 0.04, 0));
    g.add(_p(box(0.12, 0.12, 0.12, 0xfff05a), 0, top + 1.0, hs * 0.2));
  } else if (id === 'cape') {
    const cape = box(hs + 0.25, 1.4, 0.08, 0x8a1f1f); cape.position.set(0, hy - 1.15, -hs / 2 - 0.12); cape.rotation.x = 0.12; g.add(cape);
    g.add(_p(box(hs + 0.3, 0.14, 0.16, 0x5a1414), 0, hy - 0.3, -hs / 2 - 0.05));
  } else if (id === 'wings') {
    const wl = box(0.1, 0.95, 0.6, 0xf4f7ff); wl.position.set(-hs * 0.7, hy - 0.55, -0.2); wl.rotation.z = 0.5; g.add(wl);
    const wr = box(0.1, 0.95, 0.6, 0xf4f7ff); wr.position.set(hs * 0.7, hy - 0.55, -0.2); wr.rotation.z = -0.5; g.add(wr);
  }
  return g;
}
function applyCosmetics(charGroup, ids) {
  if (!ids || !ids.length) return;
  const u = charGroup.userData;
  for (const id of ids) { const c = makeCosmetic(id, u.headY, u.headS); c.userData.cosmetic = true; charGroup.add(c); }
}
// strip old cosmetics + re-apply (used when the shop changes equipment mid-lobby)
function refreshCosmetics(charGroup, ids) {
  for (let i = charGroup.children.length - 1; i >= 0; i--) {
    const ch = charGroup.children[i];
    if (ch.userData && ch.userData.cosmetic) charGroup.remove(ch);
  }
  applyCosmetics(charGroup, ids);
}

/* ---------- decorative props ---------- */
function makeLamp() {
  const g = new THREE.Group();
  const pole = box(0.16, 4, 0.16, 0x3a3a40); pole.position.y = 2; g.add(pole);
  const headp = box(0.55, 0.32, 0.55, 0xffe9a0); headp.position.y = 4; g.add(headp);
  return g;
}
function makeBush() {
  const s = rand(1.2, 2.2);
  const b = box(s, 0.9, s, 0, MAT.leaf); b.position.y = 0.45;
  return b;
}
function makeFence() {
  const w = rand(3, 6);
  const f = box(w, 1.1, 0.22, 0, MAT.plank); f.position.y = 0.55;
  return f;
}

function makePlane() {
  const g = new THREE.Group();
  const body = box(3.2, 2.4, 12, 0xbfc7cf); g.add(body);
  const nose = box(2.2, 1.8, 3, 0x9aa3ad); nose.position.z = 7; g.add(nose);
  const wing = box(16, 0.5, 3, 0xa9b2bb); wing.position.y = 0.4; g.add(wing);
  const tail = box(0.5, 3, 2, 0xa9b2bb); tail.position.set(0, 1.8, -5.5); g.add(tail);
  const tailW = box(5, 0.5, 1.6, 0xa9b2bb); tailW.position.set(0, 1.4, -5.5); g.add(tailW);
  return g;
}

function makeParachute() {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 6, 0, TAU, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xe8554d, side: THREE.DoubleSide }));
  canopy.position.y = 4.2; g.add(canopy);
  return g;
}

/* ---------- supply drop ---------- */
function makeSupplyCrate() {
  const g = new THREE.Group();
  const box1 = box(1.6, 1.4, 1.6, 0x7a5a30); box1.position.y = 0.7; g.add(box1);
  const lid = box(1.7, 0.25, 1.7, 0xc0392b); lid.position.y = 1.45; g.add(lid);
  const sx = box(1.7, 0.18, 0.3, 0xffd23f); sx.position.y = 0.9; g.add(sx);
  const sz = box(0.3, 0.18, 1.7, 0xffd23f); sz.position.y = 0.9; g.add(sz);
  const mark = box(0.5, 0.06, 0.5, 0xffffff); mark.position.set(0, 1.58, 0); g.add(mark);
  return g;
}
// red FLARE — tall red beam shooting up that marks an incoming airdrop (the signal)
function makeFlareBeam() {
  const g = new THREE.Group();
  const col = box(0.45, 70, 0.45, 0xff2030);
  col.material = new THREE.MeshBasicMaterial({ color: 0xff2840, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  col.position.y = 35; g.add(col);
  const tip = box(1.4, 1.4, 1.4, 0xff6048);
  tip.material = new THREE.MeshBasicMaterial({ color: 0xff6048, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  tip.position.y = 1.2; g.add(tip);
  return g;
}
// tall translucent red smoke beacon (animated by updateSupply)
function makeSmokeBeacon() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const m = box(0.9 + i * 0.18, 1.6, 0.9 + i * 0.18, 0xff3b3b);
    m.material = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.28 - i * 0.03, depthWrite: false });
    m.position.y = 1 + i * 1.7; m.userData.ph = i * 0.5;
    g.add(m);
  }
  return g;
}

// vertical rarity glow above a loot pickup (color by rarity)
function addLootBeam(mesh, item) {
  const rar = (typeof lootRarity === 'function') ? lootRarity(item) : 'common';
  const col = RARITY_COL[rar] || 0x9ad97a;
  const h = rar === 'legend' ? 5.5 : rar === 'epic' ? 4 : rar === 'rare' ? 3 : 2;
  const beam = box(0.16, h, 0.16, col);
  beam.material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
  beam.position.y = h / 2; beam.userData.beam = true;
  mesh.add(beam);
}

/* ---------- molotov: in-flight bottle + ground fire patch ---------- */
function makeMolotovProj() {
  const g = new THREE.Group();
  const bottle = box(0.24, 0.42, 0.24, 0x3a7a3a); g.add(bottle);
  const flame = box(0.18, 0.24, 0.18, 0xff7a2a);
  flame.material = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  flame.position.y = 0.32; g.add(flame);
  return g;
}
function makeFireField(r) {
  const g = new THREE.Group();
  const n = Math.max(6, Math.round(r * 1.8));
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, rr = Math.random() * r;
    const fx = Math.cos(a) * rr, fz = Math.sin(a) * rr;
    const h = 0.6 + Math.random() * 1.2;
    const col = Math.random() < 0.5 ? 0xff7a2a : 0xffd23f;
    const f = box(0.55, h, 0.55, col);
    f.material = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    f.position.set(fx, h / 2, fz);
    f.userData = { baseH: h, ph: Math.random() * TAU };
    g.add(f);
  }
  return g;
}
