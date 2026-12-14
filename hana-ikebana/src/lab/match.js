import { describe } from './describe.js'
import { inspectMask } from './matte.js'
import references from './prototypes.js'

// Weighted 3-nearest-neighbor classifier of the *closest available form*.
// The labels are the studio's 10 stem templates, not a botanical taxonomy.
export function suggest(image, mask, info = inspectMask(image, mask)) {
  if (!info) return null
  const features = describe(image, mask, info)
  const matches = references
    .map(([kind, ...row]) => {
      const distance = row.reduce((sum, value, i) => sum + (features[i] - value) ** 2, 0)
      return { kind, distance }
    })
    .sort((a, b) => a.distance - b.distance)
  const votes = new Map()
  for (const { kind, distance } of matches.slice(0, 3)) {
    votes.set(kind, (votes.get(kind) || 0) + 1 / (0.002 + distance))
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0][0]
}
