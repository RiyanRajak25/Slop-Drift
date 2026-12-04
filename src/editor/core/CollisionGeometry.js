// Turns the authoritative collision data into line segments for the editor overlay.
//
// Placement maps register circles through World.setObstacles(); Tokyo registers oriented boxes in
// world.tokyoSolids. Both are real collision, so both must be drawn — otherwise the overlay claims
// the car can drive through a building. This module is pure (no THREE) so it can be unit-tested.

/**
 * @param {{ obstacles?: number[], tokyoSolids?: Array<{p?: {x:number,y?:number,z:number}, r?: number, box?: {tx:number,tz:number,length:number,width:number}}>, heightAt?: (x:number, z:number) => number }} world
 * @param {{ segments?: number, lift?: number }} [options]
 * @returns {number[]} flat xyz triples, two points per segment
 */
export function collisionSegments(world, { segments = 18, lift = 0.35 } = {}) {
  const points = [];
  const height = (x, z, fallback = 0) => {
    const sampled = world?.heightAt?.(x, z);
    return (Number.isFinite(sampled) ? sampled : (Number.isFinite(fallback) ? fallback : 0)) + lift;
  };
  const pushCircle = (x, z, r) => {
    if (![x, z, r].every(Number.isFinite) || r <= 0) return;
    const y = height(x, z);
    for (let k = 0; k < segments; k += 1) {
      const a = (k / segments) * Math.PI * 2;
      const b = ((k + 1) / segments) * Math.PI * 2;
      points.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      points.push(x + Math.cos(b) * r, y, z + Math.sin(b) * r);
    }
  };

  const triples = world?.obstacles ?? [];
  for (let i = 0; i < triples.length; i += 3) pushCircle(triples[i], triples[i + 1], triples[i + 2]);

  const solids = world?.tokyoSolids;
  if (Array.isArray(solids)) {
    for (const item of solids) {
      const p = item?.p;
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      if (item.box) {
        const { tx, tz, length, width } = item.box;
        if (![tx, tz, length, width].every(Number.isFinite)) continue;
        const y = height(p.x, p.z, p.y);
        const corners = [[-length, -width], [length, -width], [length, width], [-length, width]];
        for (let k = 0; k < 4; k += 1) {
          const [u0, v0] = corners[k];
          const [u1, v1] = corners[(k + 1) % 4];
          points.push(
            p.x + u0 * tx - v0 * tz, y, p.z + u0 * tz + v0 * tx,
            p.x + u1 * tx - v1 * tz, y, p.z + u1 * tz + v1 * tx,
          );
        }
      } else if (Number.isFinite(item.r)) {
        pushCircle(p.x, p.z, item.r);
      }
    }
  }
  return points;
}
