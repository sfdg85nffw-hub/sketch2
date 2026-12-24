# Sketchbook Side

A practice app that sits beside a paper sketchbook. It shows, explains and times; the drawing happens on paper.

| Tool | What it does |
|---|---|
| **Practice** | Timed poses from real photos: gesture, portraits, architecture or mixed |
| **Skull** | An anatomical 3D skull to turn, light and break into planes |
| **Loomis** | A head built in ten steps, in 3D or fitted over a photo |
| **Gesture** | A figure one flowing line at a time |
| **Color** | Names and values for any color in a photo, and recipes from a 12-pan box |
| **Forms** | Contour lines on simple 3D forms |
| **Pen** | Hatching, wash and time plans for a fude pen |

The app is made for a colorblind user. Color never carries meaning alone: every color has its name in words and a value from 1 (black) to 10 (white). Set your type in Settings, or leave it on "Not sure" to have all types checked.

## Setup

Needs Node 22 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | |
|---|---|
| `npm run build` | static site in `dist/` |
| `npm run preview` | serves the build, with offline support, on http://localhost:4173 |
| `npm run check` | type check, lint, unit tests and build |
| `npm run e2e -- --trace off` | opens every screen at phone, tablet and laptop size. Once, before the first run: `npx playwright install chromium` |
| `node tools/starter-photos.mjs` | rebuilds the starter pack from the list in `tools/starter-photos.json`. Not needed for normal use: the photos are included |
| `npm run shots -- all` | screenshots of every tool into `.shots/` |

## Getting a Pexels key

Practice works at once with the starter pack (36 photos, 12 per subject) and with your own photos (**Photos → Add photos**). For an endless supply:

1. Make a free account at [pexels.com](https://www.pexels.com/) and open [pexels.com/api](https://www.pexels.com/api/).
2. Ask for a key. It appears at once.
3. Paste it into **Settings → Practice photos** and press **Save and check**.

The key is stored only in your browser and sent only to Pexels. The free plan allows 200 requests an hour and 20,000 a month; the app asks for 40 photos at a time, so practice uses few of them. Each photo shows the photographer's name and a link to Pexels.

## On a tablet or phone

Browsers only allow offline use, installing and keeping the screen awake over **https** (or on `localhost`). Opening `http://192.168…` from a tablet does work, but without those three. A free static host solves it, for example GitHub Pages:

1. Run `npm run build`.
2. Publish the `dist/` folder. With the GitHub CLI signed in, from this folder:
   ```sh
   npx gh-pages -d dist --dotfiles
   ```
   Then, on GitHub, choose **Settings → Pages → Deploy from a branch → gh-pages**.
3. Open the `https://<name>.github.io/<repository>/` address on the tablet.
4. Use the browser's menu: **Add to Home Screen** or **Install app**.
5. Wait until **Settings → Offline** says everything is saved (about 36 MB, mostly face and body detection).

GitHub Pages needs a public repository on the free plan. Any other static host with https (Netlify, Cloudflare Pages) works the same way: upload `dist/`. The build uses relative addresses, so it runs from any folder.

A published copy holds no photos of yours and no key: both stay in the browser of each device.

## Your data

Uploaded photos, history, fits and paint calibration live in the browser's own storage on that device. Nothing is uploaded, and there is no account. Clearing the browser's site data removes it all.

## Good to know

- Starting paint colors are **estimates**. Mix one test swatch per recipe, or run **Color → My box → Calibrate** once.
- Face and body detection can miss. Uncertain results say so and have broken lines, and every tool lets you place the construction by hand.
- `SPEC.md` is what was asked for, `DECISIONS.md` the choices made along the way, `PROGRESS.md` the state of each part.

## Credits

Starter photos are only ever public domain or CC0. They come from the Smithsonian's National Portrait Gallery (Open Access, CC0) and the Carol M. Highsmith Archive at the Library of Congress. Photographers and sources are listed in the app under **Settings → Credits**, and in [`public/starter/credits.json`](public/starter/credits.json).

- **Skull:** Écorché ([github.com/Charleeh/ecorche](https://github.com/Charleeh/ecorche)), CC BY-SA 4.0. Based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0. The files in `public/models/skull*` are adapted from it and stay under CC BY-SA 4.0.
- **Face and pose detection:** MediaPipe by Google, Apache 2.0. It runs on the device.
- **Paint mixing:** spectral.js by Ronald van Wijnen, MIT. **Color math:** culori by Dan Burzo, MIT.
- **Typeface:** Atkinson Hyperlegible Next by the Braille Institute, SIL Open Font License.
- **3D:** three.js, MIT.
