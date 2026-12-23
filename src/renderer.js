// WebGL renderer: one shaded-mesh program, one sprite program for snow and
// glow points, a soft contact-shadow program, a fresnel glass shell, and a
// procedural background.

import { composeTRS, translation, mulm, m4, perspective, lookAt } from './mathx.js';
import { qAxis, qMul, quat, qCopy } from './mathx.js';

const VERT_MESH = `
attribute vec3 aPos;
attribute vec3 aNrm;
attribute vec3 aCol;
uniform mat4 uProj, uView, uModel;
varying vec3 vN, vC, vW;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz;
  vN = mat3(uModel) * aNrm;
  vC = aCol;
  gl_Position = uProj * uView * w;
}`;

const FRAG_MESH = `
precision highp float;
varying vec3 vN, vC, vW;
uniform vec3 uCam, uLight, uSky, uGround, uTint, uEmissive;
uniform float uSpec, uGloss;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(uCam - vW);
  float ndl = max(dot(n, uLight), 0.0);
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5);
  vec3 h = normalize(uLight + v);
  float sp = pow(max(dot(n, h), 0.0), uGloss) * uSpec;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 c = vC * (amb + vec3(1.0, 0.96, 0.90) * ndl * 0.92);
  c += vec3(sp) + uEmissive + vec3(0.35, 0.55, 0.85) * rim * 0.05;
  gl_FragColor = vec4(c * uTint, 1.0);
}`;

const VERT_POINT = `
attribute vec3 aPos;
attribute vec4 aParam; // size, alpha, unused, unused
attribute vec3 aCol;
uniform mat4 uProj, uView;
uniform float uPxScale;
varying float vA;
varying vec3 vC;
void main() {
  vec4 e = uView * vec4(aPos, 1.0);
  gl_Position = uProj * e;
  float d = max(-e.z, 0.02);
  gl_PointSize = clamp(aParam.x * uPxScale / d, 1.0, 190.0);
  vA = aParam.y;
  vC = aCol;
}`;

const FRAG_POINT = `
precision highp float;
varying float vA;
varying vec3 vC;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float a = smoothstep(1.0, 0.25, r) * vA;
  gl_FragColor = vec4(vC, a);
}`;

const VERT_GLASS = `
attribute vec3 aPos;
attribute vec3 aNrm;
uniform mat4 uProj, uView;
uniform vec3 uCam;
varying vec3 vN, vW;
void main() {
  vW = aPos;
  vN = aNrm;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const FRAG_GLASS = `
precision highp float;
varying vec3 vN, vW;
uniform vec3 uCam;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCam - vW);
  float f = 1.0 - abs(dot(n, v));
  float fres = pow(f, 2.8);
  vec3 h = normalize(normalize(vec3(0.35, 0.82, 0.45)) + v);
  float spec = pow(max(dot(n, h), 0.0), 120.0);
  float hot = pow(max(dot(n, normalize(vec3(-0.45, 0.55, 0.72))), 0.0), 340.0);
  vec3 c = vec3(0.62, 0.82, 1.0) * fres * 0.55 + vec3(1.0, 0.98, 0.94) * (spec * 0.9 + hot * 1.3);
  float a = fres * 0.30 + spec * 0.35;
  gl_FragColor = vec4(c, a);
}`;

const VERT_SHADOW = `
attribute vec2 aXZ;
uniform mat4 uProj, uView;
uniform vec3 uCenter;
uniform vec2 uSize;
varying vec2 vUV;
void main() {
  vUV = aXZ;
  vec3 p = uCenter + vec3(aXZ.x * uSize.x, 0.0, aXZ.y * uSize.y);
  gl_Position = uProj * uView * vec4(p, 1.0);
}`;

const FRAG_SHADOW = `
precision highp float;
varying vec2 vUV;
uniform float uAlpha;
void main() {
  float d = length(vUV);
  float a = (1.0 - smoothstep(0.15, 1.0, d)) * uAlpha;
  gl_FragColor = vec4(0.06, 0.09, 0.13, a);
}`;

const VERT_BG = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.999, 1.0); }`;

