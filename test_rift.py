"""Opening cinematic and Rift enemy checks (Chromium).

    npm run test:rift

Opening: the full run lasts 3.7 s with no WebGL until it ends; any key, a tap,
Escape and Skip end it at once (Tab does not); Reduced motion shows a still title card;
Replay intro plays the score only with sound on; the title card fits phones to 4K.
Enemies (seeded, hand-stepped frames from test_lighting): every type, tier, wind-up,
follow-through and defeat runs with no new shaders or geometry after load, pooled
actors are reused, and Classic 2D draws the same line-ups. Renderer switching mid-wave."""
import json
import os

from playwright.sync_api import expect, sync_playwright

import test_lighting as L
from test_motion import serve

LANES = [300, 480, 660]
ROW = {'caster': 135, 'charger': 173, 'heavy': 153, 'guardian': 155}
WIND = {'caster': .8, 'charger': .65, 'heavy': .8, 'guardian': 1.15}
OPENING_PARTS = ('.opening-elements .fire', '.opening-seal', '.opening-core', '.opening-plate > i:first-child', '.opening-burst', '.opening-sparks > i:first-child', '#openingTitle', '.opening-tagline')


def browser_page(browser, size=(1366, 768), prefs=None, touch=False, init=None):
    page = browser.new_page(viewport={'width': size[0], 'height': size[1]}, is_mobile=touch, has_touch=touch)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    if prefs is not None:
        page.add_init_script(f"localStorage.setItem('elementalArenaGraphics', {json.dumps(json.dumps(prefs))})")
    if init:
        page.add_init_script(init)
    return page, errors


def opening_closed(page):
    expect(page.locator('#opening')).to_be_hidden(timeout=2000)
    expect(page.locator('#wavesMode')).to_be_focused()


