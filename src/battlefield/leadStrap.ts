import { Mesh, Vector3, VertexBuffer, VertexData } from '@babylonjs/core';

const STRAP_HALF_WIDTH = 0.012;
const STRAP_HALF_THICKNESS = 0.0025;

export function updateLeadStrap(mesh: Mesh, path: Vector3[], acrossHint: Vector3): void {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const rightHanded = mesh.getScene().useRightHandedSystem;
  let across: Vector3 | undefined;
  for (let i = 0; i < path.length; i++) {
    const before = path[Math.max(0, i - 1)];
    const after = path[Math.min(i + 1, path.length - 1)];
    const direction = after.subtract(before).normalize();
    const hint = Math.abs(Vector3.Dot(direction, acrossHint)) > 0.96 ? Vector3.Up() : acrossHint;
    // Transport the last section through the bend so the leather does not
    // twist abruptly when the curve turns along its initial axis.
    const transported = across && across.subtract(direction.scale(Vector3.Dot(across, direction)));
    across =
      transported && transported.lengthSquared() > 0.001
        ? transported.normalize()
        : Vector3.Cross(direction, hint).normalize();
    const edge = Vector3.Cross(across, direction).normalize();
    const point = path[i];
    for (const [wide, thin] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(
        ...point
          .add(across.scale(wide * STRAP_HALF_WIDTH))
          .add(edge.scale(thin * STRAP_HALF_THICKNESS))
          .asArray(),
      );
    }
    if (i === 0) continue;
    for (let corner = 0; corner < 4; corner++) {
      const a = 4 * (i - 1) + corner;
      const b = 4 * (i - 1) + ((corner + 1) % 4);
      if (rightHanded) indices.push(a, a + 4, b, b, a + 4, b + 4);
      else indices.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
  VertexData.ComputeNormals(positions, indices, normals, { useRightHandedSystem: rightHanded });
  if (mesh.getTotalVertices() === path.length * 4) {
    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
    mesh.updateVerticesData(VertexBuffer.NormalKind, normals);
  } else {
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    data.indices = indices;
    data.applyToMesh(mesh, true);
  }
}
