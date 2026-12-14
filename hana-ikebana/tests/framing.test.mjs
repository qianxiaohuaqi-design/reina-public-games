import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as scene from '../src/scene.js'
import { PerspectiveCamera, Vector3 } from 'three'

test('a tall poppy in a glass vase fits below the toolbar', () => {
  const h = scene.framedHeight(0.98, 0.84 - 0.32, 0.055, 0.59)
  const camera = new PerspectiveCamera(34, 1.6, 0.02, 70)
  const d = h / (2 * Math.tan((17 * Math.PI) / 180))
  camera.position.set(0, 0.32 + d * Math.sin(0.59), d * Math.cos(0.59))
  camera.lookAt(0, 0.32, 0)
  camera.updateMatrixWorld()
  assert.ok(new Vector3(0.17, 0.84, -0.055).project(camera).y < 0.8)
  assert.equal(scene.framedHeight(0.85, 0.28, 0.04, 0.59), 0.85)
})
