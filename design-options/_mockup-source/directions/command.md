# Direction 3 — "Command"

A pro tool built for speed — the Linear / Raycast / Superhuman / Zed school. Dense, exact, keyboard-first. Neutral near-black, hairline dividers instead of boxes, one sharp accent, monospace for metadata and shortcuts. Flat: no gradients, no glows, no drop shadows, corner radii 4–6px at most. Everything aligned to a strict grid.

## Palette
- background #0C0C0D (a neutral black — absolutely no blue or green tint; the old app was blue-grey and this must not resemble it) · panel #121214 · raised / hover #19191C · hairlines #26262A
- text #EDEDEF · secondary #A1A1AA · quiet #71717A (labels only, never body text)
- ONE accent: signal amber #FFB224 (with dark text #1A1300 on amber). Use it sparingly: the focused-row marker, the primary button, the active tab underline, the text cursor, an in-progress dot. In the corrections receipt show the removed word struck through in quiet grey and the new word in amber. No greens anywhere.
- the slide preview and the web page in the live view are white because that is what they really are. The essay editor is a dark focus-mode editor (light text set in Times New Roman, generous line height, a comfortable measure) with a hairline "page 2" marker where the page would break — no white page.

## Type
Geist for UI and Geist Mono for metadata, shortcuts, counts and dates (both are on Google Fonts; fall back to Inter / ui-monospace). 13px base, tight.

## Navigation
No sidebar. A 44px top bar: a small block mark + "slate" wordmark; the four tools as a compact tab strip with number keycaps (1–4) and an amber underline on the active one; a wide command field in the middle ("Search or run a command…" with a ⌘K keycap); and at the right a sync dot + "Canvas synced 2:05 PM", then Canvas and Admin as small icon buttons. A 26px status bar along the bottom in mono: counts and the shortcuts that apply to this screen (for example `N new · ↑↓ move · ↵ open · ⌘K commands`).

## Screens
1. Documents — a dense list like Linear's issue list: status icon, title, class, assignment, due, size, edited in aligned columns, ~40px rows, quiet group headers (This week / Later / No due date), the first row focused with an amber marker. Use the remaining width for a preview pane of the focused document (its assignment, instructions and opening lines). A "New document" button with an N keycap.
2. Writing — three panes divided by hairlines: properties (Class, Assignment, Due, Status as key–value rows) and the Instructions checklist on the left; the focus-mode editor in the centre with a slim toolbar and the status line; Ask Claude on the right as a compact thread with mono "you" / "claude" labels and the receipt as a tiny diff. The composer has a ⌘↵ hint.
3. Slideshow — the slide list as numbered rows (01–07), the white preview, the three fields as a tidy properties form, and Claude with Sources as a numbered list.
4. Copilot — the chat list, the conversation with tool steps as terminal-style log lines (tick, mono tool name, detail), and the live tab view in a hairline frame.

Dense must still be comfortable to read: do not go below 12px for anything that matters, and keep a clear hierarchy.
