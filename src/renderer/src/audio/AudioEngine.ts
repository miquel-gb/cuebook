import {
  createPlayhead,
  loopEngaged,
  pause as pausePlayhead,
  play as playPlayhead,
  positionAt,
  seek as seekPlayhead,
  setLoop,
  stop as stopPlayhead,
  type Loop,
  type PlaybackStatus,
  type Playhead
} from './playhead'
import { dbFromLinear, peakOf } from './meter'
import { listOutputDevices, watchOutputDevices } from './outputDevices'

/** Returns the raw bytes of a track (MP3/WAV). The engine decodes and caches them. */
export type TrackLoader = (trackId: string) => Promise<ArrayBuffer>

export interface GoOptions {
  /** Start position in seconds. */
  from?: number
  /** Linear gain, 0–1. */
  volume?: number
  /** Fade applied to a track that is still playing. Defaults to QUICK_FADE_SECONDS. */
  fadePreviousSeconds?: number
  /** Vamp: repeat this section until `exitLoop()` is called. */
  loop?: Loop | null
}

export interface EngineSnapshot {
  status: PlaybackStatus
  trackId: string | null
  duration: number
  volume: number
  fading: boolean
  /** A vamp is active: the track repeats its loop until it is exited. */
  looping: boolean
  /** The output test beeps are sounding. */
  testing: boolean
  /** '' = system default output. */
  sinkId: string
  /** The selected output device is no longer present. */
  outputLost: boolean
  error: string | null
}

type Listener = (snapshot: EngineSnapshot) => void

interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
  buffer: AudioBuffer
}

/** Short ramp used on pause/seek/stop to avoid clicks. */
const DECLICK_SECONDS = 0.015
/** Fade used by the panic stop (Esc) and when a new GO replaces a playing track. */
export const QUICK_FADE_SECONDS = 0.5

/** Output test: three tones of about 3 s (left, right, both) at about -12 dBFS. */
const TEST_BEEP_SECONDS = 2.8
const TEST_BEEP_SPACING = 3
const TEST_BEEP_LEVEL = 0.25

/** Samples per level reading (about 23 ms at 44.1 kHz: catches every peak at 60 fps). */
const METER_BLOCK = 1024

type SinkAwareContext = AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }

/**
 * Single-voice playback engine on top of Web Audio.
 * Graph per voice: AudioBufferSourceNode -> voice GainNode (cue volume, fades) -> master GainNode -> output.
 * A source node can only be started once, so pause/seek create a fresh one at the stored position.
 */
export class AudioEngine {
  private readonly ctx: SinkAwareContext
  private readonly master: GainNode
  private readonly meters: AnalyserNode[]
  private readonly meterBuffer: Float32Array<ArrayBuffer>
  private readonly buffers = new Map<string, Promise<AudioBuffer>>()
  private readonly decoded = new Map<string, AudioBuffer>()
  private readonly listeners = new Set<Listener>()
  private readonly stopWatchingDevices: () => void

  private voice: Voice | null = null
  private playhead: Playhead = createPlayhead(0)
  private trackId: string | null = null
  private volume = 1
  private fading = false
  private testing = false
  /** Ends the running output test early; null when no test runs. */
  private stopTest: (() => void) | null = null
  /** Clock time of the last GO. */
  private goTime = 0
  private sinkId = ''
  private outputLost = false
  private error: string | null = null
  /** Increments on every GO/stop so a slow load cannot start a stale track. */
  private generation = 0
  private snapshot: EngineSnapshot
  private loadTrack: TrackLoader = () => Promise.reject(new Error('No track loader set'))

  constructor() {
    this.snapshot = this.buildSnapshot()
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    this.master = this.ctx.createGain()
    // Always stereo: mono tracks are spread to both sides (as the output did anyway), so the
    // level meter sees the same two channels the speakers get.
    this.master.channelCount = 2
    this.master.channelCountMode = 'explicit'
    this.master.channelInterpretation = 'speakers'
    this.master.connect(this.ctx.destination)

    // Level meter tap: the final signal, after cue volume and fades, split into L and R.
    // Analysers only read; they are not connected onwards and add nothing to the output.
    const splitter = this.ctx.createChannelSplitter(2)
    this.master.connect(splitter)
    this.meters = [this.ctx.createAnalyser(), this.ctx.createAnalyser()]
    this.meters.forEach((analyser, channel) => {
      analyser.fftSize = METER_BLOCK
      splitter.connect(analyser, channel)
    })
    this.meterBuffer = new Float32Array(METER_BLOCK)
    this.stopWatchingDevices = watchOutputDevices((devices) => {
      const lost = this.sinkId !== '' && !devices.some((d) => d.id === this.sinkId)
      if (lost !== this.outputLost) {
        this.outputLost = lost
        this.emit()
      }
    })
  }

