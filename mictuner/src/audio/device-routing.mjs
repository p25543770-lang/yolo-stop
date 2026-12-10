const WINDOWS_SYSTEM_MIX_INPUT = /(stereo[\s_-]*mix|what\s+u\s+hear|wave[\s_-]*out[\s_-]*mix|стерео[\s_-]*микшер|стереомикшер|mixage\s+st[ée]r[ée]o)/i

const compactDeviceName = (value = '') => String(value).toLowerCase().replace(/[^a-z0-9]/g, '')

export const isWindowsStereoMixInput = (label) => WINDOWS_SYSTEM_MIX_INPUT.test(label ?? '')

// Windows exposes VB-CABLE as two endpoints: MicTune plays to CABLE Input,
// while Discord captures CABLE Output. Keep the directions explicit here.
export const isVirtualCablePlaybackDevice = (label) => compactDeviceName(label).includes('cableinput')
export const isVirtualCableCaptureDevice = (label) => compactDeviceName(label).includes('cableoutput')

export function findWindowsVirtualCable(inputDevices = [], outputDevices = []) {
  return {
    discordInput: inputDevices.find((device) => isVirtualCableCaptureDevice(device.label)) ?? null,
    micTuneOutput: outputDevices.find((device) => isVirtualCablePlaybackDevice(device.label)) ?? null,
  }
}