def opening(browser, base):
    # A full, untouched run: 3.7 s, every scene present, no WebGL until the menu.
    page, errors = browser_page(browser, prefs={'mode': '2d'}, init="""
      window.openingTimes = []; window.webglDuringOpening = 0;
      new MutationObserver(records => {
        for (const change of records) if (change.target.id === 'opening') openingTimes.push(performance.now());
      }).observe(document, {subtree: true, attributes: true, attributeFilter: ['open']});
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (/webgl/.test(kind) && document.querySelector('#opening')?.open) window.webglDuringOpening++;
        return getContext.call(this, kind, ...args);
      };""")
    page.goto(base)
    expect(page.locator('#opening')).to_be_visible()
    assert page.evaluate("getComputedStyle(document.querySelector('#opening')).getPropertyValue('--opening-duration')") == '3700ms'
    for part in OPENING_PARTS:
        expect(page.locator(part)).to_be_attached()
    for asset in ('assets/opening-colosseum.webp',):
        assert page.evaluate(f"fetch('{asset}').then(r => r.ok && r.headers.get('content-type').includes('image'))"), asset
    expect(page.locator('#skipOpening')).to_be_focused()
    assert page.locator('.seal-orbits path').count() == 4
    page.wait_for_function("Number(getComputedStyle(document.querySelector('.opening-tagline')).opacity) > .96", timeout=15000)
    expect(page.locator('#opening')).to_be_hidden(timeout=4000)
    elapsed = page.evaluate('openingTimes[1] - openingTimes[0]')
    assert 3500 <= elapsed <= 4400, elapsed
    assert page.evaluate('window.webglDuringOpening') == 0
    expect(page.locator('#wavesMode')).to_be_focused()
    assert not errors, errors
    page.close()

    # Every way out is immediate; Tab only moves focus.
    for how in ('key', 'tab', 'click', 'tap', 'escape', 'skip'):
        page, errors = browser_page(browser, prefs={'mode': '2d'}, touch=how == 'tap')
        page.goto(base)
        expect(page.locator('#opening')).to_be_visible()
        if how == 'tab':
            page.keyboard.press('Tab')
            page.wait_for_timeout(200)
            expect(page.locator('#opening')).to_be_visible()
            page.keyboard.press('Enter')
        elif how == 'key':
            page.keyboard.press('a')
        elif how == 'click':
            page.mouse.click(300, 300)
        elif how == 'tap':
            page.touchscreen.tap(300, 300)
        elif how == 'escape':
            page.keyboard.press('Escape')
        else:
            page.locator('#skipOpening').click()
        opening_closed(page)
        assert not errors, (how, errors)
        page.close()

    # Reduced motion (the in-game choice): a still title card, nothing animating.
    page, errors = browser_page(browser, prefs={'mode': '2d', 'reduced': True})
    page.goto(base)
    expect(page.locator('#opening')).to_have_attribute('data-reduced', '')
    page.wait_for_timeout(300)
    assert page.evaluate("getComputedStyle(document.querySelector('#opening')).getPropertyValue('--opening-duration')") == '2600ms'
    assert page.evaluate("document.getAnimations().filter(a => a.effect?.target?.closest?.('#opening')).length") == 0
    expect(page.locator('#openingTitle')).to_be_visible()
    expect(page.locator('.opening-tagline')).to_be_visible()
    assert page.evaluate("getComputedStyle(document.querySelector('.opening-core')).display") == 'none'
    expect(page.locator('#opening')).to_be_hidden(timeout=6000)
    assert not errors, errors
    page.close()

    # Replay: the score plays only with sound on, and Skip silences it.
    page, errors = browser_page(browser, prefs={'mode': '2d'}, init="""
      window.oscillators = 0;
      const Audio = window.AudioContext || window.webkitAudioContext;
      const create = Audio.prototype.createOscillator;
      Audio.prototype.createOscillator = function () { window.oscillators++; return create.call(this); };""")
    page.goto(base)
    page.locator('#skipOpening').click()
    opening_closed(page)

    def replay():
        page.locator('.graphics summary').click()
        page.locator('#replayOpening').click()
        expect(page.locator('#opening')).to_be_visible()
        page.wait_for_timeout(300)

    before = page.evaluate('window.oscillators')
    replay()
    assert page.evaluate('window.oscillators') == before, 'no score while sound is off'
    page.keyboard.press('Escape')
    opening_closed(page)
    page.locator('#sound').click()
    before = page.evaluate('window.oscillators')
    replay()
    assert page.evaluate('window.oscillators') - before >= 10, 'the score plays on replay with sound on'
    page.locator('#skipOpening').click()
    opening_closed(page)
    assert not errors, errors
    page.close()

    # The title card fits from small phones to 4K.
    for size, touch in (((375, 667), True), ((390, 844), True), ((844, 390), True), ((1366, 768), False),
                        ((1920, 1080), False), ((2560, 1440), False), ((2560, 1080), False), ((3840, 2160), False)):
        page, errors = browser_page(browser, size=size, prefs={'mode': '2d'}, touch=touch)
        page.clock.install(time=1700000000000)
        page.clock.pause_at(1700000001000)
        page.goto(base)
        page.clock.run_for(120)
        page.evaluate("() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = 3200; } }")
        page.wait_for_timeout(100)
        boxes = page.evaluate("""() => Object.fromEntries(['#openingTitle', '.opening-tagline', '#skipOpening'].map(s => {
          const r = document.querySelector(s).getBoundingClientRect(); return [s, [r.left, r.top, r.right, r.bottom]]; }))""")
        width, height = size
        for name, (left, top, right, bottom) in boxes.items():
            assert left >= -1 and right <= width + 1 and top >= -1 and bottom <= height + 1, (size, name, boxes[name])
        title, tagline, skip = boxes['#openingTitle'], boxes['.opening-tagline'], boxes['#skipOpening']
        for text in (title, tagline):
            assert text[3] <= skip[1] or text[2] <= skip[0], ('text clear of Skip', size, text, skip)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), size
        # The title slams down to exactly where it rests, and the shockwave starts on the arena's floor rune.
        slam = page.evaluate("""() => {
          const at = ms => { for (const a of document.getAnimations()) a.currentTime = ms; };
          const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
          at(1100); const separated = [...document.querySelectorAll('.opening-elements i')].map(el => el.getBoundingClientRect().left);
          at(1517); const collision = [...document.querySelectorAll('.opening-elements i')].map(el => el.getBoundingClientRect().left);
          at(1720); const falling = box('#openingTitle');
          at(3700 * .55); const landed = box('#openingTitle');
          const plate = document.querySelector('.opening-plate').getBoundingClientRect();
          const ring = box('.opening-plate > i');
          at(3200); const rest = box('#openingTitle');
          return { separated, collision, falling, landed, rest, ring, rune: [plate.left + plate.width * .5, plate.top + plate.height * .679] };
        }""")
        assert max(slam['separated']) - min(slam['separated']) > min(width, height, 800) * .55
        assert max(slam['collision']) - min(slam['collision']) <= 2
        assert all(abs(a - b) <= 2 for a, b in zip(slam['landed'], slam['rest'])), ('title lands where it rests', size, slam)
        assert slam['falling'][2] > slam['rest'][2] * 1.5, ('title falls from larger', size, slam)
        assert all(abs(a - b) <= 2 for a, b in zip(slam['ring'][:2], slam['rune'])), ('shockwave on the floor rune', size, slam)
        assert not errors, errors
        page.close()
    print('Chromium: 3.7 s opening with no WebGL, skip by key/tap/Escape/button, reduced still card, '
          'replay score with sound on only, and title layout and the title slam from 375 px to 4K passed.', flush=True)


