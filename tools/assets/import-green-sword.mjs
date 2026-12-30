// Landmarks in thousandths of the supplied sculpt's unit, after leveling the boots.
import { swordRig, fitSwordClip } from './sword-rig.mjs';
import { importSculpt, smooth } from './import-sculpt.mjs';
import { paintSword, strands } from './sword-materials.mjs';
const c = Math.cos(0.201),
  s = Math.sin(0.201);
const leveled = (x, y, z) => [x, c * y - s * z, s * y + c * z];
const scale = 1.94 / 953;
const world = ([x, y, z]) => [(-14 - x) * scale, (y + 434) * scale, (z + 87) * scale];
const pivots = {
  'UpperArm.R': [-165, 220, -80],
  'LowerArm.R': [-207, 74, -59],
  'Hand.R': [-232, -64, -27],
  'UpperArm.L': [145, 209, -82],
  'LowerArm.L': [203, 60, -78],
  'Hand.L': [140, -10, 2],
  Head: [-15, 389, -56],
  Neck: [-15, 294, -75],
  'UpperLeg.R': [-99, -48, -91],
  'LowerLeg.R': [-130, -240, -105],
  'Foot.R': [-160, -386, -121],
  'UpperLeg.L': [73, -48, -82],
  'LowerLeg.L': [105, -240, -83],
  'Foot.L': [132, -386, -97],
};
// Work along the sword's fuller and in the tilted plane of the shield.
const axis = [306, -253, 399].map((n) => n / Math.hypot(306, 253, 399));
const along = ([x, y, z]) => (x + 291) * axis[0] + (y + 25) * axis[1] + (z + 90) * axis[2];
function partAt([x, y, z]) {
  const d = along([x, y, z]);
  const r = Math.hypot(x + 291 - d * axis[0], y + 25 - d * axis[1], z + 90 - d * axis[2]);
  if ((d < 49 && r < 28 && x < -249) || (d > 124 && r < (d < 157 ? 47 : 32))) return 'Sword';
  if (0.61 * x + 0.792 * z - 0.092 * y > 107 && Math.hypot(0.792 * x - 0.61 * z - 111, y + 7) < 198)
    return 'Shield';
  return 'Body';
}
const { segment, fitEquipment } = swordRig({
  axis,
  along,
  scale,
  shieldCenter: world([166, -7, 36]),
  gripStart: 49,
  gripEnd: 128,
  partAt,
  weightsAt,
  seed: (x, y, z) => x < -215 && y < -50 && y > -83 && z > -45 && z < 0,
  accept: (_, y) => y < 10,
});
// The hanging corner of the cloak runs behind the sword arm and both calves.
function mantle(x, y, z) {
  if (y < -350) return false;
  if (y < -193) {
    const t = Math.max(0, Math.min(1, (-y - 215) / 122));
    const dx = x < 0 ? x + 120 + t * 39 : x - 102 - t * 21;
    const dz = z + (x < 0 ? 98 : 89) + t * 18;
    const leg = Math.hypot(dx, dz) < 82 - 14 * t;
    return !leg && (z < -110 || x < -219);
  }
  return (
    z < -143 ||
    (x < -153 && z < -109) ||
    (x < -193 && z < -74) ||
    (x > 136 && z < -112) ||
    (y > 55 && z < -121)
  );
}
function weightsAt([x, y, z], grip) {
  if (grip) {
    const hand = smooth((10 - y) / 41);
    return { 'Hand.R': hand, 'LowerArm.R': 1 - hand };
  }
  if (y < -118) {
    // The back of both calves is welded into the train. Taper each leg's
    // influence across the shared cloth instead of pinning those vertices.
    const train = smooth((-z - 129) / 51) * smooth((y + 378) / 50);
    const leg =
      smooth((-y - 132) / 94) *
      (1 -
        train *
          (1 - 0.42 * smooth((Math.abs(x + 14) - 45) / 73) * smooth((240 - Math.abs(x)) / 80)));
    const side = x < -10 ? '.R' : '.L',
      calf = smooth((-y - 197) / 80),
      foot = smooth((-y - 342) / 52);
    return {
      Hips: 1 - leg,
      ['UpperLeg' + side]: leg * (1 - calf),
      ['LowerLeg' + side]: leg * calf * (1 - foot),
      ['Foot' + side]: leg * foot,
    };
  }
  if (y > 268) {
    const head = smooth((y - 286) / 49) * smooth((177 - Math.abs(x + 15)) / 52);
    return { Head: head, Chest: 1 - head };
  }
  const right = x < -14,
    side = right ? '.R' : '.L';
  const arm = right
    ? smooth((-x - 144) / 31) *
      smooth((z + 136) / 32) *
      smooth((x + 287) / 34) *
      smooth((218 - y) / 118) *
      smooth((y + 13) / 23)
    : Math.max(
        smooth((x - 137) / 45) * smooth((z + 121) / 48) * smooth((215 - y) / 119),
        smooth((0.61 * x + 0.792 * z - 60) / 41) *
          smooth((x - 89) / 45) *
          smooth((y + 85) / 40) *
          smooth((105 - y) / 50),
      );
  const wrist = right
    ? smooth((5 - y) / 48)
    : Math.max(smooth((38 - y) / 45), smooth((z + 60) / 52));
  const elbow = smooth((127 - y) / 99),
    chest = smooth((y + 35) / 181),
    hip = smooth((30 - y) / 92);
  return {
    Hips: (1 - arm) * hip,
    Spine: (1 - arm) * (1 - hip) * (1 - chest),
    Chest: (1 - arm) * (1 - hip) * chest,
    ['UpperArm' + side]: arm * (1 - elbow),
    ['LowerArm' + side]: arm * elbow * (1 - wrist),
    ['Hand' + side]: arm * elbow * wrist,
  };
}
function hairMask(body) {
  const indices = [];
  for (const [i, [x, y, z]] of body.points.entries()) {
    if (strands(x, y, z)) indices.push(i);
  }
  return indices;
}
await importSculpt({
  sha256: '19d5349c4f1b06781fa08b3e50a0da0cb506686e87207405ceedbc2006e6e8b5',
  name: 'Green Sword',
  role: 'sword',
  output: 'green-sword.glb',
  equipment: { Sword: 'Hand.R', Shield: 'Hand.L' },
  world,
  leveled,
  pivots,
  segment,
  partAt,
  skinWeights: (_, region) => region.weights,
  measure: (xyz, name) => (name === 'Sword' ? along(xyz) : xyz[1]),
  fitEquipment,
  fitClip: (clip) => fitSwordClip(clip, [-0.24, 1, 0.18], 0.52),
  claspPoint: [-70, 216, 39],
  hairMask,
  paint: (args) => paintSword(args, partAt, along, mantle),
});
