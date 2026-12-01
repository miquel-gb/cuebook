import { useEffect, useState, useSyncExternalStore } from 'react'
import { getAudioEngine, type AudioEngine, type EngineSnapshot } from './AudioEngine'

/** The shared engine plus its current state; re-renders when the state changes. */
export function useAudioEngine(): { engine: AudioEngine; snapshot: EngineSnapshot } {
  const engine = getAudioEngine()
  const snapshot = useSyncExternalStore(
    (onChange) => engine.subscribe(onChange),
    () => engine.getSnapshot()
  )
  return { engine, snapshot }
}

/** Position in seconds, refreshed every animation frame. */
export function usePlaybackPosition(engine: AudioEngine): number {
  const [position, setPosition] = useState(0)
  useEffect(() => {
    let frame = 0
    const tick = (): void => {
      setPosition(engine.getPosition())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [engine])
  return position
}

/** Seconds since the last GO (pauses included), refreshed every animation frame. */
export function useElapsedSinceGo(engine: AudioEngine): number {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    let frame = 0
    const tick = (): void => {
      setElapsed(engine.getElapsedSinceGo())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [engine])
  return elapsed
}

/** Wall-clock style for long spans: 12:34, or 1:02:03 past an hour. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, seconds)
  const minutes = Math.floor(total / 60)
  const rest = total - minutes * 60
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`
}
