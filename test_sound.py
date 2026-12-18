"""Sound checks in a real browser.

Sound off: no audio engine is created and nothing plays, through a whole fight.
Sound on: casts, impacts, dodges and hits play, panned to their lanes; muting stops them.
Settings: on/off and the three volumes are remembered across reloads, and a remembered "on"
waits for the first key or tap before it starts the audio engine.
Layout: the volume sliders fit the settings panel from phones to desktop.
Sound lab: every Play and Before button works without errors.
"""
import os

from playwright.sync_api import expect, sync_playwright

from test_motion import open_game, serve, wait_game

# Count audio engines, scheduled sounds and the lane panning they use.
PROBE = """
window.soundProbe = { contexts: 0, starts: 0, panners: [] };
const RealContext = window.AudioContext;
window.AudioContext = class extends RealContext {
  constructor(...args) { super(...args); window.soundProbe.contexts++; }
};
// Buffer sources (noise) have their own start method, so wrap both.
for (const Node of [OscillatorNode, AudioBufferSourceNode]) {
  const start = Node.prototype.start;
  Node.prototype.start = function(...args) { window.soundProbe.starts++; return start.apply(this, args); };
}
const panner = BaseAudioContext.prototype.createStereoPanner;
BaseAudioContext.prototype.createStereoPanner = function() {
  const node = panner.call(this);
  window.soundProbe.panners.push(node);
  return node;
};
"""


def probe(page, key):
    return page.evaluate(f'window.soundProbe.{key}')


def new_page(browser, errors, size=(1280, 800), touch=False):
    page = browser.new_page(viewport={'width': size[0], 'height': size[1]}, is_mobile=touch, has_touch=touch)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(PROBE)
    page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode: '2d'}))")
    return page


def start_waves(page):
    page.locator('#wavesMode').click()
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
    page.locator('#difficulty').select_option('casual')
    page.locator('#start').click()
    wait_game(page, 'game.enemies.length > 0')


def fight(page, seconds=2.8):
    """Cast, move left and right, and let enemies attack."""
    for key in ('Space', 'a', 'Space', 'd', 'd', 'Space', 'a'):
        page.keyboard.press(key)
        page.wait_for_timeout(seconds * 1000 / 7)


def sound_off_and_on(browser, base):
    errors = []
    page = new_page(browser, errors)
    open_game(page, base)
    start_waves(page)
    fight(page)
    assert probe(page, 'contexts') == 0, 'no audio engine while sound is off'
    assert probe(page, 'starts') == 0, 'nothing plays while sound is off'

    page.locator('#sound').click()
    expect(page.locator('#sound')).to_have_text('Sound on')
    assert probe(page, 'contexts') == 1
    page.locator('#pause').focus()
    before = probe(page, 'starts')
    fight(page)
    assert probe(page, 'starts') - before > 15, ('combat makes sound', probe(page, 'starts') - before)
    pans = page.evaluate('window.soundProbe.panners.map(node => node.pan.value)')
    assert any(p < -.3 for p in pans) and any(p > .3 for p in pans), ('sounds follow the lanes', sorted(set(round(p, 2) for p in pans)))

    # Low health starts the heartbeat.
    page.evaluate("() => { const g = inspectGame().game; g.hp = Math.ceil(g.maxHp * .2); g.heartTimer = 0; }")
    wait_game(page, 'game.heartTimer > 0')

    page.locator('#sound').click()
    expect(page.locator('#sound')).to_have_text('Sound off')
    page.wait_for_timeout(100)
    muted = probe(page, 'starts')
    page.locator('#pause').focus()
    fight(page)
    assert probe(page, 'starts') == muted, 'muting stops every sound'
    assert not errors, errors
    page.close()


def settings_are_remembered(browser, base):
    errors = []
    page = new_page(browser, errors)
    open_game(page, base)
    page.locator('#sound').click()
    page.locator('.graphics summary').click()
    for slider, value in (('#volumeMaster', '30'), ('#volumeEffects', '55'), ('#volumeMusic', '0')):
        page.locator(slider).fill(value)
    saved = page.evaluate("JSON.parse(localStorage.getItem('elementalArenaSound'))")
    assert saved == {'on': True, 'master': .3, 'effects': .55, 'music': 0}, saved

    page.reload()
    page.evaluate("""async () => {
      await import(document.querySelector('script[type=module]').src);
      if (document.querySelector('#opening').open) document.querySelector('#skipOpening').click();
    }""")
    expect(page.locator('#sound')).to_have_text('Sound on')
    expect(page.locator('#sound')).to_have_attribute('aria-pressed', 'true')
    for slider, value in (('#volumeMaster', '30'), ('#volumeEffects', '55'), ('#volumeMusic', '0')):
        expect(page.locator(slider)).to_have_value(value)
    assert probe(page, 'contexts') == 0, 'a remembered "on" waits for a gesture'
    page.keyboard.press('Shift')
    page.wait_for_function('window.soundProbe.contexts === 1')
    assert not errors, errors
    page.close()


def settings_layout(browser, base):
    for size, touch in (((375, 667), True), ((390, 844), True), ((844, 390), True), ((1280, 800), False), ((1920, 1080), False)):
        errors = []
        page = new_page(browser, errors, size, touch)
        open_game(page, base)
        page.locator('.graphics summary').click()
        panel = page.locator('.graphics-options').bounding_box()
        for slider in ('#volumeMaster', '#volumeEffects', '#volumeMusic'):
            expect(page.locator(slider)).to_be_visible()
            box = page.locator(slider).bounding_box()
            assert box['x'] >= panel['x'] - 1 and box['x'] + box['width'] <= panel['x'] + panel['width'] + 1, (size, slider, box, panel)
            assert box['height'] >= 24, (size, slider, box)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), size
        assert not errors, errors
        page.close()


def sound_lab(browser, base):
    errors = []
    page = new_page(browser, errors, (390, 844), True)
    # Serve the earlier sounds from this checkout's history rather than the network.
    page.route('https://cdn.jsdelivr.net/gh/**', lambda route: route.fulfill(
        status=200, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'},
        body=os.popen('git show 3fa9508:src/audio.js').read()))
    page.goto(f'{base}/sound-lab.html')
    page.wait_for_function('window.soundLab?.legacy')
    buttons = page.locator('[data-sound]')
    count = buttons.count()
    assert count >= 30, count
    for i in range(count):
        before = probe(page, 'starts')
        buttons.nth(i).tap()
        try:
            page.wait_for_function(f'window.soundProbe.starts > {before}', timeout=1500)
        except Exception:
            # Voice limits: only two blends sound at once, so wait for the earlier ones to end.
            page.wait_for_timeout(1500)
            buttons.nth(i).tap()
            page.wait_for_function(f'window.soundProbe.starts > {before}', timeout=3000)
    old = page.locator('[data-before]:not([disabled])')
    assert old.count() >= 20, old.count()
    for i in range(old.count()):
        old.nth(i).tap()
    page.locator('#music').tap()
    page.locator('#busy').tap()
    page.wait_for_timeout(3300)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors, errors
    page.close()


def main():
    with serve() as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'))
        sound_off_and_on(browser, base)
        settings_are_remembered(browser, base)
        settings_layout(browser, base)
        sound_lab(browser, base)
        browser.close()
    print('Chromium: silent with sound off, lane-panned combat sound with sound on, muting, remembered settings '
          'that wait for a gesture, volume sliders from 375 px to desktop, and every sound lab button passed.')


if __name__ == '__main__':
    main()
