import { useState } from 'react'

/**
 * Number input that lets the user type freely and commits a valid, clamped value on blur or Enter.
 * `scale` converts between stored and shown values (e.g. 0–1 volume shown as 0–100 %).
 */
export function NumberField(props: {
  label: string
  value: number
  min: number
  max?: number
  step?: number
  scale?: number
  suffix?: string
  onChange(value: number): void
}): React.JSX.Element {
  const scale = props.scale ?? 1
  const shown = round(props.value * scale)
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (): void => {
    if (draft === null) return
    const parsed = Number(draft.replace(',', '.'))
    setDraft(null)
    if (!Number.isFinite(parsed)) return
    const clamped = Math.min(props.max ?? Infinity, Math.max(props.min, parsed / scale))
    if (clamped !== props.value) props.onChange(clamped)
  }

  return (
    <label className="field">
      <span>{props.label}</span>
      <span className="field-input">
        <input
          type="text"
          inputMode="decimal"
          value={draft ?? String(shown)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') setDraft(null)
          }}
        />
        {props.suffix && <span className="muted">{props.suffix}</span>}
      </span>
    </label>
  )
}

export function TextField(props: {
  label: string
  value: string
  multiline?: boolean
  onChange(value: string): void
}): React.JSX.Element {
  return (
    <label className="field">
      <span>{props.label}</span>
      {props.multiline ? (
        <textarea value={props.value} rows={3} onChange={(e) => props.onChange(e.target.value)} />
      ) : (
        <input type="text" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      )}
    </label>
  )
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
