// Bake the detail model in bind space. Both detail levels also get the same
// winding correction on the generated ellipsoids and cylindrical surfaces.
function orientFaces({ indices, positions: p, normals: n }) {
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]);
    const v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const facing = cross.reduce(
      (sum, value, k) => sum + value * (n[a + k] + n[b + k] + n[c + k]),
      0,
    );
    if (facing < 0) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
}

// Rasterize just the clothing and anatomy into a 7 mm grid. Movable gear
// must not leave a permanent shadow on the tunic when a guard drops.
function bakeOcclusion(parts, materials) {
  const scale = 144,
    width = 320,
    height = 384;
  const grid = new Uint8Array(width * height * 192);
  const cell = (x, y, z) =>
    Math.round(x) + 160 + width * (Math.round(y) + 32 + height * (Math.round(z) + 108));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const { positions, indices, regions } of parts) {
    // Accessories can change or disappear. They must not leave the shape of
    // an iron nasal guard, beard or cloak baked into uncovered skin and linen.
    const accessory = new Uint8Array(positions.length / 3);
    for (const { start, count, name } of regions ?? []) {
      if (name !== 'face' && name !== 'mouth' && name !== 'brow')
        accessory.fill(1, start, start + count);
    }
    const at = (i) => positions.slice(3 * i, 3 * i + 3).map((v) => v * scale);
    for (let i = 0; i < indices.length; i += 3) {
      if (accessory[indices[i]]) continue;
      const a = at(indices[i]),
        b = at(indices[i + 1]),
        c = at(indices[i + 2]);
      const steps = Math.ceil(Math.max(dist(a, b), dist(b, c), dist(c, a)) * 1.4) || 1;
      for (let j = 0; j <= steps; j++)
        for (let k = 0; k <= steps - j; k++) {
          const s = j / steps,
            t = k / steps,
            r = 1 - s - t;
          grid[
            cell(
              a[0] * r + b[0] * s + c[0] * t,
              a[1] * r + b[1] * s + c[1] * t,
              a[2] * r + b[2] * s + c[2] * t,
            )
          ] = 1;
        }
    }
  }
  const rays = Array.from({ length: 80 }, (_, i) => {
    const y = (2 * (i + 0.5)) / 80 - 1,
      r = Math.sqrt(1 - y * y),
      angle = i * 2.39996323;
    return [r * Math.cos(angle), y, r * Math.sin(angle)];
  });
  for (const part of parts) {
    const { positions: p, normals: n } = part;
    const name = materials[part.material].name;
    part.colors = [];
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] * scale + n[i],
        y = p[i + 1] * scale + n[i + 1],
        z = p[i + 2] * scale + n[i + 2];
      let total = 0,
        shade = 0;
      for (const [dx, dy, dz] of rays) {
        const cosine = dx * n[i] + dy * n[i + 1] + dz * n[i + 2];
        if (cosine <= 0) continue;
        total += cosine;
        for (let d = 1; d < 23; d++) {
          if (!grid[cell(x + dx * d, y + dy * d, z + dz * d)]) continue;
          shade += cosine * (1 - d / 26);
          break;
        }
      }
      const occlusion = shade / Math.max(1, total);
      const light = Math.max(0.18, 1 - 1.19 * occlusion) * (0.74 + 0.26 * Math.min(1, p[i + 1]));
      const warmth = name === 'Skin' ? 0.65 : 0.22;
      // The visor shades the eye sockets. Windburn concentrates on the
      // cheekbones and the tip of the nose, fading toward the jaw.
      const face = name === 'Skin' && p[i + 1] > 1.59 && p[i + 2] > 0.14;
      const flush = face ? Math.exp(-(((p[i + 1] - 1.672) / 0.029) ** 2)) : 0;
      const browShadow = face ? 1 - 0.32 * Math.exp(-(((p[i + 1] - 1.721) / 0.025) ** 2)) : 1;
      const strand =
        name === 'SpearHair'
          ? 0.76 +
            0.156 * Math.sin(315 * p[i] + 14 * p[i + 1] + 7 * p[i + 2]) +
            0.082 * Math.cos(506 * p[i] + 18 * p[i + 1])
          : 1;
      const tone = light * strand * browShadow;
      part.colors.push(
        tone,
        tone * (1 - warmth * occlusion) * (1 - 0.19 * flush),
        tone * (1 - 0.8 * warmth * occlusion) * (1 - 0.15 * flush),
      );
    }
  }
}

