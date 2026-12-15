"""Measure real pinned pose models alongside the game using a local sample image."""

import argparse
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_3d import configure, wait_renderer
from test_motion import open_game, serve

CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21'
SAMPLE = 'https://storage.googleapis.com/mediapipe-assets/pose.jpg'
MODELS = ('lite', 'full', 'heavy')

MEASURE = """async ({model, seconds, effects}) => {
  const {loadPoseDetector} = await import('/src/motion-models.js');
  const {createInferencePacer} = await import('/src/motion-timing.js');
  const {playerActions, getGameState} = await import('/src/game.js');
  const {recordImpact, recordMoment, recordSpecial} = await import('/src/presentation.js');
  const fixture = new Image();
  fixture.src = '/benchmark-pose.jpg';
  await fixture.decode();
  const input = document.createElement('canvas');
  input.width = 640;
  input.height = 480;
  const ctx = input.getContext('2d');
  const scale = Math.min(input.width / fixture.width, input.height / fixture.height);
  const w = fixture.width * scale, h = fixture.height * scale;
  function fill(time) {
    ctx.fillStyle = '#272d36';
    ctx.fillRect(0, 0, input.width, input.height);
    ctx.drawImage(fixture, (input.width - w) / 2 + Math.sin(time / 800) * 4, (input.height - h) / 2, w, h);
  }
  playerActions.start();
  const {game} = getGameState();
  game.spawnLeft = 0;
  game.waveText = 0;
  game.enemies = [0,1,2].map(lane => ({lane, x: 300 + lane * 180, y: 150, hp: 300, max: 300,
    type: 'caster', wind: 0, timer: 120, targets: [], slow: 0, burn: 0, flash: 0}));
  const detector = model === 'none' ? null : await loadPoseDetector(model);
  const costs = [], hostIntervals = [], drawCalls = [], triangles = [];
  let samplesWithPose = 0, samplesWithWorld = 0, lastFrame, lastInput = -Infinity;
  let lastEffects = -Infinity;
  const canvas = document.querySelector('#arena3d');
  const pacer = createInferencePacer();
  const percentile = (list, q) => {
    if (!list.length) return null;
    const ascending = [...list].sort((a, b) => a - b);
    return Number(ascending[Math.ceil(list.length * q) - 1].toFixed(1));
  };
  try {
    if (detector) {
      for (let i = 0; i < 5; i++) {
        fill(performance.now());
        detector.detectForVideo(input, performance.now());
        await new Promise(requestAnimationFrame);
      }
    }
    const started = performance.now();
    await new Promise((resolve, reject) => {
      function tick() {
        try {
          const time = performance.now();
          if (lastFrame !== undefined) hostIntervals.push(time - lastFrame);
          lastFrame = time;
          if (time - started >= seconds * 1000) return resolve();
          if (!canvas.hidden && canvas.dataset.drawCalls) {
            drawCalls.push(Number(canvas.dataset.drawCalls));
            triangles.push(Number(canvas.dataset.triangles));
          }
          if (effects && game.time - lastEffects >= .24) {
            lastEffects = game.time;
            for (const enemy of game.enemies) {
              enemy.burn = 1;
              enemy.slow = 1;
              recordImpact(game, 'fire', enemy.x, enemy.y);
              recordImpact(game, 'water', enemy.x, enemy.y);
            }
            recordMoment(game, 'kill', game.enemies[0].x, game.enemies[0].y, 'guardian');
            recordSpecial(game, 'fire', 3, game.enemies);
          }
          if (detector && time - lastInput >= 33 && pacer.begin(time)) {
            fill(time);
            lastInput = time;
            const start = performance.now();
            const result = detector.detectForVideo(input, start);
            const cost = performance.now() - start;
            costs.push(cost);
            pacer.finish(cost);
            if (result.landmarks?.[0]?.length) samplesWithPose++;
            if (result.worldLandmarks?.[0]?.length) samplesWithWorld++;
          }
          requestAnimationFrame(tick);
        } catch (error) { reject(error); }
      }
      requestAnimationFrame(tick);
    });
    const elapsed = (performance.now() - started) / 1000;
    const slowest = [...hostIntervals].sort((a, b) => b - a).slice(0, Math.ceil(hostIntervals.length * .01));
    const slowestMean = slowest.reduce((total, interval) => total + interval, 0) / slowest.length;
    return { samples: costs.length, samplesWithPose, samplesWithWorld,
      inferenceFps: Number((costs.length / elapsed).toFixed(1)),
      inferenceP50Ms: percentile(costs, .5), inferenceP95Ms: percentile(costs, .95),
      hostFps: Number((hostIntervals.length / elapsed).toFixed(1)),
      hostIntervalP95Ms: percentile(hostIntervals, .95),
      hostOnePercentLow: slowest.length ? Number((1000 / slowestMean).toFixed(1)) : null,
      geometries: canvas.hidden ? null : Number(canvas.dataset.geometries),
      textures: canvas.hidden ? null : Number(canvas.dataset.textures),
      heapMiB: performance.memory ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(1)) : null,
      drawingBuffer: canvas.hidden ? null : canvas.dataset.buffer ?? null,
      drawCallsP50: percentile(drawCalls, .5), trianglesP50: percentile(triangles, .5),
      submitMs: canvas.hidden ? null : canvas.dataset.submitMs ?? null };
  } finally { detector?.close(); }
}"""


