"""Browser integration checks. No physical camera or network model download is required."""

from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
import re

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent

FAKE_CAMERA = """
Object.defineProperty(Object.getPrototypeOf(navigator.mediaDevices), 'getUserMedia', {value: async options => {
  if (options.audio !== false) throw new Error('Camera must request video only');
  if (window.denyCamera) throw new DOMException('Denied by test', 'NotAllowedError');
  // One canvas source per page. Cloned tracks let delayed requests model
  // independent camera sessions without calling canvas.captureStream repeatedly.
  if (!window.cameraSource) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext('2d');
    let frame = 0;
    setInterval(() => {
      if (window.stallCamera) return;
      context.fillStyle = frame++ % 2 ? '#182538' : '#192639';
      context.fillRect(0, 0, 640, 480);
    }, window.cameraInterval ?? 34);
    window.cameraSource = canvas.captureStream(30).getVideoTracks()[0];
  }
  if (window.cameraGate) await window.cameraGate;
  const track = window.cameraSource.clone();
  const stream = new MediaStream([track]);
  window.cameraTrack = track;
  window.requestedFacing = options.video.facingMode?.ideal;
  window.requestedDevice = options.video.deviceId?.exact;
  return stream;
}});
window.makePose = (kind = 'neutral') => {
  const points = [];
  const set = (id, x, y) => points[id] = {x, y, visibility: 1, presence: 1};
  set(11, .60, .35); set(12, .40, .35);
  set(23, .58, .65); set(24, .42, .65);
  set(13, .62, .48); set(14, .38, .48);
  set(15, .62, .63); set(16, .38, .63);
  if (kind === 'cast' || kind === 'special' || kind === 'partial') {
    set(13, .71, .35); set(15, .84, .35);
  }
  if (kind === 'partial') points[16].visibility = .2;
  if (kind === 'special') { set(14, .29, .35); set(16, .16, .35); }
  if (kind === 'block') { set(15, .44, .45); set(16, .56, .45); }
  if (kind === 'confirm') { set(15, .61, .09); set(16, .39, .09); }
  if (kind === 'step-left' || kind === 'step-right') {
    for (const id of [11, 12, 13, 14, 15, 16, 23, 24]) {
      points[id].x += kind === 'step-left' ? .11 : -.11;
    }
  }
  if (kind === 'left' || kind === 'right') {
    for (const id of [11, 12, 13, 14, 15, 16]) points[id].x += kind === 'left' ? .08 : -.08;
  }
  return points;
};
window.pose = makePose();
"""

