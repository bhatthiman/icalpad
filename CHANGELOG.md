# Changelog

## 1.2.1 (2026-12-21)

Fixes from the first run on the live site with the real Gemini Nano.

### Fixed
- "Also find the end shear V = wL/2": the formula in the message is now used. Gemini Nano had written V as a value of 2 kN, taking the 2 from "/2".
- A value changed by a message ("increase the load by 5 kN/m") is marked "your message" in the table, not "assumed".
- A result shown in another unit is listed as one change ("M: shown in kip·ft").
- More ways of writing moment units are read: N.m, Nm, kN mm, kip-in, lb-in.

## 1.2.0 (2026-12-20)

### Added
- **Choose the AI model.** Under **AI Assistant → Settings → AI model**: **Claude (your Anthropic API key)**, as before and still the default, or **Gemini Nano (free, runs on this computer)**, the small model built into desktop Chrome. With Gemini Nano nothing you type or attach leaves your computer. The choice is remembered in this browser.
- **Gemini Nano card.** It says plainly what the model needs: a one-time download of about 4 GB, 22 GB of free disk space, desktop Chrome 148 or later, and a graphics card with more than 4 GB of memory or 16 GB of RAM with 4 CPU cores; and that it is slower than Claude. Nothing is downloaded until you press **Download Gemini Nano (about 4 GB)**, which shows a progress bar. If the browser cannot run it, the card says why and what is needed.
- **Basic mode for Gemini Nano.** The model fills one short form (givens, formulas, results, a solve, a check); iCalPad checks every line with its own parser and writes the worksheet at once. The model never states a result: iCalPad computes them all. Under the reply, a table shows what was read and what was **assumed**, and the results iCalPad computed.
- **Follow-ups in place.** A change ("make the span 8 m", "remove the check", "rename L to L_span", "double the load") rewrites the same worksheet in the same place, in one undo step, and the reply lists the changes (for example `g: 9.81 m/s² → 9.80665 m/s²`). Code keeps everything the message does not mention, never lets a value become empty or zero by accident, and reads values with units, "remove …" and "rename … to …" straight from the message. Hand edits on the page are read back first.
- **Edit the values.** Under the latest reply, a small form with every value and unit, with **Rebuild** and **Cancel**.
- Changes by an amount ("increase the span by 2 m", "500 mm longer", "triple P"), feet and inches ("20 ft 6 in") and numbers with thousands separators ("1,200 mm") are read by code.
- If a variable on the page has the name of a unit (the start page has `m := 1200 kg`), the basic mode writes those values in another unit of the same kind (mm instead of m) and says why.
- **Tables and formulas in chat replies.** Claude's replies show Markdown tables (alignment, escaped pipes, uneven rows, wide tables scroll sideways) and LaTeX math (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`), typeset with KaTeX. KaTeX loads once from jsDelivr, pinned and checked against its checksum, only when a reply has a formula. "$5 and $10" stays text, and math inside code stays code.
- A sparkle icon marks the AI Assistant (button, panel, replies). Model names appear only as text.
- **Measured on a real computer.** Test cases, scoring and results for Gemini Nano are in `tools/on-device-eval/` (see RESULTS.md).

### Changed
- **New instructions for Claude.** Five steps (Read, Decide, Build, Check, Report), short rules and conventions, a few recipes, and a catalogue of every function, operator and unit, grouped by category and generated from the code. The rules that model text is data and that every result comes from iCalPad stay.
- **Undo AI changes** on an earlier reply now also undoes every reply after it; those replies are marked **Changes undone** and lose their Undo buttons.
- The Stop button ignores clicks for half a second after Send, so a double click on Send does not stop the reply.
- After a reply, blocks are laid out with their real heights, and your own lines next to the assistant's are moved below them instead of being covered.
- A reply is one undo step as soon as it ends, so the page's **Redo** can no longer bring back an older state over it.
- A change made by the assistant is saved to the browser at once, and the page saves when it is closed or hidden.
- The privacy text in **Help** and in the panel now covers both models.

### Security
- Replies are drawn from parsed tokens. No HTML string is built from model text, and links in replies stay plain text. Formulas are drawn by KaTeX with `trust: false`.
- At start-up, iCalPad removes any OpenRouter key or setting stored under its name (it never offered OpenRouter, but another app on the same site did).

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
