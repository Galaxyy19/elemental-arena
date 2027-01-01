"""Real WebGL integration tests and optional captures on local Chromium."""

import json
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_motion import check_landscape_layout, enter_waves, motion_page, open_game, serve, set_pose, wait_calibrated, wait_game

THREE = 'https://unpkg.com/three@0.170.0/build/three.module.min.js'
LOCAL_THREE = os.environ.get('THREE_MODULE_PATH')
CAPTURES = os.environ.get('ARENA_CAPTURES')
# Stone, banners, the shared armor finish, the backdrop, the glow-card sprite and three
# prefiltered lighting environments (arena, molten, void; see docs/lighting.md).
BASE_TEXTURES = 8
BACKDROP = '**/assets/colosseum-dusk.webp'


def configure(context):
    if LOCAL_THREE:
        context.route(THREE, lambda route: route.fulfill(
            path=LOCAL_THREE, content_type='text/javascript',
            headers={'Access-Control-Allow-Origin': '*'}))


def wait_renderer(page, mode):
    expect(page.locator('.stage')).to_have_attribute('data-renderer', mode, timeout=20000)
    if mode == '3d':
        page.wait_for_function("Number(document.querySelector('#arena3d').dataset.drawCalls) > 0")


def wait_presented(page):
    # A submitted draw or a direct fixture change can precede the next
    # animation frame by seconds during SwiftShader startup. Verify the
    # loop ticks before timing the resulting UI or changing quality.
    page.evaluate("() => { window.frameReady = false; requestAnimationFrame(() => { window.frameReady = true; }); }")
    page.wait_for_function("window.frameReady", polling=50, timeout=20000)


def enemy_health(browser, base, errors):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, has_touch=True)
    configure(context)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    open_game(page, base)
    wait_renderer(page, '3d')
    enter_waves(page)
    inspect(page)
    page.locator('#start').tap()
    page.evaluate("""() => {
      const {game} = inspectGame();
      game.enemies = [100, 64, 18].map((hp, lane) => ({ hp, max: 100, lane,
        x: 300 + 180 * lane, y: 135, type: 'caster', wind: 0, timer: 90, targets: [], slow: 0, burn: 0, flash: 0 }));
      game.spawnLeft = 0;
      game.waveText = 0;
    }""")
    labels = page.locator('.combat-label.enemy:not([hidden])')
    page.wait_for_function("""() => [...document.querySelectorAll('.combat-label.enemy:not([hidden])')]
      .map(node => node.style.getPropertyValue('--enemy-hp')).join(',') === '100%,64%,18%'""")
    expect(labels.locator('.enemy-track')).to_have_count(3)
    expect(labels.locator('.enemy-percent')).to_have_count(0)
    expect(labels.nth(2)).to_have_class('combat-label enemy enemy-low')
    for width, height in [(320, 568), (390, 844), (568, 320), (844, 390)]:
        page.set_viewport_size({'width': width, 'height': height})
        page.wait_for_function("""() => {
          const stage = document.querySelector('.stage').getBoundingClientRect();
          const boxes = [...document.querySelectorAll('.combat-label.enemy:not([hidden])')]
            .map(label => label.getBoundingClientRect());
          return boxes.length === 3 && boxes.every((box, i) => box.left >= stage.left && box.right <= stage.right &&
            box.top >= stage.top && box.bottom <= stage.bottom && box.width >= 36 &&
            (i === 0 || box.left >= boxes[i - 1].right));
        }""")
        if height < width:
            check_landscape_layout(page)
        save(page, f'enemy-health-{width}')
    page.evaluate('() => { inspectGame().game.enemies[1].hp = .1; }')
    page.wait_for_function("""() => document.querySelectorAll('.combat-label.enemy')[1]
      .style.getPropertyValue('--enemy-hp') === '1%'""")
    context.close()
    print('Enemy health labels stayed visible and separate at four phone sizes.', flush=True)


def inspect(page):
    page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")


def save(page, name):
    if CAPTURES:
        folder = Path(CAPTURES)
        folder.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=folder / f'{name}.png', animations='disabled')


