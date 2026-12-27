// Draws an avatar (see account/avatar.js) as a round picture of a given size.
import { describeAvatar } from '../account/avatar.js';

export function avatarView(avatar, name, size = 34) {
  const d = describeAvatar(avatar, name);
  const box = document.createElement('span');
  box.className = `avatar ${d.kind}`;
  box.style.width = box.style.height = `${size}px`;
  box.style.fontSize = `${Math.round(size * (d.kind === 'letter' ? 0.5 : 0.56))}px`;
  if (d.kind === 'photo') {
    const img = document.createElement('img');
    img.src = d.value;
    img.alt = '';
    box.appendChild(img);
  } else {
    box.style.background = d.color;
    box.textContent = d.value;
  }
  return box;
}
