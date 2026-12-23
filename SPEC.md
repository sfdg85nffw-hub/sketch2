# Build: a drawing practice app for portraits, gesture and urban sketching

You are in a new folder. Run `git init` if there is no repo yet, and build the whole app described here. Don't stop to ask me questions: make the sensible choice, write it in `DECISIONS.md`, and keep going.

**Quality comes before speed or token use.** I expect this to take several sessions and I don't mind waiting. Never simplify a feature, skip a check or thin out the spec to finish sooner.

## Working across sessions

Usage limits (hourly and weekly) will cut you off, possibly mid-edit and without warning. Assume any moment could be the last of a session, and that the next one starts with no memory of this one.

**Before writing any app code**, commit these files:

- `SPEC.md`: this prompt, word for word. It is the source of truth. Don't edit it down.
- `CLAUDE.md`: short. How to run, test and take screenshots, the colorblind rules, and the instruction to follow the "Starting a session" steps below.
- `PROGRESS.md`: every stage in "Build order" broken into small tasks, each with a status (not started, in progress, built, verified) and how it was verified. At the top, a "Next step" line specific enough for someone who has seen nothing else.
- `DECISIONS.md`: choices made and why, including approaches that failed, so they aren't tried again.

**While working**

- Work in small tasks that each leave the app running. Commit after every one, with `PROGRESS.md` updated in the same commit.
- Before a long or risky task, write what you're about to do in "Next step" and commit that first.
- Finish and verify one stage before starting the next. Mark a task "verified" only after running it and looking at the result, never because the code was written.
- Keep downloaded models, photos and extraction scripts in the repo, so no session depends on fetching them again.

**Starting a session** (including when I only say "continue")

1. Read `CLAUDE.md`, `PROGRESS.md` and `DECISIONS.md`, then the parts of `SPEC.md` for the current stage.
2. Check `git status` and the recent log. If there is uncommitted work, inspect it, then finish it or revert it. Don't assume it works.
3. Install if needed, then run the build and tests. Fix anything broken before adding to it.
4. Tell me in two or three lines where things stand and what you're doing next, then carry on without waiting for a reply.

**Ending a stage**

- Test it, look at its screenshots, reread that part of `SPEC.md` line by line, and fix the gaps.
- Then keep going to the next stage. Don't stop to ask whether to continue.

## Who it's for

Me, one user. I draw **on paper** with fude fountain pens and paint with a Winsor & Newton 12 half-pan pocket set. The app sits beside my sketchbook on a tablet, laptop or phone. Its job is to show, explain and time.

**I am colorblind.** Treat these as hard rules on every screen:

- Never use color alone to carry meaning. Always add a text label, number, icon, pattern or position.
- Every color shown has its name in words beside it, plus its value (lightness) from 1 (black) to 10 (white).
- Overlay lines on photos are white with a dark outline (or the reverse) and are told apart by line style and label, never by hue.
- Don't assume my type. Settings offers: protan, deutan, tritan, not sure. Default to "not sure", which checks all three.

## Stack

- Vite, React, TypeScript (strict), Three.js. Static site, no backend, no accounts. Installable PWA that works offline except for fetching new photos.
- IndexedDB for my photos, history and calibration. `localStorage` for settings.
- Pointer Events for touch, pen and mouse. Layouts must work at 390 px, 820 px and 1440 px wide.
- Look: a calm studio tool. Neutral mid-gray around images so it doesn't skew how I judge value, large touch targets, the reference image as big as possible, controls that hide during a pose.

## Facts already checked (use these, don't guess)

**Paints: Winsor & Newton Cotman Sketchers' Pocket Set, 12 half pans**

