"""Cinematic HUD checks (Chromium): the boss bar and transformation title cards, the HUD stepping
aside and coming back around a transformation, contextual meters, Combat tips, reduced motion,
the mirrored Versus HUD, and placement from a 320 px phone to a 4K television.

    npm run test:hud

Pages use the seeded, hand-stepped frames from test_lighting, so game time only moves when a
check steps it. CSS transitions still run on wall time; `settle` waits for them."""
import json
import os

from playwright.sync_api import expect, sync_playwright

import test_lighting as L
from test_motion import serve

PHONES = ((320, 568), (375, 667), (390, 844), (844, 390), (932, 430))
SCREENS = ((1024, 768), (1366, 768), (1920, 1080), (2560, 1080), (3440, 1440), (3840, 2160))

RECTS = """() => {
  const box = node => { const r = node.getBoundingClientRect(); return {left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height}; };
  const shown = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
  const q = selector => document.querySelector(selector);
  return {
    vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth,
    stage: box(q('.stage')), canvas: box(q('#arena3d')), boss: shown(q('#bossHud')) ? box(q('#bossHud')) : null,
    title: shown(q('#bossCinematic')) ? box(q('#bossTransformName')) : null,
    titleSize: parseFloat(getComputedStyle(q('#bossTransformName')).fontSize),
    buttons: [...document.querySelectorAll('.controls button:not([hidden])')].filter(shown).map(box),
    stats: [...document.querySelectorAll('.hud > .stat')].filter(shown).map(box),
  };
}"""


