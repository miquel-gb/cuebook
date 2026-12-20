import { z } from 'zod'

/**
 * On-disk format of a session folder:
 *
 *   MyShows/MyMusical/
 *     session.json   the show (validated by SessionSchema)
 *     state.json     UI position to restore after a restart (StateSchema)
 *     media/         copies of the PDF and audio files
 *     backups/       rotating copies of session.json
 */

export const SCHEMA_VERSION = 1

export const SESSION_FILE = 'session.json'
export const STATE_FILE = 'state.json'
export const MEDIA_DIR = 'media'
export const BACKUP_DIR = 'backups'

/** Extension of exported session archives (a ZIP of session.json + media/). */
export const ARCHIVE_EXTENSION = 'cuebook'

/** Archives exported before the rename to Cuebook; still importable. */
export const LEGACY_ARCHIVE_EXTENSIONS = ['cueshow']

const Id = z.string().min(1).max(64)

/** A file inside the session's media folder, e.g. "media/9f3c.mp3". Never absolute, never nested. */
export const MediaPath = z
  .string()
  .regex(/^media\/[A-Za-z0-9._-]+$/, 'Must be a file directly inside media/')
  .refine((p) => !p.includes('..'), 'Must not contain ".."')

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/, 'Must be a lowercase hex SHA-256')
const Unit = z.number().min(0).max(1)
const Seconds = z.number().min(0)

export const PdfRefSchema = z.object({
  file: MediaPath,
  originalName: z.string(),
  sha256: Sha256
})

export const TrackSchema = z.object({
  id: Id,
  file: MediaPath,
  originalName: z.string(),
  sha256: Sha256
})

/** Position on a PDF page; x and y are normalized 0–1 from the top-left corner. */
export const AnchorSchema = z.object({
  page: z.number().int().min(1),
  x: Unit,
  y: Unit
})

export const LoopSchema = z
  .object({ from: Seconds, to: Seconds })
  .refine((l) => l.to > l.from, 'Loop end must be after its start')

export const CueSchema = z.object({
  id: Id,
  /** Free text so numbers like "12A" work. */
  number: z.string(),
  name: z.string(),
  trackId: Id,
  /** null until the cue is placed on the script. */
  anchor: AnchorSchema.nullable(),
  startSeconds: Seconds,
  volume: Unit,
  fadeOutSeconds: Seconds,
  loop: LoopSchema.nullable(),
  note: z.string(),
  /** Fixed on the script: cannot be dragged or moved (default off; older files lack it). */
  locked: z.boolean().default(false),
  /** Placed at a guess when the script PDF was replaced; someone should check it. */
  review: z.boolean().optional()
})

export const NoteAnnotationSchema = z.object({
  id: Id,
  type: z.literal('note'),
  page: z.number().int().min(1),
  x: Unit,
  y: Unit,
  text: z.string(),
  locked: z.boolean().default(false),
  /** Placed at a guess when the script PDF was replaced; someone should check it. */
  review: z.boolean().optional()
})

/** Extend with highlights and zones later by adding members to the union. */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'] as const

/** Rectangle over part of a page; x/y is the top-left corner, all values normalized 0–1. */
export const HighlightAnnotationSchema = z
  .object({
    id: Id,
    type: z.literal('highlight'),
    page: z.number().int().min(1),
    x: Unit,
    y: Unit,
    width: Unit,
    height: Unit,
    color: z.enum(HIGHLIGHT_COLORS),
    locked: z.boolean().default(false),
    /** Placed at a guess when the script PDF was replaced; someone should check it. */
    review: z.boolean().optional()
  })
  .refine((h) => h.x + h.width <= 1.0001 && h.y + h.height <= 1.0001, 'Must fit on the page')

export const AnnotationSchema = z.discriminatedUnion('type', [
  NoteAnnotationSchema,
  HighlightAnnotationSchema
])

export const SessionSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: Id,
    name: z.string().min(1),
    pdf: PdfRefSchema.nullable(),
    tracks: z.array(TrackSchema),
    /** Array order is the running order of the show. */
    cues: z.array(CueSchema),
    annotations: z.array(AnnotationSchema)
  })
  .superRefine((session, ctx) => {
    const trackIds = new Set<string>()
    session.tracks.forEach((track, i) => {
      if (trackIds.has(track.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate track id ${track.id}`,
          path: ['tracks', i, 'id']
        })
      }
      trackIds.add(track.id)
    })
    const cueIds = new Set<string>()
    session.cues.forEach((cue, i) => {
      if (cueIds.has(cue.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate cue id ${cue.id}`,
          path: ['cues', i, 'id']
        })
      }
      cueIds.add(cue.id)
      if (!trackIds.has(cue.trackId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Unknown track ${cue.trackId}`,
          path: ['cues', i, 'trackId']
        })
      }
    })
  })

/** UI position only. Never contains anything that could start playback. */
export const StateSchema = z.object({
  /** Selected cue in Edit mode, standby cue in Show mode. */
  lastCueId: Id.nullable(),
  page: z.number().int().min(1),
  zoom: z.number().positive(),
  /** Reopen in the same mode after a crash (always paused, nothing fired). */
  mode: z.enum(['edit', 'show']).default('edit'),
  /** Show mode: after GO, scroll the script to the next cue. Off, so the operator can follow the song. */
  followScript: z.boolean().default(false)
})

export type PdfRef = z.infer<typeof PdfRefSchema>
export type Track = z.infer<typeof TrackSchema>
export type Anchor = z.infer<typeof AnchorSchema>
export type Cue = z.infer<typeof CueSchema>
export type Annotation = z.infer<typeof AnnotationSchema>
export type NoteAnnotation = z.infer<typeof NoteAnnotationSchema>
export type HighlightAnnotation = z.infer<typeof HighlightAnnotationSchema>
export type HighlightColor = HighlightAnnotation['color']
export type Session = z.infer<typeof SessionSchema>
export type SessionState = z.infer<typeof StateSchema>

export type Mode = SessionState['mode']

export const DEFAULT_STATE: SessionState = {
  lastCueId: null,
  page: 1,
  zoom: 1,
  mode: 'edit',
  followScript: false
}

export function emptySession(id: string, name: string): Session {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    name,
    pdf: null,
    tracks: [],
    cues: [],
    annotations: []
  }
}

/** Every media file a session points to. */
export function referencedMedia(session: Session): string[] {
  const files = session.tracks.map((t) => t.file)
  if (session.pdf) files.push(session.pdf.file)
  return files
}

/** Something wrong with a session that the user should know about. It does not block opening. */
export type SessionProblem =
  | { kind: 'missing-file'; file: string; originalName: string }
  | { kind: 'file-changed'; file: string; originalName: string }
  | { kind: 'cloud-folder'; dir: string }
  | { kind: 'restored-from-backup'; backup: string }
