import { smooth } from './import-sculpt.mjs';
const ramp = (x, a, b) => smooth((x - a) / (b - a));
export function fitHead(body, x, y, z, height = 1.649, forward = 0.052) {
  const yaw = -0.025,
    tilt = 0.155,
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.cos(tilt),
    b = Math.sin(tilt);
  const transform = (x, y, z) => [
    c * (x * a - y * b) + z * s,
    x * b + y * a,
    -s * (x * a - y * b) + c * z,
  ];
  const p = transform(x - 0.004, y - 1.618, z - 0.003);
  body.positions.push(0.925 * p[0], height + 0.925 * p[1], forward + 0.925 * p[2]);
  return transform;
}
export function fitBoot(body, x, y, z, mirror, place = (x, y, z) => [x, y, z]) {
  const t = ramp(y, 0.105, 0.406),
    side = mirror ? 1 : -1;
  const dx = x + 0.343 - 0.086 * t,
    dz = z - 0.272 + 0.257 * t;
  const vx = 0.945 * dx + 0.327 * dz,
    vz = -0.327 * dx + 0.945 * dz;
  body.positions.push(
    ...place(side * (0.34 - 0.72 * vx), 0.201 + y * 1.103, 0.145 + 0.77 * vz + 0.003 * t),
  );
  const transform = (x, y, z) => [-side * (0.945 * x + 0.327 * z), y, -0.327 * x + 0.945 * z];
  return transform;
}
export function keep(kind, x, y, z) {
  return !(kind === 'head'
    ? y < 1.587 + 0.108 * x - 0.044 * ramp(z, 0.058, 0.131)
    : y > 0.394 || x > -0.12 || z < -0.04 || (x < -0.395 && y > 0.16) || (x < -0.355 && y > 0.28));
}
