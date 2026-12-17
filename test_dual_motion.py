"""Shared camera browser regressions using generated frames and synthetic landmarks."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_motion import open_game, serve

CAMERA = """
Object.defineProperty(Object.getPrototypeOf(navigator.mediaDevices), 'getUserMedia', {value: async options => {
  if (options.audio !== false) throw new Error('Camera must request video only');
  if (window.denyCamera) throw new DOMException('Denied by test', 'NotAllowedError');
  if (window.cameraGate) await window.cameraGate;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  const [track] = stream.getVideoTracks();
  let frame = 0;
  const timer = setInterval(() => {
    if (track.readyState === 'ended') { clearInterval(timer); return; }
    if (window.stallCamera) return;
    ctx.fillStyle = frame++ % 2 ? '#182538' : '#192639';
    ctx.fillRect(0, 0, 640, 480);
  }, 33);
  window.cameraTrack = track;
  window.requestedFacing = options.video.facingMode.ideal;
  return stream;
}});
"""

DETECTOR = """
export const FilesetResolver = {forVisionTasks: async () => ({})};
export const PoseLandmarker = {createFromOptions: async (_, {numPoses}) => {
  (window.requestedPoseCounts ??= []).push(numPoses);
  if (window.failModel) throw new Error('Synthetic model failure');
  if (window.modelGate) await window.modelGate;
  return {
    detectForVideo(_video, time) {
      window.dualFrames = (window.dualFrames ?? 0) + 1;
      if (window.failInference) throw new Error('Synthetic inference interruption');
      const poses = window.dualPoses;
      return {landmarks: window.dualFrames % 2 ? poses : [...poses].reverse()};
    },
    close() { window.closedDual = (window.closedDual ?? 0) + 1; }
  };
}};
"""


def setup(browser, base, errors, viewport=(844, 390)):
    page = browser.new_page(viewport={'width': viewport[0], 'height': viewport[1]},
                            is_mobile=True, has_touch=True, reduced_motion='reduce')
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(CAMERA)
    page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode:'2d', reduced: true}))")
    page.route('https://cdn.jsdelivr.net/**', lambda route: route.fulfill(
        status=200, content_type='text/javascript',
        headers={'Access-Control-Allow-Origin': '*'}, body=DETECTOR))
    open_game(page, base)
    page.evaluate("""async () => {
      const {dualPose} = await import('/tests/fixtures/dual-poses.js');
      window.pair = (p1 = 'neutral', p2 = p1, positions = [.25, .75]) => {
        const mirrored = document.querySelector('.dual-mirror').checked;
        window.dualPoses = [p1, p2].flatMap((g, i) => g ? [dualPose(positions[i], g, {mirrored})] : []);
      };
      pair();
    }""")
    page.locator('#versusMode').tap()
    page.get_by_role('button', name='Shared camera', exact=True).tap()
    return page


def activate(page):
    page.locator('.dual-enable').tap()
    try:
        expect(page.locator('.dual-status')).to_have_text('Both players tracked.', timeout=12000)
    except AssertionError as error:
        video = page.evaluate('''() => {
          const v = document.querySelector('.dual-preview video');
          return {state: v.readyState, paused: v.paused, time: v.currentTime, width: v.videoWidth,
            stream: v.srcObject?.active, track: window.cameraTrack?.readyState,
            models: window.requestedPoseCounts};
        }''')
        raise AssertionError(f'Camera did not calibrate: {video}') from error


def health(page, player):
    return page.locator(f'#versusPlayer{player} .health b')


def action(page, player, name):
    return page.locator(f'#versusControls [data-player=p{player}] [data-versus-action={name}]')


def capture(page, name):
    directory = os.environ.get('DUAL_CAPTURES')
    if directory:
        Path(directory).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=Path(directory) / f'{name}.png')


def check_layout(page):
    assert page.evaluate('''() => {
      const shell = document.querySelector('.dual-shell');
      const status = document.querySelector('.dual-player-status').getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth
        && status.bottom <= Math.min(innerHeight, shell.getBoundingClientRect().bottom);
    }''')


def verify_dual_match(browser, base, errors):
    page = setup(browser, base, errors)
    page.evaluate("pair('neutral', 'block')")
    page.locator('.dual-enable').tap()
    expect(page.locator('.dual-player-status [data-player=p1]')).to_contain_text('100% calibrated', timeout=12000)
    # P2 has raised arms: the panel says exactly what to fix, and readiness is never camera-gated.
    expect(page.locator('.dual-player-status [data-player=p2]')).to_contain_text('lower both arms')
    expect(page.get_by_role('button', name='Player 2 ready')).to_be_enabled()
    expect(page.locator('.dual-enable')).to_be_disabled()
    expect(page.locator('.dual-reset')).to_be_enabled()
    page.evaluate("""() => {
      window.controlWrites = 0;
      window.controlObserver = new MutationObserver(records => { controlWrites += records.length; });
      for (const node of document.querySelectorAll('.dual-enable, .dual-mirror, .dual-preview')) {
        controlObserver.observe(node, { attributeFilter: ['disabled', 'hidden'] });
      }
      pair();
    }""")
    expect(page.locator('.dual-status')).to_have_text('Both players tracked.', timeout=12000)
    assert page.evaluate('controlObserver.disconnect(); controlWrites === 0')
    assert page.evaluate('requestedPoseCounts.join() === "2"')
    video = page.locator('.dual-preview video')
    expect(video).to_have_attribute('playsinline', '')
    capture(page, 'dual-landscape')
    check_layout(page)
    page.locator('.dual-show').uncheck()
    expect(video).to_have_class('dual-mirrored dual-private')
    page.locator('.dual-done').tap()
    for player in (1, 2):
        page.get_by_role('button', name=f'Player {player} ready').tap()
    expect(page.locator('#versusOverlay')).to_be_hidden(timeout=8000)
    page.evaluate("pair('cast')")
    for player in (1, 2):
        expect(health(page, player)).not_to_have_text('100', timeout=6000)
    page.evaluate("pair('block')")
    for player in (1, 2):
        expect(action(page, player, 'shield')).to_have_class('active', timeout=4000)

    page.evaluate("pair('neutral', null)")
    expect(page.get_by_text('Versus paused', exact=True)).to_be_visible(timeout=4000)
    # Players may resume with touch at once; camera actions stay off until Recalibrate.
    expect(page.locator('#versusResume')).to_be_enabled()
    expect(page.locator('#versusCamera')).to_have_text('Camera · Recalibrate')
    for player in (1, 2):
        expect(action(page, player, 'shield')).not_to_have_class('active')
    page.locator('#versusCamera').tap()
    page.evaluate("pair('cast')")
    page.locator('.dual-reset').tap()
    expect(page.locator('.dual-player-status [data-player=p1]')).to_contain_text('lower both arms')
    page.evaluate('pair()')
    expect(page.locator('.dual-status')).to_have_text('Both players tracked.', timeout=12000)
    page.locator('.dual-done').tap()
    page.locator('#versusResume').tap()
    expect(page.locator('#versusOverlay')).to_be_hidden()
    page.evaluate("pair('special', 'cast', [.29, .32])")
    expect(page.get_by_text('Versus paused', exact=True)).to_be_visible(timeout=4000)
    expect(page.locator('#versusDetail')).to_contain_text('crossed, overlapped')
    page.locator('#versusCamera').tap()
    page.evaluate('pair()')
    page.locator('.dual-reset').tap()
    expect(page.locator('.dual-status')).to_have_text('Both players tracked.', timeout=12000)
    page.locator('.dual-done').tap()
    page.locator('#versusResume').tap()
    page.evaluate('window.stallCamera = true')
    expect(page.get_by_text('Versus paused', exact=True)).to_be_visible(timeout=5000)
    expect(page.locator('#versusResume')).to_be_enabled()

    page.evaluate("cameraTrack.stop(); cameraTrack.dispatchEvent(new Event('ended'))")
    expect(page.locator('#versusResume')).to_be_enabled()
    expect(page.locator('#versusDetail')).to_contain_text('Camera disconnected')
    assert page.evaluate('closedDual === 1')
    page.locator('#versusResume').tap()
    expect(page.locator('#versusOverlay')).to_be_hidden()
    former = [health(page, player).inner_text() for player in (1, 2)]
    page.keyboard.press('f')
    action(page, 2, 'cast').tap()
    for player in (1, 2):
        expect(health(page, player)).not_to_have_text(former[player - 1], timeout=4000)
    page.locator('#versusPause').tap()
    page.locator('#versusBack').tap()
    expect(page.locator('#wavesMode')).to_be_visible()
    page.close()
    print('Independent calibration, mirrored/reordered casts and shields, body loss and overlap, rearm, stream interruption and keyboard/touch fallback passed.', flush=True)


def verify_camera_failures(browser, base, errors):
    page = setup(browser, base, errors, viewport=(390, 844))
    page.evaluate('window.denyCamera = true')
    page.locator('.dual-enable').tap()
    expect(page.locator('.dual-status')).to_contain_text('Camera permission denied')
    page.evaluate('window.denyCamera = false; window.failModel = true')
    page.locator('.dual-enable').tap()
    expect(page.locator('.dual-status')).to_contain_text('Camera or pose model unavailable')
    assert page.evaluate("cameraTrack.readyState === 'ended'")

    page.evaluate('window.failModel = false; window.modelGate = new Promise(resolve => { window.releaseModel = resolve; }); undefined')
    page.locator('.dual-enable').tap()
    page.wait_for_function('requestedPoseCounts.length === 2', timeout=10000)
    page.locator('.dual-stop').tap()
    assert page.evaluate("cameraTrack.readyState === 'ended'")
    page.evaluate('releaseModel(); window.modelGate = null')
    page.wait_for_function('window.closedDual === 1')
    expect(page.locator('.dual-enable')).to_be_enabled()
    expect(page.locator('.dual-reset')).to_be_disabled()
    expect(page.locator('.dual-preview')).to_be_hidden()

    page.locator('select[aria-label="Versus camera"]').select_option('environment')
    expect(page.locator('.dual-mirror')).not_to_be_checked()
    page.evaluate("""() => {
      document.querySelector('.dual-preview video').requestVideoFrameCallback = undefined;
      pair();
    }""")
    activate(page)
    assert page.evaluate("requestedFacing === 'environment'")
    check_layout(page)
    capture(page, 'dual-portrait')
    page.evaluate("window.failInference = true")
    expect(page.locator('.dual-status')).to_contain_text('Tracking stopped unexpectedly')
    assert page.evaluate("cameraTrack.readyState === 'ended' && closedDual === 2")

    page.evaluate('window.failInference = false; window.cameraGate = new Promise(resolve => { window.releaseCamera = resolve; }); undefined')
    page.locator('.dual-enable').tap()
    expect(page.locator('.dual-status')).to_contain_text('Connecting')
    page.locator('.dual-stop').tap()
    page.evaluate('window.cameraTrack = null; releaseCamera(); window.cameraGate = null')
    page.wait_for_function("cameraTrack?.readyState === 'ended'")
    assert page.evaluate('requestedPoseCounts.length === 3')
    activate(page)
    page.evaluate("window.dispatchEvent(new Event('pagehide'))")
    expect(page.locator('.dual-status')).to_contain_text('Camera off')
    assert page.evaluate("cameraTrack.readyState === 'ended' && closedDual === 3")
    page.close()
    print('Permission denial, model load/inference failures, cancellation, rear camera and page background cleanup passed.', flush=True)


def verify_solo_camera(browser, base, errors):
    page = setup(browser, base, errors)
    # Only Player 1 is in front of the camera.
    page.evaluate("pair('neutral', null)")
    page.locator('.dual-solo').check()
    page.locator('.dual-enable').tap()
    expect(page.locator('.dual-player-status [data-player=p1]')).to_contain_text('Neutral', timeout=12000)
    expect(page.locator('.dual-player-status [data-player=p2]')).to_contain_text('not detected')
    page.locator('.dual-done').tap()
    for player in (1, 2):
        page.get_by_role('button', name=f'Player {player} ready').tap()
    expect(page.locator('#versusOverlay')).to_be_hidden(timeout=8000)
    page.evaluate("pair('cast', null)")
    expect(health(page, 2)).not_to_have_text('100', timeout=6000)
    page.wait_for_timeout(1200)
    expect(page.get_by_text('Versus paused', exact=True)).to_be_hidden()
    # Stepping out releases Player 1's camera controls without pausing the match.
    page.evaluate("pair(null, null)")
    page.wait_for_timeout(900)
    expect(page.get_by_text('Versus paused', exact=True)).to_be_hidden()
    page.close()
    print('One player at a time: a lone tracked player readies, casts and steps out without pausing.', flush=True)


def main():
    engine = os.environ.get('PLAYWRIGHT_ENGINE', 'chromium')
    options = {}
    if engine == 'chromium' and os.environ.get('CHROMIUM_EXECUTABLE'):
        options['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
    with serve() as base, sync_playwright() as p:
        browser = getattr(p, engine).launch(**options)
        errors = []
        verify_dual_match(browser, base, errors)
        verify_camera_failures(browser, base, errors)
        verify_solo_camera(browser, base, errors)
        assert not errors, errors
        browser.close()
        print(f'{engine}: synthetic shared-camera regressions passed.', flush=True)


if __name__ == '__main__':
    main()
