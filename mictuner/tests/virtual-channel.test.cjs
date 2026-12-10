const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const {
  sha256Hex,
  selectSetupExecutable,
  isTrustedInstallerPath,
  setupWindowsVirtualChannel,
  setupMacVirtualChannel,
} = require('../electron/virtual-channel.cjs')

function makeTempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mictune-test-'))
}

test('picks the installer that matches the Windows architecture', () => {
  assert.equal(selectSetupExecutable('x64'), 'VBCABLE_Setup_x64.exe')
  assert.equal(selectSetupExecutable('arm64'), 'VBCABLE_Setup_x64.exe')
  assert.equal(selectSetupExecutable('ia32'), 'VBCABLE_Setup.exe')
})

test('sha256Hex matches the published digest', () => {
  assert.equal(
    sha256Hex(Buffer.from('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
})

test('trusts only vendor installers inside our own temp folder', () => {
  const root = makeTempRoot()
  try {
    const good = path.join(root, 'mictune-vbcable-abc123', 'driver', 'VBCABLE_Setup_x64.exe')
    assert.equal(isTrustedInstallerPath(good, root), true)
    assert.equal(isTrustedInstallerPath(path.join(root, 'mictune-vbcable-abc123', 'driver', 'evil.exe'), root), false)
    assert.equal(isTrustedInstallerPath(path.join(root, '..', 'outside', 'VBCABLE_Setup_x64.exe'), root), false)
    assert.equal(isTrustedInstallerPath('', root), false)
    assert.equal(isTrustedInstallerPath(null, root), false)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('refuses to run outside Windows', async () => {
  await assert.rejects(
    setupWindowsVirtualChannel({ platform: 'linux', execFileAsync: async () => ({ stdout: '' }) }),
    /только в Windows/,
  )
})

test('rejects a tampered driver archive before extraction', async () => {
  const tmpRoot = makeTempRoot()
  try {
    await assert.rejects(
      setupWindowsVirtualChannel({
        platform: 'win32',
        arch: 'x64',
        tmpRoot,
        fetchImpl: async () => ({ ok: true, arrayBuffer: async () => Buffer.from('tampered').buffer }),
        execFileAsync: async () => ({ stdout: '' }),
      }),
      /не прошёл проверку целостности/,
    )
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('reports HTTP failures from the vendor download server', async () => {
  const tmpRoot = makeTempRoot()
  try {
    await assert.rejects(
      setupWindowsVirtualChannel({
        platform: 'win32',
        arch: 'x64',
        tmpRoot,
        fetchImpl: async () => ({ ok: false, status: 503 }),
        execFileAsync: async () => ({ stdout: '' }),
      }),
      /сервер VB-Audio ответил 503/,
    )
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('downloads, verifies, extracts and runs the silent installer', async () => {
  const tmpRoot = makeTempRoot()
  const archive = Buffer.from('vendor-archive')
  const expectedSha256 = sha256Hex(archive)
  const progress = []
  const calls = []
  let unpackDir = null

  try {
    const result = await setupWindowsVirtualChannel({
      platform: 'win32',
      arch: 'x64',
      tmpRoot,
      expectedSha256,
      fetchImpl: async (url) => {
        assert.match(url, /VBCABLE_Driver_Pack45\.zip$/)
        return { ok: true, arrayBuffer: async () => archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) }
      },
      execFileAsync: async (command, args) => {
        calls.push([command, args])
        if (command === 'tar') {
          // Simulate extraction by planting the vendor installer.
          unpackDir = args[args.indexOf('-C') + 1]
          fs.mkdirSync(unpackDir, { recursive: true })
          fs.writeFileSync(path.join(unpackDir, 'VBCABLE_Setup_x64.exe'), 'exe')
          return { stdout: '' }
        }
        return { stdout: '' }
      },
      onProgress: (step) => progress.push(step),
    })

    assert.deepEqual(result, { ok: true, kind: 'vbcable', manual: false, installerPath: null, pageUrl: result.pageUrl })
    assert.equal(result.pageUrl, 'https://vb-audio.com/Cable/')
    assert.deepEqual(progress, ['downloading', 'verifying', 'extracting', 'installing'])
    assert.equal(calls.length, 2)
    assert.equal(calls[0][0], 'tar')
    assert.equal(calls[0][1][0], '-xf')
    assert.match(calls[0][1][1], /VBCABLE_Driver_Pack45\.zip$/)
    assert.deepEqual(calls[1][1], ['-i', '-h'])
    assert.match(calls[1][0], /VBCABLE_Setup_x64\.exe$/)
    // The verified work folder is removed after a successful install.
    assert.equal(fs.existsSync(unpackDir), false)
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('keeps the verified installer when the silent run fails', async () => {
  const tmpRoot = makeTempRoot()
  const archive = Buffer.from('vendor-archive')
  const expectedSha256 = sha256Hex(archive)
  let installerPath = null

  try {
    const result = await setupWindowsVirtualChannel({
      platform: 'win32',
      arch: 'x64',
      tmpRoot,
      expectedSha256,
      fetchImpl: async () => ({ ok: true, arrayBuffer: async () => archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) }),
      execFileAsync: async (command, args) => {
        if (command === 'tar') {
          const unpackDir = args[args.indexOf('-C') + 1]
          fs.mkdirSync(unpackDir, { recursive: true })
          installerPath = path.join(unpackDir, 'VBCABLE_Setup_x64.exe')
          fs.writeFileSync(installerPath, 'exe')
          return { stdout: '' }
        }
        const error = new Error('Command failed')
        error.stderr = Buffer.from('UAC declined')
        throw error
      },
    })

    assert.equal(result.ok, false)
    assert.equal(result.kind, 'vbcable')
    assert.equal(result.manual, true)
    assert.equal(result.installerPath, installerPath)
    assert.match(result.error, /UAC declined/)
    assert.equal(fs.existsSync(installerPath), true)
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('macOS setup falls back to the vendor page without Homebrew', async () => {
  const result = await setupMacVirtualChannel({
    platform: 'darwin',
    execFileAsync: async () => {
      const error = new Error('command not found')
      error.code = 'ENOENT'
      throw error
    },
  })

  assert.equal(result.ok, false)
  assert.equal(result.kind, 'blackhole')
  assert.equal(result.needsManual, true)
  assert.match(result.reason, /Homebrew не найден/)
})

test('macOS setup installs BlackHole through Homebrew', async () => {
  const progress = []
  const calls = []
  const result = await setupMacVirtualChannel({
    platform: 'darwin',
    execFileAsync: async (command, args) => {
      calls.push([command, args])
      return { stdout: '' }
    },
    onProgress: (step) => progress.push(step),
  })

  assert.deepEqual(result, { ok: true, kind: 'blackhole', needsManual: false, pageUrl: result.pageUrl })
  assert.deepEqual(progress, ['checking-brew', 'installing-brew'])
  assert.deepEqual(calls[0], ['brew', ['--version']])
  assert.deepEqual(calls[1], ['brew', ['install', '--cask', 'blackhole-2ch']])
})

test('macOS setup is refused on other platforms', async () => {
  await assert.rejects(
    setupMacVirtualChannel({ platform: 'win32', execFileAsync: async () => ({ stdout: '' }) }),
    /только в macOS/,
  )
})
