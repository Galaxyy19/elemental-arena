"""Opt-in diagnostics and stream safety. Synthetic video and landmarks only."""
import os
from playwright.sync_api import expect, sync_playwright

from test_motion import motion_page, serve, set_pose, wait_calibrated, wait_game
from test_dual_motion import setup, activate


def main():
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'))
        errors = []

        class Classic:
            def new_page(self):
                page = browser.new_page(viewport={'width': 844, 'height': 390})
                page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode:'2d'}))")
                return page

        normal = motion_page(Classic(), base, errors)
        expect(normal.locator('#motionDebug')).to_have_count(0)
        assert not normal.evaluate("performance.getEntriesByType('resource').some(r => r.name.includes('motion-debug.js'))")
        normal.close()

        url = base + '/?motionDebug=1'
        page = motion_page(Classic(), url, errors)
        debug = page.locator('#motionDebug')
        expect(debug).to_be_visible()
        assert not page.evaluate('Boolean(window.cameraSource)')
        page.locator('#cameraStart').click()
        wait_calibrated(page)
        debug.locator('summary').click()
        expect(debug).to_contain_text('armed')
        expect(debug).to_contain_text('FPS camera')
        expect(debug).to_contain_text('Inference')
        for toggle in debug.locator('input').all():
            toggle.uncheck()
            toggle.check()
        debug.locator('summary').click()
        page.locator('#start').click()
        wait_game(page, 'state === "play"')
        page.wait_for_timeout(500)
        set_pose(page, 'cast')
        wait_game(page, 'game.charge > 0')
        page.evaluate("cameraTrack.dispatchEvent(new Event('mute'))")
        wait_game(page, 'state === "paused" && !game.block')
        # A changed camera aspect invalidates the old hip anchor.
        set_pose(page, 'neutral')
        page.evaluate("Object.defineProperty(document.querySelector('#poseVideo'), 'videoWidth', {value: 480})")
        expect(page.locator('#motionBadge')).to_have_text('Calibrating')
        wait_calibrated(page)
        wait_game(page, 'state === "paused"')
        page.evaluate("document.querySelector('#cameraStop').click()")
        assert page.evaluate("cameraTrack.readyState === 'ended'")
        assert page.evaluate("""() => {
          const c=document.querySelector('#motionDebug canvas');
          return !c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(Boolean);
        }""")
        page.close()

        page = setup(browser, url, errors)
        activate(page)
        panel = page.locator('#motionDebug')
        panel.locator('summary').tap()
        for player in ['P1', 'P2']:
            expect(panel).to_contain_text(player + ' armed')
        page.evaluate("pair('cast', 'block')")
        expect(panel).to_contain_text('cast')
        expect(panel).to_contain_text('block')
        page.close()
        browser.close()
        assert not errors, errors
        print('Debug opt-in, overlay controls, stream mute, rotation, teardown and both assignments passed.')


if __name__ == '__main__':
    main()
