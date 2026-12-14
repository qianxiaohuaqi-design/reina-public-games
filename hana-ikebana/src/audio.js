// Synthesized material and weather cues. No network or autoplay.
export function soundscape() {
  let ac,
    bus,
    noise,
    air,
    rain,
    next = 0,
    enabled = false,
    melody = 0
  const now = () => ac.currentTime
  function volume(node, level, tau = 0.23) {
    node.gain.setTargetAtTime(level, now(), tau)
  }
  function hiss(freq, level, seconds, type = 'bandpass') {
    const s = ac.createBufferSource(),
      filter = ac.createBiquadFilter(),
      g = ac.createGain()
    s.buffer = noise
    s.loop = true
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = 0.7
    s.connect(filter).connect(g).connect(bus)
    s.start(now(), Math.random() * 2)
    g.gain.value = level
    if (seconds) {
      g.gain.exponentialRampToValueAtTime(0.00001, now() + seconds)
      s.stop(now() + seconds)
    }
    return g
  }
  function note(hz, end, length, volume, delay = 0, wave = 'sine') {
    const s = ac.createOscillator(),
      g = ac.createGain(),
      t = now() + delay
    s.type = wave
    s.frequency.setValueAtTime(hz, t)
    s.frequency.exponentialRampToValueAtTime(end, t + length)
    g.gain.setValueAtTime(0.00001, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.00001, t + length)
    s.connect(g).connect(bus)
    s.start(t)
    s.stop(t + length + 0.02)
  }
  function play(event) {
    if (!enabled || !ac) return
    if (event === 'pick') {
      note(1830, 1760, 0.14, 0.022)
      note(3280, 3050, 0.12, 0.008, 0.018)
    }
    if (event === 'park') {
      hiss(540, 0.095, 0.135)
      note(1380, 1050, 0.19, 0.024, 0.015)
    }
    if (event === 'paper') {
      hiss(1020, 0.08, 0.42)
      hiss(4100, 0.042, 0.23)
    }
    if (event === 'clip') {
      hiss(4800, 0.3, 0.093)
      note(3580, 3140, 0.128, 0.02, 0.063)
      note(4100, 4020, 0.152, 0.011, 0.071)
      note(2640, 900, 0.112, 0.059, 0.049, 'triangle')
    }
    if (event === 'water') {
      note(490, 1270, 0.19, 0.092)
      note(820, 1310, 0.136, 0.04, 0.082)
      hiss(2600, 0.064, 0.36)
    }
    // A short bubble at the water line, then a much softer sound of
    // plant fibre brushing the pins or the inside wall of the vase.
    if (event === 'dip') {
      const pitch = 0.96 + 0.11 * Math.random()
      hiss(3700, 0.032, 0.12)
      note(575 * pitch, 1090 * pitch, 0.125, 0.048)
      note(1220 * pitch, 1620 * pitch, 0.069, 0.012, 0.026)
    }
    if (event === 'seat') {
      hiss(980, 0.073, 0.18)
      hiss(3650, 0.024, 0.081)
      note(240, 154, 0.067, 0.022)
    }
    if (event === 'pour') {
      hiss(2300, 0.085, 2.3)
      for (let i = 0; i < 18; i++) note(400 + Math.random() * 320, 1200, 0.115, 0.036, 0.42 + i * 0.047)
    }
    if (event === 'save') {
      note(659, 659, 1.1, 0.094)
      note(988, 988, 1.3, 0.065, 0.155)
    }
    if (event === 'shoot') {
      hiss(1850, 0.38, 0.061)
      hiss(500, 0.22, 0.14)
    }
  }
  function toggle(on) {
    if (!ac && on) {
      ac = new AudioContext()
      bus = ac.createGain()
      bus.gain.value = 0.35
      bus.connect(ac.destination)
      noise = ac.createBuffer(1, ac.sampleRate * 5, ac.sampleRate)
      const ch = noise.getChannelData(0)
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1
      air = hiss(560, 0, 0, 'lowpass')
      rain = hiss(3100, 0, 0)
    }
    enabled = on
    if (ac) {
      if (on) ac.resume()
      else ac.suspend()
    }
    if (on) play('save')
  }
  function update(s) {
    if (!enabled || ac.state !== 'running') return
    const outside = s.windowOpen ? 1 : 0.48
    volume(bus, s.volume)
    volume(air, (0.032 + s.wind * 0.098) * outside)
    volume(rain, ({ rain: 0.073, storm: 0.14, snow: 0.018 }[s.weather] || 0) * outside)
    if (next < now()) {
      next = now() + 2.6 + Math.random() * 2.5
      if (s.music) {
        const base = [261.63, 329.63, 392, 493.88, 587.33, 440, 329.63, 293.66][melody++ % 8]
        note(base, base, 3.8, 0.1)
        note(base * 1.5, base * 1.5, 3, 0.041, 0.23)
        note(base * 2, base * 2, 2.8, 0.02, 0.51)
      }
      if (s.hour > 5 && s.hour < 18 && s.weather === 'sun') {
        note(2280, 3380, 0.162, 0.026 * outside)
        note(2650, 1950, 0.22, 0.02 * outside, 0.18)
      }
      if (s.weather === 'storm') hiss(145, 0.38, 3, 'lowpass')
    }
  }
  return {
    toggle,
    play,
    update,
    get enabled() {
      return enabled
    },
    pause() {
      ac?.suspend()
    },
    resume() {
      if (enabled) ac?.resume()
    },
  }
}
