# iCalPad user guide

iCalPad is a free-form math page. You type definitions, equations and result lines anywhere on it, and it computes the answers with units. This guide covers the main parts. The **?** button in the app lists every function and unit.

> **Always check your answers.** iCalPad is a new tool and may contain errors. Verify any result before you rely on it.

## The page

- Click an empty spot and start typing to add a math line there. Drag anything to move it.
- Lines are read top to bottom, then left to right along a row. A name must be defined above where it is used.
- **+ Math**, **+ Note**, **+ Plot**, **+ Picture** and **+ Sketch** add items. Right-click the page for the same choices at that spot.
- **Undo** and **Redo** work across the whole page (Ctrl+Z and Ctrl+Y, or ⌘Z on a Mac).
- **File** saves the page as a `.json` file, opens one, or copies the whole page as LaTeX.

## Math lines

| Type this | You get |
| --- | --- |
| `L := 6 m` | Define a value |
| `M := w*L^2/8` | Define a value from others |
| `M =` | Show a value |
| `M = kN*m` | Show it in chosen units |
| `x ->` | An exact symbolic answer |
| `M <= 100 kN*m` | An OK or NG check |

Notes can hold headings (start with `#`) and math between `$` signs.

### LaTeX

- A math line accepts LaTeX that is a calculation, such as `\frac{w L^2}{8} =`.
- LaTeX written to be read, such as a hand derivation in an `align*` block, goes in a note. Put it between `$$` signs, or just paste it: pasting an `align*` block (or several lines of `$$ … $$`) makes a note with the equations typeset and aligned on `&`. Notes show it as written; they do not calculate it.
- **File, Copy as LaTeX** copies the whole page as a LaTeX document.

### If the page does not respond

iCalPad saves your page in the browser. If the browser's storage is slow, iCalPad now opens after a few seconds anyway and keeps your saved page safe. To start with a clean page while keeping the saved one, open the address with `?reset` at the end (for example `https://hse95.github.io/icalpad/?reset`); the saved page is then under **File, Open the worksheet from before**.

## Pictures

Drop or paste a picture onto the page. Select it to draw on it with the pen, arrow, label and eraser tools. A stylus such as Apple Pencil draws directly on a selected picture.

## Solvers

The built-in solver is always on. The optional advanced solver (SymPy in the browser) is a one-time download of about 20 MB, and only loads if you turn it on.

## AI Assistant

The AI Assistant is optional. It reads what you give it (a typed problem, a photo of handwritten work, a screenshot of a textbook problem, or a single PDF page) and writes it on the worksheet. **iCalPad computes; the assistant writes.** It writes definitions and equations in iCalPad syntax, and every number or symbolic answer on the page comes from iCalPad's engine. The model is not allowed to type a result in as a number.

Open it with **AI Assistant** in the top bar (or **More** on a phone). Under **Settings** (the sliders icon in the panel), **AI model** offers two choices. iCalPad remembers your choice in this browser.

| | Claude (your Anthropic API key) | Gemini Nano (free, runs on this computer) |
| --- | --- | --- |
| Where it runs | Anthropic's servers | In Chrome, on your computer |
| Cost | Billed to your Anthropic account | Free |
| What it can do | The full assistant: two modes, pictures and PDF pages, several steps, edits anywhere on the page | The basic mode: one calculation at a time, from text or a picture |
| Speed | A few seconds | Slower: a few seconds per answer with a good graphics card, longer without one |
| Needs | An API key | Desktop Chrome 148 or later and a one-time download of about 4 GB |

### Privacy

- **With Claude**, your messages, images and the current worksheet are sent to Anthropic using your own API key. Usage is billed to your Anthropic account. Requests go straight from your browser to Anthropic (`api.anthropic.com`); there is no iCalPad server. Each message includes a text summary of the current worksheet (block ids, contents and whether each line has an error) so the assistant knows what is already there.
- **With Gemini Nano**, everything stays on this computer. Nothing you type or attach is sent anywhere.
- The assistant is **off by default**. Nothing is sent to Anthropic unless you choose Claude, enter a key and send a message. The rest of iCalPad works the same whether or not you use it.
- Chats are not saved. Reloading the page or pressing **New chat** clears the conversation (the worksheet stays).
- When a Claude reply contains a formula, the chat loads the KaTeX math typesetting files once from `cdn.jsdelivr.net` (a pinned version, checked against its published checksum). Until they arrive, or if they cannot load, formulas show as their LaTeX source.

