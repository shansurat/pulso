import * as THREE from 'three';

export const DUO_LOBE_RADIUS = 1.0;
export const DUO_HALF_SEPARATION = 0.68;

export const TRIO_LOBE_RADIUS = 1.0;
export const TRIO_RING_RADIUS = 0.79;

export const PENTAMER_LOBE_RADIUS = 0.96;
export const PENTAMER_EQ_RADIUS = 0.76;
export const PENTAMER_AXIAL_Z = PENTAMER_EQ_RADIUS * Math.SQRT2;

const SQRT3 = Math.sqrt(3);
export const TRIO_LOBE_CENTERS: readonly THREE.Vector3[] = [
  new THREE.Vector3(TRIO_RING_RADIUS, 0, 0),
  new THREE.Vector3(-TRIO_RING_RADIUS / 2, (TRIO_RING_RADIUS * SQRT3) / 2, 0),
  new THREE.Vector3(-TRIO_RING_RADIUS / 2, (-TRIO_RING_RADIUS * SQRT3) / 2, 0),
];

export const PENTAMER_LOBE_CENTERS: readonly THREE.Vector3[] = [
  new THREE.Vector3(PENTAMER_EQ_RADIUS, 0, 0),
  new THREE.Vector3(-PENTAMER_EQ_RADIUS / 2, (PENTAMER_EQ_RADIUS * SQRT3) / 2, 0),
  new THREE.Vector3(-PENTAMER_EQ_RADIUS / 2, (-PENTAMER_EQ_RADIUS * SQRT3) / 2, 0),
  new THREE.Vector3(0, 0, PENTAMER_AXIAL_Z),
  new THREE.Vector3(0, 0, -PENTAMER_AXIAL_Z),
];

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

/**
 * Builds a watertight, zero-interior-face CPK equilateral 3-sphere cluster (trimer)
 * in the local XY plane with lobes centered at 0°, 120°, and 240° (`TRIO_LOBE_CENTERS`).
 *
 * Uses the 1/6 fundamental domain (y >= 0 half of lobe 0 clipped against the +60°
 * Voronoi bisector plane), mirrors across y = 0 for bit-for-bit seam symmetry, then
 * stamps 3 copies rotated by 0° / 120° / 240° with exact analytic spherical normals.
 */
