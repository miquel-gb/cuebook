import { useEffect } from 'react'
import type { Track } from '../../../shared/session'
import { getAudioEngine } from './AudioEngine'

/** Points the audio engine at the open session's media folder. */
export function useSessionTrackLoader(tracks: Track[]): void {
  useEffect(() => {
    const files = new Map(tracks.map((t) => [t.id, t.file]))
    getAudioEngine().setTrackLoader(async (trackId) => {
      const file = files.get(trackId)
      if (!file) throw new Error(`Unknown track ${trackId}`)
      const bytes = await window.api.readMedia(file)
      return bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer
    })
  }, [tracks])
}
