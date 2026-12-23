# Drawing practice app

`SPEC.md` is the user's prompt, word for word, and the source of truth. Never edit it.

## Starting a session (also when the user only says "continue")

1. Read this file, `PROGRESS.md`, `DECISIONS.md`, then the parts of `SPEC.md` for the current stage.
2. `git status`, `git log --oneline -15`. Inspect uncommitted work, then finish or revert it.
3. `npm install`, `npm run check`. Fix anything broken before adding to it.
4. Tell the user in two or three lines where things stand and what is next, then carry on without waiting.

Work in small tasks that leave the app running. Commit after each, with `PROGRESS.md` updated in the same commit.
"Verified" means run and looked at, never "code written". When a stage ends, go straight on to the next.

## Commands

- `npm run dev`: dev server on http://localhost:5173
- `npm run check`: type check, lint, unit tests, build
- `npm run e2e -- --trace off`: Playwright, every screen at 390, 820 and 1440 px (starts its own server from the build)
- `npm run shots -- <name>`: screenshots into `.shots/` (git-ignored). See `tools/shots.mjs` for the names. Look at them.
- `tools/`: scripts that produced the committed assets (skull, models, starter photos). Assets are in `public/`; no session needs to fetch them again.

## Colorblind rules (hard, every screen)

- Color never carries meaning alone: add a label, number, icon, pattern or position.
- Every color shown has its name in words beside it, plus its value 1 (black) to 10 (white).
- Overlay lines on photos are white with a dark outline (or the reverse), told apart by line style and label, never hue.
- Don't assume the user's type. Settings: protan, deutan, tritan, not sure. Default "not sure" checks all three.
- The interface itself is pure neutral gray, so it never skews color or value judgment. Keep it that way.

## Other fixed points

- The user draws on paper. The app shows, explains and times.
- Photos never leave the device. Never commit a Pexels key.
- A low-confidence detection must look uncertain and offer a manual fix.
