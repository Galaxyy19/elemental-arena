"""Dynamic lighting checks and the matched lighting benchmark.

    npm run test:lighting                      # regression checks (Chromium, software WebGL)
    python3 test_lighting.py --bench out.json  # frame-time benchmark, all profiles
    python3 test_lighting.py --ab ../main low,medium 2   # interleaved A/B against another checkout

Pages run with a seeded Math.random and hand-stepped animation frames, so every build and
every run sees the same game states. Frame samples include simulation, render submission
and a one-pixel read that waits for the GPU (Chrome implements finish() as flush())."""
import json
import os
import statistics
import subprocess
import sys
from contextlib import contextmanager
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

import test_motion
from test_motion import FAKE_CAMERA, FAKE_DETECTOR, serve

INIT = """
(() => {
  const stream = seed => () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  // Three.js draws object UUIDs from Math.random. Give it its own stream so builds that
  // create different numbers of objects still see identical game spawns.
  const game = stream(1234567), engine = stream(7654321);
  Math.random = () => (new Error().stack.includes('three.module') ? engine() : game());
  let pending = [];
  window.requestAnimationFrame = callback => { pending.push(callback); return pending.length; };
  window.cancelAnimationFrame = () => {};
  let clock = 1e7;
  window.__programs = 0;
  const create = WebGL2RenderingContext.prototype.createProgram;
  WebGL2RenderingContext.prototype.createProgram = function () { window.__programs++; return create.call(this); };
  window.__pump = (count, step = 1000 / 30, measure = false) => {
    const canvas = document.querySelector('#arena3d');
    const gl = measure ? canvas.getContext('webgl2') : null;
    const pixel = new Uint8Array(4);
    const samples = [];
    for (let i = 0; i < count; i++) {
      clock += step;
      const callbacks = pending;
      pending = [];
      const started = performance.now();
      for (const callback of callbacks) callback(clock);
      if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      samples.push(performance.now() - started);
    }
    return samples;
  };
  localStorage.setItem('elementalArenaMotionCoach', JSON.stringify({lessons: 'done'}));
})();
"""
BUDGET = {'low': 1, 'medium': 2, 'high': 3, 'ultra': 4}
CARDS = {'low': 10, 'medium': 16, 'high': 32, 'ultra': 40}
ELEMENT_HEX = {'fire': 'ff6a24', 'water': '3cbcff', 'earth': '6edb4c', 'lightning': '9b6bff'}
GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info']


def pump(page, count, measure=False):
    return page.evaluate('([n, m]) => window.__pump(n, 1000 / 30, m)', [count, measure])


def data(page):
    return page.evaluate("({...document.querySelector('#arena3d').dataset, programs: window.__programs})")


