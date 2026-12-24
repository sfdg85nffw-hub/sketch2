# Decisions

Choices made and why, including things that failed. Newest at the bottom of each section.

## Environment

- The build container's network allows npm, GitHub raw files and `storage.googleapis.com`, but at the start of the project blocked Openverse, Wikimedia Commons and Pexels. So work that needs no photos (skull, forms, Loomis lesson, color math) was built before the starter pack, although the build order puts the starter pack in stage 1.

- Starter photos come from **Smithsonian Open Access** (National Portrait Gallery, CC0, on Amazon's public data service) and the **Library of Congress** (Carol M. Highsmith Archive, "No known restrictions on publication"). Neither needs a key or contact details. The Library's search answers about 7 to 12 quick requests, then refuses for a while: go slowly, about 15 seconds apart, and never try to get round its check. Its image host has its own, larger limit.
- Tried and dropped: **Openverse** gives this shared address 10 searches a day without an account. **Wikimedia Commons** refuses scripts that don't say who runs them (https://w.wiki/4wJS). **The Met** has mostly 19th-century prints. **NASA** works, but shows only astronauts.
- Portraits are historical and seven of the twelve are black and white: modern faces under CC0 are rare. For modern faces, use Pexels or your own photos. Five Library photos are only available at 1,024 px.

## App structure

- Hash routing (`#/loomis?photo=starter:portraits-01`), hand written. A static host needs no rewrite rules and a photo can be opened in any tool by link.
- Interface colors are pure neutral grays. It satisfies "neutral mid-gray around images" and makes "never use color alone" true by construction.
- The Loomis construction is one pure geometry module drawn by one 2D renderer, used by the lesson, the photo fit and the pen direction field, so all three always agree.

## 3D

- The "planes" skull is a voxel remesh of the outer shell, simplified on one half and mirrored. Decimating the 50 separate bones was not tried further: they come apart at the sutures.
- Skull shading uses a baked per-vertex openness value (`skull-ao.bin`), so sockets stay dark under any light without a screen-space pass.
- Light presets are fixed to the skull, mirrored when it is seen from its other side, so a profile is never all shadow.

## Loomis

- MediaPipe's canonical face, scaled so brow to chin is 4/3 of the ball's radius, matches Loomis almost exactly (side plane 0.745, nose base -0.63 against an ideal -0.667). So the lesson uses it with the thirds made exact, and the photo fit uses the person's own landmarks in the same units.
- The pose on photos comes from a least-squares fit of steady landmarks (bridge, brow, eye corners, temples), not from MediaPipe's matrix: the matrix assumes a camera and drifts off-center. The matrix is kept as a second opinion; if the two differ by more than 24° the fit is shown as unsure.
- Ball size is 60% from head width, 40% from brow-to-chin, because an open mouth lengthens the face.
- A true profile can't be read by the face detector, and the body detector doesn't find close-ups. The app shows its attempt as a guess, and the manual fit starts from a profile, three-quarter or front view in one tap, keeping the face where it is.
- Notes are computed from the projected construction, never written per angle, so they can't contradict the drawing.

## Detection

- MediaPipe 1.5.0 aborts in `getAsFloat32Array`/mask output when the input width is not a multiple of 4. `cut()` in `src/lib/detect/vision.ts` rounds it. Don't remove that.
- Faces small in the frame are missed on the whole image, so the search goes on with a crop around the pose detector's head, then overlapping tiles.

## Gesture

- Pose model: the "full" MediaPipe model (9 MB). The "heavy" one (30 MB) gave practically the same lines on the test figures, so it isn't worth the download for an offline app.
- Lines are built from joints plus anatomy, not joint to joint: thighs bow to the front and outside, calves to the back, the back bows by the measured outline of the waist when no arm hides it, and the line of action is the single cubic closest to the whole path.
- The nine steps of the spec stay as nine steps; where a step has two lines, they are drawn one after the other and numbered.
- Limbs that run outside the photo are left out instead of drawn over the edge. Joints the detector can't see give broken lines called "a guess".
- Tapping asks for the nine points in the spec. Elbows and knees are guessed from limb length, and joint handles open straight away to fix them.
- Drawings on a photo are stored in photo pixels, so they stay put when zooming.

## Color

- Value 1 to 10 is `1 + 9 × L*/100`, rounded. Names come from Oklch hue, chroma and lightness in `naming.ts`, tuned against about 70 known colors. Brown, tan, beige, olive and pink are carved out of orange, yellow and red by lightness and chroma.
- culori applies Machado's color-blindness matrices to whatever numbers it gets, but they were derived for linear light, so `confusion.ts` hands it linear values.
- "Could be mistaken for" tries colors of the same lightness round the wheel and keeps those that differ clearly for most people but hardly at all after simulation (full severity).
- spectral.js weights a color by factor², so parts go in as √parts: two parts are then really twice the paint. Water is the paper color mixed in, six strengths from butter to weak tea.
- All 23,964 mixes are computed once per box (about 50 ms) with spectral.js's own formula in a tight loop; a unit test checks it against `spectral.mix`.
- CIEDE2000 is lenient on missing vividness, so a large chroma shortfall alone makes a match "out of reach".
- Ranking adds 1.6 per extra pan and 3.5 for Chinese White, so water lightens before white.
- Starting paint colors and tinting strengths are my own estimates and are labeled "estimate" everywhere until calibrated.
- Calibration: the sheet mirrors the box, two squares per pan. White balance from a bare-paper marker, plus a plane fitted to paper seen between squares to level uneven light. The diluted square sets the paint's tinting strength.
- Phone bottom bar: Practice, Loomis, Gesture, Color, More. Skull, Forms and Pen are under More.

## Fude pen

- The plan is computed in a web worker on a copy of the photo 900 px long, so sliders stay smooth.
- Line widths are millimeters on an A5 page (long side 200 mm), taken from my nib's settings. Flipped = thinnest, steep = a little above that, low = thickest.
- Head photos: strokes lie on the planes of the fitted Loomis head and wrap round its upright axis, tipped 32 degrees so they don't read as wrinkles. The head gets its own share of the lines, and its features come last, as accents.
- Buildings: straight edges are found first, then up to two vanishing points. Strokes run to the nearest wall's point; sloped edges (roofs, gables) steer what is right beside them. Level lines are ignored while looking for receding walls and count as a head-on wall afterward.
- Anything else: strokes follow the edges around them, and slant the easy way where nothing gives a direction.
- A photo's own subject decides whether it is a building. The body detector sometimes sees a figure in a façade, and used to overrule the straight edges.
- On buildings the sky joins the white zone and has no say in the value limits, because a pen sketch leaves it as paper however dark its blue is. The skyline is then always drawn. A switch turns this off. A gray, cloudy sky isn't recognized and is treated like any other area.
- The darkest zone becomes dense cross-hatching instead of black when it covers over 45% of the page or isn't really dark.
- A drag turns the connected area under it. A switch turns every area with that number.
- Washes are previewed in gray, since value is what they are for there. Color recipes are one tap away.
- With ink that isn't waterproof the wash defaults to paint first; "let it bleed" shows roughly what will happen.
- During a timed run the photo stays on the stage and the plan is one tap away, because I draw from the photo.

## Offline

- The service worker is a short hand-written file (`tools/sw.js`); a build step fills in the file list with content hashes, so an update fetches only what changed.
- Small files are saved during install. Files over 1.5 MB (detection engine and models) follow afterward, so the app opens quickly on a slow line. Settings shows how far it is.
- A new version waits until I press Reload, so it never swaps code in the middle of a session.
