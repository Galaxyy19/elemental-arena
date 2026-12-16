"""Capture seeded WebGL lighting scenes for visual review.

    python test_lighting_visuals.py /path/to/checkout /tmp/lighting-frames

Use the same Chromium executable and local Three.js module for both checkouts.
The preserveDrawingBuffer option is for screenshots, not the frame-time benchmark.
"""
import base64
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright
from test_lighting import GL_ARGS, context, pump, serve_dir

PRESERVE_BUFFER = """(() => {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, options) {
    return getContext.call(this, kind, kind === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options);
  };
})();"""

WAVES_FIXTURE = """(element) => {
  G.playerActions.select(element);
  G.playerActions.start();
  const {game} = G.getGameState();
  game.hp = game.maxHp = 10000;
  game.spawnLeft = game.waveText = 0;
  game.enemies = ['caster', 'heavy', 'guardian'].map((type, lane) => ({
    type, lane, x: 300 + lane * 180, y: 138 + lane * 8, hp: 1200, max: 1200,
    wind: .5, windMax: 1.2, timer: 90, targets: lane === 2 ? [1, 2] : [], slow: 0, burn: 0, flash: 0
  }));
}"""

def capture(browser, base, target, group):
    target.mkdir(parents=True, exist_ok=True)

    def shot(page, name, selector='#arena3d'):
        path = target / f'{name}.png'
        if selector == '#arena3d':
            pump(page, 2)
            page.wait_for_timeout(40)  # Deliver ResizeObserver changes before readback.
            page.evaluate('window.__pump(2, 0)')
            png = page.locator(selector).evaluate("canvas => canvas.toDataURL('image/png').split(',')[1]")
            path.write_bytes(base64.b64decode(png))
        else:
            page.locator(selector).screenshot(path=str(path), animations='disabled', timeout=12000)
        print(name, flush=True)

    def initialize(ctx):
        ctx.add_init_script(PRESERVE_BUFFER)
        page = ctx.new_page()
        page.set_default_timeout(15000)
        page.goto(base, wait_until='domcontentloaded')
        page.locator('#skipOpening').click()
        # Module loading takes a variable number of turns. Hold the presentation clock
        # still until the renderer is ready so torch, crowd and menu animation poses match.
        for _ in range(200):
            ready = page.evaluate("""() => { window.__pump(2, 0);
              const canvas = document.querySelector('#arena3d'); return !canvas.hidden && !!canvas.dataset.tier; }""")
            if ready:
                break
            page.wait_for_timeout(20)
        else:
            raise AssertionError('3D renderer did not initialize')
        page.evaluate("""async () => {
          const background = new Image();
          background.src = '/assets/colosseum-dusk.webp';
          await background.decode();
          [window.P, window.G] = await Promise.all([import('/src/presentation.js'), import('/src/game.js')]);
        }""")
        return page

    if group in ('all', 'waves'):
        with context(browser, 'high', (1366, 768)) as ctx:
            page = initialize(ctx)
            pump(page, 5)
            shot(page, 'menu', '#modeMenu')
            page.evaluate("document.querySelector('#wavesMode').click()")
            pump(page, 2)
            shot(page, 'selection', '#menu')
            for element in ('fire', 'water', 'earth', 'lightning'):
                page.evaluate(WAVES_FIXTURE, element)
                page.evaluate("G.playerActions.act('cast')")
                shot(page, 'cast-' + element)
                for tier in (1, 2, 3):
                    page.evaluate("""(tier) => {
                      const {game} = G.getGameState();
                      game.specialLevel = tier;
                      game.charge = 100;
                      G.playerActions.act('special');
                      if (P.specialEvent(game)?.level !== tier) throw Error('missing special');
                      G.update(.27);
                    }""", tier)
                    shot(page, f'special-{element}-{tier}')

    if group in ('all', 'blends'):
        with context(browser, 'high', (844, 390)) as ctx:
            page = initialize(ctx)
            for element, blends in (('fire', ('steam', 'magma', 'plasma')),
                                    ('water', ('glacier', 'tempest')), ('earth', ('quake',))):
                page.evaluate(WAVES_FIXTURE, element)
                for blend in blends:
                    page.evaluate("""id => { const {game} = G.getGameState(); game.blend = id;
                        game.blendCooldown = 0; G.playerActions.act('blend');
                        if (!P.specialEvent(game)?.blend) throw Error('missing blend');
                        G.update(.28); }""", blend)
                    shot(page, 'blend-' + blend)

    if group in ('all', 'spirits'):
        with context(browser, 'high', (390, 844)) as ctx:
            page = initialize(ctx)
            for buddy in ('cinderfox', 'moonjelly', 'thornback'):
                page.evaluate(WAVES_FIXTURE, 'earth')
                page.evaluate("""id => { const {game} = G.getGameState();
                    game.buddy = id; game.buddyLevel = 3; game.buddyTimer = 0; G.update(.02); G.update(.21);
                    if (P.buddyAttack(game)?.id !== id) throw Error('missing spirit attack'); }""", buddy)
                shot(page, 'buddy-' + buddy)

    if group in ('all', 'boss'):
        with context(browser, 'high', (1280, 720)) as ctx:
            page = initialize(ctx)
            page.evaluate("document.querySelector('#bossMode').click(); document.querySelector('#leaveShop').click()")
            for quality in ('low', 'medium', 'high', 'ultra', 'auto'):
                page.evaluate("""value => { const input = document.querySelector('#graphicsQuality');
                  input.value = value; input.dispatchEvent(new Event('change')); }""", quality)
                shot(page, 'quality-' + quality)
            page.evaluate("""() => { const input = document.querySelector('#graphicsQuality');
              input.value = 'high'; input.dispatchEvent(new Event('change')); }""")
            for phase, health in ((2, .65), (3, .32)):
                page.evaluate("""([phase, health]) => {
                  const {game} = G.getGameState();
                  const boss = game.enemies[0];
                  boss.hp = boss.max * health;
                  G.update(.017);
                  if (game.bossAwakening?.phase !== phase) throw Error('missing boss phase ' + phase);
                  game.bossAwakening.elapsed = game.bossAwakening.duration * .63;
                }""", [phase, health])
                shot(page, f'boss-awakening-{phase}')
                page.evaluate("G.update(G.getGameState().game.bossAwakening.duration)")
            shot(page, 'boss-void-phase')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('output', type=Path)
    parser.add_argument('--group', default='all', choices=('all', 'waves', 'blends', 'spirits', 'boss'))
    args = parser.parse_args()
    with serve_dir(args.directory) as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'), args=GL_ARGS)
        capture(browser, base, args.output, args.group)
        browser.close()
