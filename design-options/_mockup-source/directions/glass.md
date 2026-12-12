# Direction 2 — "Glass"

Apple's "Liquid Glass" language (macOS Tahoe / iOS 26): frosted, translucent controls floating above the content over a soft, luminous wallpaper; big concentric rounded corners; light and airy. It should feel like a native 2026 Mac app, not a web page.

## Palette
- wallpaper: a soft multi-stop gradient with two or three big blurred colour blooms — pale sky blue (#CFE2FF), lilac (#E4D8FF), warm peach (#FFE2D0) — bright, but gentle enough that text on glass stays easy to read
- glass: rgba(255,255,255,.55–.72) with `backdrop-filter: blur(24–30px) saturate(180%)`, a 1px inner highlight (rgba(255,255,255,.75)) and a soft wide shadow (for example 0 12px 40px rgba(31,41,90,.12)). Vary the opacity by layer so panels read as stacked glass.
- content that is the student's actual work — the document page, the slide previews, the web page in the live view — is solid white. Chrome is glass; content is opaque.
- text #14161F · secondary rgba(20,22,31,.64) · accent: vivid blue #0A6CFF for the primary action, selection and your own chat bubbles; soft tints for status chips. No greens.

## Type
The system UI font — `font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif` (load Inter as the fallback). Titles semibold with tight tracking, like macOS.

## Navigation
A floating DOCK centred at the bottom — a pill-shaped glass capsule holding the four tools as icons with labels, a hairline divider, then Canvas and Admin as smaller icons. The active tool sits in a brighter glass bubble. No sidebar and no full-width bars: everything is a floating capsule or sheet with the wallpaper visible in the gaps between them. A slim floating capsule at the top carries the window title / breadcrumb, the sync status and the primary action.

## Screens
1. Documents — a grid of glass tiles (3 × 2), each with a small white page thumbnail (draw the page with faint text lines), the title, class → assignment, due, size, last edited, and a status chip. "New document" is the blue capsule button.
2. Writing — the white page floating in the centre with a floating glass formatting capsule above it; a glass sheet on the left for the assignment and the Instructions; Ask Claude as a floating glass panel on the right with chat bubbles (yours blue, Claude's frosted white) and the "what changed" receipt as a small inset list.
3. Slideshow — a glass slide navigator of white miniatures, the large white preview, the three fields in a glass inspector, and the Claude panel.
4. Copilot — a glass list of chats, the conversation, and the live tab view as a glass window with a small address bar.

Watch the vertical budget: the top capsule + the bottom dock + gaps eat roughly 150px of the 820. Keep both slim, and make sure nothing important hides behind the dock.
