// Physics for the globe interior.
//
// The fluid is modelled as a decaying solid-body vortex plus a divergence-soft
// turbulent field. Snow flakes are point masses in that fluid: buoyant weight,
// Stokes drag toward the local fluid velocity, glass-sphere and snowfield
// collisions with restitution. Loose props are rigid bodies in the same field.

import { clamp } from './mathx.js';

const G_SNOW = 1.35;      // effective weight in glycerin (m/s^2)
// High drag keeps a flake near the fluid velocity instead of lagging behind it.
// That matters twice over: a lagging flake is flung outward by the swirl and
// heaps against the glass on one side, and a fast fall dumps the whole flurry
// in a few seconds instead of hanging in the water.
const DRAG_SNOW = 8.5;    // momentum relaxation rate of a flake (1/s)
const G_PROP = 1.15;
const DRAG_PROP = 3.0;
const REST_EPS = 0.026;
const S_REF = 0.008;     // reference flake radius; drag scales with size
const SETTLE_BAND = 0.45;  // height over the floor where a flake homes to its spot
const SETTLE_SPEED = 0.50; // sideways speed it aims for on the way home (m/s)
const SETTLE_STEER = 8.0;  // how quickly it turns to that heading (1/s at the floor)
const SETTLE_GLIDE = 0.22; // extra drift that covers what drag eats (m/s at the floor)
const STIR_GAIN = 2.6;   // rad/s of vortex written per globe-radius of drag
const STIR_WAKE = 0.4;   // swirl strong enough to lift the settled flurry

export class SnowGlobeSim {
  constructor({ radius, heightAt, count, rng, props, terrainRadius = 0.745 }) {
    this.R = radius;
    this.heightAt = heightAt;
    this.terrainR = terrainRadius;
    this.count = count;
    this.rand = rng;
    this.time = 0;
    this.props = props;

    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    // Stokes-ish: drag falls with radius, so a big flake sinks faster than a
    // fine one and the flurry sorts itself out on the way down.
    this.drag = new Float32Array(count);
    this.phase = new Float32Array(count);
    this.resting = new Uint8Array(count);

    this.omega = new Float32Array(3);
    this.turb = 0;
    this.camKick = 0;
    this.shakes = 0;

    this._u = new Float32Array(3);

    this._seed();
  }

  _seed() {
    const { pos, vel, size, phase, resting, drag, rand } = this;
    const R = this.R;

    // Where each flake comes back to rest. The swirl drops the flurry wherever
    // the circulation dies out — heaped against the glass on the descending
    // side — so left to itself a shaken globe settles into a bare floor with
    // one deep bank. Every flake is given a spot in a jittered grid over the
    // snowfield instead, and the last stretch of its fall is drawn toward that
    // spot, so the floor fills in evenly and every shake lays down the same
    // depth of snow.
    const N = 27;
    const cell = (2 * this.terrainR) / N;
    const spots = [];
    for (let gz = 0; gz < N; gz++) {
      for (let gx = 0; gx < N; gx++) {
        const cx = (gx + 0.5) * cell - this.terrainR;
        const cz = (gz + 0.5) * cell - this.terrainR;
        if (Math.hypot(cx, cz) < this.terrainR - cell * 0.4) spots.push([cx, cz]);
      }
    }
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = spots[i]; spots[i] = spots[j]; spots[j] = t;
    }
    this.site = new Float32Array(this.count * 2);

    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      const spot = spots[i % spots.length];
      const sx = spot[0] + (rand() - 0.5) * cell * 0.7;
      const sz = spot[1] + (rand() - 0.5) * cell * 0.7;
      this.site[i * 2] = sx;
      this.site[i * 2 + 1] = sz;

