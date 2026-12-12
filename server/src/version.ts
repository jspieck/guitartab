/**
 * The server's version, same scheme as the app's `__APP_VERSION__` (`0.0.0+d314e4b`). The
 * bundle script (`scripts/build.mjs`) defines it from package.json and the commit; tests run
 * the sources, where it isn't defined.
 */
declare const __APP_VERSION__: string | undefined

export const SERVER_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0+dev'
