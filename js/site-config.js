'use strict';
/* ===========================================================
   SITE CONFIG  —  EDIT THIS FILE to change your token & socials.
   This is the ONLY file you touch for CA / buy link / social links.
   (No code knowledge needed — just change the text inside the quotes.)
   =========================================================== */
const SITE = {
  // 🪙 your $IMBG contract address — paste it here after launch (leave as COMINGSOON until then)
  CA: 'COMINGSOON',

  // 🛒 where the BUY button goes (pump.fun / Raydium / your DEX link)
  BUY_URL: 'https://pump.fun',

  // 🔗 social links (used by the X / Telegram / GitHub icons in the navbar)
  X:        'https://x.com/imbattlegrounds',
  TELEGRAM: 'https://t.me/imbattlegrounds',
  GITHUB:   'https://github.com/imbattlegrounds',
};

// apply the config to the page (display CA, wire BUY + social links)
(function applySiteConfig() {
  try {
    if (typeof TOKEN !== 'undefined') {
      if (SITE.CA) TOKEN.ca = SITE.CA;
      if (SITE.BUY_URL) TOKEN.buyUrl = SITE.BUY_URL;
    }
    const apply = () => {
      const ca = document.getElementById('tkCa'); if (ca && SITE.CA) ca.textContent = SITE.CA;
      const h = (id, u) => { const a = document.getElementById(id); if (a && u) a.href = u; };
      h('socX', SITE.X); h('socTg', SITE.TELEGRAM); h('socGh', SITE.GITHUB);
    };
    if (document.readyState !== 'loading') apply();
    else document.addEventListener('DOMContentLoaded', apply);
  } catch (e) { }
})();
