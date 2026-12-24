# Progress

**Next step:** nothing open. Only what needs the user's own things is left: see Gaps.

Statuses: not started, in progress, built, verified (say how).

## Stage 1: scaffold, settings, storage, photo sources
| # | Task | Status | Verified by |
|---|---|---|---|
| 1.1 | Scaffold, strict TS, lint, unit tests, e2e, screenshots script | verified | `npm run check` and e2e pass; a fresh clone installs and starts |
| 1.2 | Design tokens, navigation at 390/820/1440 | verified | looked at every screen at 390, 820 and 1440 px |
| 1.3 | Settings (localStorage), including color vision type and Pexels key | verified | screenshots; e2e saves a key against a mocked Pexels |
| 1.4 | IndexedDB: uploads, history, seen photos, calibration | verified | e2e: upload, session history and contact sheet; calibration went through |
| 1.5 | Uploads with EXIF rotation baked in | verified | e2e with a sideways phone photo |
| 1.6 | Pexels source, 25 phrases per subject | verified, mocked only | e2e with mocked answers, untainted canvas included. No key was available, so never tried live |
| 1.7 | No-repeat picker with unit tests | verified | unit tests |
| 1.8 | Starter pack: 12 photos per subject, CC0 or PD, every one looked at | verified | looked at every photo, on its own and in the app; e2e |

## Stage 2: timed practice
| 2.1 | Setup screen: subject, minutes, count; start in two taps | verified | screenshots at all widths, with and without photos |
|---|---|---|---|
| 2.2 | Timer from timestamps, unit tests with pause and background | verified | unit tests |
| 2.3 | Session screen: pause, skip, previous, flip, grayscale, grid, time bar, chime, gap, preload, wake lock | verified | screenshots of controls, quiet, gap, paused, grid, gray and flip at 390, 820 and 1440 px |
| 2.4 | Contact sheet, open photo in Loomis, Gesture, Color, Pen | verified | screenshots at 390 and 1440 px; e2e |

## Stage 3: skull, then 3D forms
| 3.1 | Extraction script and committed skull.glb, checksum verified | verified | SHA-256 matches, 50 meshes, 58,172 triangles, 858 KB; looked at renders |
|---|---|---|---|
| 3.2 | Orbit, presets, random pose, lock | verified | screenshots of every view mode, preset, labels and overlay |
| 3.3 | Movable light, cast shadows, presets | verified | screenshots of every view mode, preset, labels and overlay |
| 3.4 | View modes: bone, clay, 3 and 5 value, planes, cross-contour | verified | screenshots of every view mode, preset, labels and overlay |
| 3.5 | Hide jaw, bone labels, Loomis overlay | verified | screenshots of every view mode, preset, labels and overlay |
| 3.6 | Timed skull | verified | screenshot at 390 px |
| 3.7 | Shared drawing layer | verified | drew with the pointer at 390 px |
| 3.8 | Forms, contours, hidden lines, combinations | verified | screenshots of all ten forms, unit tests |
| 3.9 | Forms practice mode, ellipse explanation | verified | screenshots of practice and ellipse modes |

## Stage 4: Loomis
| 4.1 | Construction geometry with unit tests at several angles | verified | unit tests at five angles; looked at renders |
|---|---|---|---|
| 4.2 | Lesson: 10 steps, presets, rotation | verified | screenshots at 1440 and 390 px |
| 4.3 | Face detection, fit to landmarks | verified | looked at all 12 starter portraits: 11 fit, the true profile is shown as a guess |
| 4.4 | Ten steps on the photo with head-specific notes, checked for geometry | verified | unit tests on notes; screenshots of steps 7 to 10 |
| 4.5 | Manual fit: drag, rotate, scale; path when no face is found | verified | screenshots of a profile with no face found and a sideways head |

## Stage 5: gesture
| 5.1 | Pose detection, confidence shown | verified | looked at all 12 starter figures; the least certain is shown as a guess |
|---|---|---|---|
| 5.2 | Stroke building: flowing curves, thick to thin | verified | unit tests; screenshots of all nine steps |
| 5.3 | Next/Back reveal, animated, one sentence each | verified | screenshots; sentences read against the pose |
| 5.4 | Draggable control points, tap-to-place path | verified | screenshots of line dots, joint handles and a nine-tap figure |
| 5.5 | Try first mode and compare | verified | drew a line at 390 px and compared it |

## Stage 6: color helper
| 6.1 | Naming, value scale, relative description, unit tests | verified | unit tests, 18 named colors, checked against culori |
|---|---|---|---|
| 6.2 | Confusion warnings, unit tests | verified | unit tests |
| 6.3 | Loupe, find a color, color map, value view | verified | screenshots of every mode at 1440 px and identify at 390 px |
| 6.4 | Recipe search with spectral.js, unit tests | verified | unit tests; fast path equals spectral.js |
| 6.5 | Recipe text, box diagram, look-alike warnings, corrections | verified | unit tests and screenshots |
| 6.6 | My box editor | verified | screenshots at 390 and 1440 px |
| 6.7 | Calibration flow | verified | unit test with a tilted photo in warm uneven light; went through the flow with a made-up swatch photo, not yet a real one |

## Stage 7: fude pen
| 7.1 | Pen basics diagram and pen settings | verified | looked at at 1440 px; settings also on the Settings screen |
|---|---|---|---|
| 7.2 | Value zones and treatments | verified | unit tests; screenshots of portrait, figures and a drawn building at all widths |
| 7.3 | Direction field, arrows, redirect by dragging | verified | unit tests (walls run to their vanishing points, strokes lean with the head); drag tried in the browser |
| 7.4 | Staged line preview | verified | looked at all five stages on 2 portraits, 2 figures, and the finished drawing of 7 real buildings |
| 7.5 | Approaches, wash advice, time-boxed plans | verified | unit tests; wash, bleed, time plan and timed run looked at |

## Stage 8: offline, accessibility, README
| 8.1 | PWA, precache, install | verified | e2e: saves everything, then every screen opens and the models load with the connection off |
|---|---|---|---|
| 8.2 | Accessibility pass, grayscale check | verified | axe: no violations on 13 views at 390 and 1440 px (checked that it catches planted faults); looked at 18 views in grayscale at all three widths |
| 8.3 | README | verified | facts rechecked against the app and the build |
| 8.4 | Final review of SPEC.md top to bottom, gap list below | verified | every feature used; gaps fixed or explained below |

## Gaps found in the final review
Open, each needing something only the user has:
- Never tried for lack of the thing itself: Pexels with a real key, a real tablet over https, calibration from a real swatch photo.

Fixed:
- Numbers on the color map, found colors and pen zones could sit under the corner buttons.
- The sampled spot was not shown in Find, Map and Values, although its reading was.
- With no photos, practice claimed a starter pack and Start led nowhere; Photos showed empty headings.
- After clicking Flip, Gray or Grid, the space bar pressed that button again and did not pause.
- Found with real starter photos: with the starter pack switched off, its photos still came up among Pexels ones; a street corner was not planned as a building; blue skies were cross-hatched; a profile started its manual fit from a wrong frontal head.
