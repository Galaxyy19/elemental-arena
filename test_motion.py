"""Browser integration checks. No physical camera or network model download is required."""

from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent

FAKE_CAMERA = """
Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value: async options => {
  if (options.audio !== false) throw new Error('Camera must request video only');
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const context = canvas.getContext('2d');
  let frame = 0;
  const timer = setInterval(() => {
    context.fillStyle = frame++ % 2 ? '#182538' : '#192639';
    context.fillRect(0, 0, 640, 480);
  }, 34);
  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0];
  const stop = track.stop.bind(track);
  track.stop = () => { clearInterval(timer); stop(); };
  window.cameraTrack = track;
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
  if (kind === 'left' || kind === 'right') {
    for (const id of [11, 12, 13, 14, 15, 16]) points[id].x += kind === 'left' ? .08 : -.08;
  }
  return points;
};
window.pose = makePose();
"""

FAKE_DETECTOR = """
export const FilesetResolver = {forVisionTasks: async () => ({})};
export const PoseLandmarker = {createFromOptions: async () => ({
  detectForVideo: () => ({landmarks: window.pose ? [window.pose] : []})
})};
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


def set_pose(page, name):
    page.evaluate('(name) => { window.pose = name ? makePose(name) : null; }', name)


def wait_game(page, expression):
    page.wait_for_function(f'() => {{ const {{game, state, chosen}} = inspectGame(); return {expression}; }}')


def play_with_motion(browser, base, errors):
    page = browser.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(FAKE_CAMERA)
    page.route('https://cdn.jsdelivr.net/**', lambda route: route.fulfill(
        status=200, content_type='text/javascript',
        headers={'Access-Control-Allow-Origin': '*'}, body=FAKE_DETECTOR))
    page.goto(base)
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
    page.locator('#motionToggle').click()
    page.locator('#cameraStart').click()
    expect(page.locator('#calProgress')).to_have_attribute('aria-valuenow', '100')
    expect(page.locator('#motionBadge')).to_contain_text('Tracking')
    page.wait_for_timeout(220)  # Hold the neutral stance through its dwell window.
    page.locator('[data-element=water]').click()
    set_pose(page, 'right')
    wait_game(page, "chosen === 'earth'")
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'play'")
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
    wait_game(page, 'game.lane === 0')
    set_pose(page, 'neutral')
    page.wait_for_timeout(250)
    page.evaluate('() => { inspectGame().game.charge = 100; }')
    set_pose(page, 'special')
    wait_game(page, 'game.charge < 100 && game.specialFx > 0')
    page.locator('#motionQuickStop').click()
    page.wait_for_function("cameraTrack.readyState === 'ended' && document.querySelector('#poseVideo').srcObject === null")
    page.keyboard.press('Escape')
    wait_game(page, 'state === "paused"')
    page.keyboard.press('Escape')
    wait_game(page, 'state === "play"')
    page.evaluate('() => { inspectGame().game.charge = 0; }')
    page.keyboard.down('Space')
    wait_game(page, 'game.charge > 0')
    page.keyboard.up('Space')
    page.close()


def play_with_touch(browser, base, errors):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base)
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
        { wave: 2, spawnLeft: 0, enemies: [], shots: [], breakTimer: 0.001 })""")
    wait_game(page, 'state === "upgrade"')
    page.locator('#upgrades button').first.tap()
    wait_game(page, 'state === "play" && game.wave === 3 && game.upgrades === 1')
    page.evaluate('() => Object.assign(inspectGame().game, { score: 1500, hp: 0 })')
    wait_game(page, 'state === "end"')
    assert page.evaluate("localStorage.getItem('elementalArenaBest2:casual')") == '1500'
    page.locator('#retry').tap()
    wait_game(page, 'state === "play" && game.wave === 1')
    page.locator('#motionToggle').tap()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.close()


def verify_elements(browser, base):
    page = browser.new_page()
    page.goto(base)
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
        'fire': [[22, True, False, 0], 0, 0, 70, 40, True, 5, 0],
        'water': [[17, False, True, 0], 0, 0, 70, 40, False, 0, 5],
        'earth': [[31, False, False, 0], 0, 0, 78, 100, True, 0, 0],
        'lightning': [[15, False, False, 7], 0, 0, 70, 40, False, 0, 0],
    }, results
    page.close()


def main():
    with serve() as base, sync_playwright() as playwright:
        executable = os.environ.get('CHROMIUM_EXECUTABLE')
        browser = playwright.chromium.launch(executable_path=executable)
        errors = []
        play_with_motion(browser, base, errors)
        play_with_touch(browser, base, errors)
        verify_elements(browser, base)
        assert not errors, errors
        browser.close()
    print('Motion, keyboard, touchscreen, progression, and local score integration passed.')


if __name__ == '__main__':
    main()
