"""Local Versus integration using normal keyboard and touch entry points."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_3d import configure, wait_renderer
from test_motion import motion_page, open_game, serve, wait_calibrated

CAPTURES = os.environ.get('VERSUS_CAPTURES')


def capture(page, name):
    if CAPTURES:
        folder = Path(CAPTURES)
        folder.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=folder / f'{name}.jpg', type='jpeg', quality=88, animations='disabled')


def ready(page):
    page.locator('[aria-label="Player 1 ready"]').click()
    expect(page.locator('#versusSetup')).to_be_visible()
    page.locator('[aria-label="Player 2 ready"]').click()
    expect(page.locator('#versusMessage')).to_have_text('3')


def fight(page):
    page.clock.run_for(3100)
    expect(page.locator('#versusOverlay')).to_be_hidden()
    expect(page.locator('[data-versus-action=cast]').first).to_be_enabled()


def health(page, player):
    return page.locator(f'#versusPlayer{player} .health b')


def keyboard_match(browser, base, errors):
    with browser.new_context(viewport={'width': 1120, 'height': 810}, device_scale_factor=1) as context:
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode: '2d'}))")
        page.clock.install()
        open_game(page, base)
        page.locator('#versusMode').click()
        expect(page.locator('#graphicsSummary')).to_have_text('· 2D Versus')
        page.locator('[aria-label="Player 2 element"]').select_option('fire')
        page.locator('#versusBindings summary').click()
        page.locator('[data-player=p2][data-versus-bind=cast]').click()
        page.keyboard.press('f')
        expect(page.locator('#versusKeyStatus')).to_contain_text('already assigned')
        page.keyboard.press('z')
        expect(page.locator('[data-player=p2][data-versus-bind=cast]')).to_have_text('Cast · Z')
        page.locator('#versusBindings summary').click()
        capture(page, 'versus-setup')
        ready(page)
        fight(page)

        page.keyboard.down('f')
        page.keyboard.down('z')
        page.clock.run_for(420)
        capture(page, 'versus-duel')
        page.clock.run_for(550)
        for i in (1, 2):
            assert int(health(page, i).inner_text()) < 100
        page.keyboard.up('f')
        page.keyboard.up('z')
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        expect(page.locator('#versusMessage')).to_have_text('Versus paused')
        before = [health(page, i).inner_text() for i in (1, 2)]
        page.clock.run_for(1800)
        assert [health(page, i).inner_text() for i in (1, 2)] == before
        page.keyboard.press('Escape')
        expect(page.locator('#versusOverlay')).to_be_hidden()

        page.keyboard.down('f')
        page.clock.run_for(6800)
        page.keyboard.up('f')
        expect(page.locator('#versusPlayer1 .versus-player-name small')).to_have_text('1 win')
        expect(page.locator('#versusRound')).to_have_text('Round 2')
        page.clock.run_for(4500)
        expect(page.locator('#versusOverlay')).to_be_hidden()
        expect(health(page, 1)).to_have_text('100')
        expect(health(page, 2)).to_have_text('100')
        page.keyboard.down('f')
        page.clock.run_for(6700)
        page.keyboard.up('f')
        expect(page.locator('#versusMessage')).to_have_text('Player 1 wins the match')
        expect(page.locator('#versusDetail')).to_contain_text('2–0')
        page.locator('#versusRematch').click()
        expect(page.locator('#versusMessage')).to_have_text('3')
        expect(page.locator('#versusPlayer1 .versus-player-name small')).to_have_text('0 wins')
        page.keyboard.press('Escape')
        page.locator('#versusBack').click()
        expect(page.locator('#modeMenu')).to_be_visible()
        page.locator('#wavesMode').click()
        page.locator('#start').click()
        page.clock.run_for(250)
        expect(page.locator('#wave')).to_have_text('1')
        assert page.evaluate("""async () => (await import('/src/game.js')).getGameState().game.mode === 'waves'""")
    print('Completed a two-player keyboard match with remapping, focus-loss pause, rematch, and return to Waves.', flush=True)


def mobile_duel(browser, base, errors):
    with browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1,
                             is_mobile=True, has_touch=True) as context:
        configure(context)
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_game(page, base)
        wait_renderer(page, '3d')
        expect(page.locator('.duel-tag:visible')).to_have_count(0)
        page.locator('#versusMode').tap()
        # Versus keeps the selected renderer: the duel plays in 3D with two opposed warriors.
        wait_renderer(page, '3d')
        expect(page.locator('#graphicsSummary')).to_have_text('· 3D Versus')
        ready(page)
        expect(page.locator('#versusOverlay')).to_be_hidden(timeout=12000)
        for width, height in ((844, 390), (568, 320), (390, 844), (320, 568)):
            page.set_viewport_size({'width': width, 'height': height})
            assert page.evaluate("""() => {
              const buttons = [...document.querySelectorAll('#versusControls button')];
              return document.documentElement.scrollWidth <= innerWidth && buttons.length === 10 &&
                buttons.every(button => {
                  const r = button.getBoundingClientRect();
                  return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
                    Math.round(r.bottom) <= innerHeight;
                });
            }"""), (width, height)
            if width == 844:
                capture(page, 'versus-landscape')
            elif width == 390:
                capture(page, 'versus-portrait')
        page.locator('[data-player=p1] [data-versus-action=cast]').tap()
        expect(health(page, 2)).not_to_have_text('100')
        page.locator('[data-player=p2] [data-versus-action=cast]').tap()
        expect(health(page, 1)).not_to_have_text('100')
        expect(page.locator('.duel-tag[data-player=p1]')).to_be_visible()
        expect(page.locator('.duel-tag[data-player=p2]')).to_be_visible()
        page.wait_for_function("Number(document.querySelector('#arena3d').dataset.drawCalls) > 0")
        # The Classic 2D fallback still runs the duel, and 3D comes back mid-match.
        page.locator('#versusPause').tap()
        page.locator('.graphics summary').tap()
        page.locator('#rendererChoice').select_option('2d')
        wait_renderer(page, '2d')
        expect(page.locator('.duel-tag[data-player=p1]')).to_be_hidden()
        page.locator('#rendererChoice').select_option('3d')
        wait_renderer(page, '3d')
        expect(page.locator('#graphicsSummary')).to_have_text('· 3D Versus')
        page.locator('.graphics summary').tap()
        page.locator('#versusBack').tap()
        wait_renderer(page, '3d')
        page.locator('#bossMode').tap()
        expect(page.locator('#shopBalance')).to_have_text('150 Spirits')
        page.locator('#leaveShop').tap()
        expect(page.locator('#bossHud')).to_be_visible()
        wait_renderer(page, '3d')
        expect(page.locator('.duel-tag:visible')).to_have_count(0)
    print('Both touch players in a 3D duel, four mobile viewports, switching to Classic 2D and back mid-match, and return to the 3D Boss Battle passed.', flush=True)


def camera_isolation(browser, base, errors):
    class ClassicBrowser:
        def new_page(self):
            page = browser.new_page()
            page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode: '2d'}))")
            return page

    page = motion_page(ClassicBrowser(), base, errors, waves=False)
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.locator('#versusMode').click()
    expect(page.locator('#versusSetup')).to_be_visible()
    expect(page.locator('#motionPanel')).to_be_hidden()
    assert page.evaluate("cameraTrack.readyState === 'ended'")
    page.locator('#versusSetupBack').click()
    expect(page.locator('#motionToggle')).to_be_visible()
    page.locator('#wavesMode').click()
    page.locator('#motionToggle').click()
    page.locator('#cameraStart').click()
    wait_calibrated(page)
    page.close()
    print('Versus stops active single-player camera capture and single-player can enable it again.', flush=True)


def main():
    with serve() as base, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        errors = []
        keyboard_match(browser, base, errors)
        mobile_duel(browser, base, errors)
        camera_isolation(browser, base, errors)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