def context(browser, quality, size=(1280, 720)):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
    ctx.add_init_script(INIT)
    ctx.add_init_script(f"localStorage.setItem('elementalArenaGraphics', JSON.stringify({{mode: '3d', quality: '{quality}'}}))")
    three = os.environ.get('THREE_MODULE_PATH')
    if three:
        ctx.route('https://unpkg.com/**', lambda route: route.fulfill(
            path=three, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'}))
    return ctx


def open_game(page, base):
    page.goto(base)
    page.locator('#skipOpening').click()
    for _ in range(300):
        pump(page, 2)
        if page.evaluate("document.querySelector('#arena3d')?.dataset.tier !== undefined && !document.querySelector('#arena3d').hidden"):
            break
        page.wait_for_timeout(40)
    else:
        raise AssertionError('3D renderer did not start')
    page.evaluate("async () => { window.G = await import('/src/game.js'); }")


def start_waves(page, element):
    page.locator('#wavesMode').click()
    page.locator(f'[data-element="{element}"]').first.click()
    page.locator('#start').click()
    pump(page, 4)
    page.evaluate("() => { const {game} = G.getGameState(); game.hp = game.maxHp = 1e6; game.specialLevel = 3; game.spawnLeft = 9; }")


def combat(page, frames, measure=False):
    samples = []
    for _ in range(0, frames, 6):
        page.evaluate("() => { G.playerActions.act('cast'); const {game} = G.getGameState(); game.hp = game.maxHp = 1e6; }")
        samples += pump(page, 6, measure)
    return samples


def special(page):
    page.evaluate("() => { const {game} = G.getGameState(); game.charge = 100; G.playerActions.act('special'); }")


def start_boss(page):
    page.locator('#bossMode').click()
    page.locator('#leaveShop').click()
    pump(page, 30)
    page.evaluate("() => { const {game} = G.getGameState(); game.hp = game.maxHp = 1e6; }")


def awaken(page, share):
    page.evaluate(f"() => {{ const boss = G.getGameState().game.enemies[0]; boss.hp = boss.max * {share}; }}")
    for _ in range(60):
        page.evaluate("() => { G.playerActions.act('cast'); G.getGameState().game.hp = 1e6; }")
        pump(page, 3)
        if page.evaluate('Boolean(G.getGameState().game.bossAwakening)'):
            return
    raise AssertionError('awakening did not start')


def lights(page):
    active, budget = data(page)['lights'].split('/')
    return int(active), int(budget)


# --- Regression checks ---------------------------------------------------------------------

def lighting_resources(browser, base):
    """A partially initialized renderer still owns everything it has already allocated."""
    with context(browser, 'high') as ctx:
        page = ctx.new_page()
        page.goto(base)
        result = page.evaluate("""async () => {
          const {THREE_URL} = await import('/src/renderer-manager.js');
          const [T, {createLighting}] = await Promise.all([import(THREE_URL), import('/src/three/lighting.js')]);

          function setup(failure) {
            const owned = [];
            const track = (Type, kind) => class extends Type {
              constructor(...args) { super(...args); owned.push([kind, this]); }
              dispose() { this.disposals = (this.disposals ?? 0) + 1; super.dispose(); }
            };
            const Target = track(T.WebGLRenderTarget, 'target');
            const three = { ...T, SphereGeometry: track(T.SphereGeometry, 'geometry'),
              MeshBasicMaterial: track(T.MeshBasicMaterial, 'material'), CanvasTexture: track(T.CanvasTexture, 'texture'),
              PlaneGeometry: track(T.PlaneGeometry, 'geometry'), InstancedMesh: track(T.InstancedMesh, 'cards'),
              PMREMGenerator: class {
                generated = 0;
                constructor() { owned.push(['generator', this]); }
                fromScene() {
                  if (++this.generated === 2 && failure === 'environment') throw Error(failure);
                  return new Target();
                }
                dispose() { this.disposals = (this.disposals ?? 0) + 1; }
              }
            };
            const scene = new T.Scene();
            const renderer = { initTexture() { if (failure === 'texture') throw Error(failure); } };
            const check = () => ({ disposed: owned.every(([, item]) => item.disposals === 1),
              targets: owned.filter(([kind]) => kind === 'target').length, children: scene.children.length });
            try { return { lighting: createLighting(three, renderer, scene), scene, check }; }
            catch (error) { return { error: error.message, ...check() }; }
          }

          const failedEnvironment = setup('environment'), failedTexture = setup('texture');
          const { lighting, check, scene } = setup();
          const material = new T.MeshStandardMaterial();
          lighting.patch(material, { reflect: .9 });
          const warmed = [];
          const compile = () => { warmed.push(Boolean(material.envMap)); if (warmed.length === 2) throw Error('warm'); };
          let warmFailure;
          try { lighting.warm(compile, compile); } catch (error) { warmFailure = error.message; }
          const restored = Boolean(material.envMap);

          const camera = new T.PerspectiveCamera();
          camera.updateMatrixWorld();
          const lights = { hemi: new T.HemisphereLight(), key: new T.DirectionalLight() };
          const state = { game: null, profile: 'ultra', scale: 1, finale: .5, bossZ: 0, time: 1, night: .8 };
          lighting.update(state, camera, lights);
          const cardBatch = scene.children[0];
          const updates = [cardBatch.instanceMatrix, cardBatch.instanceColor].map(attribute => attribute.updateRanges);
          const late = new T.MeshStandardMaterial();
          lighting.patch(late, { reflect: .9, rim: 0x808080 });
          const shader = { uniforms: {}, fragmentShader: '' };
          late.onBeforeCompile(shader);
          const lateReflect = late.envMap === material.envMap && late.envMapIntensity === material.envMapIntensity;
          const lateRim = Math.abs(shader.uniforms.rimColor.value.r - new T.Color(0x808080).r * 1.5 * 1.05 * 1.44) < 1e-8;
          lighting.update({ ...state, profile: 'low', finale: -1 }, camera, lights);
          const reset = !late.envMap && !material.envMap && !cardBatch.visible && lighting.stats.colors === '';
          lighting.dispose();
          lighting.dispose();
          material.dispose();
          late.dispose();
          return { failedEnvironment, failedTexture, warmed, warmFailure, restored, updates, lateReflect, lateRim, reset, done: check() };
        }""")
    assert result['failedEnvironment'] == {'error': 'environment', 'disposed': True, 'targets': 1, 'children': 0}, result
    assert result['failedTexture'] == {'error': 'texture', 'disposed': True, 'targets': 3, 'children': 0}, result
    assert result['warmed'] == [True, False] and result['warmFailure'] == 'warm' and result['restored'], result
    assert result['updates'] == [[{'start': 0, 'count': 16}], [{'start': 0, 'count': 3}]], result
    assert result['lateReflect'] and result['lateRim'] and result['reset'], result
    assert result['done'] == {'disposed': True, 'targets': 3, 'children': 0}, result
    print('Chromium: partial lighting initialization, shader warm-up rollback and instance uploads passed.', flush=True)


def dispose_during_warmup(browser, base):
    """Switching renderer in the same task must not leave a Three.js compile poll running."""
    with context(browser, 'high') as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base)
        page.evaluate("""async () => {
          const {THREE_URL} = await import('/src/renderer-manager.js');
          const [T, {createThreeRenderer}] = await Promise.all([import(THREE_URL), import('/src/three/renderer.js')]);
          const canvas = document.createElement('canvas'), labels = document.createElement('div');
          const gl = canvas.getContext('webgl2');
          const getExtension = gl.getExtension.bind(gl);
          gl.getExtension = name => name === 'KHR_parallel_shader_compile' ? null : getExtension(name);
          const renderer = createThreeRenderer(T, canvas, labels);
          renderer.dispose();
          await new Promise(resolve => setTimeout(resolve, 50));
        }""")
        assert not errors, errors
    print('Chromium: disposing immediately after shader warm-up leaves no stale callbacks.', flush=True)


def element_lighting(browser, base):
    """Each element's special lights the arena in its own colour, within every budget."""
    for quality in ('low', 'high'):
        with context(browser, quality) as ctx:
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            for element in ('fire', 'water', 'earth', 'lightning'):
                open_game(page, base)
                start_waves(page, element)
                combat(page, 30)
                special(page)
                pump(page, 16)
                active, budget = lights(page)
                assert budget == BUDGET[quality] and 1 <= active <= budget, (quality, element, active, budget)
                stats = data(page)
                assert ELEMENT_HEX[element] in stats['lightColors'], (quality, element, stats['lightColors'])
                assert int(stats['glowCards']) <= CARDS[quality], stats
            assert not errors, errors
    print('Chromium: element lights within Low and High budgets passed.', flush=True)


def quality_switching(browser, base):
    """Switching profiles mid-combat changes budgets, never shaders."""
    with context(browser, 'medium') as ctx:
        page = ctx.new_page()
        open_game(page, base)
        start_waves(page, 'fire')
        combat(page, 60)
        special(page)
        pump(page, 20)
        programs = data(page)['programs']
        page.locator('.graphics summary').click()
        for quality in ('low', 'high', 'ultra', 'auto', 'medium'):
            page.locator('#graphicsQuality').select_option(quality)
            combat(page, 24)
            special(page)
            pump(page, 18)
            stats = data(page)
            expected = stats['tier']
            assert expected == (quality if quality != 'auto' else stats['tier']), stats
            active, budget = lights(page)
            assert budget == BUDGET[stats['tier']] and active <= budget, (quality, stats)
        assert data(page)['programs'] == programs, 'quality switches compiled new shaders'
    print('Chromium: quality switching kept the shader set and light budgets passed.', flush=True)


def boss_lighting(browser, base):
    """Boss phases swap the environment, survive pause/resume and reset on a new run."""
    with context(browser, 'high') as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_game(page, base)
        start_boss(page)
        assert data(page)['environment'] == 'arena'
        awaken(page, .665)
        pump(page, 20)
        page.locator('#pause').click()
        pump(page, 10)
        page.locator('#pause').click()
        pump(page, 120)
        assert data(page)['environment'] == 'magma', data(page)
        active, _ = lights(page)
        assert active >= 1, 'the molten phase keeps its light'
        programs = data(page)['programs']
        awaken(page, .33)
        pump(page, 160)
        assert data(page)['environment'] == 'void', data(page)
        assert data(page)['programs'] == programs, 'boss lighting compiled new shaders'
        # A fresh run restores the arena's own light.
        page.evaluate('() => G.playerActions.start()')
        pump(page, 20)
        assert data(page)['environment'] == 'arena', data(page)
        assert not errors, errors
    print('Chromium: boss phase environments, pause/resume and replay reset passed.', flush=True)


def renderer_lifecycle(browser, base):
    """Renderer switches and context loss rebuild lighting without leaking resources."""
    with context(browser, 'medium') as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_game(page, base)
        start_waves(page, 'water')
        combat(page, 40)
        first = data(page)
        page.locator('.graphics summary').click()
        for _ in range(2):
            page.locator('#rendererChoice').select_option('2d')
            pump(page, 6)
            page.locator('#rendererChoice').select_option('3d')
            for _ in range(200):
                pump(page, 2)
                if page.evaluate("!document.querySelector('#arena3d').hidden && document.querySelector('#arena3d').dataset.lights"):
                    break
            combat(page, 40)
        again = data(page)
        # A rebuilt renderer holds the same textures (art, sky, three environments, glow);
        # geometry counts follow whichever effects are live, so allow a little play.
        assert again['textures'] == first['textures'], (first, again)
        assert abs(int(again['geometries']) - int(first['geometries'])) <= 3, (first, again)
        assert int(again['textures']) == 8, again
        page.evaluate("() => document.querySelector('#arena3d').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
        pump(page, 6)
        expect(page.locator('#graphicsStatus')).to_contain_text('context lost')
        page.locator('#rendererChoice').select_option('3d')
        for _ in range(200):
            pump(page, 2)
            if page.evaluate("!document.querySelector('#arena3d').hidden && document.querySelector('#arena3d').dataset.lights"):
                break
        combat(page, 30)
        special(page)
        pump(page, 16)
        assert lights(page)[0] >= 1, 'lights work after context loss'
        assert not errors, errors
    print('Chromium: renderer switching, context loss and resource disposal passed.', flush=True)


def extended_combat(browser, base):
    """A long fight with overlapping spells, specials, buddies and blends stays in budget."""
    with context(browser, 'high') as ctx:
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_game(page, base)
        start_waves(page, 'lightning')
        page.evaluate("() => { const {game} = G.getGameState(); game.buddy = 'cinderfox'; game.buddyTimer = 0; }")
        combat(page, 90)
        start = data(page)
        heap = page.evaluate('performance.memory ? performance.memory.usedJSHeapSize : 0')
        for round in range(14):
            combat(page, 30)
            if round % 2 == 0:
                special(page)
            page.evaluate("() => { const {game} = G.getGameState(); game.spawnLeft = Math.max(game.spawnLeft, 6); }")
            active, budget = lights(page)
            assert active <= budget == 3, (round, active, budget)
            assert int(data(page)['glowCards']) <= CARDS['high']
            if round == 7:
                middle = data(page)
        end = data(page)
        assert end['programs'] == start['programs'], ('new shaders during combat', start['programs'], end['programs'])
        # Effects upload their pooled geometry on first use; after that nothing accumulates.
        assert end['textures'] == start['textures'], (start, end)
        assert int(end['geometries']) <= int(middle['geometries']) + 1, (middle, end)
        grown = (page.evaluate('performance.memory ? performance.memory.usedJSHeapSize : 0') - heap) / 1048576
        assert grown < 12, f'heap grew {grown:.1f} MiB'
        assert not errors, errors
    print('Chromium: 600 frames of overlapping effects stayed within light, shader and memory budgets.', flush=True)


def tracking_priority(browser, base):
    """With the camera tracking, decorative light gives way; combat light stays."""
    with context(browser, 'high') as ctx:
        ctx.add_init_script(FAKE_CAMERA)
        ctx.route('https://cdn.jsdelivr.net/**', lambda route: route.fulfill(
            status=200, content_type='text/javascript', headers={'Access-Control-Allow-Origin': '*'}, body=FAKE_DETECTOR))
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_game(page, base)
        start_boss(page)
        hold = "() => { const boss = G.getGameState().game.enemies[0]; boss.wind = 0; boss.timer = 99; }"
        page.evaluate(hold)
        pump(page, 20)
        assert 'd55dff' in data(page)['lightColors'], 'the boss phase light shows without the camera'
        page.locator('#motionToggle').click()
        page.locator('#cameraStart').click()
        for _ in range(400):
            pump(page, 2)
            page.wait_for_timeout(10)
            if page.locator('#calProgress').get_attribute('aria-valuenow') == '100':
                break
        else:
            raise AssertionError('calibration did not finish')
        page.locator('#motionCollapse').click()
        if page.evaluate("G.getGameState().state") == 'paused':
            page.locator('#pause').click()

        def tracked_frames(count):
            # A tight batch of software draws starves the live captureStream
            # callbacks. Give the real camera adapter a new video
            # frame between simulated frames, without bypassing the watchdog.
            for _ in range(count):
                last = page.locator('#poseVideo').evaluate("video => video.currentTime")
                # The fallback adapter consumes the new frame inside pump.
                page.wait_for_function("t => document.getElementById('poseVideo').currentTime > t",
                                       arg=last, polling=10, timeout=5000)
                # Drain each submission now. Otherwise SwiftShader can queue
                # seconds of raster work and stall capture at the next draw.
                pump(page, 1, measure=True)
                assert page.evaluate("G.getGameState().state === 'play'"), page.locator('#motionStatus').text_content()

        page.evaluate(hold)
        tracked_frames(20)
        stats = data(page)
        assert 'd55dff' not in stats['lightColors'], ('decorative light kept while tracking', stats)
        assert int(stats['lightRequests']) >= 1
        page.evaluate("() => { const {game} = G.getGameState(); game.charge = 100; game.hp = 1e6; G.playerActions.act('special'); }")
        tracked_frames(16)
        assert lights(page)[0] >= 1, 'combat light stays while tracking'
        assert not errors, errors
    print('Chromium: camera tracking drops decorative light before combat light passed.', flush=True)


# --- Benchmark -----------------------------------------------------------------------------

def stats(samples):
    ordered = sorted(samples)
    pick = lambda q: ordered[min(len(ordered) - 1, int(q * len(ordered)))]
    return {'median': round(statistics.median(samples), 2), 'p95': round(pick(.95), 2), 'p99': round(pick(.99), 2), 'n': len(samples)}


def bench(browser, base, quality):
    result = {}
    with context(browser, quality, (1920, 1080)) as ctx:
        page = ctx.new_page()
        open_game(page, base)
        start_waves(page, 'fire')
        combat(page, 60)
        programs = data(page)['programs']
        result['combat'] = stats(combat(page, 180, True))
        result['combatCounters'] = data(page)
        result['combatNewPrograms'] = data(page)['programs'] - programs
        samples = []
        for element in ('fire', 'water', 'earth', 'lightning'):
            open_game(page, base)
            start_waves(page, element)
            combat(page, 48)
            special(page)
            pump(page, 9)
            samples += pump(page, 45, True)
        result['specials'] = stats(samples)
        result['specialCounters'] = data(page)
        open_game(page, base)
        start_boss(page)
        awaken(page, .665)
        result['bossAwakening'] = stats(pump(page, 140, True))
        result['bossCounters'] = data(page)
    return result


@contextmanager
def serve_dir(directory):
    handler = partial(test_motion.QuietHandler, directory=directory)
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def scenes(directory, quality):
    """One A/B sample: combat, a Lightning special and the first awakening, in a fresh browser."""
    with serve_dir(directory) as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'), args=GL_ARGS)
        with context(browser, quality, (1920, 1080)) as ctx:
            page = ctx.new_page()
            open_game(page, base)
            start_waves(page, 'fire')
            combat(page, 60)
            result = {'combat': combat(page, 150, True)}
            open_game(page, base)
            start_waves(page, 'lightning')
            combat(page, 48)
            special(page)
            pump(page, 6)
            result['special'] = pump(page, 40, True)
            open_game(page, base)
            start_boss(page)
            awaken(page, .665)
            result['boss'] = pump(page, 120, True)
        browser.close()
    return result


def interleaved(other, qualities, reps):
    """Alternate the other checkout and this one so machine drift hits both equally."""
    builds = {'before': os.path.abspath(other), 'after': os.path.dirname(os.path.abspath(__file__))}
    samples = {}
    for rep in range(reps):
        for quality in qualities:
            for build in ('before', 'after') if rep % 2 == 0 else ('after', 'before'):
                child = subprocess.run([sys.executable, __file__, '--scene', builds[build], quality],
                                       capture_output=True, text=True, check=True)
                result = json.loads(child.stdout.strip().splitlines()[-1])
                for scene, values in result.items():
                    samples.setdefault((quality, scene, build), []).extend(values)
    report = {}
    for quality in qualities:
        for scene in ('combat', 'special', 'boss'):
            row = {build: stats(samples[(quality, scene, build)]) for build in ('before', 'after')}
            row['overhead'] = round((row['after']['median'] / row['before']['median'] - 1) * 100, 1)
            report[f'{quality}/{scene}'] = row
    return report


if __name__ == '__main__':
    if '--scene' in sys.argv:
        directory, quality = sys.argv[sys.argv.index('--scene') + 1:][:2]
        print(json.dumps(scenes(directory, quality)))
        sys.exit()
    if '--ab' in sys.argv:
        other, qualities, *rest = sys.argv[sys.argv.index('--ab') + 1:]
        report = interleaved(other, qualities.split(','), int(rest[0]) if rest else 2)
        json.dump(report, open('lighting-ab.json', 'w'), indent=1)
        for key, row in report.items():
            print(f"{key:18} {row['before']['median']:7.1f} -> {row['after']['median']:7.1f} ms ({row['overhead']:+.1f}%)")
        sys.exit()
    with serve() as base, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'), args=GL_ARGS)
        if '--bench' in sys.argv:
            out = sys.argv[sys.argv.index('--bench') + 1]
            report = {quality: bench(browser, base, quality) for quality in ('low', 'medium', 'high', 'ultra')}
            json.dump(report, open(out, 'w'), indent=1)
            print(json.dumps({q: {k: v for k, v in r.items() if 'Counters' not in k} for q, r in report.items()}, indent=1))
        elif '--resources' in sys.argv:
            lighting_resources(browser, base)
            dispose_during_warmup(browser, base)
        else:
            for check in (lighting_resources, dispose_during_warmup, element_lighting, quality_switching,
                          boss_lighting, renderer_lifecycle, extended_combat, tracking_priority):
                check(browser, base)
            print('Lighting checks passed. Software WebGL timings only; see docs/lighting.md for device checks.')
        browser.close()
