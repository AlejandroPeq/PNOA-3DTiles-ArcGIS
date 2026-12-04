/* ==========================================================================
   3D Tiles PNOA · Página de bienvenida
   Ciudad futurista de partículas (three.js): se construye al cargar, reacciona
   al cursor (escáner), emite ondas al hacer clic y conecta torres con flujos
   de datos. El catálogo de ciudades se lee del servicio 3D Tiles del IGN.
   ========================================================================== */

const $ = (s) => document.querySelector(s);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* --------------------------------------------------------------------------
   Utilidades
   -------------------------------------------------------------------------- */
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20251203);

/* La escena 3D (three.js desde CDN) se carga aparte: si falla o no hay WebGL,
   el catálogo en vivo y el modo selectivo siguen funcionando. */
const fx = { pulse() {}, wave() {}, ready: false };

const scene3d = (async () => {
const THREE = await import("three");
const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
  import("three/addons/postprocessing/EffectComposer.js"),
  import("three/addons/postprocessing/RenderPass.js"),
  import("three/addons/postprocessing/UnrealBloomPass.js"),
  import("three/addons/postprocessing/OutputPass.js")
]);

const COLORS = {
  teal: new THREE.Color("#2ee6c8"),
  indigo: new THREE.Color("#2b4a7a"),
  sand: new THREE.Color("#e9d2a6"),
  cyan: new THREE.Color("#46c8f0"),
  bg: new THREE.Color("#050816")
};


/* --------------------------------------------------------------------------
   Renderizador, escena y cámara
   -------------------------------------------------------------------------- */
const canvas = $("#webgl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
const pixelRatio = Math.min(devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(pixelRatio);
renderer.setClearColor(COLORS.bg, 1);

const scene = new THREE.Scene();
// Fondo como scene.background: con EffectComposer el color de limpieza se codificaría dos veces en sRGB
scene.background = COLORS.bg;
scene.fog = new THREE.FogExp2(COLORS.bg, 0.0085);

const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 600);
const target = new THREE.Vector3(0, 11, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.5, 0.08);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* --------------------------------------------------------------------------
   Uniformes compartidos (tiempo, cursor y ondas)
   -------------------------------------------------------------------------- */
const MAX_WAVES = 10;
const shared = {
  uTime: { value: 0 },
  uMouse: { value: new THREE.Vector2(999, 999) },
  uMouseActive: { value: 0 },
  uWaves: { value: Array.from({ length: MAX_WAVES }, () => new THREE.Vector4(0, 0, -100, 0)) },
  uPixelRatio: { value: pixelRatio },
  uTeal: { value: COLORS.teal },
  uIndigo: { value: COLORS.indigo },
  uSand: { value: COLORS.sand },
  uCyan: { value: COLORS.cyan }
};
let waveIndex = 0;
function emitWave(x, z, amp = 1) {
  shared.uWaves.value[waveIndex].set(x, z, shared.uTime.value, amp);
  waveIndex = (waveIndex + 1) % MAX_WAVES;
}

const GLSL_COMMON = /* glsl */ `
  uniform float uTime;
  uniform vec2 uMouse;
  uniform float uMouseActive;
  uniform vec4 uWaves[${MAX_WAVES}];
  uniform float uPixelRatio;
  uniform vec3 uTeal;
  uniform vec3 uIndigo;
  uniform vec3 uSand;
  uniform vec3 uCyan;

  float waveAt(vec2 p) {
    float h = 0.0;
    for (int i = 0; i < ${MAX_WAVES}; i++) {
      vec4 w = uWaves[i];
      float age = uTime - w.z;
      if (age < 0.0 || age > 7.0) continue;
      float d = distance(p, w.xy);
      float x = d - age * 20.0;
      h += w.w * exp(-x * x * 0.05) * exp(-age * 0.5);
    }
    return h;
  }
`;

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vGlow;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d);
    a = a * a;
    gl_FragColor = vec4(vColor * vGlow * a, 1.0);
  }
