// Line icons in the spirit of Segoe Fluent Icons (which only ships on Windows), drawn on a 20x20 grid.
const paths = {
  menu: '<path d="M3 5.5h14M3 10h14M3 14.5h14"/>',
  back: '<path d="M16.5 10h-13M8.5 5l-5 5 5 5"/>',
  home: '<path d="M3.5 9 10 3.5 16.5 9v7a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z"/>',
  table: '<rect x="3" y="3.5" width="14" height="13" rx="1.5"/><path d="M3 8h14M3 12.5h14M8 8v8.5"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H16v12H5.5A1.5 1.5 0 0 0 4 16.5zM4 16.5A1.5 1.5 0 0 0 5.5 18H16v-3"/>',
  calculator: '<rect x="4" y="2.5" width="12" height="15" rx="1.5"/><path d="M6.5 5.5h7v3h-7z"/><path d="M7 11.5h.01M10 11.5h.01M13 11.5h.01M7 14.5h.01M10 14.5h.01M13 14.5h.01" stroke-width="2"/>',
  convert: '<path d="M4 7h11.5M12.5 4l3 3-3 3M16 13H4.5M7.5 10l-3 3 3 3"/>',
  cards: '<rect x="3" y="5.5" width="11" height="11" rx="1.5"/><path d="M6.5 3h9a1.5 1.5 0 0 1 1.5 1.5v9"/>',
  plus: '<path d="M10 3.5v13M3.5 10h13"/>',
  settings: '<circle cx="10" cy="10" r="2.5"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/>',
  search: '<circle cx="8.5" cy="8.5" r="5"/><path d="m12.2 12.2 4.8 4.8"/>',
  chevron: '<path d="m6 8 4 4 4-4"/>',
  shuffle: '<path d="M3 6h3.5c2 0 3 1 4 3l1 2c1 2 2 3 4 3H17M3 14h3.5c1.2 0 2-.4 2.7-1.2M17 6h-1.5c-1.2 0-2 .4-2.7 1.2M15 4l2 2-2 2M15 12l2 2-2 2"/>',
  external: '<path d="M11 3.5h5.5V9M16.5 3.5 9 11M14 12v3.5a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H8"/>',
  star: '<path d="m10 2.8 2.2 4.6 5 .6-3.7 3.5.9 5-4.4-2.4-4.4 2.4.9-5L2.8 8l5-.6z"/>',
  more: '<path d="M5 10h.01M10 10h.01M15 10h.01" stroke-width="2.4"/>',
  note:'<path d="M4.5 3.5h11a1 1 0 0 1 1 1V12l-4.5 4.5h-7.5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z"/><path d="M16.5 12H13a1 1 0 0 0-1 1v3.5"/>',
  edit: '<path d="M13.5 3.5 16.5 6.5 7 16H4v-3z"/><path d="M11.5 5.5l3 3"/>',
  lock:'<rect x="4.5" y="9" width="11" height="8" rx="1.5"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9"/>',
  user: '<circle cx="10" cy="7" r="3.2"/><path d="M3.8 17c.8-3.2 3.3-5 6.2-5s5.4 1.8 6.2 5"/>',
  check: '<path d="m4.5 10.5 3.5 3.5 7.5-8"/>',
  dash: '<path d="M6 10h8"/>',
  copy: '<rect x="7" y="7" width="9.5" height="9.5" rx="1.5"/><path d="M13 7V4.5A1 1 0 0 0 12 3.5H4.5a1 1 0 0 0-1 1V12a1 1 0 0 0 1 1H7"/>',
  signout: '<path d="M8 16.5H4.5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1H8M13 6.5l3.5 3.5-3.5 3.5M16.5 10H8"/>',
  sparkle: '<path d="M10 2.5 11.8 8.2 17.5 10l-5.7 1.8L10 17.5l-1.8-5.7L2.5 10l5.7-1.8z"/>',
  balance: '<path d="M10 3v14M6 17h8M4 6h12M4 6l-2 5a2 2 0 0 0 4 0zM16 6l-2 5a2 2 0 0 0 4 0z"/>',
  gas: '<path d="M7.5 2.5h5M8.5 2.5v4.2L4.3 14a2 2 0 0 0 1.7 3h8a2 2 0 0 0 1.7-3l-4.2-7.3V2.5"/><path d="M6 12.5h8"/>',
  compare: '<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><path d="M10 3.5v13"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
  sort: '<path d="M6 4v12M3 13l3 3 3-3M14 16V4M11 7l3-3 3 3"/>',
  atom:'<ellipse cx="10" cy="10" rx="7.5" ry="3"/><ellipse cx="10" cy="10" rx="7.5" ry="3" transform="rotate(60 10 10)"/><ellipse cx="10" cy="10" rx="7.5" ry="3" transform="rotate(120 10 10)"/><circle cx="10" cy="10" r="1" fill="currentColor"/>',
};

export function icon(name, cls = 'icon') {
  const p = paths[name];
  if (!p) return '';
  return `<svg class="${cls}" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}
