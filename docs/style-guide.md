# Style guide

A reusable guide to the look and behaviour of Cuebook, written so other desktop apps can adopt
it: colours, type, shapes, layout, components, workflows (saving, undo, confirmations) and
notifications. Values are the ones the app uses; the rules explain when to use them.

It suits tools used under pressure or in the dark: live shows, control rooms, studios,
dashboards. Calm screens, one clear action, and nothing that surprises the operator.

## 1. Principles

1. **One obvious action per screen.** The main action is the only filled, accent-coloured
   control (GO, Open, Create). Everything else is quiet.
2. **Nothing happens by accident.** Clicking selects; doing takes a deliberate action.
   Dangerous or irreversible actions need a confirmation that no stray key can give.
3. **The work is always safe.** Changes save themselves, a crash loses nothing, and every edit
   can be undone. The UI says so plainly ("All changes saved").
4. **Tell, don't interrupt.** Prefer a status line or badge to a dialog. Interrupt only when a
   decision is needed or something went wrong that the user must know now.
5. **Dark and quiet.** Low glare, few colours, colour always means something.
6. **Plain words.** Short sentences, the user's vocabulary, no jargon, no blame.

## 2. Colour

### Tokens

Define colours once as CSS custom properties and use only the tokens in components.

| Token              | Value     | Role                                                                  |
| ------------------ | --------- | --------------------------------------------------------------------- |
| `--bg`             | `#0b0b0d` | App background; text inputs (sunken)                                  |
| `--surface`        | `#151518` | Panels, bars, cards, default buttons                                  |
| `--surface-raised` | `#1c1c20` | Dialogs, floating cards, hovered rows                                 |
| `--border`         | `#26262b` | Every border and divider; empty tracks of bars and meters             |
| `--text`           | `#e8e8ea` | Main text                                                             |
| `--text-muted`     | `#8a8a93` | Secondary text, hints, idle icons; hover border of buttons            |
| `--accent`         | `#f2b84b` | The main action, selection, focus ring, "in progress", warnings       |
| `--accent-ink`     | `#1a1408` | Text and icons on accent backgrounds                                  |
| `--accent-soft`    | `#2a2112` | Tinted background of a highlighted card (with an accent border)       |
| `--danger`         | `#ff6b6b` | Errors, destructive actions, signal clipping                          |
| `--playing`        | `#5cc8a0` | Live / running / success ("All changes saved")                        |
| `--review`         | `#ff9a4d` | "Check this": items placed automatically that a person should confirm |

Fixed colours outside the tokens:

| Use                        | Value                                             |
| -------------------------- | ------------------------------------------------- |
| Error banner background    | `#3a1414`, border `#a33`                          |
| Dialog backdrop            | `rgb(0 0 0 / 60%)`                                |
| Highlighter yellow / green | `rgb(255 214 0 / 45%)`, `rgb(80 220 120 / 40%)`   |
| Highlighter blue / pink    | `rgb(80 160 255 / 40%)`, `rgb(255 100 180 / 40%)` |
| Sticky note                | `#fff3a8` on text `#2b2508`                       |

### Rules

- **Accent is scarce.** At most one filled accent control per view. Use accent outlines and
  accent text for state (selected, saving, modified), not decoration.
- **Each status colour means one thing.** Green = live or done. Accent = active, selected or
  "pay attention". Red = error or destructive. Orange (`--review`) = "a person should check
  this". Never use them for branding or variety.
- **Never colour alone.** Pair colour with text, an icon or a shape (✓, ⚠, a dashed outline, a
  badge word), so state reads in greyscale and for colour-blind users.
- **Content stays content.** Documents shown inside the app (a PDF page) are dimmed
  (`--pdf-brightness: 0.82`) to cut glare; overlays on them undo the dimming
  (`filter: brightness(calc(1 / var(--pdf-brightness)))`) so controls stay crisp.
- Set `color-scheme: dark` so native controls (scrollbars, date pickers, selects) match.

### Level meters (signal colour scale)

Green up to −12 dBFS, accent from −12, red from −3, track in `--border`. Show the numeric peak
next to the bar (`−∞` for silence) so the reading never depends on colour.

## 3. Typography

- **Family:** Inter Variable, then `system-ui, sans-serif`. Bundle the font so the app looks
  the same offline.
