import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export type PdfDocument = PDFDocumentProxy

/** Page size in PDF points at scale 1. */
export interface PageSize {
  width: number
  height: number
}

export interface OpenedPdf {
  doc: PdfDocument
  sizes: PageSize[]
}

/**
 * Starts loading a PDF from memory. The bytes are copied because pdf.js transfers them to its
 * worker. `destroy` frees the document and its worker data, also while still loading.
 */
export function openPdf(bytes: Uint8Array): { promise: Promise<OpenedPdf>; destroy(): void } {
  const task = getDocument({ data: bytes.slice() })
  const promise = task.promise.then(async (doc) => {
    const sizes: PageSize[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const { width, height } = page.getViewport({ scale: 1 })
      sizes.push({ width, height })
    }
    return { doc, sizes }
  })
  return { promise, destroy: () => void task.destroy() }
}
