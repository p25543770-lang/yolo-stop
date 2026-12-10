const assert = require('node:assert/strict')
const { test } = require('node:test')
const { DISCORD_SINK_NAME, sinkExists, setupLinuxDiscordAudio, unloadLinuxDiscordAudio } = require('../electron/discord-audio.cjs')

test('detects the virtual sink by its exact PulseAudio name', () => {
  assert.equal(sinkExists('0\talsa_output.pci\tmodule-alsa-card.c\n7\tmictune_discord\tmodule-null-sink.c'), true)
  assert.equal(sinkExists('7\tmictune_discord_backup\tmodule-null-sink.c'), false)
  assert.equal(sinkExists(''), false)
})

test('reuses an existing Discord sink without creating a duplicate', async () => {
  const calls = []
  const result = await setupLinuxDiscordAudio({
    platform: 'linux',
    execFileAsync: async (...args) => {
      calls.push(args)
      return { stdout: `3\t${DISCORD_SINK_NAME}\tmodule-null-sink.c\n` }
    },
  })

  assert.deepEqual(result, { sinkName: DISCORD_SINK_NAME, created: false, moduleId: null })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0][1], ['list', 'short', 'sinks'])
})

test('creates a virtual sink and returns the module id for cleanup', async () => {
  const calls = []
  const result = await setupLinuxDiscordAudio({
    platform: 'linux',
    execFileAsync: async (...args) => {
      calls.push(args)
      return { stdout: calls.length === 1 ? '0\tdefault_sink\tmodule-alsa-card.c\n' : '42\n' }
    },
  })

  assert.deepEqual(result, { sinkName: DISCORD_SINK_NAME, created: true, moduleId: '42' })
  assert.deepEqual(calls[1][1], [
    'load-module',
    'module-null-sink',
    'sink_name=mictune_discord',
    'sink_properties=device.description=MicTune-Discord',
  ])
})

test('explains that the Linux sound control command is missing', async () => {
  await assert.rejects(
    setupLinuxDiscordAudio({
      platform: 'linux',
      execFileAsync: async () => { throw Object.assign(new Error('not found'), { code: 'ENOENT' }) },
    }),
    /команда pactl/i,
  )
})

test('rejects an invalid module id from the sound server', async () => {
  let call = 0
  await assert.rejects(
    setupLinuxDiscordAudio({
      platform: 'linux',
      execFileAsync: async () => ({ stdout: call++ === 0 ? '0\tdefault_sink\tmodule-alsa-card.c\n' : 'not-a-number\n' }),
    }),
    /не вернула номер созданного маршрута/i,
  )
})

test('refuses to configure non-Linux systems', async () => {
  await assert.rejects(
    setupLinuxDiscordAudio({ platform: 'win32', execFileAsync: async () => ({ stdout: '' }) }),
    /только в Linux/i,
  )
})

test('unloads only a numeric module id', () => {
  let called = false
  const runner = (command, args, options) => {
    called = true
    assert.equal(command, 'pactl')
    assert.deepEqual(args, ['unload-module', '42'])
    assert.equal(options.timeout, 1_500)
    return { status: 0 }
  }

  assert.deepEqual(unloadLinuxDiscordAudio('42', runner), { ok: true, error: null })
  assert.equal(called, true)
  assert.deepEqual(unloadLinuxDiscordAudio('oops', runner), { ok: false, error: 'Некорректный номер аудиомаршрута.' })
})
