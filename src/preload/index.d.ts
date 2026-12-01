import type { CuebookApi } from '../shared/api'

declare global {
  interface Window {
    api: CuebookApi
  }
}
