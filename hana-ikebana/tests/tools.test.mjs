import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { createTools } from '../src/album.js'
function fixture() {
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return {
            createRadialGradient() {
              return { addColorStop() {} }
            },
            fillRect() {},
          }
        },
      }
    },
  }
  try {
    return createTools(new Group())
  } finally {
    delete globalThis.document
  }
}
test('a stale first frame must not lift the can without a gesture', () => {
  const tools = fixture()
  const origin = new Vector3(0.53, 0, -0.25)
  tools.update(-0.57, origin, false, new Vector3(), 0.05)
  assert.equal(tools.can.rotation.z, 0)
  assert.ok(tools.can.position.equals(origin))
})
test('water runs vertically from the spout into the vase in the phone layout', () => {
  const tools = fixture()
  const dest = new Vector3(0, 0, -0.085)
  tools.pour()
  tools.update(0.7, new Vector3(), true, dest, 0.151)
  const stream = tools.can.children.find((c) => c.geometry.type === 'CylinderGeometry')
  const bottom = stream.localToWorld(new Vector3(0, -0.13, 0))
  const top = stream.localToWorld(new Vector3(0, 0.13, 0))
  assert.ok(top.distanceTo(tools.can.localToWorld(new Vector3(-0.195, 0.162, 0))) < 0.001)
  assert.ok(top.y > bottom.y && bottom.distanceTo(new Vector3(0, 0.151, -0.085)) < 0.001)
})