| Paint | Pigment | Notes |
|---|---|---|
| Lemon Yellow Hue | PY175 | transparent |
| Cadmium Yellow Hue | PY65, PY97 | transparent, staining |
| Cadmium Red Pale Hue | PR255, PY65 | transparent, staining |
| Alizarin Crimson Hue | PR179 | transparent |
| Ultramarine | PB29 | transparent, granulating |
| Cerulean Blue Hue | PB15 | opaque |
| Viridian Hue | PG7 | transparent, staining |
| Sap Green | PG36, PR101, PY139 | transparent, staining |
| Yellow Ochre | PY42 | opaque |
| Burnt Sienna | PR101 | transparent |
| Burnt Umber | PBr7, PY42 | opaque |
| Chinese White | PW5 | opaque |

**Skull model** (tested, renders as a convincing anatomical skull)

- Download: `https://raw.githubusercontent.com/Charleeh/ecorche/320805e06aee51e2e6f6b22533eb2a59d43f2d4d/model/ecorche.glb`
- SHA-256: `9744d3dffced835961104447d23a781ad469588289ce322d84d000e0d498326c`
- It is a full figure with one named mesh per structure. Read the name from node `extras.name`. Write a script with `@gltf-transform/core`, `/extensions` and `/functions` that keeps only names matching the pattern below, then runs `prune()` and `dedup()`:

```
/^(Frontal bone|Occipital bone|Sphenoid bone|Ethmoid|Vomer|Mandible|(Left|Right) (parietal bone|temporal bone|zygomatic bone|maxilla|nasal bone|lacrimal bone|palatine bone|inferior nasal concha)|.* tooth)$/
```

- Expect 50 meshes, about 58,000 triangles, about 860 KB. Y is up and the face points toward +Z.
- Commit the resulting `skull.glb`. It is CC BY-SA 4.0. Show this credit in the app: "Écorché (github.com/Charleeh/ecorche), CC BY-SA 4.0. Based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0."
- Do not build a skull from primitives. If the download fails, say so clearly in your final report.

**Libraries**

- Paint mixing: `spectral.js` (MIT, Kubelka-Munk). Not `mixbox`, which is non-commercial.
- Color math: `culori` (MIT).
- Face and pose landmarks: `@mediapipe/tasks-vision` (Apache-2.0). Face Landmarker can return a head-pose matrix (`outputFacialTransformationMatrixes`). Bundle the WASM and model files locally. Photos never leave the device.

**Photos: Pexels API**

- `GET https://api.pexels.com/v1/search` with an `Authorization: <key>` header; `orientation` and `per_page` (max 80) are supported. Default limits are 200 requests an hour and 20,000 a month.
- I paste my free key in Settings. Never commit a key.
- Always show the photographer's name and a link to Pexels.

## Features

### 1. Timed practice (the home screen)

- Pick a subject: **Gesture**, **Portraits**, **Architecture**, or **Mixed**. Pick **1, 2, 3 or 5 minutes**. Pick the number of poses, or "until I stop". Two taps should be enough to start with my last settings.
- Real, random photographs only. Keep about 25 varied search phrases per subject (gesture: dancers, climbers, athletes, people working, clothed figures with the whole body visible; portraits: varied ages, ethnicities, angles and lighting; architecture: facades, street corners, stairwells, domes, markets, old towns, brutalist, interiors). Choose a random phrase and a random page, and don't repeat a photo until I've seen everything available.
- Three sources: Pexels, my own uploads, and a bundled starter pack of 12 photos per subject so it works with no key. Fetch the starter pack at build time from Openverse or Wikimedia Commons, CC0 or public domain only, with credits in a JSON file. **Open and look at every starter photo** and replace any that don't fit the subject. Never use generated images.
- Controls: pause, skip, previous, flip horizontally, grayscale, grid. A subtle time bar, an optional soft chime at 10 seconds left, an optional 5-second gap between poses. Preload the next photo. Keep the screen awake.
- Drive the timer from timestamps so it stays accurate in a background tab.
- At the end, show a contact sheet. Each photo can be opened in Loomis, Gesture, Color or Pen (features 3, 4, 6, 7).

### 2. 3D skull

