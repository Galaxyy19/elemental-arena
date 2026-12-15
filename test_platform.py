"""Cross-platform layout, clock, and presentation smoke checks on a local game."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_3d import configure, wait_renderer
from test_motion import enter_waves, open_game, serve

VIEWPORTS = ((320, 568), (390, 844), (844, 390), (1024, 768), (1280, 720),
             (1366, 768), (1440, 900), (1920, 1080), (2560, 1440), (3440, 1440), (3840, 2160))
CAPTURE_AT = {(390, 844), (844, 390), (1366, 768), (3440, 1440), (3840, 2160)}


def screenshot(page, name):
    captures = os.environ.get('PLATFORM_CAPTURES')
    if captures:
        folder = Path(captures)
        folder.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=folder / f'{name}.jpg', type='jpeg', quality=85)


def fit(page, selectors):
    return page.evaluate("""selectors => {
      const visible = node => node.getClientRects().length && !node.closest('[hidden]');
      const overflow = Array.from(document.querySelectorAll(selectors)).filter(visible).map(node => {
        const box = node.getBoundingClientRect();
        return { node: node.id || node.textContent.trim().slice(0, 20), left: box.left, right: box.right };
      }).filter(box => box.left < -1 || box.right > innerWidth + 1);
      return { width: document.documentElement.scrollWidth, viewport: innerWidth, overflow };
    }""", selectors)


def verify_fit(page, selectors):
    result = fit(page, selectors)
    assert result['width'] <= result['viewport'] + 1 and not result['overflow'], result


def open_with(page, base, mode, quality='low', reduced=False):
    page.add_init_script(f"""localStorage.setItem('elementalArenaGraphics',
      JSON.stringify({{mode: '{mode}', quality: '{quality}', reduced: {str(reduced).lower()}}}));""")
    open_game(page, base)


def layouts(browser, base, engine):
    with browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True) as context:
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_with(page, base, '2d')
        for width, height in VIEWPORTS:
            page.set_viewport_size({'width': width, 'height': height})
            verify_fit(page, 'header button, #modeMenu button, .graphics summary')
        page.locator('#bossMode').click()
        for width, height in VIEWPORTS:
            page.set_viewport_size({'width': width, 'height': height})
            verify_fit(page, '#choices button, .shop-actions button, .shop-heading h2')
            expect(page.locator('#leaveShop')).to_be_visible()
        page.locator('#leaveShop').click()
        expect(page.locator('#bossHud')).to_be_visible()
        for width, height in VIEWPORTS:
            page.set_viewport_size({'width': width, 'height': height})
            page.evaluate('window.scrollTo(0, 0)')
            verify_fit(page, '.hud .stat, #bossHud, header button, .controls button:not([hidden])')
            if width >= 900 and width > height:
                expect(page.locator('.controls .cast')).to_be_in_viewport(ratio=1)
            if (width, height) in CAPTURE_AT:
                screenshot(page, f'{engine}-boss-{width}x{height}')
        page.locator('.graphics summary').click()
        page.locator('#showPerformance').check()
        expect(page.locator('#performanceReadout')).to_contain_text('Classic 2D')
        expect(page.locator('#performanceReadout')).to_contain_text('DPR 2')
        expect(page.locator('#performanceReadout')).to_contain_text('v0.5.2')
        page.locator('#closePerformance').click()
        expect(page.locator('#performanceOverlay')).to_be_hidden()
        if page.locator('#fullscreen').is_visible():
            page.locator('#fullscreen').click()
            page.wait_for_function('document.fullscreenElement === document.querySelector("main")')
            verify_fit(page, '.hud .stat, .controls button:not([hidden])')
            page.locator('#fullscreen').click()
            page.wait_for_function('!document.fullscreenElement')
        if engine == 'chromium':
            session = context.new_cdp_session(page)
            session.send('Emulation.setPageScaleFactor', {'pageScaleFactor': 1.25})
            assert page.evaluate('visualViewport.scale') >= 1.2
            verify_fit(page, '.hud .stat, .controls button:not([hidden])')
            session.send('Emulation.setPageScaleFactor', {'pageScaleFactor': 1})
        assert not errors, errors
    print(f'{engine}: {len(VIEWPORTS)} viewports, DPR 2, live resizing, shop, diagnostics and supported fullscreen passed.', flush=True)


def throttled_cinematics(browser, base):
    with browser.new_context(viewport={'width': 1366, 'height': 768}) as context:
        page = context.new_page()
        page.add_init_script('''window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 100);
            window.cancelAnimationFrame = clearTimeout;''')
        open_with(page, base, '2d')
        page.locator('#bossMode').click()
        page.locator('#leaveShop').click()
        page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
        times = []
        for threshold in (.66, .33):
            result = page.evaluate("""async threshold => {
              const {game} = inspectGame();
              game.enemies[0].hp = game.enemies[0].max * threshold;
              const start = performance.now();
              while (!game.bossAwakening && performance.now() - start < 15000) {
                await new Promise(r => setTimeout(r, 15));
              }
              if (!game.bossAwakening) throw new Error('Transformation did not start');
              while (game.bossAwakening && performance.now() - start < 15000) {
                await new Promise(r => setTimeout(r, 15));
              }
              if (game.bossAwakening) throw new Error('Transformation did not finish');
              return performance.now() - start;
            }""", threshold)
            times.append(round(result))
        assert 3800 < times[0] < 5400 and 4150 < times[1] < 5700, times

        page.evaluate("""() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
          document.dispatchEvent(new Event('visibilitychange'));
        }""")
        prior = page.evaluate('inspectGame().game.time')
        page.wait_for_timeout(350)
        assert page.evaluate('inspectGame().game.time') == prior
        page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
        assert page.evaluate("inspectGame().state") == 'paused'
        page.locator('#pause').click()
        page.wait_for_function(f'inspectGame().game.time > {prior}')
    print(f'Chromium: both boss cinematics at 10 Hz elapsed {times} ms. Hidden-tab pause and resume passed.', flush=True)


def three_layouts(browser, base):
    record = os.environ.get('PLATFORM_RECORD')
    options = {'record_video_dir': record, 'record_video_size': {'width': 960, 'height': 540}} if record else {}
    with browser.new_context(viewport={'width': 1366, 'height': 768}, device_scale_factor=1, **options) as context:
        configure(context)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_with(page, base, '3d')
        wait_renderer(page, '3d')
        page.locator('#bossMode').click()
        page.locator('#leaveShop').click()
        page.evaluate("async () => { window.inspectGame = (await import('/src/game.js')).getGameState; }")
        page.evaluate('inspectGame().game.enemies[0].hp = inspectGame().game.enemies[0].max * .66')
        expect(page.locator('#arena3d')).to_have_attribute('data-camera', 'awakening')
        if record or os.environ.get('PLATFORM_CAPTURES'):
            page.wait_for_function('inspectGame().game.bossAwakening?.elapsed > 1.2')
            screenshot(page, 'chromium-3d-awakening-active')
        page.locator('#pause').click()
        elapsed = page.evaluate('inspectGame().game.bossAwakening.elapsed')
        for width, height in VIEWPORTS:
            page.set_viewport_size({'width': width, 'height': height})
            verify_fit(page, '.hud .stat, header button, #versusBack')
            expect(page.locator('#arena3d')).to_have_attribute('data-camera', 'awakening')
            page.wait_for_function("""() => {
              const canvas = document.querySelector('#arena3d');
              return Math.abs(canvas.width / canvas.height - canvas.clientWidth / canvas.clientHeight) < .035;
            }""")
            if (width, height) in CAPTURE_AT:
                screenshot(page, f'chromium-3d-cinematic-{width}x{height}')
        assert page.evaluate('inspectGame().game.bossAwakening.elapsed') == elapsed
        page.set_viewport_size({'width': 1366, 'height': 768})
        page.locator('.graphics summary').click()
        page.locator('#reduceVisualMotion').check()
        expect(page.locator('#arena3d')).to_have_attribute('data-camera', 'awakening-steady')
        page.locator('#reduceVisualMotion').uncheck()
        expect(page.locator('#arena3d')).to_have_attribute('data-camera', 'awakening')
        page.locator('#graphicsQuality').select_option('ultra')
        expect(page.locator('#arena3d')).to_have_attribute('data-tier', 'ultra')
        assert page.evaluate("JSON.parse(localStorage.elementalArenaGraphics).quality === 'ultra'")
        page.set_viewport_size({'width': 844, 'height': 390})
        page.wait_for_function("document.querySelector('#arena3d').clientWidth < 850")
        session = context.new_cdp_session(page)
        session.send('Emulation.setDeviceMetricsOverride', {
            'width': 844, 'height': 390, 'deviceScaleFactor': 2, 'mobile': False
        })
        page.wait_for_function("""() => {
          const canvas = document.querySelector('#arena3d');
          return devicePixelRatio === 2 && canvas.width > canvas.clientWidth * 1.75;
        }""")
        session.send('Emulation.clearDeviceMetricsOverride')
        page.set_viewport_size({'width': 1366, 'height': 768})
        page.locator('#graphicsQuality').select_option('low')
        expect(page.locator('#arena3d')).to_have_attribute('data-tier', 'low')
        page.locator('.graphics summary').click()
        page.locator('#pause').click()
        expect(page.locator('#arena3d')).to_have_attribute('data-camera', 'combat', timeout=14000)
        assert not errors, errors
    print('Chromium 3D: real WebGL resized at all target viewports during a paused cinematic. Resume and quality changes passed.', flush=True)



def stress_combat(browser, base):
    with browser.new_context(viewport={'width': 1024, 'height': 768}) as context:
        page = context.new_page()
        open_with(page, base, '2d')
        enter_waves(page)
        heap = context.new_cdp_session(page)
        heap.send('HeapProfiler.collectGarbage')
        before = heap.send('Runtime.getHeapUsage')['usedSize']
        result = page.evaluate("""async () => {
          const { advanceCombat, getGameState, playerActions } = await import('/src/game.js');
          const random = Math.random;
          let seed = 7291;
          Math.random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 2 ** 32;
          };
          const elements = ['fire', 'water', 'earth', 'lightning'];
          const peaks = { enemies: 0, shots: 0, fx: 0, texts: 0 };
          let matches = 1, shopVisits = 0, bestWave = 1;
          try {
            playerActions.start();
            for (let i = 0; i < 7200; i++) {
              const { state } = getGameState();
              if (state === 'upgrade') {
                document.getElementById('leaveShop').click();
                shopVisits++;
              } else if (state === 'end') {
                playerActions.select(elements[matches % elements.length]);
                playerActions.retry();
                matches++;
              }
              playerActions.blockOff('stress');
              playerActions.act(i % 8 === 0 ? 'left' : i % 8 === 4 ? 'right' : 'cast');
              if (i % 3 === 0) playerActions.act('special');
              if (i % 7 === 0) playerActions.blockOn('stress');
              advanceCombat(.25);
              const { game } = getGameState();
              bestWave = Math.max(bestWave, game.wave);
              for (const key of Object.keys(peaks)) peaks[key] = Math.max(peaks[key], game[key].length);
            }
          } finally {
            playerActions.blockOff('stress');
            Math.random = random;
          }
          return { simulatedSeconds: 1800, matches, shopVisits, bestWave, peaks };
        }""")
        assert result['matches'] > 1 and result['shopVisits'] > 0 and result['bestWave'] > 2, result
        assert result['peaks']['enemies'] <= 3 and result['peaks']['shots'] <= 24, result
        assert result['peaks']['fx'] < 350 and result['peaks']['texts'] < 40, result
        heap.send('HeapProfiler.collectGarbage')
        after = heap.send('Runtime.getHeapUsage')['usedSize']
        result['collectedHeapMiB'] = [round(size / 1048576, 2) for size in (before, after)]
        print(f'Chromium: accelerated combat stress {result}.', flush=True)


def main():
    engine = os.environ.get('PLAYWRIGHT_ENGINE', 'chromium')
    options = {}
    if engine == 'chromium':
        options = {'executable_path': os.environ.get('CHROMIUM_EXECUTABLE'),
                   'args': ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']}
    with serve() as base, sync_playwright() as p:
        browser = getattr(p, engine).launch(**options)
        layouts(browser, base, engine)
        if engine == 'chromium' and not os.environ.get('PLATFORM_LAYOUT_ONLY'):
            throttled_cinematics(browser, base)
            three_layouts(browser, base)
            stress_combat(browser, base)
        browser.close()


if __name__ == '__main__':
    main()
