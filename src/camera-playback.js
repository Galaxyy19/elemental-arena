// A live stream can still fail to produce a playable frame. Keep startup recoverable.
export async function playCamera(video, stream) {
  video.srcObject = stream;
  let timeout;
  try {
    await Promise.race([
      video.play(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new DOMException('Camera playback timed out', 'NotReadableError')), 5000);
      })
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

// Browser device labels are available only after permission. Populate on enable
// and keep the selection local to this session.
export function createCameraDevicePicker(select, label) {
  async function refresh() {
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(device =>
        device.kind === 'videoinput' && device.label && device.deviceId);
      const selected = select.value;
      select.replaceChildren(new Option('Default', ''),
        ...devices.map(device => new Option(device.label, device.deviceId)));
      if (devices.some(device => device.deviceId === selected)) select.value = selected;
      label.hidden = devices.length < 2;
    } catch {
      // Facing mode and the browser's default device are sufficient.
    }
  }

  return {
    refresh,
    constraints(facing) {
      return select.value ? { deviceId: { exact: select.value } } : { facingMode: { ideal: facing } };
    }
  };
}
