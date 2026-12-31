// Shared geometry keeps the bespoke pieces in the same rig batches. Put most
// of the ornament on the shoulders and back, which the combat camera sees.
export function detailWarrior({ mesh, geo }, key, { upper, helm, cape, arms, legs, shield }, p) {
  const crest = {
    fire: [[-.18, -.07], [-.07, .19], [-.03, .08], [.09, .24], [.18, -.05], [.06, -.23]],
    water: [[-.19, .13], [-.10, .18], [.07, -.03], [.19, .03], [.11, -.14], [-.12, -.14], [-.19, -.04]],
    earth: [[-.20, -.12], [-.10, .14], [0, .06], [.10, .23], [.22, -.12], [-.20, -.12]],
    lightning: [[.10, .24], [-.13, .04], [.035, .04], [-.10, -.22], [.18, .02], [.01, .02], [.10, .24]]
  }[key];
  if (crest) {
    // Bright enamel set into a plate, on the side players see during play.
    mesh(cape, geo.ring, p.trim, 0, .30, -.147, .312, .348, .58);
    for (let i = 1; i < crest.length; i++) {
      const [x, y] = crest[i - 1], [u, v] = crest[i];
      const length = Math.hypot(u - x, v - y);
      const angle = Math.atan2(x - u, v - y);
      const mx = (x + u) * .5, my = (y + v) * .5;
      mesh(cape, geo.gem, p.glow, mx, .29 + my, -.183, .023, length * .65, .016).rotation.z = angle;
      mesh(shield, geo.gem, p.glow, mx * 1.55, my * 1.55, .25, .028, length, .025).rotation.z = angle;
    }
    for (const [i, leg] of legs.entries()) {
      const side = i ? 1 : -1;
      const arm = arms[i];
      // Three overlapping lames follow the arm, bright on the camera side.
      for (let j = 0; j < 3; j++) {
        mesh(arm, geo.gem, j === 1 ? p.glow : p.trim, side * (.09 + j * .04),
          .157 - j * .095, -.324, .217 - j * .027, j === 1 ? .019 : .046, .052).rotation.z = side * .29;
      }
      mesh(helm, geo.gem, p.trim, side * .117, .023, -.301, .138, .043, .03).rotation.z = side * .33;
      mesh(helm, geo.gem, p.glow, side * .082, -.046, -.309, .089, .018, .024).rotation.z = side * .33;
      mesh(leg, geo.gem, p.trim, side * .115, -.49, .17, .069, .26, .074).rotation.z = side * .2;
      mesh(leg, geo.gem, p.glow, side * .186, -.513, -.111, .026, .14, .052).rotation.z = -side * .13;
      mesh(leg, geo.gem, p.trim, side * .15, -.718, .179, .053, .146, .070).rotation.z = side * -.18;
      mesh(arm, geo.gem, p.trim, side * .14, -.44, .173, .060, .188, .054).rotation.z = side * -.21;
      mesh(arm, geo.gem, p.glow, side * .11, -.44, -.192, .026, .105, .047).rotation.z = side * .2;
      mesh(upper, geo.gem, p.trim, side * .21, .177, .270, .114, .040, .042).rotation.z = side * .24;
      mesh(cape, geo.gem, p.trim, side * .33, -.28, -.155, .020, .22, .018).rotation.z = -side * .27;
    }
    mesh(upper, geo.gem, p.trim, 0, .147, .322, .124, .077, .063);
    mesh(upper, geo.gem, p.glow, 0, .147, .38, .052, .037, .026);
  }
  if (key === 'fire') {
    for (const side of [-1, 1]) {
      mesh(helm, geo.wedge, p.armor, side * .33, .34, -.16, .12, .49, .12).rotation.z = -side * .62;
      mesh(helm, geo.gem, p.glow, side * .25, .09, -.22, .055, .22, .055).rotation.z = side * .27;
      mesh(upper, geo.stone, p.trim, side * .47, -.01, 0, .22, .37, .31).rotation.z = side * -.42;
      for (let i = 0; i < 3; i++) {
        const x = side * (.16 + .075 * i), y = .46 - i * .19;
        mesh(upper, geo.gem, p.glow, x, y, .299, .032, .18, .039).rotation.z = -side * (.29 + i * .22);
        mesh(cape, geo.gem, p.glow, x, y, -.103, .030, .13, .015).rotation.z = side * (.40 + i * .22);
      }
    }
  } else if (key === 'water') {
    mesh(helm, geo.gem, p.glow, 0, .49, -.10, .12, .38, .13).rotation.x = -.37;
    mesh(helm, geo.gem, p.trim, 0, -.13, .335, .178, .13, .057);
    for (const side of [-1, 1]) {
      mesh(helm, geo.gem, p.trim, side * .30, .23, -.07, .086, .34, .105).rotation.z = -side * .51;
      const arm = arms[(side + 1) / 2];
      for (let i = 0; i < 3; i++) {
        mesh(arm, geo.gem, i === 1 ? p.glow : p.trim, side * (.19 + i * .057), .16 - i * .111,
          -.20, .088, .30 - i * .041, .15).rotation.z = -side * (.47 + i * .36);
      }
      mesh(cape, geo.gem, p.glow, side * .27, .35, -.098, .042, .29, .029).rotation.z = side * .38;
      mesh(upper, geo.gem, p.trim, side * .43, .90, -.21, .074, .31, .13).rotation.z = -side * .38;
    }
  } else if (key === 'earth') {
    for (const side of [-1, 1]) {
      mesh(helm, geo.stone, p.trim, side * .245, .17, -.09, .15, .24, .23).rotation.z = side * .35;
      mesh(upper, geo.stone, p.trim, side * .36, .35, -.32, .27, .36, .24).rotation.z = -side * .3;
      mesh(upper, geo.gem, p.glow, side * .38, .59, -.44, .103, .29, .119).rotation.z = -side * .5;
      mesh(upper, geo.stone, p.armor, side * .50, -.02, -.10, .22, .36, .30);
      const arm = arms[(side + 1) / 2];
      mesh(arm, geo.stone, p.trim, side * .16, .02, .245, .28, .197, .17).rotation.z = side * .29;
      mesh(arm, geo.stone, p.trim, side * .13, -.46, -.12, .21, .26, .23);
      mesh(arm, geo.gem, p.glow, side * .18, -.43, -.30, .11, .16, .057);
    }
  } else if (key === 'lightning') {
    for (const side of [-1, 1]) {
      const fin = mesh(helm, geo.gem, p.trim, side * .245, .27, -.225, .10, .41, .12);
      fin.rotation.set(-.55, 0, -side * .61);
      const arm = arms[(side + 1) / 2];
      mesh(arm, geo.gem, p.trim, side * .24, -.30, -.198, .107, .31, .084).rotation.z = side * .57;
      mesh(arm, geo.gem, p.glow, side * .23, -.34, -.273, .043, .192, .028).rotation.z = side * .57;
      mesh(cape, geo.gem, p.glow, side * .25, .46, -.102, .040, .23, .023).rotation.z = side * .63;
      mesh(cape, geo.gem, p.glow, side * .17, .24, -.103, .035, .19, .024).rotation.z = -side * .60;
      const ridge = mesh(upper, geo.gem, p.trim, side * .44, .56, -.34, .147, .48, .106);
      ridge.rotation.set(-.48, side * .34, -side * .54);
    }
  } else if (key === 'guardian') {
    for (const side of [-1, 1]) {
      mesh(helm, geo.wedge, p.trim, side * .18, .44, -.09, .11, .42, .10).rotation.z = -side * .23;
      mesh(upper, geo.gem, p.trim, side * .43, -.05, .21, .21, .46, .10).rotation.z = side * .37;
      mesh(upper, geo.gem, p.glow, side * .42, -.04, .29, .056, .20, .05).rotation.z = side * .37;
      mesh(arms[(side + 1) / 2], geo.gem, p.trim, side * .21, -.43, -.17, .107, .21, .073).rotation.z = side * .35;
    }
  } else if (key === 'caster') {
    for (const side of [-1, 1]) {
      mesh(helm, geo.gem, p.cloth, side * .244, -.055, -.04, .14, .34, .27).rotation.z = side * .29;
      mesh(upper, geo.gem, p.trim, side * .31, .39, .32, .064, .32, .042).rotation.z = -side * .47;
    }
    mesh(helm, geo.ring, p.trim, 0, .31, -.12, .34, .38, .70);
  } else if (key === 'charger') {
    for (const side of [-1, 1]) {
      const fin = mesh(helm, geo.gem, p.trim, side * .27, .18, -.21, .062, .31, .18);
      fin.rotation.set(-.72, 0, -side * .72);
      mesh(upper, geo.gem, p.glow, side * .31, .57, .29, .048, .28, .038).rotation.z = -side * .78;
    }
  } else if (key === 'heavy' || key === 'colossus') {
    for (const side of [-1, 1]) {
      mesh(helm, geo.gem, p.trim, side * .21, -.10, .288, .069, .19, .083).rotation.z = side * .25;
      for (let i = 0; i < 3; i++) {
        mesh(upper, geo.gem, p.trim, side * .33, .26 + i * .126, .26 + i * .026, .18, .044, .06)
          .rotation.z = side * -.34;
      }
    }
  }
}
