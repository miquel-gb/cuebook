import { join } from 'node:path'
import { z } from 'zod'
import type { RecentSession, SavedOutput } from '../../shared/api'
import { SESSION_FILE, SessionSchema } from '../../shared/session'
import { exists, isCloudSyncedPath, readJson, writeFileAtomic } from './files'

export const MAX_RECENT = 10

const LibrarySchema = z.object({
  recent: z.array(z.object({ dir: z.string(), name: z.string(), openedAt: z.string() })),
  /** Folder last used to create or import a session. */
  lastParentDir: z.string().nullable(),
  /**
   * Audio output chosen on this computer. Kept per machine, not per session, because device
   * ids only make sense on the computer that produced them.
   */
  audioOutput: z.object({ id: z.string(), label: z.string() }).nullable().default(null)
})

type Library = z.infer<typeof LibrarySchema>

/** App-wide settings: recent sessions, last-used folder and audio output. */
export class SessionLibrary {
  constructor(private readonly file: string) {}

  async audioOutput(): Promise<SavedOutput | null> {
    return (await this.read()).audioOutput
  }

  async setAudioOutput(output: SavedOutput | null): Promise<void> {
    const library = await this.read()
    library.audioOutput = output
    await this.write(library)
  }

  /**
   * Recent sessions with a few details read from each session.json (a few KB each). Sessions
   * whose folder has gone are kept and flagged, so the user can see and remove them.
   */
  async listRecent(): Promise<RecentSession[]> {
    const { recent } = await this.read()
    return Promise.all(
      recent.map(async (entry): Promise<RecentSession> => {
        const file = join(entry.dir, SESSION_FILE)
        if (!(await exists(file))) return { ...entry, missing: true }
        const details: RecentSession = { ...entry, cloud: isCloudSyncedPath(entry.dir) }
        try {
          const parsed = SessionSchema.safeParse(await readJson(file))
          if (parsed.success) {
            details.cueCount = parsed.data.cues.length
            details.trackCount = parsed.data.tracks.length
            details.pdfName = parsed.data.pdf?.originalName ?? null
          }
        } catch {
          // Unreadable right now: list it without details; opening it will report why.
        }
        return details
      })
    )
  }

  async addRecent(dir: string, name: string, now = new Date()): Promise<void> {
    const library = await this.read()
    const others = library.recent.filter((r) => !sameDir(r.dir, dir))
    library.recent = [{ dir, name, openedAt: now.toISOString() }, ...others].slice(0, MAX_RECENT)
    await this.write(library)
  }

  async forget(dir: string): Promise<void> {
    const library = await this.read()
    library.recent = library.recent.filter((r) => !sameDir(r.dir, dir))
    await this.write(library)
  }

  async lastParentDir(): Promise<string | null> {
    return (await this.read()).lastParentDir
  }

  async setLastParentDir(dir: string): Promise<void> {
    const library = await this.read()
    library.lastParentDir = dir
    await this.write(library)
  }

  private async read(): Promise<Library> {
    try {
      const parsed = LibrarySchema.safeParse(await readJson(this.file))
      if (parsed.success) return parsed.data
    } catch {
      // Missing or unreadable: start fresh.
    }
    return { recent: [], lastParentDir: null, audioOutput: null }
  }

  private async write(library: Library): Promise<void> {
    await writeFileAtomic(this.file, JSON.stringify(library, null, 2))
  }
}

function sameDir(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}
