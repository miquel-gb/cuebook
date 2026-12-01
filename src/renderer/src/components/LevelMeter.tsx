import { useEffect, useRef } from 'react'
import { getAudioEngine } from '../audio/AudioEngine'
import {
  METER_HOT_DB,
  METER_WARN_DB,
  isClipping,
  meterPosition,
  silentChannel,
  stepChannel,
  type ChannelMeter
} from '../audio/meter'

/** Size of the clip light at the loud end of each bar, in CSS pixels. */
const CLIP_LIGHT = 4
const GAP = 2

/**
 * Stereo level meter of what the app sends to the sound card (after cue volume and fades).
 * Drawn on a canvas every frame without re-rendering React. Green, amber from -12 dBFS,
 * red from -3 dBFS; a peak-hold line; a clip light that stays on for a moment.
 */
export function LevelMeter({
  orientation
}: {
  orientation: 'vertical' | 'horizontal'
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const engine = getAudioEngine()
    const css = getComputedStyle(document.documentElement)
    const colour = (name: string, fallback: string): string =>
      css.getPropertyValue(name).trim() || fallback
    const green = colour('--playing', '#5cc8a0')
    const amber = colour('--accent', '#f2b84b')
    const red = colour('--danger', '#ff6b6b')
    const track = colour('--border', '#26262b')
    const vertical = orientation === 'vertical'

    let channels: ChannelMeter[] = [silentChannel(), silentChannel()]
    let last = performance.now()
    let frame = 0

    const draw = (): void => {
      const nowMs = performance.now()
      const dt = Math.min(0.25, (nowMs - last) / 1000)
      last = nowMs
      const now = nowMs / 1000
      const levels = engine.readLevels()
      channels = channels.map((m, i) => stepChannel(m, levels[i], dt, now))

      const ratio = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio)
      if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)

      channels.forEach((m, i) => {
        // Each channel: a bar from quiet to loud, then the clip light at the loud end.
        const thickness = ((vertical ? width : height) - GAP) / 2
        const across = i * (thickness + GAP)
        const length = (vertical ? height : width) - CLIP_LIGHT - GAP
        const rect = (from: number, to: number, fill: string): void => {
          context.fillStyle = fill
          if (vertical)
            context.fillRect(
              across,
              CLIP_LIGHT + GAP + length * (1 - to),
              thickness,
              length * (to - from)
            )
          else context.fillRect(length * from, across, length * (to - from), thickness)
        }

        rect(0, 1, track)
        const level = meterPosition(m.level)
        const warn = meterPosition(METER_WARN_DB)
        const hot = meterPosition(METER_HOT_DB)
        if (level > 0) rect(0, Math.min(level, warn), green)
        if (level > warn) rect(warn, Math.min(level, hot), amber)
        if (level > hot) rect(hot, level, red)

        const peak = meterPosition(m.peak)
        if (peak > 0.01) {
          const lineColour = m.peak >= METER_HOT_DB ? red : m.peak >= METER_WARN_DB ? amber : green
          rect(Math.max(0, peak - 0.025), peak, lineColour)
        }

        context.fillStyle = isClipping(m, now) ? red : track
        if (vertical) context.fillRect(across, 0, thickness, CLIP_LIGHT)
        else context.fillRect(width - CLIP_LIGHT, across, CLIP_LIGHT, thickness)
      })

      // Readable from tests and assistive tools without parsing pixels.
      canvas.dataset.levels = channels.map((m) => Math.round(m.level)).join(',')
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [orientation])

  return (
    <canvas
      ref={canvasRef}
      className={`level-meter is-${orientation}`}
      role="img"
      aria-label="Output level, left and right"
      title="Output level (L / R): what the app sends to the sound card"
    />
  )
}
