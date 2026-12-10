const { app, BrowserWindow, ipcMain, nativeTheme, session, Menu, Tray, shell } = require('electron')
const { autoUpdater } = require('electron-updater')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const path = require('node:path')
const execFileAsync = promisify(execFile)
const { setupLinuxDiscordAudio: createLinuxDiscordAudio, unloadLinuxDiscordAudio } = require('./discord-audio.cjs')
const { setupWindowsVirtualChannel, setupMacVirtualChannel, isTrustedInstallerPath } = require('./virtual-channel.cjs')

let mainWindow
let tray
let isQuitting = false
let updateStartupTimer
let updateCheckInterval
let updateCheckInFlight = null
let repositoryCheckInFlight = null
let linuxDiscordAudioModuleId = null
let repositoryCheckedAtMs = 0

const RELEASES_PAGE_URL = 'https://github.com/Coffin-beep/mictuner/releases'
const BLACKHOLE_WEBSITE_URL = 'https://existential.audio/blackhole/'
const RELEASES_API_URL = 'https://api.github.com/repos/Coffin-beep/mictuner/releases?per_page=1'
const REPOSITORY_CACHE_MS = 5 * 60 * 1000

let updateStatus = {
  phase: 'idle',
  currentVersion: app.getVersion(),
  latestVersion: null,
  progress: null,
  checkedAt: null,
  error: null,
}
let repositoryStatus = {
  phase: 'checking',
  latestRelease: null,
  checkedAt: null,
  error: null,
}

function getAppStatus() {
  return {
    update: { ...updateStatus, currentVersion: app.getVersion() },
    repository: {
      ...repositoryStatus,
      latestRelease: repositoryStatus.latestRelease ? { ...repositoryStatus.latestRelease } : null,
    },
  }
}

function publishAppStatus() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('mictuner:status:changed', getAppStatus())
}

function setUpdateStatus(nextStatus) {
  updateStatus = { ...updateStatus, ...nextStatus, currentVersion: app.getVersion() }
  publishAppStatus()
}

function setRepositoryStatus(nextStatus) {
  repositoryStatus = { ...repositoryStatus, ...nextStatus }
  if (repositoryStatus.checkedAt) repositoryCheckedAtMs = Date.now()
  publishAppStatus()
}

function getReleasePageUrl(tagName) {
  if (typeof tagName !== 'string' || !/^v?\d+\.\d+\.\d+$/.test(tagName)) return RELEASES_PAGE_URL
  return `https://github.com/Coffin-beep/mictuner/releases/tag/${encodeURIComponent(tagName)}`
}

async function setupLinuxDiscordAudio() {
  const route = await createLinuxDiscordAudio({ platform: process.platform, execFileAsync })
  if (route.moduleId) linuxDiscordAudioModuleId = route.moduleId
  return { sinkName: route.sinkName, created: route.created }
}

function disposeLinuxDiscordAudio() {
  if (!linuxDiscordAudioModuleId) return
  const result = unloadLinuxDiscordAudio(linuxDiscordAudioModuleId)
  if (!result.ok) console.warn('Не удалось удалить временный маршрут MicTune-Discord:', result.error)
  linuxDiscordAudioModuleId = null
}

function publishVirtualChannelProgress(step) {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('mictuner:virtual-channel:progress', { step })
}

// One entry point for «создать виртуальный канал»: each OS uses its own route
// (PulseAudio null-sink, VB-CABLE installer, BlackHole via Homebrew).
async function createVirtualChannel() {
  if (process.platform === 'linux') {
    const route = await setupLinuxDiscordAudio()
    return { ok: true, kind: 'linux', ...route }
  }
  if (process.platform === 'win32') {
    return await setupWindowsVirtualChannel({
      execFileAsync,
      onProgress: publishVirtualChannelProgress,
    })
  }
  if (process.platform === 'darwin') {
    return await setupMacVirtualChannel({
      execFileAsync,
      onProgress: publishVirtualChannelProgress,
    })
  }
  throw new Error('Создание виртуального аудиоканала не поддерживается в этой системе.')
}

