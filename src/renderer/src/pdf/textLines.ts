import { Util, getDocument } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import type { ScriptText } from '../../../shared/script'
import type { TextLine } from '../../../shared/relocate'
import './pdfjs' // Sets up the pdf.js worker.

/**
 * Reads the text of a PDF as lines with their position on the page (normalized 0–1 from the
 * top-left corner), for matching an old and a new version of a script. A scanned PDF gives
 * no lines.
 */
export async function extractTextLines(
  bytes: Uint8Array,
  onPage?: (done: number, total: number) => void
): Promise<ScriptText> {
  const task = getDocument({ data: bytes.slice() })
  try {
    const doc = await task.promise
    const lines: TextLine[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const words = content.items
        .filter((item): item is TextItem => 'str' in item && item.str.trim().length > 0)
        .map((item) => {
          const [, , c, d, x, baseline] = Util.transform(viewport.transform, item.transform)
          const size = Math.hypot(c, d) || item.height || 1
          return { text: item.str, x, baseline, size, width: item.width * viewport.scale }
        })
        .sort((a, b) => a.baseline - b.baseline || a.x - b.x)

      // Words whose baselines are within half a letter height belong to the same line.
      const grouped: (typeof words)[] = []
      for (const word of words) {
        const line = grouped[grouped.length - 1]
        if (line && Math.abs(line[0].baseline - word.baseline) < line[0].size * 0.5) line.push(word)
        else grouped.push([word])
      }
      for (const group of grouped) {
        group.sort((a, b) => a.x - b.x)
        const left = group[0].x
        const right = Math.max(...group.map((w) => w.x + w.width))
        const size = Math.max(...group.map((w) => w.size))
        const top = Math.min(...group.map((w) => w.baseline - w.size))
        const text = group.reduce((acc, w, i) => {
          if (i === 0) return w.text
          const prev = group[i - 1]
          const gap = w.x - (prev.x + prev.width)
          return acc + (gap > size * 0.15 && !acc.endsWith(' ') ? ' ' : '') + w.text
        }, '')
        lines.push({
          page: n,
          x: left / viewport.width,
          y: top / viewport.height,
          width: (right - left) / viewport.width,
          height: size / viewport.height,
          text
        })
      }
      page.cleanup()
      onPage?.(n, doc.numPages)
    }
    return { lines, pageCount: doc.numPages }
  } finally {
    void task.destroy()
  }
}