- **Base size:** 14 px. Interface text is not selectable (`user-select: none`), except in
  inputs and text areas.
- **Weights:** 400 body, 600 labels, buttons with emphasis and names, 700 headings, 800 only
  for the single most important number (a countdown).

| Step | Size     | Use                                                   |
| ---- | -------- | ----------------------------------------------------- |
| xs   | 11 px    | Badges, tiny captions                                 |
| sm   | 12 px    | Secondary text (`.small`), status lines, list details |
| base | 14 px    | Body, buttons, inputs                                 |
| md   | 16 px    | Card titles                                           |
| lg   | 18 px    | Dialog titles, icon buttons                           |
| xl   | 22 px    | Screen titles, featured names                         |
| 2xl  | 24 px    | Hero name (e.g. "Continue where you left off")        |
| hero | 44–56 px | One big readout per screen (time remaining)           |

Use tabular figures (`font-variant-numeric: tabular-nums`) for anything that counts or ticks,
so digits do not jitter.

## 4. Space, shape and depth

**Spacing scale (px):** 2 · 4 · 6 · 8 · 10 · 12 · 16 · 24. Default gap between controls: 8.
Inside cards: 12–16. Around a screen: 16. Bars are at least 48 px tall.

**Corner radius:**

| Radius | Use                                                |
| ------ | -------------------------------------------------- |
| 2–4 px | Marks on documents (highlights, notes)             |
| 6 px   | Buttons, inputs, selects (the default)             |
| 8 px   | List rows, segmented controls                      |
| 10 px  | Cards, floating progress card                      |
| 12 px  | Dialogs, featured cards, the main action button    |
| 999 px | Pills: badges, hints, markers placed on a document |

**Depth:** flat by default (borders, not shadows). Only floating layers cast a shadow:
progress card `0 8px 30px rgb(0 0 0 / 50%)`, dialog `0 10px 40px rgb(0 0 0 / 55%)`.

**Layers (z-index):** document marks 2–3 · controls on marks 4–5 · progress card 50 ·
dialog 60.

## 5. Layout structures

All screens are designed for 16:9 desktop windows (minimum 1024 × 576), with no page scroll:
panels scroll inside themselves.

- **Top bar** (all screens): logo and name on the left; status (save state, modified badge)
  next to the name; the mode switch; global actions on the right (output, test, manual).
- **Start screen (hub):** two columns. Left: a featured _continue_ card (accent border, soft
  accent background, one primary button), then action cards in a row (create, open, import),
  then a tips card. Right: the recent list. Long text truncates with an ellipsis; it never
  widens a column (`minmax(0, 1fr)` and `min-width: 0`).
- **Work screen (edit):** narrow tool rail on the left, the document in the centre, a list
  with properties on the right, a transport bar at the bottom. Properties of the selected
  item appear under the list.
- **Focus screen (perform):** the minimum to run the show: the main action button large and
  first, what is next, what is playing, one big readout. Editing is impossible here.

## 6. Components

### Buttons

| Variant     | Look                                                   | Use                             |
| ----------- | ------------------------------------------------------ | ------------------------------- |
| Default     | `--surface`, 1 px `--border`, radius 6, 7 × 12 padding | Most actions                    |
| Primary     | Filled `--accent`, `--accent-ink` text, weight 600     | The one main action of a view   |
| Danger      | Default look; red border and text on hover             | Delete, remove                  |
| Icon        | No background or border, `--text-muted`, 18 px glyph   | Close (×), small inline actions |
| Hero action | Primary, radius 12, at least 132 px tall               | GO-style actions under pressure |

- Hover: border turns `--text-muted` (accent for action cards).
- Disabled: 40 % opacity, default cursor, no hover.
- Focus: 2 px `--accent` outline, 1 px offset, on every focusable control.
- Transport controls (play, pause, stop, fade) are icons with an `aria-label` and tooltip.

### Inputs

Sunken: `--bg` background, 1 px `--border`, radius 6, 7 × 10 padding, full width. Labels sit
above the field in `sm` muted text. Units go after the field (`s`, `%`). Range sliders use
`accent-color: var(--accent)`.

### Cards and lists

- **Card:** `--surface`, 1 px `--border`, radius 10, padding 14. Clickable cards highlight
  their border on hover.
