# Direction 6 — "Aurora"

AI-first. Claude is the centre of the app instead of a panel tucked in a corner — the look of the newest AI workspaces (ChatGPT's canvas, Claude's artifacts, Perplexity, Raycast AI): a deep night background with a soft aurora glow, a prompt box as the hero, and the work shown as a canvas beside the conversation. Atmospheric, modern, a little magical — but calm and easy to read.

## Palette
- background: deep violet-black #0B0A14 → #100E1E (never blue-grey — the old app was blue-grey and this must not resemble it), with two or three very large, very soft blurred glows behind the content — violet #7C3AED, magenta #DB2777, cyan #22D3EE at low opacity. Subtle: atmosphere, not a nightclub.
- surfaces: rgba(255,255,255,.04–.07) with 1px rgba(255,255,255,.09) borders, radius 16–20px
- text #F4F2FF · secondary #B6B1CC · quiet #8D88A6 (labels only, never body text)
- accent: a gradient violet #8B5CF6 → pink #EC4899 → warm orange #FB923C for the primary button, the active nav glow and the glowing border of the prompt box; plain #A78BFA wherever a flat accent is needed. No greens.
- the student's actual work is a bright page: the document sheet, the slide preview and the web page in the live view are white with dark text, softly lit against the dark. The page is the "canvas".

## Type
Instrument Serif for the big hero line and for document / deck titles (large, elegant); Inter or Instrument Sans for the UI.

## Navigation
A slim floating rail at the left — a rounded capsule about 64px wide, detached from the window edges — with the Slate mark at the top, the four tools as icons with tiny labels (the active one lit by the gradient), and Canvas and Admin as smaller icons at the bottom. It must not read as a text sidebar.

## The big layout idea
The conversation comes first. On the working screens the chat with Claude is a full-height column on the LEFT (next to the rail) with its glowing composer at the bottom, and the work — document, deck, or browser tab — is the canvas on the RIGHT.

## Screens
1. Documents — a hero: a large serif line such as "What are we writing today?" above a wide glowing prompt box (placeholder "Name a new document, or tell Claude what it is for…") with quick-start chips under it (New document · From a Canvas assignment · Continue "The American Dream, Revisited"). Below it, all six documents with every field, as neat rows or a two-column grid on translucent surfaces. "Canvas synced 2:05 PM" somewhere quiet. Keep the hero compact enough that all six documents are fully visible.
2. Writing — the chat column on the left (the conversation from the brief, the receipt as a neat inset, the composer); the canvas on the right: a header with the title, class → assignment chips, the due date, Hand in (gradient) and Mark complete; the Instructions as a compact strip or card; the white page with a floating toolbar; the status line.
3. Slideshow — the chat on the left with the Sources list; the canvas on the right with the white preview, the three fields, and the seven miniatures as a strip.
4. Copilot — the natural home of this idea: the conversation on the left with the saved chats and the controls above it, and the live browser tab as the canvas on the right.
