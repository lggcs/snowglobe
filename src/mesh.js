// Geometry builder. Everything in the globe is generated from these primitives:
// boxes, ellipsoids, cylinders/cones, discs and octahedra, flat-shaded and
// baked into one interleaved vertex buffer per object.

import { mulm, identity, translation, rotationX, rotationY, rotationZ, smoothstep, TAU } from './mathx.js';

export function rgb(hex) {
  const v = parseInt(hex.replace('#', ''), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export function shade(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}

export function mixc(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const STRIDE = 9; // x y z | nx ny nz | r g b

export class MeshBuilder {
  constructor(opts = {}) {
    this.v = [];
    this.m = new Float32Array(16);
    identity(this.m);
    this.stack = [];
    this.dust = opts.dust ?? 0;
    this.jitter = opts.jitter ?? 0.045;
    this.rand = opts.rand ?? (() => 0.5);
    this.snow = opts.snow ?? [0.94, 0.965, 1];
    this.material = Object.assign(
      { spec: 0.22, gloss: 22, tint: [1, 1, 1], emissive: [0, 0, 0] },
      opts.material || {},
    );
    this.min = [Infinity, Infinity, Infinity];
    this.max = [-Infinity, -Infinity, -Infinity];
    this._a = new Float64Array(3);
    this._b = new Float64Array(3);
    this._c = new Float64Array(3);
  }

  push(m = identity(new Float32Array(16))) {
    this.stack.push(this.m);
    const r = new Float32Array(16);
    mulm(r, this.m, m);
    this.m = r;
    return this;
  }

  pop() {
    this.m = this.stack.pop() || identity(new Float32Array(16));
    return this;
  }

  translate(x, y, z) {
    const t = translation(new Float32Array(16), x, y, z);
    mulm(this.m, this.m, t);
    return this;
  }

  rotateX(a) {
    mulm(this.m, this.m, rotationX(new Float32Array(16), a));
    return this;
  }

  rotateY(a) {
    mulm(this.m, this.m, rotationY(new Float32Array(16), a));
    return this;
  }

  rotateZ(a) {
    mulm(this.m, this.m, rotationZ(new Float32Array(16), a));
    return this;
  }

  _tx(p, out) {
    const m = this.m;
    out[0] = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    out[1] = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    out[2] = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
    return out;
  }

  tri(a, b, c, color) {
    const A = this._tx(a, this._a);
    const B = this._tx(b, this._b);
    const C = this._tx(c, this._c);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) return;
    nx /= len; ny /= len; nz /= len;

    let col = color;
    if (this.dust > 0 && ny > 0.3) {
      col = mixc(col, this.snow, this.dust * smoothstep(0.3, 1, ny));
    }
    const j = 1 + (this.rand() - 0.5) * this.jitter;
    const r = col[0] * j, g = col[1] * j, bl = col[2] * j;

    const pts = [A, B, C];
    for (let i = 0; i < 3; i++) {
      const p = pts[i];
      this.v.push(p[0], p[1], p[2], nx, ny, nz, r, g, bl);
      for (let k = 0; k < 3; k++) {
        if (p[k] < this.min[k]) this.min[k] = p[k];
        if (p[k] > this.max[k]) this.max[k] = p[k];
      }
    }
  }

  quad(a, b, c, d, color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  // --- primitives ---------------------------------------------------------

  box(cx, cy, cz, w, h, d, color) {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const y0 = cy - h / 2, y1 = cy + h / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    const p = (x, y, z) => [x, y, z];
    // top / bottom
    this.quad(p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1), color);
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y0, z0), p(x0, y0, z0), color);
    // front / back
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), color);
    this.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), color);
    // left / right
    this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), color);
    this.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), color);
    return this;
  }

  ellipsoid(cx, cy, cz, rx, ry, rz, lat, lon, color) {
    const rows = [];
    for (let i = 0; i <= lat; i++) {
      const th = -Math.PI / 2 + (i / lat) * Math.PI;
      const row = [];
      const cy0 = Math.cos(th), sy0 = Math.sin(th);
      for (let j = 0; j < lon; j++) {
        const ph = (j / lon) * TAU;
        row.push([cx + rx * cy0 * Math.cos(ph), cy + ry * sy0, cz + rz * cy0 * Math.sin(ph)]);
      }
      rows.push(row);
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const j2 = (j + 1) % lon;
        const a = rows[i][j], b = rows[i][j2], c = rows[i + 1][j2], d = rows[i + 1][j];
        if (i !== 0) this.tri(a, b, d, color);
        if (i !== lat - 1) this.tri(b, c, d, color);
      }
    }
    return this;
  }

  // A cylinder from y0 to y0+h. rTop = 0 makes a cone. Caps are optional.
  cylinder(cx, cy0, cz, rBot, rTop, h, seg, color, caps = true) {
    const y1 = cy0 + h;
    const bottom = [], top = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU;
      bottom.push([cx + Math.cos(a) * rBot, cy0, cz + Math.sin(a) * rBot]);
      top.push([cx + Math.cos(a) * rTop, y1, cz + Math.sin(a) * rTop]);
    }
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      if (rTop <= 1e-6) {
        this.tri(bottom[j], bottom[j2], top[j], color);
      } else {
        this.quad(bottom[j], bottom[j2], top[j2], top[j], color);
      }
    }
    if (caps) {
      if (rBot > 1e-6) {
        for (let j = 0; j < seg; j++) {
          const j2 = (j + 1) % seg;
          this.tri([cx, cy0, cz], bottom[j2], bottom[j], color);
        }
      }
      if (rTop > 1e-6) {
        for (let j = 0; j < seg; j++) {
          const j2 = (j + 1) % seg;
          this.tri([cx, y1, cz], top[j], top[j2], color);
        }
      }
    }
    return this;
  }

  cone(cx, cy, cz, r, h, seg, color) {
    return this.cylinder(cx, cy, cz, r, 0, h, seg, color);
  }

  disc(cx, cy, cz, r, seg, color) {
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * TAU, a1 = ((j + 1) / seg) * TAU;
      this.tri(
        [cx, cy, cz],
        [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r],
        [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
        color,
      );
    }
    return this;
  }

  // Flat annulus, e.g. the lip of the pedestal collar.
  ring(cx, cy, cz, rIn, rOut, seg, color) {
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * TAU, a1 = ((j + 1) / seg) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      this.quad(
        [cx + c0 * rOut, cy, cz + s0 * rOut],
        [cx + c1 * rOut, cy, cz + s1 * rOut],
        [cx + c1 * rIn, cy, cz + s1 * rIn],
        [cx + c0 * rIn, cy, cz + s0 * rIn],
        color,
      );
    }
    return this;
  }

  octa(cx, cy, cz, rx, ry, rz, color) {
    const px = [cx + rx, cy, cz], nx = [cx - rx, cy, cz];
    const py = [cx, cy + ry, cz], ny = [cx, cy - ry, cz];
    const pz = [cx, cy, cz + rz], nz = [cx, cy, cz - rz];
    this.tri(px, py, pz, color);
    this.tri(pz, py, nx, color);
    this.tri(nx, py, nz, color);
    this.tri(nz, py, px, color);
    this.tri(pz, ny, px, color);
    this.tri(nx, ny, pz, color);
    this.tri(nz, ny, nx, color);
    this.tri(px, ny, nz, color);
    return this;
  }

  build() {
    const positions = new Float32Array(this.v);
    const n = positions.length / STRIDE;
    // Bounding box / sphere about the box centre (used as the rigid-body pivot).
    const cx = (this.min[0] + this.max[0]) / 2;
    const cy = (this.min[1] + this.max[1]) / 2;
    const cz = (this.min[2] + this.max[2]) / 2;
    let br = 0;
    for (let i = 0; i < positions.length; i += STRIDE) {
      const d = Math.hypot(positions[i] - cx, positions[i + 1] - cy, positions[i + 2] - cz);
      if (d > br) br = d;
    }
    return {
      positions,
      count: n,
      center: [cx, cy, cz],
      radius: br,
      height: this.max[1] - this.min[1],
      material: this.material,
    };
  }
}
