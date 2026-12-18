"""Matched captures of the opening and the Waves enemies for before/after comparisons
(Chromium, software WebGL).

    python3 capture_rift.py <checkout> <out dir> [group ...]

Run it against a checkout of main and against this branch. Groups:
  opening  - frames at fixed fractions of the opening, seeked through the Web Animations API
  lineup   - each enemy type idle and winding up, late-wave corruption, the Guardian's
             entrance and attack, and a defeat, staged on seeded, hand-stepped frames
  combat   - early and late Waves fights at laptop, desktop and phone sizes
  classic  - the same line-ups in Classic 2D
Set THREE_MODULE_PATH to the pinned Three.js r170 and RIFT_SIZES to limit sizes."""
import json
import os
import sys

root, out = sys.argv[1], sys.argv[2]
groups = sys.argv[3:] or ['opening', 'lineup', 'combat', 'classic']
sys.path.insert(0, root)
os.chdir(root)
from playwright.sync_api import sync_playwright  # noqa: E402
import test_lighting as L  # noqa: E402
from test_motion import serve  # noqa: E402

os.makedirs(out, exist_ok=True)
SIZES = {
    'laptop': (1366, 768, False),
    'desktop': (1920, 1080, False),
    'portrait': (390, 844, True),
    'landscape': (844, 390, True),
}
ONLY = set(filter(None, os.environ.get('RIFT_SIZES', '').split(',')))
keep = lambda size: not ONLY or size in ONLY
LANES = [300, 480, 660]
ROW = {'caster': 135, 'charger': 173, 'heavy': 153, 'guardian': 155}
WIND = {'caster': .8, 'charger': .65, 'heavy': .8, 'guardian': 1.15}
FLUSH = "() => document.getAnimations().length + getComputedStyle(document.body).opacity"


