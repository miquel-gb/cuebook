# Cuebook

<img src="build/icon.png" alt="Cuebook icon" width="96" align="right" />

**Backing-track player for musical theatre, built around the script.**

Cuebook plays a show's backing tracks from the PDF script. Each song is a _cue_ placed on the
page where it starts. During the show the operator follows the script, and every track starts
on a manual **GO**. Cuebook never advances on its own. It is a Windows desktop app that works
fully offline, with a dark, minimal 16:9 interface meant for a dim booth or wings.

![Show mode: cue 1 playing, cue 2 on standby in the GO button, the script scrolled to it](docs/images/show-playing.png)

## Why

Small productions often run their tracks from a media player or a generic playlist. That means
counting songs, scrubbing for the right start point, and hoping nobody presses play twice.
Cuebook keeps the cue list and the script in one place:

- **The script is the cue sheet.** Cues are pinned to the exact spot in the PDF. In Show mode
  the script stays put after GO so you can follow the song, or, with **Follow script** on,
  scrolls to the next cue.
- **One button, no surprises.** GO plays the standby cue and arms the next one. Nothing plays
  by accident.
- **Built for live use.** It works offline, keeps the screen awake, saves every edit as it
  happens, and recovers from a crash or a corrupted file.

## Features

**Sessions**

- A session is a plain folder: the PDF script, the audio files, and the cue list.
- The start screen offers a _continue_ card for the last session, a recent list with details,
  and warnings for missing folders and for cloud-synced folders (OneDrive, Dropbox), which are
  risky during a show.
- Sessions can be duplicated, or exported to a single portable `.cuebook` file to move them
  between computers.

**Edit mode**

- Place cues on the script with a click. Move them by dragging, including across pages; the
  view scrolls when you reach the edge.
- Set each cue's track, start point, volume, fade-out time and an operator note.
- **Vamps:** a cue can loop a section until the operator exits it, for scene changes or an
  intermission of unknown length.
- Annotate the script with notes and highlights. Any item on the script can be locked against
  accidental moves.
- **Replace the script with a new version** and everything placed on it follows its text: each
  cue, note and highlight finds its line again (using the lines around it to tell repeated
  lines apart), even on another page. Items whose text was cut are placed by their neighbours
  and flagged for checking; the change can be undone in one step.
- Preview with a zoomable waveform. Drag the start marker and the loop region on it.
- Undo and redo, plus copy, cut and paste for cues and annotations.

**Show mode**

- A pre-show check catches missing media, cues with no track or not placed on the script,
  repeated cue numbers and a disconnected output, and makes sure the first cues load.
- Large GO button with the standby cue and its note, and a big remaining-time readout (or time
  since GO while a vamp plays).
- Keys: <kbd>Space</kbd> GO · <kbd>P</kbd> pause/resume · <kbd>L</kbd> exit vamp ·
  <kbd>F</kbd> fade · <kbd>Esc</kbd> panic fade and stop · <kbd>↑</kbd><kbd>↓</kbd> change
  standby. Any USB pedal that sends these keys works without setup.
- Protections against mistakes:
  - GO is ignored while a cue is playing, and within 600 ms of the previous GO (pedal bounce).
  - Clicking a cue only arms it; it never plays it.
  - Seeking is possible only while paused.
  - Leaving Show needs an explicit confirmation that no key can give.
- Stereo level meters with peak hold, clip light and a dBFS readout.

**Audio output**

- Choose the output device (sound card or interface); the choice is remembered per computer.
  If the device is unplugged and plugged back in, Cuebook reconnects to it on its own.
- A test signal plays left, then right, then both, to check the wiring before the house opens.

**Manual**

- A user guide (in Spanish) opens in its own window with <kbd>F1</kbd>. It is not available in
  Show, so that no window takes focus away from GO.

| Edit mode                                                                                            | Vamp setup                                                                         |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Edit mode with tools, the script, the cue list and the preview bar](docs/images/edit-overview.png) | ![A cue with its loop region shown on the waveform](docs/images/edit-cue-vamp.png) |

## Tech stack

