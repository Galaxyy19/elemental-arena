"""Matched HUD captures for before/after comparisons (Chromium, software WebGL).

    python3 capture_hud.py <checkout> <out dir> [group ...]
    HUD_SIZES=laptop,portrait python3 capture_hud.py . /tmp/hud boss

Run it once against a checkout of main and once against this branch; the same seeded game
states appear in both. Groups: waves, boss, versus (default: all). Sizes: laptop, desktop,
ultrawide, tv, portrait, small, landscape. Set THREE_MODULE_PATH to the pinned Three.js r170. Every page uses the seeded RNG and hand-stepped
frames from test_lighting.INIT, so both builds see the same game states. CSS transitions run
on wall time, so each capture waits briefly before the screenshot."""
import os
import sys

root, out = sys.argv[1], sys.argv[2]
groups = sys.argv[3:] or ['waves', 'boss', 'versus']
sys.path.insert(0, root)
os.chdir(root)
from playwright.sync_api import sync_playwright  # noqa: E402
import test_lighting as L  # noqa: E402
from test_motion import serve  # noqa: E402

os.makedirs(out, exist_ok=True)
ONLY = set(filter(None, os.environ.get('HUD_SIZES', '').split(',')))
keep = lambda size: not ONLY or size in ONLY
SIZES = {
    'laptop': (1366, 768, 'high', False),
    'desktop': (1920, 1080, 'high', False),
    'ultrawide': (2560, 1080, 'medium', False),
    'tv': (3840, 2160, 'medium', False),
    'portrait': (390, 844, 'medium', True),
    'small': (375, 667, 'medium', True),
    'landscape': (844, 390, 'medium', True),
}


def context(browser, size):
    w, h, quality, phone = SIZES[size]
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1,
                              is_mobile=phone, has_touch=phone)
    ctx.add_init_script(L.INIT)
    ctx.add_init_script(f"localStorage.setItem('elementalArenaGraphics', JSON.stringify({{mode: '3d', quality: '{quality}'}}))")
    three = os.environ.get('THREE_MODULE_PATH')
    if three:
        ctx.route('https://unpkg.com/**', lambda route: route.fulfill(
            path=three, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'}))
    return ctx


KEEP = "() => { const {game} = G.getGameState(); game.hp = Math.min(game.hp, game.maxHp * .72); game.hp = Math.max(game.hp, game.maxHp * .7); }"


def step(page, frames, cast=True):
    for _ in range(0, frames, 6):
        page.evaluate("() => { G.playerActions.act('cast'); }" if cast else '() => {}')
        page.evaluate(KEEP)
        L.pump(page, 6)


def awaken(page, share):
    page.evaluate(f"() => {{ const boss = G.getGameState().game.enemies[0]; boss.hp = boss.max * {share}; }}")
    for _ in range(60):
        page.evaluate("() => { G.playerActions.act('cast'); }")
        page.evaluate(KEEP)
        L.pump(page, 3)
        if page.evaluate('Boolean(G.getGameState().game.bossAwakening)'):
            return
    raise AssertionError('awakening did not start')


FLUSH = "() => document.getAnimations().length + getComputedStyle(document.querySelector('.game-screen')).opacity"


def shot(page, name, wait=700):
    # The page's frame loop is stepped by hand, so start pending CSS transitions explicitly.
    page.evaluate(FLUSH)
    page.wait_for_timeout(wait)
    page.evaluate(FLUSH)
    page.screenshot(path=f'{out}/{name}.jpg', type='jpeg', quality=86)
    print('shot', name, flush=True)


def waves(browser, base):
    for size, element in [('laptop', 'fire'), ('desktop', 'earth'), ('ultrawide', 'lightning'), ('tv', 'water'),
                          ('portrait', 'water'), ('small', 'fire'), ('landscape', 'lightning')]:
        if not keep(size):
            continue
        with context(browser, size) as ctx:
            page = ctx.new_page()
            L.open_game(page, base)
            page.locator('#wavesMode').click()
            page.locator(f'[data-element="{element}"]').first.click()
            page.locator('#start').click()
            L.pump(page, 4)
            page.evaluate("() => { const {game} = G.getGameState(); game.specialLevel = 3; game.spawnLeft = 9; game.charge = 64; }")
            step(page, 20, cast=False)
            shot(page, f'waves-start-{size}', 200)
            step(page, 70)
            page.evaluate("() => { G.getGameState().game.charge = 64; }")
            L.pump(page, 2)
            shot(page, f'combat-{size}')
            if size in ('laptop', 'portrait', 'landscape', 'desktop'):
                L.special(page)
                L.pump(page, 18)
                shot(page, f'special-{size}', 300)


def boss(browser, base):
    for size in ['laptop', 'desktop', 'portrait', 'landscape', 'small']:
        if not keep(size):
            continue
        with context(browser, size) as ctx:
            page = ctx.new_page()
            L.open_game(page, base)
            page.locator('#bossMode').click()
            page.locator('#leaveShop').click()
            L.pump(page, 30)
            for _ in range(80):
                step(page, 6)
                if page.evaluate("G.getGameState().game.enemies[0].wind > 0"):
                    break
            L.pump(page, 4)
            shot(page, f'boss-phase1-{size}')
            awaken(page, .6)
            L.pump(page, 8)
            shot(page, f'boss-obsidian-early-{size}', 900)
            L.pump(page, 52)
            shot(page, f'boss-obsidian-{size}', 1200)
            L.pump(page, 90)
            step(page, 30)
            shot(page, f'boss-phase2-{size}')
            awaken(page, .3)
            L.pump(page, 60)
            shot(page, f'boss-void-{size}', 1200)
            L.pump(page, 90)
            step(page, 30)
            shot(page, f'boss-phase3-{size}')


def versus(browser, base):
    for size in ['laptop', 'landscape', 'portrait', 'desktop']:
        if not keep(size):
            continue
        with context(browser, size) as ctx:
            page = ctx.new_page()
            L.open_game(page, base)
            page.locator('#versusMode').click()
            L.pump(page, 4)
            page.locator('[aria-label="Player 1 ready"]').click()
            page.locator('[aria-label="Player 2 ready"]').click()
            L.pump(page, 110)
            for _ in range(12):
                page.keyboard.press('f')
                page.keyboard.press('l')
                L.pump(page, 6)
            shot(page, f'versus-{size}')


with serve() as base, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE', '/usr/bin/google-chrome'), args=L.GL_ARGS)
    for group in groups:
        globals()[group](browser, base)
