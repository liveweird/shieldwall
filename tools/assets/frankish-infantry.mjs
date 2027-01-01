// Original Carolingian-inspired tailoring and shield paint. Equipment dimensions
// and the shared WarriorRig remain in the base generator.
const TAU = Math.PI * 2;

export function paintFrankishShield(paint, primitive, center, radius, faction) {
  const add = (points) => paint(primitive, center, radius, points);
  if (faction === 'reed') {
    // Broad petal-shaped rays stay readable even if the boss hides the middle.
    const ray = [
      [0, 0.83],
      [-0.15, 0.52],
      [-0.083, 0.23],
      [0.083, 0.23],
      [0.15, 0.52],
    ];
    for (let index = 0; index < 8; index++) {
      const angle = (index * TAU) / 8;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      add(ray.map(([x, y]) => [x * cosine - y * sine, x * sine + y * cosine]));
    }
    return;
  }

  // Four connected, flared cross arms leave the wood and framing visible.
  const sections = [
    [
      [-0.115, 0.16],
      [-0.126, 0.43],
      [0.126, 0.43],
      [0.115, 0.16],
    ],
    [
      [-0.126, 0.43],
      [-0.235, 0.67],
      [0.235, 0.67],
      [0.126, 0.43],
    ],
    [
      [-0.235, 0.67],
      [-0.128, 0.75],
      [0.128, 0.75],
      [0.235, 0.67],
    ],
  ];
  for (const rotate of [
    (x, y) => [x, y],
    (x, y) => [-x, -y],
    (x, y) => [y, -x],
    (x, y) => [-y, x],
  ]) {
    // Separate convex strips let the painted shape use fan triangulation.
    for (const section of sections) add(section.map(([x, y]) => rotate(x, y)));
  }
}

function fittedCapPoint(x, y, z) {
  const rise = Math.max(0, y - 1.778);
  // Give the Frankish wool cap a folded crown that falls back from the brow.
  return [x * (1 + rise * 0.65), y - rise * 0.12, z - rise * 0.33];
}

function reprofileHeadwear(parts, high) {
  for (const part of parts) {
    for (const { name, start, count } of part.regions ?? []) {
      if (name !== 'cap' && name !== 'helmet' && (high || name !== 'crown')) continue;
      for (let vertex = start; vertex < start + count; vertex++) {
        const offset = vertex * 3;
        const [x, y, z] = part.positions.slice(offset, offset + 3);
        if (name === 'cap') {
          const point = fittedCapPoint(x, y, z);
          for (let axis = 0; axis < 3; axis++) part.positions[offset + axis] = point[axis];
        } else if (name === 'helmet') {
          const taper = Math.max(0, y - 1.802);
          part.positions[offset + 1] = y + taper * 0.13;
          part.positions[offset + 2] = z - taper * 0.34;
        } else {
          // Retain a hair crown for other poses and let the cap fully cover it.
          part.positions[offset] = x * 0.92;
          part.positions[offset + 1] = 1.746 + (y - 1.746) * 0.87;
          part.positions[offset + 2] = 0.066 + (z - 0.066) * 0.92;
        }
      }
    }
  }
}

function addDistantCap(part, { region, skinRings }) {
  const cloth = part('Cloth');
  const rows = (stations) =>
    stations.map(([y, width, depth]) =>
      Array.from({ length: 16 }, (_, index) => {
        const angle = (index * TAU) / 16;
        const z = Math.sin(angle);
        const point = fittedCapPoint(
          width * Math.cos(angle),
          y + Math.max(0, 1.9 - y) * 0.12 * z,
          depth * z - 0.011 - (y - 1.74) * 0.14,
        );
        return [point[0] * 0.86, 1.72 + (point[1] - 1.72) * 0.97, 0.066 + point[2] * 0.955];
      }),
    );
  const cap = region(cloth, 'cap');
  skinRings(
    cloth,
    rows([
      [1.737, 0.155, 0.146],
      [1.747, 0.19, 0.184],
      [1.785, 0.183, 0.176],
      [1.821, 0.18, 0.172],
      [1.872, 0.162, 0.153],
      [1.915, 0.099, 0.11],
      [1.938, 0.001, 0.001],
    ]),
    'Head',
  );
  cap();
  const band = region(cloth, 'band');
  skinRings(
    cloth,
    rows([
      [1.748, 0.19, 0.184],
      [1.752, 0.195, 0.189],
      [1.774, 0.192, 0.187],
      [1.777, 0.185, 0.18],
    ]),
    'Head',
  );
  band();
}

function addWovenPanels(part, { vertex, tube }, high) {
  const band = part(high ? 'BraidOchre' : 'LeatherWood');
  const stations = high
    ? [
        [0.645, 0.16, 0.258],
        [0.701, 0.151, 0.246],
        [0.785, 0.141, 0.226],
        [0.863, 0.124, 0.212],
        [0.94, 0.106, 0.196],
      ]
    : [
        [0.724, 0.143, 0.222],
        [0.773, 0.134, 0.213],
        [0.832, 0.124, 0.195],
        [0.936, 0.1, 0.168],
      ];
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) {
      const start = band.positions.length / 3;
      const width = high ? 0.029 : 0.024;
      for (const [index, [y, x, z]] of stations.entries()) {
        const center = side * x;
        for (const edge of [-1, 1]) {
          const outward = side * edge;
          vertex(
            band,
            [center + edge * width, y, face * (z - outward * 0.014) + 0.011],
            [side * 0.3, 0.17, face],
            [(edge + 1) / 2, index * 0.46],
            'Hips',
          );
        }
        if (index) {
          const a = start + 2 * (index - 1);
          if (face === 1) band.indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
          else band.indices.push(a, a + 3, a + 1, a, a + 2, a + 3);
        }
      }
      if (high) {
        const ink = part('BraidInk');
        for (let index = 1; index < stations.length; index++) {
          const [y0, x0, z0] = stations[index - 1];
          const [y1, x1, z1] = stations[index];
          const middle = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
          const peak = [side * middle[0], middle[1] + 0.019, face * (middle[2] + 0.005) + 0.011];
          for (const edge of [-1, 1]) {
            const point = [
              side * middle[0] + edge * 0.017,
              middle[1] - 0.009,
              face * (middle[2] + 0.005 - side * edge * 0.008) + 0.011,
            ];
            tube(ink, point, peak, 0.0038, 'Hips', 4);
          }
        }
      }
    }
  }
}

export function tailorFrankishInfantry(parts, part, helpers, { high }) {
  reprofileHeadwear(parts, high);
  addWovenPanels(part, helpers, high);
  if (!high) addDistantCap(part, helpers);
}

export function tintFrankishInfantry(materials, faction) {
  const reed = faction === 'reed';
  const tabard = reed ? [0.103, 0.246, 0.415, 1] : [0.405, 0.113, 0.113, 1];
  const trim = reed ? [0.94, 0.64, 0.267, 1] : [0.87, 0.773, 0.546, 1];
  const tints = {
    Cloth: tabard,
    Homespun: tabard,
    Accent: trim,
    BraidOchre: trim,
    ShieldBoard: reed ? [0.064, 0.17, 0.344, 1] : [0.39, 0.084, 0.087, 1],
    WornWool: reed ? [0.075, 0.133, 0.212, 1] : [0.244, 0.062, 0.091, 1],
    Iron: [0.425, 0.453, 0.478, 1],
  };
  for (const material of materials) {
    const tint = tints[material.name];
    if (tint) material.pbrMetallicRoughness.baseColorFactor = tint;
  }
}