export function createTrioMoleculeGeometry(
  lobeRadius = TRIO_LOBE_RADIUS,
  ringRadius = TRIO_RING_RADIUS,
  widthSegments = 16,
  heightSegments = 12
): THREE.BufferGeometry {
  // Ensure even segment counts so y = 0 lies cleanly along existing meridians
  const wSeg = widthSegments % 2 === 0 ? widthSegments : widthSegments + 1;
  const hSeg = heightSegments % 2 === 0 ? heightSegments : heightSegments + 1;

  // Keep ringRadius safely inside lobeRadius so all 3 spheres form a solid core (no pinhole)
  const safeRing = Math.min(ringRadius, lobeRadius * 0.92);
  const circRadius = Math.sqrt(Math.max(1e-6, lobeRadius * lobeRadius - 0.75 * safeRing * safeRing));
  const tripleZ = Math.sqrt(Math.max(1e-6, lobeRadius * lobeRadius - safeRing * safeRing));
  const gammaMax = Math.acos(Math.max(-1, Math.min(1, -safeRing / (2 * circRadius))));

  // Plane 1 normal: n1 · p >= 0 keeps phi <= +60° (which on y >= 0 implies phi >= -60°)
  const n1x = SQRT3 / 2;
  const n1y = -0.5;
  const EPS = 1e-7;
  const SNAP_EPS = 2e-3;

  const snapPointOntoCreaseArc = (px: number, py: number, pz: number): THREE.Vector3 => {
    if (Math.abs(py) < 1e-5) {
      return new THREE.Vector3(0, 0, (pz >= 0 ? 1 : -1) * tripleZ);
    }

    const s = 0.5 * px + (SQRT3 / 2) * py;
    const rawGamma = Math.atan2(pz, s - safeRing / 2);
    const gamma = Math.max(-gammaMax, Math.min(gammaMax, rawGamma));
    const sExact = Math.max(0, safeRing / 2 + circRadius * Math.cos(gamma));
    const zExact = circRadius * Math.sin(gamma);
    return new THREE.Vector3(0.5 * sExact, (SQRT3 / 2) * sExact, zExact);
  };

  const projectOntoCreaseArc = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    da: number,
    db: number
  ): THREE.Vector3 => {
    const t = da / (da - db);
    return snapPointOntoCreaseArc(
      a.x + t * (b.x - a.x),
      a.y + t * (b.y - a.y),
      a.z + t * (b.z - a.z)
    );
  };

  // Base sphere for lobe 0 with poles along ±Z (equator in XY, clean meridian along y = 0)
  const baseSphere = new THREE.SphereGeometry(lobeRadius, wSeg, hSeg);
  baseSphere.rotateX(Math.PI / 2);
  baseSphere.translate(safeRing, 0, 0);

  const srcPos = baseSphere.getAttribute('position');
  const srcIndex = baseSphere.getIndex();
  const triCount = srcIndex ? srcIndex.count / 3 : srcPos.count / 3;

  const halfLobeTris: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];

  const readVert = (idx: number): THREE.Vector3 => {
    const x = srcPos.getX(idx);
    const rawY = srcPos.getY(idx);
    const z = srcPos.getZ(idx);
    const y = Math.abs(rawY) < 1e-6 ? 0 : rawY;
    // Snap near-crease vertices strictly onto the exact crease arc to avoid microscopic sliver triangles
    if (y >= 0 && Math.abs(n1x * x + n1y * y) < SNAP_EPS) {
      return snapPointOntoCreaseArc(x, y, z);
    }
    return new THREE.Vector3(x, y, z);
  };

  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = srcIndex ? srcIndex.getX(t * 3) : t * 3;
    const i1 = srcIndex ? srcIndex.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = srcIndex ? srcIndex.getX(t * 3 + 2) : t * 3 + 2;

    const v0 = readVert(i0);
    const v1 = readVert(i1);
    const v2 = readVert(i2);

    // Keep strictly the y >= 0 hemisphere of lobe 0
    if (v0.y + v1.y + v2.y <= 1e-7) continue;

    // Clip triangle against plane 1 (n1 · p >= 0) via Sutherland-Hodgman
    const input = [v0, v1, v2];
    const poly: THREE.Vector3[] = [];

    for (let k = 0; k < input.length; k++) {
      const curr = input[k];
      const next = input[(k + 1) % input.length];
      const dCurr = n1x * curr.x + n1y * curr.y;
      const dNext = n1x * next.x + n1y * next.y;
      const currIn = dCurr >= -EPS;
      const nextIn = dNext >= -EPS;

      if (currIn) {
        poly.push(curr);
      }
      if (currIn !== nextIn) {
        poly.push(projectOntoCreaseArc(curr, next, dCurr, dNext));
      }
    }

    // Remove duplicate consecutive vertices created when a vertex sits directly on plane 1
    const deduped: THREE.Vector3[] = [];
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k];
      const prev = deduped[deduped.length - 1];
      if (!prev || prev.distanceToSquared(p) > 1e-12) {
        deduped.push(p);
      }
    }
    if (deduped.length > 1 && deduped[0].distanceToSquared(deduped[deduped.length - 1]) <= 1e-12) {
      deduped.pop();
    }

    if (deduped.length < 3) continue;

    for (let k = 1; k < deduped.length - 1; k++) {
      const a = deduped[0];
      const b = deduped[k];
      const c = deduped[k + 1];
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      cross.crossVectors(e1, e2);
      if (cross.lengthSq() > 1e-18) {
        halfLobeTris.push([a, b, c]);
      }
    }
  }

  baseSphere.dispose();

  // Mirror across y = 0 (reversing winding) to form symmetric Lobe 0
  const lobe0Tris: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  for (const [a, b, c] of halfLobeTris) {
    lobe0Tris.push([a, b, c]);
    lobe0Tris.push([
      new THREE.Vector3(a.x, -a.y, a.z),
      new THREE.Vector3(c.x, -c.y, c.z),
      new THREE.Vector3(b.x, -b.y, b.z),
    ]);
  }

  // Stamp 3 copies rotated by 0°, 120°, 240° around +Z with exact analytic spherical normals
  const totalVerts = lobe0Tris.length * 3 * 3;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  let ptr = 0;
  for (let lobe = 0; lobe < 3; lobe++) {
    const angle = (lobe * 2 * Math.PI) / 3;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const cx = safeRing * cosA;
    const cy = safeRing * sinA;

    for (const tri of lobe0Tris) {
      for (let v = 0; v < 3; v++) {
        const p = tri[v];
        const rx = p.x * cosA - p.y * sinA;
        const ry = p.x * sinA + p.y * cosA;
        const rz = p.z;

        positions[ptr] = rx;
        positions[ptr + 1] = ry;
        positions[ptr + 2] = rz;

        const nx = rx - cx;
        const ny = ry - cy;
        const nz = rz;
        const len = Math.hypot(nx, ny, nz) || 1;
        normals[ptr] = nx / len;
        normals[ptr + 1] = ny / len;
        normals[ptr + 2] = nz / len;

        ptr += 3;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

interface BisectorPlane {
  mid: THREE.Vector3;
  normal: THREE.Vector3; // unit normal pointing toward active lobe center
  delta: number;         // |center - mid| = 0.5 * |c_i - c_j|
  circRadius: number;    // exact radius of S_i ∩ plane
}

/**
 * Builds a zero-interior-face 3D trigonal bipyramid 5-sphere CPK cluster (pentamer)
 * for 5-member Team nodes (3 equatorial spheres in XY + top & bottom axial spheres on ±Z).
 *
 * Clips each equal-radius sphere against its 4 neighbor Voronoi perpendicular-bisector
 * half-spaces, re-projects cut vertices onto the exact intersection circles and
 * triple-junction vertices (`|p - c_i| = r`), and writes analytic spherical normals.
 */
export function createPentamerMoleculeGeometry(
  lobeRadius = PENTAMER_LOBE_RADIUS,
  eqRadius = PENTAMER_EQ_RADIUS,
  widthSegments = 24,
  heightSegments = 16
): THREE.BufferGeometry {
  const safeEq = Math.min(eqRadius, lobeRadius * 0.92);
  const axialZ = safeEq * Math.SQRT2;

  const centers = [
    new THREE.Vector3(safeEq, 0, 0),
    new THREE.Vector3(-safeEq / 2, (safeEq * SQRT3) / 2, 0),
    new THREE.Vector3(-safeEq / 2, (-safeEq * SQRT3) / 2, 0),
    new THREE.Vector3(0, 0, axialZ),
    new THREE.Vector3(0, 0, -axialZ),
  ];

  const EPS = 1e-7;
  const PLANE_ON_EPS = 1e-5;

  const projectOntoTwoPlanesAndSphere = (
    p: THREE.Vector3,
    ci: THREE.Vector3,
    pA: BisectorPlane,
    pB: BisectorPlane
  ): THREE.Vector3 => {
    const g = pA.normal.dot(pB.normal);
    const denom = 1 - g * g;
    if (denom <= 1e-8) return p;

    // Closest point q on line (pA ∩ pB) to sphere center ci:
    // (q - ci) = alpha * nA + beta * nB, with (q - ci)·nA = -deltaA and (q - ci)·nB = -deltaB
    const alpha = (-pA.delta + g * pB.delta) / denom;
    const beta = (-pB.delta + g * pA.delta) / denom;
    const q = new THREE.Vector3()
      .copy(ci)
      .addScaledVector(pA.normal, alpha)
      .addScaledVector(pB.normal, beta);

    const lineDir = new THREE.Vector3().crossVectors(pA.normal, pB.normal).normalize();
    const distSq = q.distanceToSquared(ci);
    const halfChord = Math.sqrt(Math.max(0, lobeRadius * lobeRadius - distSq));
    const sign = new THREE.Vector3().subVectors(p, q).dot(lineDir) >= 0 ? 1 : -1;
    return q.addScaledVector(lineDir, sign * halfChord);
  };

  const projectOntoSinglePlaneCircle = (
    p: THREE.Vector3,
    plane: BisectorPlane
  ): THREE.Vector3 => {
    const signedDist = new THREE.Vector3().subVectors(p, plane.mid).dot(plane.normal);
    const onPlane = new THREE.Vector3().copy(p).addScaledVector(plane.normal, -signedDist);
    const radial = new THREE.Vector3().subVectors(onPlane, plane.mid);
    const rLen = radial.length();
    if (rLen <= 1e-8) return onPlane;
    return new THREE.Vector3().copy(plane.mid).addScaledVector(radial, plane.circRadius / rLen);
  };

  // Re-projects any boundary vertex onto exact sphere |p - ci| = r while respecting all active planes
  const projectBoundaryVertex = (
    p: THREE.Vector3,
    ci: THREE.Vector3,
    planes: BisectorPlane[]
  ): THREE.Vector3 => {
    const active: BisectorPlane[] = [];
    for (const pl of planes) {
      const d = (p.x - pl.mid.x) * pl.normal.x + (p.y - pl.mid.y) * pl.normal.y + (p.z - pl.mid.z) * pl.normal.z;
      if (Math.abs(d) <= PLANE_ON_EPS) {
        active.push(pl);
      }
    }

    if (active.length === 0) return p;

    if (active.length >= 2) {
      return projectOntoTwoPlanesAndSphere(p, ci, active[0], active[1]);
    }

    const projected = projectOntoSinglePlaneCircle(p, active[0]);
    // If outward radial projection on active[0] crossed any other neighbor plane, snap to their exact triple point
    for (const pl of planes) {
      if (pl === active[0]) continue;
      const d =
        (projected.x - pl.mid.x) * pl.normal.x +
        (projected.y - pl.mid.y) * pl.normal.y +
        (projected.z - pl.mid.z) * pl.normal.z;
      if (d < -EPS) {
        return projectOntoTwoPlanesAndSphere(projected, ci, active[0], pl);
      }
    }
    return projected;
  };

  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let i = 0; i < centers.length; i++) {
    const ci = centers[i];

    // Build active Voronoi bisector planes for lobe i (skipping non-intersecting pairs where delta >= r)
    const planes: BisectorPlane[] = [];
    for (let j = 0; j < centers.length; j++) {
      if (j === i) continue;
      const cj = centers[j];
      const diff = new THREE.Vector3().subVectors(ci, cj);
      const pairDist = diff.length();
      const delta = 0.5 * pairDist;
      if (delta >= lobeRadius - 1e-6) continue;
      planes.push({
        mid: new THREE.Vector3().addVectors(ci, cj).multiplyScalar(0.5),
        normal: diff.divideScalar(pairDist),
        delta,
        circRadius: Math.sqrt(Math.max(0, lobeRadius * lobeRadius - delta * delta)),
      });
    }

    const sphere = new THREE.SphereGeometry(lobeRadius, widthSegments, heightSegments);
    // Align axial lobes' poles with Z and equatorial lobes' poles with Z for uniform crease angles
    sphere.rotateX(Math.PI / 2);
    sphere.translate(ci.x, ci.y, ci.z);

    const srcPos = sphere.getAttribute('position');
    const srcIdx = sphere.getIndex();
    const triCount = srcIdx ? srcIdx.count / 3 : srcPos.count / 3;

    const readVert = (vIdx: number): THREE.Vector3 =>
      new THREE.Vector3(srcPos.getX(vIdx), srcPos.getY(vIdx), srcPos.getZ(vIdx));

    for (let t = 0; t < triCount; t++) {
      const i0 = srcIdx ? srcIdx.getX(t * 3) : t * 3;
      const i1 = srcIdx ? srcIdx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = srcIdx ? srcIdx.getX(t * 3 + 2) : t * 3 + 2;

      let poly: THREE.Vector3[] = [
        readVert(i0),
        readVert(i1),
        readVert(i2),
      ];

      // Sequentially clip polygon against every active neighbor bisector half-space
      for (const pl of planes) {
        if (poly.length < 3) break;
        const nextPoly: THREE.Vector3[] = [];
        for (let k = 0; k < poly.length; k++) {
          const curr = poly[k];
          const next = poly[(k + 1) % poly.length];
          const dCurr =
            (curr.x - pl.mid.x) * pl.normal.x +
            (curr.y - pl.mid.y) * pl.normal.y +
            (curr.z - pl.mid.z) * pl.normal.z;
          const dNext =
            (next.x - pl.mid.x) * pl.normal.x +
            (next.y - pl.mid.y) * pl.normal.y +
            (next.z - pl.mid.z) * pl.normal.z;
          const currIn = dCurr >= -EPS;
          const nextIn = dNext >= -EPS;

          if (currIn) {
            nextPoly.push(curr);
          }
          if (currIn !== nextIn) {
            const ratio = dCurr / (dCurr - dNext);
            nextPoly.push(new THREE.Vector3().lerpVectors(curr, next, ratio));
          }
        }
        poly = nextPoly;
      }

      if (poly.length < 3) continue;

      // Project cut boundary vertices onto exact circle arcs / triple junctions and deduplicate
      const projectedPoly: THREE.Vector3[] = [];
      for (let k = 0; k < poly.length; k++) {
        const p = projectBoundaryVertex(poly[k], ci, planes);
        const prev = projectedPoly[projectedPoly.length - 1];
        if (!prev || prev.distanceToSquared(p) > 1e-12) {
          projectedPoly.push(p);
        }
      }
      if (
        projectedPoly.length > 1 &&
        projectedPoly[0].distanceToSquared(projectedPoly[projectedPoly.length - 1]) <= 1e-12
      ) {
        projectedPoly.pop();
      }

      if (projectedPoly.length < 3) continue;

      for (let k = 1; k < projectedPoly.length - 1; k++) {
        const a = projectedPoly[0];
        const b = projectedPoly[k];
        const c = projectedPoly[k + 1];
        e1.subVectors(b, a);
        e2.subVectors(c, a);
        cross.crossVectors(e1, e2);
        if (cross.lengthSq() <= 1e-14) continue;

        // Guard against microscopic chord-to-arc projection foldovers when an interior vertex
        // sits strictly between a clipped chord and its outward-curved intersection circle arc
        const rx = (a.x + b.x + c.x) / 3 - ci.x;
        const ry = (a.y + b.y + c.y) / 3 - ci.y;
        const rz = (a.z + b.z + c.z) / 3 - ci.z;
        if (cross.x * rx + cross.y * ry + cross.z * rz <= 0) continue;

        for (const v of [a, b, c]) {
          outPositions.push(v.x, v.y, v.z);
          const nx = v.x - ci.x;
          const ny = v.y - ci.y;
          const nz = v.z - ci.z;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          outNormals.push(nx / nLen, ny / nLen, nz / nLen);
        }
      }
    }

    sphere.dispose();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

let cachedSphereGeometry: THREE.BufferGeometry | null = null;
let cachedOctahedronGeometry: THREE.BufferGeometry | null = null;
let cachedDodecahedronGeometry: THREE.BufferGeometry | null = null;
let cachedDuoMoleculeGeometry: THREE.BufferGeometry | null = null;
let cachedTrioMoleculeGeometry: THREE.BufferGeometry | null = null;
let cachedPentamerMoleculeGeometry: THREE.BufferGeometry | null = null;

export function getSharedSphereGeometry(): THREE.BufferGeometry {
  if (!cachedSphereGeometry) {
    cachedSphereGeometry = new THREE.SphereGeometry(1, 16, 16);
  }
  return cachedSphereGeometry;
}

export function getSharedOctahedronGeometry(): THREE.BufferGeometry {
  if (!cachedOctahedronGeometry) {
    cachedOctahedronGeometry = new THREE.OctahedronGeometry(1);
  }
  return cachedOctahedronGeometry;
}

export function getSharedDodecahedronGeometry(): THREE.BufferGeometry {
  if (!cachedDodecahedronGeometry) {
    cachedDodecahedronGeometry = new THREE.DodecahedronGeometry(1);
  }
  return cachedDodecahedronGeometry;
}

export function getDuoMoleculeGeometry(): THREE.BufferGeometry {
  if (!cachedDuoMoleculeGeometry) {
    cachedDuoMoleculeGeometry = createDuoMoleculeGeometry();
  }
  return cachedDuoMoleculeGeometry;
}

export function getTrioMoleculeGeometry(): THREE.BufferGeometry {
  if (!cachedTrioMoleculeGeometry) {
    cachedTrioMoleculeGeometry = createTrioMoleculeGeometry();
  }
  return cachedTrioMoleculeGeometry;
}

export function getPentamerMoleculeGeometry(): THREE.BufferGeometry {
  if (!cachedPentamerMoleculeGeometry) {
    cachedPentamerMoleculeGeometry = createPentamerMoleculeGeometry();
  }
  return cachedPentamerMoleculeGeometry;
}
