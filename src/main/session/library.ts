import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { RecentSession, SavedOutput } from '../../shared/api'
import { SESSION_FILE } from '../../shared/session'
import { exists, writeFileAtomic } from './files'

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

  async listRecent(): Promise<RecentSession[]> {
    const { recent } = await this.read()
    const present: RecentSession[] = []
    for (const entry of recent) if (await exists(join(entry.dir, SESSION_FILE))) present.push(entry)
    return present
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
      const parsed = LibrarySchema.safeParse(JSON.parse(await readFile(this.file, 'utf8')))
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
