"""Exercise the full three-lane field, saturated effects, power-ups and boss forms.
Run against either checkout. Use --capture for images separately from timing.
"""
import argparse
import base64
import json
import os
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright

from test_lighting import GL_ARGS, context, data, pump, serve_dir
from test_lighting_visuals import PRESERVE_BUFFER, WAVES_FIXTURE


def report(page, args, name, costs, checkout):
    # The canvas reports counters twice per second. Short capture runs
    # intentionally use fewer frames, so omit potentially stale counters.
    stats = data(page) if args.frames >= 16 else None
    heap = page.evaluate("performance.memory?.usedJSHeapSize")
    print(json.dumps(dict(scene=name, checkout=checkout, median=median(costs), samples=costs, heap=heap, stats=stats)), flush=True)
    if args.capture:
        png = page.locator('#arena3d').evaluate("canvas => canvas.toDataURL().split(',')[1]")
        (args.capture / (name + '.png')).write_bytes(base64.b64decode(png))


def exercise(browser, url, args):
    with context(browser, args.quality, (args.width, round(args.width * 9 / 16))) as ctx:
        if args.capture:
            args.capture.mkdir(parents=True, exist_ok=True)
            ctx.add_init_script(PRESERVE_BUFFER)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if 'shader' in m.text.lower() and m.type in ('warning', 'error') else None)
        page.goto(url)
        page.evaluate("document.querySelector('#skipOpening').click()")
        page.evaluate("""async () => {
          window.G = await import('/src/game.js');
          window.P = await import('/src/presentation.js');
          const image = new Image(); image.src = '/assets/colosseum-dusk.webp'; await image.decode();
        }""")
        for _ in range(400):
            if page.evaluate("() => { __pump(2, 0); return !!document.querySelector('#arena3d').dataset.tier; }"):
                break
            page.wait_for_timeout(30)
        else:
            raise AssertionError('WebGL did not initialize')
        if not args.waves_only:
            page.evaluate("document.querySelector('#bossMode').click(); document.querySelector('#leaveShop').click()")
            yield 'boss', page
            for phase, share in ((2, .65), (3, .32)):
                page.evaluate("""([phase, share]) => {
                  const {game:g} = G.getGameState();
                  g.enemies[0].hp = g.enemies[0].max * share;
                  G.update(.017);
                  if (g.bossAwakening?.phase !== phase) throw Error('missing awakening');
                  g.bossAwakening.elapsed = g.bossAwakening.duration * .60;
                }""", [phase, share])
                yield f'phase-{phase}', page
                page.evaluate('G.update(G.getGameState().game.bossAwakening.duration)')
        for run in range(args.restarts):
            page.evaluate(WAVES_FIXTURE, 'fire')
            page.evaluate("""() => {
              const {game:g} = G.getGameState();
              g.wave = 24;
              Object.assign(g.enemies[1], {type:'charger', y:173});
              Object.assign(g.enemies[2], {type:'heavy', y:153, targets:[]});
              for (const e of g.enemies) Object.assign(e, {wind:0, timer:99});
            }""")
            pump(page, 1, True)
            page.evaluate("G.update(1.2)")
            yield f'roster-{run}', page
            page.evaluate("""() => {
              const {game:g} = G.getGameState();
              Object.assign(g, {buddy:'moonjelly', buddyLevel:3, buddyTimer:0, blend:'magma'});
              G.playerActions.act('cast'); G.playerActions.act('blend'); G.update(.12);
              if (!P.specialEvent(g)?.blend || !P.buddyAttack(g)) throw Error('missing power-up');
              for (const e of g.enemies) {
                e.hp = e.max * .23; e.flash = .13;
                P.recordImpact(g,'fire',e.x,e.y);
              }
              for(let i=0;i<180;i++) g.fx.push({x:300+(i%3)*180, y:150, vx:Math.sin(i)*120,
                vy:Math.cos(i)*120, life:.48, max:.48, color:'#ff992b'});
            }""")
            yield f'burst-{run}', page
        assert not errors, errors


def compare(runs, args):
    # Lockstep WebGL scenes. Alternate the order of four-frame blocks so
    # host load and browser warm-up don't consistently favour one checkout.
    for scenes in zip(*runs.values(), strict=True):
        name = scenes[0][0]
        costs = [[] for _ in scenes]
        for scene, page in scenes:
            assert scene == name
            pump(page, 3, True)
        for start in range(0, args.frames, 4):
            order = range(len(scenes))
            if start % 8:
                order = reversed(order)
            for index in order:
                costs[index].extend(pump(scenes[index][1], min(4, args.frames - start), True))
        for checkout, (_, page), samples in zip(runs, scenes, costs):
            report(page, args, name, samples, checkout)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout')
    options = parser.add_mutually_exclusive_group()
    options.add_argument('--capture', type=Path)
    options.add_argument('--against', help='second checkout for interleaved timings')
    parser.add_argument('--quality', choices=['auto','low','medium','high','ultra'], default='high')
    parser.add_argument('--waves-only', action='store_true', help='isolate sustained wave and burst costs')
    parser.add_argument('--width', type=int, default=960)
    parser.add_argument('--frames', type=int, default=16)
    parser.add_argument('--restarts', type=int, default=2)
    args = parser.parse_args()
    if min(args.frames, args.restarts, args.width) < 1:
        parser.error('frames, restarts and width must be positive')
    with serve_dir(args.checkout) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'), args=GL_ARGS)
        runs = {args.checkout: exercise(browser, url, args)}
        if args.against:
            with serve_dir(args.against) as other:
                runs[args.against] = exercise(browser, other, args)
                compare(runs, args)
        else:
            compare(runs, args)
        browser.close()
