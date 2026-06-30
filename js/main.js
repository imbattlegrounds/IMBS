'use strict';
/* ===========================================================
   MAIN — bootstrap, character creator, menu wiring, loop start
   =========================================================== */

function buildSwatches(rowId, palette, key) {
  const row = document.getElementById(rowId); if (!row) return;
  palette.forEach(col => {
    const b = document.createElement('div');
    b.className = 'sw' + (G.charConfig[key] === col ? ' on' : '');
    b.style.background = '#' + col.toString(16).padStart(6, '0');
    b.addEventListener('click', () => {
      G.charConfig[key] = col;
      row.querySelectorAll('.sw').forEach(s => s.classList.remove('on'));
      b.classList.add('on');
      if (typeof Preview !== 'undefined') Preview.rebuild();
    });
    row.appendChild(b);
  });
}

function boot() {
  const canvas = document.getElementById('game');
  World.initRenderer(canvas);
  buildAssets();
  Input.init(canvas);
  loadIdentity();
  loadPux();
  loadCosmetics();
  loadXP();
  loadSettings();
  // detect the Hostinger backend; if online, reconcile a returning wallet's authoritative profile
  Net.ping().then(() => { if (Net.online && G.wallet && !G.guest) Net.profile(G.wallet).then(applyServerProfile); });
  if (typeof Touch !== 'undefined') Touch.init();   // mobile controls (no-op on desktop)
  G.mini = document.getElementById('mini');

  // character creator
  buildSwatches('skinRow', SKIN_COLS, 'skin');
  buildSwatches('shirtRow', SHIRT_COLS, 'shirt');
  buildSwatches('pantsRow', PANTS_COLS, 'pants');
  buildSwatches('hairRow', HAIR_COLS, 'hair');
  document.querySelectorAll('#typeRow .typechip').forEach(ch => {
    ch.addEventListener('click', () => {
      document.querySelectorAll('#typeRow .typechip').forEach(c => c.classList.remove('on'));
      ch.classList.add('on');
      G.charConfig.type = ch.dataset.t;
      if (typeof Preview !== 'undefined') Preview.rebuild();
    });
  });
  Preview.init(document.getElementById('previewCanvas'));
  HeroFX.init(document.getElementById('heroFx'));

  addEventListener('resize', () => { World.resize(); Preview.resize(); HeroFX.resize(); if (typeof Talker !== 'undefined' && Talker.renderer) Talker.resize(); });

  // $IMBG token buttons
  document.getElementById('copyBtn').addEventListener('click', async () => {
    const ca = TOKEN.ca;
    try { await navigator.clipboard.writeText(ca); }
    catch (e) { try { const i = document.createElement('input'); i.value = ca; document.body.appendChild(i); i.select(); document.execCommand('copy'); i.remove(); } catch (_) { } }
    showToast('Copied: ' + ca);
  });
  document.getElementById('buyBtn').addEventListener('click', () => {
    if (tokenStatus(Date.now()).phase === 'live') window.open(TOKEN.buyUrl, '_blank');
    else showToast('🚀 $IMBG launches Jul 5, 2026');
  });

  G._selBots = 20; G._selMode = 2; G._selMins = 10; G._selRoom = 'DUO20';   // default room: DUO 20
  document.querySelectorAll('.botchip').forEach(ch => {
    ch.addEventListener('click', () => {
      document.querySelectorAll('.botchip').forEach(c => c.classList.remove('on'));
      ch.classList.add('on');
      G._selBots = parseInt(ch.dataset.n, 10);
      G._selMode = parseInt(ch.dataset.mode, 10) || 1;
      G._selMins = parseInt(ch.dataset.mins, 10) || 8;
      G._selRoom = ch.dataset.room || 'SOLO10';
    });
  });
  // HONEST counts: REAL players in each room (from the VPS) + the bots that will fill. No fake inflation.
  const paintChips = () => document.querySelectorAll('.botchip').forEach(ch => {
    const max = parseInt(ch.dataset.n, 10);
    const room = ch.dataset.room;
    const real = (typeof RT !== 'undefined' && RT.roomCounts && RT.roomCounts[room]) ? RT.roomCounts[room] : 0;
    const cnt = Math.min(max, real + (typeof botFillFor === 'function' ? botFillFor(max) : 8));
    const cn = ch.querySelector('.cn'); if (cn) cn.textContent = max + '/' + cnt;
  });
  paintChips();
  setInterval(() => { if (G.state === 'menu' || G.state === 'title') paintChips(); }, 1500);   // refresh from live server counts
  if (typeof MP !== 'undefined' && MP.ensureGlobal) MP.ensureGlobal();   // connect so the cards see real players

  // ----- DEPLOY → wallet gate (Phantom / Guest) → match -----
  let _pendingName = 'YOU';
  // single entry: build the match, apply the room's squad size, and join the online room (real users prioritized)
  window.enterRoom = (name) => {
    G.matchMins = G._selMins || 8;                                  // per-room match length (8/10/15 min)
    G.zoneScale = Math.max(1, Math.min(6, (G.matchMins * 60) / 234));  // stretch the zone so the match lasts that long
    startMatch(G._selBots || 10, name);
    G.squadSize = G._selMode || 1; G.squadMates = 0; G.squadNames = []; G._sqSig = '';
    // real-time WebSocket (Railway) if reachable, else PHP polling; capacity = slots, team = squad size (1/2/4)
    const useMP = (typeof RT !== 'undefined' && RT.available()) || (typeof Net !== 'undefined' && Net.online);
    if (typeof MP !== 'undefined' && useMP && G._selRoom) MP.start(G._selRoom, true, G._selBots || 10, G._selMode || 1);
  };
  const startTheMatch = () => { window.enterRoom(_pendingName); };   // → lobby (mouse free)
  const deploy = () => {
    Sound.ensure();
    const inp = document.getElementById('pname');
    const nm = (inp.value || '').trim().slice(0, 12);
    const warnEl = document.getElementById('nameWarn');
    if (!nm) {   // must enter a call sign first
      if (warnEl) { warnEl.textContent = '⚠️ Enter a name for your gunman first!'; warnEl.classList.add('show'); }
      inp.classList.add('shake'); inp.focus(); setTimeout(() => inp.classList.remove('shake'), 500);
      Sound.click();
      return;
    }
    if (warnEl) warnEl.classList.remove('show');
    _pendingName = nm;
    if (G.wallet || G.guest) startTheMatch();                       // identity already chosen this session
    else document.getElementById('walletGate').classList.add('show');
  };
  document.getElementById('deployBtn').addEventListener('click', deploy);

  function getPhantomProvider() {
    const w = window;
    if (w.phantom && w.phantom.solana && w.phantom.solana.isPhantom) return w.phantom.solana;
    if (w.solana && w.solana.isPhantom) return w.solana;
    return null;
  }
  async function connectPhantom() {
    const prov = getPhantomProvider();
    if (!prov) {
      if (location.protocol === 'file:') showToast('⚠️ Wallets need http/https — not a file:// page. Use http://localhost:3000');
      else showToast('👻 Phantom not detected — install the Phantom extension & UNLOCK it in THIS browser, then retry');
      return false;
    }
    Net._prov = prov;
    try {
      const res = await prov.connect();                 // opens the Phantom popup (must stay in the click gesture)
      const pk = (res && res.publicKey ? res.publicKey : prov.publicKey).toString();
      setWallet(pk);
      showToast('✅ Wallet connected: ' + pk.slice(0, 4) + '…' + pk.slice(-4));
      return true;
    } catch (e) {
      showToast('Phantom: ' + ((e && e.message) ? e.message : 'connection cancelled'));
      return false;
    }
  }
  // prove wallet ownership via Phantom signMessage → get a server session (needed to claim)
  async function ensureClaimAuth() {
    if (Net.session) return true;
    const prov = Net._prov || ((window.solana && window.solana.isPhantom) ? window.solana : (window.phantom && window.phantom.solana) || null);
    if (!prov || !prov.signMessage) return false;
    try {
      const ch = await Net.challenge(G.wallet); if (!ch || !ch.ok || !ch.message) return false;
      const enc = new TextEncoder().encode(ch.message);
      const signed = await prov.signMessage(enc, 'utf8');
      const bytes = (signed && signed.signature) ? signed.signature : signed;
      if (!bytes) return false;
      let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const res = await Net.auth(G.wallet, btoa(bin));
      if (res && res.ok && res.token) { Net.session = res.token; return true; }
    } catch (e) { }
    return false;
  }
  document.getElementById('gatePhantom').addEventListener('click', async () => {
    const ok = await connectPhantom();
    if (ok) {
      if (Net.online) { const prof = await Net.profile(G.wallet, _pendingName); applyServerProfile(prof); }
      document.getElementById('walletGate').classList.remove('show'); refreshHeroBar(); startTheMatch();
    }
  });
  document.getElementById('gateGuest').addEventListener('click', () => {
    setGuest(); document.getElementById('walletGate').classList.remove('show'); refreshHeroBar(); startTheMatch();
  });
  // BACK: close the deploy gate, return to the character editor
  const closeGate = () => document.getElementById('walletGate').classList.remove('show');
  document.getElementById('gateBack').addEventListener('click', closeGate);
  document.getElementById('gateBack2').addEventListener('click', closeGate);
  document.getElementById('walletGate').addEventListener('click', (e) => { if (e.target.id === 'walletGate') closeGate(); });

  document.getElementById('againBtn').addEventListener('click', () => {
    Sound.ensure(); window.enterRoom(G.pName);
  });
  document.getElementById('menuBtn').addEventListener('click', () => { Input.unlock(); refreshHeroBar(); setState('menu'); });
  // LOGOUT — disconnect the wallet, forget saved identity, back to the hero/login
  { const lo = document.getElementById('logoutBtn'); if (lo) lo.addEventListener('click', () => {
    try { localStorage.removeItem('gums_wallet'); localStorage.removeItem('imbg_returning'); } catch (e) { }
    try { const prov = Net._prov || (window.phantom && window.phantom.solana); if (prov && prov.disconnect) prov.disconnect(); } catch (e) { }
    if (typeof MP !== 'undefined' && MP.on) MP.stop();
    G.wallet = null; G.guest = false; G.pName = 'YOU'; G.pux = 0; G.owned = []; G.equipped = []; G.level = 1; G.xp = 0;
    Net.session = null; Net._prov = null;
    const inp = document.getElementById('pname'); if (inp) { inp.value = ''; inp.readOnly = false; inp.classList.remove('locked'); }
    refreshHeroBar(); setState('title'); showToast('👋 Logged out');
  }); }

  // ----- PLAY → intro conversation → character creator -----
  document.getElementById('playBtn').addEventListener('click', () => { Sound.ensure(); try { localStorage.setItem('imbg_returning', '1'); } catch (e) { } setState('intro'); introStart(); });
  document.getElementById('introNext').addEventListener('click', () => { if (introAdvance()) setState('menu'); });
  document.getElementById('introSkip').addEventListener('click', () => setState('menu'));
  const backBtn = document.getElementById('backBtn');
  if (backBtn) backBtn.addEventListener('click', () => setState('title'));

  // ----- CLAIM $IMBG -----
  document.getElementById('claimBtn').addEventListener('click', () => { renderClaim(); document.getElementById('claimModal').classList.add('show'); });
  document.getElementById('claimClose').addEventListener('click', () => document.getElementById('claimModal').classList.remove('show'));
  document.getElementById('claimModal').addEventListener('click', (e) => { if (e.target.id === 'claimModal') e.currentTarget.classList.remove('show'); });
  document.getElementById('claimGo').addEventListener('click', async () => {
    const w = (document.getElementById('claimWallet').value || '').trim();
    if (!claimable()) { showToast('🔒 Connect a wallet · ≥100k · after launch'); return; }
    if (w.length < 25) { showToast('Enter a valid Solana wallet'); return; }
    let rec;
    if (Net.online && G.wallet && !G.guest) {                 // server-authoritative claim
      if (!Net.session) { const ok = await ensureClaimAuth(); if (!ok) { showToast('✍️ Sign with Phantom to verify your wallet'); return; } }
      const res = await Net.claim(G.wallet, w);
      if (!res || !res.ok) { if (res && res.error === 'need_auth') Net.session = null; showToast('Claim failed: ' + ((res && res.error) || 'server')); return; }
      rec = { code: res.code, amount: res.amount }; G.pux = Number(res.balance) || 0; savePux();
    } else {
      rec = doClaim(w);
      if (!rec) { showToast('Claim not eligible'); return; }
    }
    document.getElementById('claimCode').textContent = rec.code;
    document.getElementById('claimMsg2').textContent = 'Claimed ' + rec.amount.toLocaleString() + ' $IMBG → ' + shortWallet(w);
    document.getElementById('claimView').style.display = 'none';
    document.getElementById('claimDone').style.display = 'block';
    refreshHeroBar();
  });
  document.getElementById('claimCopy').addEventListener('click', async () => {
    const code = document.getElementById('claimCode').textContent;
    try { await navigator.clipboard.writeText(code); } catch (e) { try { const i = document.createElement('input'); i.value = code; document.body.appendChild(i); i.select(); document.execCommand('copy'); i.remove(); } catch (_) { } }
    showToast('Copied: ' + code);
  });

  // lobby navbar
  const openModal = (id) => { const m = document.getElementById(id); if (m) m.classList.add('show'); };
  const closeModal = (id) => { const m = document.getElementById(id); if (m) m.classList.remove('show'); };
  document.getElementById('howtoBtn').addEventListener('click', () => openModal('howto'));
  document.getElementById('gearBtn').addEventListener('click', () => { if (typeof EquipGuide !== 'undefined') EquipGuide.build(); openModal('equipGuide'); });
  // hero navbar links (DOCS / EQUIPMENT)
  { const hd = document.getElementById('heroDocsBtn'); if (hd) hd.addEventListener('click', () => openModal('howto')); }
  { const hg = document.getElementById('heroGearBtn'); if (hg) hg.addEventListener('click', () => { if (typeof EquipGuide !== 'undefined') EquipGuide.build(); openModal('equipGuide'); }); }
  // profile SHOP (wallet only) — opens the shop, closing returns here
  { const ps = document.getElementById('profileShopBtn'); if (ps) ps.addEventListener('click', () => { renderShop(); openModal('shop'); }); }
  // 🐾 PET STORE (wallet only, unlocks at Lv5)
  { const pb = document.getElementById('petsBtn'); if (pb) pb.addEventListener('click', () => { if (typeof renderPetShop === 'function') renderPetShop(); openModal('petShop'); }); }
  { const pc = document.getElementById('petClose'); if (pc) pc.addEventListener('click', () => closeModal('petShop')); }
  { const pm = document.getElementById('petShop'); if (pm) pm.addEventListener('click', (e) => { if (e.target === pm) closeModal('petShop'); }); }
  document.getElementById('gearClose').addEventListener('click', () => closeModal('equipGuide'));
  document.getElementById('shopBtn').addEventListener('click', () => { renderShop(); openModal('shop'); });
  document.getElementById('exitBtn').addEventListener('click', () => { Input.unlock(); if (typeof MP !== 'undefined' && MP.on) MP.stop(); refreshHeroBar(); setState('menu'); });
  document.getElementById('howtoClose').addEventListener('click', () => closeModal('howto'));
  document.getElementById('shopClose').addEventListener('click', () => closeModal('shop'));

  // ⚙️ SETTINGS (sensitivity · SFX volume · MUSIC volume)
  const sensR = document.getElementById('sensRange'), volR = document.getElementById('volRange'), musR = document.getElementById('musRange');
  const sensV = document.getElementById('sensVal'), volV = document.getElementById('volVal'), musV = document.getElementById('musVal');
  const syncSettingsUI = () => {
    sensR.value = G.sens; volR.value = Sound.master; sensV.textContent = (+G.sens).toFixed(1); volV.textContent = Math.round(Sound.master * 100) + '%';
    if (musR) { musR.value = Music.vol; musV.textContent = Math.round(Music.vol * 100) + '%'; }
  };
  document.getElementById('settingsBtn').addEventListener('click', () => { syncSettingsUI(); openModal('settings'); });
  document.getElementById('settingsClose').addEventListener('click', () => closeModal('settings'));
  sensR.addEventListener('input', () => { G.sens = parseFloat(sensR.value); sensV.textContent = G.sens.toFixed(1); saveSettings(); });
  volR.addEventListener('input', () => { Sound.ensure(); Sound.master = parseFloat(volR.value); volV.textContent = Math.round(Sound.master * 100) + '%'; saveSettings(); Sound.click(); });
  if (musR) musR.addEventListener('input', () => { Music.start(); Music.setVol(parseFloat(musR.value)); musV.textContent = Math.round(Music.vol * 100) + '%'; });

  // 🎵 autoplay the background music on the FIRST user interaction (browsers block autoplay until then)
  const _startMusic = () => { if (typeof Music !== 'undefined') Music.start(); window.removeEventListener('pointerdown', _startMusic); window.removeEventListener('keydown', _startMusic); };
  window.addEventListener('pointerdown', _startMusic); window.addEventListener('keydown', _startMusic);

  // 🏆 RANKS (SOLO + SQUAD leaderboards)
  document.getElementById('lbBtn').addEventListener('click', () => { renderLeaderboard('solo'); openModal('leaderboard'); });
  document.getElementById('lbClose').addEventListener('click', () => closeModal('leaderboard'));
  document.querySelectorAll('.lbTab').forEach(t => t.addEventListener('click', () => renderLeaderboard(t.dataset.tab)));

  // click the dim backdrop (outside the card) to close
  ['howto', 'shop', 'settings', 'leaderboard', 'equipGuide'].forEach(id => {
    const m = document.getElementById(id);
    if (m) m.addEventListener('click', (e) => { if (e.target === m) closeModal(id); });
  });

  // click locks the mouse for looking around — lobby warm-up, skydive, and active play (DESKTOP only)
  canvas.addEventListener('click', () => {
    if (!Input.touch && (G.state === 'play' || G.state === 'drop' || G.state === 'lobby') && !Input.locked) { Sound.ensure(); Input.lock(); }
  });

  // GEAR panel (bottom-right): tap/click a weapon row to equip it (works on touch & when the mouse is free; desktop play uses 1-4)
  const gearPanel = document.getElementById('gearPanel');
  if (gearPanel) gearPanel.addEventListener('click', (e) => {
    if (e.target.closest('[data-gptoggle]')) { gearPanel.classList.toggle('collapsed'); Sound.click && Sound.click(); return; }   // tap header to collapse/expand
    const row = e.target.closest('[data-gw]'); if (!row) return;
    const p = G.player; if (!p || G.state !== 'play') return;
    const gw = row.dataset.gw;
    if (gw === 'melee') { p.curWeapon = 'pan'; p.mag = 0; p.fireOverride = null; G.moloMode = false; }
    else if (gw === 'throw') { if (p.molotovs > 0 && !G.moloMode) { G.moloMode = true; G.moloCharge = 0; G._moloCharging = false; } else { G.moloMode = false; G.moloCharge = 0; } }
    else { const i = +gw; if (p.slots[i]) { p.drawSlot(i); p.fireOverride = null; G.moloMode = false; } }
    Sound.click && Sound.click();
  });

  // ----- ROOM CHAT (only when in an online room) -----
  const chatWrap = document.getElementById('chatWrap');
  const chatInput = document.getElementById('chatInput');
  const chatBtn = document.getElementById('chatBtn');
  const chatOn = () => (typeof MP !== 'undefined' && MP.on);
  const openChat = () => { if (!chatOn() || !chatWrap) return; Input.chatting = true; chatWrap.classList.add('open'); chatInput.value = ''; setTimeout(() => chatInput.focus(), 0); };
  const closeChat = () => { Input.chatting = false; if (chatWrap) chatWrap.classList.remove('open'); if (chatInput) chatInput.blur(); if (Input.flush) Input.flush(); };
  const sendChat = () => { const v = (chatInput.value || '').trim(); if (v && chatOn()) MP.sendChat(v); closeChat(); };
  if (chatBtn) chatBtn.addEventListener('click', () => { if (chatWrap.classList.contains('open')) sendChat(); else openChat(); });

  // ----- GLOBAL chat (menu + lobby: recruit real squadmates by code) -----
  const gchatInput = document.getElementById('gchatInput');
  const gchatSend = document.getElementById('gchatSend');
  const sendGlobal = () => { const v = (gchatInput.value || '').trim(); if (v && typeof MP !== 'undefined' && MP.sendGlobal) MP.sendGlobal(v); gchatInput.value = ''; };
  if (gchatSend) gchatSend.addEventListener('click', sendGlobal);
  if (gchatInput) {
    gchatInput.addEventListener('focus', () => { Input.chatting = true; });
    gchatInput.addEventListener('blur', () => { Input.chatting = false; if (Input.flush) Input.flush(); });
    gchatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); sendGlobal(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gchatInput.blur(); }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.target && e.target.id === 'gchatInput') return;   // global chat input handles its own keys
    const inGame = (G.state === 'play' || G.state === 'lobby' || G.state === 'drop');
    if (e.key === 'Enter') {
      if (Input.chatting) { e.preventDefault(); e.stopPropagation(); sendChat(); }
      else if (inGame && chatOn()) { e.preventDefault(); e.stopPropagation(); openChat(); }
    } else if (e.key === 'Escape') {
      if (Input.chatting) { e.preventDefault(); e.stopPropagation(); closeChat(); }
      else if (typeof closeScreens === 'function') closeScreens();
    } else if (G.state === 'lobby' && !Input.chatting) {
      // lobby navbar shortcuts — press the letter to OPEN, press again to CLOSE (toggle)
      const k = e.key.toLowerCase();
      const modalMap = { h: 'howto', e: 'equipGuide', b: 'shop', o: 'settings' };
      const btnMap = { h: 'howtoBtn', e: 'gearBtn', b: 'shopBtn', o: 'settingsBtn' };
      if (modalMap[k]) {
        e.preventDefault(); e.stopPropagation();
        const m = document.getElementById(modalMap[k]);
        if (m && m.classList.contains('show')) m.classList.remove('show');     // press again → close
        else { const btn = document.getElementById(btnMap[k]); if (btn) btn.click(); }   // open (builds + shows)
      }
    } else if (G.state === 'play' && !Input.chatting && typeof toggleScreen === 'function') {
      // in-match screens (work even while paused, since updatePlay is frozen)
      const k = e.key.toLowerCase();
      if (e.key === 'Tab' || k === 'i') { e.preventDefault(); e.stopPropagation(); toggleScreen('inv'); }
      else if (k === 'm') { e.preventDefault(); e.stopPropagation(); toggleScreen('map'); }
      else if (k === 'p') { e.preventDefault(); e.stopPropagation(); toggleScreen('sys'); }
    }
  }, true);   // capture phase: runs before the game's key handler

  // in-match screens (Inventory / Map / System)
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { if (typeof closeScreens === 'function') closeScreens(); }));
  ['screenInv', 'screenMap', 'screenSys'].forEach(id => { const m = document.getElementById(id); if (m) m.addEventListener('click', (e) => { if (e.target === m && typeof closeScreens === 'function') closeScreens(); }); });
  { const b = document.getElementById('sysResume'); if (b) b.addEventListener('click', () => closeScreens()); }
  { const b = document.getElementById('sysSettings'); if (b) b.addEventListener('click', () => { closeScreens(); syncSettingsUI(); openModal('settings'); }); }
  { const b = document.getElementById('sysExit'); if (b) b.addEventListener('click', () => { closeScreens(); Input.unlock(); if (typeof MP !== 'undefined' && MP.on) MP.stop(); refreshHeroBar(); setState('menu'); }); }

  buildTeaser();
  // returning player (already clicked PLAY before) → land on the profile, not the hero again
  let returning = false; try { returning = localStorage.getItem('imbg_returning') === '1'; } catch (e) { }

  // 🔧 DEV TEST LINK — open the game with ?dev=imbg-dev-2026 to unlock EVERYTHING (max level, coins,
  // ALL pets & cosmetics) for testing. The public URL has no ?dev, so normal players are unaffected.
  let _dev = false; try { _dev = new URLSearchParams(location.search).get('dev') === 'imbg-dev-2026'; } catch (e) { }
  if (_dev) {
    G._dev = true;
    setWallet('DEV-TESTER-IMBG-FULL');
    G.level = 99; G.xp = 0; G.pux = 9999999;
    G.owned = COSMETICS.map(c => c.id); G.equipped = [];
    G.pets = PETS.map(p => p.id); G.activePet = 'dino';
    saveXP(); savePux(); saveCosmetics(); savePets();
    try { localStorage.setItem('imbg_returning', '1'); } catch (e) { }
    returning = true;
    if (typeof refreshHeroBar === 'function') refreshHeroBar();
    setTimeout(() => { if (typeof showToast === 'function') showToast('🔧 DEV MODE — everything unlocked (Lv99 · 9.9M $IMBG · all pets & skins)'); }, 700);
    console.log('%c🔧 IMBG DEV MODE — full access unlocked for testing','color:#36f;font-weight:bold');
  }

  setState(returning ? 'menu' : 'title');
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
else boot();