### Claude

#### Getting a key

1. Go to [console.anthropic.com](https://console.anthropic.com) and sign in or create an account.
2. Add billing, then create an API key. It starts with `sk-ant-`.
3. In iCalPad, open **AI Assistant**, choose **Claude (your Anthropic API key)** under **AI model**, paste the key and press **Save**.

The key is kept only in this tab until you close it. Tick **Remember key on this device** to keep it in this browser's local storage instead. **Forget key** removes it from both. The key is never put in worksheets, saved files, links, error messages or the console. Anyone who can use this browser profile can use a remembered key, so leave the box off on shared computers.

You can also open the assistant settings from **Settings** (the sliders icon in the top bar), under **AI Assistant**.

#### Claude models

The list offers Claude Sonnet 5.5 (the default, a good balance of quality and cost), Claude Opus 5.5 and Claude Fable 5.2 (more capable, cost more), and Claude Haiku 5.5 (fastest and cheapest). Changing the model, or the AI model, starts a new chat. Prices are on Anthropic's website; the token line under each reply shows what that reply used.

#### Modes

- **Neat up** converts what you give it into clean worksheet content. It does not add steps, solve, or add result lines the source does not have, unless you ask.
- **Set up and solve** writes a title, the givens with units, assumptions, the equations in order, result lines so iCalPad computes the answers, and a short check.

#### Sending pictures and PDF pages

- Attach with the paper clip, paste into the message box, or drop files onto the panel. When the panel is open and you drop a picture on the page, iCalPad asks whether to send it to the assistant or place it on the page.
- PNG, JPEG, WebP and GIF pictures are scaled down so the longest side is at most 1568 px before sending.
- PDFs are sent whole, so send a single page where you can. PDFs of more than 5 pages are refused; print or export the page you need.
- The assistant first says what it read, marks anything unclear, and states any assumption in a note on the page. It can attach your picture as a **source image** above or below its work. Source images have a **Hide** / **Show** button.

#### Tables and formulas in replies

Replies can contain tables (for several values) and formulas, which are typeset. Links in replies stay plain text, and nothing in a reply can run on the page.

### Gemini Nano (basic mode)

Gemini Nano is the small model built into desktop Chrome. It is free, needs no key, and runs on your computer.

#### What it needs

- **Desktop Chrome 148 or later** on Windows 10 or 11, macOS 13 or later, Linux, or a Chromebook Plus. Phones, tablets and other browsers do not have it. If your browser cannot run it, the card under **AI model** says why and what is needed.
- **A one-time download of about 4 GB.** Chrome keeps the model for every site that uses it. Nothing is downloaded until you press **Download Gemini Nano (about 4 GB)**; a progress bar shows how far it is. You can keep working meanwhile.
- **22 GB of free disk space**, and either **a graphics card with more than 4 GB of memory** or **16 GB of RAM with 4 CPU cores**.
- **Patience.** The first answer after opening the page takes longer (about 10 to 25 seconds) while Chrome loads the model; later ones take a few seconds with a good graphics card, longer without one.

#### What the basic mode does

Type one calculation with its values and units, or drop a photo of handwritten work. Gemini Nano fills in a short form: the givens (name, value, unit, what it is), the formulas, the results to show, an equation to solve, and a check against a limit. iCalPad checks every line with its own parser, writes the worksheet at once, and computes every result. The model never states a result.

Under the reply:
- a table of **what Gemini Nano read and what it assumed**. A value that is not in your message (such as gravity, or a stiffness it chose) is marked **assumed**. Check those first.
- the **results computed by iCalPad**, with more digits than the page shows.
- lines iCalPad left out, and why (for example a number the model computed itself, or a unit iCalPad does not know).

If a variable above on the page has the name of a unit (the start page has `m := 1200 kg`), that variable hides the unit in the lines below it. The basic mode then writes those values with another unit of the same kind (for example `L := 6000 mm` instead of `6 m`) and says so in the reply.

It is a basic mode. For PDFs, plots, long derivations, several problems at once or design checks with many steps, choose Claude. Such requests get a short message saying so.

#### Follow-ups

After a worksheet is written, a message that does not start a new problem is a change to it, for example:
- a new value with its unit: "make the span 8 m", "E = 210 GPa", "L = 25 ft", "L should be 20 ft 6 in"
- a change by an amount: "increase the span by 2 m", "make the span 500 mm longer", "reduce the load by 2 kN/m"
- "double the load", "halve the span", "triple P"
- "remove the check", "rename L to L_span"
- "also show the end shear V = wL/2", "show sigma in ksi"

The worksheet is changed **in place**, in one undo step, and the reply lists what changed, such as `g: 9.81 m/s² → 9.80665 m/s²`. Everything the message does not mention is kept exactly as it was, and a value never becomes empty or zero unless you ask for zero. Values you type with a unit are read straight from your message by iCalPad, not only by the model.

If you edited the worksheet by hand, the follow-up starts from the page as it is: your edits are kept and listed. A line that iCalPad cannot read any more is replaced by what was written there before, and the reply says so (**Undo AI changes** brings your version back); after a reload, such a line is left on the page as you wrote it. Your own lines next to the worksheet are moved below it if the new worksheet needs the room.

"Make a …", "Build a …", "Create a …" with a new subject (for example "Make a worksheet for the area of a circle"), or a new picture, starts a new worksheet below the old one instead.

After a reload or a **New chat**, a change still goes to the newest worksheet the basic mode wrote on the page.

#### Edit the values

Under the latest reply, **edit the values** opens a small form with every given value and its unit. Change them and press **Rebuild**: the worksheet is rewritten with your values, as a new reply with its own **Undo AI changes**. **Cancel** closes the form. The form closes by itself when a later change makes it out of date.

### After each reply (both models)

- Blocks the assistant added or changed are briefly highlighted.
- With Claude, **Changed the worksheet** lists every change. Click a line to highlight that block.
- **Undo AI changes** puts the page back as it was before that reply. Undoing an earlier reply also undoes every reply after it; those replies are marked **Changes undone**. With Claude, edits you made yourself to its blocks afterwards are kept. Ctrl+Z also undoes a whole reply in one step.
- With Claude, a small line shows the tokens used. With Gemini Nano, it shows how long the answer took on this computer.

You can keep editing the page while the assistant works. **Stop** ends the current request; nothing from it reaches the page.

### Errors

| Message | What to do |
| --- | --- |
| The key was not accepted (401) | Check or replace the key in the assistant settings. |
| Rate limit reached (429) | The assistant waits and tries again a few times. If it still fails, wait a minute. |
| Anthropic is overloaded (529) | Same as above. |
| Could not reach Anthropic | Check your internet connection, then press **Try again**. |
| Stopped after 30 worksheet actions | Each Claude message allows up to 30 tool calls. Send "continue". |
| Gemini Nano did not return a worksheet | Press **Try again**, or say it in other words. |
| Gemini Nano is not ready on this computer | See the card above the chat: download the model, or choose Claude. |
| That message is too long for Gemini Nano | Keep it under 4,000 characters, or choose Claude. |

### Where it works

Claude works on [hse95.github.io/icalpad](https://hse95.github.io/icalpad/) and in a downloaded copy of `index.html`. Pages that block outside requests (some embedded previews) cannot reach Anthropic, so the assistant will report a network error there. Gemini Nano works wherever desktop Chrome offers it.

### Limits

- Both models can make mistakes in reading handwriting or in setting up a problem. Gemini Nano, being small, makes more. Check every line, the same way you would check your own work.
- Claude writes headings, notes, text, definitions, equations, result lines and source images. It does not create plots or drawings yet.
- With Claude, pictures stay in the chat history, so long chats with many pictures cost more. Start a **New chat** for a new problem.
