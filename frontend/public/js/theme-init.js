// Runs before the page paints so the saved theme and language never flash.
(() => {
  let theme = null;
  let lang = null;
  try {
    // Carries the cart, saved orders and preferences over from the previous brand's storage keys.
    for (const name of ['theme', 'lang', 'cart', 'orders', 'chat', 'chatSeen', 'dismissedAds']) {
      const old = localStorage.getItem(`ym.${name}`);
      if (old !== null && localStorage.getItem(`uzdix.${name}`) === null) localStorage.setItem(`uzdix.${name}`, old);
      localStorage.removeItem(`ym.${name}`);
    }
    theme = localStorage.getItem('uzdix.theme');
    lang = localStorage.getItem('uzdix.lang');
  } catch { /* storage blocked */ }
  const root = document.documentElement;
  root.dataset.theme = theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (lang === 'en') { root.lang = 'en'; root.dir = 'ltr'; }
})();
