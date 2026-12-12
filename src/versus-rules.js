export const VERSUS_RULES = Object.freeze({
  bestOf: 3, roundSeconds: 90, countdownSeconds: 3, roundBreakSeconds: 2,
  health: 100, shield: 100
});

export const VERSUS_BALANCE = Object.freeze({
  dodge: .22, moveCooldown: .36, slowRate: .76, perfectWindow: .20,
  shieldDrain: 32, shieldRecovery: 22, shieldBreak: 1.35, shieldRaiseCost: 5,
  shieldRearm: .38, shieldHitCost: 18, perfectCost: 9,
  castCharge: 3, hitCharge: 11, dodgeCharge: 7, blockCharge: 6, perfectCharge: 14,
  elements: Object.freeze({
    fire: Object.freeze({
      shieldChip: .45,
      basic: { damage: 13, cooldown: .68, travel: .74, burn: 1.8, burnDps: 2 },
      special: { damage: 28, travel: 1.05, spread: true, burn: 3.2, burnDps: 3 }
    }),
    water: Object.freeze({
      shieldChip: .38,
      basic: { damage: 11, cooldown: .58, travel: .67, slow: 1.25 },
      special: { damage: 26, travel: .90, spread: true, slow: 2.5 }
    }),
    earth: Object.freeze({
      shieldChip: .28,
      basic: { damage: 17, cooldown: .82, travel: .85 },
      special: { damage: 34, travel: 1.10, spread: true, restore: 20 }
    }),
    lightning: Object.freeze({
      shieldChip: .46,
      basic: { damage: 10, cooldown: .52, travel: .58 },
      special: { damage: 38, travel: .80 }
    })
  })
});

export const PLAYER_IDS = Object.freeze(['p1', 'p2']);
export const VERSUS_ACTIONS = Object.freeze(['left', 'right', 'cast', 'shield', 'special']);