def context(browser, size, renderer='3d', quality='low', prefs=None, touch=False):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1,
                              has_touch=touch, is_mobile=touch)
    ctx.add_init_script(L.INIT)
    settings = {'mode': renderer, 'quality': quality, **(prefs or {})}
    # Seed the settings once, so a reload keeps whatever the page saved.
    ctx.add_init_script(f"if (!sessionStorage.seeded) {{ sessionStorage.seeded = 1; localStorage.setItem('elementalArenaGraphics', {json.dumps(json.dumps(settings))}); }}")
    three = os.environ.get('THREE_MODULE_PATH')
    if three:
        ctx.route('https://unpkg.com/**', lambda route: route.fulfill(
            path=three, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'}))
    return ctx


def open_page(ctx, base, renderer='3d'):
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    if renderer == '3d':
        L.open_game(page, base)
    else:
        page.goto(base)
        page.locator('#skipOpening').click()
        L.pump(page, 4)
        page.evaluate("async () => { window.G = await import('/src/game.js'); }")
    return page, errors


def settle(page, ms=700):
    """Start pending transitions (the frame loop is stepped by hand) and let them finish."""
    flush = "() => document.getAnimations().length + getComputedStyle(document.querySelector('.game-screen')).opacity"
    # Hand-stepping can leave meaningful GPU work queued before the
    # compositor starts the CSS clock. Drain submitted draws first, as in
    # the benchmark. Neither the game clock nor transition time is advanced.
    page.evaluate("""() => {
      const canvas = document.querySelector('.stage[data-renderer="3d"] #arena3d');
      const gl = canvas?.getContext('webgl2');
      if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }""")
    page.evaluate(flush)
    page.wait_for_function("""document.getAnimations().every(a =>
        !(a instanceof CSSTransition) || !a.pending)""", polling=50, timeout=5000)
    page.wait_for_timeout(ms)
    page.evaluate(flush)


def css(page, selector, prop, pseudo=None):
    return page.evaluate('([s, p, e]) => getComputedStyle(document.querySelector(s), e).getPropertyValue(p)',
                         [selector, prop, pseudo])


def keep_alive(page):
    page.evaluate("() => { const {game} = G.getGameState(); game.hp = game.maxHp; }")


def start_boss(page):
    page.locator('#bossMode').click()
    page.locator('#leaveShop').click()
    L.pump(page, 45)  # past the opening name card; the boss bar rises in after it
    keep_alive(page)


def awaken(page, share):
    page.evaluate(f"() => {{ G.getGameState().game.enemies[0].hp = G.getGameState().game.enemies[0].max * {share}; }}")
    for _ in range(80):
        page.evaluate("() => G.playerActions.act('cast')")
        keep_alive(page)
        L.pump(page, 3)
        if page.evaluate('Boolean(G.getGameState().game.bossAwakening)'):
            return
    raise AssertionError('awakening did not start')


def beat(page):
    return page.evaluate("document.querySelector('#bossCinematic').dataset.beat")


def step_until(page, condition, limit=400):
    for _ in range(limit):
        if page.evaluate(condition):
            return
        keep_alive(page)
        L.pump(page, 2)
    raise AssertionError(f'never reached: {condition}')


def boss_cinematics(browser, base):
    """Compact boss bar, a name-only title card in the letterbox, the HUD stepping aside and
    every control coming back when the transformation ends."""
    with context(browser, (1366, 768)) as ctx:
        page, errors = open_page(ctx, base)
        start_boss(page)
        screen = page.locator('.game-screen')
        expect(screen).to_have_attribute('data-mode', 'boss')
        expect(page.locator('#bossName')).to_have_text('Rift Colossus')
        expect(page.locator('#bossPhase')).to_have_text('Phase 1 of 3')
        # Only vitality and special stay in the meters during the duel; no status line.
        assert page.evaluate("[...document.querySelectorAll('.hud > *')].filter(n => n.getClientRects().length).length") == 2
        expect(page.locator('.runbar')).to_be_hidden()
        # Attack callouts: no paragraph under the bar, but screen readers still hear them.
        step_until(page, "G.getGameState().game.enemies[0].wind > 0")
        L.pump(page, 2)
        expect(page.locator('#bossWarning')).not_to_be_empty()
        expect(page.locator('#bossWarning')).to_be_hidden()
        expect(page.locator('.hint')).to_be_hidden()
        rects = page.evaluate(RECTS)
        boss, stage = rects['boss'], rects['stage']
        assert boss['height'] <= 40 and boss['top'] - stage['top'] <= 30, ('compact boss bar', boss)

        awaken(page, .6)
        expect(screen).to_have_attribute('data-cinematic', '')
        expect(page.locator('#bossHud')).to_be_hidden()
        expect(page.locator('#bossCinematic')).to_have_text('Obsidian Ascendant')
        assert beat(page) == 'gather', 'the name waits for the reveal'
        settle(page, 1100)
        for selector in ('.hud', '.controls'):
            assert css(page, selector, 'visibility') == 'hidden', selector
            assert float(css(page, selector, 'opacity')) == 0, selector
        expect(page.locator('#pause')).to_be_visible()
        expect(page.locator('#pause')).to_be_enabled()
        assert css(page, '#cinemaBars', 'transform', '::after') == 'matrix(1, 0, 0, 1, 0, 0)'
        step_until(page, "document.querySelector('#bossCinematic').dataset.beat === 'title'")
        settle(page, 1300)
        assert float(css(page, '#bossTransformName', 'opacity')) == 1
        rects = page.evaluate(RECTS)
        title, stage = rects['title'], rects['stage']
        assert title['bottom'] <= stage['bottom'] and title['top'] >= stage['bottom'] - stage['height'] * .12, (
            'title sits in the lower letterbox, clear of the Colossus', title, stage)
        step_until(page, "document.querySelector('#bossCinematic').dataset.beat === 'out'")
        step_until(page, '!G.getGameState().game.bossAwakening')
        L.pump(page, 2)
        expect(screen).not_to_have_attribute('data-cinematic', '')
        settle(page)
        for selector in ('.hud', '.controls'):
            assert css(page, selector, 'visibility') == 'visible', selector
            assert float(css(page, selector, 'opacity')) == 1, selector
        expect(page.locator('[data-action=cast]')).to_be_enabled()
        expect(page.locator('#bossName')).to_have_text('Obsidian Ascendant')
        expect(page.locator('#bossHud')).to_have_attribute('data-phase', '2')
        # The passed threshold fades; the one ahead stays bright.
        assert float(css(page, '.boss-bar-tick[data-phase="2"]', 'opacity')) < .5
        assert float(css(page, '.boss-bar-tick[data-phase="3"]', 'opacity')) == 1

        # Pausing mid-transformation brings the HUD back for the pause card; resuming resumes the cinematic.
        awaken(page, .3)
        expect(page.locator('#bossCinematic')).to_have_text('Void Incarnate')
        page.locator('#pause').click()
        L.pump(page, 2)
        expect(screen).to_have_attribute('data-scene', 'paused')
        expect(screen).not_to_have_attribute('data-cinematic', '')
        page.locator('#pause').click()
        L.pump(page, 2)
        expect(screen).to_have_attribute('data-cinematic', '')
        step_until(page, '!G.getGameState().game.bossAwakening')
        L.pump(page, 2)
        settle(page)
        assert css(page, '.controls', 'visibility') == 'visible'
        expect(page.locator('[data-action=cast]')).to_be_enabled()
        expect(page.locator('#bossName')).to_have_text('Void Incarnate')
        assert not errors, errors
    print('Chromium: boss bar, name-only title cards, HUD fade and restore, pause mid-transformation passed.', flush=True)


def responsive(browser, base):
    """Phones to televisions: nothing spills off screen, the boss bar stays compact and clear of
    the buttons, touch targets stay 44 px, and the title card fits its letterbox."""
    for sizes, touch in ((PHONES, True), (SCREENS, False)):
        with context(browser, sizes[0], touch=touch) as ctx:
            page, errors = open_page(ctx, base)
            start_boss(page)
            for size in sizes:
                page.set_viewport_size({'width': size[0], 'height': size[1]})
                page.evaluate('window.scrollTo(0, 0)')
                L.pump(page, 3)
                keep_alive(page)
                settle(page, 150)
                r = page.evaluate(RECTS)
                stage, boss = r['stage'], r['boss']
                assert r['scrollW'] <= r['vw'] + 1, ('horizontal overflow', size, r['scrollW'])
                assert boss and boss['left'] >= stage['left'] and boss['right'] <= stage['right'], ('boss bar in stage', size, boss)
                assert boss['top'] >= stage['top'] and boss['bottom'] <= stage['top'] + max(60, stage['height'] * .14), ('boss bar compact', size, boss)
                for button in r['buttons']:
                    assert button['width'] >= 43.5 and button['height'] >= 43.5, ('touch target', size, button)
                    overlap = not (button['right'] <= boss['left'] or button['left'] >= boss['right']
                                   or button['bottom'] <= boss['top'] or button['top'] >= boss['bottom'])
                    assert not overlap, ('boss bar clear of buttons', size, button, boss)
                    assert button['bottom'] <= r['vh'] + 1, ('buttons on screen without scrolling', size, button)
                for stat in r['stats']:
                    assert stat['left'] >= -1 and stat['right'] <= r['vw'] + 1, ('meters fit', size, stat)
                if size[0] < size[1]:
                    canvas = r['canvas']
                    assert canvas['height'] >= canvas['width'] * .95, ('taller 3D arena in portrait', size, canvas)
                    assert not page.locator('.controls small').first.is_visible(), 'no keyboard keys on phones'
            # One transformation per context: the card must fit the letterbox at every size.
            awaken(page, .6)
            step_until(page, "document.querySelector('#bossCinematic').dataset.beat === 'title'")
            for size in sizes:
                page.set_viewport_size({'width': size[0], 'height': size[1]})
                L.pump(page, 1)
                settle(page, 150)
                r = page.evaluate(RECTS)
                title, stage = r['title'], r['stage']
                assert title['left'] >= stage['left'] and title['right'] <= stage['right'], ('title fits', size, title)
                assert title['bottom'] <= stage['bottom'] + 1 and title['top'] >= stage['bottom'] - stage['height'] * .125, ('in letterbox', size, title, stage)
                assert r['titleSize'] >= 14, ('readable title', size, r['titleSize'])
            assert not errors, errors
    print(f'Chromium: HUD placement at {len(PHONES) + len(SCREENS)} viewports, touch targets and title cards passed.', flush=True)


def waves_and_tips(browser, base):
    """Waves meters, button fills, and Combat tips as an opt-in setting that persists."""
    with context(browser, (1366, 768), renderer='2d') as ctx:
        page, errors = open_page(ctx, base, '2d')
        page.locator('#wavesMode').click()
        page.locator('#start').click()
        L.pump(page, 6)
        screen = page.locator('.game-screen')
        expect(screen).to_have_attribute('data-scene', 'play')
        expect(page.locator('#waveLeft')).to_have_text(f"{page.evaluate('(() => { const {game} = G.getGameState(); return game.spawnLeft + game.enemies.length; })()')} left")
        expect(page.locator('.runbar')).to_be_hidden()
        expect(page.locator('main > .details')).to_be_hidden()
        expect(page.locator('.hint')).to_be_hidden()
        expect(page.locator('#waveBannerDetail')).to_be_hidden()
        page.evaluate("() => { const {game} = G.getGameState(); game.charge = 50; game.shield = 100; game.shieldLock = 0; }")
        L.pump(page, 1)
        expect(page.locator('#special')).to_have_attribute('data-fill', '0.50')
        expect(page.locator('#special small')).to_have_text('Q')
        page.evaluate("() => { const {game} = G.getGameState(); game.charge = 100; game.shieldLock = 1; }")
        L.pump(page, 1)
        expect(page.locator('#special')).to_have_attribute('data-ready', '')
        expect(page.locator('#block')).to_have_attribute('data-locked', '')
        expect(page.locator('#block small')).to_have_text('Recovering')

        page.locator('.graphics summary').click()
        expect(page.locator('#combatHints')).not_to_be_checked()
        page.locator('#combatHints').check()
        page.locator('.graphics summary').click()
        expect(screen).to_have_attribute('data-hints', '')
        page.evaluate("() => { G.getGameState().game.waveText = 2; }")
        L.pump(page, 1)
        expect(page.locator('.hint')).to_be_visible()
        expect(page.locator('#waveBannerDetail')).to_be_visible()
        stage = page.locator('.stage').bounding_box()
        hint = page.locator('.hint').bounding_box()
        assert stage['y'] <= hint['y'] <= stage['y'] + stage['height'] * .25, ('tips caption at the top of the arena', hint, stage)
        assert json.loads(page.evaluate("localStorage.getItem('elementalArenaGraphics')"))['hints'] is True
        page.reload()
        page.locator('#skipOpening').click()
        L.pump(page, 4)
        expect(page.locator('#combatHints')).to_be_checked()
        expect(screen).to_have_attribute('data-hints', '')
        assert not errors, errors
    print('Chromium: contextual Waves meters, button fills and persistent Combat tips passed.', flush=True)


def reduced_and_versus(browser, base):
    """Reduced motion keeps the cinematic still; Versus mirrors Player 2's meters."""
    with context(browser, (1366, 768), renderer='2d', prefs={'reduced': True}) as ctx:
        page, errors = open_page(ctx, base, '2d')
        start_boss(page)
        awaken(page, .6)
        assert css(page, '#bossTransformName', 'transform') == 'none'
        assert css(page, '#cinemaBars', 'transition-duration', '::before') == '0s'
        assert css(page, '.controls', 'transition-duration') == '0s'
        expect(page.locator('.boss-hud')).to_be_hidden()
        page.reload()
        page.locator('#skipOpening').click()
        L.pump(page, 4)
        page.locator('#versusMode').click()
        L.pump(page, 4)
        page.locator('[aria-label="Player 1 ready"]').click()
        page.locator('[aria-label="Player 2 ready"]').click()
        L.pump(page, 110)
        expect(page.locator('.game-screen')).to_have_attribute('data-mode', 'versus')
        assert css(page, '#versusPlayer2 .versus-meter', 'direction') == 'rtl'
        assert css(page, '#versusPlayer1 .versus-meter', 'direction') == 'ltr'
        for size in ((390, 844), (844, 390), (1366, 768)):
            page.set_viewport_size({'width': size[0], 'height': size[1]})
            L.pump(page, 1)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), size
            for card in ('#versusPlayer1', '#versusPlayer2'):
                box = page.locator(card).bounding_box()
                assert box['x'] >= 0 and box['x'] + box['width'] <= size[0] + 1, (card, size, box)
        assert not errors, errors
    print('Chromium: reduced-motion cinematic and mirrored Versus HUD passed.', flush=True)


def main():
    with serve() as base, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None, args=L.GL_ARGS)
        for check in (boss_cinematics, waves_and_tips, reduced_and_versus, responsive):
            check(browser, base)
        browser.close()
    print('HUD checks passed. Software WebGL; see docs/interface.md for device checks.', flush=True)


if __name__ == '__main__':
    main()