- **Featured card:** accent border on `--accent-soft`, radius 12, padding 18 × 20.
- **List row:** transparent until hovered (`--surface-raised`); selected = accent outline or
  tint; live = `--playing`. Columns: number · name with a muted detail line · status on the
  right (page, relative time or a badge).

### Badges and pills

Radius 999, 1 px border in `currentColor`, 11–12 px, weight 600, no fill. The colour is the
meaning: accent = warning or modified, red = error, orange = check. Text is one or two words
("cloud folder", "folder not found", "Modified since opened", "check").

### Segmented control

A bordered group (radius 8, 2 px padding); the active option is filled accent. Use it for
modes (Edit / Show).

### Marks on a document

Pills anchored to a point (number circle + name), highlights with `mix-blend-mode: multiply`,
sticky notes. States: selected = accent, live = green, locked = closed padlock shown,
needs checking = 2 px dashed `--review` outline. Controls for a mark (padlock, colour
swatches, delete) appear on hover or selection and overlap the mark so moving onto them never
loses the hover.

### Spinner and progress

Spinner: 12 px ring, 2 px `currentColor` border with one transparent side, 0.8 s linear spin.
Progress bar: 6 px track in `--border`, accent fill, 0.15 s width transition.

## 7. Notifications

Pick the lightest form that does the job. From quietest to loudest:

| Form                    | When                                                       | Look and behaviour                                                        |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Status line**         | Ongoing state: saving, saved, offline device               | `sm` text next to the title; spinner while busy; ✓ when done              |
| **Badge**               | A lasting property of an item or the document              | Outlined pill on the row or by the title                                  |
| **Attention outline**   | An item a person should check                              | Dashed `--review` outline + "check" badge in its list                     |
| **Inline hint**         | How to use the current tool                                | Accent pill over the content: "Click where this cue goes · Esc to cancel" |
| **Inline error text**   | A problem tied to one control                              | Red `sm` text next to the control: "Output disconnected"                  |
| **Progress card**       | A task longer than 300 ms                                  | Floating card near the bottom: spinner, task, "12 / 80", bar              |
| **Banner**              | Something failed and the user should know                  | Under the top bar, red tint, stays until dismissed (×)                    |
| **Summary dialog**      | A big automatic change finished; the user may want to undo | Modal: what happened, what to check, Undo + OK                            |
| **Confirmation dialog** | Before an action that is hard to undo or risky now         | Modal, see section 8                                                      |

Rules:

- **Never use a toast that disappears on its own for anything that matters.** Errors stay
  until dismissed; states stay while they are true.
- **Delay progress UI by 300 ms** so quick tasks do not flash. Show real counts (pages,
  files, MB) when known.
- **Status text is persistent and calm**: "Saving…" (accent, spinner) → "All changes saved"
  (green, ✓) → "⚠ Save failed" (red). Pending changes count as saving, so the spinner is
  visible long enough to be seen.
