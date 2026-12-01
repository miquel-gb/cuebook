// Generates the app icon (build/icon.png, build/icon.ico, resources/icon.png and the SVG used
// in the UI) from one design: an amber script page with ruled text lines and a play sign.
// Run with: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const AMBER = '#F2B84B'
const FOLD = '#C98E25'
const INK = '#1A1408'

/** Small sizes get fewer, thicker lines so they read as text instead of noise. */
function iconSvg({ small = false } = {}) {
  const lines = small
    ? [
        [118, 150, 190],
        [118, 236, 300],
        [118, 322, 250],
        [118, 408, 300]
      ].map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="34" rx="17" />`)
    : [
        [118, 150, 190],
        [118, 200, 270],
        [118, 250, 300],
        [118, 300, 250],
        [118, 350, 300],
        [118, 400, 280],
        [118, 450, 200]
      ].map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="20" rx="10" />`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <path d="M100 8h244l132 132v340a28 28 0 0 1-28 28H100a28 28 0 0 1-28-28V36a28 28 0 0 1 28-28z" fill="${AMBER}"/>
  <path d="M344 8v104a28 28 0 0 0 28 28h104z" fill="${FOLD}"/>
  <g fill="${INK}" opacity="0.2">${lines.join('')}</g>
  <path d="M206 196c0-16 17-26 31-18l136 80c14 8 14 28 0 36l-136 80c-14 8-31-2-31-18z" fill="${INK}"/>
</svg>`
}

function png(svg, size) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()
}

/** Windows .ico with PNG-compressed images (supported since Windows Vista). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i
    header.writeUInt8(size >= 256 ? 0 : size, entry)
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1)
    header.writeUInt8(0, entry + 2)
    header.writeUInt8(0, entry + 3)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(data.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += data.length
  })
  return Buffer.concat([header, ...images.map((i) => i.data)])
}

const large = iconSvg()
const small = iconSvg({ small: true })
mkdirSync('build', { recursive: true })
mkdirSync('resources', { recursive: true })
mkdirSync('src/renderer/src/assets', { recursive: true })

writeFileSync('build/icon.png', png(large, 512))
writeFileSync('resources/icon.png', png(large, 256))
writeFileSync('src/renderer/src/assets/app-icon.svg', large)
writeFileSync(
  'build/icon.ico',
  ico(
    [16, 24, 32, 48, 64, 128, 256].map((size) => ({
      size,
      data: png(size <= 32 ? small : large, size)
    }))
  )
)
console.log('Icons written: build/icon.png, build/icon.ico, resources/icon.png, app-icon.svg')

// Installer sidebar (welcome and finish pages): 164×314, 24-bit BMP as NSIS requires.
const SIDEBAR_W = 164
const SIDEBAR_H = 314
const sidebarSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDEBAR_W}" height="${SIDEBAR_H}" viewBox="0 0 ${SIDEBAR_W} ${SIDEBAR_H}">
  <rect width="100%" height="100%" fill="#0B0B0D"/>
  <rect x="0" y="${SIDEBAR_H - 6}" width="100%" height="6" fill="${AMBER}"/>
  <svg x="34" y="64" width="96" height="96" viewBox="0 0 512 512">${large.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
  <text x="82" y="196" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700" fill="#F4F1EA">Cuebook</text>
  <text x="82" y="218" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#9A968E">Backing tracks for the stage</text>
</svg>`

function bmp(svg, width, height) {
  const { pixels } = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: { loadSystemFonts: true }
  }).render()
  const rowSize = Math.ceil((width * 3) / 4) * 4
  const data = Buffer.alloc(rowSize * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4
      const dst = (height - 1 - y) * rowSize + x * 3 // BMP rows go bottom-up, in BGR order.
      data[dst] = pixels[src + 2]
      data[dst + 1] = pixels[src + 1]
      data[dst + 2] = pixels[src]
    }
  }
  const header = Buffer.alloc(54)
  header.write('BM', 0)
  header.writeUInt32LE(54 + data.length, 2)
  header.writeUInt32LE(54, 10)
  header.writeUInt32LE(40, 14)
  header.writeInt32LE(width, 18)
  header.writeInt32LE(height, 22)
  header.writeUInt16LE(1, 26)
  header.writeUInt16LE(24, 28)
  header.writeUInt32LE(data.length, 34)
  return Buffer.concat([header, data])
}

const sidebar = bmp(sidebarSvg, SIDEBAR_W, SIDEBAR_H)
writeFileSync('build/installerSidebar.bmp', sidebar)
writeFileSync('build/uninstallerSidebar.bmp', sidebar)
