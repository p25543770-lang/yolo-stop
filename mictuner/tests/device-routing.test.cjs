const assert = require('node:assert/strict')
const { test } = require('node:test')

const routingPromise = import('../src/audio/device-routing.mjs')

test('detects VB-CABLE endpoints in the right direction', async () => {
  const { findWindowsVirtualCable } = await routingPromise
  const microphone = { deviceId: 'mic-1', label: 'Microphone (USB AUDIO)' }
  const cableCapture = { deviceId: 'capture-1', label: 'CABLE Output (VB-Audio Virtual Cable)' }
  const cablePlayback = { deviceId: 'playback-1', label: 'CABLE Input (VB-Audio Virtual Cable)' }

  assert.deepEqual(
    findWindowsVirtualCable([microphone, cableCapture], [cablePlayback]),
    { discordInput: cableCapture, micTuneOutput: cablePlayback },
  )
})

test('handles a partially installed virtual cable without guessing the missing endpoint', async () => {
  const { findWindowsVirtualCable } = await routingPromise
  const cableCapture = { deviceId: 'capture-1', label: 'CABLE Output (VB-Audio Virtual Cable)' }

  assert.deepEqual(findWindowsVirtualCable([cableCapture], []), {
    discordInput: cableCapture,
    micTuneOutput: null,
  })
})

test('recognizes Stereo Mix labels in English and Russian', async () => {
  const { isWindowsStereoMixInput } = await routingPromise

  assert.equal(isWindowsStereoMixInput('Stereo Mix (Realtek Audio)'), true)
  assert.equal(isWindowsStereoMixInput('Стерео микшер (Realtek)'), true)
  assert.equal(isWindowsStereoMixInput('Microphone (USB AUDIO)'), false)
})
