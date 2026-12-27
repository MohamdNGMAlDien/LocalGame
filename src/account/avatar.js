// THE AVATAR (profile picture) of a player. It is stored as a short text in the profile:
//   ''            none yet (the screen shows the first letter of the name)
//   'p:3'         one of the built-in pictures below (number = position in PRESETS)
//   'x:robot'     the computer
//   'data:image/jpeg;base64,...'  the player's own photo, cut square and shrunk to 96x96 so it stays small (about 4 KB)
export const PRESETS = ['🐺', '🦊', '🐯', '🦁', '🐼', '🐸', '🦉', '🐙', '🦄', '🐲', '🚀', '⭐'];
export const PRESET_COLORS = ['#5d6d7e', '#e07a5f', '#d9a441', '#c98a3c', '#7f8c8d', '#6aa84f', '#8d6e63', '#9b72cf', '#d98cb3', '#3d9970', '#3d85c6', '#c7a21a'];
export const ROBOT = 'x:robot';
export const MAX_AVATAR_LENGTH = 12000;
export const PHOTO_PREFIX = 'data:image/jpeg;base64,';

export function isValidAvatar(a) {
  if (a === undefined || a === null || a === '') return true;
  if (typeof a !== 'string') return false;
  if (a === ROBOT) return true;
  if (/^p:\d{1,2}$/.test(a)) return Number(a.slice(2)) < PRESETS.length;
  return a.startsWith(PHOTO_PREFIX) && a.length <= MAX_AVATAR_LENGTH;
}

/** What to draw: { kind: 'photo'|'emoji'|'letter', value, color } */
export function describeAvatar(avatar, name = '') {
  if (avatar && avatar.startsWith(PHOTO_PREFIX) && isValidAvatar(avatar)) return { kind: 'photo', value: avatar };
  if (avatar === ROBOT) return { kind: 'emoji', value: '🤖', color: '#5d6d7e' };
  if (avatar && /^p:\d+$/.test(avatar) && isValidAvatar(avatar)) {
    const i = Number(avatar.slice(2));
    return { kind: 'emoji', value: PRESETS[i], color: PRESET_COLORS[i] };
  }
  return { kind: 'letter', value: (String(name).trim()[0] || '?').toUpperCase(), color: '#5d6d7e' };
}

/** A picture file from the device -> small square avatar text (browser only). */
export async function fileToAvatar(file, size = 96) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close?.();
  for (const quality of [0.8, 0.6, 0.4]) {
    const text = canvas.toDataURL('image/jpeg', quality);
    if (text.length <= MAX_AVATAR_LENGTH) return text;
  }
  throw new Error('picture too big');
}
