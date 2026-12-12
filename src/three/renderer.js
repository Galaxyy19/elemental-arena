import { recentMoments, specialEvent } from '../presentation.js';
import { createDuelStage } from './duel.js';
import { BOSS_FORMS, bossAppearance } from '../boss.js';
import { awakeningShot, bossAtmosphere } from '../boss-cinematic.js';
import { healthPercent } from '../combat-display.js';
import { createArt } from './art.js';
import { createBossWorld } from './boss-world.js';
import { createBuddyArt } from './buddy-art.js';
import { showColossusForm } from './colossus-forms.js';
import { buildColosseum, PLAYER_Z, worldX, worldZ } from './colosseum.js';
import { createEffects } from './effects.js';
import { createSpecialWorld } from './special-world.js';

const QUALITY = { low: 0, medium: 1, high: 2 };
const TARGET_PIXELS = [380000, 790000, 1450000];
const INITIAL_DPR = [.79, 1, 1.45];
const ENEMY_NAMES = { caster: 'CASTER', charger: 'CHARGER', heavy: 'HEAVY', guardian: 'COLOSSEUM GUARDIAN' };

function pose(actor, { time, idle, cast = 0, guard = false, dodge = 0, special = 0, hit = 0, fall = 0, win = 0, wind = 0 }) {
  const { body, upper, arms, legs, helm, cape, shield } = actor;
  body.position.y = Math.sin(time * 3.6) * .027 * idle - fall * .19 + win * .10;
  body.rotation.z = -dodge * .22 + fall * 1.28;
  body.rotation.x = hit * -.27 + wind * .13;
  upper.rotation.y = -cast * .24 + special * .31;
  helm.rotation.y = wind * .13;
  cape.rotation.x = -.16 - Math.sin(time * 4) * .11 * idle - Math.abs(dodge) * .32;
  legs[0].rotation.x = -dodge * .22 + wind * .12;
  legs[1].rotation.x = dodge * .31;
  arms[0].rotation.z = -.15 - special * 1.33 - win * .80 - wind * .39 - (guard ? .31 : 0);
  arms[1].rotation.z = .16 + special * 1.22 + win * .80 + wind * .40 - (guard ? .25 : 0);
  arms[0].rotation.x = -(guard ? 1.23 : special * .77 + wind * .42);
  arms[1].rotation.x = -(guard ? .71 : cast * 1.71 + special * .72 + wind * 1.23);
  shield.visible = guard;
}