def context(browser, size, quality='high', renderer='3d', seeded=True):
    w, h, phone = SIZES[size]
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, is_mobile=phone, has_touch=phone)
    if seeded:
        ctx.add_init_script(L.INIT)
    ctx.add_init_script(f"localStorage.setItem('elementalArenaGraphics', JSON.stringify({{mode: '{renderer}', quality: '{quality}'}}))")
    three = os.environ.get('THREE_MODULE_PATH')
    if three:
        ctx.route('https://unpkg.com/**', lambda route: route.fulfill(
            path=three, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'}))
    return ctx


def shot(page, name, wait=600, clip=None):
    page.evaluate(FLUSH)
    page.wait_for_timeout(wait)
    page.evaluate(FLUSH)
    page.screenshot(path=f'{out}/{name}.jpg', type='jpeg', quality=88, clip=clip)
    print('shot', name, flush=True)


def opening(browser, base):
    for size in ('laptop', 'portrait', 'desktop'):
        if not keep(size):
            continue
        with context(browser, size, seeded=False) as ctx:
            page = ctx.new_page()
            page.clock.install(time=1700000000000)
            page.clock.pause_at(1700000001000)
            page.goto(base)
            page.clock.run_for(120)
            duration = page.evaluate("parseFloat(getComputedStyle(document.querySelector('#opening')).getPropertyValue('--opening-duration'))")
            for fraction in (.08, .22, .38, .42, .55, .72, .86):
                at = duration * fraction
                page.evaluate("""at => { for (const animation of document.getAnimations()) {
                    animation.pause(); animation.currentTime = at; } }""", at)
                page.wait_for_timeout(120)
                assert page.locator('#opening').is_visible()
                page.screenshot(path=f'{out}/opening-{size}-{round(fraction * 100):02d}.jpg', type='jpeg', quality=88)
                print('shot', f'opening-{size}-{round(fraction * 100):02d}', round(at), flush=True)


def keep_alive(page):
    page.evaluate("() => { const {game} = G.getGameState(); game.hp = game.maxHp * .8; }")


def stage(page, wave, roster, wind=0., boss_wave=False):
    """Replace the field with a fixed line-up: roster is [(lane, type), ...]."""
    enemies = [{'lane': lane, 'x': LANES[lane], 'y': ROW[kind], 'hp': 60, 'max': 80, 'type': kind,
                'wind': WIND[kind] * (1 - wind) if wind else 0, 'windMax': WIND[kind], 'timer': 99,
                'target': 1, 'targets': [lane] + ([0 if lane else 2] if kind == 'guardian' and wind else []),
                'burn': 0, 'slow': 0, 'flash': 0} for lane, kind in roster]
    page.evaluate("""([wave, enemies, bossWave]) => {
      const {game} = G.getGameState();
      game.wave = wave; game.bossWave = bossWave; game.spawnLeft = 0; game.spawnTimer = 99; game.waveText = 0;
      game.enemies.length = 0; game.shots.length = 0;
      for (const enemy of enemies) game.enemies.push(enemy);
    }""", [wave, enemies, boss_wave])


def hold(page, frames, wind=None):
    for _ in range(0, frames, 3):
        keep_alive(page)
        if wind is not None:
            page.evaluate("""fraction => { for (const e of G.getGameState().game.enemies) {
                e.timer = 99; if (fraction) e.wind = e.windMax * (1 - fraction); } }""", wind)
        L.pump(page, 3)


def start_waves(page, element='water'):
    page.locator('#wavesMode').click()
    page.locator(f'[data-element="{element}"]').first.click()
    page.locator('#start').click()
    L.pump(page, 6)


def lineup(browser, base):
    size = 'desktop'
    if not keep(size):
        return
    clip = {'x': 360, 'y': 150, 'width': 1200, 'height': 520}
    with context(browser, size) as ctx:
        page = ctx.new_page()
        L.open_game(page, base)
        start_waves(page)
        trio = [(0, 'caster'), (1, 'charger'), (2, 'heavy')]
        stage(page, 2, trio)
        hold(page, 6)
        shot(page, 'enemies-spawn', clip=clip)
        hold(page, 60, wind=0)
        shot(page, 'enemies-idle', clip=clip)
        hold(page, 2, wind=.55)
        shot(page, 'enemies-windup', clip=clip)
        hold(page, 2, wind=.97)
        shot(page, 'enemies-release', clip=clip)
        stage(page, 18, trio)
        hold(page, 60, wind=0)
        shot(page, 'enemies-late', clip=clip)
        stage(page, 5, [(1, 'guardian')], boss_wave=True)
        for frames, label in ((5, 'guardian-intro-1'), (12, 'guardian-intro-2'), (30, 'guardian-idle')):
            hold(page, frames, wind=0)
            shot(page, label, clip=clip)
        hold(page, 2, wind=.6)
        shot(page, 'guardian-windup', clip=clip)
        stage(page, 20, [(1, 'guardian')], boss_wave=True)
        hold(page, 60, wind=0)
        shot(page, 'guardian-late', clip=clip)
        # Defeat: one hit from a full special clears the field.
        stage(page, 3, trio)
        hold(page, 40, wind=0)
        page.evaluate("() => { for (const e of G.getGameState().game.enemies) e.hp = 1; G.getGameState().game.charge = 100; }")
        L.special(page)
        L.pump(page, 6)
        shot(page, 'enemies-defeat', clip=clip)
        full = page.screenshot(path=f'{out}/enemies-defeat-full.jpg', type='jpeg', quality=86)


def combat(browser, base):
    for size in ('laptop', 'desktop', 'portrait', 'landscape'):
        if not keep(size):
            continue
        with context(browser, size, quality='high' if size in ('laptop', 'desktop') else 'medium') as ctx:
            page = ctx.new_page()
            L.open_game(page, base)
            start_waves(page, 'fire')
            stage(page, 2, [(0, 'caster'), (1, 'charger'), (2, 'caster')])
            hold(page, 50, wind=0)
            page.evaluate("() => { const e = G.getGameState().game.enemies[1]; e.timer = 0; }")
            L.pump(page, 12)
            shot(page, f'combat-early-{size}')
            stage(page, 16, [(0, 'heavy'), (1, 'charger'), (2, 'caster')])
            hold(page, 50, wind=0)
            page.evaluate("() => { const e = G.getGameState().game.enemies[0]; e.timer = 0; }")
            L.pump(page, 14)
            shot(page, f'combat-late-{size}')
            stage(page, 10, [(1, 'guardian')], boss_wave=True)
            hold(page, 40, wind=0)
            page.evaluate("() => { const e = G.getGameState().game.enemies[0]; e.timer = 0; }")
            L.pump(page, 16)
            shot(page, f'combat-guardian-{size}')


def classic(browser, base):
    with context(browser, 'laptop', renderer='2d') as ctx:
        page = ctx.new_page()
        page.goto(base)
        page.locator('#skipOpening').click()
        L.pump(page, 4)
        page.evaluate("async () => { window.G = await import('/src/game.js'); }")
        start_waves(page)
        stage(page, 2, [(0, 'caster'), (1, 'charger'), (2, 'heavy')])
        hold(page, 30, wind=0)
        shot(page, 'classic-enemies')
        hold(page, 2, wind=.6)
        shot(page, 'classic-windup')
        stage(page, 5, [(1, 'guardian')], boss_wave=True)
        hold(page, 30, wind=0)
        shot(page, 'classic-guardian')


with serve() as base, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE', '/usr/bin/google-chrome'), args=L.GL_ARGS)
    for group in groups:
        globals()[group](browser, base)
