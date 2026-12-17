"""Render the opening's images from the game's own 3D scene (development only).

    THREE_MODULE_PATH=/path/to/three.module.min.js python3 render_opening_assets.py

Writes assets/opening-colosseum.webp (the arena at dusk, for the reveal) and
assets/opening-heroes.webp (Inferno, Frost, Titan and Storm as backlit silhouettes, one
sprite with four frames). Needs Chromium with WebGL (software WebGL is fine)."""
import base64
import io
import os

from PIL import Image, ImageChops, ImageFilter
from playwright.sync_api import sync_playwright

from test_motion import serve

COLORS = {'fire': (255, 122, 52), 'water': (110, 220, 255), 'earth': (150, 230, 100), 'lightning': (196, 150, 255)}
GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',')[1])))


def silhouette(image, color):
    """A near-black body, a thin rim in the element's colour, and a soft halo."""
    mask = image.convert('RGBA').split()[3].point(lambda a: 255 if a > 40 else 0)
    rim = ImageChops.subtract(mask, mask.filter(ImageFilter.MinFilter(7))).filter(ImageFilter.GaussianBlur(1.4))
    halo = mask.filter(ImageFilter.GaussianBlur(16)).point(lambda a: int(a * .7))
    out = Image.new('RGBA', image.size, (0, 0, 0, 0))
    out.paste(Image.new('RGBA', image.size, color + (255,)), (0, 0), halo)
    out.paste(Image.new('RGBA', image.size, (8, 9, 14, 255)), (0, 0), mask)
    bright = tuple(min(255, int(c * .55 + 255 * .45)) for c in color)
    out.paste(Image.new('RGBA', image.size, bright + (255,)), (0, 0), rim)
    return out.resize((image.width // 2, image.height // 2), Image.LANCZOS)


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
    frames = [silhouette(decode(shots[key]), COLORS[key]) for key in COLORS]
    sheet = Image.new('RGBA', (frames[0].width * 4, frames[0].height), (0, 0, 0, 0))
    for i, frame in enumerate(frames):
        sheet.paste(frame, (i * frame.width, 0), frame)
    sheet.save('assets/opening-heroes.webp', 'WEBP', quality=82, method=6)
    print('Wrote assets/opening-colosseum.webp and assets/opening-heroes.webp')


if __name__ == '__main__':
    main()