`;

function pointsMaterial(vertexShader, extraUniforms = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...extraUniforms },
    vertexShader: GLSL_COMMON + vertexShader,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
}

/* --------------------------------------------------------------------------
   Suelo: malla de puntos ondulante
   -------------------------------------------------------------------------- */
const GROUND_HALF = 112;
const GROUND_STEP = 0.72;
{
  const pos = [];
  const rnd = [];
  for (let x = -GROUND_HALF; x <= GROUND_HALF; x += GROUND_STEP) {
    for (let z = -GROUND_HALF; z <= GROUND_HALF; z += GROUND_STEP) {
      if (Math.hypot(x, z) > GROUND_HALF) continue;
      pos.push(x, 0, z);
      rnd.push(rand());
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aRand", new THREE.Float32BufferAttribute(rnd, 1));
  const mat = pointsMaterial(/* glsl */ `
    attribute float aRand;
    varying vec3 vColor;
    varying float vGlow;
    void main() {
      vec3 p = position;
      float w = waveAt(p.xz);
      float md = distance(p.xz, uMouse);
      float hover = exp(-md * md * 0.015) * uMouseActive;
      float ring = smoothstep(1.1, 0.0, abs(md - 7.0 - sin(uTime * 3.0) * 0.6)) * uMouseActive;
      float r = length(p.xz);
      float swell = sin(p.x * 0.12 + uTime * 0.55) * cos(p.z * 0.1 + uTime * 0.45);
      p.y += w * 2.4 + swell * 0.45 + hover * 1.4 - 0.2;

      // pulso automático desde el centro
      float pulse = mod(uTime, 7.0) * 24.0;
      float ringAuto = exp(-pow(r - pulse, 2.0) * 0.04) * (1.0 - smoothstep(40.0, 95.0, pulse));

      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;

      float fade = 1.0 - smoothstep(56.0, ${GROUND_HALF.toFixed(1)}, r);
      vGlow = (0.13 + 0.1 * aRand + w * 1.4 + hover * 1.0 + ring * 0.9 + ringAuto * 0.45) * fade;
      vColor = mix(uIndigo * 0.85, uTeal, clamp(w * 1.4 + hover + ring + ringAuto * 0.6, 0.0, 1.0));
      gl_PointSize = max((1.5 + w * 3.0 + hover * 2.2 + ring * 1.5) * uPixelRatio * (70.0 / -mv.z), 1.6);
    }
  `);
  scene.add(new THREE.Points(geo, mat));
}

/* --------------------------------------------------------------------------
   Ciudad: edificios de puntos (aristas + forjados) que se construyen al cargar
   -------------------------------------------------------------------------- */
const buildings = [];
{
  const BLOCK = 6.4;
  const STREET = 2.0;
  const R = 50;
  for (let gx = -R; gx <= R; gx += BLOCK) {
    for (let gz = -R; gz <= R; gz += BLOCK) {
      const r = Math.hypot(gx, gz);
      if (r > R || rand() < r / (R * 2.2)) continue;
      // cada manzana se subdivide en 1–4 parcelas
      const split = rand() < 0.55 ? 2 : 1;
      const inner = BLOCK - STREET;
      const cell = inner / split;
      for (let i = 0; i < split; i++) {
        for (let j = 0; j < split; j++) {
          if (rand() < 0.12) continue;
          const w = cell * (0.62 + rand() * 0.3);
          const d = cell * (0.62 + rand() * 0.3);
          const cx = gx - inner / 2 + cell * (i + 0.5);
          const cz = gz - inner / 2 + cell * (j + 0.5);
          const rr = Math.hypot(cx, cz);
          let h = (2.2 + rand() * 5) * (1 + 3.2 * Math.exp(-(rr * rr) / 220));
          const tower = rr < 22 && rand() < 0.07;
          if (tower) h = 26 + rand() * 16;
          buildings.push({ x: cx, z: cz, w, d, h, tower });
        }
      }
    }
  }
  // Hito central
  buildings.push({ x: 0.5, z: -1.5, w: 3.2, d: 3.2, h: 46, tower: true });
}
const MAX_H = Math.max(...buildings.map((b) => b.h));

{
  const pos = [];
  const hAttr = [];
  const delay = [];
  const rnd = [];
  const push = (x, y, z, b) => {
    pos.push(x, y, z);
    hAttr.push(y / MAX_H);
    delay.push(Math.hypot(b.x, b.z) * 0.035 + rand() * 0.25);
    rnd.push(rand());
  };
  for (const b of buildings) {
    const x0 = b.x - b.w / 2;
    const x1 = b.x + b.w / 2;
    const z0 = b.z - b.d / 2;
    const z1 = b.z + b.d / 2;
    const corners = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1]
    ];
    // aristas verticales
    const vStep = 0.28;
    for (const [cx, cz] of corners) {
      for (let y = 0; y <= b.h; y += vStep) push(cx, y, cz, b);
    }
    // forjados (anillos perimetrales)
    const floor = b.tower ? 1.3 : 1.6;
    const hStep = 0.36;
    for (let y = floor; y <= b.h + 0.01; y += floor) {
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k];
        const [bx, bz] = corners[(k + 1) % 4];
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(2, Math.round(len / hStep));
        for (let s = 1; s < n; s++) {
          const t = s / n;
          if (y < b.h - 0.01 && rand() < 0.35) continue; // ventanas: algo de ruido
          push(ax + (bx - ax) * t, y, az + (bz - az) * t, b);
        }
      }
    }
    // cubierta
    for (let s = 0.45; s < b.w - 0.2; s += 0.5) {
      for (let t = 0.45; t < b.d - 0.2; t += 0.5) push(x0 + s, b.h, z0 + t, b);
    }
    // antena en las torres
    if (b.tower) {
      for (let y = b.h; y < b.h + 6; y += 0.22) push(b.x, y, b.z, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aH", new THREE.Float32BufferAttribute(hAttr, 1));
  geo.setAttribute("aDelay", new THREE.Float32BufferAttribute(delay, 1));
  geo.setAttribute("aRand", new THREE.Float32BufferAttribute(rnd, 1));
  const mat = pointsMaterial(
    /* glsl */ `
    attribute float aH;
    attribute float aDelay;
    attribute float aRand;
    uniform float uStart;
    varying vec3 vColor;
    varying float vGlow;
    void main() {
      vec3 p = position;
      float t = clamp((uTime - uStart - aDelay) / 1.8, 0.0, 1.0);
      float e = 1.0 - pow(1.0 - t, 3.0);
      p.y *= e;
      float w = waveAt(p.xz);
      p.y += w * 1.3;
      float md = distance(p.xz, uMouse);
      float hover = exp(-md * md * 0.01) * uMouseActive;

      vec3 c = mix(uTeal, uIndigo, smoothstep(0.02, 0.45, aH));
      c = mix(c, uSand, smoothstep(0.55, 0.95, aH));
      c = mix(c, uCyan, hover * 0.6);

      float twinkle = 0.7 + 0.3 * sin(uTime * 2.2 + aRand * 40.0);
      float scanY = mod(uTime * 7.0, 70.0) - 5.0;
      float scan = smoothstep(1.0, 0.0, abs(position.y - scanY));
      // "construcción": el frente de crecimiento brilla más
      float front = (1.0 - e) * step(0.001, t) * 1.5;

      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vGlow = (0.5 * twinkle + w * 1.6 + hover * 1.1 + scan * 0.7 + front) * step(0.001, t);
      vColor = c;
      gl_PointSize = max((1.3 + hover * 1.3 + w * 1.8 + scan * 0.7) * uPixelRatio * (70.0 / -mv.z), 1.6);
    }
  `,
    { uStart: { value: 0.6 } }
  );
  scene.add(new THREE.Points(geo, mat));
}

/* Aristas tenues de cada edificio */
{
  const seg = [];
  for (const b of buildings) {
    const x0 = b.x - b.w / 2;
    const x1 = b.x + b.w / 2;
    const z0 = b.z - b.d / 2;
    const z1 = b.z + b.d / 2;
    const c = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1]
    ];
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k];
      const [bx, bz] = c[(k + 1) % 4];
      seg.push(ax, 0, az, ax, b.h, az); // vertical
      seg.push(ax, b.h, az, bx, b.h, bz); // cubierta
      seg.push(ax, 0, az, bx, 0, bz); // base
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  const mat = new THREE.LineBasicMaterial({
    color: COLORS.indigo,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.userData.fadeIn = true;
  scene.add(lines);
  var edgeLines = lines;
}

/* Balizas en lo alto de las torres */
const towers = buildings.filter((b) => b.tower);
{
  const pos = [];
  const rnd = [];
  for (const b of towers) {
    pos.push(b.x, b.h + 6.2, b.z);
    rnd.push(rand());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aRand", new THREE.Float32BufferAttribute(rnd, 1));
  const mat = pointsMaterial(/* glsl */ `
    attribute float aRand;
    varying vec3 vColor;
    varying float vGlow;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float blink = 0.5 + 0.5 * sin(uTime * 3.0 + aRand * 20.0);
      vGlow = (0.8 + blink * 1.4) * smoothstep(2.5, 4.0, uTime);
      vColor = uSand;
      gl_PointSize = (5.0 + blink * 4.0) * uPixelRatio * (70.0 / -mv.z);
    }
  `);
  scene.add(new THREE.Points(geo, mat));
}

/* --------------------------------------------------------------------------
   Flujos de datos entre torres (arcos con partículas viajeras)
   -------------------------------------------------------------------------- */
const arcs = [];
const TRAIL = 26;
{
  const anchors = [...towers, ...buildings.filter((b) => b.h > 14 && !b.tower).slice(0, 8)];
  for (let i = 0; i < Math.min(12, anchors.length * 2); i++) {
    const a = anchors[(rand() * anchors.length) | 0];
    let b = anchors[(rand() * anchors.length) | 0];
    if (a === b) b = anchors[(anchors.indexOf(a) + 1) % anchors.length];
    const p0 = new THREE.Vector3(a.x, a.h + (a.tower ? 6 : 0.2), a.z);
    const p2 = new THREE.Vector3(b.x, b.h + (b.tower ? 6 : 0.2), b.z);
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    mid.y += 10 + p0.distanceTo(p2) * 0.35;
    arcs.push({ curve: new THREE.QuadraticBezierCurve3(p0, mid, p2), speed: 0.12 + rand() * 0.18, offset: rand() });
  }
}
const arcGeo = new THREE.BufferGeometry();
const arcPos = new Float32Array(arcs.length * TRAIL * 3);
const arcFade = new Float32Array(arcs.length * TRAIL);
arcGeo.setAttribute("position", new THREE.BufferAttribute(arcPos, 3));
arcGeo.setAttribute("aFade", new THREE.BufferAttribute(arcFade, 1));
{
  const mat = pointsMaterial(/* glsl */ `
    attribute float aFade;
    varying vec3 vColor;
    varying float vGlow;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      vGlow = aFade * 1.6 * smoothstep(3.0, 5.0, uTime);
      vColor = mix(uIndigo, uTeal, aFade);
      gl_PointSize = (1.5 + aFade * 4.0) * uPixelRatio * (70.0 / -mv.z);
    }
  `);
  scene.add(new THREE.Points(arcGeo, mat));
}

/* Arcos guía (líneas muy tenues) */
{
  const seg = [];
  for (const a of arcs) {
    const pts = a.curve.getPoints(40);
    for (let i = 0; i < pts.length - 1; i++) seg.push(...pts[i].toArray(), ...pts[i + 1].toArray());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  var arcLines = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ color: COLORS.teal, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(arcLines);
}

/* --------------------------------------------------------------------------
   Constelación de partículas flotantes
   -------------------------------------------------------------------------- */
const STARS = reducedMotion ? 140 : 320;
const LINK = 9;
const stars = Array.from({ length: STARS }, () => ({
  p: new THREE.Vector3((rand() - 0.5) * 180, 10 + rand() * 55, (rand() - 0.5) * 180),
  v: new THREE.Vector3((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.01, (rand() - 0.5) * 0.02),
  c: [COLORS.teal, COLORS.indigo, COLORS.sand, COLORS.cyan][(rand() * 4) | 0]
}));
const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(STARS * 3);
const starCol = new Float32Array(STARS * 3);
stars.forEach((s, i) => s.c.toArray(starCol, i * 3));
starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
{
  const mat = pointsMaterial(/* glsl */ `
    attribute vec3 color;
    varying vec3 vColor;
    varying float vGlow;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      vColor = color;
      vGlow = 1.1;
      gl_PointSize = 3.2 * uPixelRatio * (70.0 / -mv.z);
    }
  `);
  scene.add(new THREE.Points(starGeo, mat));
}
const linkGeo = new THREE.BufferGeometry();
const MAX_LINKS = STARS * 4;
const linkPos = new Float32Array(MAX_LINKS * 6);
const linkCol = new Float32Array(MAX_LINKS * 6);
linkGeo.setAttribute("position", new THREE.BufferAttribute(linkPos, 3));
linkGeo.setAttribute("color", new THREE.BufferAttribute(linkCol, 3));
scene.add(
  new THREE.LineSegments(
    linkGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  )
);

/* --------------------------------------------------------------------------
   Polvo de datos: partículas que ascienden desde la ciudad (solo GPU)
   -------------------------------------------------------------------------- */
{
  const N = reducedMotion ? 2500 : 9000;
  const pos = new Float32Array(N * 3);
  const rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    // más densidad sobre el centro y junto a los edificios
    const b = rand() < 0.6 ? buildings[(rand() * buildings.length) | 0] : null;
    const r = b ? 0 : Math.sqrt(rand()) * 70;
    const a = rand() * Math.PI * 2;
    pos[i * 3] = b ? b.x + (rand() - 0.5) * b.w * 1.4 : Math.cos(a) * r;
    pos[i * 3 + 1] = rand() * 70;
    pos[i * 3 + 2] = b ? b.z + (rand() - 0.5) * b.d * 1.4 : Math.sin(a) * r;
    rnd[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
  const mat = pointsMaterial(/* glsl */ `
    attribute float aRand;
    varying vec3 vColor;
    varying float vGlow;
    void main() {
      vec3 p = position;
      float speed = 0.8 + aRand * 2.2;
      p.y = mod(position.y + uTime * speed, 70.0);
      p.x += sin(uTime * 0.6 + aRand * 30.0) * 0.4;
      p.z += cos(uTime * 0.5 + aRand * 25.0) * 0.4;
      float md = distance(p.xz, uMouse);
      float hover = exp(-md * md * 0.008) * uMouseActive;
      float life = smoothstep(0.0, 6.0, p.y) * (1.0 - smoothstep(35.0, 70.0, p.y));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vColor = mix(mix(uTeal, uIndigo, aRand), uSand, hover * 0.8);
      vGlow = (0.22 + hover * 1.2) * life * smoothstep(2.0, 4.5, uTime);
      gl_PointSize = (0.9 + aRand * 0.9 + hover * 1.5) * uPixelRatio * (70.0 / -mv.z);
    }
  `);
  scene.add(new THREE.Points(geo, mat));
}

/* --------------------------------------------------------------------------
   Escáner bajo el cursor
   -------------------------------------------------------------------------- */
const scanner = new THREE.Group();
{
  const ringMat = (op) =>
    new THREE.MeshBasicMaterial({ color: COLORS.teal, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const ring1 = new THREE.Mesh(new THREE.RingGeometry(6.6, 6.9, 96), ringMat(0.55));
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(9.5, 9.6, 96, 1, 0, Math.PI * 1.4), ringMat(0.35));
  const cross = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.75, 32), ringMat(0.9));
  [ring1, ring2, cross].forEach((m) => {
    m.rotation.x = -Math.PI / 2;
    m.userData.base = m.material.opacity;
  });
  scanner.add(ring1, ring2, cross);
  scanner.userData = { ring2 };
  scanner.position.y = 0.15;
  scanner.visible = false;
  scene.add(scanner);
}

/* --------------------------------------------------------------------------
   Interacción
   -------------------------------------------------------------------------- */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const pointer = { x: 0, y: 0, tx: 0, ty: 0, active: false };

function updatePointer(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  pointer.tx = ndc.x;
  pointer.ty = ndc.y;
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, hit) && Math.hypot(hit.x, hit.z) < GROUND_HALF) {
    shared.uMouse.value.set(hit.x, hit.z);
    scanner.position.x = hit.x;
    scanner.position.z = hit.z;
    pointer.active = true;
  } else {
    pointer.active = false;
  }
}

addEventListener("pointermove", updatePointer, { passive: true });
document.addEventListener("pointerleave", () => (pointer.active = false));
canvas.addEventListener("pointerdown", (e) => {
  updatePointer(e);
  if (pointer.active) emitWave(hit.x, hit.z, 1.1);
});

/* --------------------------------------------------------------------------
   Tamaño
   -------------------------------------------------------------------------- */
function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(w * pixelRatio, h * pixelRatio);
  camera.aspect = w / h;
  // desplaza la ciudad hacia la derecha para dejar sitio al texto
  const shift = w > 900 ? w * 0.2 : 0;
  camera.setViewOffset(w, h, -shift, h > 700 ? -h * 0.02 : 0, w, h);
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

/* --------------------------------------------------------------------------
   Bucle
   -------------------------------------------------------------------------- */
const clock = new THREE.Clock();
const cam = { radius: 190, elev: 0.7, az: -0.7, targetRadius: 140, targetElev: 0.3 };
let diving = false;
let lastWave = 0;

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = (shared.uTime.value += dt * (reducedMotion ? 0.4 : 1));

  // Cámara: aproximación inicial + órbita lenta + paralaje del cursor
  pointer.x += (pointer.tx - pointer.x) * 0.04;
  pointer.y += (pointer.ty - pointer.y) * 0.04;
  cam.radius += (cam.targetRadius - cam.radius) * (diving ? 0.05 : 0.03);
  cam.elev += (cam.targetElev - cam.elev) * (diving ? 0.05 : 0.02);
  if (!reducedMotion) cam.az += dt * 0.035;
  const az = cam.az + pointer.x * 0.22;
  const el = THREE.MathUtils.clamp(cam.elev + pointer.y * 0.06, 0.08, 1.2);
  camera.position.set(
    target.x + cam.radius * Math.cos(el) * Math.sin(az),
    target.y + cam.radius * Math.sin(el),
    target.z + cam.radius * Math.cos(el) * Math.cos(az)
  );
  camera.lookAt(target);

  // Cursor
  shared.uMouseActive.value += ((pointer.active ? 1 : 0) - shared.uMouseActive.value) * 0.08;
  scanner.visible = shared.uMouseActive.value > 0.02;
  scanner.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
  scanner.userData.ring2.rotation.z = t * 0.8;
  scanner.children.forEach((m) => (m.material.opacity = m.userData.base * shared.uMouseActive.value));

  // Pulso automático ocasional sobre una torre
  if (t - lastWave > 4.5 && t > 3) {
    const tw = towers[(rand() * towers.length) | 0];
    if (tw) emitWave(tw.x, tw.z, 0.7);
    lastWave = t;
  }

  // Aristas y arcos aparecen tras la construcción
  edgeLines.material.opacity = THREE.MathUtils.smoothstep(t, 1.5, 4) * 0.13;
  arcLines.material.opacity = THREE.MathUtils.smoothstep(t, 3, 5) * 0.08;

  // Flujos de datos
  const tmp = new THREE.Vector3();
  arcs.forEach((a, i) => {
    const head = (t * a.speed + a.offset) % 1;
    for (let k = 0; k < TRAIL; k++) {
      const u = head - k * 0.012;
      const idx = i * TRAIL + k;
      if (u < 0) {
        arcFade[idx] = 0;
        continue;
      }
      a.curve.getPoint(u, tmp);
      tmp.toArray(arcPos, idx * 3);
      arcFade[idx] = 1 - k / TRAIL;
    }
  });
  arcGeo.attributes.position.needsUpdate = true;
  arcGeo.attributes.aFade.needsUpdate = true;

  // Constelación
  let n = 0;
  for (let i = 0; i < STARS; i++) {
    const s = stars[i];
    s.p.add(s.v);
    if (Math.abs(s.p.x) > 90) s.v.x *= -1;
    if (s.p.y < 8 || s.p.y > 66) s.v.y *= -1;
    if (Math.abs(s.p.z) > 90) s.v.z *= -1;
    s.p.toArray(starPos, i * 3);
  }
  for (let i = 0; i < STARS && n < MAX_LINKS; i++) {
    for (let j = i + 1; j < STARS && n < MAX_LINKS; j++) {
      const d = stars[i].p.distanceTo(stars[j].p);
      if (d < LINK) {
        const a = (1 - d / LINK) * 0.35;
        stars[i].p.toArray(linkPos, n * 6);
        stars[j].p.toArray(linkPos, n * 6 + 3);
        for (let k = 0; k < 3; k++) {
          linkCol[n * 6 + k] = stars[i].c.toArray()[k] * a;
          linkCol[n * 6 + 3 + k] = stars[j].c.toArray()[k] * a;
        }
        n++;
      }
    }
  }
  linkGeo.setDrawRange(0, n * 2);
  linkGeo.attributes.position.needsUpdate = true;
  linkGeo.attributes.color.needsUpdate = true;
  starGeo.attributes.position.needsUpdate = true;

  composer.render();
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

/* --------------------------------------------------------------------------
   Transición al visor: "zambullida" en la ciudad
   -------------------------------------------------------------------------- */
function diveTo(href, e) {
  if (e && (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1)) return;
  e?.preventDefault();
  if (diving) return;
  diving = true;
  cam.targetRadius = 22;
  cam.targetElev = 0.18;
  emitWave(0, 0, 1.6);
  const fl = $("#flash");
  if (e?.clientX) {
    fl.style.setProperty("--fx", `${e.clientX}px`);
    fl.style.setProperty("--fy", `${e.clientY}px`);
  }
  setTimeout(() => fl.classList.add("on"), 350);
  setTimeout(() => (location.href = href), reducedMotion ? 50 : 1250);
}
$("#cta").addEventListener("click", (e) => diveTo($("#cta").href, e));
$("#city-go").addEventListener("click", (e) => diveTo($("#city-go").href, e));
addEventListener("pageshow", (e) => {
  // al volver con el botón "atrás" se restaura la escena
  if (e.persisted) {
    diving = false;
    cam.targetRadius = 140;
    cam.targetElev = 0.3;
    $("#flash").classList.remove("on");
  }
});

fx.wave = emitWave;
fx.pulse = () => {
  const b = buildings[(rand() * buildings.length) | 0];
  emitWave(b.x, b.z, 0.45);
};
fx.ready = true;
return { camera, cam, scene, shared, renderer, bloom, composer };
})().catch((err) => {
  console.warn("Escena 3D no disponible; la portada sigue sin ella.", err);
  document.body.classList.add("no-webgl");
  return null;
});


/* --------------------------------------------------------------------------
   Catálogo de ciudades en vivo (servicio 3D Tiles del IGN)
   Las ciudades se "incorporan" una a una al leer el tileset raíz y el servicio
   se vuelve a consultar periódicamente para detectar altas y bajas.
   -------------------------------------------------------------------------- */
function ecefToGeodetic(x, y, z) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const b = a * (1 - f);
  const ep2 = (a * a - b * b) / (b * b);
  const p = Math.hypot(x, y);
  const th = Math.atan2(z * a, p * b);
  const lat = Math.atan2(z + ep2 * b * Math.sin(th) ** 3, p - e2 * a * Math.cos(th) ** 3);
  return { lon: (Math.atan2(y, x) * 180) / Math.PI, lat: (lat * 180) / Math.PI };
}

const REGIONS = { AND: "Andalucía", EXT: "Extremadura", MUR: "Región de Murcia", CAT: "Cataluña", MAD: "Comunidad de Madrid", VAL: "Comunitat Valenciana", GAL: "Galicia", CYL: "Castilla y León", CLM: "Castilla-La Mancha", ARA: "Aragón", AST: "Asturias", CANT: "Cantabria", PV: "País Vasco", NAV: "Navarra", RIO: "La Rioja", BAL: "Illes Balears", CAN: "Canarias" };
const POLL_MS = 120000;
const SEEN_KEY = "pnoa3d.seenCities";

let conf = null;
async function fetchCatalog() {
  conf ??= await fetch("js/conf.json", { cache: "no-cache" }).then((r) => r.json());
  const names = conf.catalog?.names ?? {};
  // no-cache: el navegador revalida con ETag (304 si no ha cambiado)
  const res = await fetch(conf.service.rootTileset, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const lastModified = res.headers.get("last-modified");
  const root = await res.json();
  const out = [];
  const visit = (node) => {
    const uri = node.content?.uri ?? node.content?.url;
    if (uri && /\.json(\?|$)/i.test(uri)) {
      const url = new URL(uri, conf.service.rootTileset).href;
      const id = url.split("/").filter(Boolean).at(-2);
      const m = /^([A-Z]+)_(\d{4})_(\d{5})_(.+)$/.exec(id);
      const box = node.boundingVolume?.box;
      out.push({
        id,
        name: names[id] ?? (m ? `${m[4]} (INE ${m[3]})` : id),
        region: m ? REGIONS[m[1]] ?? m[1] : "Otras",
        year: m?.[2],
        ine: m?.[3],
        province: m?.[3]?.slice(0, 2),
        geo: box ? ecefToGeodetic(box[0], box[1], box[2]) : null
      });
      return;
    }
    (node.children ?? []).forEach(visit);
  };
  visit(root.root);
  return { cities: out, lastModified: lastModified ? new Date(lastModified) : null };
}

const fmtCoord = (v, pos, neg) => `${Math.abs(v).toFixed(3)}° ${v >= 0 ? pos : neg}`;
const fmtTime = (d) => d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmtDate = (d) => d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const byName = (a, b) => a.region.localeCompare(b.region, "es") || a.name.localeCompare(b.name, "es");

/* Estado vivo */
const live = new Map(); // id -> ciudad incorporada
let lastModified = null;
let previouslySeen = null;
try {
  previouslySeen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null");
} catch {}
const isNew = (c) => Array.isArray(previouslySeen) && !previouslySeen.includes(c.id);

function setStat(sel, value) {
  const el = $(sel);
  const v = String(value);
  if (el.textContent === v) return;
  el.textContent = v;
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
}

function refreshStats() {
  const all = [...live.values()];
  setStat("#st-cities", all.length);
  setStat("#st-regions", new Set(all.map((c) => c.region)).size);
  setStat("#st-provinces", new Set(all.map((c) => c.province).filter(Boolean)).size);
  const years = all.map((c) => c.year).filter(Boolean).sort();
  if (years.length) {
    setStat("#st-year", years.at(-1));
  }
  $("#sel-count").textContent = `${all.length} disponibles`;
}

function feed(tag, cls, city, meta) {
  const t = $("#feed-tag");
  t.textContent = tag;
  t.className = `feed-tag ${cls ?? ""}`;
  for (const [sel, text] of [["#feed-city", city], ["#feed-meta", meta]]) {
    const el = $(sel);
    el.textContent = text;
    el.classList.remove("in");
    void el.offsetWidth;
    el.classList.add("in");
  }
}

/* Cada ciudad incorporada "enciende" un edificio de la escena */
function pulseCity() {
  fx.pulse();
}

async function incorporate(c, tag = "Incorporando", cls = "") {
  live.set(c.id, c);
  refreshStats();
  const where = c.geo ? ` · ${fmtCoord(c.geo.lat, "N", "S")} ${fmtCoord(c.geo.lon, "E", "O")}` : "";
  feed(isNew(c) ? "Nueva" : tag, isNew(c) ? "new" : cls, c.name, `${c.region}${where}`);
  pulseCity();
}

function syncedFeed() {
  const n = live.size;
  const fresh = [...live.values()].filter(isNew).length;
  feed(
    "Sincronizado",
    "done",
    `${n} ciudades activas`,
    [fresh ? `${fresh} nueva${fresh > 1 ? "s" : ""} desde tu última visita` : null, lastModified ? `catálogo actualizado el ${fmtDate(lastModified)}` : null]
      .filter(Boolean)
      .join(" · ")
  );
  $("#live-sync").textContent = `Comprobado ${fmtTime(new Date())}`;
}

async function syncCatalog(first) {
  const data = await fetchCatalog();
  lastModified = data.lastModified ?? lastModified;
  const incoming = data.cities.sort(byName);
  const ids = new Set(incoming.map((c) => c.id));
  const added = incoming.filter((c) => !live.has(c.id));
  const removed = [...live.keys()].filter((id) => !ids.has(id));

  for (const id of removed) {
    const c = live.get(id);
    live.delete(id);
    refreshStats();
    feed("Retirada", "", c.name, c.region);
    await sleep(900);
  }
  // en la carga inicial se incorporan en orden aleatorio, con ritmo
  const order = first ? [...added].sort(() => rand() - 0.5) : added;
  const gap = first ? Math.max(70, Math.min(180, 4200 / Math.max(order.length, 1))) : 1100;
  for (const c of order) {
    await incorporate(c, first ? "Incorporando" : "Nueva", first ? "" : "new");
    await sleep(reducedMotion ? 0 : gap);
  }
  if (added.length || removed.length) buildSelector();
  syncedFeed();
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...live.keys()]));
  } catch {}
}

/* --------------------------------------------------------------------------
   Modo selectivo: botón desplegable con buscador
   -------------------------------------------------------------------------- */
const selToggle = $("#sel-toggle");
const selPanel = $("#sel-panel");
const selSearch = $("#sel-search");
const selList = $("#sel-list");
const selGo = $("#city-go");
let selected = null;

function choose(c) {
  selected = c;
  $("#sel-current").textContent = c.name;
  selGo.href = `arcgis_scene.html?ciudades=${encodeURIComponent(c.id)}`;
  selGo.title = `Abrir solo ${c.name}`;
  selGo.removeAttribute("aria-disabled");
  selList.querySelectorAll(".sel-item").forEach((li) => li.setAttribute("aria-selected", li.dataset.id === c.id));
}

function buildSelector() {
  const cities = [...live.values()].sort(byName);
  const q = selSearch.value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const shown = cities.filter((c) => !q || norm(`${c.name} ${c.region} ${c.ine} ${c.id}`).includes(q));
  selList.innerHTML = "";
  let region = null;
  for (const c of shown) {
    if (c.region !== region) {
      region = c.region;
      const g = document.createElement("li");
      g.className = "sel-group";
      g.textContent = region;
      g.setAttribute("role", "presentation");
      selList.append(g);
    }
    const li = document.createElement("li");
    li.className = "sel-item";
    li.dataset.id = c.id;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", selected?.id === c.id);
    li.tabIndex = -1;
    li.innerHTML = `<span></span><small>${isNew(c) ? "NUEVA · " : ""}INE ${c.ine ?? "—"}</small>`;
    li.firstChild.textContent = c.name;
    li.addEventListener("click", () => {
      choose(c);
      togglePanel(false);
    });
    selList.append(li);
  }
  if (!shown.length) selList.innerHTML = `<li class="sel-empty">Ninguna ciudad coincide</li>`;
  if (!selected && cities.length) choose(cities.find((c) => c.ine === "41091") ?? cities[0]);
  selToggle.disabled = !cities.length;
}

function togglePanel(open = selPanel.hidden) {
  selPanel.hidden = !open;
  selToggle.setAttribute("aria-expanded", open);
  if (open) {
    selSearch.value = "";
    buildSelector();
    selSearch.focus();
    selList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "center" });
  }
}

selToggle.addEventListener("click", () => togglePanel());
selSearch.addEventListener("input", buildSelector);
selSearch.addEventListener("keydown", (e) => {
  const items = [...selList.querySelectorAll(".sel-item")];
  let i = items.findIndex((li) => li.classList.contains("focus"));
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    items[i]?.classList.remove("focus");
    i = e.key === "ArrowDown" ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0);
    items[i]?.classList.add("focus");
    items[i]?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    e.preventDefault();
    (items[i] ?? (items.length === 1 ? items[0] : null))?.click();
  }
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !selPanel.hidden) {
    togglePanel(false);
    selToggle.focus();
  }
});
addEventListener("pointerdown", (e) => {
  if (!selPanel.hidden && !$("#selective").contains(e.target)) togglePanel(false);
});

/* --------------------------------------------------------------------------
   Arranque
   -------------------------------------------------------------------------- */
selGo.setAttribute("aria-disabled", "true");
fetch("js/conf.json", { cache: "no-cache" })
  .then((r) => r.json())
  .then((c) => {
    conf = c;
    if (c.service.pnoaUrl) $("#nav-service").href = c.service.pnoaUrl;
  })
  .catch(() => {});

setTimeout(async () => {
  try {
    await syncCatalog(true);
  } catch (err) {
    console.error(err);
    feed("Sin conexión", "", "Servicio no disponible", String(err.message ?? err));
    $("#sel-current").textContent = "No disponible";
    $("#live-sync").textContent = "Reintentando…";
  }
  setInterval(async () => {
    if (document.hidden) return;
    $("#live-sync").textContent = "Comprobando…";
    try {
      await syncCatalog(false);
    } catch (err) {
      console.warn("Servicio 3D Tiles no disponible", err);
      $("#live-sync").textContent = `Sin respuesta ${fmtTime(new Date())}`;
    }
  }, POLL_MS);
}, reducedMotion ? 0 : 1300);

// Depuración desde la consola
scene3d.then((sc) => (globalThis.pnoaWelcome = { ...sc, live, syncCatalog }));

// Año en curso en el copyright
document.querySelectorAll("[data-year]").forEach((e) => (e.textContent = new Date().getFullYear()));
