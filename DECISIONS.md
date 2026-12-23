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