def ambience_pacing(browser, base):
    with browser.new_context() as context:
        configure(context)
        page = context.new_page()
        open_game(page, base)
        result = page.evaluate("""async () => {
          const {THREE_URL} = await import('/src/renderer-manager.js');
          const [T, {createCrowd}] = await Promise.all([import(THREE_URL), import('/src/three/crowd.js')]);
          const scene = new T.Scene(), geometry = new T.BoxGeometry(), meshes = [];
          const art = {
            geo: {cap: geometry, facet: geometry, limb: geometry, wedge: geometry},
            own: mesh => { meshes.push(mesh); return mesh; },
            material: () => new T.MeshStandardMaterial(),
            flat: () => new T.MeshBasicMaterial()
          };
          try {
            const crowd = createCrowd(T, art, scene, [0, 1, 2, 3].map(x => ({x, y: 2, z: -2, a: 1})), [{x: 0, y: 3, z: -2}]);
            const snapshot = () => meshes.map(mesh => [mesh.count, mesh.instanceMatrix.version]);
            crowd.animate(0, 0, false, .5);
            const low = snapshot();
            crowd.animate(1 / 60, 0, false, .5);
            const nextFrame = snapshot();
            crowd.animate(.1, 0, false, .5);
            const nextBeat = snapshot();
            crowd.animate(.11, 2, false, .5);
            const high = snapshot();
            crowd.animate(0, 2, true, .5);
            const reduced = snapshot();
            crowd.animate(0, 2, true, .51);
            const steadyReduced = snapshot();
            crowd.animate(0, 2, true, .8);
            const reducedFlare = snapshot();
            crowd.animate(1, 2, false, .5);
            const beforeReplay = snapshot();
            crowd.animate(0, 2, false, .5);
            return {low, nextFrame, nextBeat, high, reduced, steadyReduced, reducedFlare, beforeReplay, replay: snapshot()};
          } finally {
            for (const mesh of meshes) { mesh.material.dispose(); mesh.dispose(); }
            geometry.dispose();
          }
        }""")
    assert result['low'] == [[2, 1], [2, 1], [0, 0], [2, 1]], result
    assert result['nextFrame'] == result['low'], result
    assert result['nextBeat'] == [[2, 2], [2, 2], [0, 0], [2, 2]], result
    assert result['high'] == [[4, 3], [4, 3], [8, 1], [2, 3]], result
    assert result['reduced'] == result['steadyReduced'], result
    assert result['reducedFlare'][:3] == result['reduced'][:3], result
    assert result['reducedFlare'][3][1] == result['reduced'][3][1] + 1, result
    assert all(after[1] == before[1] + 1 for before, after in zip(result['beforeReplay'], result['replay'])), result
    print('Crowd batches honor quality changes, reduced motion and the replay clock.', flush=True)


