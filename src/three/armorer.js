// Profiles are shared by all rigs. Curved surfaces catch the key light while
// recessed bands and overlaps preserve the shapes at combat distance.
export function forgeArmor(T, own) {
  function makeSurface(positions, uv, indices) {
    const geometry = own(new T.BufferGeometry());
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  // Each ring specifies height, half width, half depth, and forward offset.
  function shell(profile, sides = 14) {
    const positions = [], uv = [], indices = [];
    profile.forEach(([y, width, depth, forward = 0], row) => {
      for (let i = 0; i <= sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        positions.push(Math.sin(angle) * width, y, Math.cos(angle) * depth + forward);
        uv.push(i / sides, row / (profile.length - 1));
        if (i === sides || row === profile.length - 1) continue;
        const a = row * (sides + 1) + i, b = a + sides + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    });
    const geometry = makeSurface(positions, uv, indices);
    const normals = geometry.attributes.normal;
    const seam = new T.Vector3(), end = new T.Vector3();
    for (let i = 0; i < profile.length; i++) {
      const first = i * (sides + 1), last = first + sides;
      seam.fromBufferAttribute(normals, first).add(end.fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, seam.x, seam.y, seam.z);
      normals.setXYZ(last, seam.x, seam.y, seam.z);
    }
    return geometry;
  }

  function drape(hem) {
    const positions = [], uv = [], indices = [];
    for (let row = 0; row <= 8; row++) {
      const v = row / 8;
      for (let col = 0; col <= 10; col++) {
        const u = col / 10, edge = u * 2 - 1;
        const x = edge * (.40 + (1 - v) * .13);
        const y = -.62 + v * 1.44 + hem(edge) * (1 - v) ** 3;
        const z = -.04 - Math.sin(u * Math.PI * 5) * (.028 + (1 - v) * .092)
          - (1 - v) ** 2 * .14 + edge ** 2 * .09;
        positions.push(x, y, z);
        uv.push(u, v);
        if (row === 8 || col === 10) continue;
        const a = row * 11 + col;
        indices.push(a, a + 11, a + 1, a + 1, a + 11, a + 12);
      }
    }
    return makeSurface(positions, uv, indices);
  }

  return {
    cuirass: shell([[-.42, .28, .16], [-.36, .38, .24], [-.18, .39, .27],
      [.08, .49, .34, .03], [.29, .55, .32, .05], [.41, .40, .24], [.45, .22, .17]]),
    helmet: shell([[-.29, .13, .15, .055], [-.24, .24, .24, .03], [-.08, .30, .30],
      [.12, .31, .32], [.27, .27, .265, -.02], [.35, .18, .17, -.03], [.40, .025, .02, -.045]]),
    spaulder: shell([[-.22, .18, .21], [-.18, .28, .29], [-.09, .32, .35],
      [.11, .34, .29, -.022], [.23, .256, .199, -.04], [.27, .02, .03]], 12),
    greave: shell([[-.32, .16, .17], [-.23, .20, .19], [.04, .21, .23], [.24, .28, .23], [.30, .16, .16]], 12),
    gauntlet: shell([[-.22, .14, .15, .045], [-.13, .17, .19, .04], [-.04, .142, .15],
      [.08, .21, .20], [.24, .235, .22], [.26, .17, .17]], 12),
    sabaton: shell([[-.13, .20, .28, .10], [-.09, .23, .33, .10], [-.018, .21, .31, .11],
      [.08, .18, .25, .075], [.15, .16, .17]], 12),
    mantle: drape(x => .16 * Math.abs(x)),
    splitMantle: drape(x => .33 * Math.exp(-18 * x ** 2) + .09 * Math.abs(x)),
    tornMantle: drape(x => .24 * Math.abs(x) + .1 * Math.cos(x * 17))
  };
}