async function refreshRepositoryStatus(force = false) {
  if (repositoryCheckInFlight) return repositoryCheckInFlight
  if (!force && repositoryStatus.checkedAt && Date.now() - repositoryCheckedAtMs < REPOSITORY_CACHE_MS) {
    return repositoryStatus
  }

  setRepositoryStatus({ phase: 'checking', error: null })
  repositoryCheckInFlight = (async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    try {
      const response = await fetch(RELEASES_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `MicTune/${app.getVersion()}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`GitHub API returned ${response.status}`)

      const releases = await response.json()
      const latestRelease = Array.isArray(releases)
        ? releases.find((release) => release && !release.draft && release.tag_name && release.html_url)
        : null
      if (!latestRelease) {
        setRepositoryStatus({ phase: 'none', latestRelease: null, checkedAt: new Date().toISOString(), error: null })
        return repositoryStatus
      }

      setRepositoryStatus({
        phase: 'available',
        latestRelease: {
          tagName: latestRelease.tag_name,
          url: getReleasePageUrl(latestRelease.tag_name),
          publishedAt: latestRelease.published_at ?? null,
          prerelease: Boolean(latestRelease.prerelease),
        },
        checkedAt: new Date().toISOString(),
        error: null,
      })
      return repositoryStatus
    } catch (error) {
      console.warn('Не удалось проверить опубликованные релизы MicTune:', error?.message ?? String(error))
      setRepositoryStatus({
        phase: 'error',
        checkedAt: new Date().toISOString(),
        error: 'Не удалось получить статус релизов GitHub. Проверьте подключение и попробуйте позже.',
      })
      return repositoryStatus
    } finally {
      clearTimeout(timeout)
      repositoryCheckInFlight = null
    }
  })()

  return repositoryCheckInFlight
}

async function checkForUpdates() {
  if (!app.isPackaged) {
    setUpdateStatus({ phase: 'not-installed', progress: null, error: null })
    return getAppStatus()
  }
  if (updateCheckInFlight) return updateCheckInFlight
  if (repositoryStatus.phase === 'none') {
    setUpdateStatus({ phase: 'no-release', latestVersion: null, progress: null, checkedAt: repositoryStatus.checkedAt, error: null })
    return getAppStatus()
  }
  if (['available', 'downloading', 'downloaded'].includes(updateStatus.phase)) return getAppStatus()

  setUpdateStatus({ phase: 'checking', progress: null, checkedAt: null, error: null })
  updateCheckInFlight = (async () => {
    try {
      await autoUpdater.checkForUpdatesAndNotify({
        title: 'MicTune — обновление готово',
        body: 'Версия {version} загружена и установится при следующем завершении работы.',
      })
    } catch (error) {
      console.warn('Не удалось проверить обновления MicTune:', error?.message ?? String(error))
      setUpdateStatus({
        phase: 'error',
        checkedAt: new Date().toISOString(),
        error: 'Не удалось проверить обновления. Попробуйте позже.',
      })
    } finally {
      updateCheckInFlight = null
    }
    return getAppStatus()
  })()

  return updateCheckInFlight
}

async function refreshAppStatus(force = true) {
  await refreshRepositoryStatus(force)
  await checkForUpdates()
  return getAppStatus()
}

function setupAutoUpdates() {
  if (!app.isPackaged) {
    setUpdateStatus({ phase: 'not-installed', progress: null, error: null })
    return
  }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => {
    setUpdateStatus({ phase: 'checking', progress: null, checkedAt: null, error: null })
  })
  autoUpdater.on('update-available', (info) => {
    console.info(`MicTune ${info.version} доступен; загрузка началась в фоне.`)
    setUpdateStatus({ phase: 'available', latestVersion: info.version, progress: 0, checkedAt: new Date().toISOString(), error: null })
  })
  autoUpdater.on('download-progress', (progress) => {
    setUpdateStatus({ phase: 'downloading', progress: Math.max(0, Math.min(100, Math.round(progress.percent))), error: null })
  })
  autoUpdater.on('update-not-available', (info) => {
    console.info('MicTune уже обновлён до последней версии.')
    setUpdateStatus({
      phase: 'up-to-date',
      latestVersion: info?.version ?? app.getVersion(),
      progress: null,
      checkedAt: new Date().toISOString(),
      error: null,
    })
  })
  autoUpdater.on('update-downloaded', (info) => {
    console.info(`MicTune ${info.version} загружен и будет установлен при выходе.`)
    setUpdateStatus({
      phase: 'downloaded',
      latestVersion: info.version,
      progress: 100,
      checkedAt: new Date().toISOString(),
      error: null,
    })
    if (updateStartupTimer) clearTimeout(updateStartupTimer)
    if (updateCheckInterval) clearInterval(updateCheckInterval)
    updateStartupTimer = null
    updateCheckInterval = null
  })
  autoUpdater.on('error', (error) => {
    console.warn('Не удалось проверить обновления MicTune:', error?.message ?? String(error))
    setUpdateStatus({
      phase: 'error',
      progress: null,
      checkedAt: new Date().toISOString(),
      error: 'Не удалось проверить обновления. Попробуйте позже.',
    })
  })

  updateStartupTimer = setTimeout(() => { void refreshAppStatus(false) }, 8_000)
  updateStartupTimer.unref?.()
  updateCheckInterval = setInterval(() => { void refreshAppStatus(true) }, 6 * 60 * 60 * 1_000)
  updateCheckInterval.unref?.()
  app.once('before-quit', () => {
    if (updateStartupTimer) clearTimeout(updateStartupTimer)
    if (updateCheckInterval) clearInterval(updateCheckInterval)
  })
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }

  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.setSkipTaskbar(false)
  mainWindow.show()
  mainWindow.focus()
}

function hideToTray(window = mainWindow) {
  if (!window || window.isDestroyed()) return false

  if (!tray) {
    try {
      tray = new Tray(path.join(__dirname, 'assets', 'tray.png'))
      tray.setToolTip('MicTune — настройка микрофона')
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Открыть MicTune', click: showMainWindow },
        {
          label: 'Свернуть в трей',
          click: () => {
            if (mainWindow && !hideToTray(mainWindow)) mainWindow.minimize()
          },
        },
        { type: 'separator' },
        {
          label: 'Завершить работу',
          click: () => {
            isQuitting = true
            app.quit()
          },
        },
      ]))
      tray.on('click', showMainWindow)
      tray.on('double-click', showMainWindow)
    } catch (error) {
      console.error('Не удалось создать значок MicTune в системном трее:', error)
      tray = null
      return false
    }
  }

  window.setSkipTaskbar(true)
  window.hide()
  return true
}

function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showMainWindow()
    return mainWindow
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 880,
    minHeight: 660,
    show: false,
    backgroundColor: '#0d1319',
    title: 'MicTune',
    autoHideMenuBar: true,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || isQuitting) return
    mainWindow.setSkipTaskbar(false)
    mainWindow.show()
  })
  mainWindow.on('minimize', (event) => {
    if (isQuitting) return
    if (hideToTray(mainWindow)) event.preventDefault()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  return mainWindow
}

app.whenReady().then(() => {
  app.setAppUserModelId('studio.mictuner.desktop')
  nativeTheme.themeSource = 'dark'

  // Electron asks for microphone access through this handler. The renderer still
  // requests the permission explicitly through getUserMedia when the user connects.
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'microphone' || permission === 'speaker-selection')
  })
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media' || permission === 'microphone' || permission === 'speaker-selection'
  })

  ipcMain.on('mictuner:version', (event) => {
    event.returnValue = app.getVersion()
  })

  ipcMain.handle('mictuner:status:get', () => getAppStatus())
  ipcMain.handle('mictuner:status:refresh', () => refreshAppStatus(true))
  ipcMain.handle('mictuner:releases:open', () => shell.openExternal(RELEASES_PAGE_URL))
  ipcMain.handle('mictuner:update:install', () => {
    if (!app.isPackaged || updateStatus.phase !== 'downloaded') {
      throw new Error('No downloaded application update is ready to install')
    }
    isQuitting = true
    autoUpdater.quitAndInstall(false, true)
  })
  ipcMain.handle('mictuner:windows:open-sound-settings', () => {
    if (process.platform !== 'win32') throw new Error('Windows sound settings are only available on Windows')
    return shell.openExternal('ms-settings:sound')
  })
  ipcMain.handle('mictuner:macos:open-blackhole-website', () => {
    if (process.platform !== 'darwin') throw new Error('BlackHole setup guidance is only available on macOS')
    return shell.openExternal(BLACKHOLE_WEBSITE_URL)
  })
  ipcMain.handle('mictuner:discord:setup-audio', () => setupLinuxDiscordAudio())
  ipcMain.handle('mictuner:virtual-channel:create', () => createVirtualChannel())
  ipcMain.handle('mictuner:virtual-channel:open-installer', (_event, installerPath) => {
    if (process.platform !== 'win32') throw new Error('Установщик виртуального кабеля доступен только в Windows')
    if (!isTrustedInstallerPath(installerPath)) throw new Error('Путь к установщику виртуального кабеля не распознан')
    return shell.openPath(installerPath)
  })

  ipcMain.on('mictuner:window', (event, action) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return

    if (action === 'minimize') window.minimize()
    if (action === 'maximize') {
      if (window.isMaximized()) window.unmaximize()
      else window.maximize()
    }
    if (action === 'close') window.close()
  })

  createWindow()
  setupAutoUpdates()
  void refreshRepositoryStatus()

  app.on('activate', showMainWindow)
  app.on('before-quit', () => {
    isQuitting = true
    disposeLinuxDiscordAudio()
    if (tray) {
      tray.destroy()
      tray = null
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
