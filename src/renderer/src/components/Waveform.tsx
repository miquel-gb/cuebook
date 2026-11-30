import { useEffect, useRef } from 'react'
import WaveSurfer from 'wavesurfer.js'
import { getAudioEngine } from '../audio/AudioEngine'

/** Number of peaks drawn; plenty for a bar a few hundred pixels wide. */
const PEAK_COUNT = 2000

/**
 * Waveform of the playing track, drawn by wavesurfer.js from audio the engine already decoded.
 * wavesurfer never plays anything: the engine owns playback and this view follows its position.
 */
export function Waveform(props: {
  trackId: string | null
  position: number
  /** Clicking seeks only when this is true (Show mode: paused). */
  seekable: boolean
  onSeek(seconds: number): void
}): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  const surfer = useRef<WaveSurfer | null>(null)
  const { trackId, position, seekable, onSeek } = props
  const onSeekRef = useRef(onSeek)

  useEffect(() => {
    onSeekRef.current = onSeek
  }, [onSeek])

  useEffect(() => {
    const buffer = trackId ? getAudioEngine().getBuffer(trackId) : null
    if (!container.current || !buffer) return
    const styles = getComputedStyle(document.documentElement)
    const ws = WaveSurfer.create({
      container: container.current,
      height: 56,
      waveColor: styles.getPropertyValue('--wave').trim() || '#4a4a52',
      progressColor: styles.getPropertyValue('--accent').trim() || '#f2b84b',
      cursorColor: styles.getPropertyValue('--text').trim() || '#e8e8ea',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      normalize: true,
      interact: false,
      peaks: [peaksOf(buffer, PEAK_COUNT)],
      duration: buffer.duration
    })
    ws.on('interaction', (time) => onSeekRef.current(time))
    surfer.current = ws
    return () => {
      surfer.current = null
      ws.destroy()
    }
  }, [trackId])

  useEffect(() => {
    surfer.current?.setOptions({ interact: seekable })
  }, [seekable, trackId])

  useEffect(() => {
    surfer.current?.setTime(position)
  }, [position])

  return <div ref={container} className={`waveform${seekable ? ' is-seekable' : ''}`} />
}

/** Max absolute sample per bucket, across channels. */
function peaksOf(buffer: AudioBuffer, count: number): Float32Array {
  const peaks = new Float32Array(count)
  const bucket = Math.max(1, Math.floor(buffer.length / count))
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < count; i++) {
      let max = 0
      const end = Math.min(data.length, (i + 1) * bucket)
      for (let j = i * bucket; j < end; j++) {
        const v = Math.abs(data[j])
        if (v > max) max = v
      }
      if (max > peaks[i]) peaks[i] = max
    }
  }
  return peaks
}
