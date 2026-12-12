import { PLAYER_IDS, VERSUS_ACTIONS } from './versus-rules.js';

export const DEFAULT_BINDINGS = Object.freeze({
  p1: Object.freeze({ left: 'KeyA', right: 'KeyD', cast: 'KeyF', shield: 'KeyS', special: 'KeyQ' }),
  p2: Object.freeze({ left: 'ArrowLeft', right: 'ArrowRight', cast: 'KeyL', shield: 'ArrowDown', special: 'KeyP' })
});

export function bindingLabel(code) {
  return code.replace(/^Key|^Digit/, '').replace('ArrowLeft', '←').replace('ArrowRight', '→')
    .replace('ArrowUp', '↑').replace('ArrowDown', '↓');
}

export function createVersusBindings(saved) {
  const bindings = { p1: { ...DEFAULT_BINDINGS.p1 }, p2: { ...DEFAULT_BINDINGS.p2 } };
  const owners = new Map();

  function reset() {
    owners.clear();
    for (const id of PLAYER_IDS) {
      for (const action of VERSUS_ACTIONS) {
        const code = DEFAULT_BINDINGS[id][action];
        bindings[id][action] = code;
        owners.set(code, { id, action });
      }
    }
  }

  function valid(code) {
    return typeof code === 'string' && /^(Key[A-Z]|Digit[0-9]|Arrow(Left|Right|Up|Down))$/.test(code);
  }

  function bind(id, action, code) {
    if (!PLAYER_IDS.includes(id) || !VERSUS_ACTIONS.includes(action) || !valid(code)) return 'Choose a letter, number, or arrow key.';
    const owner = owners.get(code);
    if (owner?.id === id && owner.action === action) return '';
    if (owner) return `${bindingLabel(code)} is already assigned.`;
    owners.delete(bindings[id][action]);
    bindings[id][action] = code;
    owners.set(code, { id, action });
    return '';
  }

  reset();
  // Validate the complete saved map before accepting any of it. This preserves swaps.
  const entries = PLAYER_IDS.flatMap(id => VERSUS_ACTIONS.map(action => ({ id, action, code: saved?.[id]?.[action] })));
  if (entries.every(({ code }) => valid(code)) && new Set(entries.map(({ code }) => code)).size === entries.length) {
    owners.clear();
    for (const { id, action, code } of entries) {
      bindings[id][action] = code;
      owners.set(code, { id, action });
    }
  }

  return { bindings, bind, reset, owner: code => owners.get(code) };
}
