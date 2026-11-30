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

export function formatTime(seconds: number): string {
  const total = Math.max(0, seconds)
  const minutes = Math.floor(total / 60)
  const rest = total - minutes * 60
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`
}
