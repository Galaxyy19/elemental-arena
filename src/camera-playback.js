// A live stream can still fail to produce a playable frame. Keep startup recoverable.
export async function playCamera(video, stream) {
  video.srcObject = stream;
  let timeout, retryTimer;
  try {
    const deadline = new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new DOMException('Camera playback timed out', 'NotReadableError')), 5000);
    });
    const playing = video.play();
    // A new stream can stay at HAVE_NOTHING on a reused capture pipeline.
    // Retry only that pending bind, once, within the original startup deadline.
    const retry = Symbol();
    const result = await Promise.race([playing, deadline, new Promise(resolve => {
      retryTimer = setTimeout(() => resolve(retry), 2000);
    })]);
    if (result !== retry) return;
    if (video.srcObject !== stream || !stream.active) throw new DOMException('Camera stopped', 'AbortError');
    if (video.readyState !== 0) return await Promise.race([playing, deadline]);
    video.srcObject = null;
    video.srcObject = stream;
    await Promise.race([video.play(), deadline]);
  } finally {
    clearTimeout(retryTimer);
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
