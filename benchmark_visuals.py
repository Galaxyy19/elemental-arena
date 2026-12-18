"""Short, fixed-cost software WebGL comparison for the visual polish pass.

    python benchmark_visuals.py /path/to/checkout /tmp/captures

Use the same Chromium executable and local Three.js module for both checkouts.
Each line of stdout is a JSON object. Frame costs include a synchronous pixel read.
"""

import argparse
import json
import os
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright

from test_lighting import GL_ARGS, context, pump, serve_dir
from test_lighting_visuals import WAVES_FIXTURE


def measure(page, directory, name):
    pump(page, 3, True)
    times = pump(page, 16, True)
    stats = page.evaluate("""() => ({...document.querySelector('#arena3d').dataset,
        heap: performance.memory?.usedJSHeapSize})""")
    print(json.dumps(dict(scene=name, ms=times, median=median(times), stats=stats)), flush=True)
    page.screenshot(path=directory / f'{name}.png', animations='disabled')


def benchmark(browser, base, directory):
    directory.mkdir(parents=True, exist_ok=True)
    with context(browser, 'low', (640, 360)) as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base)
        page.evaluate('window.__pump(2)')
        page.evaluate('document.fonts.ready')
        print(json.dumps(dict(browser=browser.version, load=page.evaluate(
            'performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd'))))
        duration = page.evaluate('parseFloat(document.querySelector("#opening").style.getPropertyValue("--opening-duration"))')
        for fraction in (.29, .43, .81):
            ms = int(fraction * duration)
            page.evaluate('t => document.getAnimations().forEach(a => { a.pause(); a.currentTime = t; })', ms)
            page.screenshot(path=directory / f'opening{ms}.png')
        page.evaluate("document.querySelector('#skipOpening').click()")
        for _ in range(300):
            if page.evaluate('() => { __pump(2, 0); return !!document.querySelector("#arena3d").dataset.tier; }'):
                break
            page.wait_for_timeout(25)
        else:
            raise AssertionError('WebGL did not initialize')
        page.evaluate("async () => { window.G = await import('/src/game.js'); window.P = await import('/src/presentation.js'); }")
        page.evaluate(WAVES_FIXTURE, 'fire')
        measure(page, directory, 'normal')
        page.evaluate("""() => {
          const {game} = G.getGameState();
          Object.assign(game, {wave: 22, time: game.time + 2, buddy: 'moonjelly', buddyTimer: 0, buddyLevel: 3, blend: 'magma'});
          G.playerActions.act('blend');
          if (!P.specialEvent(game)?.blend) throw Error('blend missing');
        }""")
        measure(page, directory, 'late')
        page.evaluate("""() => {
          const {game} = G.getGameState();
          game.enemies = [{...game.enemies[1], type: 'guardian'}];
          Object.assign(game, {wave: 25, bossWave: true, charge: 100, specialLevel: 3});
          G.playerActions.act('special');
          if (P.specialEvent(game)?.level !== 3) throw Error('special missing');
        }""")
        measure(page, directory, 'guardian')
        page.evaluate("""() => {
          const {game} = G.getGameState();
          game.time += 2;
          game.enemies[0].wind = .5;
        }""")
        measure(page, directory, 'guardian2')
        assert not errors, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with serve_dir(args.checkout) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None, args=GL_ARGS)
        benchmark(browser, url, args.output)
        browser.close()
