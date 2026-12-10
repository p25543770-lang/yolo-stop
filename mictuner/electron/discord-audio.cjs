const { spawnSync } = require('node:child_process')

const DISCORD_SINK_NAME = 'mictune_discord'

function readCommandDetail(error) {
  const detail = error?.stderr?.toString().trim()
  return detail || null
}

function sinkExists(sinksOutput, sinkName = DISCORD_SINK_NAME) {
  return sinksOutput
    .split(/\r?\n/)
    .some((line) => line.trim().split(/\s+/)[1] === sinkName)
}

async function setupLinuxDiscordAudio({ platform = process.platform, execFileAsync } = {}) {
  if (platform !== 'linux') {
    throw new Error('Автоматическая настройка маршрута Discord доступна только в Linux.')
  }
  if (typeof execFileAsync !== 'function') {
    throw new Error('Не удалось запустить настройку системного звука.')
  }

  let sinksOutput
  try {
    const result = await execFileAsync('pactl', ['list', 'short', 'sinks'], {
      encoding: 'utf8',
      timeout: 5_000,
    })
    sinksOutput = result.stdout ?? ''
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error('Не найдена команда pactl. Для этого способа нужны PulseAudio или PipeWire-Pulse в текущем сеансе Linux.')
    }
    throw new Error(readCommandDetail(error) || 'Не удалось связаться с PulseAudio/PipeWire. Запустите MicTune из обычного пользовательского рабочего стола и повторите попытку.')
  }

  if (sinkExists(sinksOutput)) return { sinkName: DISCORD_SINK_NAME, created: false, moduleId: null }

  try {
    const result = await execFileAsync('pactl', [
      'load-module',
      'module-null-sink',
      `sink_name=${DISCORD_SINK_NAME}`,
      'sink_properties=device.description=MicTune-Discord',
    ], {
      encoding: 'utf8',
      timeout: 5_000,
    })
    const moduleId = result.stdout?.trim() ?? ''
    if (!/^\d+$/.test(moduleId)) throw new Error('Аудиосистема не вернула номер созданного маршрута.')
    return { sinkName: DISCORD_SINK_NAME, created: true, moduleId }
  } catch (error) {
    throw new Error(readCommandDetail(error) || error.message || 'Не удалось создать маршрут MicTune-Discord. Проверьте, что в системе запущен PulseAudio или PipeWire-Pulse.')
  }
}

function unloadLinuxDiscordAudio(moduleId, runSync = spawnSync) {
  if (!/^\d+$/.test(String(moduleId ?? ''))) return { ok: false, error: 'Некорректный номер аудиомаршрута.' }
  try {
    const result = runSync('pactl', ['unload-module', String(moduleId)], {
      stdio: 'ignore',
      timeout: 1_500,
    })
    if (result.error) return { ok: false, error: result.error.message }
    if (result.status !== 0) return { ok: false, error: 'pactl не смог удалить временный маршрут.' }
    return { ok: true, error: null }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Не удалось закрыть временный аудиомаршрут.' }
  }
}

module.exports = { DISCORD_SINK_NAME, sinkExists, setupLinuxDiscordAudio, unloadLinuxDiscordAudio }
