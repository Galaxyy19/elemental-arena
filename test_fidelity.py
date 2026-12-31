"""SwiftShader regression for the optional GPU monitor, graphics toggles and pooled rigs."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_lighting import GL_ARGS, context, data, serve_dir
from test_lighting_visuals import WAVES_FIXTURE


def verify(browser, base):
    with context(browser, 'high', (640, 360)) as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        def check_console(message):
            if message.type == 'error' or (message.type == 'warning' and
                    ('shader' in message.text.lower() or 'WEBGL_lose_context' in message.text)):
                errors.append(message.text)

        page.on('console', check_console)
        page.goto(base)
        page.evaluate("""async () => {
          document.querySelector('#skipOpening').click();
          window.G = await import('/src/game.js');
          window.P = await import('/src/presentation.js');
        }""")
        for _ in range(400):
            if page.evaluate("() => { __pump(2, 0); return !!document.querySelector('#arena3d').dataset.tier; }"):
                break
            page.wait_for_timeout(30)
        else:
            raise AssertionError('3D renderer did not start')

        def toggle(name):
            page.evaluate('name => document.getElementById(name).click()', name)

        def frame():
            # Refresh renderer counters without a slow half second of real-time WebGL.
            page.evaluate('__pump(1, 510, true)')
            return data(page)

        assert page.locator('#performanceOverlay').is_hidden()
        toggle('showPerformance')
        totals = []
        for cycle in range(3):
            for element in ('fire', 'water', 'earth', 'lightning'):
                page.evaluate(WAVES_FIXTURE, element)
                page.evaluate("""() => {
                  const {game} = G.getGameState();
                  game.wave = 22;
                  game.enemies[1].type = 'charger';
                  for (const e of game.enemies) e.hp = .2 * e.max;
                  G.update(.1);
                }""")
                frame()
                page.evaluate("""element => {
                  const {game} = G.getGameState();
                  G.update(1);
                  game.charge = 100;
                  game.specialLevel = 3;
                  G.playerActions.act('special');
                  if (P.specialEvent(game)?.level !== 3) throw Error('evolution missing');
                  for (const e of game.enemies) P.recordImpact(game, element, e.x, e.y);
                }""", element)
                stats = frame()
                assert 0 < int(stats['particles']) < 4000, stats
                assert int(stats['geometries']) <= 36, stats
            totals.append(tuple(stats[k] for k in ('textures', 'geometries', 'programs')))
        assert totals[1] == totals[2], totals
        print('12 starts, all four final evolutions. Textures, geometry, programs created', totals, flush=True)
        assert '1% low' in page.locator('#performanceReadout').inner_text()
        toggle('closePerformance')
        assert 'gpuMs' not in data(page)
        toggle('atmosphere')
        toggle('impactRays')
        off = frame()
        saved = page.evaluate('JSON.parse(localStorage.elementalArenaGraphics)')
        assert not saved['impactRays'] and not saved['atmosphere']
        toggle('atmosphere')
        on = frame()
        assert int(off['glowCards']) < int(on['glowCards']), (off, on)
        assert off['programs'] == on['programs']
        toggle('impactRays')
        for quality in ('low', 'medium', 'ultra', 'auto', 'high'):
            page.evaluate('''q => {
              const select = document.getElementById('graphicsQuality');
              select.value = q;
              select.dispatchEvent(new Event('change'));
            }''', quality)
            switched = frame()
            assert switched['tier'] == quality or quality == 'auto', switched
            assert switched['programs'] == on['programs'], switched
        print('All graphics presets switched with the same programs.', flush=True)
        for width, height in [(390, 844), (844, 390)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(100)
            frame()
            if folder := os.environ.get('FIDELITY_CAPTURES'):
                page.screenshot(path=Path(folder) / f'phone-{width}.png')
        toggle('showPerformance')
        frame()
        lost = page.evaluate("""() => {
          const ext = document.querySelector('#arena3d').getContext('webgl2').getExtension('WEBGL_lose_context');
          ext?.loseContext();
          // Exercise a scheduled render before the asynchronous loss event.
          if (ext) __pump(1, 510);
          return !!ext;
        }""")
        if lost:
            page.wait_for_function("document.querySelector('.stage').dataset.renderer === '2d'", polling=50)
            status = page.locator('#graphicsStatus').text_content()
            assert 'context lost' in status, status
            assert not page.locator('#arena3d').get_attribute('data-draw-calls')
            page.evaluate("""() => {
              const choice = document.querySelector('#rendererChoice');
              choice.value = '3d';
              choice.dispatchEvent(new Event('change'));
            }""")
            page.wait_for_function("document.querySelector('.stage').dataset.renderer === '3d'", polling=50)
            assert frame()['tier'] == 'high'
            print('Forced context loss and 3D retry passed.', flush=True)
        assert not errors, errors
        print('Diagnostics, atmospheric lighting, impact preference and rotation passed.', flush=True)


if __name__ == '__main__':
    with serve_dir('.') as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'), args=GL_ARGS)
        verify(browser, base)
        browser.close()
