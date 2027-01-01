"""Scripted phone encounter. Set BEAT_FRAMES to export 30 fps PNGs."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_lighting import GL_ARGS, context, serve
from test_lighting_visuals import WAVES_FIXTURE, PRESERVE_BUFFER


def encounter(browser, base):
    folder = os.getenv('BEAT_FRAMES')
    if folder:
        Path(folder).mkdir(parents=True, exist_ok=True)
    with context(browser, 'medium', (844, 390)) as ctx:
        ctx.add_init_script(PRESERVE_BUFFER)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        js = page.evaluate
        page.goto(base)
        js("""async () => {
          document.querySelector('#skipOpening').click();
          window.G = await import('/src/game.js');
          window.P = await import('/src/presentation.js');
        }""")
        for _ in range(400):
            if js("() => { __pump(2,0); return !!document.querySelector('#arena3d').dataset.tier; }"):
                break
            page.wait_for_timeout(25)
        else:
            raise AssertionError(errors)
        js(WAVES_FIXTURE, 'fire')
        js("""() => {
          window.g = G.getGameState().game;
          window.actions = G.playerActions;
          g.hp = g.maxHp = 100;
          g.haste = .55;
          for (const e of g.enemies) e.wind = 0;
          window.attack = (x, damage=12) => G.getGameState().game.shots.push({kind:'enemy', x, y:150,
            tx:480, ty:365, lane:1, damage, life:0, duration:.48, attack:'caster'});
        }""")
        cues = {
            5: "actions.act('cast')", 15: "actions.act('cast')",
            19: "attack(300)", 24: "attack(660)", 28: "attack(300)",
            30: "actions.blockOn('fixture')", 34: "g.shield = 25",
            49: "actions.blockOff('fixture')", 51: "attack(660, 24)",
            64: "actions.act('cast')", 76: "attack(300, 160)",
            89: "actions.act('cast')", 120: "document.querySelector('#retry').click()"
        }
        checks = {
            16: 'P.lastCastTime(g) > .4',
            33: 'g.perfect === 1 && !g.hit && g.hp === 100 && P.guardState(g).contacts[0].side === -1',
            38: 'g.hp < 100 && !g.hit && P.guardState(g).contacts.length === 2',
            42: '!P.protecting(g) && g.shieldLock > 0 && P.guardState(g).broken === P.guardState(g).contacts[1].time && Math.abs(g.time - P.guardState(g).broken - 1/60) < 1e-6',
            65: 'P.recoil(g) > 0 && P.castPose(g) > 0 && P.guardState(g).hit.side === 1',
            90: "G.getGameState().state === 'end' && g.hp === 0 && P.castPose(g) > 0",
            121: """G.getGameState().state === 'play' && G.getGameState().game !== g &&
              !P.guardState(G.getGameState().game) && !P.castPose(G.getGameState().game) &&
              document.querySelector('#end').hidden && !document.querySelector('#combatVignette').dataset.origin"""
        }
        for n in range(130):
            if n in cues:
                js('() => {' + cues[n] + ';}')
            js('__pump(1, 1000/30, true)')
            if n in checks:
                assert js(checks[n]), (n, js('[g.time,g.hp,g.hit,g.shield,g.perfect,P.guardState(g)]'), errors)
                print('Passed frame', n, flush=True)
            if folder:
                js("""n => { for (const a of document.querySelector('#end').getAnimations({subtree:true})) {
                  a.pause(); a.currentTime = Math.max(0, n-90)*1000/30;
                }}""", n)
                page.screenshot(path=f'{folder}/{n:03}.png')
        # Die while the arm is still up, then retry before the next draw.
        # A subsequent pause must not reuse the previous defeat animation.
        for element in ('water', 'earth', 'lightning'):
            js(WAVES_FIXTURE, element)
            js("""() => {
              const g = G.getGameState().game;
              g.hp = g.maxHp = 100;
              actions.blockOn('hold');
              __pump(2);
              if (!P.protecting(g)) throw Error('no guard');
              actions.blockOff('hold');
              if (P.protecting(g) || P.guardState(g).broken !== -Infinity) throw Error('normal release');
              actions.act('cast');
              __pump(1);
              if (!P.castPose(g)) throw Error('no cast');
              attack(300, 999);
              g.shots.at(-1).duration = .01;
              __pump(1);
              if (G.getGameState().state !== 'end') throw Error('missing defeat');
              document.querySelector('#retry').click();
              __pump(1);
              const next = G.getGameState().game;
              if (next === g || next.hit || next.block || next.shots.length || next.fx.length ||
                  P.guardState(next) || P.castPose(next)) throw Error('stale player state');
              actions.pause();
              if (document.querySelector('#end').dataset.outcome) throw Error('stale defeat');
              actions.pause();
            }""")
        print('Normal release, death during cast and immediate retry passed')
        assert not errors, errors
        assert page.locator('#arena3d').is_visible()


def tracked_wave(browser, base):
    from test_3d import configure, wait_renderer
    from test_motion import motion_page, set_pose, wait_calibrated, wait_game
    errors = []
    with browser.new_context(viewport={'width': 620, 'height': 750}) as ctx:
        configure(ctx)
        page = motion_page(ctx, base, errors)
        wait_renderer(page, '3d')
        page.locator('#cameraStart').click()
        wait_calibrated(page)
        page.locator('#motionCollapse').click()
        page.evaluate("async () => { window.G = await import('/src/game.js'); }")
        page.evaluate(WAVES_FIXTURE, 'fire')
        page.evaluate("inspectGame().game.enemies.forEach(e => e.wind = 0)")
        wait_game(page, "state === 'play' && game.time > .5")
        set_pose(page, 'cast')
        wait_game(page, 'game.charge > 0 && game.enemies.length === 3')
        set_pose(page, 'neutral')
        page.wait_for_timeout(650)
        set_pose(page, 'block')
        wait_game(page, "state === 'play' && game.block")
        set_pose(page, None)
        wait_game(page, "state === 'paused' && !game.block")
        wait_renderer(page, '3d')
        assert not errors, errors
        print('Synthetic camera cast, guard and tracking loss with three occupied lanes passed')


if __name__ == '__main__':
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'), args=GL_ARGS)
        encounter(browser, base)
        tracked_wave(browser, base)
        browser.close()
