import * as THREE from 'three';

export const DUO_LOBE_RADIUS = 1.0;
export const DUO_HALF_SEPARATION = 0.68;

/**
 * Builds a single-shell, zero-interior-face CPK oxygen-molecule (O2) geometry
 * representing two fused spheres aligned along the local X-axis (+1, 0, 0).
 *
 * Using LatheGeometry eliminates internal overlapping faces that would otherwise
 * alpha-blend into a visible seam under `transparent: true` materials.
 */
export function createDuoMoleculeGeometry(
  lobeRadius = DUO_LOBE_RADIUS,
  halfSeparation = DUO_HALF_SEPARATION,
  radialSegments = 16,
  arcSegments = 10
): THREE.BufferGeometry {
  const safeSep = Math.min(halfSeparation, lobeRadius * 0.95);
  const alphaCut = Math.acos(safeSep / lobeRadius);
  const betaCut = Math.PI - alphaCut;
  const waistRadius = Math.sqrt(Math.max(0, lobeRadius * lobeRadius - safeSep * safeSep));

  // Build 2D profile in XY plane from bottom pole to top pole so LatheGeometry
  // winds triangles counter-clockwise with outward-facing front faces.
  const points: THREE.Vector2[] = [];

  // Bottom lobe: alpha from PI (bottom pole) to alphaCut (waist)
  for (let k = 0; k <= arcSegments; k++) {
    if (k === 0) {
      points.push(new THREE.Vector2(0, -safeSep - lobeRadius));
    } else if (k === arcSegments) {
      points.push(new THREE.Vector2(waistRadius, 0));
    } else {
      const alpha = Math.PI - (k / arcSegments) * (Math.PI - alphaCut);
      points.push(new THREE.Vector2(lobeRadius * Math.sin(alpha), -safeSep + lobeRadius * Math.cos(alpha)));
    }
  }

  // Top lobe: duplicate waist vertex for crisp CPK crease, then beta from betaCut to 0 (top pole)
  for (let k = 0; k <= arcSegments; k++) {
    if (k === 0) {
      points.push(new THREE.Vector2(waistRadius, 0));
    } else if (k === arcSegments) {
      points.push(new THREE.Vector2(0, safeSep + lobeRadius));
    } else {
      const beta = betaCut * (1 - k / arcSegments);
      points.push(new THREE.Vector2(lobeRadius * Math.sin(beta), safeSep + lobeRadius * Math.cos(beta)));
    }
  }

  const geometry = new THREE.LatheGeometry(points, radialSegments);
  const profileCount = points.length;

  // Replace default averaged lathe normals with exact analytic spherical normals
  // per lobe for studio-smooth shading and a razor-sharp waist crease.
  const posAttr = geometry.getAttribute('position');
  const normAttr = geometry.getAttribute('normal');
  for (let i = 0; i <= radialSegments; i++) {
    for (let j = 0; j < profileCount; j++) {
      const idx = i * profileCount + j;
      const vx = posAttr.getX(idx);
      const vy = posAttr.getY(idx);
      const vz = posAttr.getZ(idx);

      if (j === 0) {
        normAttr.setXYZ(idx, 0, -1, 0);
      } else if (j === profileCount - 1) {
        normAttr.setXYZ(idx, 0, 1, 0);
      } else {
        const centerY = j <= arcSegments ? -safeSep : safeSep;
        const nx = vx / lobeRadius;
        const ny = (vy - centerY) / lobeRadius;
        const nz = vz / lobeRadius;
        const len = Math.hypot(nx, ny, nz) || 1;
        normAttr.setXYZ(idx, nx / len, ny / len, nz / len);
      }
    }
  }
  normAttr.needsUpdate = true;

  // Strip the zero-area degenerate ring connecting bottom waist (j = arcSegments)
  // to top waist (j = arcSegments + 1) so raycasting and GPU don't process zero-area tris.
  const cleanIndices: number[] = [];
  for (let i = 0; i < radialSegments; i++) {
    for (let j = 0; j < profileCount - 1; j++) {
      if (j === arcSegments) continue;
      const base = j + i * profileCount;
      const a = base;
      const b = base + profileCount;
      const c = base + profileCount + 1;
      const d = base + 1;
      cleanIndices.push(a, b, d, c, d, b);
    }
  }
  geometry.setIndex(cleanIndices);

  // Align the molecule's long axis along local +X (+1, 0, 0)
  geometry.rotateZ(-Math.PI / 2);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}