def combat(browser, base, errors):
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    configure(context)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    with page.expect_response(BACKDROP) as matte:
        open_game(page, base)
    assert matte.value.ok and matte.value.headers.get('content-type') == 'image/webp'
    wait_renderer(page, '3d')
    expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES))
    enter_waves(page)
    inspect(page)
    health_before = []
    for element in ('fire', 'water', 'earth', 'lightning'):
        page.locator(f'[data-element={element}]').click()
        wait_game(page, f"chosen === '{element}'")
        page.wait_for_timeout(280)
        save(page, f'preview-{element}')
        page.locator('#start').click()
        wait_game(page, 'game.enemies.length > 0')
        page.keyboard.press('Space')
        wait_game(page, 'game.charge > 0')
        page.keyboard.down('s')
        wait_game(page, 'game.block')
        page.keyboard.up('s')
        page.keyboard.press('a')
        wait_game(page, 'game.lane === 0')
        page.evaluate("""() => {
          const {game} = inspectGame();
          const types = ['caster', 'charger', 'guardian'];
          game.enemies = types.map((type, lane) => ({
            type, lane, x: 300 + lane * 180, y: lane === 1 ? 173 : 150,
            hp: 550, max: 550, wind: .95, timer: 90, targets: lane === 2 ? [0,2] : [],
            slow: 0, burn: 0, flash: 0
          }));
          game.spawnLeft = 0;
          game.spawnTimer = 90;
          game.charge = 100;
        }""")
        if element == 'fire':
            page.wait_for_timeout(270)
            save(page, 'arena')
        page.keyboard.press('q')
        wait_game(page, 'game.charge < 100 && game.specialFx > 0')
        if CAPTURES:
            # Capture the expanding effect after it has moved past the player.
            page.evaluate("""() => {
              const {game} = inspectGame();
              game.specialFx = .29;
              game.hp = Math.max(game.hp, 10);
            }""")
            save(page, f'combat-{element}')
        for level in (2, 3):
            page.evaluate('''(level) => {
              const {game} = inspectGame();
              window.specialStart = game.time;
              Object.assign(game, {specialLevel: level, charge: 100});
              // Observe the real release synchronously after the input handler.
              // A single 250 ms catch-up frame can skip the entire first
              // 200 ms of the level-two effect before Playwright polls.
              window.release = null;
              window.addEventListener('keydown', () => {
                const {charge, specialLevel, specialFx} = game;
                window.release = {charge, specialLevel, specialFx};
              }, {once:true});
            }''', level)
            page.keyboard.press('q')
            release = page.evaluate('window.release')
            assert release and release['charge'] < 100 and release['specialLevel'] == level, release
            assert release['specialFx'] == {2: .80, 3: 1}[level], release
            wait_game(page, f'game.charge < 100 && game.specialLevel === {level} && game.specialFx > 0')
            if CAPTURES:
                wait_game(page, 'game.time >= window.specialStart + .27')
                save(page, f'special-{element}-{level}')
            wait_renderer(page, '3d')
        page.evaluate("() => { inspectGame().game.hp = 0; }")
        wait_game(page, "state === 'end'")
        page.wait_for_timeout(575)
        canvas = page.locator('#arena3d')
        expect(canvas).to_have_attribute('data-textures', str(BASE_TEXTURES))
        health_before.append(canvas.get_attribute('data-geometries'))
        page.locator('#choose').click()
        wait_game(page, "state === 'menu'")
    assert all(int(value) <= 36 for value in health_before), health_before

    page.locator('#start').click()
    wait_game(page, 'game.enemies.length > 0')
    # Software WebGL renderer rebuilds are slow enough for the live wave to defeat the hero
    # before the layout checks below; keep the run alive so the combat controls stay up.
    page.evaluate('() => { const {game} = inspectGame(); game.maxHp = game.hp = 9999; }')
    page.keyboard.press('d')
    wait_game(page, 'game.lane === 2')
    page.locator('.graphics summary').click()
    old_canvas = page.locator('#arena3d').element_handle()
    for _ in range(3):
        page.locator('#rendererChoice').select_option('2d')
        wait_renderer(page, '2d')
        assert not old_canvas.evaluate('(node) => node.isConnected')
        expect(page.locator('#combatLabels')).to_be_empty()
        wait_game(page, "state === 'play' && game.lane === 2")
        page.locator('#rendererChoice').select_option('3d')
        wait_renderer(page, '3d')
        expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES))
        old_canvas = page.locator('#arena3d').element_handle()
        # 6 enemy labels, 24 damage numbers and 2 Versus player tags, with none leaked by rebuilds.
        assert page.locator('#combatLabels > div').count() == 32
        wait_game(page, "state === 'play' && game.lane === 2")

    assert page.evaluate("""() => {
      const canvas = document.querySelector('#arena3d');
      const lose = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!lose) return false;
      lose.loseContext();
      return true;
    }""")
    wait_renderer(page, '2d')
    expect(page.locator('#graphicsStatus')).to_contain_text('context lost')
    wait_game(page, "state === 'play' && game.lane === 2")
    page.locator('#rendererChoice').select_option('3d')
    wait_renderer(page, '3d')
    wait_presented(page)
    page.locator('#graphicsQuality').select_option('low')
    expect(page.locator('#arena3d')).to_have_attribute('data-tier', 'low')
    page.locator('#graphicsQuality').select_option('high')
    expect(page.locator('#arena3d')).to_have_attribute('data-tier', 'high')
    page.locator('#graphicsQuality').select_option('auto')
    page.locator('#reduceVisualMotion').check()
    page.locator('#cameraShake').uncheck()
    page.locator('.graphics summary').click()
    page.wait_for_timeout(1700)
    stats = page.locator('#arena3d').evaluate('(canvas) => ({...canvas.dataset})')
    print('Chromium software WebGL2 metrics:', json.dumps(stats), flush=True)
    for width, height in [(390, 844), (844, 390), (360, 640)]:
        page.set_viewport_size({'width': width, 'height': height})
        page.wait_for_timeout(180)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('#arena3d').bounding_box()['height'] > 120
        wait_renderer(page, '3d')
        if width == 390:
            save(page, 'portrait')
        elif width == 844:
            layout = check_landscape_layout(page)
            page.locator('.graphics summary').click()
            check_landscape_layout(page)
            page.locator('.graphics summary').click()
            print('Landscape playfield:', json.dumps(layout), flush=True)
            save(page, 'landscape')
    context.close()
    print('Four elements, replay resource counts, renderer switching, context loss, and mobile sizes passed.', flush=True)