| Layer    | Choice                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------ |
| Shell    | Electron 44, built with electron-vite 6 and packaged with electron-builder (NSIS)                      |
| UI       | React 19 + TypeScript 5.9, plain CSS with design tokens, Inter variable font                           |
| Audio    | Web Audio API (`AudioBufferSourceNode`, `GainNode`, `AnalyserNode`), `setSinkId` for the output device |
| PDF      | pdf.js 6, with lazily rendered page canvases and an overlay layer for cues and annotations             |
| Waveform | wavesurfer.js 8                                                                                        |
| Data     | Zod 4 schemas for every file on disk and every message between processes                               |
| Archives | yazl / yauzl (ZIP)                                                                                     |
| Manual   | Markdown rendered with marked, bundled with the app                                                    |
| Quality  | Vitest, ESLint (with React hooks rules), Prettier                                                      |

## Architecture

```
┌──────────────────────── main process (Node) ────────────────────────┐
│ ipc.ts       one handler per API call, each returns Result<T>        │
│ session/     store · archive · library · mediaCache · files          │
│ manual.ts    the manual window                                       │
└───────────────▲──────────────────────────────────────────────────────┘
                │ contextBridge: window.api (typed CuebookApi)
┌───────────────┴──────── renderer (sandboxed, no Node) ──────────────┐
│ session/useSession   state, undo history, debounced autosave         │
│ audio/AudioEngine    single-voice Web Audio engine                   │
│ pdf/PdfViewer        pdf.js pages + overlay layer                    │
│ components/          Sessions, Edit and Show screens                 │
└──────────────────────────────────────────────────────────────────────┘
            src/shared: pure, unit-tested logic used by both sides
```

- **Process split.** The renderer runs sandboxed with context isolation and has no Node access.
  All file I/O happens in the main process behind a small, typed IPC surface
  (`src/shared/api.ts`). Each call returns `{ ok: true, value } | { ok: false, error }` instead
  of throwing across the bridge. Long tasks (opening a session, importing, exporting) report
  progress back to the renderer for a progress bar.
- **Pure core.** Cue ordering, cue numbering, show rules (standby, the GO guard, the pre-show
  checks), script relocation, undo history and playhead maths live in `src/shared` and
  `src/renderer/src/audio/playhead.ts`. They are plain functions with unit tests and no DOM or
  Electron dependencies.
- **Audio engine.** One voice at a time, as in a real show. Tracks are decoded once into
  `AudioBuffer`s and cached, with the next cues preloaded, so GO starts instantly. Each GO plays
  through a per-voice gain stage into a master
  gain. Vamps use the native `loop` / `loopStart` / `loopEnd` of the source node, so they loop
  without gaps. The master bus is split into two analysers that feed the level meters. The
  output device is set with `AudioContext.setSinkId` and found again by id, then by name, when
  the device comes back.
- **State and undo.** `useSession` keeps the session in a synchronous ref and commits changes
  through one function. Undo merges changes made within 1 s of each other (typing a name is one
  step) and keeps up to 100 steps.
- **Script versions.** When the PDF is replaced, pdf.js reads the text lines of both versions
  (`pdf/textLines.ts`). `shared/relocate.ts` ties each item to the nearest line of the old
  script and looks for it in the new one. It scores candidates by character-pair similarity,
  with the lines before and after as context and a slight pull towards the expected page. An
  item keeps its offset from the line, so margin cues stay in the margin. `shared/script.ts`
  applies the result as a single undoable change.

## Session format

A session is a folder that stays readable without the app:

```
My Musical/
├── session.json        cues, tracks, annotations, PDF reference (Zod-validated)
├── state.json          where you left off: mode, page, zoom, selected cue
├── media/              imported audio and the PDF, renamed to content-safe ids
├── backups/            rolling copies of session.json (up to 20, at most one every 3 min)
└── media-cache.json    size, mtime and SHA-256 of each media file
```

How the data stays safe:

- **Atomic writes.** Each save writes a `.tmp` file, flushes it to disk (`fsync`), then renames
  it over the old file, retrying when Windows briefly locks the file. A crash mid-save never
  leaves a half-written `session.json`.
- **Small saves.** Autosave runs 500 ms after the last edit and writes only the JSON, a few KB.
  Audio and the PDF are copied once, on import. Pending changes are written before the window
  closes.
- **Recovery.** If `session.json` fails validation, the most recent valid backup is loaded
  instead. Schemas give defaults to newer fields, so older sessions keep opening.
- **Fast media check.** On open, each media file is compared by size and modification time with
  `media-cache.json`, and hashed only when those differ. Missing or changed audio is reported
  before the show, not during it.
