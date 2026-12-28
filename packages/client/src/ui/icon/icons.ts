/**
 * Rollisle icon set (UI redesign «Глина і мед 2.0», line A): 56 stroke icons on a 24 grid, drawn with currentColor.
 * The first 41 match the mockups' kit artboard; coin (neutral, no currency sign, texts T1) and alert were added for money and warnings,
 * eye for the board overview, external, mail, code and undo for «Документи» (round-5 audit ui-1 L7, ui-5 L5), and the 8 reactions plus mute replace system emoji (round-2 audit u1 M7, u5 L1).
 * Each value is the inner SVG markup of one icon (path, circle and rect only).
 */
export const ICON_PATHS = {
  trade: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  home: '<path d="M3 11l9-7 9 7v9H3zM9 20v-6h6v6"/>',
  build: '<path d="M14 4l6 6-3 3-6-6zM12.5 8.5L4 17v3h3l8.5-8.5"/>',
  gavel: '<path d="M13 5l6 6M11 7l6 6M14 10l-9 9M4 21h8"/>',
  log: '<path d="M6 4h12v16H6zM9 8h6M9 12h6M9 16h3"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  gear: '<path d="M19 10.1l2.4.1v3.6l-2.4.1-.8 1.7 1.8 1.8-2.6 2.6-1.8-1.8-1.7.8-.1 2.4h-3.6l-.1-2.4-1.7-.8-1.8 1.8L4 17.4l1.8-1.8-.8-1.7-2.4-.1v-3.6l2.4-.1.8-1.7L4 6.6 6.6 4l1.8 1.8 1.7-.8.1-2.4h3.6l.1 2.4 1.7.8L17.4 4 20 6.6l-1.8 1.8z"/><circle cx="12" cy="12" r="3"/>',
  cup: '<path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 14v4M8 20h8"/>',
  people:
    '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0112 0"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.2a4.6 4.6 0 015 4.8"/>',
  palette:
    '<path d="M12 3a9 9 0 100 18c1.6 0 2-1 2-2s-.6-1.6 0-2.4 2-.6 3.2-.6A3.8 3.8 0 0021 12a9 9 0 00-9-9z"/><path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01M12 12h.01"/>',
  key: '<circle cx="8" cy="14" r="4"/><path d="M11 11l8-8M16 6l3 3"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01M10 16h4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M14 5l-7 7 7 7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  crown: '<path d="M4 18h16M4 15l-1-8 5 4 4-6 4 6 5-4-1 8z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  sound: '<path d="M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  music:
    '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  vibrate: '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 9v6M20 9v6"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01"/>',
  flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>',
  exit: '<path d="M10 4H5v16h5M14 8l4 4-4 4M9 12h9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
  code: '<path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/>',
  undo: '<path d="M9 13L4 8l5-5M4 8h10a6 6 0 010 12h-4"/>',
  copy: '<rect x="8" y="8" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A1.5 1.5 0 016.5 5H15"/>',
  motion: '<path d="M4 12h9M4 7h5M4 17h5M15 7l5 5-5 5"/>',
  leaf: '<path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l7-7"/>',
  hand: '<path d="M8 12V6a1.5 1.5 0 013 0v5M11 11V5a1.5 1.5 0 013 0v6M14 11V7a1.5 1.5 0 013 0v8a6 6 0 01-6 6c-3 0-4-2-6-6l-1-2a1.5 1.5 0 012.5-1.5L8 13"/>',
  text: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
  globe:
    '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>',
  bulb: '<path d="M9 17h6M10 20h4M8 13a5.5 5.5 0 118 0c-.7.8-1 1.5-1 2.5H9c0-1-.3-1.7-1-2.5z"/>',
  zoom: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4M11 8.5v5M8.5 11h5"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  mute: '<path d="M4 10v4h3l5 4V6L7 10zM16 9.5l5 5M21 9.5l-5 5"/>',
  thumbsUp:
    '<path d="M7 11v9H4v-9zM7 11l4-7c1.6 0 2.6 1.2 2.1 3L12.4 10H18a2 2 0 012 2.4l-1.3 6A2 2 0 0116.7 20H7"/>',
  clap: '<path d="M8 12V6a1.5 1.5 0 013 0v5M11 11V5a1.5 1.5 0 013 0v6M14 11V7a1.5 1.5 0 013 0v8a6 6 0 01-6 6c-3 0-4-2-6-6l-1-2a1.5 1.5 0 012.5-1.5L8 13"/><path d="M19.5 4.5L21 3M20 8h1.8M17.5 3.5V2"/>',
  smile: '<circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M15 10h.01M8.5 14a4 4 0 007 0"/>',
  wow: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9.5h.01M15 9.5h.01"/><circle cx="12" cy="15" r="2"/>',
  sweat:
    '<circle cx="11" cy="13" r="7.5"/><path d="M8.5 11.5h.01M13.5 11.5h.01M8.5 15.5h5M19.5 3c1 1.4 1.5 2.3 1.5 3a1.5 1.5 0 01-3 0c0-.7.5-1.6 1.5-3z"/>',
  think:
    '<circle cx="12" cy="12" r="8.5"/><path d="M8 8.5l2.5-1M9.5 11h.01M15 10.5h.01M9.5 16l5-1.5"/>',
  party:
    '<path d="M4 20l4-11 7 7zM6.5 13.5l4 4"/><path d="M14 3v2M18.5 5.5L17 7M21 10h-2M12.5 8l1.5-1.5"/>',
  pray: '<path d="M12 4v10M12 4c-1.5 0-2 1-2 2.5V12l-4 4v4h4l2-3M12 4c1.5 0 2 1 2 2.5V12l4 4v4h-4l-2-3"/>',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];