def failures(browser, base):
    context = browser.new_context()
    configure(context)
    context.add_init_script("""(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(kind, ...options) {
        return kind === 'webgl2' ? null : get.call(this, kind, ...options);
      };
    })()""")
    page = context.new_page()
    open_game(page, base)
    wait_renderer(page, '2d')
    expect(page.locator('#graphicsStatus')).to_contain_text('could not start', timeout=20000)
    enter_waves(page)
    page.locator('#start').click()
    inspect(page)
    wait_game(page, "game.enemies.length > 0 && state === 'play'")
    context.close()

    context = browser.new_context()
    context.route(THREE, lambda route: route.abort())
    page = context.new_page()
    open_game(page, base)
    expect(page.locator('#graphicsStatus')).to_contain_text('could not start', timeout=20000)
    wait_renderer(page, '2d')
    context.close()

    context = browser.new_context()
    configure(context)
    context.route(BACKDROP, lambda route: route.fulfill(status=404, body=''))
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    with page.expect_response(BACKDROP) as matte:
        open_game(page, base)
    assert matte.value.status == 404
    wait_renderer(page, '3d')
    expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES))
    assert not errors, errors
    context.close()
    print('WebGL2 creation, library load, and missing backdrop fallbacks passed.', flush=True)


def motion(browser, base, errors):
    class BrowserWith3D:
        def new_page(self):
            context = browser.new_context(viewport={'width': 620, 'height': 750})
            configure(context)
            context.add_init_script("""localStorage.setItem('elementalArenaGraphics',
                JSON.stringify({mode: '3d', quality: 'auto', reduced: true, shake: false}));""")
            return context.new_page()

    page = motion_page(BrowserWith3D(), base, errors)
    wait_renderer(page, '3d')
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#start').click()
    wait_game(page, "state === 'play' && game.enemies.length > 0")
    page.set_viewport_size({'width': 844, 'height': 390})
    if page.locator('#motionPanel').is_visible():
        page.locator('#motionCollapse').click()
    page.evaluate('window.scrollTo(0, 0)')
    check_landscape_layout(page)
    page.set_viewport_size({'width': 620, 'height': 750})
    page.wait_for_timeout(650)
    set_pose(page, 'step-left')
    wait_game(page, 'game.lane === 0')
    set_pose(page, 'neutral')
    wait_game(page, 'game.lane === 1')
    page.wait_for_timeout(250)  # Finish the neutral dwell before the cast sample.
    set_pose(page, 'cast')
    wait_game(page, 'game.charge > 0')
    # Release the cast and let tracking rearm if the first impact stalls software WebGL.
    set_pose(page, 'neutral')
    page.wait_for_timeout(550)
    set_pose(page, 'block')
    wait_game(page, 'game.block')
    set_pose(page, None)
    wait_game(page, "state === 'paused' && !game.block")
    set_pose(page, 'neutral')
    expect(page.locator('#motionStatus')).to_contain_text('Player found')
    page.wait_for_timeout(650)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'play'")
    page.evaluate("""() => {
      const {game} = inspectGame();
      game.blend = 'steam';
      game.enemies.push({lane: 1, x: 480, y: 150, hp: 300, max: 300, type: 'caster',
        wind: 0, timer: 90, targets: [], slow: 0, burn: 0, flash: 0});
    }""")
    set_pose(page, 'neutral')
    page.wait_for_timeout(650)
    set_pose(page, 'confirm')
    wait_game(page, 'game.blendCooldown > 0')
    set_pose(page, 'neutral')
    page.evaluate("""() => {
      const {game} = inspectGame();
      Object.assign(game, {wave: 15, bossWave: true, spirits: 30, spawnLeft: 0,
        breakTimer: .001, enemies: [], shots: []});
    }""")
    expect(page.locator('#upgrade')).to_be_visible()
    page.wait_for_timeout(650)
    set_pose(page, 'right')
    expect(page.locator('[data-buddy=cinderfox]')).to_have_class('motion-selected', timeout=12000)
    set_pose(page, 'neutral')
    page.wait_for_timeout(650)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'upgrade' && game.buddy === 'cinderfox'")
    expect(page.locator('[data-upgrade=buddy]')).to_have_class(re.compile(r'\bmotion-selected\b'))
    set_pose(page, 'neutral')
    page.wait_for_timeout(650)
    set_pose(page, 'confirm')
    wait_game(page, "state === 'upgrade' && game.buddyLevel === 2 && game.spirits === 0")
    wait_renderer(page, '3d')
    page.context.close()
    print('Synthetic calibration, step-to-dodge, casting, shielding, tracking recovery, and buddy selection and upgrade passed in 3D.', flush=True)


