export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.08;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function hash4(ix: number, iy: number, iz: number, iw: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + iw * 1274126177 + seed * 1597334677) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function valueNoise4D(x: number, y: number, z: number, w: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const iw = Math.floor(w);

  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const fw = w - iw;

  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const uw = fw * fw * (3 - 2 * fw);

  let sum = 0;
  for (let dw = 0; dw <= 1; dw++) {
    const ww = dw === 0 ? 1 - uw : uw;
    for (let dz = 0; dz <= 1; dz++) {
      const wz = dz === 0 ? 1 - uz : uz;
      for (let dy = 0; dy <= 1; dy++) {
        const wy = dy === 0 ? 1 - uy : uy;
        for (let dx = 0; dx <= 1; dx++) {
          const wx = dx === 0 ? 1 - ux : ux;
          sum += hash4(ix + dx, iy + dy, iz + dz, iw + dw, seed) * wx * wy * wz * ww;
        }
      }
    }
  }
  return sum;
}

/**
 * Seamless periodic noise in [ -1, 1 ] sampled on a circle in the phase dimension:
 * (x, y, cos(2*pi*phase)*R, sin(2*pi*phase)*R).
 */
export function loopNoise(x: number, y: number, phase: number, seed: number, radius = 1.2): number {
  const angle = phase * Math.PI * 2;
  const z = Math.cos(angle) * radius;
  const w = Math.sin(angle) * radius;
  return valueNoise4D(x, y, z, w, seed);
}
