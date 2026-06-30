'use strict';
/* ===========================================================
   TOUCH — mobile controls: floating left joystick (move),
   right-side drag (look), action buttons, and clean-mode toggle.
   No-op on desktop (non-touch). Feeds the normal Input system.
   =========================================================== */
const Touch = {
  joyEl: null, knob: null, joyR: 58,
  joyId: null, joyCx: 0, joyCy: 0,
  lookId: null, lookX: 0, lookY: 0,

  init() {
    if (Input.touch) document.body.classList.add('touch');   // CSS reveals the touch UI
    this.joyEl = document.getElementById('joy');
    this.knob = document.getElementById('joyKnob');

    // action buttons
    document.querySelectorAll('#touchUI .tbtn').forEach(btn => {
      const act = btn.dataset.act;
      const down = (e) => { e.preventDefault(); e.stopPropagation(); btn.classList.add('on'); this.btnDown(act); };
      const up = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } btn.classList.remove('on'); this.btnUp(act); };
      btn.addEventListener('touchstart', down, { passive: false });
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
      btn.addEventListener('mousedown', down);   // desktop testing
      btn.addEventListener('mouseup', up);
      btn.addEventListener('mouseleave', () => { if (btn.classList.contains('on')) up(); });
    });

    const ct = document.getElementById('cleanToggle');
    if (ct) ct.addEventListener('click', () => document.body.classList.toggle('clean'));

    // global touch routing for joystick + look
    window.addEventListener('touchstart', (e) => this.onStart(e), { passive: false });
    window.addEventListener('touchmove', (e) => this.onMove(e), { passive: false });
    window.addEventListener('touchend', (e) => this.onEnd(e), { passive: false });
    window.addEventListener('touchcancel', (e) => this.onEnd(e), { passive: false });
  },

  btnDown(a) {
    switch (a) {
      case 'fire': Input.mdown = true; Input.mpressed = true; break;
      case 'sprint': Input.hold('Shift', true); break;
      case 'scope': Input.hold('c', true); break;
      case 'jump': Input.tap(' '); break;
      case 'prone': Input.tap('z'); break;
      case 'reload': Input.tap('r'); break;
      case 'swap': if (typeof G !== 'undefined' && G.player) { G.player.swap(); G.player.fireOverride = null; G.moloMode = false; } break;
      case 'nade': Input.tap('g'); break;
      case 'car': Input.tap('f'); break;
      case 'pick': Input.tap('f'); Input.hold('f', true); break;   // F = interact: tap pick-up/vehicle · HOLD = revive a downed mate
    }
  },
  btnUp(a) {
    if (a === 'fire') Input.mdown = false;
    else if (a === 'sprint') Input.hold('Shift', false);
    else if (a === 'scope') Input.hold('c', false);
    else if (a === 'pick') Input.hold('f', false);
  },

  _inUI(el) { return !!(el && el.closest && el.closest('#touchUI, #cleanToggle')); },

  onStart(e) {
    if (!Input.touch) return;
    for (const t of e.changedTouches) {
      if (this._inUI(document.elementFromPoint(t.clientX, t.clientY))) continue;   // buttons handle themselves
      if (t.clientX < innerWidth * 0.5 && this.joyId === null) {
        this.joyId = t.identifier; this.joyCx = t.clientX; this.joyCy = t.clientY;
        if (this.joyEl) { this.joyEl.style.display = 'block'; this.joyEl.style.left = (t.clientX - this.joyR) + 'px'; this.joyEl.style.top = (t.clientY - this.joyR) + 'px'; }
        this._knob(0, 0);
      } else if (this.lookId === null) {
        this.lookId = t.identifier; this.lookX = t.clientX; this.lookY = t.clientY;
      }
    }
  },
  onMove(e) {
    if (!Input.touch) return;
    for (const t of e.changedTouches) {
      if (t.identifier === this.joyId) {
        const dx = t.clientX - this.joyCx, dy = t.clientY - this.joyCy;
        const len = Math.hypot(dx, dy) || 1, cl = Math.min(len, this.joyR);
        const nx = dx / len, ny = dy / len;
        Input.joy.x = nx * (cl / this.joyR); Input.joy.y = ny * (cl / this.joyR);
        this._knob(nx * cl, ny * cl);
        e.preventDefault();
      } else if (t.identifier === this.lookId) {
        Input.mdx += (t.clientX - this.lookX) * 1.4;
        Input.mdy += (t.clientY - this.lookY) * 1.4;
        this.lookX = t.clientX; this.lookY = t.clientY;
        e.preventDefault();
      }
    }
  },
  onEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === this.joyId) { this.joyId = null; Input.joy.x = 0; Input.joy.y = 0; this._knob(0, 0); if (this.joyEl) this.joyEl.style.display = 'none'; }
      else if (t.identifier === this.lookId) { this.lookId = null; }
    }
  },
  _knob(x, y) { if (this.knob) this.knob.style.transform = 'translate(' + x + 'px,' + y + 'px)'; },
};
