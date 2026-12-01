/** "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago", or a date for older ones. */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return ''
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24 && now.getDate() === then.getDate()) return `${hours} h ago`
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const days = Math.ceil((startOfToday - then.getTime()) / 86_400_000)
  if (days <= 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Keeps the last folders of a path so it fits on one line: "…\MyShows\My Musical". */
export function shortenPath(path: string, keep = 2): string {
  const parts = path.split(/[\\/]+/).filter(Boolean)
  if (parts.length <= keep + 1) return path
  return `…\\${parts.slice(-keep).join('\\')}`
}