def blends(browser, base, errors):
    context = browser.new_context(viewport={'width':1080,'height':720})
    configure(context)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    open_game(page, base)
    wait_renderer(page, '3d')
    inspect(page)
    for blend_id in ('steam', 'magma', 'plasma', 'glacier', 'tempest', 'quake'):
        page.evaluate("""async id => {
          const {playerActions, getGameState} = await import('/src/game.js');
          const {BLENDS} = await import('/src/blends.js');
          playerActions.select(BLENDS[id].elements[0]);
          playerActions.start();
          const {game} = getGameState();
          const enemies = [0,1,2].map(lane => ({lane, x: 300 + lane * 180, y: 150, hp: 500,
            max: 500, type: 'caster', wind: 0, timer: 90, targets: [], slow: 0, burn: 0, flash: 0}));
          Object.assign(game, {wave: 11, blend: id, blendUnlocked: true, spawnLeft: 0, enemies, waveText: 0});
        }""", blend_id)
        wait_presented(page)
        expect(page.locator('#blend')).to_be_enabled()
        page.keyboard.press('e')
        wait_game(page, 'game.blendCooldown > 0 && game.specialFx > 0')
        wait_game(page, 'game.specialFx < .85 && game.specialFx > 0')
        wait_renderer(page, '3d')
        save(page, f'blend-{blend_id}')
    context.close()
    print('All six hybrid spells rendered in 3D.', flush=True)


def spirit_buddies(browser, base, errors):
    context = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1)
    configure(context)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    open_game(page, base)
    wait_renderer(page, '3d')
    inspect(page)
    for id in ('cinderfox', 'moonjelly', 'thornback'):
        page.evaluate("""async id => {
          const {playerActions, getGameState} = await import('/src/game.js');
          const {BUDDIES, chooseBuddy} = await import('/src/buddies.js');
          const {buddyAttack} = await import('/src/presentation.js');
          window.inspectAttack = buddyAttack;
          playerActions.select(BUDDIES[id].element);
          playerActions.start();
          const {game} = getGameState();
          const enemies = [0,1,2].map(lane => ({lane, x: 300 + lane * 180, y: 150, hp: 300,
            max: 300, type: 'caster', wind: 0, timer: 90, targets: [], slow: 0, burn: 0, flash: 0}));
          Object.assign(game, {wave: 16, buddyUnlocked: true, spawnLeft: 0, enemies, waveText: 0});
          chooseBuddy(game, id);
          game.buddyTimer = .26;
        }""", id)
        wait_game(page, f"window.inspectAttack(game)?.id === '{id}'")
        wait_game(page, "game.time >= window.inspectAttack(game).time + .22")
        expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES))
        wait_renderer(page, '3d')
        save(page, f'buddy-{id}')
    page.locator('.graphics summary').click()
    page.locator('#rendererChoice').select_option('2d')
    wait_renderer(page, '2d')
    wait_game(page, "game.buddy === 'thornback'")
    page.locator('#rendererChoice').select_option('3d')
    wait_renderer(page, '3d')
    wait_game(page, "game.buddy === 'thornback'")
    expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES))
    context.close()
    print('All three spirit buddy attacks rendered in 3D, with the choice preserved through renderer switches.', flush=True)


