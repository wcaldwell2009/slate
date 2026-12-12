# Slate redesign mockups — the shared brief

Read all of this before you write anything.

## What Slate is

A local web app that runs on one high-school student's own computer (his name
is Will) and opens in a browser window. It bundles school tools:

1. **Documents** — write a paper. Make a document, pick the Canvas class and
   assignment it is for (that pulls the teacher's instructions in), write in a
   rich-text editor, ask the on-page Claude about it (Claude can also fix
   things directly in the draft and lists what it changed), then hand it in
   (save a Word/PDF file to the Desktop, or submit it to Canvas).
2. **Slideshows** — make a PowerPoint. Each slide has a title, bullets (one
   per line) and speaker notes. Claude can edit individual slides and cite
   its sources. "Make my PowerPoint" exports a .pptx. The exported deck is
   deliberately PLAIN: white slides, bold black title, simple bullets.
3. **Copilot** — a chat with Claude that drives the student's own browser
   tabs: reads pages, fills in forms, takes screenshots, makes documents.
   There are several saved chats; each is pinned to one browser tab; there is
   a live view of that tab; a model picker; file attachments; files Claude
   made appear as cards in the chat.
4. **Watermarks** — paste text, scan it for invisible Unicode characters,
   remove them.

Plus two small utilities that must be reachable but never prominent:
**Canvas** (connection + "synced 2:05 PM" status) and **Admin**.

## Why you are doing this

The owner wants the ENTIRE current look thrown away — the colour scheme, the
layout, and the look of every part — and will choose between six completely
different directions by looking at screenshots. You are building ONE of the
six as static mockups. He is non-technical and judges by eye, so it has to
look like a finished, shipped, professionally designed product. Not a
wireframe, not a template.

**The current look, which you must NOT echo in any way:** a dark blue-grey
"slate" background (#14181D), a sage-green accent (#8CA891), a plain text
sidebar down the left (logo on top, sync button at the bottom), grey rounded
cards. No dark-slate-plus-green, and no plain left text sidebar.

## What to build

Static HTML + CSS in your own folder (given in your task). Exactly these
files:

- `style.css` — shared by all four pages
- `1-documents.html`
- `2-writing.html`
- `3-slideshow.html`
- `4-copilot.html`

The same app chrome/navigation appears on all four, with the current tool
shown as active (Documents on 1 and 2, Slideshows on 3, Copilot on 4). All
four tools and both utilities must be visible in the navigation on every page.

### Screen 1 — Documents (the tool's home)

The list of the student's saved documents and the way to start a new one.

- Heading "Documents"; primary action **New document**.
- Today is **Wednesday, December 9**. Canvas status: **Canvas synced 2:05 PM**.
- Six documents (show all six, each with every field):

| Title | Class | Linked Canvas assignment | Due | Size | Last edited | Status |
|---|---|---|---|---|---|---|
| The American Dream, Revisited | English IV | Gatsby Argument Essay | Fri, Dec 11 · 11:59 PM | 612 words · 2.1 pages | 2 hours ago | In progress |
| Lab 3.2.2 Write-up | AP Cybersecurity | Baseline Network Traffic | Mon, Dec 14 · 8:00 AM | 348 words · 1.2 pages | Yesterday | In progress |
| Secular Ethics Reflection | Bible 12 | Ethics Reflection Paper | Wed, Dec 16 · 11:59 PM | 905 words · 3.0 pages | Dec 7 | Handed in |
| Unit 4 Project Explanation | AP Pre-Calculus | Unit 4 Project: Modeling | Fri, Dec 18 · 3:00 PM | 120 words · 0.4 pages | Dec 5 | In progress |
| Federalist No. 10 Response | U.S. Government | Federalist Papers Response | Tue, Jan 5 · 11:59 PM | Not started | Dec 4 | Not started |
| College Essay, Draft 3 | No class | Not linked | No due date | 648 words · 2.2 pages | Dec 2 | In progress |

### Screen 2 — Writing (a document open)

"The American Dream, Revisited" open for writing, with the Claude panel open.

- A way back to Documents. The title (editable-looking).
- What it is for: **English IV → Gatsby Argument Essay**, shown as two
  pickers/chips, and **Due Fri, Dec 11 at 11:59 PM**.
- **Instructions** (pulled from Canvas, shown as a short checklist):
  - Argue whether the American Dream is still achievable today.
  - Use at least three quotes from *The Great Gatsby*.
  - MLA format, 2–3 pages, Times New Roman 12.
  - Submit as a Word file on Canvas.
- **Editor** with a formatting toolbar: font (Times New Roman), size (12),
  bold, italic, underline, align left / centre / right, bullets, numbered
  list, clear formatting. The draft (use this text exactly):

  > The American Dream is still achievable, but it has quietly become a race
  > with staggered starting lines. In *The Great Gatsby*, F. Scott Fitzgerald
  > shows a country that promises anyone can rise, and then shows how much of
  > that rise depends on where a person began. Nearly a century later, the
  > promise sounds the same and the starting lines are even farther apart.
  >
  > Gatsby believes in "the green light, the orgastic future that year by
  > year recedes before us." He treats the dream as something effort alone
  > can reach. Yet every door he opens was first unlocked by money, and the
  > people born behind those doors, like Tom and Daisy, never have to run at
  > all.
  >
  > Today the same pattern shows up in the cost of college and housing. A
  > student who works two jobs and a student whose tuition is already paid
  > may want exactly the same future, but they are not running the same race.

- Status: **Saved just now · 612 words · about 2.1 pages in Word**.
- Actions: **Hand in** (primary — it offers "Save to Desktop" and "Submit to
  Canvas"; show that however suits your design) and **Mark complete**.
- **Ask Claude** panel, open, with this conversation:
  - You: *is my thesis clear?*
  - Claude: *Yes. "A race with staggered starting lines" is a clear, arguable
    claim. Say why the lines are staggered in the same sentence and it gets
    stronger.*
  - You: *fix the grammar in paragraph 2*
  - Claude: *Fixed 2 things in paragraph 2.* followed by a small "what
    changed" receipt: `recieds → recedes` and `never has → never have`.
  - A composer with the placeholder "Ask about this assignment…" and a send
    button. The panel has small Clear and Close controls.

### Screen 3 — Slideshow (a deck open)

"The Great Compromise", for **U.S. Government → Constitutional Convention
Presentation**, due **Thu, Dec 17**. Claude panel open.

- Seven slides: 1 The Great Compromise (title slide, subtitle "U.S.
  Government · Will Caldwell") · 2 Why they argued · 3 The Virginia Plan ·
  4 The New Jersey Plan · 5 How it was settled · 6 Why it still matters ·
  7 Sources. Show them as a strip/list of numbered miniatures and a way to
  add a slide.
- **Slide 2 is selected.** Its fields:
  - Title: `Why they argued`
  - Bullets (one per line): `Virginia Plan: seats by population` /
    `New Jersey Plan: one vote per state` / `Small states feared being outvoted`
  - Speaker notes: `Set up the fight before the fix. Big states wanted power
    to match their size; small states wanted an equal say.`
- A good-sized **preview of slide 2 as it will export**: a plain white 16:9
  slide, bold black title, three simple bullets. (The miniatures are the same
  plain white slides.)
- Primary action: **Make my PowerPoint**.
- **Ask Claude** panel, open:
  - You: *put researched bullets on slide 2 about why they disagreed, and cite them*
  - Claude: *Added 3 researched bullets to slide 2.* then a receipt line
    "Updated bullets on slide 2." and an opened **Sources (3)** list:
    1. U.S. Senate — A Great Compromise · senate.gov · backs up slide 2 bullets · "Small states feared being outvoted"
    2. National Archives — The Virginia Plan (1787) · archives.gov
    3. Library of Congress — The New Jersey Plan · loc.gov
  - Composer as on screen 2.

### Screen 4 — Copilot

- Saved chats: **Scholarship application** (active), **Find the Secrets
  lab**, **Common App activities list**; a way to start a new chat.
- Controls: **Working on** — a dropdown showing the pinned browser tab
  "Eagle Scholars Application — apply.eaglescholars.org"; a **model picker**
  showing "Sonnet" (others: Opus, Haiku); a view switch **Chat · Tab ·
  Documents**; a small "Opera connected" status.
- The conversation:
  - You: *fill in this scholarship form with my info from the resume I
    attached* — with an attachment chip "Will Caldwell Resume.pdf".
  - Four compact tool steps, each marked done: `Read Will Caldwell
    Resume.pdf` · `read_page` · `fill_many — 9 fields` · `screenshot`
  - Claude: *Filled 9 fields from your resume: name, school, GPA, graduation
    year, activities and the two short answers. I left **Submit** for you.
    The essay box still needs your own words.*
  - You: *save a list of what you filled in*
  - One tool step, done: `save_document`
  - Claude: *Saved.* followed by a **file card**: "Scholarship form - what I
    filled in.md" with **Preview** and **Open** buttons.
  - Composer: an attach (paperclip) button, the placeholder "Message
    Copilot…", a send button.
- A **live view of the browser tab** beside the conversation: draw the page
  being worked on inside a small browser-like frame with an address bar
  (apply.eaglescholars.org) — a simple scholarship form with these filled
  fields: Full name `William Caldwell`, School `Lakeview High School`, GPA
  `4.0`, Graduation year `2027`, Activities `Varsity soccer, Yearbook editor,
  Cyber club`, and an untouched "Submit application" button. Caption it as a
  live view that can be clicked.

## Rules

- **No emoji anywhere.** Icons are inline SVG that you draw (simple, one
  consistent stroke weight). This is a hard rule of the project.
- Static HTML + CSS only. No frameworks, no build step, no external scripts.
  (A few lines of inline JS are fine if a layout truly needs it.)
- Fonts: Google Fonts through a `<link>` are fine — the real app will bundle
  them — so pick open-licence families, and always give a sensible fallback
  stack. System fonts are fine too.
- **Design for a 1440 × 820 window with no page-level scrolling**: `html` and
  `body` are `height: 100vh; overflow: hidden`. A long document or list may
  naturally run on below the fold *inside its own pane*, but navigation,
  primary buttons, panel headers and the chat composer must all be fully
  visible, and nothing may be cut off at the window's edges.
- Use the sample content above exactly as written. No lorem ipsum, no empty
  grey placeholder boxes. Body text contrast at least 4.5:1.
- The app is called **Slate**. Draw a simple new wordmark or mark that suits
  your direction (the old one was a sage-green arc — do not reuse it).
- Stay inside your own mockup folder. Do not edit anything else in this
  project, do not start any server, do not run npm, do not use git, and do
  not open or drive any browser yourself. The ONLY command you need is the
  screenshot tool below.

## Save as you go

An earlier attempt at these mockups was cut off when the laptop went to sleep,
and everything that had not been written to disk was lost. It can happen
again. So:

- If your folder already has files in it, read them and carry on from there —
  do not start over.
- Write `style.css` and `1-documents.html` first, take the screenshot, look at
  it. Then build pages 2, 3 and 4 one at a time, each saved and photographed
  before you start the next.
- Never keep more than one file's worth of work unwritten. A rough page on
  disk beats a perfect one in your head. Get all four pages existing first,
  then spend the remaining effort polishing.

## Taking and checking screenshots

From the folder `/Users/williamcaldwell/Desktop/School Tracker/design-options/_mockup-source`:

```
node shoot.mjs <your-slug> "<Your Folder Name>"        # all four pages
node shoot.mjs <your-slug> "<Your Folder Name>" 2      # just page 2
```

It opens each page in a throwaway headless Chrome at exactly 1440 × 820 and
saves a 2x PNG to `design-options/<Your Folder Name>/` (for example
`1 Documents.png`). It also prints a warning when a page is wider or taller
than the window, or a font failed to load — treat every warning as a bug.

**You must look at your own screenshots** with the Read tool and fix what you
see. Work in rounds: build → shoot → look → fix. Do at least three rounds of
looking, and do not stop while any of these is true in any screenshot:

- text clipped, overlapping, or running out of its box
- something important cut off at the bottom or right edge
- misaligned edges, uneven gaps, cramped or oddly empty areas
- weak contrast, or text that is hard to read
- a part that looks default/unstyled (raw form controls, browser-blue links)
- the four screens not looking like the same product

## When you are done

Reply with: the files you made; which fonts you used; one short paragraph on
the design choices; and anything you know is still imperfect. Be honest — if
something does not look right, say so rather than describing it as finished.
