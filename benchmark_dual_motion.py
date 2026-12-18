"""Run Lite on a synthetic two-person canvas beside a Classic 2D duel. No camera."""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from benchmark_motion import route_assets
from test_motion import open_game, serve


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', type=Path, required=True,
                        help='Same cache as benchmark_motion.py with pose.jpg and Lite assets')
    args = parser.parse_args()
    with serve() as base, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        context = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1)
        route_assets(context, args.assets)
        page = context.new_page()
        page.add_init_script("localStorage.setItem('elementalArenaGraphics', JSON.stringify({mode:'2d'}))")
        open_game(page, base)
        page.locator('#versusMode').click()
        for player in (1, 2):
            page.get_by_role('button', name=f'Player {player} ready').click()
        page.locator('#versusOverlay').wait_for(state='hidden')
        print('Chromium', browser.version, flush=True)
        print(page.evaluate("""async () => {
          const {loadPoseDetector} = await import('/src/motion-models.js');
          const {createInferencePacer} = await import('/src/motion-timing.js');
          const image = new Image();
          image.src = '/benchmark-pose.jpg';
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          const ctx = canvas.getContext('2d');
          function draw(t) {
            ctx.fillStyle = '#81b9d2'; ctx.fillRect(0, 0, 640, 480);
            ctx.drawImage(image, 155, 178, 665, 480, 0, 102 + Math.sin(t / 300) * 5, 310, 224);
            ctx.save();
            ctx.scale(-1, 1);
            ctx.drawImage(image, 152, 178, 665, 480, -630, 112 + Math.cos(t / 370) * 8, 300, 217);
            ctx.restore();
          }
          const detector = await loadPoseDetector('lite', 2);
          const pacer = createInferencePacer();
          let two = 0, rafs = 0, last = -Infinity;
          const costs = [], intervals = [];
          function percentile(values, p) {
            return [...values].sort((a,b) => a-b)[Math.ceil(values.length * p) - 1].toFixed(1);
          }
          try {
            for (let i = 0; i < 5; i++) {
              draw(i);
              detector.detectForVideo(canvas, performance.now());
              await new Promise(requestAnimationFrame);
            }
            const start = performance.now();
            let lastFrame = start;
            return await new Promise((resolve, reject) => {
              function tick(now) {
                try {
                  if (now - start >= 8000) {
                    const elapsed = (now - start) / 1000;
                    return resolve({samples: costs.length, two,
                      inferenceHz: (costs.length / elapsed).toFixed(1),
                      inferenceP50Ms: percentile(costs, .5), inferenceP95Ms: percentile(costs, .95),
                      frameHz: (rafs / elapsed).toFixed(1), frameP95Ms: percentile(intervals, .95)});
                  }
                  intervals.push(now - lastFrame); lastFrame = now; rafs++;
                  if (now - last >= (1000 / 24 - 0.1) && pacer.begin(now)) {
                    last = now;
                    draw(now);
                    const begin = performance.now();
                    const result = detector.detectForVideo(canvas, begin);
                    const cost = performance.now() - begin;
                    pacer.finish(cost); costs.push(cost);
                    two += Number(result.landmarks?.length === 2);
                  }
                  requestAnimationFrame(tick);
                } catch(error) { reject(error); }
              }
              requestAnimationFrame(tick);
            });
          } finally { detector.close(); }
        }"""), flush=True)
        browser.close()


if __name__ == '__main__':
    main()