- **Use `role="status"`** for status lines and progress, `role="alertdialog"` for dialogs.
- **Wording:** say what happened and what to do, in one or two short sentences. Name the
  thing ("Cue 4"), not the code. No exclamation marks, no blame ("Could not save: disk is
  full", not "You caused an error").
- **During critical moments (a live show), never open windows or dialogs on your own.** Queue
  anything that needs the user until they leave that mode.

## 8. Workflows

### Saving

- **No Save button.** Every change is saved automatically, 500 ms after the last edit
  (debounced). Ctrl+S saves at once for people who expect it.
- **Write small, write safely.** Save only the document data (a few KB); large files (audio,
  PDFs) are copied once on import. Each save writes a temporary file, flushes it to disk,
  then renames it over the old one, retrying if the OS briefly locks the file.
- **Flush before closing.** The window waits (up to 2 s) for pending changes before it
  closes.
- **Backups.** Keep rolling copies (up to 20, at most one every 3 minutes). If the main file
  is damaged, open the newest valid backup and say so.
- **Modified state.** Show a "Modified since opened" badge when the document differs from how
  it was opened; remove it if the user undoes back to that state.

### Undo

- Every change to the document is undoable (Ctrl+Z; Ctrl+Y or Ctrl+Shift+Z to redo), up to
  100 steps. Changes within 1 s of each other merge into one step, so typing a name is one
  undo.
- Big automatic changes (replacing a document, importing) are a single step, and their
  summary dialog offers "Undo the change".
- Inside a text field, the shortcuts act on the text as usual.

### Confirmations and safety

- **Confirm** only what is risky or hard to undo: leaving a live mode, deleting something
  undo cannot bring back, quitting with work in flight. Undoable edits need no confirmation.
- **Safe default.** The safe choice is the primary button and has focus ("Stay in Show");
  the risky one is a plain button ("Leave to Edit").
- **No keyboard confirmation for risky actions.** While the dialog is open it swallows keys;
  Esc means the safe choice; the risky choice takes a click.
- **Guard against doubles.** Ignore a repeat of a critical action within 600 ms (a bouncing
  pedal or double click).
- **Selecting is never doing.** Clicking an item selects or arms it; it never starts it.
- **Lock what must not move.** Items can be locked against accidental drags; locked items
  can still be selected and edited.
- **Pre-flight check.** Before a critical session, check everything that could fail (missing
  files, devices, data problems) and list errors and warnings, with "Back" and
  "Start anyway".

### Opening, importing and recovery

- Always reopen in the safe mode (editing, nothing playing), at the page and item where the
  user left off.
- Check media quickly on open (size and date, hashing only what changed) and report what is
  missing before it is needed.
- Warn about risky locations (cloud-synced folders) with a badge, not a block.
- Remember devices and preferences per computer; if a device disappears, say so next to its
  control and reconnect on its own when it returns.
- Imports never trust their input: validate everything, reject unsafe paths, and leave
  nothing behind if an import fails.

## 9. Keyboard

- Every frequent action has a single key in the focus screen (Space = main action) and the
  standard shortcuts in the work screen (Ctrl+Z/Y/C/X/V/S, Delete, Esc).
- Esc always backs out: cancel the current tool, deselect, close a dialog with its safe
  choice, then stop.
- Arrow keys move the selection in lists.
- F1 opens help in its own window, except in a focus/live mode, where nothing may steal focus.
- Help and secondary windows never stay on top or block the main window.

## 10. Writing

- Interface text in English, sentence case ("All changes saved", not "All Changes Saved").
- Buttons are verbs or verb phrases ("Open folder", "Undo the change"); "…" when a dialog
  follows ("Export…").
- Numbers and units together without surprises: "12 / 80", "−12 dBFS", "5 min ago",
  "yesterday", then dates as "3 Oct 2026".
- Shorten long paths from the left: `…\MyShows\My Musical`.

## 11. Accessibility

- Visible focus on every control; full keyboard use.
- `aria-label` on icon-only buttons; tooltips (`title`) explain disabled or locked controls.
- Status changes announced with `role="status"` / `aria-live="polite"`.
- Never rely on colour alone (see section 2).
- Text contrast: `--text` and `--text-muted` on `--bg` and `--surface` stay readable; do not put
  `--text-muted` on `--surface-raised` for long text.

## 12. Starter CSS

```css
:root {
  --bg: #0b0b0d;
  --surface: #151518;
  --surface-raised: #1c1c20;
  --border: #26262b;
  --text: #e8e8ea;
  --text-muted: #8a8a93;
  --accent: #f2b84b;
  --accent-ink: #1a1408;
  --accent-soft: #2a2112;
  --danger: #ff6b6b;
  --playing: #5cc8a0;
  --review: #ff9a4d;
  color-scheme: dark;
}

body {
  background: var(--bg);
  color: var(--text);
  font-family: 'Inter Variable', system-ui, sans-serif;
  font-size: 14px;
  user-select: none;
}

button,
select {
  font: inherit;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 12px;
  cursor: pointer;
}
button:not(:disabled):hover {
  border-color: var(--text-muted);
}
button:disabled {
  opacity: 0.4;
  cursor: default;
}
button.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}
button.danger:not(:disabled):hover {
  border-color: var(--danger);
  color: var(--danger);
}

input,
textarea {
  font: inherit;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 10px;
  width: 100%;
  user-select: text;
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
}

.dialog {
  width: min(420px, 90vw);
  padding: 22px 24px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  box-shadow: 0 10px 40px rgb(0 0 0 / 55%);
}

.spinner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
```
