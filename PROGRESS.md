# Progress

Last updated 2026-12-21 (version 1.2.1). Written so that a new session can pick up from here.

## Version 1.2.1

Fixes from the live run with the real Gemini Nano (see CHANGELOG.md and tools/on-device-eval/RESULTS.md).

## Version 1.2.0: two AI models, the basic mode, chat tables and math

Done:
- **AI model choice** (`src/75-ai-ui.js`, localStorage key `icalpad.ai.engine`): Claude with the user's key (default) or Gemini Nano. The Gemini Nano card states the download size (about 4 GB), disk space (22 GB), Chrome version (148 or later), hardware (a GPU with more than 4 GB, or 16 GB RAM with 4 cores) and speed. Nothing is downloaded before the Download click. `availability()` is asked with the same options as `create()`.
- **Gemini Nano engine** (`src/74-nano.js`): one base session with the instructions, a clone per question, destroyed afterwards; a start that hangs gives up after 90 s or on Stop, and the next request tries again; a download Chrome started elsewhere is polled every 5 s.
- **Basic mode** (`src/73-basic.js`): the form schema and instructions (no numbered examples), normalization, `check` (parser, units, names that are units or functions, gravity without units, hidden units on the page), `finishFirst`, `finishCorrection` (`guard` + `applyPhrases`), `isNewRequest`, `describe`, `changes`, `results`. Built at once, tagged on the page (`ag`, `al`), read back before a follow-up, replaced in place in one undo step, laid out with real heights (`Cmd.stack`).
- **Chat formatting** (`src/72-chat-format.js`, `src/chat-format.css`): tables and KaTeX math from parsed tokens; no HTML strings from model text. Built by a separate agent in a git worktree and merged.
- **Claude instructions** (`src/ai/system-prompt.md`, `syntaxGuide` and `CATALOGUE` in `src/70-ai-core.js`): Read, Decide, Build, Check, Report; rules; conventions; recipes; generated catalogue.
- **Undo**: undoing an earlier reply undoes the later ones too (`undoFrom` in `src/75-ai-ui.js`).
- OpenRouter leftovers removed at start-up (`forgetOpenRouter` in `src/70-ai-core.js`).
- Docs: README, user guide, CHANGELOG, `docs/decisions.md`.

Tests:
- Unit: `test/basic.test.js` (schema, guards, change list, new versus change, parser checks, every rule and every bug the tester found), `test/chat-format.test.js`, `test/ai.test.js` (prompt phrases and catalogue), `tools/on-device-eval/selftest.js` (cases and scoring).
- Browser: `test/e2e/nano.e2e.js` (a stand-in for `window.LanguageModel`), `test/e2e/chat-format.e2e.js`, and the injection test with a mocked Claude reply in `test/e2e/ai.e2e.js`.
- An independent tester agent tried to break the basic mode with the stand-in, twice. Round 1: 26 findings; round 2 (on the fixed build): 25 of 26 fixed, 15 new. All were fixed with tests except the two listed below.

Real Gemini Nano: `tools/on-device-eval/` (cases, scoring, runner, handwritten pictures), results in `tools/on-device-eval/RESULTS.md`. To measure again: `node tools/on-device-eval/build.js`, put `eval.bundle.js` where the page can fetch it, open iCalPad in desktop Chrome with Gemini Nano downloaded, load the bundle in the console, then `__evStart('heldA', 3)`, `__evStatus()`, `__evRows(0, 20)`.

## Still weak

- Gemini Nano misreads or leaves out physics now and then (gravity in a pressure formula, π² read as π). The result is wrong but the worksheet shows every formula, and the table marks assumed values; the user has to check.
- A formula that uses a name the model never defined is reported as an error, not guessed.
- Follow-ups whose meaning depends on physics (for example "use a 20 mm deflection limit") are left to the model; code does not guess which value a number belongs to unless the message names it.
- With a unit-named variable on the page, values are written in a unit of the same kind, which can look odd (`0.012 kN/mm`, `12000 mV`).
- "Use w = 12 kN/m plus a 3 kN/m live load": code reads "w = 12 kN/m" from the message and keeps 12, even when the model answers 15.
- The follow-up test cases mostly name a value with its unit, which code reads by itself; see RESULTS.md before trusting the follow-up scores.

## Earlier versions

See CHANGELOG.md.
