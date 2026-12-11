// Small, hand-drawn glyphs for the menu and HUD.
const blade = `
<path fill="#f1fbff" d="M5 4 17 7 43 34 34 43 8 16Z"/><path fill="#96b9d1" stroke="none" d="M9 10 39 38 34 41 10 15Z"/>
<path fill="#be6235" d="m35 42 8-7 14 15-7 7z"/><path fill="#ffb628" d="m27 48-3-4 18-21 6 4-4 7-11 11z"/><path fill="#ffef7a" stroke-width="1" d="m28 44 14-17 1 2-12 14Z"/><path fill="#ffbf31" d="m46 55 9-9 5 5-9 9z"/>`;

const art = {
  kit: `<path d="M22 18v-6a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6" stroke-width="6"/><rect x="4" y="16" width="56" height="40" rx="6" fill="#b86629"/><path d="M12 19h40v33H12Z" stroke="none" fill="#e79639"/><path d="M6 22h52M4 33h56M14 16v40m36-40v40"/><path fill="#fff2a1" d="M26 27h12v12H26z"/>`,
  swords: `<g transform="translate(64 0) scale(-1 1)">${blade}</g>${blade}`,
  duo: `<g fill="#82c7ff"><path d="M31 49c-2-10 4-19 13-19s15 7 16 16c-4 4-14 6-29 3Z"/><circle cx="44" cy="21" r="11"/></g><g fill="#fffbeb"><path d="M3 52c0-12 8-21 20-21s19 8 20 21c-6 6-34 7-40 0Z"/><circle cx="23" cy="20" r="14"/></g><path d="M14 19c0-4 3-7 7-7m-11 36q1-6 6-8" stroke="#fff" stroke-width="4"/><path d="M7 51q18 4 31-4l1 4q-12 6-32 0 M13 24q9 7 19-4Q29 36 13 24" fill="#b9d2ec" stroke="none"/>`,
  bot: `<path d="M32 10v12" fill="none" stroke-width="5"/><circle cx="32" cy="9" r="6" fill="#ff5951"/><rect x="3" y="29" width="58" height="17" rx="4" fill="#ffa318"/><rect x="10" y="18" width="44" height="36" rx="10" fill="#f9feff"/><path d="M12 39q6 12 39 1v6q-1 6-8 6H21q-9 0-9-9" stroke="none" fill="#abbfdc"/><rect x="16" y="26" width="32" height="17" rx="7" fill="#233851"/><path d="M25 32v5m14-5v5" stroke="#92fffa" stroke-width="5"/>`,
  sound: `<path d="M8 25h10l14-12v38L18 39H8Z" fill="currentColor"/><path d="M41 23q9 9 0 18M49 15q16 17 0 34" stroke-width="6"/>`,
  muted: `<path d="M8 25h10l14-12v38L18 39H8Z" fill="currentColor"/><path stroke-width="6" d="m42 24 14 16m0-16L42 40"/>`,
  settings: `<path fill="currentColor" fill-rule="evenodd" d="m26 5 12 0 2 7 5 3 7-2 6 10-5 5v8l5 5-6 10-7-2-5 3-2 7H26l-2-7-5-3-7 2-6-10 5-5v-8l-5-5 6-10 7 2 5-3zm6 16a11 11 0 1 0 .1 22A11 11 0 0 0 32 21Z"/>`,
  book: `<path d="M5 15Q17 10 32 18 46 10 59 15v37Q47 47 32 54 18 47 5 52Z" fill="#fffcdf"/><path d="M32 18v35M12 24q6-2 13 1m-13 8q6-2 13 1m14-9q6-3 13-1m-13 10q6-3 13-1" stroke-width="3"/>`,
  copy: `<rect x="21" y="20" width="34" height="36" rx="5"/><path d="M12 42H9V12q0-5 6-5h26v5"/>`,
  close: '<path d="m16 16 32 32m-32 0 32-32" stroke-width="9"/>',
  arrow: '<path d="M8 32h45M37 16l17 16-17 16" stroke-width="8"/>',
  back: '<path d="M56 32H11M27 16 10 32l17 16" stroke-width="8"/>',
  check: '<path d="M10 35l14 14L54 14" stroke-width="8"/>',
  pause:
    '<rect x="13" y="9" width="14" height="46" rx="3" fill="currentColor"/><rect x="37" y="9" width="14" height="46" rx="3" fill="currentColor"/>',
  skip: '<path d="M11 13v38l29-19Z" fill="currentColor"/><path d="M50 14v36" stroke-width="8"/>',
  help: '<circle cx="32" cy="32" r="25" fill="#fffbed"/><path d="M22 24a10 10 0 1 1 15 9q-5 3-5 5m0 9v.5" stroke-width="7"/>',
  jump: '<path d="M32 54V11M14 30l18-19 18 19" stroke-width="8"/>',
  target:
    '<circle cx="32" cy="32" r="20"/><circle cx="32" cy="32" r="6"/><path d="M32 3v15m0 28v15M3 32h15m28 0h15"/>',
  wind: '<path d="M5 22h23c13 0 9-18-1-12l-2 2M4 33h44c17 0 12-24-1-15l-2 2M8 44h25c13 0 8 19-2 12l-2-2" stroke-width="6"/>',
};
export type Icon = keyof typeof art;
export const svg = (name: Icon) =>
  `<svg class="icon icon-${name}" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${art[name]}</svg>`;
