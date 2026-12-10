const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// Official VB-Audio VB-CABLE driver pack. MicTune never redistributes the
// driver: it downloads the vendor archive and pins its SHA-256 so a tampered
// download can never reach the installer.
const VB_CABLE_PACK_URL = 'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack45.zip'
const VB_CABLE_PACK_SHA256 = 'b950e39f01af1d04ea623c8f6d8eb9b6ea5c477c637295fabf20631c85116bfb'
const VB_CABLE_PAGE_URL = 'https://vb-audio.com/Cable/'
const BLACKHOLE_BREW_CASK = 'blackhole-2ch'
const BLACKHOLE_WEBSITE_URL = 'https://existential.audio/blackhole/'

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

// The vendor archive ships both installers; ia32 Windows needs the 32-bit one.
function selectSetupExecutable(arch = process.arch) {
  return arch === 'ia32' ? 'VBCABLE_Setup.exe' : 'VBCABLE_Setup_x64.exe'
}

async function downloadBuffer(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { redirect: 'follow' })
  if (!response) {
    throw new Error('Скачивание виртуального кабеля не поддерживается в этой системе.')
  }
  if (!response.ok) {
    throw new Error(`Не удалось скачать виртуальный кабель: сервер VB-Audio ответил ${response.status}.`)
  }
  if (typeof response.arrayBuffer !== 'function') {
    throw new Error('Скачивание виртуального кабеля не поддерживается в этой системе.')
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length === 0) throw new Error('Скачанный архив виртуального кабеля пуст.')
  return buffer
}

async function findFileRecursive(directory, fileName) {
  const entries = await fs.promises.readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      const nested = await findFileRecursive(fullPath, fileName).catch(() => null)
      if (nested) return nested
    } else if (entry.name.toLowerCase() === fileName.toLowerCase()) {
      return fullPath
    }
  }
  return null
}

