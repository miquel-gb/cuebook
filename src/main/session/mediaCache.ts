import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { sha256File, writeFileAtomic } from './files'

/**
 * Remembers each media file's SHA-256 together with its size and modification time, so that
 * checking a session with gigabytes of audio does not re-read every file each time. A file is
 * hashed again only when its size or modification time changes. Lives in the session folder;
 * it is a local speed-up only and is never exported.
 */
export const MEDIA_CACHE_FILE = 'media-cache.json'

const EntrySchema = z.object({ size: z.number(), mtimeMs: z.number(), sha256: z.string() })
const CacheSchema = z.record(z.string(), EntrySchema)

export type MediaCache = z.infer<typeof CacheSchema>

export async function loadMediaCache(dir: string): Promise<MediaCache> {
  try {
    const parsed = CacheSchema.safeParse(
      JSON.parse(await readFile(join(dir, MEDIA_CACHE_FILE), 'utf8'))
    )
    return parsed.success ? parsed.data : {}
  } catch {
    return {}
  }
}

export async function saveMediaCache(dir: string, cache: MediaCache): Promise<void> {
  await writeFileAtomic(join(dir, MEDIA_CACHE_FILE), JSON.stringify(cache))
}

/**
 * SHA-256 of a media file, from the cache when size and modification time still match.
 * Returns null when the file does not exist. Updates `cache` in place.
 */
export async function fingerprint(
  dir: string,
  file: string,
  cache: MediaCache
): Promise<string | null> {
  const path = join(dir, file)
  let info: { size: number; mtimeMs: number }
  try {
    info = await stat(path)
  } catch {
    return null
  }
  // Whole milliseconds: some tools that copy or restore dates drop the sub-millisecond part.
  const mtimeMs = Math.trunc(info.mtimeMs)
  const hit = cache[file]
  if (hit && hit.size === info.size && hit.mtimeMs === mtimeMs) return hit.sha256
  const sha256 = await sha256File(path)
  cache[file] = { size: info.size, mtimeMs, sha256 }
  return sha256
}

/** Records a file just hashed elsewhere (e.g. on import) so the next check is instant. */
export async function rememberFingerprint(dir: string, file: string): Promise<string> {
  const cache = await loadMediaCache(dir)
  delete cache[file]
  const sha256 = (await fingerprint(dir, file, cache))!
  await saveMediaCache(dir, cache)
  return sha256
}
