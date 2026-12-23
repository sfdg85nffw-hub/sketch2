let audio: AudioContext | null = null

/** Browsers only allow sound after a tap, so call this from the Start button. */
export function unlockChime(): void {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    audio = null
  }
}

export function playChime(): void {
  if (!audio || audio.state !== 'running') return
  const t = audio.currentTime
  for (const [freq, delay, level] of [[660, 0, 0.12], [990, 0.02, 0.05]] as const) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t + delay)
    gain.gain.exponentialRampToValueAtTime(level, t + delay + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.6)
    osc.connect(gain).connect(audio.destination)
    osc.start(t + delay)
    osc.stop(t + delay + 1.7)
  }
}