const FRAG_BG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = uv - vec2(0.5, 0.46);
  p.x *= uRes.x / uRes.y;
  float r = length(p);
  vec3 top = vec3(0.055, 0.055, 0.078);
  vec3 bot = vec3(0.015, 0.016, 0.024);
  vec3 c = mix(bot, top, smoothstep(0.0, 1.0, uv.y));
  // warm lamp glow behind the globe
  float glow = exp(-r * r * 2.6);
  c += vec3(0.20, 0.105, 0.055) * glow;
  // table plane
  float table = smoothstep(0.30, 0.34, uv.y);
  c = mix(c, mix(vec3(0.035, 0.026, 0.022), vec3(0.085, 0.055, 0.038), glow * 0.7), table * 0.55);
  // vignette
  c *= 1.0 - 0.55 * smoothstep(0.28, 0.95, length(uv - vec2(0.5, 0.5)));
  c += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.012;
  gl_FragColor = vec4(c, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed');
  }
  return s;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || 'link failed');
  }
  return p;
}

function locs(gl, p, names) {
  const o = {};
  for (const n of names) o[n] = gl.getUniformLocation(p, n);
  return o;
}

export class Renderer {
  constructor(canvas, scene) {
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      depth: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    }) || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.scene = null;
    this.gpu = [];

    this.meshProg = program(gl, VERT_MESH, FRAG_MESH);
    this.meshLoc = locs(gl, this.meshProg, [
      'uProj', 'uView', 'uModel', 'uCam', 'uLight', 'uSky', 'uGround',
      'uTint', 'uEmissive', 'uSpec', 'uGloss',
    ]);
    this.meshAttr = {
      aPos: gl.getAttribLocation(this.meshProg, 'aPos'),
      aNrm: gl.getAttribLocation(this.meshProg, 'aNrm'),
      aCol: gl.getAttribLocation(this.meshProg, 'aCol'),
    };
    this.pointProg = program(gl, VERT_POINT, FRAG_POINT);
    this.pointLoc = locs(gl, this.pointProg, ['uProj', 'uView', 'uPxScale']);
    this.pointAttr = {
      aPos: gl.getAttribLocation(this.pointProg, 'aPos'),
      aParam: gl.getAttribLocation(this.pointProg, 'aParam'),
      aCol: gl.getAttribLocation(this.pointProg, 'aCol'),
    };
    this.glassProg = program(gl, VERT_GLASS, FRAG_GLASS);
    this.glassLoc = locs(gl, this.glassProg, ['uProj', 'uView', 'uCam']);
    this.glassAttr = {
      aPos: gl.getAttribLocation(this.glassProg, 'aPos'),
      aNrm: gl.getAttribLocation(this.glassProg, 'aNrm'),
    };
    this.shadowProg = program(gl, VERT_SHADOW, FRAG_SHADOW);
    this.shadowLoc = locs(gl, this.shadowProg, ['uProj', 'uView', 'uCenter', 'uSize', 'uAlpha']);
    this.shadowAttr = { aXZ: gl.getAttribLocation(this.shadowProg, 'aXZ') };
    this.bgProg = program(gl, VERT_BG, FRAG_BG);
    this.bgLoc = locs(gl, this.bgProg, ['uRes', 'uTime']);
    this.bgAttr = { aPos: gl.getAttribLocation(this.bgProg, 'aPos') };

    this.bgBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    this.shadowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);

    this.pointBuf = gl.createBuffer();
    this.pointCapacity = 0;
    this.pointData = new Float32Array(0);

    this.camera = {
      eye: [0, 0.1, 3.4],
      target: [0, -0.06, 0],
      up: [0, 1, 0],
      proj: m4(),
      view: m4(),
      fov: 40,
    };

    this.tmpQ = quat();
    this.tmpQ2 = quat();
    this.tmpM = m4();
    this.model = m4();
    this.setScene(scene);
  }

  _upload(mesh, dynamic = false) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const rec = { buf, count: mesh.count };
    this.gpu.push(rec);
    return rec;
  }

  setScene(scene) {
    for (const r of this.gpu) this.gl.deleteBuffer(r.buf);
    this.gpu = [];
    this.scene = scene;
    this.terrainGpu = this._upload(scene.terrain.mesh);
    this.baseGpu = this._upload(scene.base);
    this.glassGpu = this._upload(scene.glass);
    for (const pr of scene.props) {
      pr.gpu = this._upload(pr.mesh);
      const off = translation(m4(), -pr.mesh.center[0], -pr.mesh.center[1], -pr.mesh.center[2]);
      pr.offset = off;
    }
  }

  _bindMesh(rec) {
    const gl = this.gl, A = this.meshAttr;
    gl.bindBuffer(gl.ARRAY_BUFFER, rec.buf);
    gl.enableVertexAttribArray(A.aPos);
    gl.vertexAttribPointer(A.aPos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(A.aNrm);
    gl.vertexAttribPointer(A.aNrm, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(A.aCol);
    gl.vertexAttribPointer(A.aCol, 3, gl.FLOAT, false, 36, 24);
  }

  _drawMesh(rec, material, model) {
    const gl = this.gl, L = this.meshLoc;
    this._bindMesh(rec);
    gl.uniformMatrix4fv(L.uModel, false, model);
    gl.uniform1f(L.uSpec, material.spec ?? 0.22);
    gl.uniform1f(L.uGloss, material.gloss ?? 22);
    gl.uniform3fv(L.uTint, material.tint || [1, 1, 1]);
    gl.uniform3fv(L.uEmissive, material.emissive || [0, 0, 0]);
    gl.drawArrays(gl.TRIANGLES, 0, rec.count);
  }

  draw(sim, time, dt) {
    const gl = this.gl;
    const scene = this.scene;
    const cam = this.camera;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;

    gl.viewport(0, 0, W, H);
    gl.clearColor(0.02, 0.02, 0.03, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    // --- background --------------------------------------------------------
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.bgProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    const bgA = this.bgAttr.aPos;
    gl.enableVertexAttribArray(bgA);
    gl.vertexAttribPointer(bgA, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(this.bgLoc.uRes, W, H);
    gl.uniform1f(this.bgLoc.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // --- shared camera -----------------------------------------------------
    perspective(cam.proj, cam.fov * Math.PI / 180, W / H, 0.1, 30);
    lookAt(cam.view, cam.eye, cam.target, cam.up);

    gl.useProgram(this.meshProg);
    const L = this.meshLoc;
    gl.uniformMatrix4fv(L.uProj, false, cam.proj);
    gl.uniformMatrix4fv(L.uView, false, cam.view);
    gl.uniform3f(L.uCam, cam.eye[0], cam.eye[1], cam.eye[2]);
    gl.uniform3f(L.uLight, 0.40, 0.82, 0.44);
    gl.uniform3f(L.uSky, 0.46, 0.52, 0.64);
    gl.uniform3f(L.uGround, 0.13, 0.12, 0.12);

    const ident = m4();
    this._drawMesh(this.terrainGpu, scene.terrain.mesh.material, ident);

    // --- contact shadows ---------------------------------------------------
    const floorAt = scene.terrain.heightAt;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    gl.useProgram(this.shadowProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    const shA = this.shadowAttr.aXZ;
    gl.enableVertexAttribArray(shA);
    gl.vertexAttribPointer(shA, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(this.shadowLoc.uProj, false, cam.proj);
    gl.uniformMatrix4fv(this.shadowLoc.uView, false, cam.view);
    for (const pr of scene.props) {
      const ground = floorAt(pr.p[0], pr.p[2]);
      const lift = Math.max(0, pr.p[1] - (pr.mesh.center[1] * pr.scale) - ground);
      const shrink = 1 / (1 + lift * 2.4);
      gl.uniform3f(this.shadowLoc.uCenter, pr.p[0], ground + 0.0035, pr.p[2]);
      gl.uniform2f(this.shadowLoc.uSize, pr.boundR * 0.9 * shrink, pr.boundR * 0.8 * shrink);
      gl.uniform1f(this.shadowLoc.uAlpha, 0.30 * (0.55 + 0.45 * shrink));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    // --- opaque props + base ----------------------------------------------
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(L.uProj, false, cam.proj);
    gl.uniformMatrix4fv(L.uView, false, cam.view);
    gl.uniform3f(L.uCam, cam.eye[0], cam.eye[1], cam.eye[2]);
    gl.uniform3f(L.uLight, 0.40, 0.82, 0.44);
    gl.uniform3f(L.uSky, 0.46, 0.52, 0.64);
    gl.uniform3f(L.uGround, 0.13, 0.12, 0.12);

    for (const pr of scene.props) {
      let q = pr.q;
      if (pr.wob > 0.002) {
        qAxis(this.tmpQ, 1, 0, 0, Math.sin(time * 11 + pr.phase) * pr.wob * 0.16);
        qAxis(this.tmpQ2, 0, 0, 1, Math.cos(time * 9.1 + pr.phase * 1.7) * pr.wob * 0.12);
        qMul(this.tmpQ, this.tmpQ, this.tmpQ2);
        qMul(this.tmpQ, this.tmpQ, pr.q);
        q = this.tmpQ;
      }
      composeTRS(this.model, q, pr.p, pr.scale);
      mulm(this.model, this.model, pr.offset);
      this._drawMesh(pr.gpu, pr.mesh.material, this.model);
    }
    this._drawMesh(this.baseGpu, scene.base.material, ident);

    // --- snow and glow sprites --------------------------------------------
    const snowN = sim.count;
    const glowN = (scene.lights || []).length;
    const total = snowN + glowN;
    const need = total * 8;
    if (this.pointData.length < need) {
      this.pointData = new Float32Array(need);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.pointData.byteLength, gl.DYNAMIC_DRAW);
    }
    const d = this.pointData;
    for (let i = 0; i < snowN; i++) {
      const o = i * 8, s = i * 3;
      d[o] = sim.pos[s];
      d[o + 1] = sim.pos[s + 1];
      d[o + 2] = sim.pos[s + 2];
      d[o + 3] = sim.size[i];
      d[o + 4] = sim.resting[i] ? 0.70 : 0.92;
      d[o + 5] = 0.94;
      d[o + 6] = 0.965;
      d[o + 7] = 1.0;
    }
    for (let i = 0; i < glowN; i++) {
      const Lg = scene.lights[i];
      const o = (snowN + i) * 8;
      d[o] = Lg.p[0]; d[o + 1] = Lg.p[1]; d[o + 2] = Lg.p[2];
      d[o + 3] = Lg.size;
      d[o + 4] = Lg.alpha * (0.85 + 0.15 * Math.sin(time * 2.2 + i));
      d[o + 5] = Lg.color[0]; d[o + 6] = Lg.color[1]; d[o + 7] = Lg.color[2];
    }

    const pxScale = 0.5 * H * cam.proj[5];
    gl.useProgram(this.pointProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
    const P = this.pointLoc;
    gl.uniformMatrix4fv(P.uProj, false, cam.proj);
    gl.uniformMatrix4fv(P.uView, false, cam.view);
    gl.uniform1f(P.uPxScale, pxScale);
    const pA = this.pointAttr.aPos;
    const pP = this.pointAttr.aParam;
    const pC = this.pointAttr.aCol;
    gl.enableVertexAttribArray(pA);
    gl.vertexAttribPointer(pA, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(pP);
    gl.vertexAttribPointer(pP, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(pC);
    gl.vertexAttribPointer(pC, 3, gl.FLOAT, false, 32, 28);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, snowN);
    if (glowN > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.POINTS, snowN, glowN);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    // --- glass shell -------------------------------------------------------
    // Additive and depth-tested (no depth writes): both hemispheres sum, so the
    // pass needs no sorting, and the collar occludes the part of the shell that
    // sinks into the pedestal.
    gl.useProgram(this.glassProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glassGpu.buf);
    const gA = this.glassAttr.aPos;
    const gN = this.glassAttr.aNrm;
    gl.enableVertexAttribArray(gA);
    gl.vertexAttribPointer(gA, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(gN);
    gl.vertexAttribPointer(gN, 3, gl.FLOAT, false, 36, 12);
    gl.uniformMatrix4fv(this.glassLoc.uProj, false, cam.proj);
    gl.uniformMatrix4fv(this.glassLoc.uView, false, cam.view);
    gl.uniform3f(this.glassLoc.uCam, cam.eye[0], cam.eye[1], cam.eye[2]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, this.glassGpu.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  setViewport(w, h, dpr) {
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
  }
}
