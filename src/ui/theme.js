// THE LOOK (colours) of the game. A theme is just a set of colour variables in styles.css, chosen by data-theme on the page.
// To add a theme: add a block in styles.css, a line here, and its name in the language files.
export const THEMES = Object.freeze([
  { id: 'night', nameKey: 'themeNight', meta: '#101a24', swatch: ['#1a2a38', '#f2b84b', '#4bc0d9'] },
  { id: 'sand', nameKey: 'themeSand', meta: '#f1e9db', swatch: ['#ead9ba', '#c9553c', '#1f6f78'] },
  { id: 'emerald', nameKey: 'themeEmerald', meta: '#0c1d18', swatch: ['#1f4b3d', '#f4eedd', '#ff7a66'] },
]);

export const DEFAULT_THEME = 'night';

export function savedTheme() {
  try {
    const id = localStorage.getItem('theme');
    if (THEMES.some((t) => t.id === id)) return id;
  } catch {
    /* no storage */
  }
  return DEFAULT_THEME;
}

export function applyTheme(id) {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  document.documentElement.dataset.theme = theme.id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.meta);
  try {
    localStorage.setItem('theme', theme.id);
  } catch {
    /* no storage: the choice lasts until the page closes */
  }
  return theme.id;
}