  // ---- Loading -----------------------------------------------------------

  /**
   * Sets where track bytes come from. Cached buffers are kept, so track ids must stay unique
   * for the same audio; call `reset()` when switching to a different session.
   */
  setTrackLoader(loader: TrackLoader): void {
    this.loadTrack = loader
  }

  /** Stops playback and forgets every loaded track. */
  reset(): void {
    this.stop()
    this.buffers.clear()
    this.decoded.clear()
    this.trackId = null
    this.playhead = createPlayhead(0)
    this.emit()
  }

  /** Decodes a track (once) and caches the result. */
  load(trackId: string): Promise<AudioBuffer> {
    let pending = this.buffers.get(trackId)
    if (!pending) {
      pending = this.loadTrack(trackId).then((bytes) => this.ctx.decodeAudioData(bytes))
      const current = pending
      current.then(
        (buffer) => {
          if (this.buffers.get(trackId) === current) this.decoded.set(trackId, buffer)
        },
        () => this.buffers.delete(trackId)
      )
      this.buffers.set(trackId, pending)
    }
    return pending
  }

  /** The decoded audio of a track, if it is already in memory (e.g. to draw a waveform). */
  getBuffer(trackId: string): AudioBuffer | null {
    return this.decoded.get(trackId) ?? null
  }

  /** Keeps only these tracks (plus the current one) in memory and starts loading any missing. */
  preload(trackIds: string[]): void {
    const keep = new Set(trackIds)
    if (this.trackId) keep.add(this.trackId)
    for (const id of [...this.buffers.keys()]) {
      if (keep.has(id)) continue
      this.buffers.delete(id)
      this.decoded.delete(id)
    }
    for (const id of trackIds) this.load(id).catch(() => undefined)
  }

  // ---- Transport ---------------------------------------------------------

  /** Starts a track from the beginning (or `from`). A track already playing is faded out quickly. */
  async go(trackId: string, options: GoOptions = {}): Promise<void> {
    const generation = ++this.generation
    this.error = null
    let buffer: AudioBuffer
    try {
      buffer = await this.load(trackId)
      if (this.ctx.state !== 'running') await this.ctx.resume()
    } catch (err) {
      if (generation === this.generation) this.fail(`Could not load track: ${describe(err)}`)
      return
    }
    if (generation !== this.generation) return

    const fadePrevious = Math.max(
      DECLICK_SECONDS,
      options.fadePreviousSeconds ?? QUICK_FADE_SECONDS
    )
    this.releaseVoice(this.playhead.status === 'playing' ? fadePrevious : DECLICK_SECONDS)
    this.trackId = trackId
    this.goTime = this.now()
    this.volume = clampVolume(options.volume ?? 1)
    this.fading = false
    this.playhead = playPlayhead(
      createPlayhead(buffer.duration, options.loop ?? null),
      this.now(),
      options.from ?? 0
    )
    this.startVoice(buffer, this.playhead.offset)
    this.emit()
  }

  pause(): void {
    if (this.playhead.status !== 'playing') return
    this.generation++
    this.playhead = pausePlayhead(this.playhead, this.now())
    this.releaseVoice(DECLICK_SECONDS)
    this.fading = false
    this.emit()
  }

  async resume(): Promise<void> {
    if (this.playhead.status !== 'paused' || !this.trackId) return
    const generation = ++this.generation
    const buffer = await this.load(this.trackId)
    if (this.ctx.state !== 'running') await this.ctx.resume()
    if (generation !== this.generation || this.playhead.status !== 'paused') return
    this.playhead = playPlayhead(this.playhead, this.now())
    this.startVoice(buffer, this.playhead.offset)
    this.emit()
  }

