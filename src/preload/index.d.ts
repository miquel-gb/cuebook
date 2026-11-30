import type { CueScriptApi } from '../shared/api'

declare global {
  interface Window {
    api: CueScriptApi
  }
}
