# Decisions

Choices made and why, including things that failed. Newest at the bottom of each section.

## Environment

- The build container's network allows npm, GitHub raw files and `storage.googleapis.com`, but at the start of the project blocked Openverse, Wikimedia Commons and Pexels. So work that needs no photos (skull, forms, Loomis lesson, color math) was built before the starter pack, although the build order puts the starter pack in stage 1.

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
