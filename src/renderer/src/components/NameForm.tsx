import { useState } from 'react'

/** A one-line text field with a submit button (Electron has no window.prompt). */
export function NameForm(props: {
  label: string
  submitLabel: string
  initialValue?: string
  autoFocus?: boolean
  onSubmit(name: string): void
  onCancel?(): void
}): React.JSX.Element {
  const [name, setName] = useState(props.initialValue ?? '')
  const trimmed = name.trim()
  return (
    <form
      className="name-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (trimmed) props.onSubmit(trimmed)
      }}
    >
      <input
        aria-label={props.label}
        placeholder={props.label}
        value={name}
        autoFocus={props.autoFocus}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') props.onCancel?.()
        }}
      />
      <button type="submit" disabled={!trimmed}>
        {props.submitLabel}
      </button>
      {props.onCancel && (
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      )}
    </form>
  )
}