def stage(page, wave, roster, boss_wave=False):
    enemies = [{'lane': lane, 'x': LANES[lane], 'y': ROW[kind], 'hp': 60, 'max': 80, 'type': kind, 'wind': 0,
                'windMax': WIND[kind], 'timer': 99, 'target': 1, 'targets': [lane], 'burn': 0, 'slow': 0, 'flash': 0}
               for lane, kind in roster]
    page.evaluate("""([wave, enemies, bossWave]) => {
      const {game} = G.getGameState();
      Object.assign(game, {wave, bossWave, spawnLeft: 0, spawnTimer: 99, waveText: 0});
      game.enemies.length = 0; game.shots.length = 0;
      for (const enemy of enemies) game.enemies.push(enemy);
    }""", [wave, enemies, boss_wave])


def cycle(page):
    """Idle, wind up, fire, take a hit, then fall: one full lifecycle per staged enemy."""
    for _ in range(12):
        page.evaluate("() => { const {game} = G.getGameState(); game.hp = game.maxHp; for (const e of game.enemies) e.timer = 99; }")
        L.pump(page, 3)
    page.evaluate("() => { for (const e of G.getGameState().game.enemies) { e.timer = 0; } }")
    for _ in range(30):
        page.evaluate("() => { const {game} = G.getGameState(); game.hp = game.maxHp; }")
        L.pump(page, 2)
    page.evaluate("() => { for (const e of G.getGameState().game.enemies) e.flash = .13; }")
    L.pump(page, 4)
    page.evaluate("() => { G.getGameState().game.enemies.length = 0; }")
    L.pump(page, 50)


ROSTERS = [(2, [(0, 'caster'), (1, 'charger'), (2, 'heavy')], False), (5, [(1, 'guardian')], True),
           (8, [(0, 'heavy'), (1, 'caster'), (2, 'charger')], False), (10, [(1, 'guardian')], True),
           (14, [(0, 'charger'), (1, 'heavy'), (2, 'caster')], False), (22, [(1, 'guardian')], True)]


