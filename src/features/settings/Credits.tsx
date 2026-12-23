import { useLocalPhotos } from '../../lib/photos/library'

export const SKULL_CREDIT =
  'Écorché (github.com/Charleeh/ecorche), CC BY-SA 4.0. Based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0.'

export function Credits() {
  const pack = useLocalPhotos().photos.filter((p) => p.source === 'starter')
  return (
    <section>
      <h2>Credits</h2>
      <p><b>Skull:</b> {SKULL_CREDIT}</p>
      <p><b>Face and pose detection:</b> MediaPipe by Google, Apache 2.0. It runs on this device; photos never leave it.</p>
      <p><b>Paint mixing:</b> spectral.js by Ronald van Wijnen, MIT. <b>Color math:</b> culori by Dan Burzo, MIT.</p>
      <p><b>Typeface:</b> Atkinson Hyperlegible Next by the Braille Institute, SIL Open Font License.</p>
      <p><b>Photos:</b> searches are served by <a href="https://www.pexels.com" target="_blank" rel="noreferrer">Pexels</a>.{pack.length > 0 && ' The starter pack is public domain or CC0:'}</p>
      <ul className="stack small soft">
        {pack.map((p) => (
          <li key={p.id}>
            <a href={p.credit?.url} target="_blank" rel="noreferrer">{p.alt}</a>, {p.credit?.name}, {p.credit?.license}
          </li>
        ))}
      </ul>
    </section>
  )
}
