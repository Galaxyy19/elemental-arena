// Forged strips with an inset bevel and a raised spine. Each rigid attachment
// is one vertex-coloured surface, regardless of the number of overlapping lames.
export function forgeRegalia(T, own, material) {
  const alloy = material(0xffffff, { vertexColors: true, metalness: .46, roughness: .39,
    side: T.DoubleSide, lit: { rim: 0x4d435d } });
  const gold = 0xf3bd72, copper = 0xb66442, iron = 0x49405e, black = 0x22192f;
  const ridge = [-1, -.81, .08, .88, 1];
  const relief = [0, .19, .58, .16, 0];
  function forge(draw) {
    const positions = [], colors = [], indices = [];
    // Each station is the centre and half-width of a strip in the local joint plane.
    function strip(sign, face, edge, path) {
      const base = positions.length / 3;
      const enamel = new T.Color(face), seam = new T.Color(edge);
      for (let i = 0; i < path.length; i++) {
        const [x, y, z, w] = path[i];
        const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, path.length - 1)];
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        for (let j = 0; j < ridge.length; j++) {
          const d = w * ridge[j];
          positions.push(sign * (x - d * Math.sin(angle)), y + d * Math.cos(angle), z + relief[j] * w);
          const c = j === 0 || j === 4 ? seam : enamel;
          const shade = j === 2 ? 1.22 : j === 3 ? .46 : 1;
          colors.push(c.r * shade, c.g * shade, c.b * shade);
          if (!i || !j) continue;
          const n = base + i * ridge.length + j, prev = n - ridge.length;
          if (sign > 0) indices.push(prev - 1, n - 1, n, prev - 1, n, prev);
          else indices.push(prev - 1, n, n - 1, prev - 1, prev, n);
        }
      }
    }
    draw(strip);
    const geo = own(new T.BufferGeometry());
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const mask = forge(strip => {
    for (const s of [-1, 1]) {
      // Swept, recurved horns and brows above the shadowed eye sockets.
      strip(s, iron, gold, [[.18,.2,.18,.11],[.36,.33,.16,.117],[.49,.53,.08,.073],[.51,.77,-.05,.005]]);
      strip(s, gold, copper, [[.017,.12,.505,.046],[.20,.21,.46,.086],[.34,.27,.35,.051],[.46,.41,.27,.003]]);
      strip(s, black, gold, [[.26,.085,.426,.058],[.193,-.056,.48,.085],[.087,-.236,.452,.024],[.081,-.32,.40,.003]]);
      strip(s, copper, gold, [[.3,.07,.356,.056],[.264,-.09,.393,.054],[.15,-.235,.36,.005]]);
      strip(s, iron, gold, [[.055,.21,.445,.061],[.124,.37,.31,.079],[.18,.63,.16,.004]]);
    }
    strip(1, gold, copper, [[0,-.22,.51,.004],[0,.09,.54,.043],[0,.29,.46,.071],[0,.55,.32,.004]]);
  });
  const breastplate = forge(strip => {
    for (const s of [-1, 1]) {
      strip(s, iron, gold, [[.05,.75,.41,.045],[.30,.78,.39,.111],[.56,.85,.23,.102],[.74,.99,.10,.006]]);
      for (let n = 0; n < 3; n++) {
        const y = .52 - n * .139;
        strip(s, n === 0 ? copper : iron, gold, [[.13,y-.116,.556,.005],
          [.32,y,.486,.089],[.52,y+.075,.321,.086],[.661,y+.2,.178,.004]]);
      }
      strip(s, black, copper, [[.07,.138,.34,.035],[.26,.012,.36,.114],[.4,-.305,.28,.006]]);
    }
  });
  const mantle = [-1, 1].map(side => forge(strip => {
    for (let i = 0; i < 3; i++) {
      const y = .14 - i * .136;
      strip(side, i === 0 ? copper : iron, gold, [[-.22,y+.06,.265,.024],[.04,y+.14,.374,.12],
        [.34,y+.085,.39,.108],[.57,y+.16,.304,.048],[.69,y+.31,.18,.003]]);
    }
    strip(side, black, gold, [[.12,.24,.18,.12],[.34,.47,.108,.112],[.46,.78,.01,.003]]);
  }));
  return { mask, breastplate, mantle, alloy };
}