def enemies(browser, base):
    for quality in ('low', 'high'):
        with L.context(browser, quality, (1366, 768)) as ctx:
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            L.open_game(page, base)
            L.start_waves(page, 'fire')
            stage(page, 2, [(0, 'caster'), (1, 'charger'), (2, 'heavy')])
            cycle(page)
            settled = L.data(page)
            for wave, roster, boss_wave in ROSTERS * 2:
                stage(page, wave, roster, boss_wave)
                cycle(page)
            after = L.data(page)
            # Prewarmed rigs and tier parts: no shader, geometry or texture appears mid-wave.
            assert after['programs'] == settled['programs'], (quality, settled['programs'], after['programs'])
            assert after['geometries'] == settled['geometries'], (quality, settled['geometries'], after['geometries'])
            assert after['textures'] == settled['textures'], (quality, settled['textures'], after['textures'])
            # A full field plus defeats stays within a bounded number of draw calls.
            stage(page, 22, [(0, 'heavy'), (1, 'charger'), (2, 'caster')])
            L.pump(page, 40)
            calls = int(L.data(page)['drawCalls'])
            assert calls < 200, (quality, calls)
            assert not errors, errors
    print('Chromium 3D: every enemy type and tier through spawn, wind-up, release, hit and defeat with no '
          'new shaders, geometry or textures at Low and High, with bounded draw calls, passed.', flush=True)


def classic_and_switching(browser, base):
    with L.context(browser, 'medium', (1366, 768)) as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        L.open_game(page, base)
        L.start_waves(page, 'water')
        stage(page, 14, [(0, 'caster'), (1, 'charger'), (2, 'heavy')])
        L.pump(page, 20)
        # Classic 2D mid-wave, then back to 3D with the same enemies.
        page.locator('.graphics summary').click()
        page.locator('#rendererChoice').select_option('2d')
        expect(page.locator('#arena')).to_be_visible()
        for wave, roster, boss_wave in ROSTERS:
            stage(page, wave, roster, boss_wave)
            cycle(page)
        stage(page, 3, [(0, 'caster'), (1, 'charger'), (2, 'heavy')])
        L.pump(page, 30)
        # The three line-up positions hold drawn enemies, not the empty arena.
        painted = page.evaluate("""() => {
          const canvas = document.querySelector('#arena'), ctx = canvas.getContext('2d');
          return [300, 480, 660].map(x => { const d = ctx.getImageData(x - 20, 95, 40, 50).data; let lit = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 240) lit++; return lit; });
        }""")
        assert all(count > 20 for count in painted), painted
        page.locator('#rendererChoice').select_option('3d')
        page.wait_for_function("!document.querySelector('#arena3d').hidden")
        stage(page, 20, [(1, 'guardian')], True)
        cycle(page)
        assert not errors, errors
    print('Chromium: Classic 2D Rift enemies at every tier and renderer switching mid-wave passed.', flush=True)


