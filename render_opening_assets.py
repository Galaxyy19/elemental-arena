"""Render the opening's images from the game's own 3D scene (development only).

    THREE_MODULE_PATH=/path/to/three.module.min.js python3 render_opening_assets.py

Writes assets/opening-colosseum.webp (the arena at dusk, for the reveal). opening.css places
the elemental light pillars on its four crystal fonts, so if the camera or the fonts move,
update the --fx/--fy positions there. Needs Chromium with WebGL (software WebGL is fine)."""
import base64
import io
import os

from PIL import Image
from playwright.sync_api import sync_playwright

from test_motion import serve

GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',')[1])))


def main():
    with serve() as base, sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None, args=GL_ARGS)
        page = browser.new_page(viewport={'width': 1600, 'height': 900})
        three = os.environ.get('THREE_MODULE_PATH')
        if three:
            page.route('https://unpkg.com/**', lambda route: route.fulfill(
                path=three, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'}))
        page.goto(base + '/render-opening-assets.html')
        page.wait_for_function('window.shots', timeout=120000)
        shots = page.evaluate('window.shots')
        browser.close()
    decode(shots['colosseum']).convert('RGB').save('assets/opening-colosseum.webp', 'WEBP', quality=80, method=6)
    print('Wrote assets/opening-colosseum.webp')


if __name__ == '__main__':
    main()
