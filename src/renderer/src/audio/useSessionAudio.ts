import { useMemo } from 'react'
import type { Track } from '../../../shared/session'
import { getAudioEngine, type TrackLoader } from './AudioEngine'

/**
 * Points the audio engine at the open session's media folder.
 *
 * Set during render, not in an effect: child components (the preview bar, the waveform) ask the
 * engine for audio in their own effects, which run before the parent's effects. Setting the
 * loader is idempotent, so doing it while rendering is safe.
 */
export function useSessionTrackLoader(tracks: Track[]): void {
  const loader = useMemo<TrackLoader>(() => {
    const files = new Map(tracks.map((t) => [t.id, t.file]))
    return async (trackId) => {
      const file = files.get(trackId)
      if (!file) throw new Error(`Unknown track ${trackId}`)
      const bytes = await window.api.readMedia(file)
      return bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer
    }
  }, [tracks])
  getAudioEngine().setTrackLoader(loader)
}
