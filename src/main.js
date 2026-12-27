import { App } from './ui/app.js';
import { LANGS, DEFAULT_LANG } from './i18n/index.js';
import { applyTheme, savedTheme } from './ui/theme.js';

applyTheme(savedTheme());
const app = new App(document.getElementById('app'));
let lang = DEFAULT_LANG;
try {
  const saved = localStorage.getItem('lang');
  if (saved && LANGS[saved]) lang = saved;
} catch {
  /* no storage: use the default language */
}
app.applyLang(lang);
app.showHome();
app.accounts.init(); // shows the guest profile, then checks whether somebody is signed in

// Installable + works offline after the first visit (only in the built game, not while developing)
if ('serviceWorker' in navigator && import.meta.env && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
