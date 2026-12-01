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
