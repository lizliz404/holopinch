import * as THREE from 'three';
import { OneEuroFilter } from '1eurofilter';
import { hybridShader, holoShader, normalRgbShader } from './shaders';
import {
  handSectionFromLandmarks,
  interiorAngleAt,
  landmarkToScene,
  LOFT_MAX_VERTS,
  WIRE_MAX_POINTS,
  writeDynamicLoft,
  writeFlatQuad,
  writeLoftWire,
  writePerimeterWire,
} from './geometry';
import { deriveMaterialParams } from './flatness';
import { FORM_PROFILES, type FormDeform, type FormProfile } from './forms';
import type { Landmark } from './landmarks';
import { TIP } from './landmarks';

export type ShadeMode = 'hybrid' | 'holo' | 'normal';

export type AngleLabel = {
  deg: number;
  x: number;
  y: number;
};

export type ScreenPoint = {
  x: number;
  y: number;
};

export type ScenePose = {
  yaw: number;
  pitch: number;
  roll: number;
  scale: number;
};

export type UpdateResult = {
  angles: AngleLabel[];
  span: number;
  flatness: number;
  endpoints: {
    left: ScreenPoint | null;
    right: ScreenPoint | null;
  };
};

const SECTION_TIPS = [TIP.thumb, TIP.index, TIP.middle, TIP.ring];
const HOLD_MS = 650;
const FADE_MS = 650;
const PULSE_MS = 860;

/** One-Euro on a Vector3 (official Casiez filter — not fixed EMA). */
class Vec3Euro {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private fz: OneEuroFilter;
  private out = new THREE.Vector3();

  constructor(freq = 60, mincutoff = 1.0, beta = 0.007) {
    this.fx = new OneEuroFilter(freq, mincutoff, beta, 1.0);
    this.fy = new OneEuroFilter(freq, mincutoff, beta, 1.0);
    this.fz = new OneEuroFilter(freq, mincutoff, beta, 1.0);
  }

  filter(v: THREE.Vector3, tSec: number): THREE.Vector3 {
    return this.out.set(
      this.fx.filter(v.x, tSec),
      this.fy.filter(v.y, tSec),
      this.fz.filter(v.z, tSec),
    );
  }
}

type FormRuntime = FormDeform & {
  hueShift: number;
  lattice: number;
};

const _spanVec = new THREE.Vector3();
const _spanDir = new THREE.Vector3();
const _axisY = new THREE.Vector3();
const _axisZ = new THREE.Vector3();
const _spine = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _center = new THREE.Vector3();

