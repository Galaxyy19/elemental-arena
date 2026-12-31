// Central lighting. One prefiltered environment per atmosphere (built once at load, never
// per frame), a fixed pool of spell lights evaluated by a short shader loop on the
// materials that need them (characters, floor, fonts), a fresnel rim on characters, and
// soft additive glow cards in place of full-screen bloom. Every value is rebuilt from the
// game snapshot each frame, so pause, replay, renderer switches and cinematics never
// leave stale light behind.
import { BOSS_SKIES } from '../boss-cinematic.js';
import { createLightPlan, LIGHT_SLOTS } from './light-plan.js';
import { GRAPHICS_PROFILES } from '../graphics-quality.js';

const SPELL_PARS = `
#define SPELL_LIGHTS ${LIGHT_SLOTS}
uniform vec4 spellPosition[ SPELL_LIGHTS ];
uniform vec3 spellColor[ SPELL_LIGHTS ];
uniform int spellCount;
uniform float spellBoost;
#ifdef USE_RIM
uniform vec3 rimColor;
#endif
`;

// A wrapped Lambert term and a normalized Blinn-Phong highlight per active light: a few
// dozen instructions, against hundreds for full physically based point lights.
const SPELL_LIGHTING = `
#ifdef USE_SPELL_LIGHTS
for ( int i = 0; i < SPELL_LIGHTS; i ++ ) {
  if ( i >= spellCount ) break;
  vec3 toLight = spellPosition[ i ].xyz - geometryPosition;
  float d2 = dot( toLight, toLight );
  float falloff = saturate( 1.0 - d2 * spellPosition[ i ].w );
  if ( falloff <= 0.0 ) continue;
  falloff *= falloff;
  vec3 lightDir = toLight * inversesqrt( max( d2, 1e-4 ) );
  float wrapped = saturate( dot( geometryNormal, lightDir ) * 0.8 + 0.2 );
  vec3 radiance = spellColor[ i ] * ( falloff * wrapped * spellBoost );
  reflectedLight.directDiffuse += radiance * BRDF_Lambert( material.diffuseColor );
  #ifndef SPELL_DIFFUSE_ONLY
  vec3 halfDir = normalize( lightDir + geometryViewDir );
  float shine = exp2( 10.0 * ( 1.0 - material.roughness ) + 1.0 );
  reflectedLight.directSpecular += radiance * material.specularColor
    * pow( saturate( dot( geometryNormal, halfDir ) ), shine ) * ( shine + 2.0 ) * 0.125;
  #endif
}
#endif
`;

const RIM = `
#ifdef USE_RIM
totalEmissiveRadiance += rimColor * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.6 );
#endif
`;

function radialTexture(T) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(.18, 'rgba(255,255,255,.55)');
  gradient.addColorStop(.5, 'rgba(255,255,255,.13)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// A tiny sky dome with a warm horizon, a key-light sun, cool fill and torch glints. Linear
// HDR colors so the prefiltered map carries real highlights for metal to reflect.
const ENVIRONMENTS = {
  arena: { top: 0x263a5c, horizon: 0xf0a77d, ground: 0x2e2732, sun: [0xffdcb0, 9], fill: [0x9ec3ff, 3.2], torch: 0xffa24a },
  magma: { top: 0x3a1410, horizon: BOSS_SKIES[1].key, ground: 0x2a1310, sun: [0xffb46a, 12], fill: [0xff6a4a, 4], torch: 0xff8a3a },
  void: { top: 0x150f2e, horizon: BOSS_SKIES[2].edge, ground: 0x1a1426, sun: [0xd8c8ff, 8], fill: [0x8a6cff, 4.5], torch: 0xb69bff }
};
const PHASE_ENVIRONMENTS = ['arena', 'magma', 'void'];
const CARD_LIMIT = 48;

function environmentScene(T, theme, own) {
  const scene = new T.Scene();
  const dome = own(new T.SphereGeometry(10, 32, 16));
  const colors = [], top = new T.Color(theme.top), horizon = new T.Color(theme.horizon), ground = new T.Color(theme.ground);
  const color = new T.Color(), position = dome.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / 10;
    if (y >= 0) color.copy(horizon).lerp(top, Math.pow(y, .55));
    else color.copy(horizon).lerp(ground, Math.pow(-y, .35));
    colors.push(color.r, color.g, color.b);
  }
  dome.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const skyMaterial = own(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide }));
  scene.add(new T.Mesh(dome, skyMaterial));
  const blob = own(new T.SphereGeometry(1, 12, 8));
  function emitter(hex, strength, x, y, z, size) {
    const material = own(new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(strength) }));
    const mesh = new T.Mesh(blob, material);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    scene.add(mesh);
  }
  // Same directions as the key and edge lights in renderer.js.
  emitter(theme.sun[0], theme.sun[1], -4.4, 7.8, 4.9, 1.5);
  emitter(theme.fill[0], theme.fill[1], 5.2, 3.5, -6.9, 2.2);
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2;
    emitter(theme.torch, 6, Math.sin(angle) * 9.2, .8, Math.cos(angle) * 9.2, .32);
  }
  return scene;
}

