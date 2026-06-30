'use strict';
/* ===========================================================
   CORE — utils, math, input (pointer-lock mouse look)
   =========================================================== */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { if (b === undefined) { b = a; a = 0; } return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function choice(arr) { return arr[(Math.random() * arr.length) | 0]; }
function chance(p) { return Math.random() < p; }
function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
function dist(ax, az, bx, bz) { return Math.sqrt(dist2(ax, az, bx, bz)); }
function normAng(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function angLerp(a, b, t) { return a + normAng(b - a) * t; }
function weighted(items) {
  let tot = 0; for (const it of items) tot += it.w;
  let r = Math.random() * tot;
  for (const it of items) { r -= it.w; if (r <= 0) return it; }
  return items[items.length - 1];
}

/* ---------------- Input ---------------- */
const Input = {
  keys: new Set(),
  pressed: new Set(),
  mdx: 0, mdy: 0,
  mdown: false, mpressed: false,
  mdownR: false, mpressedR: false,
  wheel: 0,
  locked: false,
  el: null,
  joy: { x: 0, y: 0 },   // virtual joystick vector (touch)
  touch: false,          // coarse-pointer / touch device
  touchMode: false,      // touch controls active (lets fire/aim work without pointer lock)

  init(el) {
    this.el = el;
    try { this.touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (('ontouchstart' in window) && (navigator.maxTouchPoints || 0) > 0); } catch (e) { this.touch = ('ontouchstart' in window); }
    this.touchMode = this.touch;
    addEventListener('keydown', (e) => {
      if (this.chatting) return;   // typing in chat — don't drive the game
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
      if ([' ', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      this.keys.delete(k);
    });
    addEventListener('mousemove', (e) => {
      if (this.locked) { this.mdx += e.movementX || 0; this.mdy += e.movementY || 0; }
    });
    addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.mdown = true; this.mpressed = true; }
      else if (e.button === 2) { this.mdownR = true; this.mpressedR = true; }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mdown = false;
      else if (e.button === 2) this.mdownR = false;
    });
    addEventListener('wheel', (e) => {
      if (this.locked) { this.wheel += (e.deltaY > 0 ? 1 : -1); e.preventDefault(); }
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = (document.pointerLockElement === this.el);
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
  },

  lock() { try { if (this.el && this.el.requestPointerLock) { const pr = this.el.requestPointerLock(); if (pr && pr.catch) pr.catch(() => { }); } } catch (e) { } },
  unlock() { try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) { } },
  down(k) { return this.keys.has(k); },
  hit(k) { return this.pressed.has(k); },
  tap(k) { this.pressed.add(k); },              // one-shot from a touch button
  hold(k, on) { if (on) this.keys.add(k); else this.keys.delete(k); },  // held touch button
  // joystick persists across frames (managed by touch.js); everything else resets here
  endFrame() { this.pressed.clear(); this.mdx = 0; this.mdy = 0; this.mpressed = false; this.mpressedR = false; this.wheel = 0; },
  flush() { this.pressed.clear(); this.keys.clear(); this.mdx = 0; this.mdy = 0; this.mpressed = false; this.mpressedR = false; this.mdown = false; this.mdownR = false; this.wheel = 0; this.joy.x = 0; this.joy.y = 0; },
};
