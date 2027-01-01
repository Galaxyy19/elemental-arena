import { guardState, protecting, recoil, castPose, recentMoments, specialEvent, specialWorld as readSpecialWorld } from '../presentation.js';
import { createDuelStage } from './duel.js';
import { BOSS_FORMS, bossAppearance } from '../boss.js';
import { bossAtmosphere } from '../boss-cinematic.js';
import { healthPercent } from '../combat-display.js';
import { createArt } from './art.js';
import { createBossWorld } from './boss-world.js';
import { createBuddyArt } from './buddy-art.js';
import { showColossusForm } from './colossus-forms.js';
import { buildColosseum, PLAYER_Z, worldX, worldZ } from './colosseum.js';
import { createEffects } from './effects.js';
import { createSpecialWorld } from './special-world.js';
import { frameCamera } from './camera-rig.js';
import { createAdaptiveQuality, GRAPHICS_PROFILES } from '../graphics-quality.js';
import { createGpuTimer } from './gpu-timer.js';
import { createLighting } from './lighting.js';
import { forgetRift, riftDefeat, riftPose, riftTier, trackRift } from '../rift-motion.js';
import { poseRift, RIFT_TYPES, setRiftTier } from './rift-enemies.js';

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
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'default' });
  if (!gl) throw new Error('WebGL 2 unavailable');

  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false });
  const timer = createGpuTimer(gl);
  const diagnostics = canvas.ownerDocument?.getElementById('showPerformance');
  function stopTiming() {
    timer.reset();
    delete canvas.dataset?.gpuMs;
  }
  diagnostics?.addEventListener('change', stopTiming);
  let art, observer, overlay, duel, removeResize, lighting;
  function dispose() {
    observer?.disconnect();
    removeResize?.();
    overlay?.dispose();
    duel?.dispose();
    diagnostics?.removeEventListener('change', stopTiming);
    stopTiming();
    lighting?.dispose();
    art?.dispose();
    renderer.dispose();
    if (!gl.isContextLost?.()) renderer.forceContextLoss();
  }

  try {
    art = createArt(T);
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
    const lights = { hemi, key };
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
    const enemies = new Map();
    const spares = new Map();
    duel = createDuelStage(T, art, labels);
    // Upgrade every lit material before the first frame so no shader compiles mid-combat.
    lighting = createLighting(T, renderer, scene, { torches: arena.torches, cardPlane: art.geo.plane });
    for (const [material, role] of art.lit) lighting.patch(material, role);
    art.onLit = (material, role) => lighting.patch(material, role);
    // Compile every lit shader now: the Colossus and companions are otherwise built, and
    // their programs compiled, the first time they appear.
    {
      const colossus = art.warrior('colossus');
      spares.set('colossus', [colossus]);
      rigs.begin();
      for (const actor of Object.values(players)) {
        actor.root.visible = true;
        rigs.add(actor.root);
        actor.root.visible = false;
      }
      rigs.add(colossus.root);
      // One of each Rift enemy with every tier part showing, so their batches and shaders
      // exist before the first wave.
      for (const type of RIFT_TYPES) {
        const actor = art.enemy(type);
        setRiftTier(actor, 3);
        rigs.add(actor.root);
        setRiftTier(actor, 0);
        spares.set(type, [actor]);
      }
      buddies.prewarm(rigs);
      rigs.end();
      // Queue both variants. Three's compileAsync also polls them with a timer that
      // can outlive the renderer if the player switches modes or WebGL is lost.
      lighting.warm(() => renderer.compile(scene, camera));
      rigs.begin();
      rigs.end();
    }
    let duelMatch, duelResult, duelResultAt = 0, duelExcitement = 0, lastDuelRender;
    let previousGame, previousState, previousChoice, previousSettings, endTime = 0, previewStart = 0;
    let previousLane = 1, dodgeSide = 0;
    const adaptive = createAdaptiveQuality({ cores: navigator.hardwareConcurrency,
      memoryGB: navigator.deviceMemory, maxTextureSize: renderer.capabilities.maxTextureSize });
    let sceneryTier, atmosphere;
    let resize = true, tier = -1, profile, requestedQuality, width = 0, height = 0;
    let aspect = 2, scale = 1, nextRender = 0, trackingBudget = false, lastDpr;
    let lastRender = -Infinity, metricsAt, metricsFrames = 0, measured = 0, yieldToTracking = false;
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
    const invalidateSize = () => { resize = true; };
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(invalidateSize);
      observer.observe(canvas);
    }
    addEventListener('resize', invalidateSize);
    document.addEventListener('fullscreenchange', invalidateSize);
    removeResize = () => {
      removeEventListener('resize', invalidateSize);
      document.removeEventListener('fullscreenchange', invalidateSize);
    };

    function reclaim(enemy, actor) {
      enemies.delete(enemy);
      if (actor.rift) forgetRift(actor.rift);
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
          actor = spares.get(enemy.type)?.pop()
            ?? (RIFT_TYPES.includes(enemy.type) ? art.enemy(enemy.type) : art.warrior(enemy.type));
          enemies.set(enemy, actor);
          actor.born = game.time;
        }
        actor.present = true;
        actor.removed = undefined;
        const t = game.time, wind = enemy.wind > 0 ? 1 - Math.min(1, enemy.wind / (enemy.windMax ?? 1.2)) : 0;
        const charge = enemy.type === 'charger' ? wind * wind * (motion ? .77 : .38) : 0;
        if (actor.rift) {
          // Rift enemies: entrance, idle, wind-up, follow-through and flinch, all derived
          // from the gameplay state (rift-motion.js).
          trackRift(actor.rift, enemy, t);
          riftPose(actor.rift, enemy, t, motion, actor.pose);
          actor.pose.damage = enemy.hp <= enemy.max * .25 ? 2 : enemy.hp <= enemy.max * .5 ? 1 : 0;
          setRiftTier(actor, riftTier(game.wave));
          actor.baseZ = worldZ(enemy.y) + charge;
          actor.root.position.set(worldX(enemy.x), .045, actor.baseZ);
          poseRift(actor, actor.pose);
          continue;
        }
        const entrance = Math.max(0, 1 - (t - actor.born) * 3.3);
        actor.root.position.set(worldX(enemy.x), .045, worldZ(enemy.y) - entrance * 1.62 + charge);
        pose(actor, { time: t + enemy.lane, idle: motion ? 1 : 0, wind, cast: wind,
          hit: enemy.flash / .13, dodge: entrance * .24 });
        if (actor.crown) {
          const phase = bossAppearance(game);
          const shift = game.bossAwakening;
          const time = t + (game.bossSceneTime ?? 0) + (shift?.elapsed ?? 0);
          showColossusForm(actor, phase, time, motion);
          actor.reactor.rotation.z = motion ? time * (.38 + phase * .17) + wind * 1.5 : 0;
          actor.reactor.scale.setScalar(1 + wind * .25 + enemy.flash * .64);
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
        if (actor.rift) {
          // Each type falls its own way, from the pose it was in when it left play.
          const fall = riftDefeat(enemy.type, actor.removed, game.time + endElapsed, motion);
          if (fall >= 1) reclaim(enemy, actor);
          else {
            actor.root.position.y = .045;
            actor.root.position.z = actor.baseZ;
            poseRift(actor, actor.pose, Math.max(0, fall));
          }
          continue;
        }
        const fall = (game.time + endElapsed - actor.removed) / .43;
        if (fall >= 1 || !motion) reclaim(enemy, actor);
        else pose(actor, { time: game.time, idle: 0, fall, hit: 1 - fall });
      }
    }

    function size() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      aspect = width / height;
      overlay.size(width, height);
      const { pixels, dpr } = GRAPHICS_PROFILES[profile];
      const cap = Math.sqrt(pixels / (width * height));
      const ratio = Math.min(devicePixelRatio, dpr, cap) * scale * (trackingBudget ? .79 : 1);
      const bufferWidth = Math.floor(width * ratio), bufferHeight = Math.floor(height * ratio);
      if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
        renderer.setDrawingBufferSize(width, height, ratio);
      }
      resize = false;
    }

    function syncPlayer(time, snapshot, settings, death) {
      const { game, state, chosen } = snapshot;
      for (const [key, actor] of Object.entries(players)) actor.root.visible = key === chosen;
      const hero = players[chosen];
      const reduced = settings.reduced;
      hero.helm.rotation.x = 0;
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
      hero.root.position.set(worldX(game.x), .045, PLAYER_Z);
      hero.root.rotation.y = Math.PI + (!reduced ? dodgeSide * game.dodge * .35 : 0);
      const defense = guardState(game);
      const guard = protecting(game);
      const rise = reduced ? 1 : Math.min(1, (game.time - (defense?.raised ?? -Infinity)) / .13);
      hero.shield.scale.set(1.28, .42 + .68 * (1 - (1 - rise) ** 3), 1);
      const kick = reduced ? 0 : recoil(game);
      const event = specialEvent(game);
      const special = event ? Math.sin(Math.min(1, game.specialFx / event.duration) * Math.PI * .78) : 0;
      const cast = guard ? 0 : castPose(game);
      pose(hero, {
        time: game.time, idle: reduced ? 0 : 1, cast,
        guard, dodge: reduced ? 0 : dodgeSide * game.dodge / .27,
        special, hit: kick * 1.32, win: game.won ? Math.min(1, (time - endTime) * 3) : game.breakTimer > 0 ? Math.min(1, game.breakTimer * 3) : 0,
      });
      if (death < 0) {
        // Open the elbow past the silhouette for the rear gameplay camera.
        if (!reduced) {
          hero.arms[1].rotation.z += cast * .61;
          hero.upper.rotation.y += cast * .53;
        }
        if (kick) hero.body.rotation.z += defense.hit.side * kick * .21;
        return;
      }
      // The simulation has stopped. Fall to the knees, then pitch forward
      // on the presentation clock, overriding cast, guard and dodge together.
      const drop = Math.min(1, death * 1.8);
      const bow = Math.max(0, (death - .24) / .76);
      const settle = bow * bow * (3 - 2 * bow);
      pose(hero, { time: 0, idle: 0 });
      hero.body.position.y = -.56 * drop * drop;
      hero.body.rotation.x = -.22 * (1 - drop) + settle * .61;
      hero.helm.rotation.x = .48 * drop;
      hero.legs[0].rotation.x = -.94 * drop;
      hero.legs[1].rotation.x = -.71 * drop;
      hero.arms[1].rotation.x = -.65 * (1 - settle);
    }

    function renderDuel(time, seconds, match, settings, prioritizeTracking) {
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
      if (resize) size();
      const step = lastDuelRender === undefined ? 0 : Math.min(.1, seconds - lastDuelRender);
      lastDuelRender = seconds;
      // The stands roar for a round win and murmur during a close fight.
      const target = match.result ? 1 : match.phase === 'fight' ? .12 : 0;
      duelExcitement += (target - duelExcitement) * Math.min(1, step * 4);
      arena.animate(settings.reduced ? 0 : match.time, sceneryTier, settings.reduced, duelExcitement, 0);
      hemi.intensity = 1.52;
      key.intensity = 2.68;
      const roots = duel.sync(match, seconds, settings, pose, duelResultAt);
      rigs.begin();
      for (const root of roots) rigs.add(root);
      rigs.end();
      effects.sync(null, null, tier, settings.reduced, -1, 0, 0, match, settings.impactRays);
      const cameraMode = frameCamera(camera, aspect, { versus: match }, settings);
      if (canvas.dataset.camera !== cameraMode) canvas.dataset.camera = cameraMode;
      lighting.update({ game: null, duel: match, profile, reduced: settings.reduced, tracking: prioritizeTracking, atmosphere,
        scale, finale: -1, bossZ: 0, time: seconds, night: 0, world: null }, camera, lights);
      overlay.sync({ state: 'versus' }, camera);
      duel.labels(match, camera, width, height, settings.reduced);
      submit(time, workStarted, prioritizeTracking);
    }

    function submit(time, workStarted, prioritizeTracking) {
      const started = performance.now();
      const timing = diagnostics?.checked && timer.begin(time);
      try {
        renderer.render(scene, camera);
      } finally {
        if (timing) timer.end();
      }
      const finished = performance.now();
      const cpu = finished - started;
      // Let pose inference and browser input run before another expensive submission.
      nextRender = cpu > 22 ? finished + Math.min(52, cpu * .85) : 0;
      const frameWork = finished - workStarted;
      yieldToTracking = prioritizeTracking
        && (adaptive.interval > 50 || frameWork > 20 || (adaptive.interval > 34 && frameWork > 9));
      measured = metricsAt === undefined ? cpu : measured * .94 + cpu * .06;
      if (metricsAt === undefined || time - metricsAt >= 500) {
        if (metricsAt !== undefined) {
          canvas.dataset.renderFps = (metricsFrames * 1000 / (time - metricsAt)).toFixed(1);
        }
        metricsAt = time;
        metricsFrames = 0;
        canvas.dataset.frameMs = adaptive.interval.toFixed(1);
        canvas.dataset.drawCalls = renderer.info.render.calls;
        canvas.dataset.triangles = renderer.info.render.triangles;
        canvas.dataset.geometries = renderer.info.memory.geometries;
        canvas.dataset.textures = renderer.info.memory.textures;
        canvas.dataset.submitMs = measured.toFixed(1);
        canvas.dataset.particles = effects.instances + arena.particles;
        if (diagnostics?.checked) canvas.dataset.gpuMs = timer.ms?.toFixed(2) ?? '';
        canvas.dataset.programs = renderer.info.programs?.length ?? 0;
        const light = lighting.stats;
        canvas.dataset.lights = `${light.active}/${light.budget}`;
        canvas.dataset.lightRequests = light.requested;
        canvas.dataset.glowCards = light.cards;
        canvas.dataset.lightColors = light.colors;
        canvas.dataset.environment = light.environment;
        canvas.dataset.environmentMs = light.environmentMs;
        canvas.dataset.buffer = `${canvas.width}×${canvas.height}`;
      }
      metricsFrames++;
    }

    let defeatSettled = false;
    function render(time, snapshot, settings, motionActive) {
      // Loss is synchronous, but the browser queues webglcontextlost. Leave
      // the switch to Classic to the listener even if a frame runs in between.
      if (gl.isContextLost()) return;
      const seconds = snapshot.presentationTime ?? time / 1000;
      if (lastDpr !== devicePixelRatio) {
        lastDpr = devicePixelRatio;
        resize = true;
      }
      const prioritizeTracking = motionActive;
      const automatic = settings.quality === 'auto';
      const budgetForTracking = automatic && motionActive;
      if (budgetForTracking !== trackingBudget) {
        trackingBudget = budgetForTracking;
        resize = true;
      }
      if (settings.quality !== requestedQuality) {
        requestedQuality = settings.quality;
        adaptive.reset();
      }
      const active = snapshot.state === 'play' || Boolean(snapshot.versus && !snapshot.versus.paused
        && snapshot.versus.phase === 'fight');
      adaptive.observe(time, active, budgetForTracking);
      const nextProfile = automatic ? adaptive.profile(budgetForTracking) : settings.quality;
      const nextScale = automatic ? adaptive.scale : 1;
      if (nextProfile !== profile || nextScale !== scale) {
        profile = nextProfile;
        scale = nextScale;
        tier = GRAPHICS_PROFILES[profile].tier;
        canvas.dataset.tier = profile;
        resize = true;
      }
      sceneryTier = automatic && adaptive.trimmed ? 0 : tier;
      atmosphere = settings.atmosphere !== false && !(automatic && adaptive.trimmed);
      if (snapshot.versus) {
        renderDuel(time, seconds, snapshot.versus, settings, prioritizeTracking);
        return;
      }
      if (previousState === 'versus') duel.hide();
      const changed = snapshot.game !== previousGame || snapshot.state !== previousState
        || snapshot.chosen !== previousChoice || settings !== previousSettings;
      const cap30 = snapshot.state !== 'play' || settings.quality === 'low'
        || (settings.quality === 'auto' && tier === 0);
      const atRest = snapshot.state === 'end' && (snapshot.game.won
        ? seconds - endTime > (bossVictory(snapshot.game) ? FINALE : .53)
        : defeatSettled);
      const staticView = atRest || snapshot.state === 'paused' || snapshot.state === 'upgrade'
        || snapshot.state === 'mode' || (snapshot.state === 'menu' && settings.reduced);
      const reserveFrame = prioritizeTracking && yieldToTracking;
      yieldToTracking = false;
      if (!changed && (reserveFrame || (!resize && (staticView || (cap30 && time - lastRender < 30) || time < nextRender)))) return;
      const workStarted = performance.now();
      lastRender = time;
      if (resize) size();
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
      const dying = snapshot.state === 'end' && !snapshot.game.won;
      const death = dying ? (settings.reduced ? 1 : Math.min(1, (seconds - endTime) / .59)) : -1;
      defeatSettled = death === 1;
      const special = dying ? null : readSpecialWorld(snapshot.game);
      specialWorld.update(special, tier, settings.reduced);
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
      arena.animate(settings.reduced ? 0 : activeTime, sceneryTier, settings.reduced, excitement, night);
      syncPlayer(seconds, snapshot, settings, death);
      syncEnemies(snapshot.game, !settings.reduced, snapshot.game?.won ? seconds - endTime : 0);
      rigs.begin();
      rigs.add(players[snapshot.chosen].root);
      for (const actor of enemies.values()) rigs.add(actor.root);
      buddies.sync(snapshot.game, rigs, settings.reduced);
      rigs.end();
      effects.sync(snapshot.game, snapshot.chosen, tier, settings.reduced, finale, SHATTER, lastBossZ, null, settings.impactRays, death);
      const cameraMode = frameCamera(camera, aspect, snapshot, settings, finale);
      if (canvas.dataset.camera !== cameraMode) canvas.dataset.camera = cameraMode;
      lighting.update({ enemies, game: snapshot.game, chosen: snapshot.chosen, profile, reduced: settings.reduced,
        tracking: prioritizeTracking, atmosphere, scale, finale, bossZ: lastBossZ, time: seconds, night, world, special }, camera, lights);
      overlay.sync(snapshot, camera);
      submit(time, workStarted, prioritizeTracking);
    }
    return { render, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
