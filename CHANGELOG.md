# Changelog

## 1.1.3 (2026-12-08)

### Changed
- **Real math symbols.** Arrows and math symbols now come from STIX Two Math, a professional math font, built into the page (about 9 KB) so every device shows the same symbols, even offline. Every arrow is a single proper character: →, ←, ↔, ⟶, ⇒, ⟺, ↑, ↓, ↺ and the rest. Labelled arrows such as `\xrightarrow{+}` put the label over a long arrow ⟶. `\sum` and `\prod` use the real summation and product signs (∑, ∏). This replaces the drawn arrows from 1.1.2.
- The font is used under the SIL Open Font License; see `licenses/STIX-Two-OFL.txt`.

## 1.1.2 (2026-12-08)

### Fixed
- **Arrows look right everywhere.** Arrows were taken from fonts (the page's math font has none, so each device used a different fallback), and `\xrightarrow` was pieced together from a line and a rotated corner. All arrows are now drawn the same way on every device, with the same stroke as fraction bars: `\to`, `\rightarrow`, `\leftarrow`, `\leftrightarrow`, the long and double forms, `\uparrow`, `\downarrow`, and labelled arrows such as `\xrightarrow{+}`. This also improves the arrow in every `->` result.

## 1.1.1 (2026-12-08)

### Fixed
- **The page could stop responding when it opened.** If the browser's storage was slow or stuck (seen in some browsers, often fixed by clearing the cache), iCalPad waited for it forever, so nothing on the page could be clicked. It now waits at most a few seconds, then opens anyway. Clicks made before the page is ready are ignored instead of failing.
- **Saved work could be replaced by the start page** when storage answered late. iCalPad now never saves over a stored worksheet it could not read. If storage answers later, the saved worksheet is shown (or kept under **File, Open the worksheet from before** if you already started working).
- If a saved worksheet cannot be shown, iCalPad opens the start page and keeps the old one under **File, Download the last worksheet**.
- Adding `?reset` to the address opens a fresh page; the saved worksheet stays available under **File**.

### Added
- **LaTeX written to be read** is now shown typeset. Pasting an `align*` block (or `$$ … $$` over several lines) makes one note with the equations aligned on `&`. Notes accept `$$ … $$`, `\[ … \]` and `\begin{align*} … \end{align*}`, plus `\text`, `\#`, `^\circ`, `\therefore`, `\because`, arrows such as `\uparrow` and `\xrightarrow{+}`, and more symbols.
- A math line that holds such LaTeX explains that it is not a calculation and offers **Show it typeset in a note**.
- Tests for start-up with slow or stuck storage and for LaTeX pasting.

## 1.1.0 (2026-11-22)

### Added
- **Optional AI assistant** that writes the worksheet. Bring your own Anthropic API key; there is no iCalPad server. Off by default, and nothing is sent until you open the assistant and enter a key.
  - Chat panel docked on the right (full screen on phones), opened from **Assistant** in the top bar or **More** on a phone.
  - Send typed problems, pictures (PNG, JPEG, WebP, GIF; scaled to 1568 px on the long side) and PDF pages by attaching, pasting or dropping.
  - Two modes: **Neat up** and **Set up and solve**.
  - The model edits the page only through tools (`add_block`, `edit_block`, `move_block`, `delete_block`, `evaluate`, `get_result`, `get_worksheet`, `get_syntax_guide`, `attach_source_image`). Every call is parsed and evaluated by iCalPad, and errors are returned word for word. Typed-in results are refused.
  - One undo step per reply, an **Undo AI changes** button, a list of changes, highlights on changed blocks, and a token usage line.
  - Streaming replies, **Stop**, retries with backoff on 429 and 529, clear messages for 401 and network failures, and a cap of 30 tool calls per message.
  - Settings: key field, model choice (Sonnet 5.5 by default; Opus 5.5, Fable 5.2 and Haiku 5.5 offered), **Remember key on this device** (off by default), and **Forget key**.
- **Note blocks** (highlighted remarks) and **source images** (a picture with a caption and a Hide/Show button). Both are kept in saved worksheets.
- The version number in the help dialog.
- Tests for the assistant: Node unit tests and browser tests with the API mocked. A GitHub Actions workflow runs all tests.
- Docs: [user guide](docs/user-guide.md) and [design decisions](docs/decisions.md).

### Unchanged
- The math engine. All earlier tests pass as before.

## 1.0.0 (2026-11)

- First public release: free-form worksheet, units, symbolic math, LaTeX in and out, animated plots, pictures with markup, examples, optional SymPy solver.
- Later 1.0 updates: eraser, Apple Pencil support, iCalPad's own right-click menu, a fix for the play button missing clicks, and faster updates.