def rig_transforms(browser, base):
    """Compare cached local transforms with a full Three.js recomposition."""
    with L.context(browser, 'low') as ctx:
        page = ctx.new_page()
        page.goto(base)
        result = page.evaluate("""async () => {
          const {THREE_URL} = await import('/src/renderer-manager.js');
          const [T, {createArt}, {poseRift, setRiftTier}] = await Promise.all([
            import(THREE_URL), import('/src/three/art.js'), import('/src/three/rift-enemies.js')
          ]);
          const art = createArt(T);
          const rigs = art.rigBatch(new T.Scene());
          let cached = 0;
          try {
            for (const type of ['caster', 'charger', 'heavy', 'guardian']) {
              const actor = art.enemy(type);
              const expected = new T.Matrix4();
              actor.root.traverse(node => { if (!node.matrixAutoUpdate) cached++; });
              for (const tier of [0, 1, 2, 3, 0]) {
                setRiftTier(actor, tier);
                for (const phase of [0, .37, .9]) {
                  const damage = Math.floor(phase * 3);
                  poseRift(actor, {phase, spawn: phase, wind: phase, strike: phase, hit: phase, damage}, phase);
                  if (actor.fractures.filter(m => m.visible).length !== damage * 3) throw Error('stale fracture');
                  rigs.begin();
                  rigs.add(actor.root);
                  rigs.end();
                  const submitted = new Map();
                  actor.root.traverseVisible(node => submitted.set(node, node.matrixWorld.clone()));
                  actor.root.updateMatrixWorld(true);
                  for (const [node, matrix] of submitted) {
                    if (!matrix.equals(node.matrixWorld)) throw Error(type + ' has a stale world transform');
                  }
                  actor.root.traverse(node => {
                    expected.compose(node.position, node.quaternion, node.scale);
                    if (!node.matrix.equals(expected)) throw Error(type + ' has a stale local transform');
                  });
                }
              }
            }
            for (const type of ['fire', 'earth', 'lightning', 'water', 'colossus']) {
              const actor = art.warrior(type);
              for (const visible of [true, false, true]) {
                actor.shield.visible = visible;
                actor.arms[0].rotation.x += .45;
                actor.cape.rotation.x -= .18;
                if (actor.reactor) actor.reactor.rotation.z += .2;
                rigs.begin();
                rigs.add(actor.root);
                rigs.end();
                const submitted = new Map();
                actor.root.traverseVisible(n => submitted.set(n, n.matrixWorld.clone()));
                actor.root.traverse(n => n.updateMatrix());
                actor.root.updateMatrixWorld(true);
                for (const [node, world] of submitted) {
                  if (!world.equals(node.matrixWorld)) throw Error(type + ' has stale armor');
                }
              }
            }
            return cached;
          } finally { art.dispose(); }
        }""")
        assert result > 0
    print(f'Rift transforms matched full composition with {result} rigid parts cached.', flush=True)


def floor_glints(browser, base):
    """The full batch must start in colour, stay bounded and restore after a tier switch."""
    with L.context(browser, 'high') as ctx:
        page = ctx.new_page()
        page.goto(base)
        counts = page.evaluate("""async () => {
          const {THREE_URL} = await import('/src/renderer-manager.js');
          const [T, {createArt}, {buildColosseum}] = await Promise.all([
            import(THREE_URL), import('/src/three/art.js'), import('/src/three/colosseum.js')
          ]);
          const art = createArt(T), scene = new T.Scene();
          scene.background = new T.Color();
          try {
            const arena = buildColosseum(T, art, scene, () => {});
            const motes = scene.getObjectByName('arena-motes');
            const colors = motes.instanceColor;
            const sample = (tier, reduced = false) => {
              arena.animate(.75, tier, reduced);
              if (colors !== motes.instanceColor || motes.count > colors.count) throw Error('mote pool');
              return motes.count;
            };
            const high = sample(2);
            const first = colors.array.slice();
            const hues = new Set();
            for (let i = high - 4; i < high; i++) {
              const color = new T.Color();
              motes.getColorAt(i, color);
              hues.add(color.getHex());
            }
            const version = colors.version;
            sample(2);
            if (hues.size !== 4 || version !== colors.version) throw Error('glint colours or redundant upload');
            const medium = sample(1), low = sample(0), reduced = sample(2, true), restored = sample(2);
            if (!first.every((c, i) => c === colors.array[i])) throw Error('glint colour restoration');
            return [high, medium, low, reduced, restored];
          } finally { art.dispose(); }
        }""")
        high, medium, low, reduced, restored = counts
        assert high == restored and high > medium > low > reduced == 0, counts
    print('Floor glints retained all four colours on first draw and tier changes.', flush=True)


def main():
    with serve() as base, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None, args=L.GL_ARGS)
        for check in (rig_transforms, floor_glints, opening, enemies, classic_and_switching):
            check(browser, base)
        browser.close()
    print('Opening and Rift enemy checks passed. Software WebGL; see docs/opening-and-enemies.md for device checks.', flush=True)


if __name__ == '__main__':
    main()
