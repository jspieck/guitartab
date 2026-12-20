import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

/**
 * Draws the installed app's icons (Big win 22) from `public/favicon.svg` with Playwright's
 * Chromium: `public/icons/icon-192.png`, `icon-512.png` (the rounded square, purpose "any"),
 * `maskable-512.png` (full bleed, the strings inside the 80 % safe zone, purpose "maskable")
 * and `apple-touch-icon.png` (180 px, full bleed: iOS rounds it). Run it after changing the
 * favicon:  node scripts/make-app-icons.mjs
 */

const favicon = readFileSync('public/favicon.svg', 'utf8')
// The favicon's strings and dots, without its rounded background.
const glyph = favicon.replace(/<rect[^>]*\/>/, '').replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '')
const background = /<rect[^>]*fill="([^"]+)"/.exec(favicon)?.[1] ?? '#2558c8'

/** Full bleed: a square of the background colour with the glyph scaled into the middle. */
const fullBleed = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="${background}"/>
  <g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${glyph}</g>
</svg>`

const ICONS = [
  { file: 'icon-192.png', size: 192, svg: favicon },
  { file: 'icon-512.png', size: 512, svg: favicon },
  { file: 'maskable-512.png', size: 512, svg: fullBleed(0.72) },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed(0.85) },
]

mkdirSync('public/icons', { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage()
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  const svg = icon.svg.replace('<svg ', `<svg width="${icon.size}" height="${icon.size}" `)
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`)
  const png = await page.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width: icon.size, height: icon.size },
  })
  writeFileSync(`public/icons/${icon.file}`, png)
  console.log(`public/icons/${icon.file} (${png.length} bytes)`)
}
await browser.close()