- Orbit freely by drag, pinch to zoom. Preset buttons: front, three-quarter left and right, profile, from below, from above, back. A "random pose" button, and "lock pose" to prevent accidental movement while I draw.
- A movable light with real cast shadows, plus presets: Rembrandt, side, top, under, flat.
- View modes: natural bone; clay; 3-value and 5-value posterize; planes (simplified facets); cross-contour lines.
- Toggles: hide the jaw, labeled bones, and a Loomis ball-and-plane overlay fitted to the skull so I can see how the construction relates to real bone.
- "Timed skull": random pose and light at 1, 2, 3 or 5 minutes.

### 3. Loomis head

**Lesson.** A rotatable 3D construction with a step slider. Each step adds one thing, shows the previous steps faintly, and has one or two sentences on what to draw and the usual mistake:

1. Ball for the cranium
2. Slice off the sides (side-plane ovals, about two thirds of the ball's height)
3. Cross on the side plane, setting the tilt
4. Brow line wrapped around the ball
5. Center line, setting the turn
6. Mark thirds: hairline, brow, nose base, chin
7. Drop the jaw from the side plane
8. Eye line, nose wedge, mouth, ears between brow and nose base
9. Main planes of the face
10. Neck and shoulders

The construction must stay correct at any angle. Presets for front, three-quarter, profile, looking up and looking down.

**Apply to a photo.** Load any photo. Use the face landmarks and head pose to place the same 3D construction over the face, then step through the same 10 steps on top of the real person, with notes specific to that head ("turned about 35° to your left, tilted down: brow line bows downward, more of the top of the head shows, the chin tucks in"). Check that such notes are geometrically right. I can always drag, rotate and scale the fit by hand. When no face is found (profiles, extreme angles), start with a manual fit instead of failing.

### 4. Gesture, one line at a time

- Load a photo. Detect the pose, then reveal lines **one at a time** with Next and Back: line of action, head, spine and ribcage, pelvis tilt, shoulder line against hip line, weight-bearing leg, other leg, arms, hands and feet as simple shapes.
- Lines are flowing C-curves, S-curves and straights with thick-to-thin weight, not a stick skeleton joining the joints. Animate each stroke in the direction I should draw it.
- Each step has one short sentence: what to look for and why. For example, where the weight sits, or what is stretching and what is compressing.
- Draggable control points correct any line. If detection fails, I place the head, shoulders, hips, hands and feet by tapping.
- "Try first" mode: hides the answer until I've drawn my own line, then compares.

### 5. 3D forms and contour lines

- Sphere, egg, cylinder, cone, box, torus, bent tube, capsule, and combinations (two intersecting forms; a simplified torso).
- Rotate each form. Toggle cross-contours (wrapping) and long contours (running the length), with adjustable spacing. Hidden lines can be shown dashed.
- Practice mode: gives me a random form and angle with no lines, I draw, then reveal the answer.
- Explain briefly how ellipses open and close as they move away from eye level.

### 6. Color helper

**Identify.** Load a photo and tap or drag a loupe. It averages a small area and says, in large text:

- a plain name first ("dull reddish brown"), then lighter or darker, warmer or cooler, and vivid or muted compared with its surroundings
- value 1 to 10
- a warning when that color is likely to be confused by someone with my type, and what it could be mistaken for

Also: "Find a color" (choose "red" and everything red gets a hatched highlight with the rest in gray), a simplified 5-to-8 color map with numbered, named regions, and a value-only view.

**Choose paint.** For any tapped color, suggest up to three recipes from the 12 pans:

- Written so I never have to recognize a pan by eye: "Pan 9 Yellow Ochre (row 2, 3rd from left): 2 parts. Pan 4 Alizarin Crimson: 1 part. Milk-strength." Include a diagram of the box with the pans numbered.
- Search all 1-, 2- and 3-pan mixes and several dilutions over white paper using `spectral.js`, ranked by CIEDE2000, preferring fewer pans. Lighten with water before white.
- Name the result, its value, and how close the match is (close, approximate, or out of reach). Say what to add if the mix goes too warm, cool, dark or bright.
- Warn when two pans or mixes in the recipe may look alike to me, and how to tell them apart (pan position, label, value on a test swatch).

**My box.** Pan names, order and rows are editable, since my box may be arranged differently.

**Calibration.** Your starting colors for each paint are estimates; label them that way in the app. A guided flow has me paint numbered swatches (full strength and diluted) on white paper and photograph them. White-balance from the bare paper and replace the estimates.

### 7. Fude pen: hatching and rendering

- **Pen basics**: a diagram showing how the bent nib changes line width. Low angle to the paper gives a broad line, steep gives a thin one, and flipping the nib gives the finest. Settings: my nib's thinnest and thickest line, and whether my ink is waterproof.
- **Plan for a photo**: split it into 3 to 5 value zones (adjustable) and give each numbered zone a treatment: leave white, single hatch, cross-hatch, dense cross-hatch, or solid black with the broad side. Zones are labeled and patterned.
- **Direction**: suggest hatching that follows the form, with arrows over the photo. On faces use the fitted Loomis head, on buildings use the wall and roof planes, elsewhere estimate from the image. I can redirect any zone by dragging.
- **Preview** the photo as fude line work with varying line width, revealed in stages: big shapes, shadow shapes, first hatch, second hatch, blacks and accents.
- Show two or three approaches for the same photo: line only, line plus hatching, line plus watercolor wash. If my ink isn't waterproof and I pick the wash, tell me to paint first or let the lines bleed on purpose.
- Give a time-boxed version for 1, 2, 3 and 5 minutes: what to do and what to leave out.

### Shared drawing layer

Features 2 to 5 have an optional transparent layer to sketch on: pressure-sensitive where supported, undo, clear, opacity, hide. Keep it simple. No layers panel, brush library or export suite.

## Traps to avoid

- Photos drawn to a canvas without CORS taint it, and pixel reading then fails. Load with `crossOrigin="anonymous"` and test it on a real Pexels image if a key is available. Otherwise mock the response and say it wasn't tested live.
- Service workers and the screen wake lock need HTTPS or localhost, so they fail on a tablet opening `http://192.168…`. Degrade gracefully, and have the README give a simple HTTPS route (a static host such as GitHub Pages).
- Respect EXIF rotation on phone photos.
- Pause 3D rendering when nothing changes, and dispose of Three.js resources on leaving a screen.
- Low-confidence detection must look uncertain and invite correction. Never present a guess as fact.
- Every photo tool needs a manual path that works when detection fails.

## Build order

1. Scaffold, design tokens, navigation, settings, storage, photo sources and starter pack
2. Timed practice
3. Skull, then 3D forms
4. Loomis lesson, then Loomis on photos
5. Gesture
6. Color helper
7. Fude pen
8. Offline support, accessibility pass, README

Each stage must be usable by itself, so I can practice with the finished parts while the rest is being built.

After stage 8, do a final review as if you had never seen the code: go through `SPEC.md` from top to bottom, use every feature, list every gap in `PROGRESS.md`, and fix them all. The app isn't finished until that list is empty or each remaining item has a reason I can read.

## Done means

- `npm install && npm run dev` works from a fresh clone. `npm run build`, type check, lint and tests all pass.
- Unit tests cover color naming, value scale, recipe search, colorblind confusion warnings, timer accuracy including pause, no-repeat photo selection, and Loomis geometry at several angles.
- Playwright opens every screen at all three widths with no console errors.
- **You have looked at the screenshots**: the skull in three poses, the Loomis steps on at least three starter portraits, gesture lines on at least three figures, a color recipe, and a hatching plan. Fix what looks wrong. Overlays that miss the face or body are bugs.
- Every screen still makes sense in a grayscale screenshot.
- No placeholder text, dead buttons or "coming soon".
- The README covers setup, getting a Pexels key, opening the app on a tablet, and credits.

Finish with a short report: what works, what you couldn't test, and anything you'd do differently from this spec.
