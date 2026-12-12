# Pick up here

Last updated: 2026-12-12, on Will's Mac.

This page always says where the project stands. Claude updates it and uploads it to GitHub after every message that
matters, and checks GitHub for changes made on the other device before each reply, so it's the latest word whether
Will picks up on his Mac or his PC. The project's hooks (`.claude/settings.json`) do the checking and uploading by
themselves. Claude's working rules are in [CLAUDE.md](CLAUDE.md).

## Right now

Slate is Will's school-tools app (Documents, Slideshows, Copilot and Watermarks, plus Canvas, Settings and Admin),
running on his own computer; the browser copilot lives in `browser-copilot/`. Round 78, the Aurora redesign with six
colour schemes (each dark and light) and a Settings page, is live on the Mac, and Will hasn't said what he thinks of
it yet. Canvas has refused Slate's token since 2026-09-23, so Will has to paste a new one on the Canvas page.

## Recent messages

Newest first: one line for each message that matters for the project (what Will said or asked, what Claude did or
answered), so whichever device Will uses next knows what was just said. The last 20 stay here; git history has the
rest. Never a password, a key or a personal detail.

- **2026-12-12, Mac.** Connection finished and checked end to end: the PC's first Claude Code session got its
  GitHub check note and its update reached the Mac. Will's PC folder is `Desktop\School Tracker`.
- **2026-12-12, PC.** First Claude Code session in the PC folder: the GitHub check note arrived, so the hooks work here.
  Claude read the handoff files and confirmed the copy is in step. Nothing was deployed or published.
- **2026-12-12, PC.** This copy was connected from the Mac and tested: it received the commit from the Mac and uploaded this one.
- **2026-12-12, Mac.** Will asked to connect this project to his PC and put the files on the PC desktop. Claude set
  up the GitHub copy, the hooks and the PC's copy (`Desktop\School Tracker`), and tested the round trip. The hidden
  Claude helpers now skip project settings so the hooks can't run inside them. An older PC copy in
  `Desktop\Projects\School Tracker` has 4 commits from Aug 31 - Sep 1 that never reached GitHub; left untouched.
- **2026-12-10, Mac.** Will asked whether Slate could be sold or run as a subscription. Claude said not as it stands
  (it runs on his personal Claude plan and Canvas token, and the unlimited rewriting plus Watermarks would read as a
  cheating tool) and offered to write up what an organizer-only version would take. No answer yet.
- **2026-12-10, Mac.** Round 78: Aurora built into Slate and the copilot, six colour schemes each dark and light, a
  Settings page. Found Canvas refusing the token since Sep 23 (now shown, with a box for a new token) and the Desktop
  icon starting Slate without Claude on its PATH (fixed).

## Still to do

1. Will pastes a new Canvas token on the Canvas page. Until then the assignment picker only knows what was synced by
   Sep 22.
2. Will looks at the new design and picks a colour scheme, or says what to change.
3. The PC's installed Desktop app (`%LOCALAPPDATA%\Slate`) is still build 7 from August. When Will wants the new
   version there, run `npm run push` from the PC folder (his data there stays put).
4. Decide what to do with the older PC copy's 4 unpushed commits (CLAUDE.md, round 79). Don't delete that folder:
   its `data\slate.db` is the PC's old Slate data.

## Working from the PC and the Mac

The Mac (`~/Desktop/School Tracker`) and the PC (`C:\Users\toast\OneDrive\Desktop\School Tracker`, the real folder on
the PC desktop) are equal working copies; GitHub (`wcaldwell2009/slate`, private) keeps them in step.

- Claude Code has to be opened in the project folder, so the hooks load. Every message Will sends then comes with a
  "GitHub check" note for Claude. If one doesn't, reopen Claude Code in the folder.
- Each device has its own git-ignored files (`.env`, data, installed dependencies). They are never copied between
  machines, so each computer has its own Slate data and its own Canvas connection.
- From the Mac, `ssh pc` reaches the PC, and from the PC, `ssh mac` reaches the Mac, when Tailscale is connected on
  both (school wifi blocks it). Anything that talks to GitHub on the PC over SSH goes through the content automation
  project's desktop helper.