function prepareResources(T, renderer, cardPlane) {
  const resources = [];
  const own = resource => (resources.push(resource), resource);
  const environments = {};
  const started = performance.now();
  function dispose() {
    for (const resource of resources) resource.dispose();
    resources.length = 0;
  }

  try {
    const pmrem = new T.PMREMGenerator(renderer);
    try {
      for (const [name, theme] of Object.entries(ENVIRONMENTS)) {
        const temporary = [];
        try {
          const scene = environmentScene(T, theme, resource => (temporary.push(resource), resource));
          environments[name] = own(pmrem.fromScene(scene, .035));
        } finally {
          for (const resource of temporary) resource.dispose();
        }
      }
    } finally {
      pmrem.dispose();
    }
    const environmentMs = Math.round(performance.now() - started);

    // Camera-facing additive discs bloom locally without a post-processing pass.
    const texture = own(radialTexture(T));
    renderer.initTexture(texture); // Avoid an upload on the first spell.
    const material = own(new T.MeshBasicMaterial({
      map: texture, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, fog: false
    }));
    const geometry = cardPlane ?? own(new T.PlaneGeometry(1, 1));
    const cards = own(new T.InstancedMesh(geometry, material, CARD_LIMIT));
    cards.instanceMatrix.setUsage(T.DynamicDrawUsage);
    cards.instanceColor = new T.InstancedBufferAttribute(new Float32Array(CARD_LIMIT * 3), 3).setUsage(T.DynamicDrawUsage);
    cards.frustumCulled = false;
    cards.count = 0;
    cards.renderOrder = 5;
    return { environments, environmentMs, cards, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

// Plan intensities are in "arena units"; these gains map them onto the dark stone and
// armour albedos. Tuned by eye against the 1920 x 1080 captures in docs/lighting.md.
const SPELL_GAIN = 4.2, RIM_GAIN = 1.5;

export function createLighting(T, renderer, scene, { torches = [], cardPlane } = {}) {
  const plan = createLightPlan();

  // Shared uniform objects: every patched material reads the same pool.
  const positions = Array.from({ length: LIGHT_SLOTS }, () => new T.Vector4(0, 0, 0, 1));
  const colors = Array.from({ length: LIGHT_SLOTS }, () => new T.Color(0, 0, 0));
  const shared = {
    spellPosition: { value: positions },
    spellColor: { value: colors },
    spellCount: { value: 0 }
  };
  const reflective = new Map(), glows = new Map(), rims = new Map();
  let environment = 'arena', envScale, rimScale, reflections = true;
  const transform = new T.Object3D(), tint = new T.Color(), view = new T.Vector3();
  const hemiGround = new T.Color(), groundTint = new T.Color();
  const resources = prepareResources(T, renderer, cardPlane);
  const { environments, cards, environmentMs } = resources;
  scene.add(cards);

  // Materials created after load (patched on creation) follow the current reflection state.
  // `diffuse`: rough stone that fills most of the screen skips the highlight term.
  function patch(material, { spell = true, rim = null, reflect = 0, boost = 1, diffuse = false } = {}) {
    if (material.userData.lit) return;
    material.userData.lit = true;
    if (reflect > 0) {
      material.envMap = reflections ? environments[environment].texture : null;
      material.envMapIntensity = reflect * (envScale ?? 1);
      reflective.set(material, reflect);
    }
    if (material.emissiveIntensity !== undefined && material.userData.glow) glows.set(material, material.emissiveIntensity);
    const rimColor = rim === null ? null : { value: new T.Color(rim) };
    if (rimColor) {
      const base = rimColor.value.clone().multiplyScalar(RIM_GAIN);
      rims.set(rimColor, base);
      if (rimScale !== undefined) rimColor.value.copy(base).multiplyScalar(rimScale);
    }
    const key = `lit:${spell ? 1 : 0}${rimColor ? 1 : 0}${diffuse ? 1 : 0}`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, shared);
      shader.uniforms.spellBoost = { value: boost };
      if (rimColor) shader.uniforms.rimColor = rimColor;
      const defines = (spell ? '#define USE_SPELL_LIGHTS\n' : '') + (rimColor ? '#define USE_RIM\n' : '')
        + (diffuse ? '#define SPELL_DIFFUSE_ONLY\n' : '');
      shader.fragmentShader = defines + shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + SPELL_PARS)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + RIM)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SPELL_LIGHTING);
    };
    material.needsUpdate = true;
  }

  let cardCount = 0;
  function card(x, y, z, size, hex, strength, height = size) {
    if (strength <= .01) return;
    transform.position.set(x, y, z);
    transform.scale.set(size, height, 1);
    transform.updateMatrix();
    cards.setMatrixAt(cardCount, transform.matrix);
    cards.setColorAt(cardCount, tint.setHex(hex).multiplyScalar(strength));
    cardCount++;
  }

  // Torch flames flicker at 10 Hz: decorative light updates less often than combat.
  const torchFlicker = torches.map(() => 1);
  let torchUpdated = -Infinity;

  let baseGround, activeRequests = [];
  const stats = { active: 0, budget: 0, requested: 0, cards: 0, environment: 'arena', environmentMs,
    get colors() { return activeRequests.map(request => request.color.toString(16).padStart(6, '0')).join(' '); }
  };

  function useEnvironment(name) {
    if (environment === name) return;
    environment = name;
    if (reflections) for (const material of reflective.keys()) material.envMap = environments[name].texture;
  }

  // Low draws without environment reflections. Both shader variants are compiled at load
  // (see warm), so switching profiles only swaps cached programs.
  function setReflections(on) {
    if (reflections === on) return;
    reflections = on;
    for (const material of reflective.keys()) {
      material.envMap = on ? environments[environment].texture : null;
      material.needsUpdate = true;
    }
  }

  function warm(compile) {
    const initial = reflections;
    compile();
    setReflections(!initial);
    try { compile(); }
    finally { setReflections(initial); }
  }

  function update({ game, chosen, duel, profile, reduced, tracking, scale, finale, bossZ, time, night, world, special, atmosphere = true, enemies }, camera, lights) {
    const budget = (GRAPHICS_PROFILES[profile] ?? GRAPHICS_PROFILES.medium).lighting;
    setReflections(budget.env > 0);
    // Camera tracking and Auto headroom drop decorative light before combat feedback.
    const decorative = atmosphere && !tracking && scale >= 1;
    const requests = plan.plan(game, chosen, { budget: budget.lights, reduced, decorative, finale, bossZ, duel });
    // frameCamera already updated the projection and view for this frame.
    const viewMatrix = camera.matrixWorldInverse;
    for (let i = 0; i < requests.length; i++) {
      const request = requests[i];
      view.set(request.x, request.y, request.z).applyMatrix4(viewMatrix);
      const reach = request.radius * budget.reach;
      positions[i].set(view.x, view.y, view.z, 1 / (reach * reach));
      colors[i].setHex(request.color).multiplyScalar(request.intensity * SPELL_GAIN);
    }
    shared.spellCount.value = requests.length;

    // Environment and rim follow the time of day and the boss's form.
    const bossPhase = world ? (world.mix < .5 ? world.from : world.to) : 1;
    useEnvironment(world && (world.dawn ?? 0) < .5 ? PHASE_ENVIRONMENTS[bossPhase - 1] : 'arena');
    const envTarget = budget.env * (1 - night * .5);
    if (envScale === undefined || Math.abs(envTarget - envScale) > .01) {
      envScale = envTarget;
      for (const [material, base] of reflective) material.envMapIntensity = base * envScale;
    }
    const rimTarget = budget.rim * (1 + night * .55);
    if (rimScale === undefined || Math.abs(rimTarget - rimScale) > .01) {
      rimScale = rimTarget;
      for (const [uniform, base] of rims) uniform.value.copy(base).multiplyScalar(rimScale);
    }

    // Luminous accents breathe, and the hero's flare when they cast or hold a full charge.
    let phase = 0;
    for (const [material, base] of glows) {
      const key = material.userData.glow;
      phase += 1.7;
      let boost = 1;
      if (game && key === chosen) {
        const special = game.specialFx > 0 ? 1.4 : 0;
        boost += (game.charge >= 100 ? .45 : 0) + special + (game.cd > 0 ? .25 : 0);
      }
      if (key === 'colossus' && world) boost += .6 + (bossPhase - 1) * .35;
      const breathe = reduced ? 1 : .9 + .1 * Math.sin(time * 2.2 + phase);
      const intensity = base * boost * breathe;
      if (material.emissiveIntensity !== intensity) material.emissiveIntensity = intensity;
    }

    // Atmosphere: specials push light up from the floor; awakenings darken, then flash.
    const { hemi, key } = lights;
    baseGround ??= hemi.groundColor.clone();
    hemiGround.copy(baseGround);
    if (special) {
      const strength = special.intensity * (reduced ? .6 : 1);
      hemiGround.lerp(groundTint.set(special.colors.floor), strength * .6);
      key.intensity *= 1 + strength * .3;
    }
    const shift = game?.bossAwakening;
    if (shift && world) {
      const p = shift.elapsed / shift.duration;
      const gather = Math.min(1, p / .45);
      const released = Math.max(0, (p - .55) / .45);
      hemi.intensity *= 1 - .32 * gather * (1 - released);
      key.intensity *= 1 - .22 * gather * (1 - released) + (reduced ? 0 : .35 * Math.sin(Math.PI * Math.min(1, released * 1.6)));
    }
    hemi.groundColor.copy(hemiGround);

    // Glow cards for every request, not just the lit ones: Low keeps the glow.
    cardCount = 0;
    const cardLimit = Math.min(CARD_LIMIT, budget.cards);
    transform.quaternion.copy(camera.quaternion);
    for (let i = 0; i < plan.requested && cardCount < cardLimit; i++) {
      const request = plan.requests[i];
      const size = Math.min(3, .55 + request.radius * .14 * Math.min(1.6, request.intensity / 3));
      card(request.x, request.y, request.z, size, request.color, Math.min(.85, request.intensity * .12));
    }
    // A strong world wash already supplies the background light. Crossfade
    // out the secondary glows as it builds, avoiding stacked transparent
    // gradients during blends. The original flames and attack glows stay lit.
    const accent = decorative ? Math.max(0, 1 - (special?.intensity ?? 0) * 1.5) : 0;
    // Actor transforms are already current after rig submission. Glows use
    // spare card slots only, behind the requests for actual spell feedback.
    if (accent && profile !== 'low' && enemies) {
      for (const actor of enemies.values()) {
        if (cardCount >= cardLimit) break;
        if (!actor.present || !actor.core || !actor.root.visible) continue;
        const m = actor.core.matrixWorld.elements;
        const wind = actor.pose.wind;
        card(m[12], m[13], m[14] + .13, .83 + wind * .58, 0xbd63ff, (.32 + wind * .39) * accent);
      }
    }
    if (budget.torches && decorative) {
      if (time - torchUpdated > .1) {
        torchUpdated = time;
        for (let i = 0; i < torches.length; i++) torchFlicker[i] = reduced ? 1 : .82 + .18 * Math.sin(time * 9.3 + i * 2.7) * Math.sin(time * 5.1 + i);
      }
      for (let i = 0; i < torches.length && cardCount < cardLimit; i++) {
        const torch = torches[i];
        card(torch.x, torch.y + .18, torch.z, 1.15, 0xff9a3c, .42 * torchFlicker[i] * (1 + night * .6));
      }
    }
    if (budget.torches && accent) {
      // Elongated gradients suggest hot air above the braziers. Depth testing
      // keeps them behind characters. Use the same instanced draw and texture.
      for (let i = 0; i < torches.length && cardCount < cardLimit; i++) {
        const torch = torches[i];
        card(torch.x, torch.y + .92, torch.z, 1.31, 0xffac59, .185 * accent * torchFlicker[i], 3.12);
      }
    }
    cards.count = cardCount;
    cards.visible = cardCount > 0;
    if (cardCount) {
      uploadCards(cards.instanceMatrix);
      uploadCards(cards.instanceColor);
    }

    activeRequests = requests;
    stats.active = requests.length;
    stats.budget = budget.lights;
    stats.requested = plan.requested;
    stats.cards = cardCount;
    stats.environment = environment;
  }

  function uploadCards(attribute) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, cardCount * attribute.itemSize);
    attribute.needsUpdate = true;
  }

  function dispose() {
    cards.removeFromParent();
    resources.dispose();
  }

  return { patch, update, warm, dispose, stats };
}
