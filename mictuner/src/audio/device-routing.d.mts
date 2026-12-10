export interface AudioDeviceReference {
  deviceId: string
  label: string
}

export interface WindowsVirtualCableEndpoints {
  discordInput: AudioDeviceReference | null
  micTuneOutput: AudioDeviceReference | null
}

export function isWindowsStereoMixInput(label: string): boolean
export function isVirtualCablePlaybackDevice(label: string): boolean
export function isVirtualCableCaptureDevice(label: string): boolean
export function findWindowsVirtualCable(
  inputDevices?: AudioDeviceReference[],
  outputDevices?: AudioDeviceReference[],
): WindowsVirtualCableEndpoints
