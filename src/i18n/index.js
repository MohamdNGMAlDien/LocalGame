// Texts of the game in every language. To add a language: add a block here with the same keys (a test checks it).
// The screen asks for text with t('key') and never contains a sentence of its own.
// {name} marks a place where a value is inserted.

export const LANGS = {
  ar: {
    name: 'العربية',
    dir: 'rtl',
    text: {
      appName: 'نط الكلب',
      tagline: 'لعبة الخانات الخمس والعشرين',
      playLocal: 'لاعبان على جهاز واحد',
      playAI: 'ضد الحاسوب',
      playOnline: 'عبر الإنترنت',
      soon: 'قريباً',
      howTo: 'كيف تُلعب؟',
      close: 'إغلاق',
      player1: 'اللاعب الأول',
      player2: 'اللاعب الثاني',
      turnOf: 'الدور على {name}',
      mustContinue: 'تابع القفز بالقطعة نفسها',
      pieces: 'القطع: {n}',
      restart: 'إعادة',
      menu: 'القائمة',
      playAgain: 'العب مرة أخرى',
      winner: 'فاز {name}!',
      draw: 'تعادل',
      reasonEliminated: 'أُكلت كل قطع الخصم',
      reasonBlocked: 'الخصم لا يستطيع التحرك',
      reasonQuiet: 'لا أكل منذ وقت طويل',
      confirmRestart: 'ابدأ لعبة جديدة؟',
      yes: 'نعم',
      no: 'لا',
      version: 'الإصدار {id}',
      rulesTitle: 'القواعد',
      rules1: 'لكل لاعب 12 قطعة. الخانة الوسطى فارغة في البداية.',
      rules2: 'تتحرك القطعة خانة واحدة إلى خانة فارغة: للأعلى أو الأسفل أو اليمين أو اليسار، وليس قطرياً.',
      rules3: 'لأكل قطعة الخصم اقفز فوقها إلى الخانة الفارغة التي بعدها، أفقياً أو رأسياً.',
      rules4: 'الفائز من يأكل كل قطع خصمه.',
    },
  },
  en: {
    name: 'English',
    dir: 'ltr',
    text: {
      appName: 'Dog Jump',
      tagline: 'The 25-cell board game',
      playLocal: 'Two players, one device',
      playAI: 'Against the computer',
      playOnline: 'Online',
      soon: 'Soon',
      howTo: 'How to play',
      close: 'Close',
      player1: 'Player 1',
      player2: 'Player 2',
      turnOf: "{name}'s turn",
      mustContinue: 'Keep jumping with the same piece',
      pieces: 'Pieces: {n}',
      restart: 'Restart',
      menu: 'Menu',
      playAgain: 'Play again',
      winner: '{name} wins!',
      draw: 'Draw',
      reasonEliminated: "All the opponent's pieces were captured",
      reasonBlocked: 'The opponent cannot move',
      reasonQuiet: 'No capture for a long time',
      confirmRestart: 'Start a new game?',
      yes: 'Yes',
      no: 'No',
      version: 'Version {id}',
      rulesTitle: 'Rules',
      rules1: 'Each player has 12 pieces. The centre cell is empty at the start.',
      rules2: 'A piece moves one cell to an empty cell: up, down, left or right, never diagonally.',
      rules3: "To capture an opponent's piece, jump over it into the empty cell right behind it, horizontally or vertically.",
      rules4: "You win by capturing all of your opponent's pieces.",
    },
  },
};

export const DEFAULT_LANG = 'ar';
let current = DEFAULT_LANG;

export function setLang(code) {
  if (LANGS[code]) current = code;
  return current;
}
export const getLang = () => current;
export const dirOf = (code = current) => LANGS[code].dir;

/** t('turnOf', { name: 'Ali' }) -> the text in the current language. A missing key shows the key itself, never crashes. */
export function t(key, params = {}) {
  const raw = LANGS[current].text[key] ?? LANGS[DEFAULT_LANG].text[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? `{${k}}` : String(params[k])));
}
