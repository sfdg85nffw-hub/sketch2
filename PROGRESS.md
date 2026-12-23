# Progress

**Next step:** Stage 3. Starter photos (1.8) wait for network access to Openverse/Wikimedia; build everything that needs no photos first (skull, forms, Loomis lesson, color math), then call `update_environment` to ask for the hosts. Next concrete task: 3.1b planes version of the skull, then `src/features/skull/`.

Statuses: not started, in progress, built, verified (say how).

## Stage 1: scaffold, settings, storage, photo sources
| # | Task | Status | Verified by |
|---|---|---|---|
| 1.1 | Scaffold, strict TS, lint, unit tests, e2e, screenshots script | built | |
| 1.2 | Design tokens, navigation at 390/820/1440 | built | |
| 1.3 | Settings (localStorage), including color vision type and Pexels key | built | |
| 1.4 | IndexedDB: uploads, history, seen photos, calibration | built | |
| 1.5 | Uploads with EXIF rotation baked in | built | |
| 1.6 | Pexels source, 25 phrases per subject | built | |
| 1.7 | No-repeat picker with unit tests | verified | unit tests |
| 1.8 | Starter pack: 12 photos per subject, CC0 or PD, every one looked at | not started | |

## Stage 2: timed practice
| 2.1 | Setup screen: subject, minutes, count; start in two taps | built | |
|---|---|---|---|
| 2.2 | Timer from timestamps, unit tests with pause and background | verified | unit tests |
| 2.3 | Session screen: pause, skip, previous, flip, grayscale, grid, time bar, chime, gap, preload, wake lock | built | |
| 2.4 | Contact sheet, open photo in Loomis, Gesture, Color, Pen | built | |

## Stage 3: skull, then 3D forms
| 3.1 | Extraction script and committed skull.glb, checksum verified | not started | |
|---|---|---|---|
| 3.2 | Orbit, presets, random pose, lock | not started | |
| 3.3 | Movable light, cast shadows, presets | not started | |
| 3.4 | View modes: bone, clay, 3 and 5 value, planes, cross-contour | not started | |
| 3.5 | Hide jaw, bone labels, Loomis overlay | not started | |
| 3.6 | Timed skull | not started | |
| 3.7 | Shared drawing layer | not started | |
| 3.8 | Forms, contours, hidden lines, combinations | not started | |
| 3.9 | Forms practice mode, ellipse explanation | not started | |

## Stage 4: Loomis
| 4.1 | Construction geometry with unit tests at several angles | not started | |
|---|---|---|---|
| 4.2 | Lesson: 10 steps, presets, rotation | not started | |
| 4.3 | Face detection, fit to landmarks | not started | |
| 4.4 | Ten steps on the photo with head-specific notes, checked for geometry | not started | |
| 4.5 | Manual fit: drag, rotate, scale; path when no face is found | not started | |

## Stage 5: gesture
| 5.1 | Pose detection, confidence shown | not started | |
|---|---|---|---|
| 5.2 | Stroke building: flowing curves, thick to thin | not started | |
| 5.3 | Next/Back reveal, animated, one sentence each | not started | |
| 5.4 | Draggable control points, tap-to-place path | not started | |
| 5.5 | Try first mode and compare | not started | |

## Stage 6: color helper
| 6.1 | Naming, value scale, relative description, unit tests | not started | |
|---|---|---|---|
| 6.2 | Confusion warnings, unit tests | not started | |
| 6.3 | Loupe, find a color, color map, value view | not started | |
| 6.4 | Recipe search with spectral.js, unit tests | not started | |
| 6.5 | Recipe text, box diagram, look-alike warnings, corrections | not started | |
| 6.6 | My box editor | not started | |
| 6.7 | Calibration flow | not started | |

## Stage 7: fude pen
| 7.1 | Pen basics diagram and pen settings | not started | |
|---|---|---|---|
| 7.2 | Value zones and treatments | not started | |
| 7.3 | Direction field, arrows, redirect by dragging | not started | |
| 7.4 | Staged line preview | not started | |
| 7.5 | Approaches, wash advice, time-boxed plans | not started | |

## Stage 8: offline, accessibility, README
| 8.1 | PWA, precache, install | not started | |
|---|---|---|---|
| 8.2 | Accessibility pass, grayscale check | not started | |
| 8.3 | README | not started | |
| 8.4 | Final review of SPEC.md top to bottom, gap list below | not started | |

## Gaps found in the final review
(none yet)