- **Portable archives.** A `.cuebook` file is a ZIP of the session. Audio is stored, not
  compressed, because MP3s barely compress. Import rejects absolute paths and `..` entries
  (zip-slip). Archives with the old `.cueshow` extension still import.

## Getting started

Requirements: Windows 10 or 11, and Node.js 24 with npm.

```bash
npm install
npm run dev          # app with hot reload (F12 opens DevTools)
```

| Script                 | What it does                                                    |
| ---------------------- | --------------------------------------------------------------- |
| `npm run dev`          | Run in development mode                                         |
| `npm test`             | Run the unit tests once (`npm run test:watch` to keep watching) |
| `npm run typecheck`    | Type-check the main and renderer projects                       |
| `npm run lint`         | ESLint                                                          |
| `npm run format`       | Prettier                                                        |
| `npm run build`        | Type-check and build to `out/`                                  |
| `npm run build:unpack` | Build an unpacked app in `dist/` (quick local test)             |
| `npm run build:win`    | Build the Windows NSIS installer in `dist/`                     |
| `npm run icons`        | Regenerate every icon size from `scripts/make-icons.mjs`        |

Setting `CUEBOOK_USER_DATA=<folder>` runs the app with a separate profile (recent list, audio
output). This is useful for testing next to a copy you are using.

## Installer and releases

`npm run build:win` builds an assisted NSIS installer, `dist/Cuebook-Setup-<version>.exe`:

- install for the current user or for all users, in a folder of your choice;
- a **Shortcuts** page to choose the desktop and Start menu shortcuts (`build/installer.nsh`);
- a branded sidebar on the welcome and finish pages (generated by `npm run icons`), and an
  option to start Cuebook at the end;
- `.cuebook` files open in Cuebook on double-click. A second launch hands the file to the
  running instance, and the import waits while the app is in Show;
- uninstalling removes the program, the shortcuts and the file association, but keeps
  sessions and settings.

Silent install for scripted setups: `Cuebook-Setup-<version>.exe /S /D=C:\Path\To\Cuebook`.

Releases are built by GitHub Actions (`.github/workflows/release.yml`):

1. Bump `version` in `package.json` and commit.
2. Tag and push: `git tag v1.2.0 && git push origin main v1.2.0`.
3. The workflow checks the tag matches the version, runs lint, the type checks and the tests,
   builds the installer on `windows-latest`, and uploads it to a **draft** release.
4. Review the draft on the Releases page and publish it.

The installer is not code-signed yet, so Windows SmartScreen warns on first run.

## Project layout

```
src/
├── main/                Electron main process
│   ├── index.ts         window, app lifecycle, profile migration
│   ├── ipc.ts           API handlers and dialogs
│   ├── manual.ts        manual window
│   ├── openFile.ts      .cuebook files opened from Windows
│   └── session/         store, archive, library (recent list), media cache, file helpers
├── preload/             contextBridge → window.api
├── shared/              schemas, API types and pure logic (cues, show, history, annotations)
└── renderer/
    ├── index.html, manual.html
    └── src/
        ├── audio/       engine, playhead, meters, output devices
        ├── pdf/         pdf.js viewer and annotation layer
        ├── session/     useSession, formatting helpers
        ├── components/  screens and controls
        └── manual/      manual window entry
docs/                    user manual (Spanish) and screenshots
scripts/                 icon and installer-image generator
build/                   installer resources: icons, sidebar, NSIS additions
resources/               window icon
.github/workflows/       release workflow
```

## Testing

Unit tests (Vitest) cover the pure logic and the file layer:

- cue ordering, numbering, copy and paste, locking;
- show rules: standby, the GO guard, the pre-show checks;
- undo history merging;
- moving items to a new version of the script: page changes, edited and repeated lines, cut
  lines, scanned PDFs;
- playhead and loop maths, meter levels and dB formatting, output-device matching;
- session store: atomic writes, backups, recovery, BOM-tolerant JSON;
- archive round-trips and zip-slip rejection;
- media cache and recent-session details.

End-to-end checks are run by hand against a built app in an isolated profile.

## Roadmap

- Code signing for the installer
- Automatic updates from GitHub Releases
- Configurable keys for GO and the other show controls
- Resizable highlights on the script

## Licence

Private project. All rights reserved.