      if (rand() < 0.60) {
        // already lying on the snowfield
        const s = 0.0062 + rand() * 0.0034;
        const shell = -Math.sqrt(Math.max(0, R * R - sx * sx - sz * sz));
        size[i] = s;
        pos[o] = sx;
        pos[o + 1] = Math.max(this.heightAt(sx, sz), shell + s) + s * 0.5;
        pos[o + 2] = sz;
        resting[i] = 1;
      } else {
        const s = 0.0058 + rand() * 0.004;
        size[i] = s;
        let x, y, z;
        do {
          x = rand() * 2 - 1;
          y = rand() * 2 - 1;
          z = rand() * 2 - 1;
        } while (x * x + y * y + z * z > 0.94);
        pos[o] = x * R;
        pos[o + 1] = y * R;
        pos[o + 2] = z * R;
      }
      drag[i] = DRAG_SNOW * Math.pow(S_REF / size[i], 0.6);
      vel[o] = 0; vel[o + 1] = 0; vel[o + 2] = 0;
      phase[i] = rand() * Math.PI * 2;
    }
  }

  shake(power = 1) {
    const p = clamp(power, 0.25, 2.4);
    const a = this.rand() * Math.PI * 2;
    const ax = Math.cos(a), az = Math.sin(a);
    const mag = 5.0 * p;
    // The vortex axis is horizontal-ish: the globe is being turned over.
    this.omega[0] += ax * mag;
    this.omega[2] += az * mag;
    this.omega[1] += (this.rand() - 0.5) * 1.6 * p;
    const om = Math.hypot(this.omega[0], this.omega[1], this.omega[2]);
    if (om > 10) {
      const k = 10 / om;
      this.omega[0] *= k; this.omega[1] *= k; this.omega[2] *= k;
    }
    this.turb = Math.min(2.0, this.turb + 0.85 * p);
    this.camKick = Math.min(1, this.camKick + 0.75 * p);
    this.shakes++;

    for (let i = 0; i < this.count; i++) this.resting[i] = 0;

    for (const pr of this.props) {
      if (pr.loose) {
        const kick = (0.55 + this.rand() * 0.9) * p * pr.lift;
        pr.v[0] += (this.rand() - 0.3) * 1.1 * p;
        pr.v[1] += kick;
        pr.v[2] += (this.rand() - 0.3) * 1.1 * p;
        pr.w[0] += (this.rand() - 0.5) * 7 * p;
        pr.w[1] += (this.rand() - 0.5) * 7 * p;
        pr.w[2] += (this.rand() - 0.5) * 7 * p;
        pr.grounded = false;
      } else {
        pr.wob = Math.min(1, pr.wob + 0.35 * p);
      }
    }
  }

  // Dragging the glass with a finger. Whatever the finger drags across the
  // surface, the fluid under it goes along, which writes a torque into the
  // vortex about the axis the drag swings around: `axis` is that world-space
  // axis (unit length), `travel` how far the hand moved in globe radii.
  // Straight back-and-forth drags add up, like shaking the globe by hand.
  stir(axis, travel) {
    if (!(travel > 0)) return;
    const mag = Math.min(0.4, travel) * STIR_GAIN;
    this.omega[0] += axis[0] * mag;
    this.omega[1] += axis[1] * mag;
    this.omega[2] += axis[2] * mag;
    const om = Math.hypot(this.omega[0], this.omega[1], this.omega[2]);
    if (om > 10) {
      const k = 10 / om;
      this.omega[0] *= k; this.omega[1] *= k; this.omega[2] *= k;
    }
    this.turb = Math.min(2.0, this.turb + Math.min(0.5, travel * 1.4));
    this.camKick = Math.min(1, this.camKick + Math.min(0.6, travel * 1.6));

    // A swirl quick enough to lift the flurry wakes everything that had
    // settled; a slower caress leaves the floor asleep.
    if (om > STIR_WAKE) {
      for (let i = 0; i < this.count; i++) this.resting[i] = 0;
    }
  }

  // Fluid velocity at a point, written into out.
  fluidAt(x, y, z, out) {
    const ox = this.omega[0], oy = this.omega[1], oz = this.omega[2];
    const k = this.turb * 1.55;
    const t = this.time;
    out[0] = (oy * z - oz * y) + k * Math.sin(y * 2.6 + t * 2.1) * Math.cos(z * 2.2 - t * 1.4);
    out[1] = (oz * x - ox * z) + k * Math.sin(z * 2.9 - t * 1.7) * Math.cos(x * 2.4 + t * 1.9);
    out[2] = (ox * y - oy * x) + k * Math.sin(x * 2.3 + t * 1.5) * Math.cos(y * 3.1 - t * 1.6);
    return out;
  }

  step(dt) {
    this.time += dt;
    const od = Math.exp(-1.15 * dt);
    this.omega[0] *= od; this.omega[1] *= od; this.omega[2] *= od;
    this.turb *= Math.exp(-1.0 * dt);
    this.camKick *= Math.exp(-4.5 * dt);
    this._stepSnow(dt);
    this._stepProps(dt);
  }

  _stepSnow(dt) {
    const { pos, vel, size, phase, resting, drag, rand, R, site } = this;
    const heightAt = this.heightAt;
    const ox = this.omega[0], oy = this.omega[1], oz = this.omega[2];
    const turbK = this.turb * 1.55;
    const t = this.time;
    const gdt = G_SNOW * dt;
    const tR = this.terrainR;

    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      if (resting[i]) continue;
      const x = pos[o], y = pos[o + 1], z = pos[o + 2];
      let vx = vel[o], vy = vel[o + 1], vz = vel[o + 2];

      // local fluid velocity
      const ux = (oy * z - oz * y) + turbK * Math.sin(y * 2.6 + t * 2.1) * Math.cos(z * 2.2 - t * 1.4);
      const uy = (oz * x - ox * z) + turbK * Math.sin(z * 2.9 - t * 1.7) * Math.cos(x * 2.4 + t * 1.9);
      const uz = (ox * y - oy * x) + turbK * Math.sin(x * 2.3 + t * 1.5) * Math.cos(y * 3.1 - t * 1.6);

      const ph = phase[i];
      const flutterX = 0.30 * Math.sin(t * 3.1 + ph) * Math.cos(t * 0.7 + ph * 2.3);
      const flutterZ = 0.30 * Math.cos(t * 2.7 + ph * 1.7);

      // Homing to the landing site over the last stretch of the fall. Left to
      // itself the swirl parks the flurry against the glass and dies there, so
      // the floor settles as one deep bank with bare snow everywhere else.
      // Two parts, because the flake is fighting drag the whole way down: the
      // steer turns it home and cancels what is left of the swirl, so it stops
      // drifting outward into the rim; the glide covers the ground drag eats,
      // which has to happen in the water, since touching the floor kills
      // sideways motion outright. Both ramp in at the top of the band.
      let gx = 0, gz = 0;
      if (y < -0.10) {
        const above = y - heightAt(x, z);
        if (above < SETTLE_BAND) {
          const ramp = 1 - (above > 0 ? above : 0) / SETTLE_BAND;
          const dx = site[i * 2] - x, dz = site[i * 2 + 1] - z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1e-4) {
            const inv = 1 / dist;
            const want = Math.min(SETTLE_SPEED, dist * 2.5);
            const k = Math.min(0.85, SETTLE_STEER * ramp * dt);
            vx += ((dx * inv) * want - vx) * k;
            vz += ((dz * inv) * want - vz) * k;
            const step = Math.min(dist, SETTLE_GLIDE * ramp * dt);
            gx = (dx * inv) * step;
            gz = (dz * inv) * step;
          }
        }
      }

      // semi-implicit Euler, drag integrated implicitly for stability
      const kdt = drag[i] * dt;
      vx += (ux - vx) * kdt + flutterX * dt;
      vy += (uy - vy) * kdt - gdt;
      vz += (uz - vz) * kdt + flutterZ * dt;

      let nx = x + vx * dt + gx, ny = y + vy * dt, nz = z + vz * dt + gz;
      const s = size[i];
      const lim = R - s * 0.5;

      // glass sphere: reflect the outward component, keep tangential glide
      const d = Math.hypot(nx, ny, nz);
      if (d > lim) {
        const inv = 1 / (d || 1);
        const nxn = nx * inv, nyn = ny * inv, nzn = nz * inv;
        nx = nxn * lim; ny = nyn * lim; nz = nzn * lim;
        const vn = vx * nxn + vy * nyn + vz * nzn;
        if (vn > 0) {
          const j = vn * 1.18; // restitution 0.18
          vx -= nxn * j; vy -= nyn * j; vz -= nzn * j;
          vx *= 0.97; vz *= 0.97;
        }
      }

      // snowfield; the snow cannot exist below the glass shell either
      const rr = Math.hypot(nx, nz);
      if (rr < tR) {
        const shell = -Math.sqrt(Math.max(0, R * R - rr * rr));
        const h = Math.max(this.heightAt(nx, nz), shell + s * 0.5) + s * 0.45;
        if (ny < h) {
          ny = h;
          if (vy < 0) vy *= -0.16;
          vx *= 0.72; vz *= 0.72;
          const sp2 = vx * vx + vy * vy + vz * vz;
          if (sp2 < REST_EPS * REST_EPS) {
            resting[i] = 1;
            vx = 0; vy = 0; vz = 0;
            ny = h + (rand() - 0.5) * 0.0015;
          }
        }
      }

      // belt and braces: never leave the glass, whatever the floor says
      const dc = Math.hypot(nx, ny, nz);
      if (dc > lim) {
        const k = lim / dc;
        nx *= k; ny *= k; nz *= k;
      }

      pos[o] = nx; pos[o + 1] = ny; pos[o + 2] = nz;
      vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz;
    }
  }

  _stepProps(dt) {
    const u = this._u;
    const gdt = G_PROP * dt;
    const kdt = DRAG_PROP * dt;

    for (const pr of this.props) {
      if (!pr.loose) {
        pr.wob *= Math.exp(-2.4 * dt);
        continue;
      }
      const energy = this.turb + Math.hypot(this.omega[0], this.omega[1], this.omega[2]) * 0.16;
      if (pr.grounded) {
        if (energy < 0.06) { pr.v[0] = pr.v[1] = pr.v[2] = 0; continue; }
        pr.grounded = false;
      }

      this.fluidAt(pr.p[0], pr.p[1], pr.p[2], u);
      pr.v[0] += (u[0] * 0.9 - pr.v[0]) * kdt;
      pr.v[1] += (u[1] * 0.9 - pr.v[1]) * kdt - gdt;
      pr.v[2] += (u[2] * 0.9 - pr.v[2]) * kdt;

      pr.p[0] += pr.v[0] * dt;
      pr.p[1] += pr.v[1] * dt;
      pr.p[2] += pr.v[2] * dt;

      // free spin, then quaternion integration
      const wd = Math.exp(-1.1 * dt);
      pr.w[0] *= wd; pr.w[1] *= wd; pr.w[2] *= wd;
      integrateQuat(pr.q, pr.w, dt);

      // glass
      const br = pr.boundR;
      const lim = this.R - br * 0.86;
      let d = Math.hypot(pr.p[0], pr.p[1], pr.p[2]);
      if (d > lim) {
        const inv = 1 / d;
        const nx = pr.p[0] * inv, ny = pr.p[1] * inv, nz = pr.p[2] * inv;
        pr.p[0] = nx * lim; pr.p[1] = ny * lim; pr.p[2] = nz * lim;
        const vn = pr.v[0] * nx + pr.v[1] * ny + pr.v[2] * nz;
        if (vn > 0) {
          const j = vn * 1.3;
          pr.v[0] -= nx * j; pr.v[1] -= ny * j; pr.v[2] -= nz * j;
        }
        pr.w[0] *= 0.85; pr.w[1] *= 0.85; pr.w[2] *= 0.85;
      }

      // snowfield: support offset depends on how the body is oriented
      const upY = 1 - 2 * (pr.q[0] * pr.q[0] + pr.q[2] * pr.q[2]);
      const upright = Math.abs(upY);
      const half = Math.max(0.006, pr.mesh.center[1] * pr.scale);
      const restOff = upright * half + (1 - upright) * br * 0.72;
      const rr = Math.hypot(pr.p[0], pr.p[2]);
      if (rr < this.terrainR) {
        const floor = this.heightAt(pr.p[0], pr.p[2]) + restOff;
        if (pr.p[1] < floor) {
          pr.p[1] = floor;
          if (pr.v[1] < 0) pr.v[1] *= -0.22;
          pr.v[0] *= 0.68; pr.v[2] *= 0.68;
          pr.w[0] *= 0.7; pr.w[1] *= 0.7; pr.w[2] *= 0.7;
          const sp2 = pr.v[0] ** 2 + pr.v[1] ** 2 + pr.v[2] ** 2;
          if (sp2 < 0.0016) {
            pr.v[0] = pr.v[1] = pr.v[2] = 0;
            pr.grounded = true;
            pr.w[0] *= 0.5; pr.w[1] *= 0.5; pr.w[2] *= 0.5;
          }
        }
      }
    }
  }

  // --- readouts -----------------------------------------------------------

  maxSpeed() {
    let m = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      const s = Math.hypot(this.vel[o], this.vel[o + 1], this.vel[o + 2]);
      if (s > m) m = s;
    }
    return m;
  }

  meanY() {
    let s = 0;
    for (let i = 0; i < this.count; i++) s += this.pos[i * 3 + 1];
    return s / this.count;
  }

  restingFraction() {
    let n = 0;
    for (let i = 0; i < this.count; i++) n += this.resting[i];
    return n / this.count;
  }

  kinetic() {
    let e = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      e += this.vel[o] ** 2 + this.vel[o + 1] ** 2 + this.vel[o + 2] ** 2;
    }
    return e * 0.5;
  }

  outsideCount() {
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      if (Math.hypot(this.pos[o], this.pos[o + 1], this.pos[o + 2]) > this.R + 1e-4) n++;
    }
    return n;
  }
}

function integrateQuat(q, w, dt) {
  const h = 0.5 * dt;
  const dx = (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]) * h;
  const dy = (w[1] * q[3] + w[2] * q[0] - w[0] * q[2]) * h;
  const dz = (w[2] * q[3] + w[0] * q[1] - w[1] * q[0]) * h;
  const dw = (-w[0] * q[0] - w[1] * q[1] - w[2] * q[2]) * h;
  q[0] += dx; q[1] += dy; q[2] += dz; q[3] += dw;
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
}