function labelLayer(T, container) {
  const point = new T.Vector3();
  let width = 0, height = 0;
  const enemies = Array.from({ length: 6 }, () => {
    const label = document.createElement('div');
    label.className = 'combat-label enemy';
    const title = document.createElement('span');
    title.className = 'enemy-name';
    const track = document.createElement('span');
    track.className = 'enemy-track';
    label.append(title, track);
    container.append(label);
    return { label, title };
  });
  const numbers = Array.from({ length: 24 }, () => {
    const element = document.createElement('div');
    element.className = 'combat-label';
    container.append(element);
    return element;
  });
  function project(label, camera, x, y, z, opacity, scale = 1) {
    point.set(x, y, z).project(camera);
    const hidden = point.z < -1 || point.z > 1 || Math.abs(point.x) > 1.02 || Math.abs(point.y) > 1.02;
    if (label.hidden !== hidden) label.hidden = hidden;
    if (hidden) return;
    label.style.transform = `translate3d(${(point.x * .5 + .5) * width}px,${(.5 - point.y * .5) * height}px,0) translate(-50%,-50%)`
      + (scale === 1 ? '' : ` scale(${scale.toFixed(2)})`);
    label.style.opacity = opacity;
  }
  return {
    size(nextWidth, nextHeight) { width = nextWidth; height = nextHeight; },
    sync(snapshot, camera) {
      const game = snapshot.state === 'play' && !snapshot.game?.bossAwakening ? snapshot.game : null;
      enemies.forEach(({ label, title }, i) => {
        const enemy = game?.enemies[i];
        if (!enemy || enemy.type === 'colossus') {
          if (!label.hidden) label.hidden = true;
          return;
        }
        const name = ENEMY_NAMES[enemy.type];
        const text = enemy.wind > 0 ? `! ${name}` : name;
        if (title.textContent !== text) title.textContent = text;
        const danger = String(enemy.wind > 0);
        if (label.dataset.danger !== danger) label.dataset.danger = danger;
        const value = healthPercent(enemy);
        const percent = `${value}%`;
        if (label.style.getPropertyValue('--enemy-hp') !== percent) {
          label.style.setProperty('--enemy-hp', percent);
          label.classList.toggle('enemy-low', value <= 25);
        }
        project(label, camera, worldX(enemy.x), enemy.type === 'guardian' ? 4.36 : 3.33, worldZ(enemy.y), 1);
      });
      numbers.forEach((label, i) => {
        const text = game?.texts[game.texts.length - 1 - i];
        if (!text) {
          if (!label.hidden) label.hidden = true;
          return;
        }
        const contents = String(text.t);
        if (label.textContent !== contents) label.textContent = contents;
        label.style.color = text.c;
        const ally = text.y > 220;
        // Numbers pop in, then settle; bigger hits print bigger.
        const value = typeof text.t === 'number' ? text.t : 0;
        const weight = value >= 80 ? 1.45 : value >= 40 ? 1.2 : 1;
        const pop = 1 + Math.max(0, text.life - .65) * 5;
        project(label, camera, worldX(text.x), (ally ? 2.55 : 3.95) + (1 - text.life / .8) * .85,
          ally ? PLAYER_Z : worldZ(text.y + 30), Math.min(1, text.life * 3.1), weight * pop);
      });
    },
    dispose() { container.replaceChildren(); }
  };
}

