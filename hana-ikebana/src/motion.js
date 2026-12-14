// u is the physical distance to the spine. The fore-edge trails the hinge,
// and the foot of the page lifts first, as if pushed by a fingertip.
export function pagePoint(side, u, z, t) {
  const f = u / 0.228
  const curve = 0.016 * Math.sin(Math.sqrt(f) * Math.PI) - u * 0.011
  const a = t * t * (3 - 2 * t)
  const wave = Math.sin(Math.PI * a)
  const angle = Math.PI * a + wave * (0.32 - 0.62 * f + z * 1.42)
  return {
    x: side * u * Math.cos(angle),
    y: 0.026 + curve + Math.sin(angle) * u + wave * f * (1 - f) * 0.035,
  }
}