FAKE_DETECTOR = r"""
export const FilesetResolver = {forVisionTasks: async () => ({})};
export const PoseLandmarker = {createFromOptions: async (_files, {baseOptions}) => {
  if (window.failModel) throw new Error('Model asset unavailable');
  const model = baseOptions.modelAssetPath.match(/pose_landmarker_(lite|full|heavy)\.task$/)?.[1];
  (window.loadedModels ??= []).push(model);
  return {detectForVideo: () => {
    if (window.failInference) throw new Error('Detector interrupted');
    window.sampleTime = performance.now();
    return {landmarks: window.pose ? [window.pose] : [], worldLandmarks: window.worldPose ? [window.worldPose] : []};
  }, close: () => (window.closedModels ??= []).push(model)};
}};
"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


@contextmanager
def serve():
    handler = partial(QuietHandler, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def open_game(page, base):
    page.goto(base)
    # Most scenarios start at the menu. The dedicated intro check exercises pointer input.
    page.evaluate("""async () => {
      await import(document.querySelector('script[type=module]').src);
      if (document.querySelector('#opening').open) document.querySelector('#skipOpening').click();
    }""")


def verify_opening(browser, base):
    page = browser.new_page(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True)
    page.add_init_script("""window.openingTimes = [];
      new MutationObserver(records => {
        for (const change of records) if (change.target.id === 'opening') openingTimes.push(performance.now());
      }).observe(document, {subtree: true, attributes: true, attributeFilter: ['open']});""")
    page.goto(base)
    expect(page.locator('#opening')).to_be_visible()
    page.wait_for_function("Number(getComputedStyle(document.querySelector('.opening-type')).opacity) > .96")
    captures = os.environ.get('SHOP_CAPTURES')
    if captures:
        Path(captures).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=Path(captures) / 'opening-landscape.png')
    expect(page.locator('#opening')).to_be_hidden()
    elapsed = page.evaluate('openingTimes[1] - openingTimes[0]')
    assert elapsed >= 3500, elapsed
    expect(page.locator('#wavesMode')).to_be_focused()
    page.locator('#wavesMode').tap()
    page.locator('#wavesBack').tap()
    expect(page.locator('#opening')).to_be_hidden()
    page.close()

    # A system reduced-motion setting no longer freezes the intro: animations start on.
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                            reduced_motion='reduce')
    page.goto(base)
    expect(page.locator('#openingTitle')).to_be_visible()
    page.wait_for_function("getComputedStyle(document.querySelector('.opening-type')).animationName === 'opening-type'")
    expect(page.locator('#opening')).not_to_have_attribute('data-reduced', '')
    page.locator('#skipOpening').tap()
    expect(page.locator('#opening')).to_be_hidden()
    expect(page.locator('#bossMode')).to_be_visible()
    page.close()

    # Only the explicit in-game choice calms the intro.
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({reduced: true}))")
    page.goto(base)
    expect(page.locator('#openingTitle')).to_be_visible()
    assert page.evaluate("getComputedStyle(document.querySelector('.opening-type')).animationName") == 'none'
    page.locator('#skipOpening').tap()
    expect(page.locator('#bossMode')).to_be_visible()
    page.close()



def wait_menu_paint(page):
    page.wait_for_function("document.querySelector('#elementalMenuArt').width > 300")


def expect_background_moves(page):
    wait_menu_paint(page)
    art = page.locator('#elementalMenuArt')
    before = art.evaluate('canvas => canvas.toDataURL()')
    page.wait_for_function("before => document.querySelector('#elementalMenuArt').toDataURL() !== before",
                           arg=before, polling=100)


def verify_desktop_opening_and_background(browser, base):
    page = browser.new_page(viewport={'width': 1366, 'height': 768}, reduced_motion='no-preference')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('https://unpkg.com/three@*/build/three.module.min.js', lambda route: route.fulfill(
        status=200, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'},
        body='export {};'))
    page.add_init_script("""const originalContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
        if (kind === 'webgl2') {
          window.gpuStart = {
            opening: document.querySelector('#opening').open,
            menuPainted: document.querySelector('#elementalMenuArt').width > 300
          };
          const deadline = performance.now() + 600;
          while (performance.now() < deadline) {}
          return null;
        }
        return originalContext.call(this, kind, ...args);
      };""")
    page.goto(base)
    page.wait_for_function("getComputedStyle(document.querySelector('.opening-sky')).animationName === 'opening-sky'")
    before = page.locator('.opening-sky').evaluate('node => getComputedStyle(node).transform')
    page.wait_for_function("before => getComputedStyle(document.querySelector('.opening-sky')).transform !== before",
                           arg=before)
    assert page.evaluate('window.gpuStart === undefined')
    page.locator('#skipOpening').click()
    expect(page.locator('#opening')).to_be_hidden()
    page.wait_for_function('window.gpuStart')
    assert page.evaluate('!gpuStart.opening && gpuStart.menuPainted')
    expect(page.locator('#graphicsSummary')).to_have_text('· 2D')
    expect_background_moves(page)

    # A lost menu Canvas can fall back to lightweight CSS animation.
    art = page.locator('#elementalMenuArt')
    art.dispatch_event('contextlost')
    expect(art).to_be_hidden()
    assert page.locator('#modeMenu').evaluate("node => getComputedStyle(node, '::before').animationName") == 'elemental-backdrop'
    art.dispatch_event('contextrestored')
    expect(art).to_be_visible()
    expect_background_moves(page)
    assert not errors, errors
    page.close()


def verify_desktop_motion_preference(browser, base):
    """Animations start on by default, even when the system asks for reduced motion.
    Only the in-game Reduced motion choice turns them off, and that choice persists."""
    page = browser.new_page(viewport={'width': 1366, 'height': 768}, reduced_motion='reduce')
    page.add_init_script("""if (!localStorage.getItem('elementalArenaGraphics')) {
      localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode:'2d'}));
    }""")
    page.goto(base)
    # 1. Default: animated intro and menu, no Enable animations button, a hint in Graphics.
    expect(page.locator('#opening')).not_to_have_attribute('data-reduced', '')
    page.wait_for_function("getComputedStyle(document.querySelector('.opening-type')).animationName === 'opening-type'")
    page.locator('#skipOpening').click()
    expect(page.locator('#enableMenuMotion')).to_be_hidden()
    expect_background_moves(page)
    page.locator('.graphics summary').click()
    expect(page.locator('#reduceVisualMotion')).not_to_be_checked()
    expect(page.locator('#reducedMotionHint')).to_be_visible()

    # 2. Unrelated graphics settings never save or apply a motion preference.
    page.locator('#graphicsQuality').select_option('low')
    page.locator('#cameraShake').uncheck()
    assert page.evaluate("!Object.hasOwn(JSON.parse(localStorage.elementalArenaGraphics), 'reduced')")
    expect_background_moves(page)
    assert not page.evaluate("document.documentElement.hasAttribute('data-reduced-motion')")

    # 3. A system change never switches animations off either.
    page.emulate_media(reduced_motion='no-preference')
    expect(page.locator('#reducedMotionHint')).to_be_hidden()
    page.emulate_media(reduced_motion='reduce')
    expect(page.locator('#reduceVisualMotion')).not_to_be_checked()
    expect_background_moves(page)

    # 4. The explicit choice calms everything, persists across reloads, and can be undone.
    page.locator('#reduceVisualMotion').check()
    assert page.evaluate("JSON.parse(localStorage.elementalArenaGraphics).reduced === true")
    assert page.evaluate("document.documentElement.hasAttribute('data-reduced-motion')")
    expect(page.locator('#enableMenuMotion')).to_be_visible()
    page.reload()
    expect(page.locator('#opening')).to_have_attribute('data-reduced', '')
    page.locator('#skipOpening').click()
    expect(page.locator('#enableMenuMotion')).to_be_visible()
    page.locator('#enableMenuMotion').click()
    expect(page.locator('#opening')).not_to_have_attribute('data-reduced', '')
    page.locator('#skipOpening').click()
    expect_background_moves(page)
    assert page.evaluate("JSON.parse(localStorage.elementalArenaGraphics).reduced === false")

    # 5. Replay intro still works, and a fresh session keeps the animated default.
    page.locator('.graphics summary').click()
    page.locator('#replayOpening').click()
    page.wait_for_function("getComputedStyle(document.querySelector('.opening-type')).animationName === 'opening-type'")
    page.keyboard.press('Escape')
    expect(page.locator('#opening')).to_be_hidden()
    expect(page.locator('#wavesMode')).to_be_focused()
    page.close()
    fresh = browser.new_page(viewport={'width': 1366, 'height': 768}, reduced_motion='reduce')
    fresh.goto(base)
    fresh.wait_for_function("getComputedStyle(document.querySelector('.opening-type')).animationName === 'opening-type'")
    fresh.close()


def set_pose(page, name):
    page.evaluate('(name) => { window.pose = name ? makePose(name) : null; }', name)


def wait_game(page, expression):
    page.wait_for_function(f'() => {{ const {{game, state, chosen}} = inspectGame(); return {expression}; }}')


def enter_waves(page):
    page.locator('#wavesMode').click()


COACH_DONE = {'lessons': 'done'}


def motion_page(browser, base, errors, waves=True, coach=COACH_DONE):
    page = browser.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(FAKE_CAMERA)
    if coach:
        # By default a returning player: the first-run lessons are already done.
        page.add_init_script(f"localStorage.setItem('elementalArenaMotionCoach', '{json.dumps(coach)}')")
    page.route('https://cdn.jsdelivr.net/**', lambda route: route.fulfill(
        status=200, content_type='text/javascript',
        headers={'Access-Control-Allow-Origin': '*'}, body=FAKE_DETECTOR))
    open_game(page, base)
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
    if waves:
        enter_waves(page)
    page.locator('#motionToggle').click()
    return page


def wait_calibrated(page):
    try:
        expect(page.locator('#calProgress')).to_have_attribute('aria-valuenow', '100', timeout=15000)
    except AssertionError as error:
        raise AssertionError(f"Calibration did not finish: {page.locator('#motionStatus').inner_text()}") from error
    expect(page.locator('#motionBadge')).to_contain_text('Tracking')


def play_with_motion(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    guide = page.locator('#motionLaneGuide')
    expect(guide).to_be_visible()
    assert guide.locator('span').all_text_contents() == ['Left', 'Center', 'Right']
    expect(guide).to_have_attribute('data-lane', '1')
    page.locator('#showVideo').uncheck()
    expect(guide).to_be_visible()
    page.locator('#showVideo').check()
    set_pose(page, 'step-left')
    expect(guide).to_have_attribute('data-lane', '0')
    set_pose(page, 'neutral')
    expect(guide).to_have_attribute('data-lane', '1')
    page.wait_for_timeout(220)  # Hold the neutral stance through its dwell window.
    page.locator('[data-element=water]').click()
    set_pose(page, 'right')
    wait_game(page, "chosen === 'earth'")
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'play'")
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'partial')
    expect(page.locator('#motionStripAction')).to_contain_text('Hold a clear pose')
    page.wait_for_timeout(300)
    wait_game(page, 'game.charge === 0')
    set_pose(page, 'cast')
    wait_game(page, 'game.charge > 0')
    set_pose(page, 'block')
    wait_game(page, 'game.block')
    set_pose(page, None)
    wait_game(page, '!game.block && state === "play"')
    wait_game(page, 'state === "paused"')
    set_pose(page, 'neutral')
    expect(page.locator('#motionStatus')).to_contain_text('Player found')
    page.wait_for_timeout(250)
    set_pose(page, 'confirm')
    wait_game(page, 'state === "play"')
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'left')
    page.wait_for_timeout(250)
    assert page.evaluate('inspectGame().game.lane') == 1
    set_pose(page, 'step-left')
    wait_game(page, 'game.lane === 0')
    set_pose(page, 'neutral')
    wait_game(page, 'game.lane === 1')
    set_pose(page, 'step-right')
    wait_game(page, 'game.lane === 2')
    page.wait_for_timeout(400)
    assert page.evaluate('inspectGame().game.lane') == 2
    set_pose(page, 'neutral')
    wait_game(page, 'game.lane === 1')
    # Place a durable target so the special has a valid target independent of wave timing.
    page.evaluate("""() => {
      const {game} = inspectGame();
      game.enemies.push({lane: 1, x: 480, y: 135, hp: 200, max: 200,
        type: 'caster', timer: 10, wind: 0, targets: [], slow: 0, burn: 0, flash: 0});
      game.charge = 100;
    }""")
    set_pose(page, 'special')
    wait_game(page, 'game.charge < 100 && game.specialFx > 0')
    page.evaluate('() => { inspectGame().game.spirits = 33; }')
    page.locator('#spiritShop').click()
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'right')
    expect(page.locator('[data-upgrade=special]')).to_have_class(re.compile(r'\bmotion-selected\b'))
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'confirm')
    wait_game(page, 'state === "upgrade" && game.specialLevel === 2 && game.spirits === 5')
    # The selection stays on the row just bought instead of jumping elsewhere.
    expect(page.locator('[data-skill=special]')).to_have_class(re.compile(r'\bmotion-selected\b'))
    expect(page.locator('[data-skill=special]')).to_be_focused()
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    # Nothing else is affordable, so stepping left skips to the footer buttons.
    set_pose(page, 'left')
    expect(page.locator('#leaveShop')).to_have_class(re.compile(r'\bmotion-selected\b'))
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'left')
    expect(page.locator('#viewStats')).to_have_class('motion-selected')
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'confirm')
    expect(page.locator('#shopStats')).to_be_visible()
    expect(page.locator('#statsSpecial')).to_contain_text('Lv. 2')
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'confirm')
    expect(page.locator('#shopStats')).to_be_hidden()
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'confirm')
    wait_game(page, 'state === "play"')
    page.locator('#motionQuickStop').click()
    page.wait_for_function("cameraTrack.readyState === 'ended' && document.querySelector('#poseVideo').srcObject === null")
    wait_game(page, 'state === "paused"')
    page.keyboard.press('Escape')
    wait_game(page, 'state === "play"')
    page.evaluate('() => { inspectGame().game.charge = 0; }')
    page.keyboard.down('Space')
    wait_game(page, 'game.charge > 0')
    page.keyboard.up('Space')
    page.close()


def assert_frozen(page):
    elapsed = page.evaluate('inspectGame().game.time')
    page.wait_for_timeout(250)
    assert page.evaluate('inspectGame().game.time') == elapsed
    assert not page.evaluate('inspectGame().game.block')



def coach_step(page):
    return page.locator('#motionPanel').get_attribute('data-coach')


def verify_camera_coach(browser, base, errors):
    """First camera session: guided setup, six lessons, near-miss help, then play."""
    page = motion_page(browser, base, errors, waves=False, coach=None)
    page.evaluate("() => { window.pose = null; }")
    # 1. Welcome card with setup tips and one clear button.
    expect(page.locator('#coachTitle')).to_have_text('Play with your body')
    expect(page.locator('#coachSteps [data-step="camera"]')).to_have_attribute('aria-current', 'step')
    expect(page.locator('#coachChecks li')).to_have_count(4)
    expect(page.locator('#coachStart')).to_be_visible()
    assert page.locator('#legacyMotionHelp .coach-figure').count() == 6
    page.locator('#coachStart').click()

    # 2. Framing: one specific correction at a time, and a live checklist.
    expect(page.locator('#coachTitle')).to_have_text('Get in frame')
    expect(page.locator('#coachTip')).to_contain_text('Step into the camera view')
    page.evaluate("() => { window.pose = makePose(); for (const p of pose) if (p) p.x -= .3; }")
    expect(page.locator('#coachTip')).to_contain_text('middle of the picture')
    expect(page.locator('#coachChecks li[data-ok]')).to_have_count(2)
    page.evaluate("() => { window.pose = makePose(); pose[16].visibility = .1; }")
    expect(page.locator('#coachTip')).to_contain_text('both hands in view')
    assert coach_step(page) == 'frame'

    # 3. Hold still: the meter follows calibration.
    page.evaluate("() => { window.cameraInterval = 120; }")
    set_pose(page, 'neutral')
    expect(page.locator('#coachTitle')).to_have_text('Hold still')
    expect(page.locator('#coachMeter')).to_be_visible()
    wait_calibrated(page)

    # 4. Lessons. Moves are practised without touching the game.
    expect(page.locator('#coachTitle')).to_have_text('Cast')
    expect(page.locator('#coachKicker')).to_have_text('Move 1 of 6')
    expect(page.locator('#coachSkip')).to_be_visible()
    # Calibration consumes its final frame. Let the new lesson observe a
    # neutral dwell (130 ms) before presenting the first non-neutral pose.
    page.wait_for_function('sampleTime => window.sampleTime > sampleTime', arg=page.evaluate('sampleTime'))
    page.wait_for_function('first => window.sampleTime - first >= 130', arg=page.evaluate('sampleTime'))
    # A short reach is a near miss: the meter fills part way and names the fix.
    page.evaluate("() => { window.pose = makePose(); pose[13] = {...pose[13], x: .645, y: .35}; pose[15] = {...pose[15], x: .69, y: .35}; }")
    expect(page.locator('#coachTip')).to_contain_text('farther out')
    page.wait_for_function("+document.querySelector('#coachMeter').getAttribute('aria-valuenow') >= 60")
    # After several seconds of near misses the coach fits sensitivity to the player's reach.
    page.wait_for_function("+document.querySelector('#motionSensitivity').value > 50", timeout=12000)
    expect(page.locator('#coachTip')).to_contain_text('easier to match your reach')
    assert page.evaluate("JSON.parse(localStorage.elementalArenaMotionCoach).sensitivity") > 50
    # The fitted threshold now accepts the same reach as a Cast.
    expect(page.locator('#coachReps span[data-done]')).to_have_count(1, timeout=5000)

    def rep(kind, hold=350):
        set_pose(page, 'neutral')
        page.wait_for_timeout(300)
        set_pose(page, kind)
        page.wait_for_timeout(hold)

    rep('cast')
    expect(page.locator('#coachTitle')).to_have_text('Shield')
    rep('block'); rep('block')
    expect(page.locator('#coachTitle')).to_have_text('Move left')
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'step-left')
    expect(page.locator('#coachTitle')).to_have_text('Move right')
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'step-right')
    expect(page.locator('#coachTitle')).to_have_text('Special')
    rep('special')
    expect(page.locator('#coachTitle')).to_have_text('Hands up')
    assert page.evaluate("inspectGame().state") == 'mode', 'Lessons must not start a game'
    rep('confirm', 1100)
    expect(page.locator('#coachTitle')).to_have_text('You are ready to play')
    assert page.evaluate("inspectGame().state") == 'mode', 'Hands up in a lesson must not pick a menu item'
    assert page.evaluate("JSON.parse(localStorage.elementalArenaMotionCoach).lessons") == 'done'
    expect(page.locator('#coachSteps li[data-state="done"]')).to_have_count(4)

    # 5. Play: the panel closes and the menu hint appears in the camera strip.
    expect(page.locator('#coachPlay')).to_have_text('Play Waves')
    page.locator('#coachPlay').click()
    expect(page.locator('#motionPanel')).to_be_hidden()
    wait_game(page, "state === 'menu'")
    expect(page.locator('#motionStripHint')).to_contain_text('Both hands up to start')
    set_pose(page, 'neutral')
    page.wait_for_timeout(300)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'play'")
    expect(page.locator('#motionStripHint')).to_contain_text('Arm out: Cast')
    # Uncertain poses say what is wrong.
    set_pose(page, 'partial')
    expect(page.locator('#motionStripAction')).to_contain_text('both hands in view')
    page.close()

    # A returning player goes straight to Ready and can replay or skip lessons.
    page = motion_page(browser, base, errors, waves=False, coach={'lessons': 'done', 'sensitivity': 64})
    assert page.locator('#motionSensitivity').input_value() == '64'
    page.locator('#coachStart').click()
    wait_calibrated(page)
    expect(page.locator('#coachTitle')).to_have_text('You are ready to play')
    page.locator('#coachReplay').click()
    expect(page.locator('#coachTitle')).to_have_text('Cast')
    page.locator('#coachSkip').click()
    expect(page.locator('#coachTitle')).to_have_text('Shield')
    page.locator('#coachSkipAll').click()
    expect(page.locator('#coachTitle')).to_have_text('Tracking is ready')
    assert page.evaluate("JSON.parse(localStorage.elementalArenaMotionCoach).lessons") == 'skipped'
    # The Training Room keeps its own layout without the coach.
    page.locator('#motionTraining').click()
    expect(page.locator('#motionCoach')).to_be_hidden()
    page.locator('#motionTraining').click()
    expect(page.locator('#motionCoach')).to_be_visible()
    page.close()

def verify_training_room(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    wait_game(page, "state === 'play'")
    page.locator('#motionTraining').click()
    wait_game(page, "state === 'paused'")
    expect(page.locator('#trainingRoom')).to_be_visible()
    expect(page.locator('#motionLaneGuide')).to_be_hidden()
    page.locator('#motionDiagnostics summary').click()
    page.locator('#trainingSmoothing').press('Home')
    expect(page.locator('#trainingSmoothingValue')).to_have_text('0 ms')
    expect(page.locator('#trainingRange')).to_be_enabled(timeout=12000)
    expect(page.locator('#trainingPhase')).to_have_text('Ready to practice')
    expect(page.locator('#trainingDepth')).to_have_text('Depth unavailable')
    expect(page.locator('#motionDiagLatency')).to_contain_text('p95')
    # The smooth practice sequence keeps the wrist at chest height during the stroke.
    page.evaluate("""() => {
      let tick = 0;
      const stroke = setInterval(() => {
        const points = makePose();
        points[15].y -= .16 * Math.min(1, tick / 14);
        points[15].x += .23 * Math.min(1, Math.max(0, (tick - 18) / 8));
        window.pose = points;
        if (++tick >= 30) clearInterval(stroke);
      }, 38);
    }""")
    expect(page.locator('#trainingResult')).to_contain_text('Horizontal sweep recognized', timeout=12000)
    expect(page.locator('#motionGestureHistory')).to_contain_text('Horizontal sweep')
    assert_frozen(page)
    set_pose(page, 'confirm')
    page.wait_for_timeout(900)
    wait_game(page, "state === 'paused' && game.charge === 0")
    set_pose(page, None)
    expect(page.locator('#trainingPhase')).to_contain_text('Tracking unclear')
    assert page.locator('#trainingConfidence').get_attribute('value') == '0'

    # Replacing the model closes the old graph, ends its stream, and requires fresh calibration.
    page.evaluate("""() => {
      window.oldTrack = cameraTrack;
      window.pose = makePose();
      window.worldPose = window.pose.map(p => ({...p, x: (p.x - .5) * 1.5, y: (p.y - .65) * 1.2, z: 0}));
    }""")
    page.locator('#trainingModel').select_option('full')
    page.wait_for_function("loadedModels.includes('full') && closedModels.includes('lite') && oldTrack.readyState === 'ended'")
    expect(page.locator('#trainingDepth')).to_have_text('World depth available', timeout=12000)
    expect(page.locator('#trainingResult')).to_have_text('No gesture recognized yet')
    expect(page.locator('#motionGestureHistory')).to_be_empty()
    for width, height in ((390, 844), (844, 390)):
        page.set_viewport_size({'width': width, 'height': height})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    captures = os.environ.get('MOTION_CAPTURES')
    if captures:
        folder = Path(captures)
        folder.mkdir(parents=True, exist_ok=True)
        page.locator('#motionPanel').screenshot(path=folder / 'training-room.png')
    page.locator('#motionTraining').click()
    expect(page.locator('#trainingRoom')).to_be_hidden()
    expect(page.locator('#motionBadge')).to_have_text('Camera off')
    assert page.evaluate("closedModels.includes('full') && cameraTrack.readyState === 'ended'")
    wait_game(page, "state === 'paused'")
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    expect(page.locator('#motionLaneGuide')).to_be_visible()
    assert page.evaluate("loadedModels[loadedModels.length - 1] === 'lite'")
    page.close()


def verify_camera_lifecycle(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    page.wait_for_timeout(250)
    set_pose(page, 'block')
    wait_game(page, 'game.block')
    page.evaluate("""() => {
      window.oldTrack = cameraTrack;
      window.cameraGate = new Promise(resolve => window.allowCamera = resolve);
    }""")
    page.locator('#cameraFacing').select_option('environment')
    expect(page.locator('#motionBadge')).to_have_text('Requesting camera')
    wait_game(page, 'state === "paused"')
    assert_frozen(page)
    assert page.evaluate("oldTrack.readyState === 'ended'")
    page.evaluate('allowCamera()')
    expect(page.locator('#motionBadge')).to_have_text('Calibrating')
    assert page.evaluate("requestedFacing === 'environment'")
    set_pose(page, 'confirm')
    page.wait_for_timeout(900)
    assert page.evaluate("inspectGame().state === 'paused'")
    assert page.locator('#calProgress').get_attribute('aria-valuenow') == '0'
    page.locator('#retry').click()
    set_pose(page, 'cast')
    page.wait_for_timeout(500)
    assert page.evaluate("inspectGame().game.charge === 0 && inspectGame().game.shots.every(shot => shot.kind !== 'player')")
    page.keyboard.press('Escape')
    wait_game(page, 'state === "paused"')
    set_pose(page, 'neutral')
    wait_calibrated(page)
    page.locator('#retry').click()
    wait_game(page, 'state === "play"')

    # A real stream-ended notification takes the immediate shutdown path.
    page.evaluate("() => { cameraTrack.stop(); cameraTrack.dispatchEvent(new Event('ended')); }")
    expect(page.locator('#motionStatus')).to_contain_text('Camera disconnected')
    wait_game(page, 'state === "paused"')
    assert page.evaluate("document.querySelector('#poseVideo').srcObject === null")

    # Restart mid-match, then cancel while the permission request is in flight.
    page.locator('#retry').click()
    page.evaluate('() => { cameraGate = new Promise(resolve => window.allowCamera = resolve); }')
    page.locator('#cameraStart').click()
    expect(page.locator('#motionBadge')).to_have_text('Requesting camera')
    wait_game(page, 'state === "paused"')
    assert_frozen(page)
    page.evaluate('() => { window.oldTrack = cameraTrack; }')
    page.locator('#cameraStop').click()
    page.evaluate('allowCamera()')
    page.wait_for_function("cameraTrack !== oldTrack && cameraTrack.readyState === 'ended'")
    expect(page.locator('#motionBadge')).to_have_text('Camera off')
    page.close()


def verify_motion_boss_menu(browser, base, errors):
    page = motion_page(browser, base, errors, waves=False)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.wait_for_timeout(500)
    set_pose(page, 'right')
    expect(page.locator('#bossMode')).to_have_class('motion-selected')
    set_pose(page, 'neutral')
    page.wait_for_timeout(450)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'upgrade' && game.mode === 'boss' && game.spirits === 150")
    expect(page.locator('#shopTitle')).to_have_text('Build for Boss Battle')
    page.wait_for_timeout(450)
    assert page.evaluate("inspectGame().state === 'upgrade'")
    page.locator('#leaveShop').click()
    wait_game(page, "state === 'play' && game.enemies.length === 1")
    page.evaluate('inspectGame().game.enemies[0].hp *= .66')
    expect(page.locator('#bossCinematic')).to_be_visible()
    set_pose(page, 'cast')
    expect(page.locator('#motionStripAction')).to_contain_text('Boss transforming')
    wait_game(page, '!game.bossAwakening')
    page.wait_for_timeout(400)
    assert page.evaluate("inspectGame().game.charge === 0 && !inspectGame().game.shots.some(s => s.kind === 'player')")
    set_pose(page, 'neutral')
    page.wait_for_timeout(400)
    set_pose(page, 'cast')
    wait_game(page, 'game.charge > 0')
    page.close()


def verify_camera_failures(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.locator('#start').click()
    page.evaluate('window.denyCamera = true')
    page.locator('#cameraStart').click()
    expect(page.locator('#motionStatus')).to_contain_text('Camera permission denied')
    wait_game(page, 'state === "paused"')
    assert page.evaluate("document.querySelector('#poseVideo').srcObject === null")
    page.locator('#retry').click()
    wait_game(page, 'state === "play"')
    page.evaluate('() => { window.denyCamera = false; window.failModel = true; }')
    page.locator('#cameraStart').click()
    expect(page.locator('#motionStatus')).to_contain_text('Motion setup failed')
    wait_game(page, 'state === "paused"')
    assert page.evaluate("cameraTrack.readyState === 'ended' && document.querySelector('#poseVideo').srcObject === null")
    page.evaluate('window.failModel = false')
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#retry').click()
    wait_game(page, 'state === "play"')
    page.evaluate('window.failInference = true')
    expect(page.locator('#motionStatus')).to_contain_text('Tracking stopped unexpectedly')
    wait_game(page, 'state === "paused"')
    assert page.evaluate("cameraTrack.readyState === 'ended'")
    assert page.evaluate("closedModels.join() === 'lite'")
    page.evaluate('window.failInference = false')
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    assert page.evaluate("loadedModels.join() === 'lite,lite'")
    wait_game(page, 'state === "paused"')
    page.close()


def verify_stall_recovery(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    page.wait_for_timeout(250)
    set_pose(page, 'block')
    wait_game(page, 'game.block')
    page.evaluate('window.stallCamera = true')
    wait_game(page, '!game.block && state === "play"')
    wait_game(page, 'state === "paused"')
    set_pose(page, 'confirm')
    page.evaluate('window.stallCamera = false')
    expect(page.locator('#motionStatus')).to_contain_text('Player found')
    page.wait_for_timeout(900)
    assert page.evaluate("inspectGame().state === 'paused'")
    # Manual resume is available, but neither a held cast nor shield is armed.
    set_pose(page, 'cast')
    page.locator('#retry').click()
    expect(page.locator('#motionStripAction')).to_contain_text('CAST')
    page.wait_for_timeout(400)
    assert page.evaluate("inspectGame().game.charge === 0")
    set_pose(page, 'block')
    expect(page.locator('#motionStripAction')).to_contain_text('SHIELD')
    page.wait_for_timeout(250)
    assert not page.evaluate("inspectGame().game.block")
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'block')
    wait_game(page, 'game.block')
    page.close()


def verify_camera_frame_fallback(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.evaluate("""() => {
      const video = document.querySelector('#poseVideo');
      // Simulate a live feed whose supported frame callback stops delivering.
      video.requestVideoFrameCallback = () => 1;
      video.cancelVideoFrameCallback = () => {};
    }""")
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    page.wait_for_timeout(250)
    set_pose(page, 'block')
    wait_game(page, 'game.block')
    page.evaluate('window.stallCamera = true')
    wait_game(page, '!game.block && state === "paused"')
    page.close()


def verify_named_camera_switch(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.evaluate("""() => {
      navigator.mediaDevices.enumerateDevices = async () => [
        {kind: 'videoinput', label: 'Integrated Camera', deviceId: 'internal'},
        {kind: 'videoinput', label: 'External USB Camera', deviceId: 'external'},
        {kind: 'videoinput', label: 'Virtual Camera', deviceId: 'virtual'}
      ];
    }""")
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    wait_game(page, 'state === "play"')
    page.evaluate('window.priorCamera = cameraTrack')
    page.locator('#cameraDevice').select_option('external')
    page.wait_for_function("requestedDevice === 'external' && priorCamera.readyState === 'ended'")
    wait_game(page, 'state === "paused"')
    wait_calibrated(page)
    page.locator('#cameraFacing').select_option('environment')
    page.wait_for_function("requestedFacing === 'environment' && requestedDevice === undefined")
    expect(page.locator('#cameraDevice')).to_have_value('')
    page.close()


def verify_slow_calibration(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.evaluate("""() => {
      window.cameraInterval = 280;
      window.pose[23].visibility = .25;
    }""")
    page.locator('#cameraStart').click()
    expect(page.locator('#motionBadge')).to_have_text('Body partly in view')
    expect(page.locator('#motionFeedback')).to_contain_text('both hips')
    expect(page.locator('#calProgress')).to_have_attribute('aria-valuenow', '0')
    page.evaluate("""() => {
      window.pose = makePose();
      window.pose[15].y = 1.1;
    }""")
    expect(page.locator('#motionFeedback')).to_contain_text('elbows and wrists')
    expect(page.locator('#calProgress')).to_have_attribute('aria-valuenow', '0')
    set_pose(page, 'neutral')
    wait_calibrated(page)
    page.close()


def verify_motion_responsiveness(browser, base, errors):
    page = motion_page(browser, base, errors)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    wait_game(page, 'game.enemies.length > 0')
    page.evaluate("""() => {
      const {game} = inspectGame();
      game.spawnLeft = 0;
      Object.assign(game.enemies[0], {hp: 480, max: 480, timer: 90, wind: 0});
    }""")
    page.wait_for_timeout(230)
    set_pose(page, 'step-left')
    wait_game(page, 'game.lane === 0')
    page.evaluate("""() => {
      const {game} = inspectGame();
      game.dodge = .27;
      window.dodgeEnds = game.time + game.dodge;
      window.pose = makePose('step-right');
    }""")
    wait_game(page, 'game.lane === 2')
    assert page.evaluate("""() => {
      const {game} = inspectGame();
      return game.dodge > 0 && Math.abs(game.time + game.dodge - dodgeEnds) < .0001;
    }""")

    set_pose(page, 'cast')
    wait_game(page, "game.shots.some(shot => shot.kind === 'player')")
    assert page.evaluate("""async () => {
      const {update} = await import('/src/game.js');
      const {game} = inspectGame();
      const before = game.shots.filter(shot => shot.kind === 'player').length;
      game.cd = .01;
      update(.012);
      return game.shots.filter(shot => shot.kind === 'player').length === before + 1;
    }""")
    page.evaluate('window.stallCamera = true')
    page.wait_for_timeout(230)
    assert page.evaluate("""async () => {
      const {update} = await import('/src/game.js');
      const {game, state} = inspectGame();
      game.cd = 0;
      game.shots = [];
      update(.01);
      return state === 'play' && !game.shots.some(shot => shot.kind === 'player');
    }""")
    page.close()


def check_landscape_layout(page):
    layout = page.evaluate("""() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const stage = rect('.stage');
      const controls = rect('.controls');
      const buttons = [...document.querySelectorAll('.controls button:not([hidden])')];
      const centerTarget = document.elementFromPoint(stage.left + stage.width / 2, controls.top + controls.height / 2);
      return {
        arenaWidth: stage.width / innerWidth,
        arenaHeight: stage.height / innerHeight,
        controlsVisible: controls.top >= stage.top && controls.bottom <= stage.bottom && stage.bottom <= innerHeight + 1,
        touchTargets: buttons.every(button => {
          const bounds = button.getBoundingClientRect();
          return bounds.width >= 44 && bounds.height >= 44 && getComputedStyle(button).visibility === 'visible';
        }),
        centerUnblocked: !centerTarget?.closest('.controls'),
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth
      };
    }""")
    assert layout['arenaWidth'] > .95 and layout['arenaHeight'] > .75, layout
    assert layout['controlsVisible'] and layout['touchTargets'] and layout['centerUnblocked'], layout
    assert not layout['horizontalOverflow'], layout
    return layout


def verify_main_menu_layout(browser, base):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    open_game(page, base)
    page.wait_for_function("document.querySelector('#elementalMenuArt').getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255")
    snapshot = "document.querySelector('#elementalMenuArt').toDataURL()"
    page.wait_for_function(f"previous => {snapshot} !== previous", arg=page.evaluate(snapshot))
    page.locator('.graphics summary').tap()
    page.locator('#reduceVisualMotion').check()
    page.locator('.graphics summary').tap()
    page.wait_for_timeout(100)
    still = page.evaluate(snapshot)
    page.wait_for_timeout(150)
    assert page.evaluate(snapshot) == still
    for width, height in [(320, 568), (390, 844), (568, 320), (844, 390)]:
        page.set_viewport_size({'width': width, 'height': height})
        expect(page.locator('.hud')).to_be_hidden()
        assert page.evaluate('''() => {
          const modes = Array.from(document.querySelectorAll('#modeChoices button'));
          return document.documentElement.scrollWidth <= innerWidth && modes.every(button => {
            const box = button.getBoundingClientRect();
            const visibleAtCenter = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return box.top >= 0 && box.bottom <= innerHeight && box.height >= 44 && button.contains(visibleAtCenter);
          });
        }'''), (width, height)
        page.locator('.graphics summary').tap()
        expect(page.locator('#rendererChoice')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('.graphics summary').tap()
    page.locator('#wavesMode').focus()
    page.keyboard.press('Enter')
    expect(page.locator('#start')).to_be_visible()
    page.locator('#wavesBack').tap()
    page.locator('#bossMode').tap()
    expect(page.locator('#shopBalance')).to_have_text('150 Spirits')
    page.close()


def play_with_touch(browser, base, errors):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page.on('pageerror', lambda error: errors.append(str(error)))
    open_game(page, base)
    enter_waves(page)
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
    page.locator('#difficulty').select_option('casual')
    page.locator('#start').tap()
    wait_game(page, 'game.enemies.length > 0')
    page.locator('[data-action=cast]').tap()
    wait_game(page, 'game.charge > 0')
    page.locator('[data-action=right]').tap()
    wait_game(page, 'game.lane === 2')
    # Advance the actual wave completion path into the upgrade menu.
    page.evaluate("""() => Object.assign(inspectGame().game,
        { wave: 2, spirits: 0, spawnLeft: 0, enemies: [], shots: [], breakTimer: 0.001 })""")
    wait_game(page, 'state === "upgrade"')
    expect(page.locator('#arena3d')).to_be_hidden()
    expect(page.locator('[data-upgrade=special]')).to_be_disabled()
    expect(page.locator('[data-upgrade=special]')).to_contain_text('Need 28 more')
    expect(page.locator('[data-skill=special] progress')).to_have_attribute('value', '1')
    expect(page.locator('[data-skill=special] progress')).to_have_attribute('max', '3')
    page.locator('#viewStats').tap()
    expect(page.locator('#shopStats')).to_be_visible()
    expect(page.locator('#statsWave')).to_have_text('2 cleared')
    expect(page.locator('#statsDamage')).to_have_text('24')
    expect(page.locator('#statsSpecial')).to_have_text('Flame Wave · Lv. 1')
    wait_game(page, 'state === "upgrade" && game.wave === 2 && game.upgrades === 0')
    page.keyboard.press('Escape')
    expect(page.locator('#shopStats')).to_be_hidden()
    expect(page.locator('#upgrades')).to_be_visible()
    page.locator('#leaveShop').tap()
    wait_game(page, 'state === "play" && game.wave === 3 && game.upgrades === 0')
    page.evaluate('() => Object.assign(inspectGame().game, { score: 1500, hp: 0 })')
    wait_game(page, 'state === "end"')
    assert page.evaluate("localStorage.getItem('elementalArenaBest2:casual')") == '1500'
    page.locator('#retry').tap()
    wait_game(page, 'state === "play" && game.wave === 1')
    for width, height in [(568, 320), (844, 390), (932, 430)]:
        page.set_viewport_size({'width': width, 'height': height})
        check_landscape_layout(page)
    page.locator('[data-action=left]').tap()
    wait_game(page, 'game.lane === 0')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.locator('#motionToggle').tap()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.close()


def verify_elements(browser, base):
    page = browser.new_page()
    open_game(page, base)
    results = page.evaluate("""async () => {
      const {playerActions, getGameState, update} = await import('/src/game.js');
      const enemy = (lane) => ({lane, x: 300 + 180 * lane, y: 135,
        hp: 200, max: 200, type: 'caster', wind: 0, timer: 10, targets: [],
        slow: 0, burn: 0, flash: 0});
      return Object.fromEntries(['fire', 'water', 'earth', 'lightning'].map(element => {
        playerActions.select(element);
        playerActions.start();
        const {game} = getGameState();
        const target = enemy(1), second = enemy(2);
        game.spawnTimer = 100;
        game.enemies.push(target, second);
        playerActions.act('cast');
        update(.21);
        const basic = [200 - target.hp, target.burn > 0, target.slow > 0, 200 - second.hp];
        game.hp = 70;
        game.shield = 40;
        game.charge = 100;
        target.wind = .8;
        game.shots.push({kind: 'enemy'});
        playerActions.act('special');
        return [element, [basic, game.charge, game.shots.length, game.hp, game.shield,
          target.wind > 0, target.burn, target.slow]];
      }));
    }""")
    assert results == {
        'fire': [[24, True, False, 0], 0, 0, 70, 40, True, 5, 0],
        'water': [[17, False, True, 0], 0, 0, 70, 40, False, 0, 5],
        'earth': [[31, False, False, 0], 0, 0, 76, 100, True, 0, 0],
        'lightning': [[14, False, False, 5], 0, 0, 70, 40, False, 0, 0],
    }, results
    page.close()


def verify_special_upgrades(browser, base):
    page = browser.new_page()
    open_game(page, base)
    results = page.evaluate("""async () => {
      const {playerActions, getGameState, update} = await import('/src/game.js');
      const {specialEvent} = await import('/src/presentation.js');
      const enemy = () => ({lane: 1, x: 480, y: 135, hp: 250, max: 250, type: 'caster',
        wind: .8, timer: 0, targets: [1], slow: 0, burn: 0, flash: 0});
      const shop = document.querySelector('#spiritShop');
      const leave = document.querySelector('#leaveShop');
      const offer = () => document.querySelector('[data-upgrade=special]');
      return Object.fromEntries(['fire', 'water', 'earth', 'lightning'].map(element => {
        playerActions.select(element);
        playerActions.start();
        const {game} = getGameState();
        const levels = [];
        Object.assign(game, {spirits: 92, wave: 2});
        update(0);
        shop.click();
        if (getGameState().state !== 'upgrade' || !offer().textContent.includes('28 Spirits')) {
          throw new Error('Missing Spirit Shop');
        }
        offer().click();
        if (game.spirits !== 64 || offer().getAttribute('aria-disabled') !== 'true' || !offer().textContent.includes('65 Spirits')) {
          throw new Error('The ultimate should cost more and be locked when funds are short');
        }
        leave.click();
        if (game.wave !== 2) throw new Error('Manual shop skipped a wave');
        for (const level of [2, 3]) {
          if (level === 3) {
            update(0);
            shop.click();
            offer().click();
            const capped = document.querySelector('[data-skill=special] progress');
            if (game.spirits !== 0 || offer() || capped.value !== capped.max) {
              throw new Error('Wrong ultimate cost or missing completed rank');
            }
            leave.click();
          }
          if (!document.querySelector('#specialName').textContent.includes('Lv. ' + level)) {
            throw new Error('Missing HUD level');
          }
          const target = enemy(), defeated = {...enemy(), x: 300, lane: 0, hp: 1};
          Object.assign(game, {hp: 40, shield: 20, charge: 100, enemies: [target, defeated],
            shots: [{kind: 'enemy'}]});
          playerActions.act('special');
          const event = specialEvent(game);
          if (event.level !== level || event.element !== element || event.targets.length !== 2 ||
              game.enemies.includes(defeated) || game.shots.length !== 0 || game.charge >= 100) {
            throw new Error('Wrong cast snapshot or combat state');
          }
          levels.push([250 - target.hp, target.burn, target.slow, target.timer, game.hp, game.shield]);
        }
        if (game.spirits !== 1) throw new Error('A caster should award one Spirit');
        playerActions.start();
        if (getGameState().game.specialLevel !== 1 || getGameState().game.spirits !== 0 || specialEvent(getGameState().game)) {
          throw new Error('Evolution carried over to a new run');
        }
        return [element, levels];
      }));
    }""")
    assert results == {
        'fire': [[72, 7, 0, 0, 40, 20], [84, 9, 0, 0, 40, 20]],
        'water': [[72, 0, 7, 3.7, 40, 20], [84, 0, 9, 4.5, 40, 20]],
        'earth': [[94, 0, 0, 0, 50, 100], [110, 0, 0, 0, 54, 100]],
        'lightning': [[58, 0, 0, 3, 40, 20], [68, 0, 0, 4, 40, 20]],
    }, results
    page.close()


def verify_elemental_blends(browser, base):
    page = browser.new_page(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True)
    open_game(page, base)
    results = page.evaluate("""async () => {
      const {playerActions, getGameState, update} = await import('/src/game.js');
      const {specialEvent} = await import('/src/presentation.js');
      const {BLENDS} = await import('/src/blends.js');
      const shop = document.querySelector('#spiritShop'), leave = document.querySelector('#leaveShop');
      const enemy = (lane, wind) => ({lane, x: 300 + lane * 180, y: 135,
        hp: 300, max: 300, type: lane === 2 ? 'guardian' : 'caster', wind, timer: 0,
        targets: [1], slow: 0, burn: 0, flash: 0});
      return Object.fromEntries(Object.entries(BLENDS).map(([id, blend]) => {
        playerActions.select(blend.elements[0]);
        playerActions.start();
        const {game} = getGameState();
        Object.assign(game, {wave: 9, spawnLeft: 0, breakTimer: .001});
        update(.01);
        if (game.wave !== 10 || game.blendUnlocked) throw new Error('Blend offered too early');
        shop.click();
        if (document.querySelector('[data-blend]')) throw new Error('Blend offered before wave 10 was cleared');
        leave.click();

        Object.assign(game, {spawnLeft: 0, breakTimer: .001, enemies: [], shots: []});
        update(.01);
        if (!game.blendUnlocked || document.querySelectorAll('[data-blend]').length !== 3) {
          throw new Error('Wave 10 did not unlock the three compatible blends');
        }
        leave.click();
        shop.click();
        const spirits = game.spirits;
        document.querySelector(`[data-blend="${id}"]`).click();
        if (game.wave !== 11 || game.blend !== id || game.spirits !== spirits || document.querySelector('[data-blend]')) {
          throw new Error('The deferred blend choice was not applied once for free');
        }
        leave.click();
        const targets = [enemy(0, .8), enemy(1, 0), enemy(2, 0)];
        Object.assign(game, {enemies: targets, shield: 25, charge: 50, shots: [
          {kind: 'enemy', lane: 1}, {kind: 'enemy', lane: 2}
        ]});
        playerActions.act('blend');
        const event = specialEvent(game);
        const damage = targets.map(enemy => 300 - enemy.hp);
        if (game.blendCooldown !== 12 || game.charge !== 50 || event.blend !== blend) {
          throw new Error('Blend altered special charge or missed its cooldown/presentation');
        }
        playerActions.act('blend');
        if (targets.some((enemy, i) => 300 - enemy.hp !== damage[i])) throw new Error('Cooldown was bypassed');
        const state = [damage, targets[0].burn, targets[0].slow, targets[0].timer, game.shield, game.shots.length];
        playerActions.start();
        if (getGameState().game.blend || getGameState().game.blendUnlocked) throw new Error('Blend persisted into replay');
        return [id, state];
      }));
    }""")
    assert results == {
        'steam': [[62, 62, 62], 3, 3.5, 0, 25, 0],
        'magma': [[88, 88, 0], 6, 0, 0, 70, 2],
        'plasma': [[96, 54, 54], 4, 0, 1.5, 25, 2],
        'glacier': [[76, 0, 0], 0, 6, 0, 100, 1],
        'tempest': [[68, 68, 68], 0, 4, 3, 25, 2],
        'quake': [[72, 72, 96], 0, 0, 2.2, 47, 2],
    }, results
    page.evaluate("""async () => {
      const {getGameState} = await import('/src/game.js');
      window.inspectGame = getGameState;
      const {game} = getGameState();
      game.blend = 'quake';
      game.enemies.push({lane: 1, x: 480, y: 140, hp: 300, max: 300, type: 'caster',
        wind: 0, timer: 90, targets: [], slow: 0, burn: 0, flash: 0});
    }""")
    expect(page.locator('#blend')).to_be_enabled()
    check_landscape_layout(page)
    page.locator('#blend').tap()
    wait_game(page, 'game.blendCooldown > 0')
    page.close()


def verify_spirit_buddies(browser, base):
    page = browser.new_page(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True)
    open_game(page, base)
    results = page.evaluate("""async () => {
      const {playerActions, getGameState, update} = await import('/src/game.js');
      const {BUDDIES} = await import('/src/buddies.js');
      const {buddyAttack} = await import('/src/presentation.js');
      const shop = document.querySelector('#spiritShop'), leave = document.querySelector('#leaveShop');
      const stats = document.querySelector('#viewStats');
      const enemy = lane => ({lane, x: 300 + lane * 180, y: 135,
        hp: 300, max: 300, type: 'caster', wind: lane === 0 ? .8 : 0, timer: 90,
        targets: [1], slow: 0, burn: 0, flash: 0});
      return Object.fromEntries(Object.entries(BUDDIES).map(([id, buddy]) => {
        playerActions.select('fire');
        playerActions.start();
        const {game} = getGameState();
        Object.assign(game, {wave: 14, spawnLeft: 0, breakTimer: .001});
        update(.01);
        if (document.querySelector('[data-buddy]')) throw new Error('Buddy offered before wave 15');
        leave.click();
        shop.click();
        if (document.querySelector('[data-buddy]')) throw new Error('Buddy offered before the Guardian was defeated');
        leave.click();
        Object.assign(game, {spawnLeft: 0, breakTimer: .001, enemies: [], shots: []});
        update(.01);
        if (!game.buddyUnlocked || document.querySelectorAll('[data-buddy]').length !== 3) {
          throw new Error('Clearing wave 15 did not offer exactly three buddies');
        }
        leave.click();
        shop.click();
        const spirits = game.spirits;
        document.querySelector(`[data-buddy="${id}"]`).click();
        if (game.buddy !== id || game.wave !== 16 || game.spirits !== spirits || document.querySelector('[data-buddy]')) {
          throw new Error('The deferred spirit choice was not applied once for free');
        }
        stats.click();
        if (!document.querySelector('#statsBuddy').textContent.includes(buddy.passive)) throw new Error('Missing run passive');
        stats.click();
        leave.click();

        const targets = [enemy(0), enemy(1), enemy(2)];
        Object.assign(game, {spawnLeft: 1, spawnTimer: 90, shield: 40, buddyTimer: 1});
        update(.02);
        if (game.buddyTimer !== 1) throw new Error('Buddy attack clock advanced without an enemy');
        Object.assign(game, {spawnLeft: 0, enemies: targets, shield: 40});
        update(.1);
        const shieldGain = Number((game.shield - 40).toFixed(2));
        playerActions.act('cast');
        update(.21);
        const basicDamage = Number((300 - targets[0].hp).toFixed(2));
        game.shots = [{kind: 'enemy', lane: 1, damage: 50, life: 0, duration: .01}];
        update(.02);
        const damageTaken = 100 - game.hp;

        for (const e of targets) Object.assign(e, {hp: 300, burn: 0, slow: 0, timer: 0, wind: .8});
        // Give the left enemy priority and ensure the Earth attack cannot reach the far lane.
        targets[1].wind = 0;
        targets[1].timer = 90;
        game.buddyTimer = .01;
        const charge = game.charge;
        update(.02);
        const event = buddyAttack(game);
        if (event?.id !== id || game.buddyTimer !== buddy.interval || game.charge !== charge) {
          throw new Error('Automatic attack did not produce a distinct event and reset its timer');
        }
        const damage = targets.map(e => 300 - e.hp);
        const statuses = [targets[0].burn, targets[0].slow, targets[0].wind === 0];
        const time = game.time;
        shop.click();
        if (game.time !== time || game.buddyTimer !== buddy.interval) throw new Error('Buddy advanced opening shop');
        leave.click();
        update(.02);
        if (buddyAttack(game) !== event || game.buddyTimer >= buddy.interval) throw new Error('Attack repeated early');
        playerActions.start();
        if (getGameState().game.buddy || getGameState().game.buddyUnlocked) throw new Error('Buddy persisted after replay');
        return [id, [shieldGain, basicDamage, damageTaken, damage, statuses]];
      }));
    }""")
    assert results == {
        'cinderfox': [2.2, 27.6, 50, [48, 0, 0], [3.5, 0, False]],
        'moonjelly': [2.86, 24, 50, [28, 28, 28], [0, 4, False]],
        'thornback': [2.2, 24, 41, [34, 34, 0], [0, 0, True]],
    }, results
    page.evaluate("""async () => {
      const {getGameState, update} = await import('/src/game.js');
      window.inspectGame = getGameState;
      const {game} = getGameState();
      // The live frame loop may have spawned the first enemy since the previous step.
      Object.assign(game, {wave: 15, bossWave: true, spawnLeft: 0, breakTimer: .001, enemies: [], shots: []});
      update(1 / 60);  // one fixed simulation step (frame-clock.js)
    }""")
    page.locator('[data-buddy=moonjelly]').tap()
    wait_game(page, "game.buddy === 'moonjelly'")
    page.locator('#leaveShop').tap()
    wait_game(page, "state === 'play' && game.wave === 16")
    check_landscape_layout(page)
    page.locator('#pause').tap()
    wait_game(page, "state === 'paused'")
    clock = page.evaluate('inspectGame().game.buddyTimer')
    page.wait_for_timeout(250)
    assert page.evaluate('inspectGame().game.buddyTimer') == clock
    page.close()


def verify_buddy_upgrades(browser, base):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    open_game(page, base)
    page.evaluate("""async () => {
      const {playerActions, getGameState, update} = await import('/src/game.js');
      window.inspectGame = getGameState;
      playerActions.start();
      const {game} = getGameState();
      Object.assign(game, {wave: 15, bossWave: true, spirits: 90, spawnLeft: 0, breakTimer: .001});
      update(.01);
    }""")
    captures = os.environ.get('SHOP_CAPTURES')
    if captures:
        Path(captures).mkdir(parents=True, exist_ok=True)
    for width, height in ((390, 844), (568, 320), (844, 390)):
        page.set_viewport_size({'width': width, 'height': height})
        assert page.locator('.shop-panel').bounding_box()['width'] <= min(width, 620)
        assert page.locator('#leaveShop').bounding_box()['height'] >= 44
        assert page.locator('[data-buddy=moonjelly]').bounding_box()['height'] >= 44
        assert page.evaluate("""() => {
          const panel = document.querySelector('.shop-panel').getBoundingClientRect();
          const footer = document.querySelector('.shop-actions').getBoundingClientRect();
          const shop = document.querySelector('#upgrade').getBoundingClientRect();
          return footer.bottom <= shop.bottom + 1 && panel.top >= shop.top - 1 &&
            document.documentElement.scrollWidth <= innerWidth;
        }""")
        if captures and width == 390:
            page.screenshot(path=Path(captures) / 'shop-portrait.png', animations='disabled')
    page.locator('#jumpSkills').tap()
    expect(page.locator('#skillPathHeading')).to_be_focused()
    assert page.locator('#shopBrowse').evaluate('(body) => body.scrollTop > 0')
    page.locator('[data-buddy=moonjelly]').tap()
    offer = page.locator('[data-upgrade=buddy]')
    expect(offer).to_contain_text('Moonjelly · Lv. 2')
    expect(offer).to_contain_text('30 Spirits')
    expect(offer).to_contain_text('39 damage / 10s')
    page.set_viewport_size({'width': 390, 'height': 844})
    card = offer.bounding_box()
    body = page.locator('#shopBrowse').bounding_box()
    assert body['y'] <= card['y'] and card['y'] + card['height'] <= body['y'] + body['height']
    if captures:
        page.screenshot(path=Path(captures) / 'shop-buddy-portrait.png', animations='disabled')
    page.set_viewport_size({'width': 844, 'height': 390})
    if captures:
        page.screenshot(path=Path(captures) / 'shop-landscape.png', animations='disabled')
    offer.tap()
    expect(page.locator('#shopBalance')).to_have_text('60 Spirits')
    expect(offer).to_contain_text('60 Spirits')
    offer.tap()
    expect(page.locator('[data-skill=buddy]')).to_contain_text('3 / 3')
    expect(page.locator('[data-skill=buddy]')).to_contain_text('Max')
    expect(page.locator('[data-upgrade=buddy]')).to_have_count(0)
    expect(page.locator('#shopBalance')).to_have_text('0 Spirits')
    page.locator('#viewStats').tap()
    expect(page.locator('#statsBuddy')).to_contain_text('Lv. 3 · +50% shield regeneration')
    expect(page.locator('#statsBuddyAttack')).to_contain_text('52 damage / 9s')
    page.locator('#leaveShop').tap()
    wait_game(page, 'state === "play" && game.wave === 16')
    results = page.evaluate("""async () => {
      const {playerActions, getGameState, update} = await import('/src/game.js');
      const {chooseBuddy} = await import('/src/buddies.js');
      const {buyWithSpirits} = await import('/src/rules.js');
      const enemy = () => ({lane: 1, x: 480, y: 135, hp: 300, max: 300, type: 'caster',
        wind: 0, timer: 90, targets: [], slow: 0, burn: 0, flash: 0});
      const targets = ['moonjelly', 'cinderfox', 'thornback'];
      return targets.map(id => {
        if (id !== 'moonjelly') {
          // Create another run to buy and measure this pet independently.
          playerActions.start();
          const {game: run} = getGameState();
          Object.assign(run, {buddyUnlocked: true, spirits: 90});
          chooseBuddy(run, id);
          buyWithSpirits(run, 'fire', 'buddy');
          buyWithSpirits(run, 'fire', 'buddy');
        }
        const {game: active} = getGameState();
        const target = enemy();
        Object.assign(active, {spawnLeft: 0, enemies: [target], shield: 40, buddyTimer: 2});
        update(.1);
        const recovery = Number((active.shield - 40).toFixed(2));
        playerActions.act('cast');
        update(.21);
        const basic = 300 - target.hp;
        active.shots = [{kind: 'enemy', lane: 1, damage: 50, life: 0, duration: .01}];
        update(.02);
        target.hp = 300;
        target.burn = 0;
        target.wind = .8;
        target.timer = 0;
        active.buddyTimer = .01;
        update(.02);
        return [recovery, basic, 100 - active.hp, 300 - target.hp, active.buddyTimer,
          target.burn, target.slow, target.wind === 0, target.timer];
      });
    }""")
    assert results == [
        [3.3, 24, 50, 52, 9, 0, 5.2, False, 0],
        [2.2, 30, 50, 84, 6, 5.5, 0, False, 0],
        [2.2, 24, 37, 60, 10, 0, 0, True, 2.5],
    ], results
    page.evaluate("async () => (await import('/src/game.js')).playerActions.start()")
    wait_game(page, 'game.buddy === null && game.buddyLevel === 0')
    page.close()


def verify_boss_reward_layout(browser, base):
    page = browser.new_page(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True)
    # Layout check only: keep the screens still with the in-game setting.
    page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({reduced: true}))")
    open_game(page, base)
    page.locator('#bossMode').tap()
    for width, height in ((844, 390), (568, 320), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        for selector in ('#buddyChoices', '#blendChoices'):
            result = page.locator(selector).evaluate("""list => {
              const bounds = list.getBoundingClientRect();
              const buttons = Array.from(list.querySelectorAll('button'));
              const fitted = buttons.every(button => {
                const small = button.querySelector('small');
                const box = button.getBoundingClientRect();
                return box.height >= 44 && box.left >= bounds.left && box.right <= bounds.right + 1 &&
                  parseFloat(getComputedStyle(button.querySelector('strong')).fontSize) === 12 &&
                  parseFloat(getComputedStyle(small).fontSize) === 11.5 &&
                  small.scrollWidth <= small.clientWidth + 1;
              });
              const textAdjust = ['-webkit-text-size-adjust', 'text-size-adjust']
                .filter(property => CSS.supports(property, '100%'))
                .every(property => getComputedStyle(list).getPropertyValue(property) === '100%');
              return {fitted, rows: new Set(buttons.map(button => Math.round(button.getBoundingClientRect().top))).size,
                textAdjust};
            }""")
            assert result == {'fitted': True, 'rows': 1 if width == 844 else 3, 'textAdjust': True}, result
    page.close()


def verify_boss_battle(browser, base):
    page = browser.new_page(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True)
    open_game(page, base)
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
    expect(page.locator('#modeMenu')).to_be_visible()
    page.locator('#bossMode').tap()
    expect(page.locator('#shopBalance')).to_have_text('150 Spirits')
    expect(page.locator('#shopTitle')).to_have_text('Build for Boss Battle')
    page.set_viewport_size({'width': 320, 'height': 568})
    assert page.locator('.shop-actions').evaluate("""footer => {
      const panel = footer.closest('.shop-panel').getBoundingClientRect();
      return Array.from(footer.querySelectorAll('button:not([hidden])')).every(button => {
        const box = button.getBoundingClientRect();
        return box.left >= panel.left && box.right <= panel.right && box.bottom <= panel.bottom;
      });
    }""")
    page.set_viewport_size({'width': 844, 'height': 390})
    page.locator('[data-element=earth]').tap()
    page.locator('[data-buddy=thornback]').tap()
    page.locator('[data-blend=quake]').tap()
    page.locator('[data-upgrade=buddy]').tap()
    page.locator('[data-upgrade=special]').tap()
    page.locator('[data-upgrade=special]').tap()
    expect(page.locator('[data-upgrade=buddy]')).to_be_disabled()
    expect(page.locator('[data-upgrade=power]')).to_contain_text('31 damage → 37.2 damage')
    page.locator('[data-upgrade=power]').tap()
    page.locator('[data-upgrade=power]').tap()
    expect(page.locator('#shopBalance')).to_have_text('8 Spirits')
    expect(page.locator('#buildSpent')).to_have_text('142 / 150 spent')
    expect(page.locator('[data-upgrade=power]')).to_be_disabled()
    page.locator('#viewStats').tap()
    expect(page.locator('#statsSpecial')).to_contain_text('Monolith Rise · Lv. 3')
    expect(page.locator('#statsBuddy')).to_contain_text('Thornback · Lv. 2')
    expect(page.locator('#statsBlend')).to_contain_text('Thunderquake')
    page.locator('#leaveShop').tap()
    wait_game(page, "state === 'play' && game.mode === 'boss' && game.enemies.length === 1")
    expect(page.locator('#bossHud')).to_be_visible()
    expect(page.locator('#spiritShop')).to_be_disabled()
    check_landscape_layout(page)
    page.locator('#pause').tap()
    wait_game(page, "state === 'paused'")
    assert_frozen(page)
    page.locator('#retry').tap()
    wait_game(page, "state === 'play' && game.enemies[0].type === 'colossus'")
    results = page.evaluate("""async () => {
      const {playerActions, update} = await import('/src/game.js');
      const {bossImpacts} = await import('/src/presentation.js');
      const {game} = inspectGame();
      const [boss] = game.enemies;
      const seen = new Set();
      const forms = new Set();
      const showcased = [['cleave', 'meteor'], ['eruption', 'singularity'], ['void']];
      let radiantBlocks = 0;
      for (let i = 0; i < 2800 && inspectGame().state === 'play'; i++) {
        const next = game.shots.find(s => s.attack === 'colossus' && s.lane === null && s.duration - s.life <= .15);
        if (next) playerActions.blockOn('test');
        else {
          playerActions.blockOff('test');
          const threats = game.shots.filter(s => s.attack === 'colossus' && s.lane !== null && s.duration - s.life <= .20);
          if (threats.some(s => s.lane === game.lane)) {
            const options = [0, 1, 2].filter(lane => !threats.some(s => s.lane === lane));
            if (options.length) playerActions.act(options[0] < game.lane ? 'left' : 'right');
          }
          // See each form's attacks land once before attacking. A strong build can
          // otherwise cancel windups or cross the next health threshold early.
          if (showcased[boss.phase - 1].every(move => seen.has(move))) {
            if (game.charge === 100 && !game.shots.some(s => s.lane === null)) playerActions.act('special');
            playerActions.act('cast');
          }
        }
        const before = game.perfect;
        update(.033);
        if (game.bossAwakening) forms.add(game.bossAwakening.phase);
        if (game.perfect > before && next) radiantBlocks++;
        for (const impact of bossImpacts(game)) seen.add(impact.move);
      }
      return [game.won, game.kills, [...seen].sort(), radiantBlocks > 0, game.enemies.length, [...forms]];
    }""")
    assert results == [True, 1, ['cleave', 'eruption', 'meteor', 'singularity', 'void'], True, 0, [2, 3]], results
    expect(page.locator('#endTitle')).to_have_text('Rift Colossus defeated')
    assert page.evaluate("localStorage.getItem('elementalArenaBest2:normal')") is None
    page.locator('#retry').tap()
    wait_game(page, "state === 'play' && game.hp === game.maxHp && game.spirits === 8 && game.buddyLevel === 2 && game.specialLevel === 3")
    page.evaluate('() => { inspectGame().game.hp = 0; }')
    expect(page.locator('#endTitle')).to_have_text('The Colossus wins')
    page.locator('#editBuild').tap()
    expect(page.locator('#shopBalance')).to_have_text('8 Spirits')
    page.locator('[data-element=fire]').tap()
    wait_game(page, "chosen === 'fire' && game.blend === null && game.specialLevel === 3 && game.buddyLevel === 2")
    expect(page.locator('#shopBalance')).to_have_text('8 Spirits')
    page.locator('[data-blend=plasma]').tap()
    wait_game(page, "game.blend === 'plasma'")
    page.locator('#buildReset').tap()
    expect(page.locator('#shopBalance')).to_have_text('150 Spirits')
    page.locator('#buildBack').tap()
    expect(page.locator('#modeMenu')).to_be_visible()
    page.locator('#wavesMode').tap()
    page.locator('#start').tap()
    wait_game(page, "state === 'play' && game.mode === 'waves' && game.wave === 1 && game.spirits === 0")
    expect(page.locator('#bossHud')).to_be_hidden()
    page.close()


def verify_boss_awakenings(browser, base):
    page = browser.new_page(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True)
    open_game(page, base)
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
    page.locator('#wavesMode').tap()
    page.locator('#difficulty').select_option('casual')
    page.locator('#wavesBack').tap()
    page.locator('#bossMode').tap()
    expect(page.locator('#difficulty')).to_be_hidden()
    assert page.locator('#bossDifficulty option').all_text_contents() == ['Easy', 'Normal', 'Hard']
    page.locator('#bossDifficulty').select_option('easy')
    expect(page.locator('#bossDifficultyDetail')).to_contain_text('2,000 HP')
    page.locator('#bossDifficulty').select_option('hard')
    expect(page.locator('#bossDifficultyDetail')).to_contain_text('3,400 HP')
    page.locator('#leaveShop').tap()
    wait_game(page, "game.bossDifficulty === 'hard' && game.enemies[0].max === 3400")
    opening = page.evaluate("""async () => {
      const {update} = await import('/src/game.js');
      const {game} = inspectGame(), boss = game.enemies[0];
      boss.hp = boss.max * .66 + 1;
      game.charge = 100;
      game.shots.push(
        {kind: 'player', element: 'fire', target: boss, life: .09, duration: .1},
        {kind: 'enemy', attack: 'colossus', lane: 1, move: 'meteor', life: .09, duration: .1, damage: 99},
        {kind: 'enemy', attack: 'colossus', lane: 1, move: 'meteor', life: .1, duration: 1, damage: 99}
      );
      update(.02);
      return [game.time, game.hp];
    }""")
    expect(page.locator('#bossTransformName')).to_have_text('Obsidian Ascendant')
    # The card names the new form and nothing else; the HUD steps aside for the cinematic.
    expect(page.locator('#bossCinematic')).to_have_text('Obsidian Ascendant')
    expect(page.locator('.game-screen')).to_have_attribute('data-cinematic', '')
    expect(page.locator('[data-action=cast]')).to_be_disabled()
    assert page.evaluate("""() => {
      const {game} = inspectGame(), boss = game.enemies[0];
      return boss.hp === boss.max * .66 && game.shots.length === 0;
    }""")
    page.keyboard.press('q')
    page.locator('#pause').tap()
    wait_game(page, "state === 'paused' && game.bossAwakening?.phase === 2")
    paused = page.evaluate('inspectGame().game.bossAwakening.elapsed')
    page.wait_for_timeout(300)
    assert page.evaluate('inspectGame().game.bossAwakening.elapsed') == paused
    assert page.evaluate('(() => { const {game} = inspectGame(); return [game.time, game.hp]; })()') == opening
    page.locator('#retry').tap()
    wait_game(page, 'game.bossAwakening?.elapsed >= 2')
    expect(page.locator('[data-action=cast]')).to_be_disabled()
    assert page.evaluate('(() => { const {game} = inspectGame(); return [game.time, game.hp]; })()') == opening
    wait_game(page, "state === 'play' && !game.bossAwakening && game.enemies[0].move === 'eruption'")
    expect(page.locator('#bossHealth')).to_be_visible()
    expect(page.locator('#bossName')).to_have_text('Obsidian Ascendant')
    expect(page.locator('.game-screen')).not_to_have_attribute('data-cinematic', '')
    assert page.evaluate('inspectGame().game.hp') == opening[1]
    page.evaluate("() => { inspectGame().game.enemies[0].hp = 1; }")
    expect(page.locator('#bossTransformName')).to_have_text('Void Incarnate')
    expect(page.locator('#bossCinematic')).to_have_text('Void Incarnate')
    wait_game(page, 'game.bossAwakening?.elapsed >= 2')
    expect(page.locator('[data-action=cast]')).to_be_disabled()
    wait_game(page, "!game.bossAwakening && game.enemies[0].move === 'void'")
    expect(page.locator('#bossHealth')).to_be_visible()
    page.evaluate('() => { inspectGame().game.hp = 0; }')
    page.locator('#retry').tap()
    wait_game(page, "game.enemies[0].phase === 1 && game.enemies[0].max === 3400 && !game.bossAwakening")
    page.close()


def verify_elemental_audio(browser, base):
    page = browser.new_page()
    open_game(page, base)
    page.locator('#sound').click()
    voices = page.evaluate("""async () => {
      const {createGameAudio} = await import('/src/audio.js');
      let signature = [];
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function() {
        const oscillator = create.call(this);
        const start = oscillator.start.bind(oscillator);
        oscillator.start = (...args) => { signature.push(oscillator.type); start(...args); };
        return oscillator;
      };
      const take = () => { const taken = signature.join(','); signature = []; return taken; };
      try {
        const audio = createGameAudio();
        audio.spell(['fire'], 'cast');
        if (take()) throw new Error('Sound played while muted');
        audio.setEnabled(true);
        const casts = {};
        for (const element of ['fire', 'water', 'earth', 'lightning']) {
          audio.spell([element], 'cast');
          casts[element] = take();
        }
        audio.spell(['fire', 'water'], 'blend');
        const blend = take();
        audio.setEnabled(false);
        audio.spell(['lightning'], 'special');
        return { casts, blend, muted: take() };
      } finally {
        AudioContext.prototype.createOscillator = create;
      }
    }""")
    casts = voices['casts']
    assert all(casts.values()) and len(set(casts.values())) == 4, voices
    assert 'sawtooth' in casts['fire'] and 'square' in casts['lightning'], voices
    assert voices['blend'].count('triangle') >= 2 and not voices['muted'], voices
    page.close()

def main():
    with serve() as base, sync_playwright() as playwright:
        executable = os.environ.get('CHROMIUM_EXECUTABLE')
        engine = os.environ.get('PLAYWRIGHT_ENGINE', 'chromium')
        browser = getattr(playwright, engine).launch(executable_path=executable)

        class ClassicBrowser:
            def new_page(self, **options):
                page = browser.new_page(**options)
                page.add_init_script("""localStorage.setItem('elementalArenaGraphics',
                    JSON.stringify({mode: '2d'}));""")
                return page

        classic = ClassicBrowser()
        errors = []
        verify_opening(classic, base)
        print(f'{engine}: verify_opening passed', flush=True)
        verify_desktop_opening_and_background(browser, base)
        verify_desktop_motion_preference(browser, base)
        print(f'{engine}: desktop intro, restart, menu effects and motion preference passed', flush=True)
        for scenario in (play_with_motion, verify_camera_lifecycle, verify_camera_failures,
                         verify_stall_recovery, verify_camera_frame_fallback, verify_slow_calibration, verify_named_camera_switch,
                         verify_motion_responsiveness, verify_training_room, verify_camera_coach, play_with_touch):
            scenario(classic, base, errors)
            print(f'{engine}: {scenario.__name__} passed', flush=True)
        verify_main_menu_layout(classic, base)
        print(f'{engine}: verify_main_menu_layout passed', flush=True)
        verify_elements(classic, base)
        print(f'{engine}: verify_elements passed', flush=True)
        verify_special_upgrades(classic, base)
        print(f'{engine}: verify_special_upgrades passed', flush=True)
        verify_elemental_blends(classic, base)
        print(f'{engine}: verify_elemental_blends passed', flush=True)
        verify_spirit_buddies(classic, base)
        print(f'{engine}: verify_spirit_buddies passed', flush=True)
        verify_buddy_upgrades(classic, base)
        print(f'{engine}: verify_buddy_upgrades passed', flush=True)
        verify_motion_boss_menu(classic, base, errors)
        print(f'{engine}: verify_motion_boss_menu passed', flush=True)
        verify_boss_reward_layout(classic, base)
        print(f'{engine}: verify_boss_reward_layout passed', flush=True)
        verify_boss_battle(classic, base)
        print(f'{engine}: verify_boss_battle passed', flush=True)
        verify_boss_awakenings(classic, base)
        print(f'{engine}: verify_boss_awakenings passed', flush=True)
        verify_elemental_audio(classic, base)
        print(f'{engine}: verify_elemental_audio passed', flush=True)
        assert not errors, errors
        browser.close()
    print('Motion, camera lifecycle/failures, stalled recovery, keyboard, touchscreen, progression, and local score integration passed.')


if __name__ == '__main__':
    main()