async function extractZip(zipPath, destinationDir, execFileAsync) {
  // Windows 10+ ships bsdtar, which reads zip archives without extra tools.
  try {
    await execFileAsync('tar', ['-xf', zipPath, '-C', destinationDir], {
      encoding: 'utf8',
      timeout: 60_000,
      windowsHide: true,
    })
    return
  } catch (tarError) {
    // Fall back to PowerShell for older or stripped-down systems.
    try {
      await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destinationDir.replace(/'/g, "''")}' -Force`,
      ], {
        encoding: 'utf8',
        timeout: 120_000,
        windowsHide: true,
      })
      return
    } catch (powerShellError) {
      const detail = powerShellError?.stderr?.toString().trim() || tarError?.stderr?.toString().trim()
      throw new Error(detail || 'Не удалось распаковать архив установщика виртуального кабеля.')
    }
  }
}

function commandDetail(error) {
  return error?.stderr?.toString().trim() || error?.message?.toString().trim() || null
}

/**
 * Downloads the official VB-CABLE pack, verifies it, extracts it and runs the
 * silent installer (`-i -h` are the vendor's documented silent switches).
 * Requires a UAC confirmation from the user — MicTune never elevates silently.
 */
async function setupWindowsVirtualChannel({
  platform = process.platform,
  arch = process.arch,
  fetchImpl,
  execFileAsync,
  tmpRoot,
  expectedSha256 = VB_CABLE_PACK_SHA256,
  onProgress = () => {},
} = {}) {
  if (platform !== 'win32') {
    throw new Error('Автоматическое создание VB-CABLE доступно только в Windows.')
  }
  if (typeof execFileAsync !== 'function') {
    throw new Error('Не удалось запустить установку виртуального кабеля.')
  }

  const workDir = await fs.promises.mkdtemp(path.join(tmpRoot || os.tmpdir(), 'mictune-vbcable-'))
  const zipPath = path.join(workDir, 'VBCABLE_Driver_Pack45.zip')
  const unpackDir = path.join(workDir, 'driver')
  let keepWorkDir = false

  try {
    onProgress('downloading')
    const archive = await downloadBuffer(VB_CABLE_PACK_URL, fetchImpl)

    onProgress('verifying')
    const digest = sha256Hex(archive)
    if (digest !== expectedSha256) {
      throw new Error('Файл драйвера не прошёл проверку целостности и не будет запущен. Попробуйте позже.')
    }

    await fs.promises.writeFile(zipPath, archive)
    onProgress('extracting')
    await fs.promises.mkdir(unpackDir, { recursive: true })
    await extractZip(zipPath, unpackDir, execFileAsync)

    const setupName = selectSetupExecutable(arch)
    const setupPath = await findFileRecursive(unpackDir, setupName)
    if (!setupPath) {
      throw new Error(`В архиве VB-Audio не найден ${setupName}. Попробуйте снова позже.`)
    }

    onProgress('installing')
    try {
      await execFileAsync(setupPath, ['-i', '-h'], {
        encoding: 'utf8',
        timeout: 5 * 60_000,
        windowsHide: true,
      })
    } catch (installError) {
      // Silent install failed (UAC declined, driver busy, …). Keep the verified
      // installer on disk so the user can run it manually in one click.
      keepWorkDir = true
      return {
        ok: false,
        kind: 'vbcable',
        manual: true,
        installerPath: setupPath,
        pageUrl: VB_CABLE_PAGE_URL,
        error: commandDetail(installError) || 'Установка не завершена. Подтвердите запрос Windows или запустите установщик вручную.',
      }
    }

    return { ok: true, kind: 'vbcable', manual: false, installerPath: null, pageUrl: VB_CABLE_PAGE_URL }
  } finally {
    if (!keepWorkDir) {
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {})
    }
  }
}

/**
 * macOS has no built-in loopback device. When Homebrew is available the app
 * can install the community-standard BlackHole 2ch driver with one click;
 * otherwise it points the user at the vendor page.
 */
async function setupMacVirtualChannel({
  platform = process.platform,
  execFileAsync,
  onProgress = () => {},
} = {}) {
  if (platform !== 'darwin') {
    throw new Error('Установка BlackHole доступна только в macOS.')
  }
  if (typeof execFileAsync !== 'function') {
    throw new Error('Не удалось запустить установку BlackHole.')
  }

  onProgress('checking-brew')
  try {
    await execFileAsync('brew', ['--version'], { encoding: 'utf8', timeout: 15_000 })
  } catch {
    return {
      ok: false,
      kind: 'blackhole',
      needsManual: true,
      reason: 'Homebrew не найден. Установите BlackHole 2ch с официального сайта и перезапустите MicTune.',
      pageUrl: BLACKHOLE_WEBSITE_URL,
    }
  }

  onProgress('installing-brew')
  try {
    await execFileAsync('brew', ['install', '--cask', BLACKHOLE_BREW_CASK], {
      encoding: 'utf8',
      timeout: 10 * 60_000,
    })
  } catch (error) {
    throw new Error(commandDetail(error) || 'Homebrew не смог установить BlackHole 2ch. Проверьте вывод и повторите попытку.')
  }

  return { ok: true, kind: 'blackhole', needsManual: false, pageUrl: BLACKHOLE_WEBSITE_URL }
}

// The renderer only ever passes back a path this module returned; validate it
// before handing it to the shell: it must live in our own mkdtemp folder and
// be one of the two vendor installer names.
function isTrustedInstallerPath(candidate, tmpRoot = os.tmpdir()) {
  if (typeof candidate !== 'string' || candidate.length === 0) return false
  const normalized = path.normalize(candidate)
  const base = path.basename(normalized).toLowerCase()
  if (base !== 'vbcable_setup.exe' && base !== 'vbcable_setup_x64.exe') return false
  const resolved = path.resolve(normalized)
  if (!resolved.toLowerCase().includes('mictune-vbcable-')) return false
  const root = path.resolve(tmpRoot)
  return resolved.startsWith(root + path.sep)
}

module.exports = {
  VB_CABLE_PACK_URL,
  VB_CABLE_PACK_SHA256,
  VB_CABLE_PAGE_URL,
  BLACKHOLE_WEBSITE_URL,
  BLACKHOLE_BREW_CASK,
  sha256Hex,
  selectSetupExecutable,
  downloadBuffer,
  extractZip,
  isTrustedInstallerPath,
  setupWindowsVirtualChannel,
  setupMacVirtualChannel,
}
