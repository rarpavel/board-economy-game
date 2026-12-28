/**
 * The Ukrainian pack: the release pack with the rendered building art, which the dev server serves too (vite.config.ts
 * skinsDev). In a file of its own: loadSkin.ts imports PixiJS, and the hub, which only needs the path, must not.
 */
export const DEV_SKIN_URL = '/skins/ua/1.2.0/';
