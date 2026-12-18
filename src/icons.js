// Inline SVG icon set — 24x24 stroke icons that inherit currentColor.
const S = (inner, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${inner}</svg>`;

export const ICONS = {
  bolt: S('<path d="M13 2 4.5 13.5H11L10 22l8.7-11.6H12L13 2Z" fill="currentColor" stroke="none"/>'),
  rotate: S('<rect x="7" y="2.8" width="10" height="18.4" rx="2.6"/><path d="M2.6 10.2A9.4 9.4 0 0 1 5 5.4M21.4 13.8A9.4 9.4 0 0 1 19 18.6"/><path d="M2.2 6.2v4.2h4.2M21.8 17.8v-4.2h-4.2"/>'),
  trophy: S('<path d="M7 4h10v4a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v1a3.5 3.5 0 0 0 3.5 3.5M17 6h3v1a3.5 3.5 0 0 1-3.5 3.5M12 13v4M8 21h8M9.5 17h5v4h-5z"/>'),
  stopwatch: S('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6M18.5 6.5l1.5-1.5"/>'),
  balloon: S('<ellipse cx="12" cy="9" rx="5.6" ry="7" fill="currentColor" stroke="none" opacity=".9"/><path d="M12 16v2M12 18c-1.5 1.4 1.5 2.6 0 4"/><path d="M9.6 6.2c.4-1 1.1-1.6 2-1.8" stroke="#fff" stroke-width="1.6"/>'),
  bird: S('<path d="M3.5 13c4.5 1 7.5 0 9.5-3 1-1.5 2.6-2.5 4.5-2.8 2.4-.3 4 1 4 3.2 0 1.6-.9 2.8-2.3 3.4l-3.4 1.4c-1 2.6-3 4.3-6.2 4.8-2.5.4-4.8-.5-6.4-2.5 2.4.1 4-.5 5-1.8-2.2.2-3.7-.6-4.7-2.7Z" fill="currentColor" fill-opacity=".22"/><circle cx="16.2" cy="10.6" r="1.1" fill="currentColor" stroke="none"/>'),
  bike: S('<circle cx="6" cy="16.5" r="4"/><circle cx="18" cy="16.5" r="4"/><path d="M6 16.5 10 8h4l4 8.5M10 8l3 8.5H6M14 8h3.5M12.5 5h2.5M9 6.5h3"/>'),
  sun: S('<circle cx="12" cy="12" r="4.4" fill="currentColor" stroke="none"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"/>'),
  moon: S('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8.2 8.2 0 1 0 10 10Z" fill="currentColor" fill-opacity=".25"/><path d="M16 4.5l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9.9-2Z" fill="currentColor" stroke="none"/>'),
  sunset: S('<path d="M5.5 16.5h13M3 20h18M7.5 13a4.5 4.5 0 0 1 9 0"/><path d="M12 3v3.5M5.6 6.2l2.2 2.2M18.4 6.2l-2.2 2.2"/>'),
  rocket: S('<path d="M12 2.5c3 1.6 5 4.8 5 8.5 0 2.1-.8 4-2 5.5H9c-1.2-1.5-2-3.4-2-5.5 0-3.7 2-6.9 5-8.5Z"/><circle cx="12" cy="9.5" r="1.6"/><path d="M9 16.5 6.5 20l3-.6M15 16.5l2.5 3.5-3-.6M12 16.5V22" stroke-width="1.8"/>'),
  banana: S('<path d="M4 17c3.5 3 9 3.2 13 1 1.6-.9 2.6-2.2 3-4-3.4.8-6.2.2-8-1.2C10 10.9 8.2 8.6 8.5 5 6 7.5 4 12 4 17Z" fill="currentColor" stroke="none"/><path d="M7.5 4.5c.5 1.2.6 2.2.3 3.2" stroke-width="2"/>'),
  shield: S('<path d="M12 2.8 4.5 6v6c0 4.6 3.2 7.8 7.5 9.2 4.3-1.4 7.5-4.6 7.5-9.2V6L12 2.8Z" fill="currentColor" fill-opacity=".22"/><path d="m9 12 2.2 2.2L15.4 10"/>'),
  turbo: S('<path d="M5 18c0-6 4-11 11-13-1 3-1 5 0 7 2-1 3-2 3-4 2 6-2 12-8 12H5Z" fill="currentColor" fill-opacity=".25"/><path d="M8 14c2-2.5 4.5-4 7.5-5" stroke-width="1.8"/>'),
  bubble: S('<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity=".22"/><circle cx="12" cy="12" r="8"/><path d="M8.2 10.5c.4-1.6 1.5-2.8 3.2-3.3" stroke-width="1.8"/><circle cx="15.8" cy="15" r="1" fill="currentColor" stroke="none"/>'),
  gear: S('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08A1.7 1.7 0 0 0 10.12 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51.88Z"/>'),
  sound: S('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'),
  mute: S('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
  help: S('<circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.9 2.9 0 1 1 4.3 2.5c-.9.5-1.5 1.1-1.5 2.2M12 17.2h.01"/>'),
  pause: S('<rect x="6" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor" stroke="none"/>'),
  play: S('<path d="M7 4.5v15l13-7.5L7 4.5Z" fill="currentColor" stroke="none"/>'),
  back: S('<path d="M15 5l-7 7 7 7"/>'),
  close: S('<path d="M6 6l12 12M18 6 6 18"/>'),
  arrowRight: S('<path d="M4 12h15M13 6l6 6-6 6"/>'),
  star: S('<path d="m12 2.6 2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45L2.6 9.45l6.5-.95L12 2.6Z" fill="currentColor" stroke="none"/>'),
  check: S('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  flag: S('<path d="M5 21V4M5 5h13l-3 4 3 4H5"/>'),
  drift: S('<path d="M4 16c4 3 9 3 12-1 1.2-1.6 1.8-3.4 1.8-5.5"/><path d="M14.5 5.5 18 9.5l4-3.6"/>'),
  music: S('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor" stroke="none"/><circle cx="17.5" cy="16" r="2.5" fill="currentColor" stroke="none"/>'),
  home: S('<path d="m3.5 11.5 8.5-8 8.5 8M5.5 10v9.5h13V10M10 19.5v-5.5h4v5.5"/>'),
  restart: S('<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4.5h4.5"/>'),
  exit: S('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'),
  target: S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  spark: S('<path d="M12 2.5 13.8 9l5.7 3-5.7 3-1.8 6.5L10.2 15 4.5 12l5.7-3L12 2.5Z" fill="currentColor" stroke="none"/>'),
  boost: S('<path d="M6 4v16l12-8L6 4Z" fill="currentColor" stroke="none" opacity=".3"/><path d="M4 6.5 7.5 12 4 17.5M10 5 14 12l-4 7M16 4v16"/>'),
  lock: S('<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  medal: S('<circle cx="12" cy="14.5" r="5.5" fill="currentColor" fill-opacity=".25"/><circle cx="12" cy="14.5" r="5.5"/><path d="m8.5 3 3.5 5 3.5-5M12 8v3"/><path d="m12 11.8 1 2 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3 1-2Z" fill="currentColor" stroke="none"/>'),
};

export function icon(name, cls = '') {
  return `<span class="ico ${cls}" data-icon="${name}">${ICONS[name] || ''}</span>`;
}

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    const n = el.getAttribute('data-icon');
    if (ICONS[n] && !el.querySelector('svg') && !el.classList.contains('ico')) el.innerHTML = ICONS[n];
  });
}

// Cute procedural animal face avatars for the six drivers
export function faceSvg(character, size = 44) {
  const ch = character;
  const c1 = ch.ui, c2 = ch.ui2;
  const fur = '#' + ch.fur.toString(16).padStart(6, '0');
  const fur2 = '#' + ch.fur2.toString(16).padStart(6, '0');
  const nose = '#' + ch.nose.toString(16).padStart(6, '0');
  let inner = '';
  const eye = (x, y, r = 2.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1F2038"/><circle cx="${x + r * 0.32}" cy="${y - r * 0.35}" r="${r * 0.36}" fill="#fff"/>`;
  switch (ch.species) {
    case 'cat':
      inner = `<path d="M13 22 10 5l13 7Z" fill="${fur}"/><path d="M51 22 54 5 41 12Z" fill="${fur}"/>
        <circle cx="32" cy="33" r="21" fill="${fur}"/><ellipse cx="32" cy="39" rx="12" ry="9" fill="${fur2}"/>
        <path d="m26 39 6 4 6-4-3-3h-6Z" fill="${fur}" opacity=".0"/>
        <path d="m22 27 8 2M42 27l-8 2" stroke="#5b2c13" stroke-width="2.4" stroke-linecap="round"/>
        ${eye(25, 31)} ${eye(39, 31)}<path d="m29.5 38.5 2.5 2 2.5-2-2.5-1.8Z" fill="${nose}"/><path d="M32 40.5c0 2.4-2.4 3.2-4.2 1.8M32 40.5c0 2.4 2.4 3.2 4.2 1.8" stroke="#5b2c13" stroke-width="1.8" fill="none" stroke-linecap="round"/>
        <path d="M9 35h9M10 40l8-1M55 35h-9M54 40l-8-1" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>`;
      break;
    case 'bunny':
      inner = `<ellipse cx="22" cy="13" rx="6.5" ry="14" fill="${fur}"/><ellipse cx="22" cy="13" rx="3.2" ry="9" fill="${'#' + ch.nose.toString(16).padStart(6, '0')}" opacity=".45"/>
        <ellipse cx="42" cy="13" rx="6.5" ry="14" fill="${fur}"/><ellipse cx="42" cy="13" rx="3.2" ry="9" fill="${'#' + ch.nose.toString(16).padStart(6, '0')}" opacity=".45"/>
        <circle cx="32" cy="35" r="19" fill="${fur}"/>
        ${eye(25, 33)} ${eye(39, 33)}<ellipse cx="32" cy="41" rx="8" ry="6" fill="#fff"/><path d="m30 38.5 2 1.8 2-1.8-2-1.5Z" fill="${nose}"/><path d="M32 40.5v2.2M32 42.7c-1.4 1.5-3.4 1-4-.3M32 42.7c1.4 1.5 3.4 1 4-.3" stroke="#8a4b5c" stroke-width="1.7" fill="none" stroke-linecap="round"/>
        <circle cx="20" cy="40" r="3.4" fill="${c2}" opacity=".5"/><circle cx="44" cy="40" r="3.4" fill="${c2}" opacity=".5"/>`;
      break;
    case 'frog':
      inner = `<circle cx="32" cy="35" r="20" fill="${c1}"/><circle cx="21" cy="19" r="9" fill="${c1}"/><circle cx="43" cy="19" r="9" fill="${c1}"/>
        <circle cx="21" cy="19" r="6" fill="#fff"/><circle cx="43" cy="19" r="6" fill="#fff"/>${eye(22, 20, 2.8)} ${eye(42, 20, 2.8)}
        <ellipse cx="32" cy="41" rx="10" ry="7" fill="${fur2}"/>
        <path d="M17 37c8 6 22 6 30 0" stroke="#2f6f22" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <circle cx="25" cy="35" r="1.4" fill="#2f6f22"/><circle cx="39" cy="35" r="1.4" fill="#2f6f22"/>
        <path d="M13 31c-2-1-2-3 0-4M51 31c2-1 2-3 0-4" stroke="${c2}" stroke-width="2.2" stroke-linecap="round"/>`;
      break;
    case 'dog':
      inner = `<ellipse cx="13" cy="32" rx="8" ry="15" fill="#b9763a"/><ellipse cx="51" cy="32" rx="8" ry="15" fill="#b9763a"/>
        <circle cx="32" cy="32" r="20" fill="${fur}"/><ellipse cx="32" cy="40" rx="12" ry="9.5" fill="${fur2}"/>
        <path d="M20 28c3-2 7-2 9 0M44 28c-3-2-7-2-9 0" stroke="#5a3318" stroke-width="0" />
        ${eye(25, 30)} ${eye(39, 30)}<ellipse cx="32" cy="37.5" rx="4" ry="3" fill="#3B2A2A"/><path d="M32 40.5v2.2M32 42.7c-1.6 1.8-4 1.2-4.6-.2M32 42.7c1.6 1.8 4 1.2 4.6-.2" stroke="#5a3318" stroke-width="1.8" fill="none" stroke-linecap="round"/>
        <path d="M29 47c1.6 2.2 4.4 2.2 6 0" stroke="${c2}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
      break;
    case 'panda':
      inner = `<circle cx="16" cy="16" r="8" fill="#2B2445"/><circle cx="48" cy="16" r="8" fill="#2B2445"/>
        <circle cx="32" cy="33" r="21" fill="#fff"/>
        <ellipse cx="23" cy="31" rx="6.2" ry="7.6" fill="#2B2445" transform="rotate(-18 23 31)"/><ellipse cx="41" cy="31" rx="6.2" ry="7.6" fill="#2B2445" transform="rotate(18 41 31)"/>
        <circle cx="23.5" cy="31" r="2.5" fill="#fff"/><circle cx="40.5" cy="31" r="2.5" fill="#fff"/><circle cx="24" cy="31" r="1.3" fill="#1F2038"/><circle cx="40" cy="31" r="1.3" fill="#1F2038"/>
        <ellipse cx="32" cy="39.5" rx="4" ry="2.8" fill="#2B2445"/><path d="M32 42.3v1.8M32 44.1c-1.4 1.6-3.6 1.1-4.2-.2M32 44.1c1.4 1.6 3.6 1.1 4.2-.2" stroke="#2B2445" stroke-width="1.8" fill="none" stroke-linecap="round"/>
        <circle cx="19" cy="42" r="3.2" fill="${c2}" opacity=".55"/><circle cx="45" cy="42" r="3.2" fill="${c2}" opacity=".55"/>`;
      break;
        case 'pelican':
      inner = `<circle cx="32" cy="34" r="20" fill="${c1}"/>
        <path d="M12 27c8-9 32-9 40 0" stroke="#22B8CF" stroke-width="8" fill="none" stroke-linecap="round"/>
        <ellipse cx="32" cy="28" rx="20" ry="6" fill="#22B8CF"/>
        ${eye(23.5, 33)} ${eye(40.5, 33)}
        <path d="M40 36c14 1 17 11 5 18-7 4-16 5-21 2 6-6 3-12 16-14Z" fill="#FF9A4D"/>
        <path d="M22 37h32c6 0 8 5 3 7H25c-4 0-5-5-3-7Z" fill="#FFB020"/>
        <path d="M50 42c3 1 5 3 4 6-3-2-5-3-7-3Z" fill="#FF7A2F"/>
        <circle cx="17" cy="42" r="3.2" fill="${c2}" opacity=".5"/><circle cx="47" cy="42" r="3.2" fill="${c2}" opacity=".45"/>`;
      break;
default: // penguin
      inner = `<circle cx="32" cy="33" r="21" fill="${fur}"/><ellipse cx="32" cy="37" rx="14.5" ry="15" fill="#fff"/>
        ${eye(24, 30)} ${eye(40, 30)}<path d="m32 35-4.6 4.6 9-1.8Z" fill="#FFB703"/>
        <path d="M26 46c3.6 2.6 8.4 2.6 12 0" stroke="#2B335E" stroke-width="2" fill="none" stroke-linecap="round"/>
        <circle cx="20" cy="39" r="3.4" fill="${c2}" opacity=".55"/><circle cx="44" cy="39" r="3.4" fill="${c2}" opacity=".55"/>
        <path d="M26 12c1.6-5 5.6-6 7.4-3.2" stroke="${c2}" stroke-width="3.4" stroke-linecap="round" fill="none"/>`;
  }
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" class="face" aria-hidden="true">${inner}</svg>`;
}