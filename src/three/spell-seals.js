// Thin inlaid bands and glyphs share one instanced mesh. The transparent seal
// renders under the lane warnings and does not cast light into the scene.
export function createSpellSeals(T, scene, { own, flat }) {
  const vertices = [], indices = [];
  const point = (radius, angle) => [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];

  function quad(a, b, c, d) {
    const first = vertices.length / 3;
    vertices.push(...a, ...b, ...c, ...d);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  function band(inner, outer, start, end, steps) {
    for (let i = 0; i < steps; i++) {
      const a = start + (end - start) * i / steps;
      const b = start + (end - start) * (i + 1) / steps;
      quad(point(inner, a), point(inner, b), point(outer, b), point(outer, a));
    }
  }

  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    band(.94, .956, angle + .087, angle + .702, 6);
    band(.715, .730, angle + .04, angle + .63, 5);
    for (let j = 1; j <= 3; j++) {
      band(.76, j === 2 ? .892 : .836, angle + j * .161, angle + j * .161 + .031, 1);
    }
    quad(point(.92, angle), point(.86, angle + .065), point(.785, angle), point(.86, angle - .065));
  }

  const geometry = own(new T.BufferGeometry());
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const material = flat(0xffffff, { transparent: true, opacity: .63, depthWrite: false, side: T.DoubleSide });
  const mesh = own(new T.InstancedMesh(geometry, material, 6));
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  scene.add(mesh);

  const pivot = new T.Object3D(), shade = new T.Color();
  return {
    begin() { mesh.count = 0; },
    place(x, z, radius, angle, tint, strength = 1, height = .065) {
      if (mesh.count >= 6) return;
      pivot.position.set(x, height, z);
      pivot.rotation.y = angle;
      pivot.scale.set(radius, 1, radius);
      pivot.updateMatrix();
      const i = mesh.count++;
      mesh.setMatrixAt(i, pivot.matrix);
      mesh.setColorAt(i, shade.set(tint).multiplyScalar(strength));
    },
    finish() {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) return;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  };
}