  /** Moves to `seconds`. Keeps playing if it was playing. */
  seek(seconds: number): void {
    if (!this.trackId) return
    this.playhead = seekPlayhead(this.playhead, this.now(), seconds)
    if (this.playhead.status === 'playing' && this.voice) {
      const buffer = this.voice.buffer
      this.releaseVoice(DECLICK_SECONDS)
      this.fading = false
      this.startVoice(buffer, this.playhead.offset)
    }
    this.emit()
  }

  /** Immediate stop (with a de-click ramp). Also ends an output test. */
  stop(): void {
    this.stopTestTone()
    this.generation++
    this.releaseVoice(DECLICK_SECONDS)
    this.playhead = stopPlayhead(this.playhead)
    this.fading = false
    this.emit()
  }

  /** Fades the current voice to silence, then stops. */
  fadeOut(seconds: number = QUICK_FADE_SECONDS): void {
    const voice = this.voice
    if (!voice || this.playhead.status !== 'playing') return
    const t = this.now()
    const duration = Math.max(seconds, DECLICK_SECONDS)
    rampTo(voice.gain.gain, 0, t, duration)
    voice.source.stop(t + duration)
    this.fading = true
    this.emit()
  }

  /**
   * Leaves the vamp: the current pass plays on past the loop end to the rest of the track.
   * Works while paused too (resuming then plays straight on).
   */
  exitLoop(): void {
    if (!this.playhead.loop) return
    this.playhead = setLoop(this.playhead, this.now(), null)
    if (this.voice) this.voice.source.loop = false
    this.emit()
  }

  /**
   * Output check: a tone of about 3 s on the left, then the right, then both, through the
   * selected output (about 9 s in all). Refused while a cue is playing so it can never sound
   * during a show. Resolves when it ends or is stopped; false when refused.
   */
  async playTestTone(): Promise<boolean> {
    if (this.playhead.status === 'playing' || this.testing) return false
    if (this.ctx.state !== 'running') await this.ctx.resume()
    this.testing = true
    this.emit()
    const start = this.now() + 0.05
    const beeps = [
      { pan: -1, frequency: 660 },
      { pan: 1, frequency: 660 },
      { pan: 0, frequency: 880 }
    ]
    const nodes = beeps.map(({ pan, frequency }, i) => {
      const t = start + i * TEST_BEEP_SPACING
      const osc = this.ctx.createOscillator()
      osc.frequency.value = frequency
      const gain = this.ctx.createGain()
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(TEST_BEEP_LEVEL, t + 0.02)
      gain.gain.setValueAtTime(TEST_BEEP_LEVEL, t + TEST_BEEP_SECONDS - 0.05)
      gain.gain.linearRampToValueAtTime(0, t + TEST_BEEP_SECONDS)
      const panner = this.ctx.createStereoPanner()
      panner.pan.value = pan
      osc.connect(gain).connect(panner).connect(this.master)
      osc.start(t)
      osc.stop(t + TEST_BEEP_SECONDS)
      osc.onended = () => panner.disconnect()
      return { osc, gain }
    })
    const totalMs = (0.05 + (beeps.length - 1) * TEST_BEEP_SPACING + TEST_BEEP_SECONDS) * 1000
    await new Promise<void>((resolve) => {
      const timer = setTimeout(finish, totalMs)
      function finish(): void {
        clearTimeout(timer)
        resolve()
      }
      // Stopping early silences every tone (with a short ramp, no click) and ends the test.
      this.stopTest = () => {
        const t = this.now()
        for (const { osc, gain } of nodes) {
          rampTo(gain.gain, 0, t, DECLICK_SECONDS)
          try {
            osc.stop(t + DECLICK_SECONDS)
          } catch {
            // Already finished.
          }
        }
        finish()
      }
    })
    this.stopTest = null
    this.testing = false
    this.emit()
    return true
  }

  /** Ends the output test early, if it is running. */
  stopTestTone(): void {
    this.stopTest?.()
  }

  /** Cue volume, 0–1. Applies smoothly to the playing voice. */
  setVolume(volume: number): void {
    this.volume = clampVolume(volume)
    if (this.voice && !this.fading) rampTo(this.voice.gain.gain, this.volume, this.now(), 0.05)
    this.emit()
  }

  // ---- Output ------------------------------------------------------------