export function finishWarrior(geometry, materials, joints, { high, culture, faction }) {
  const reed = faction === 'reed',
    frankish = culture === 'frankish';
  const blue = frankish ? [0.066, 0.154, 0.34] : [0.055, 0.169, 0.18];
  const red = frankish ? [0.405, 0.063, 0.046] : [0.338, 0.053, 0.037];
  const wool = reed ? blue : red;
  const hair = frankish
    ? reed
      ? [0.207, 0.084, 0.034]
      : [0.315, 0.138, 0.042]
    : reed
      ? [0.465, 0.204, 0.061]
      : [0.145, 0.062, 0.029];
  const trim = reed ? [0.98, 0.54, 0.093] : [0.88, 0.706, 0.447];
  const colors = {
    Iron: [0.54, 0.46, 0.39],
    Skin: reed ? [0.98, 0.518, 0.296] : [0.83, 0.411, 0.232],
    ShieldBoard: reed ? (frankish ? blue : [0.049, 0.157, 0.164]) : red,
    Wood: [0.39, 0.17, 0.068],
    Accent: trim,
    Cloth: wool,
    Cloak: wool.map((v) => v * 1.35),
    WornWool: wool,
    BraidOchre: trim,
    SpearHair: hair,
    SpearHairShadow: hair.map((v) => v * 0.39),
    Homespun: frankish
      ? reed
        ? [0.45, 0.46, 0.438]
        : [0.39, 0.317, 0.232]
      : reed
        ? [0.53, 0.382, 0.272]
        : [0.325, 0.286, 0.174],
    WrapLinen: reed ? [0.57, 0.415, 0.245] : [0.367, 0.27, 0.167],
  };
  for (const material of materials) {
    const tint = colors[material.name];
    if (tint) material.pbrMetallicRoughness.baseColorFactor = [...tint, 1];
  }
  for (const [name, parts] of Object.entries(geometry)) {
    for (const [index, part] of parts.entries()) {
      // Preserve the reverse triangles on the two-sided cloak hem.
      if (name !== 'Quiver' && (name !== 'LeaderCloak' || index >= 2)) orientFaces(part);
    }
  }
  if (!high) return;
  const drop = 0.132;
  for (const { positions: p, joints: bone, material } of geometry.Body) {
    for (let i = 0; i < p.length; i += 3) {
      const joint = joints[bone[(4 * i) / 3]][0];
      if (joint === 'Head') {
        p[i] *= 0.86;
        p[i + 1] = 1.72 + (p[i + 1] - 1.72) * 0.97;
        p[i + 2] = 0.066 + p[i + 2] * 0.955;
      }
      if (/Leg|Foot/.test(joint)) {
        const y = p[i + 1];
        const sign = joint.endsWith('.R') ? 1 : -1;
        const axis = sign * 0.14;
        const calf = Math.max(0, Math.min(1, (y - 0.115) / 0.07));
        p[i] = axis + (p[i] - axis) * (0.9 - 0.165 * calf);
        p[i + 2] *= 1 - 0.096 * calf;
        p[i] += sign * 0.27 * Math.max(0, p[i + 2]) * Math.max(0, 1 - y / 0.18);
      } else if (/Arm|Hand/.test(joint)) {
        const weight = Math.max(0, Math.min(1, (1.48 - p[i + 1]) / 0.25));
        p[i + 1] -= weight * drop;
      } else {
        const y = p[i + 1];
        const waist = Math.max(0, 1 - Math.abs(y - 0.98) / 0.42);
        if (joint === 'Head' || materials[material].name !== 'WornWool') {
          const torso = Math.max(0, 1 - Math.abs(y - 1.08) / 0.47);
          if (frankish && y < 0.92) p[i + 1] -= (0.92 - y) * 0.27;
          p[i] *= 0.89 - 0.156 * waist - 0.075 * torso;
          p[i + 2] *= 0.97 - 0.127 * waist - 0.043 * torso;
        }
        p[i + 1] -= 0.026 * Math.max(0, 1 - Math.abs(y - 0.9) / 0.65);
      }
    }
  }
  bakeOcclusion(geometry.Body, materials);
}