export function createThreeRenderer(T, canvas, labels) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 unavailable');

  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false });
  const art = createArt(T);
  let observer, overlay, duel;
  function dispose() {
    observer?.disconnect();
    overlay?.dispose();
    duel?.dispose();
    art.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  try {
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const scene = new T.Scene();
    scene.background = new T.Color(0x293d54);
    scene.fog = new T.FogExp2(0x394d65, .029);
    const hemi = new T.HemisphereLight(0xd4e6ff, 0x655365, 1.52);
    scene.add(hemi);
    const key = new T.DirectionalLight(0xffdfba, 2.68);
    key.position.set(-9, 16, 10);
    scene.add(key);
    const edge = new T.DirectionalLight(0xa3caff, 1.72);
    edge.position.set(9, 6, -12);
    scene.add(edge);

    const camera = new T.PerspectiveCamera(51, 1, .16, 95);
    const arena = buildColosseum(T, art, scene, () => { resize = true; });
    const specialWorld = createSpecialWorld(T, scene, art, key, edge);
    const bossWorld = createBossWorld(T, scene, art, key, edge, arena.backdrop);
    const effects = createEffects(T, scene, art);
    overlay = labelLayer(T, labels);
    const rigs = art.rigBatch(scene);
    const buddies = createBuddyArt(T, art);
    const players = {};
    for (const type of ['fire', 'water', 'earth', 'lightning']) {
      const actor = art.warrior(type);
      actor.root.visible = false;
      players[type] = actor;
    }
    duel = createDuelStage(T, art, labels);
    let duelMatch, duelResult, duelResultAt = 0, duelExcitement = 0, lastDuelRender;
    const enemies = new Map();
    const spares = new Map();
    let previousGame, previousState, previousChoice, previousSettings, endTime = 0, previewStart = 0;
    let previousLane = 1, dodgeSide = 0;
    let resize = true, tier = -1, autoTier = 1, requestedQuality, sampleTime, frameCount = 0;
    let budget = 0, aspect = 2, scale = 1, nextRender = 0, trackingBudget = false;
    let lastRender = -Infinity, previousRender, measured = 0, yieldToTracking = false;
    let lastTrackingScale = -Infinity;
    let excitement = 0, lastExcite, lastBossZ = worldZ(135);
    // Boss victory finale: the Colossus staggers and cracks apart, then dawn breaks.
    const FINALE = 3.4, SHATTER = 1.25;
    const bossVictory = game => game?.mode === 'boss' && game.won;
    let night = 0, nightGame;

    // Waves run from sunset into night: wave 1 is dusk, full night by about wave 23.
    function nightTarget(game) {
      if (!game || game.mode === 'boss') return 0;
      return Math.min(1, Math.max(0, (game.wave - 1) / 22)) * .9;
    }

    // How loudly the stands react: wave clears, specials, wins and big kills.
    function crowdTarget(game, state) {
      if (!game || (state === 'end' && !game.won)) return 0;
      if (game.won || game.breakTimer > 0) return 1;
      let target = game.specialFx > 0 ? .85 : 0;
      for (const moment of recentMoments(game)) {
        const age = game.time - moment.time;
        if (moment.kind !== 'kill' || age < 0 || age > .9) continue;
        target = Math.max(target, moment.type === 'guardian' || moment.type === 'colossus' ? 1 : .45);
      }
      return target;
    }
    observer = new ResizeObserver(() => { resize = true; });
    observer.observe(canvas);

    function reclaim(enemy, actor) {
      enemies.delete(enemy);
      const pool = spares.get(enemy.type) ?? [];
      if (pool.length < 5) pool.push(actor);
      spares.set(enemy.type, pool);
    }

    function syncEnemies(game, motion, endElapsed = 0) {
      for (const [enemy, actor] of enemies) {
        actor.present = false;
        if (!game) reclaim(enemy, actor);
      }
      if (!game) return;
      for (const enemy of game.enemies) {
        let actor = enemies.get(enemy);
        if (!actor) {
          actor = spares.get(enemy.type)?.pop() ?? art.warrior(enemy.type);
          enemies.set(enemy, actor);
          actor.born = game.time;
        }
        actor.present = true;
        actor.removed = undefined;
        const t = game.time, wind = enemy.wind > 0 ? 1 - Math.min(1, enemy.wind / (enemy.windMax ?? 1.2)) : 0;
        const entrance = Math.max(0, 1 - (t - actor.born) * 3.3);
        const charge = enemy.type === 'charger' ? wind * wind * (motion ? .77 : .38) : 0;
        actor.root.position.set(worldX(enemy.x), .045, worldZ(enemy.y) - entrance * 1.62 + charge);
        pose(actor, { time: t + enemy.lane, idle: motion ? 1 : 0, wind, cast: wind,
          hit: enemy.flash / .13, dodge: entrance * .24 });
        if (actor.crown) {
          const phase = bossAppearance(game);
          const shift = game.bossAwakening;
          const time = t + (game.bossSceneTime ?? 0) + (shift?.elapsed ?? 0);
          showColossusForm(actor, phase, time, motion);
          actor.crown.rotation.y = motion ? time * (shift ? 3.4 : .89) : .2;
          actor.crown.position.y = .61 + (motion ? Math.sin(time * 3.4) * .055 : 0) + wind * .18;
          if (motion && phase === 3) actor.body.position.y += .18 + Math.sin(time * 2.4) * .065;
          if (shift && motion) {
            const p = shift.elapsed / shift.duration, reveal = BOSS_FORMS[shift.phase - 1].reveal;
            const gather = p < reveal ? Math.sin(p / reveal * Math.PI / 2) : 0;
            const released = (p - reveal) / (1 - reveal);
            const molten = shift.phase === 2;
            const release = p >= reveal ? Math.sin(released * Math.PI) ** (molten ? .66 : 1.3) : 0;
            actor.body.position.y += -.25 * gather + release * (molten ? .39 : .88);
            actor.body.rotation.x += .37 * gather - .16 * release;
            actor.helm.rotation.x = .31 * gather - .20 * release;
            actor.arms[0].rotation.z += .31 * gather - 1.32 * release;
            actor.arms[1].rotation.z += -.31 * gather + 1.32 * release;
            actor.arms[0].rotation.x -= .66 * gather + .48 * release;
            actor.arms[1].rotation.x -= .66 * gather + .48 * release;
          } else actor.helm.rotation.x = 0;
        }
      }
      for (const [enemy, actor] of enemies) {
        if (actor.present) continue;
        // The defeated Colossus holds its ground, shuddering, until the finale shatters it.
        if (actor.crown && game.won && endElapsed < SHATTER) {
          const shake = motion ? Math.sin(endElapsed * 61) * .09 * (endElapsed / SHATTER) : 0;
          actor.root.position.x = shake;
          pose(actor, { time: game.time, idle: 0, hit: 1, wind: .4 + endElapsed / SHATTER * .6, cast: 0 });
          actor.body.position.y -= endElapsed / SHATTER * .35;
          continue;
        }
        actor.removed ??= game.time;
        const fall = (game.time + endElapsed - actor.removed) / .43;
        if (fall >= 1 || !motion) reclaim(enemy, actor);
        else pose(actor, { time: game.time, idle: 0, fall, hit: 1 - fall });
      }
    }

    function size(currentTier) {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      overlay.size(width, height);
      const cap = Math.sqrt(TARGET_PIXELS[currentTier] / (width * height));
      const ratio = Math.min(devicePixelRatio, INITIAL_DPR[currentTier], cap) * scale * (trackingBudget ? .79 : 1);
      renderer.setDrawingBufferSize(width, height, ratio);
      resize = false;
    }

    function syncPlayer(time, snapshot, settings) {
      const { game, state, chosen } = snapshot;
      for (const [key, actor] of Object.entries(players)) actor.root.visible = key === chosen;
      const hero = players[chosen];
      const reduced = settings.reduced;
      if (!game) {
        hero.root.position.set(aspect >= 1.15 ? 2.55 : 0, .055, 3.0);
        hero.root.rotation.y = -.26 + (reduced ? 0 : (time - previewStart) * .44);
        hero.root.scale.setScalar(aspect >= 1.15 ? 1.30 : .94);
        pose(hero, { time, idle: reduced ? 0 : 1 });
        return;
      }
      hero.root.scale.setScalar(1);
      if (game.lane !== previousLane) {
        dodgeSide = Math.sign(game.lane - previousLane);
        previousLane = game.lane;
      }
      const cast = game.shots.find(shot => shot.kind === 'player');
      hero.root.position.set(worldX(game.x), .045, PLAYER_Z);
      hero.root.rotation.y = Math.PI + (!reduced ? dodgeSide * game.dodge * .35 : 0);
      const event = specialEvent(game);
      const special = event ? Math.sin(Math.min(1, game.specialFx / event.duration) * Math.PI * .78) : 0;
      pose(hero, {
        time: game.time, idle: reduced ? 0 : 1, cast: cast ? 1 - cast.life / cast.duration : 0,
        guard: game.block, dodge: reduced ? 0 : dodgeSide * game.dodge / .27,
        special, hit: game.hit / .25, win: game.won ? Math.min(1, (time - endTime) * 3) : game.breakTimer > 0 ? Math.min(1, game.breakTimer * 3) : 0,
        fall: state === 'end' && !game.won ? Math.min(1, (time - endTime) * (reduced ? 20 : 2.15)) : 0
      });
    }

    function aim(time, snapshot, settings) {
      const presentation = !snapshot.game;
      const boss = snapshot.game?.mode === 'boss';
      const viewBack = (aspect < 1.05 ? 17.4 : aspect < 1.55 ? 15.2 : 13.5) + (boss ? .85 : 0);
      const shake = !settings.reduced && settings.shake && snapshot.state === 'play'
        ? (snapshot.game?.hit ?? 0) * .22 + (snapshot.game?.specialFx ?? 0) * .078 : 0;
      const shot = settings.reduced ? null : awakeningShot(snapshot.game?.bossAwakening);
      const zoom = presentation || shot ? 1 : aspect < 1.55 ? 1.04 : 1.08;
      if (zoom !== camera.zoom) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
      if (presentation) {
        camera.position.set(0, 3.8, aspect >= 1.15 ? 10.8 : 11.6);
        camera.lookAt(aspect >= 1.15 ? -.95 : 0, aspect >= 1.15 ? 1.65 : .2, .3);
      } else {
        camera.position.set(Math.sin(time * 83) * shake, 5.85 + Math.cos(time * 63) * shake, viewBack);
        const game = snapshot.game;
        if (!settings.reduced && game && !shot && snapshot.state !== 'end') {
          // Wave intro: start high and wide, then settle into the combat view over one second.
          if (game.waveText > 1) {
            const s = Math.min(1, game.waveText - 1);
            const ease = s * s * (3 - 2 * s);
            camera.position.y += ease * 2.1;
            camera.position.z += ease * 3.2;
            camera.position.x += Math.sin(ease * Math.PI) * 1.4;
          }
          // Impact punch: a short dolly toward the arena on kills and perfect blocks.
          if (settings.shake) {
            let punch = 0;
            for (const moment of recentMoments(game)) {
              const age = game.time - moment.time;
              if (age < 0 || age > .2 || moment.kind === 'spawn') continue;
              const strength = moment.kind === 'perfect' ? .55 : moment.type === 'guardian' || moment.type === 'colossus' ? .7 : .3;
              punch = Math.max(punch, strength * (1 - age / .2) ** 2);
            }
            camera.position.z -= punch;
            camera.position.y -= punch * .25;
          }
        }
        if (shot) {
          const z = worldZ(snapshot.game.enemies[0].y);
          camera.position.x += shot.side;
          camera.position.y += shot.height;
          camera.position.z += (z + (aspect < 1.15 ? 10.8 : 9.65) - viewBack) * shot.push;
          camera.lookAt(0, 2.24 + shot.aim + .30 * shot.push, -2.1 + (z + 2.1) * shot.push);
          camera.rotateZ(shot.roll);
        } else camera.lookAt(0, boss ? 2.24 : 1.17, -2.1);
      }
      camera.updateMatrixWorld();
    }

    // Local Versus. The duel camera sits a little higher and further back than the
    // single-player view so both fighters and every lane warning stay in frame.
    function aimDuel(match, settings, time) {
      // Higher than the single-player view, so P2 stays visible over P1's shoulders even
      // when both fighters share a lane, and every lane warning stays in frame.
      const portrait = aspect < 1.05, square = aspect < 1.55;
      const viewBack = portrait ? 16.8 : square ? 14.2 : 12.4;
      const height = portrait ? 10.2 : square ? 8.6 : 7.7;
      const hit = Math.max(...match.players.map(player => player.hit));
      const shake = !settings.reduced && settings.shake && match.phase === 'fight' ? hit * .18 : 0;
      const zoom = portrait ? 1 : 1.06;
      if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
      camera.position.set(Math.sin(time * 83) * shake, height + Math.cos(time * 63) * shake, viewBack);
      camera.lookAt(0, .9, portrait ? -.4 : -1.5);
      camera.updateMatrixWorld();
    }

    function renderDuel(time, match, settings, prioritizeTracking) {
      const seconds = time / 1000;
      const changed = match !== duelMatch || previousState !== 'versus' || settings !== previousSettings || match.result !== duelResult;
      const still = match.paused || match.phase === 'setup';
      const cap30 = tier === 0 || match.phase !== 'fight';
      const reserveFrame = prioritizeTracking && yieldToTracking;
      yieldToTracking = false;
      if (!changed && (reserveFrame || (!resize && (still || (cap30 && time - lastRender < 30) || time < nextRender)))) return;
      const workStarted = performance.now();
      if (previousState !== 'versus') {
        // Leaving single player: clear its actors and effects state.
        syncEnemies(null, false);
        for (const actor of Object.values(players)) actor.root.visible = false;
        specialWorld.setNight(0);
        hemi.intensity = 1.52;
        key.intensity = 2.68;
        specialWorld.update(null, tier, settings.reduced);
        bossWorld.update(null);
        previousGame = undefined;
      }
      if (match.result !== duelResult) {
        duelResult = match.result;
        duelResultAt = seconds;
      }
      duelMatch = match;
      previousState = 'versus';
      previousSettings = settings;
      lastRender = time;
      if (resize) size(tier);
      const step = lastDuelRender === undefined ? 0 : Math.min(.1, seconds - lastDuelRender);
      lastDuelRender = seconds;
      // The stands roar for a round win and murmur during a close fight.
      const target = match.result ? 1 : match.phase === 'fight' ? .12 : 0;
      duelExcitement += (target - duelExcitement) * Math.min(1, step * 4);
      arena.animate(settings.reduced ? 0 : match.time, tier, settings.reduced, duelExcitement, 0);
      const roots = duel.sync(match, seconds, settings, pose, duelResultAt);
      rigs.begin();
      for (const root of roots) rigs.add(root);
      rigs.end();
      effects.sync(null, null, tier, settings.reduced, -1, 0, 0, match);
      aimDuel(match, settings, match.time);
      overlay.sync({ state: 'versus' }, camera);
      duel.labels(match, camera, canvas.clientWidth, canvas.clientHeight, settings.reduced);
      const started = performance.now();
      renderer.render(scene, camera);
      const cpu = performance.now() - started;
      nextRender = cpu > 22 ? performance.now() + Math.min(52, cpu * .85) : 0;
      const frameWork = performance.now() - workStarted;
      yieldToTracking = prioritizeTracking && (budget > 50 || frameWork > 20 || (budget > 34 && frameWork > 9));
    }

    function render(time, snapshot, settings, motionActive) {
      const prioritizeTracking = settings.quality === 'auto' && motionActive;
      if (prioritizeTracking !== trackingBudget) {
        trackingBudget = prioritizeTracking;
        resize = true;
      }
      if (settings.quality !== requestedQuality) {
        requestedQuality = settings.quality;
        autoTier = 1;
        budget = 0;
        scale = 1;
        resize = true;
        sampleTime = undefined;
        frameCount = 0;
      }
      // Measure the host animation loop, including MediaPipe when active.
      if (sampleTime === undefined) sampleTime = time;
      frameCount++;
      if (time - sampleTime >= 1500) {
        const ms = (time - sampleTime) / Math.max(1, frameCount - 1);
        canvas.dataset.frameMs = ms.toFixed(1);
        if (settings.quality === 'auto') {
          budget = budget ? budget * .55 + ms * .45 : ms;
          if (budget > 23 && autoTier > 0) autoTier--;
          else if (budget > 27 && autoTier === 0 && scale > .58) {
            scale = Math.max(.58, scale * .83);
            resize = true;
          } else if (budget < 18) {
            if (scale < 1) {
              scale = Math.min(1, scale + .12);
              resize = true;
            } else if (autoTier < 2) autoTier++;
          }
        }
        sampleTime = time;
        frameCount = 1;
      }
      const nextTier = trackingBudget ? 0 : QUALITY[settings.quality] ?? autoTier;
      if (nextTier !== tier) {
        tier = nextTier;
        resize = true;
        canvas.dataset.tier = ['low', 'medium', 'high'][tier];
      }
      if (snapshot.versus) {
        renderDuel(time, snapshot.versus, settings, prioritizeTracking);
        return;
      }
      if (previousState === 'versus') duel.hide();
      const changed = snapshot.game !== previousGame || snapshot.state !== previousState
        || snapshot.chosen !== previousChoice || settings !== previousSettings;
      const cap30 = snapshot.state !== 'play' || settings.quality === 'low'
        || (settings.quality === 'auto' && tier === 0);
      const staticView = snapshot.state === 'paused' || snapshot.state === 'upgrade'
        || snapshot.state === 'mode' || (snapshot.state === 'menu' && settings.reduced)
        || (snapshot.state === 'end' && time / 1000 - endTime > (bossVictory(snapshot.game) ? FINALE : .53));
      const reserveFrame = prioritizeTracking && yieldToTracking;
      yieldToTracking = false;
      if (!changed && (reserveFrame || (!resize && (staticView || (cap30 && time - lastRender < 30) || time < nextRender)))) return;
      const workStarted = performance.now();
      lastRender = time;
      if (resize) size(tier);
      const seconds = time / 1000;
      if (snapshot.game !== previousGame) {
        syncEnemies(null, false);
        previousLane = snapshot.game?.lane ?? 1;
      }
      if (snapshot.state === 'end' && previousState !== 'end') endTime = seconds;
      if (snapshot.chosen !== previousChoice || (snapshot.state === 'menu' && previousState !== 'menu')) {
        previewStart = seconds;
      }
      previousChoice = snapshot.chosen;
      previousSettings = settings;
      previousGame = snapshot.game;
      previousState = snapshot.state;
      const activeTime = snapshot.game ? snapshot.game.time : seconds;
      const step = lastExcite === undefined ? 0 : Math.min(.1, seconds - lastExcite);
      lastExcite = seconds;
      // Ease toward the wave's time of day during the break; snap on a new run or menu.
      const targetNight = nightTarget(snapshot.game);
      if (nightGame !== snapshot.game) { nightGame = snapshot.game; night = targetNight; }
      else night += (targetNight - night) * Math.min(1, step * .8);
      specialWorld.setNight(night);
      hemi.intensity = 1.52 - night * .5;
      key.intensity = 2.68 - night * .95;
      specialWorld.update(snapshot.game, tier, settings.reduced);
      const world = bossAtmosphere(snapshot.game);
      const finale = bossVictory(snapshot.game) && snapshot.state === 'end' ? seconds - endTime : -1;
      if (world) {
        const { bossSceneTime = 0, bossAwakening, enemies: [boss] } = snapshot.game;
        if (boss) lastBossZ = worldZ(boss.y);
        if (finale >= 0) world.dawn = Math.min(1, Math.max(0, (finale - SHATTER) / 1.6));
        bossWorld.update(world, activeTime + bossSceneTime + (bossAwakening?.elapsed ?? 0) + Math.max(0, finale),
          tier, settings.reduced, lastBossZ);
      } else bossWorld.update(null);
      excitement += (crowdTarget(snapshot.game, snapshot.state) - excitement) * Math.min(1, step * 4);
      arena.animate(settings.reduced ? 0 : activeTime, tier, settings.reduced, excitement, night);
      syncPlayer(seconds, snapshot, settings);
      syncEnemies(snapshot.game, !settings.reduced, snapshot.game?.won ? seconds - endTime : 0);
      rigs.begin();
      rigs.add(players[snapshot.chosen].root);
      for (const actor of enemies.values()) rigs.add(actor.root);
      buddies.sync(snapshot.game, rigs, settings.reduced);
      rigs.end();
      effects.sync(snapshot.game, snapshot.chosen, tier, settings.reduced, finale, SHATTER, lastBossZ);
      aim(activeTime, snapshot, settings);
      overlay.sync(snapshot, camera);
      const started = performance.now();
      renderer.render(scene, camera);
      const cpu = performance.now() - started;
      // An expensive submission yields extra time to simulation, camera inference
      // and browser input before issuing another draw on a congested main thread.
      nextRender = cpu > 22 ? performance.now() + Math.min(52, cpu * .85) : 0;
      // A late animation callback can already be past nextRender. Leave a
      // separate callback for camera inference when Auto detects contention.
      const frameWork = performance.now() - workStarted;
      // The host interval also catches GPU backpressure after a quick CPU submission.
      yieldToTracking = prioritizeTracking && (budget > 50 || frameWork > 20 || (budget > 34 && frameWork > 9));
      if (prioritizeTracking && frameWork > 23 && scale > .58 && time - lastTrackingScale >= 300) {
        scale = Math.max(.58, scale * .82);
        lastTrackingScale = time;
        resize = true;
      }
      measured = previousRender === undefined ? cpu : measured * .94 + cpu * .06;
      if (previousRender === undefined || time - previousRender >= 500) {
        previousRender = time;
        canvas.dataset.drawCalls = renderer.info.render.calls;
        canvas.dataset.triangles = renderer.info.render.triangles;
        canvas.dataset.geometries = renderer.info.memory.geometries;
        canvas.dataset.textures = renderer.info.memory.textures;
        canvas.dataset.submitMs = measured.toFixed(1);
        canvas.dataset.buffer = `${canvas.width}×${canvas.height}`;
      }
    }
    return { render, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