function smooth01(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function ringCenter(ring: THREE.Vector3[], out = new THREE.Vector3()): THREE.Vector3 {
  out.set(0, 0, 0);
  for (const p of ring) out.add(p);
  return out.multiplyScalar(1 / Math.max(ring.length, 1));
}

function deformationAxes(
  leftCenter: THREE.Vector3,
  rightCenter: THREE.Vector3,
): boolean {
  _spanVec.subVectors(rightCenter, leftCenter);
  const span = _spanVec.length();
  if (span < 1e-6) return false;
  _spanDir.copy(_spanVec).multiplyScalar(1 / span);
  _axisZ.crossVectors(_spanDir, new THREE.Vector3(0, 1, 0));
  if (_axisZ.lengthSq() < 1e-8) _axisZ.set(0, 0, 1);
  _axisZ.normalize();
  _axisY.crossVectors(_axisZ, _spanDir).normalize();
  return true;
}

function deformPoint(
  x: number,
  y: number,
  z: number,
  loftT: number,
  leftCenter: THREE.Vector3,
  deform: FormDeform,
  out: THREE.Vector3,
): THREE.Vector3 {
  const t = THREE.MathUtils.clamp(loftT, 0, 1);
  const te = smooth01(t);
  _spine.copy(leftCenter).addScaledVector(_spanVec, te);
  _offset.set(x, y, z).sub(_spine);

  const along = _offset.dot(_spanDir);
  let ay = _offset.dot(_axisY);
  let az = _offset.dot(_axisZ);

  const twist = deform.twist * (t - 0.5) * Math.PI;
  if (Math.abs(twist) > 1e-5) {
    const c = Math.cos(twist);
    const s = Math.sin(twist);
    const ry = ay * c - az * s;
    const rz = ay * s + az * c;
    ay = ry;
    az = rz;
  }

  const endTaper = 1 - deform.taper * Math.pow(Math.abs(t * 2 - 1), 1.45);
  const centerBulge = 1 + deform.bulge * Math.sin(Math.PI * t);
  const radial = Math.max(0.18, endTaper * centerBulge);
  ay *= radial;
  az *= radial * deform.flatten;
  az += deform.wave * Math.sin(t * Math.PI * 2) * (0.35 + 0.65 * Math.sin(Math.PI * t));

  return out
    .copy(_spine)
    .addScaledVector(_spanDir, along)
    .addScaledVector(_axisY, ay)
    .addScaledVector(_axisZ, az);
}

function deformMeshPositions(
  positions: Float32Array,
  normals: Float32Array,
  loftUs: Float32Array,
  vertexCount: number,
  leftCenter: THREE.Vector3,
  rightCenter: THREE.Vector3,
  deform: FormDeform,
): void {
  if (!deformationAxes(leftCenter, rightCenter)) return;
  const p = new THREE.Vector3();
  for (let i = 0; i < vertexCount; i++) {
    const o = i * 3;
    deformPoint(
      positions[o],
      positions[o + 1],
      positions[o + 2],
      loftUs[i],
      leftCenter,
      deform,
      p,
    );
    positions[o] = p.x;
    positions[o + 1] = p.y;
    positions[o + 2] = p.z;
  }

  normals.fill(0, 0, vertexCount * 3);
  for (let i = 0; i + 2 < vertexCount; i += 3) {
    const ao = i * 3;
    const bo = (i + 1) * 3;
    const co = (i + 2) * 3;
    _e1.set(
      positions[bo] - positions[ao],
      positions[bo + 1] - positions[ao + 1],
      positions[bo + 2] - positions[ao + 2],
    );
    _e2.set(
      positions[co] - positions[ao],
      positions[co + 1] - positions[ao + 1],
      positions[co + 2] - positions[ao + 2],
    );
    _n.crossVectors(_e1, _e2);
    if (_n.lengthSq() < 1e-12) continue;
    _n.normalize();
    for (let k = 0; k < 3; k++) {
      const no = (i + k) * 3;
      normals[no] = _n.x;
      normals[no + 1] = _n.y;
      normals[no + 2] = _n.z;
    }
  }
}

function deformWirePositions(
  positions: Float32Array,
  pointCount: number,
  leftCenter: THREE.Vector3,
  rightCenter: THREE.Vector3,
  deform: FormDeform,
): void {
  if (!deformationAxes(leftCenter, rightCenter)) return;
  const span = Math.max(_spanVec.length(), 1e-6);
  const p = new THREE.Vector3();
  for (let i = 0; i < pointCount; i++) {
    const o = i * 3;
    _center.set(positions[o], positions[o + 1], positions[o + 2]);
    const t = THREE.MathUtils.clamp(
      _offset.copy(_center).sub(leftCenter).dot(_spanDir) / span,
      0,
      1,
    );
    deformPoint(_center.x, _center.y, _center.z, t, leftCenter, deform, p);
    positions[o] = p.x;
    positions[o + 1] = p.y;
    positions[o + 2] = p.z;
  }
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.24, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.58, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function cloneFormRuntime(profile: FormProfile): FormRuntime {
  return {
    ...profile.deform,
    hueShift: profile.hueShift,
    lattice: profile.lattice,
  };
}

export class PrismScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private holoGroup = new THREE.Group();
  private mesh: THREE.Mesh;
  private wire: THREE.LineSegments;
  private matHybrid: THREE.ShaderMaterial;
  private matNormal: THREE.ShaderMaterial;
  private matHolo: THREE.ShaderMaterial;
  private matWire: THREE.LineBasicMaterial;
  private shadeMode: ShadeMode = 'hybrid';
  private showWire = true;
  private meshOpacityMul = 1;
  private baseOpacity = 0.88;
  private lastResult: UpdateResult = {
    angles: [],
    span: 0,
    flatness: 0,
    endpoints: { left: null, right: null },
  };
  private lastTopo = { internalWires: true, usePerimeterOnly: false };
  private hasMesh = false;

  private posArr = new Float32Array(LOFT_MAX_VERTS * 3);
  private normArr = new Float32Array(LOFT_MAX_VERTS * 3);
  private loftArr = new Float32Array(LOFT_MAX_VERTS);
  private posAttr: THREE.BufferAttribute;
  private normAttr: THREE.BufferAttribute;
  private loftAttr: THREE.BufferAttribute;
  private meshGeo: THREE.BufferGeometry;

  private wireArr = new Float32Array(WIRE_MAX_POINTS * 3);
  private wireAttr: THREE.BufferAttribute;
  private wireGeo: THREE.BufferGeometry;

  private smoothLeft: THREE.Vector3[] | null = null;
  private smoothRight: THREE.Vector3[] | null = null;
  private smoothCorners: THREE.Vector3[] | null = null;
  private leftFilters: Vec3Euro[] = [];
  private rightFilters: Vec3Euro[] = [];
  private cornerFilters: Vec3Euro[] = [];

  private lastGoodLeft: Landmark[] | null = null;
  private lastGoodRight: Landmark[] | null = null;
  private lastGoodAt = 0;
  private holding = false;

  private scratchLm = new THREE.Vector3();
  private leftCenter = new THREE.Vector3();
  private rightCenter = new THREE.Vector3();
  private anchorLeft: THREE.Group;
  private anchorRight: THREE.Group;
  private tether: THREE.Line;
  private tetherPositions = new Float32Array(6);
  private tetherAttr: THREE.BufferAttribute;
  private pulseStartedAt = -Infinity;
  private pulseStrength = 0;
  private frozen = false;
  private reducedMotion = false;
  private visualTime = 0;
  private lastRenderAt = performance.now();
  private formTarget: FormRuntime = cloneFormRuntime(FORM_PROFILES[0]);
  private formCurrent: FormRuntime = cloneFormRuntime(FORM_PROFILES[0]);
  private formWire = true;
  private pose: ScenePose = { yaw: 0, pitch: 0, roll: 0, scale: 1 };
  private layoutLift = 0;
  private layoutLiftTarget = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    this.camera.position.set(0, 0, 4.2);

    const sharedUniforms = () => ({
      uOpacity: { value: 0.88 },
      uTime: { value: 0 },
      uCameraPos: { value: this.camera.position.clone() },
      uFilmMix: { value: 0.7 },
      uFlatness: { value: 0.5 },
      uPulse: { value: -1 },
      uPulseStrength: { value: 0 },
      uEnergy: { value: 0.35 },
      uHueShift: { value: 0 },
      uLattice: { value: 0.62 },
      uFrozen: { value: 0 },
    });

    this.matHybrid = new THREE.ShaderMaterial({
      vertexShader: hybridShader.vertexShader,
      fragmentShader: hybridShader.fragmentShader,
      uniforms: sharedUniforms(),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.matNormal = new THREE.ShaderMaterial({
      vertexShader: normalRgbShader.vertexShader,
      fragmentShader: normalRgbShader.fragmentShader,
      uniforms: { uOpacity: { value: 0.88 } },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.matHolo = new THREE.ShaderMaterial({
      vertexShader: holoShader.vertexShader,
      fragmentShader: holoShader.fragmentShader,
      uniforms: sharedUniforms(),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.matWire = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });

    // Preallocated dynamic mesh (three.js How-to-update-things pattern).
    this.meshGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.posArr, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.normAttr = new THREE.BufferAttribute(this.normArr, 3);
    this.normAttr.setUsage(THREE.DynamicDrawUsage);
    this.loftAttr = new THREE.BufferAttribute(this.loftArr, 1);
    this.loftAttr.setUsage(THREE.DynamicDrawUsage);
    this.meshGeo.setAttribute('position', this.posAttr);
    this.meshGeo.setAttribute('normal', this.normAttr);
    this.meshGeo.setAttribute('loftU', this.loftAttr);
    this.meshGeo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(this.meshGeo, this.matHybrid);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.holoGroup.add(this.mesh);

    this.wireGeo = new THREE.BufferGeometry();
    this.wireAttr = new THREE.BufferAttribute(this.wireArr, 3);
    this.wireAttr.setUsage(THREE.DynamicDrawUsage);
    this.wireGeo.setAttribute('position', this.wireAttr);
    this.wireGeo.setDrawRange(0, 0);
    this.wire = new THREE.LineSegments(this.wireGeo, this.matWire);
    this.wire.visible = false;
    this.wire.frustumCulled = false;
    this.holoGroup.add(this.wire);

    const glowTexture = makeGlowTexture();
    this.anchorLeft = this.makeAnchor(glowTexture, 0x7dd3c0);
    this.anchorRight = this.makeAnchor(glowTexture, 0xf0b429);
    this.holoGroup.add(this.anchorLeft, this.anchorRight);

    const tetherGeo = new THREE.BufferGeometry();
    this.tetherAttr = new THREE.BufferAttribute(this.tetherPositions, 3);
    this.tetherAttr.setUsage(THREE.DynamicDrawUsage);
    tetherGeo.setAttribute('position', this.tetherAttr);
    this.tether = new THREE.Line(
      tetherGeo,
      new THREE.LineBasicMaterial({
        color: 0x9fffea,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.tether.visible = false;
    this.tether.frustumCulled = false;
    this.holoGroup.add(this.tether);

    this.scene.add(this.holoGroup);
    this.resize();
  }

  private makeAnchor(texture: THREE.CanvasTexture, color: number): THREE.Group {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.006, 8, 36),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        color,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.scale.setScalar(0.26);
    group.add(glow, ring);
    group.visible = false;
    return group;
  }

  setShadeMode(mode: ShadeMode): void {
    this.shadeMode = mode;
    this.mesh.material = this.activeMat();
  }

  setShowWire(on: boolean): void {
    this.showWire = on;
    this.wire.visible = on && this.formWire && this.hasMesh;
  }

  setFormProfile(profile: FormProfile): void {
    this.formTarget = cloneFormRuntime(profile);
    this.formWire = profile.wire;
  }

  setPose(pose: ScenePose): void {
    this.pose = { ...pose };
    this.holoGroup.rotation.set(pose.pitch, pose.yaw, pose.roll);
    this.holoGroup.scale.setScalar(pose.scale);
  }

  setLayoutLift(lift: number): void {
    this.layoutLiftTarget = THREE.MathUtils.clamp(lift, 0, 0.7);
  }

  getPose(): ScenePose {
    return { ...this.pose };
  }

  pulse(strength = 1): void {
    this.pulseStartedAt = performance.now();
    this.pulseStrength = THREE.MathUtils.clamp(strength, 0.2, 1.4);
  }

  setFrozen(on: boolean): void {
    this.frozen = on;
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  /** Soft fade multiplier 0..1 (lost-hand hold). */
  setFade(mul: number): void {
    this.meshOpacityMul = THREE.MathUtils.clamp(mul, 0, 1);
    this.applyOpacity();
  }

  get isHolding(): boolean {
    return this.holding;
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  screenToNormalized(x: number, y: number): { x: number; y: number } | null {
    const canvas = this.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((x - rect.left) / rect.width) * 2 - 1,
      -(((y - rect.top) / rect.height) * 2 - 1),
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    this.holoGroup.updateMatrixWorld(true);
    const normal = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(this.holoGroup.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3());
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    hit.applyMatrix4(this.holoGroup.matrixWorld.clone().invert());
    const aspect = rect.width / rect.height;
    return {
      x: THREE.MathUtils.clamp(hit.x / (2 * aspect) + 0.5, 0, 1),
      y: THREE.MathUtils.clamp(0.5 - hit.y / 2, 0, 1),
    };
  }

  private hideMesh(): void {
    this.hasMesh = false;
    this.mesh.visible = false;
    this.wire.visible = false;
    this.anchorLeft.visible = false;
    this.anchorRight.visible = false;
    this.tether.visible = false;
    this.meshGeo.setDrawRange(0, 0);
    this.wireGeo.setDrawRange(0, 0);
  }

  private applyOpacity(): void {
    const opacity = this.baseOpacity * this.meshOpacityMul;
    for (const mat of [this.matHybrid, this.matNormal, this.matHolo]) {
      if (mat.uniforms.uOpacity) mat.uniforms.uOpacity.value = opacity;
    }
    this.matWire.opacity = 0.95 * this.meshOpacityMul;
  }

  private activeMat(): THREE.ShaderMaterial {
    if (this.shadeMode === 'normal') return this.matNormal;
    if (this.shadeMode === 'holo') return this.matHolo;
    return this.matHybrid;
  }

  private ensureFilters(n: number, bucket: Vec3Euro[]): void {
    while (bucket.length < n) bucket.push(new Vec3Euro(60, 1.0, 0.007));
  }

  private smoothRing(
    prev: THREE.Vector3[] | null,
    next: THREE.Vector3[],
    filters: Vec3Euro[],
    tSec: number,
  ): THREE.Vector3[] {
    this.ensureFilters(next.length, filters);
    if (!prev || prev.length !== next.length) {
      return next.map((p, i) => filters[i].filter(p, tSec).clone());
    }
    return next.map((p, i) => filters[i].filter(p, tSec).clone());
  }

  /**
   * Resolve hands with a held pose, then a long eased decay instead of a hard vanish.
   */
  resolveHands(
    left: Landmark[] | null,
    right: Landmark[] | null,
    now = performance.now(),
  ): {
    left: Landmark[] | null;
    right: Landmark[] | null;
    held: boolean;
    fading: boolean;
  } {
    if (left && right) {
      this.lastGoodLeft = left;
      this.lastGoodRight = right;
      this.lastGoodAt = now;
      this.holding = false;
      this.setFade(1);
      return { left, right, held: false, fading: false };
    }

    const age = now - this.lastGoodAt;
    if (this.lastGoodLeft && this.lastGoodRight && age < HOLD_MS) {
      this.holding = true;
      this.setFade(1);
      return {
        left: this.lastGoodLeft,
        right: this.lastGoodRight,
        held: true,
        fading: false,
      };
    }

    if (this.lastGoodLeft && this.lastGoodRight && age < HOLD_MS + FADE_MS) {
      this.holding = true;
      const t = smooth01((age - HOLD_MS) / FADE_MS);
      this.setFade(1 - t);
      return {
        left: this.lastGoodLeft,
        right: this.lastGoodRight,
        held: true,
        fading: true,
      };
    }

    this.holding = false;
    this.lastGoodLeft = null;
    this.lastGoodRight = null;
    this.setFade(1);
    return { left: null, right: null, held: false, fading: false };
  }

  updateFromHands(
    left: Landmark[] | null,
    right: Landmark[] | null,
    mirrorX: boolean,
  ): UpdateResult {
    const canvas = this.renderer.domElement;
    const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
    const toV = (p: Landmark) => landmarkToScene(p, aspect, mirrorX, this.scratchLm).clone();

    if (!left || !right || left.length < 2 || right.length < 2) {
      this.hideMesh();
      this.smoothLeft = null;
      this.smoothRight = null;
      this.smoothCorners = null;
      this.lastResult = {
        angles: [],
        span: 0,
        flatness: 0,
        endpoints: { left: null, right: null },
      };
      return this.lastResult;
    }

    const tSec = performance.now() / 1000;
    const targetL = handSectionFromLandmarks(left, toV, SECTION_TIPS);
    const targetR = handSectionFromLandmarks(right, toV, SECTION_TIPS);
    const alignedR = alignRingWinding(targetL, targetR);

    this.smoothLeft = this.smoothRing(this.smoothLeft, targetL, this.leftFilters, tSec);
    this.smoothRight = this.smoothRing(this.smoothRight, alignedR, this.rightFilters, tSec);

    const lThumb = toV(left[TIP.thumb] ?? left[0]);
    const lIndex = toV(left[TIP.index] ?? left[1]);
    const rThumb = toV(right[TIP.thumb] ?? right[0]);
    const rIndex = toV(right[TIP.index] ?? right[1]);
    const rawCorners = [lThumb, lIndex, rIndex, rThumb];
    this.smoothCorners = this.smoothRing(
      this.smoothCorners,
      rawCorners,
      this.cornerFilters,
      tSec,
    );

    ringCenter(this.smoothLeft, this.leftCenter);
    ringCenter(this.smoothRight, this.rightCenter);

    const span = ringSpan(this.smoothLeft, this.smoothRight);
    const params = deriveMaterialParams({
      corners: this.smoothCorners,
      leftRing: this.smoothLeft,
      rightRing: this.smoothRight,
      span,
      prev: this.lastTopo,
    });
    this.lastTopo = {
      internalWires: params.internalWires,
      usePerimeterOnly: params.usePerimeterOnly,
    };

    let vertexCount = 0;
    if (params.usePerimeterOnly) {
      vertexCount = writeFlatQuad(
        this.smoothCorners,
        this.posArr,
        this.normArr,
        this.loftArr,
      );
    } else {
      vertexCount = writeDynamicLoft(
        this.smoothLeft,
        this.smoothRight,
        {
          minSegments: params.minSegments,
          maxSegments: params.maxSegments,
          bulgeScale: params.bulgeScale,
        },
        this.posArr,
        this.normArr,
        this.loftArr,
      ).vertexCount;
    }

    if (vertexCount > 0) {
      deformMeshPositions(
        this.posArr,
        this.normArr,
        this.loftArr,
        vertexCount,
        this.leftCenter,
        this.rightCenter,
        this.formCurrent,
      );
    }

    this.posAttr.needsUpdate = true;
    this.normAttr.needsUpdate = true;
    this.loftAttr.needsUpdate = true;
    this.meshGeo.setDrawRange(0, vertexCount);

    const mat = this.activeMat();
    this.mesh.material = mat;
    if (mat.uniforms.uFilmMix) mat.uniforms.uFilmMix.value = params.filmMix;
    if (mat.uniforms.uFlatness) mat.uniforms.uFlatness.value = params.flatness;
    this.baseOpacity = params.opacity;
    this.applyOpacity();

    let wirePoints = 0;
    if (params.usePerimeterOnly || !params.internalWires) {
      wirePoints = writePerimeterWire(this.smoothCorners, this.wireArr);
    } else {
      wirePoints = writeLoftWire(
        this.smoothLeft,
        this.smoothRight,
        this.wireArr,
        true,
      );
    }
    if (wirePoints > 0) {
      deformWirePositions(
        this.wireArr,
        wirePoints,
        this.leftCenter,
        this.rightCenter,
        this.formCurrent,
      );
    }
    this.wireAttr.needsUpdate = true;
    this.wireGeo.setDrawRange(0, wirePoints);
    this.wire.visible = this.showWire && this.formWire && vertexCount > 0;

    this.hasMesh = vertexCount > 0;
    this.mesh.visible = this.hasMesh;
    this.updateAnchors();

    this.lastResult = {
      angles: this.projectAngles(this.smoothCorners),
      span,
      flatness: params.flatness,
      endpoints: {
        left: this.projectLocalPoint(this.leftCenter),
        right: this.projectLocalPoint(this.rightCenter),
      },
    };
    return this.lastResult;
  }

  private updateAnchors(): void {
    if (!this.hasMesh) return;
    this.anchorLeft.visible = true;
    this.anchorRight.visible = true;
    this.tether.visible = true;
    this.anchorLeft.position.copy(this.leftCenter);
    this.anchorRight.position.copy(this.rightCenter);
    const pulse = 1 + Math.sin(this.visualTime * 3.2) * (this.reducedMotion ? 0.015 : 0.055);
    this.anchorLeft.scale.setScalar(pulse);
    this.anchorRight.scale.setScalar(pulse);
    this.tetherPositions[0] = this.leftCenter.x;
    this.tetherPositions[1] = this.leftCenter.y;
    this.tetherPositions[2] = this.leftCenter.z;
    this.tetherPositions[3] = this.rightCenter.x;
    this.tetherPositions[4] = this.rightCenter.y;
    this.tetherPositions[5] = this.rightCenter.z;
    this.tetherAttr.needsUpdate = true;
  }

  private projectLocalPoint(point: THREE.Vector3): ScreenPoint | null {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.holoGroup.updateMatrixWorld(true);
    const ndc = point.clone().applyMatrix4(this.holoGroup.matrixWorld).project(this.camera);
    if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y)) return null;
    return {
      x: (ndc.x * 0.5 + 0.5) * w,
      y: (-ndc.y * 0.5 + 0.5) * h,
    };
  }

  private projectAngles(corners: THREE.Vector3[]): AngleLabel[] {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.holoGroup.updateMatrixWorld(true);
    const angleDefs = [
      interiorAngleAt(corners[3], corners[0], corners[1]),
      interiorAngleAt(corners[0], corners[1], corners[2]),
      interiorAngleAt(corners[1], corners[2], corners[3]),
      interiorAngleAt(corners[2], corners[3], corners[0]),
    ];

    return angleDefs.map((a) => {
      const ndc = a.labelPos.clone().applyMatrix4(this.holoGroup.matrixWorld).project(this.camera);
      return {
        deg: a.deg,
        x: (ndc.x * 0.5 + 0.5) * w,
        y: (-ndc.y * 0.5 + 0.5) * h,
      };
    });
  }

  private advanceForm(dt: number): void {
    const ease = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 7.5);
    const keys: (keyof FormRuntime)[] = [
      'twist',
      'taper',
      'wave',
      'bulge',
      'flatten',
      'hueShift',
      'lattice',
    ];
    for (const key of keys) {
      this.formCurrent[key] = THREE.MathUtils.lerp(
        this.formCurrent[key],
        this.formTarget[key],
        ease,
      );
    }
  }

  render(): void {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastRenderAt) / 1000));
    this.lastRenderAt = now;
    this.advanceForm(dt);
    const liftEase = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 8);
    this.layoutLift = THREE.MathUtils.lerp(this.layoutLift, this.layoutLiftTarget, liftEase);
    this.holoGroup.position.y = this.layoutLift;
    if (!this.frozen) {
      this.visualTime += dt * (this.reducedMotion ? 0.32 : 1);
    }

    const pulseAge = (now - this.pulseStartedAt) / PULSE_MS;
    const pulseValue = pulseAge >= 0 && pulseAge <= 1 ? pulseAge : -1;
    const energy = THREE.MathUtils.clamp(0.28 + this.lastResult.span * 0.34, 0.28, 0.95);

    for (const mat of [this.matHybrid, this.matHolo]) {
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = this.visualTime;
      if (mat.uniforms.uCameraPos)
        mat.uniforms.uCameraPos.value.copy(this.camera.position);
      if (mat.uniforms.uPulse) mat.uniforms.uPulse.value = pulseValue;
      if (mat.uniforms.uPulseStrength) mat.uniforms.uPulseStrength.value = this.pulseStrength;
      if (mat.uniforms.uEnergy) mat.uniforms.uEnergy.value = energy;
      if (mat.uniforms.uHueShift) mat.uniforms.uHueShift.value = this.formCurrent.hueShift;
      if (mat.uniforms.uLattice) mat.uniforms.uLattice.value = this.formCurrent.lattice;
      if (mat.uniforms.uFrozen) mat.uniforms.uFrozen.value = this.frozen ? 1 : 0;
    }
    if (Number.isFinite(pulseAge) && pulseAge > 1.2) this.pulseStrength = 0;
    this.renderer.render(this.scene, this.camera);
  }
}

function ringSpan(a: THREE.Vector3[], b: THREE.Vector3[]): number {
  const ca = new THREE.Vector3();
  const cb = new THREE.Vector3();
  for (const p of a) ca.add(p);
  for (const p of b) cb.add(p);
  ca.multiplyScalar(1 / a.length);
  cb.multiplyScalar(1 / b.length);
  return ca.distanceTo(cb);
}

function alignRingWinding(
  left: THREE.Vector3[],
  right: THREE.Vector3[],
): THREE.Vector3[] {
  const n = Math.min(left.length, right.length);
  if (n < 3) return right;

  let bestShift = 0;
  let bestScore = Infinity;
  let bestRev = false;

  const candidates = [right.slice(0, n), [...right.slice(0, n)].reverse()];

  for (let rev = 0; rev < 2; rev++) {
    const ring = candidates[rev];
    for (let shift = 0; shift < n; shift++) {
      let score = 0;
      for (let i = 0; i < n; i++) {
        score += left[i].distanceToSquared(ring[(i + shift) % n]);
      }
      if (score < bestScore) {
        bestScore = score;
        bestShift = shift;
        bestRev = rev === 1;
      }
    }
  }

  const base = bestRev
    ? [...right.slice(0, n)].reverse()
    : right.slice(0, n);
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) out.push(base[(i + bestShift) % n]);
  return out;
}
