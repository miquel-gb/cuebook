import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { access, mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { join, sep } from 'node:path'

/**
 * Reads and parses a JSON file. Tolerates a UTF-8 byte-order mark, which some Windows editors
 * add when a file is edited by hand.
 */
export async function readJson(path: string): Promise<unknown> {
  const text = await readFile(path, 'utf8')
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
}

export async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/**
 * Writes a file so that a crash leaves either the old or the new content, never a half-written file:
 * write a .tmp sibling, flush it to disk, then replace the original.
 */
export async function writeFileAtomic(path: string, data: string | Uint8Array): Promise<void> {
  const tmp = `${path}.tmp`
  const handle = await open(tmp, 'w')
  try {
    await handle.writeFile(data)
    await handle.sync()
  } finally {
    await handle.close()
  }
  await renameWithRetry(tmp, path)
}

/** Windows can briefly lock a file (antivirus, indexer); retry the replace a few times. */
export async function renameWithRetry(from: string, to: string, attempts = 5): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await rename(from, to)
      return
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (i >= attempts || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw err
      await new Promise((resolve) => setTimeout(resolve, 50 * i))
    }
  }
}

export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}

export function randomId(bytes = 4): string {
  return randomBytes(bytes).toString('hex')
}

/** Turns a session name into a safe Windows folder name. */
export function toFolderName(name: string): string {
  const cleaned = [...name]
    .filter((ch) => ch.charCodeAt(0) >= 0x20 && !'<>:"/\\|?*'.includes(ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i
  if (!cleaned || reserved.test(cleaned)) return 'Untitled session'
  return cleaned.slice(0, 100)
}

/** Creates `parent/base`, or `parent/base (2)`, `(3)`… if taken. Returns the created path. */
export async function makeUniqueDir(parent: string, base: string): Promise<string> {
  await mkdir(parent, { recursive: true })
  for (let n = 1; ; n++) {
    const dir = join(parent, n === 1 ? base : `${base} (${n})`)
    try {
      await mkdir(dir)
      return dir
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    }
  }
}

/** True if `child` is `parent` itself or somewhere inside it. */
export function isInside(parent: string, child: string): boolean {
  const p = parent.endsWith(sep) ? parent : parent + sep
  return child === parent || child.toLowerCase().startsWith(p.toLowerCase())
}

export async function removeQuietly(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true }).catch(() => undefined)
}

/** Folders kept in sync by cloud clients can lock or replace files mid-show. */
export function isCloudSyncedPath(path: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const roots = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter(
    (r): r is string => !!r
  )
  if (roots.some((root) => isInside(root, path))) return true
  return /[\\/](onedrive[^\\/]*|dropbox|google ?drive|my drive|icloud ?drive|iclouddrive)([\\/]|$)/i.test(
    path
  )
}