  async setOutputDevice(sinkId: string): Promise<void> {
    if (!this.ctx.setSinkId) {
      this.fail('Selecting an audio output is not supported here.')
      return
    }
    try {
      await this.ctx.setSinkId(sinkId)
      this.sinkId = sinkId
      const devices = await listOutputDevices()
      this.outputLost = sinkId !== '' && !devices.some((d) => d.id === sinkId)
      this.error = null
    } catch (err) {
      this.error = `Could not switch output: ${describe(err)}`
    }
    this.emit()
  }

  // ---- State -------------------------------------------------------------

  /** Current position in seconds. Cheap; call it every animation frame. */
  getPosition(): number {
    return positionAt(this.playhead, this.now())
  }

  /**
   * Peak level of the most recent audio block on each output channel, in dBFS ([left, right]).
   * This is what the app sends to the sound card, after cue volume and fades; anything after
   * it (Windows volume, interface gain, the desk) is not seen.
   */
  readLevels(): [number, number] {
    const [left, right] = this.meters.map((analyser) => {
      analyser.getFloatTimeDomainData(this.meterBuffer)
      return dbFromLinear(peakOf(this.meterBuffer))
    })
    return [left, right]
  }

  /**
   * Seconds since the last GO, in real time (pauses included). For a vamp this is how long
   * the section has been running, e.g. how long the intermission has lasted.
   */
  getElapsedSinceGo(): number {
    return this.playhead.status === 'stopped' ? 0 : this.now() - this.goTime
  }

  /** Immutable state; the same object is returned until something changes. */
  getSnapshot(): EngineSnapshot {
    return this.snapshot
  }

  private buildSnapshot(): EngineSnapshot {
    return {
      status: this.playhead.status,
      trackId: this.trackId,
      duration: this.playhead.duration,
      volume: this.volume,
      fading: this.fading,
      looping:
        this.playhead.status !== 'stopped' && loopEngaged(this.playhead.loop, this.playhead.offset),
      testing: this.testing,
      sinkId: this.sinkId,
      outputLost: this.outputLost,
      error: this.error
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async dispose(): Promise<void> {
    this.stop()
    this.stopWatchingDevices()
    this.listeners.clear()
    this.buffers.clear()
    this.decoded.clear()
    await this.ctx.close()
  }

  // ---- Internals ---------------------------------------------------------

  private now(): number {
    return this.ctx.currentTime
  }

  private startVoice(buffer: AudioBuffer, offset: number): void {
    const gain = this.ctx.createGain()
    gain.gain.value = this.volume
    gain.connect(this.master)
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    const { loop } = this.playhead
    if (loopEngaged(loop, offset)) {
      source.loop = true
      source.loopStart = loop.from
      source.loopEnd = loop.to
    }
    source.connect(gain)
    const voice: Voice = { source, gain, buffer }
    source.onended = () => {
      gain.disconnect()
      // Natural end of the track, or the end of a fade-out.
      if (this.voice !== voice) return
      this.voice = null
      this.playhead = stopPlayhead(this.playhead)
      this.fading = false
      this.emit()
    }
    source.start(0, offset)
    this.voice = voice
  }

  /** Detaches the current voice and lets it die out over `fadeSeconds`. */
  private releaseVoice(fadeSeconds: number): void {
    const voice = this.voice
    if (!voice) return
    this.voice = null
    const t = this.now()
    rampTo(voice.gain.gain, 0, t, fadeSeconds)
    try {
      voice.source.stop(t + fadeSeconds)
    } catch {
      // Already stopped.
    }
  }

  private fail(message: string): void {
    this.error = message
    this.emit()
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot()
    for (const listener of this.listeners) listener(this.snapshot)
  }
}

let sharedEngine: AudioEngine | null = null

/** The app plays through a single engine (one AudioContext) for its whole lifetime. */
export function getAudioEngine(): AudioEngine {
  sharedEngine ??= new AudioEngine()
  return sharedEngine
}

function rampTo(param: AudioParam, value: number, startTime: number, duration: number): void {
  param.cancelScheduledValues(startTime)
  param.setValueAtTime(param.value, startTime)
  param.linearRampToValueAtTime(value, startTime + duration)
}

function clampVolume(volume: number): number {
  return Number.isFinite(volume) ? Math.min(Math.max(volume, 0), 1) : 1
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