def route_assets(context, path):
    def resolve_cdn(route):
        relative = route.request.url.removeprefix(CDN + '/')
        kind = 'application/wasm' if relative.endswith('.wasm') else 'text/javascript'
        route.fulfill(path=path / relative, content_type=kind, headers={'Access-Control-Allow-Origin': '*'})

    context.route(CDN + '/**', resolve_cdn)
    def resolve_model(route):
        key = route.request.url.rsplit('/', 1)[-1].removeprefix('pose_landmarker_')
        route.fulfill(path=path / key, content_type='application/octet-stream', headers={'Access-Control-Allow-Origin': '*'})

    context.route('**/pose_landmarker_*.task', resolve_model)
    context.route('**/benchmark-pose.jpg', lambda route: route.fulfill(path=path / 'pose.jpg', content_type='image/jpeg'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', type=Path, help=f'Cache with vision_bundle.mjs, wasm/, lite/full/heavy.task, and pose.jpg ({SAMPLE})')
    parser.add_argument('--seconds', type=float, default=7)
    parser.add_argument('--mode', choices=['both', '2d', '3d'], default='both')
    parser.add_argument('--models', nargs='+', choices=('none', *MODELS), default=('none', *MODELS))
    parser.add_argument('--effects', action='store_true', help='Sustain simultaneous special, impact, burn and frost effects during the match')
    args = parser.parse_args()
    with serve() as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        print(json.dumps({'chromium': browser.version, 'viewport': '844×390 DPR 1', 'seconds': args.seconds,
                          'effects': args.effects}), flush=True)
        for mode in ('2d', '3d') if args.mode == 'both' else (args.mode,):
            for model in args.models:
                with browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1) as context:
                    configure(context)
                    if args.assets:
                        route_assets(context, args.assets)
                    else:
                        context.route('**/benchmark-pose.jpg', lambda route: route.fulfill(response=route.fetch(url=SAMPLE)))
                    page = context.new_page()
                    settings = json.dumps({'mode': mode, 'quality': 'low', 'reduced': False})
                    page.add_init_script(f'localStorage.setItem("elementalArenaGraphics", JSON.stringify({settings}))')
                    try:
                        open_game(page, base)
                        wait_renderer(page, mode)
                        result = page.evaluate(MEASURE, {'model': model, 'seconds': args.seconds, 'effects': args.effects})
                    except Exception as error:
                        result = {'error': str(error)}
                    print(json.dumps({'mode': mode, 'model': model, **result}), flush=True)
        browser.close()


if __name__ == '__main__':
    main()