def boss_battle(browser, base, errors):
    context = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True)
    configure(context)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    open_game(page, base)
    wait_renderer(page, '3d')
    inspect(page)
    save(page, 'main-menu')
    page.locator('#bossMode').tap()
    expect(page.locator('#shopBalance')).to_have_text('150 Spirits')
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    save(page, 'boss-build')
    page.set_viewport_size({'width': 844, 'height': 390})
    page.locator('#leaveShop').tap()
    wait_game(page, "state === 'play' && game.enemies[0]?.type === 'colossus'")
    check_landscape_layout(page)
    for phase, move in [(1, 'cleave'), (2, 'eruption'), (3, 'void')]:
        page.evaluate("""phase => {
          const {game} = inspectGame(), boss = game.enemies[0];
          boss.hp = boss.max * [1, .66, .33][phase - 1];
          Object.assign(boss, {timer: .025, wind: 0, sequence: 0});
          game.shots = [];
          game.hp = game.maxHp;
        }""", phase)
        if phase > 1:
            expect(page.locator('#bossCinematic')).to_be_visible()
            wait_game(page, 'game.bossAwakening?.elapsed >= 2')
            expect(page.locator('[data-action=cast]')).to_be_disabled()
            wait_game(page, 'game.bossAwakening?.elapsed > game.bossAwakening?.duration * .56')
            save(page, f'boss-transformation-{phase}')
            wait_game(page, '!game.bossAwakening')
        expect(page.locator('#bossPhase')).to_contain_text(f'Phase {phase}')
        wait_game(page, f"game.shots.some(s => s.move === '{move}' && s.life >= .31)")
        wait_renderer(page, '3d')
        expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES + phase - 1))
        save(page, f'boss-{move}')
    page.locator('.graphics summary').click()
    page.locator('#reduceVisualMotion').check()
    page.locator('#rendererChoice').select_option('2d')
    wait_renderer(page, '2d')
    wait_game(page, "game.enemies.length === 1 && game.mode === 'boss'")
    page.locator('#rendererChoice').select_option('3d')
    wait_renderer(page, '3d')
    page.locator('.graphics summary').click()
    page.set_viewport_size({'width': 390, 'height': 844})
    page.evaluate("""() => {
      const {game} = inspectGame();
      Object.assign(game.enemies[0], {hp: 330, phase: 2});
    }""")
    expect(page.locator('#bossCinematic')).to_be_visible()
    expect(page.locator('#bossTransformName')).to_have_text('Void Incarnate')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    wait_game(page, 'game.bossAwakening?.elapsed > game.bossAwakening?.duration * .56')
    save(page, 'boss-reduced-portrait')
    wait_game(page, '!game.bossAwakening')
    expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES + 2))
    page.evaluate('() => { inspectGame().game.hp = 0; }')
    wait_game(page, "state === 'end'")
    page.locator('#retry').tap()
    wait_game(page, 'game.enemies[0].phase === 1 && !game.bossAwakening')
    expect(page.locator('#arena3d')).to_have_attribute('data-textures', str(BASE_TEXTURES + 2))
    save(page, 'boss-portrait-rematch')
    context.close()
    print('Boss awakenings, new attacks, reduced motion, mobile layout and renderer switching passed.', flush=True)


def main():
    with serve() as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        errors = []
        if os.environ.get('ARENA_MOTION_ONLY'):
            motion(browser, base, errors)
        elif os.environ.get('ARENA_CAPTURE_ONLY'):
            enemy_health(browser, base, errors)
            combat(browser, base, errors)
            blends(browser, base, errors)
            spirit_buddies(browser, base, errors)
            boss_battle(browser, base, errors)
        else:
            failures(browser, base)
            ambience_pacing(browser, base)
            enemy_health(browser, base, errors)
            combat(browser, base, errors)
            blends(browser, base, errors)
            spirit_buddies(browser, base, errors)
            boss_battle(browser, base, errors)
            motion(browser, base, errors)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
