import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import RegionsPlugin, { type Region } from 'wavesurfer.js/plugins/regions'
import { getAudioEngine } from '../audio/AudioEngine'
import type { Loop } from '../audio/playhead'

/** Number of peaks drawn; plenty for a bar a few hundred pixels wide. */
const PEAK_COUNT = 4000

interface WaveformProps {
  trackId: string | null
  position: number
  /** Clicking seeks only when this is true. */
  seekable: boolean
  onSeek(seconds: number): void
  /** Loop (vamp) region to show. */
  loop?: Loop | null
  /** Start marker to show (cue start offset). */
  startSeconds?: number | null
  /** Edit mode: markers can be dragged and the loop resized. */
  editable?: boolean
  onLoopChange?(loop: Loop): void
  onStartChange?(seconds: number): void
  /** Pixels per second; 0 fits the whole track. */
  zoom?: number
  height?: number
}

/**
 * Waveform drawn by wavesurfer.js from audio the engine already decoded. wavesurfer never plays
 * anything: the engine owns playback and this view follows its position.
 */
export function Waveform(props: WaveformProps): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  const surfer = useRef<WaveSurfer | null>(null)
  const regions = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null)
  const callbacks = useRef(props)
  const [readyTrack, setReadyTrack] = useState<string | null>(null)
  const { trackId, position, seekable, loop, startSeconds, editable, zoom = 0, height = 56 } = props

  useEffect(() => {
    callbacks.current = props
  })

  useEffect(() => {
    const buffer = trackId ? getAudioEngine().getBuffer(trackId) : null
    if (!container.current || !buffer || !trackId) return
    const styles = getComputedStyle(document.documentElement)
    const plugin = RegionsPlugin.create()
    const ws = WaveSurfer.create({
      container: container.current,
      height,
      waveColor: styles.getPropertyValue('--wave').trim() || '#4a4a52',
      progressColor: styles.getPropertyValue('--accent').trim() || '#f2b84b',
      cursorColor: styles.getPropertyValue('--text').trim() || '#e8e8ea',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      normalize: true,
      interact: false,
      autoScroll: true,
      autoCenter: false,
      peaks: [peaksOf(buffer, PEAK_COUNT)],
      duration: buffer.duration,
      plugins: [plugin]
    })
    ws.on('interaction', (time) => callbacks.current.onSeek(time))
    plugin.on('region-updated', (region: Region) => {
      if (region.id === 'loop')
        callbacks.current.onLoopChange?.({ from: region.start, to: region.end })
      if (region.id === 'start') callbacks.current.onStartChange?.(region.start)
    })
    surfer.current = ws
    regions.current = plugin
    setReadyTrack(trackId)
    return () => {
      surfer.current = null
      regions.current = null
      setReadyTrack(null)
      ws.destroy()
    }
  }, [trackId, height])

  // Markers: cue start and loop region.
  useEffect(() => {
    const plugin = regions.current
    if (!plugin || readyTrack !== trackId) return
    plugin.clearRegions()
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    if (loop) {
      plugin.addRegion({
        id: 'loop',
        start: loop.from,
        end: loop.to,
        color: 'rgba(92, 200, 160, 0.22)',
        content: label('Loop', true),
        drag: !!editable,
        resize: !!editable,
        minLength: 0.1
      })
    }
    if (startSeconds !== null && startSeconds !== undefined && (startSeconds > 0 || editable)) {
      plugin.addRegion({
        id: 'start',
        start: startSeconds,
        color: accent || '#f2b84b',
        content: label('Start'),
        drag: !!editable,
        resize: false
      })
    }
  }, [readyTrack, trackId, loop, startSeconds, editable])

  useEffect(() => {
    surfer.current?.setOptions({ interact: seekable })
  }, [seekable, readyTrack])

  useEffect(() => {
    if (readyTrack === null) return
    try {
      surfer.current?.zoom(zoom)
    } catch {
      // Not ready yet; the next render applies it.
    }
  }, [zoom, readyTrack])

  useEffect(() => {
    surfer.current?.setTime(position)
  }, [position, readyTrack])

  return (
    <div
      ref={container}
      className={`waveform${seekable ? ' is-seekable' : ''}`}
      style={{ height }}
    />
  )
}

/** Region label; `bottom` keeps it clear of the start marker label. */
function label(text: string, bottom = false): HTMLElement {
  const el = document.createElement('span')
  el.className = 'waveform-label'
  el.textContent = text
  el.style.cssText = `font-size:10px;font-weight:700;padding:1px 4px;color:#e8e8ea;${bottom ? 'position:absolute;bottom:0;left:0' : ''}`
  return el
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
