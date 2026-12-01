import * as T from 'three';

// Watertight rock cave, monumental cursed portals, mine shoring, torches,
// candles, minecarts, bones and stalking cave eyes along the Vanishing Road.
const TAU = Math.PI * 2;

function archHeight(lat, half, height) {
  const t = Math.min(1, Math.abs(lat) / half);
  return height * Math.sqrt(Math.max(0, 1 - t * t));
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,226,170,1)');
  g.addColorStop(.28, 'rgba(255,168,74,.62)');
  g.addColorStop(.62, 'rgba(255,112,36,.2)');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function flameTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 96;
  const c = canvas.getContext('2d');
  const body = c.createRadialGradient(32, 60, 2, 32, 56, 42);
  body.addColorStop(0, 'rgba(255,255,232,1)');
  body.addColorStop(.22, 'rgba(255,232,142,1)');
  body.addColorStop(.52, 'rgba(255,150,40,.86)');
  body.addColorStop(.78, 'rgba(230,70,10,.34)');
  body.addColorStop(1, 'rgba(120,20,0,0)');
  c.fillStyle = body;
  c.beginPath();
  c.moveTo(32, 3);
  c.bezierCurveTo(47, 30, 59, 52, 50, 73);
  c.bezierCurveTo(44, 89, 20, 89, 14, 73);
  c.bezierCurveTo(5, 52, 17, 30, 32, 3);
  c.fill();
  const core = c.createRadialGradient(32, 62, 1, 32, 62, 18);
  core.addColorStop(0, 'rgba(255,255,244,1)');
  core.addColorStop(.6, 'rgba(255,224,130,.9)');
  core.addColorStop(1, 'rgba(255,160,40,0)');
  c.fillStyle = core;
  c.beginPath();
  c.ellipse(32, 62, 12, 18, 0, 0, TAU);
  c.fill();
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function rockTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    const u = smooth(xf), v = smooth(yf);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let value = 0, amplitude = .5, frequency = 3;
      for (let octave = 0; octave < 5; octave += 1) {
        value += amplitude * noise((x * frequency) / size, (y * frequency) / size);
        amplitude *= .5;
        frequency *= 2;
      }
      value += .11 * Math.sin(y * .13 + noise(x * .02, y * .02) * 8);
      const crack = noise((x * .045) + 11.3, (y * .09) + 4.7);
      if (crack > .72) value *= .48;
      const shade = Math.max(0, Math.min(255, Math.round(value * 255)));
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = shade;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function runeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 128, 512);
  c.strokeStyle = 'rgba(72,226,204,0.92)';
  c.shadowColor = 'rgba(72,226,204,0.95)';
  c.shadowBlur = 10;
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // Vertical occult boundary lines + carved geometric sigils.
  c.beginPath();
  c.moveTo(22, 16); c.lineTo(22, 496);
  c.moveTo(106, 16); c.lineTo(106, 496);
  c.stroke();
  for (let row = 0; row < 6; row += 1) {
    const cy = 52 + row * 82;
    c.beginPath();
    c.moveTo(64, cy - 26);
    c.lineTo(42, cy);
    c.lineTo(64, cy + 26);
    c.lineTo(86, cy);
    c.closePath();
    c.moveTo(64, cy - 32);
    c.lineTo(64, cy + 32);
    if (row % 2 === 0) {
      c.moveTo(36, cy - 14); c.lineTo(92, cy + 14);
    } else {
      c.moveTo(36, cy + 14); c.lineTo(92, cy - 14);
      c.moveTo(46, cy); c.lineTo(82, cy);
    }
    c.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function portalBannerTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const c = canvas.getContext('2d');
  c.fillStyle = '#181412';
  c.fillRect(0, 0, 512, 96);
  c.strokeStyle = '#6f5c43';
  c.lineWidth = 5;
  c.strokeRect(5, 5, 502, 86);
  c.fillStyle = '#cab798';
  c.font = 'bold 34px Georgia';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 256, 48, 470);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function innerCurveConstraint(road, s) {
  let signedCurv = road.frameAt(s, {}).curvature || 0;
  let maxAbs = Math.abs(signedCurv);
  const fC = road.frameAt(s, {});
  for (let d = -6; d <= 6; d += 3) {
    const f0 = road.frameAt(s + d - 2, {});
    const f1 = road.frameAt(s + d + 2, {});
    const inst = ((f1.tx - f0.tx) * fC.rx + (f1.tz - f0.tz) * fC.rz) / 4;
    if (Math.abs(inst) > maxAbs) {
      maxAbs = Math.abs(inst);
      signedCurv = inst;
    }
  }
  return {
    curveSign: Math.sign(signedCurv),
    maxIn: maxAbs > 0.01 ? Math.max(5.85, 0.64 / maxAbs) : 99,
  };
}

// Continuous stone cave floor apron extending beneath the road shoulders out
// past the widest wall displacement so no void/sky gap can ever appear.
function sweepFloor(world) {
  const cave = world.cave, road = world.roads[cave.roadId];
  const rings = 320;
  const start = cave.s0 - 0.4, length = cave.s1 - cave.s0 + 0.8;
  const cols = [-16.5, -12.0, -8.2, -6.5, -4.1, 4.1, 6.5, 8.2, 12.0, 16.5];
  const positions = [], colors = [], uvs = [], indices = [];
  const colour = new T.Color();
  for (let i = 0; i <= rings; i += 1) {
    const s = start + (length * i) / rings;
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    for (let k = 0; k < cols.length; k += 1) {
      let lat = cols[k];
      if (curveSign !== 0 && Math.sign(lat) === curveSign && Math.abs(lat) > maxIn) lat = curveSign * maxIn;
      const outer = Math.max(0, Math.abs(lat) - 7.1);
      const lift = outer > 0 ? 0.08 * Math.min(3.5, outer) + 0.14 * Math.sin(s * 0.27 + lat * 0.8) : 0;
      const y = f.y - 0.36 + lift;
      positions.push(f.x + lat * f.rx, y, f.z + lat * f.rz);
      const n = 0.5 + 0.5 * Math.sin(s * 0.23 + lat * 1.1);
      const shade = 0.11 + 0.085 * n;
      colour.setRGB(shade * 0.95, shade * 0.98, shade * 1.04);
      colors.push(colour.r, colour.g, colour.b);
      uvs.push(s / 6, lat / 6);
    }
  }
  const stride = cols.length;
  for (let i = 0; i < rings; i += 1) {
    for (let k = 0; k < stride - 1; k += 1) {
      // Skip the road centre strip (k === 4 connects -4.1 to +4.1) so asphalt never z-fights.
      if (k === 4) continue;
      const a = i * stride + k, b = a + stride, c = a + 1, d = b + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function sweepShell(world, random) {
  const cave = world.cave, road = world.roads[cave.roadId];
  const ring = 45;
  const length = cave.s1 - cave.s0 - 0.9;
  const rings = 410;
  const steps = new Float32Array(rings);
  let total = 0;
  for (let i = 0; i < rings; i += 1) { steps[i] = .78 + random() * .44; total += steps[i]; }
  let travelled = 0;
  const positions = [], colors = [], uvs = [], indices = [];
  const colour = new T.Color();
  for (let i = 0; i < rings; i += 1) {
    const s = cave.s0 + 0.45 + (length * travelled) / total;
    travelled += steps[i];
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    // Slow swells form wider vaulted caverns without shrinking the road clearance.
    const chamber = 1 + .16 * Math.max(0, Math.sin(s * .019 + .7)) + .08 * Math.sin(s * .047 + 2.1);
    for (let j = 0; j < ring; j += 1) {
      const a = Math.PI * (1 - j / (ring - 1));
      const sinA = Math.sin(a);
      const wobble = 1
        + .095 * Math.sin(s * .083 + a * 2.7)
        + .068 * Math.sin(s * .211 - a * 5.1)
        + .042 * Math.sin(s * .517 + a * 8.3)
        + .025 * Math.sin(s * 1.19 - a * 12.7);
      // Enforce strict minimum lower-wall clearance (>= 9.2 m) so rock never clips the guardrail.
      let rx = Math.max(cave.shellHalf * 0.94, (cave.shellHalf + 0.45) * wobble * chamber);
      const ry = (cave.shellHeight + 0.45) * chamber
        * (0.94 + .085 * Math.sin(s * .061 + a * 2.3) + .045 * Math.sin(s * .291 - a * 4.9) + .022 * Math.sin(s * 1.03 + a * 9.3));
      let lat = Math.cos(a) * rx;
      let clamped = false;
      if (curveSign !== 0 && Math.sign(lat) === curveSign && maxIn < cave.shellHalf * 1.15) {
        // Never pull rock inside the 5.85 m guardrail (+0.25 m margin); arch rows (small |lat|) are left alone.
        const full = Math.abs(lat);
        lat *= maxIn / (cave.shellHalf * 1.15);
        if (Math.abs(lat) < Math.min(full, 6.1)) lat = curveSign * Math.min(full, 6.1);
        clamped = true;
      }
      let y = sinA * ry;
      if (j === 0 || j === ring - 1) {
        if (!clamped) lat *= 1.03;
        y = -1.6;
      }
      positions.push(f.x + lat * f.rx, f.y + y, f.z + lat * f.rz);
      const n = .5 + .5 * Math.sin(s * .17 + a * 4.3 + f.x * .011);
      const m = .5 + .5 * Math.sin(s * .41 - a * 7.9 + f.z * .017);
      const grain = .5 + .5 * Math.sin(s * 2.7 + a * 23 + f.x * .061);
      const damp = .5 + .5 * Math.sin(y * .85 + s * .07);
      const base = .095 + .085 * n + .055 * m * (.6 + .4 * damp) + .035 * grain;
      colour.setRGB(base * .94, base * .98, base * 1.04);
      if (n > .88) colour.multiplyScalar(1.28);
      colors.push(colour.r, colour.g, colour.b);
      uvs.push(s / 8, a * 3);
    }
  }
  for (let i = 0; i < rings - 1; i += 1) {
    for (let j = 0; j < ring - 1; j += 1) {
      const a = i * ring + j, b = a + ring, c = a + 1, d = b + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Sculpted cliff headwall & overhanging mountain brow that embeds deep into
// the hillside flanks (-3.5 m outside to +25 m inside), completely sealing the
// terrain cutout around the portal archway.
function portalHeadwall(world, random, s, outward) {
  const cave = world.cave, road = world.roads[cave.roadId];
  const f = road.frameAt(s, {});
  const half = 32, cols = 52, rows = 14;
  const positions = [], colors = [], uvs = [], indices = [];
  const colour = new T.Color();
  const mouthHalf = cave.shellHalf * 0.94;
  const mouthHeight = cave.shellHeight * 0.96;
  const mouthArch = (lat) => {
    const t = Math.min(1, Math.abs(lat) / mouthHalf);
    const jag = 1 + 0.03 * Math.sin(lat * 2.1 + 0.8) + 0.02 * Math.sin(lat * 4.7 - 0.5);
    return mouthHeight * Math.sqrt(Math.max(0, 1 - t * t)) * jag;
  };
  for (let j = 0; j <= cols; j += 1) {
    const lat = -half + (2 * half * j) / cols;
    const absLat = Math.abs(lat);
    const x = f.x + lat * f.rx, z = f.z + lat * f.rz;
    const wingTaper = Math.max(0, Math.min(1, (absLat - 13) / (half - 13)));
    // Smooth springline transition extending deep under road shoulders so terrain cuts seal completely.
    const edgeBlend = Math.min(1, Math.max(0, (absLat - mouthHalf * 0.92) / 2.4));
    const bottom = f.y + (1 - edgeBlend) * mouthArch(Math.min(absLat, mouthHalf)) - edgeBlend * 5.2;
    for (let i = 0; i <= rows; i += 1) {
      const t = i / rows;
      // Sweep strictly behind the stone portal collar (+1.05 m -> +18 m), tapering under mountain skin.
      const crag = 0.9 * Math.sin(lat * 0.34 + t * 4.1) + 0.5 * Math.sin(lat * 0.91 - t * 7.3 + 1.2);
      const sweepBack = 1.05 + Math.pow(t, 1.15) * 16.5;
      const along = -outward * (sweepBack + crag * (0.15 + 0.85 * t));
      const px = x + along * f.tx;
      const pz = z + along * f.tz;
      const surfY = cave.surface(px, pz);
      const localTop = Math.min(f.y + mouthHeight + 11.0, surfY + 0.8) - wingTaper * 3.8 - Math.pow(t, 3.0) * 2.2;
      const top = Math.max(bottom + 0.6, localTop);
      const y = bottom + (top - bottom) * t + (i > 0 && i < rows ? (random() - 0.5) * 0.38 : 0);
      positions.push(px, y, pz);
      const n = 0.5 + 0.5 * Math.sin(lat * 1.4 + y * 0.7 + x * 0.015);
      const m = 0.5 + 0.5 * Math.sin(lat * 0.47 - y * 0.29 + 2.3);
      const base = 0.042 + 0.052 * n + 0.026 * m;
      colour.setRGB(base * 0.98, base * 0.96, base * 0.92);
      colors.push(colour.r, colour.g, colour.b);
      uvs.push((lat + half) / 8, (y - f.y) / 8);
    }
  }
  for (let j = 0; j < cols; j += 1) {
    for (let i = 0; i < rows; i += 1) {
      const a = j * (rows + 1) + i, b = (j + 1) * (rows + 1) + i, c = a + 1, d = b + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Arched mist-curtain geometry sitting cleanly inside the stone gateway throat.
function portalVeilGeometry(rx, ry) {
  const segs = 32;
  const positions = [0, ry * 0.46, 0];
  const uvs = [0.5, 0.46];
  const indices = [];
  for (let i = 0; i <= segs; i += 1) {
    const a = Math.PI * (i / segs);
    const px = Math.cos(a) * rx;
    const py = Math.sin(a) * ry;
    positions.push(px, py, 0);
    uvs.push(0.5 + Math.cos(a) * 0.5, Math.sin(a));
  }
  // Base corners down to road edge so the perimeter closes smoothly.
  positions.push(-rx, -0.4, 0, rx, -0.4, 0);
  uvs.push(0, 0, 1, 0);
  for (let i = 1; i <= segs; i += 1) {
    indices.push(0, i, i + 1);
  }
  indices.push(0, segs + 1, segs + 2, 0, segs + 2, segs + 3, 0, segs + 3, 1);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function buildHollowCave(world, random) {
  const cave = world.cave;
  if (!cave) return null;
  const road = world.roads[cave.roadId];
  const group = new T.Group();
  group.name = 'Hollow Vein cave';

  const rockMap = rockTexture();
  const rock = new T.MeshStandardMaterial({
    vertexColors: true, roughness: .94, metalness: .04,
    bumpMap: rockMap, bumpScale: .22, flatShading: true, side: T.DoubleSide,
  });
  const darkRock = new T.MeshStandardMaterial({ color: 0x44484b, roughness: .94, metalness: .04, flatShading: true });
  const portalStone = new T.MeshStandardMaterial({ color: 0x45484c, roughness: .88, metalness: .08, bumpMap: rockMap, bumpScale: .16, flatShading: true });
  const slateMat = new T.MeshStandardMaterial({ color: 0x26292e, roughness: .78, metalness: .16, bumpMap: rockMap, bumpScale: .1 });
  const wood = new T.MeshStandardMaterial({ color: 0x4e3928, roughness: .92 });
  const rustedIron = new T.MeshStandardMaterial({ color: 0x332d2c, roughness: .65, metalness: .65 });
  const waxMat = new T.MeshStandardMaterial({ color: 0xd9cfb2, roughness: .8 });
  const eyeMat = new T.MeshBasicMaterial({ color: 0xff5a36 });
  const runeMap = runeTexture();
  const runeMat = new T.MeshBasicMaterial({
    map: runeMap, color: 0x55e2d0, transparent: true, opacity: .62,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
  });
  const bannerMap = portalBannerTexture('SIGNAL TUNNEL · HOLLOW MAW');
  const bannerMat = new T.MeshStandardMaterial({ map: bannerMap, roughness: .85, metalness: .1 });

  const flameMap = flameTexture();
  const flameMaterial = new T.PointsMaterial({
    map: flameMap, color: 0xffb464, size: 1.35, transparent: true, opacity: .94,
    blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const emberMaterial = new T.PointsMaterial({
    map: flameMap, color: 0xff6e24, size: .42, transparent: true, opacity: .75,
    blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const glowMap = glowTexture();
  const spillMaterial = new T.MeshBasicMaterial({
    map: glowMap, color: 0xff9442, transparent: true, opacity: .48,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
  });
  const runeGlowMaterial = new T.MeshBasicMaterial({
    map: glowMap, color: 0x3adcc8, transparent: true, opacity: .20,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
  });

  // Swirling spectral mist curtain for the two portal mouths.
  const portalTime = { value: 0 };
  const portalProx = { value: 0 };
  const veilMaterial = new T.ShaderMaterial({
    uniforms: { uTime: portalTime, uProximity: portalProx },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uProximity;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        return 0.55 * noise(p) + 0.30 * noise(p * 2.13 + vec2(3.1, 1.7)) + 0.15 * noise(p * 4.41 - vec2(2.4, 5.2));
      }
      void main() {
        vec2 c = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        float r = length(vec2(c.x, max(0.0, c.y)));
        float angle = atan(c.y, c.x);
        float swirl = fbm(vec2(angle * 2.4 + uTime * 0.45, r * 3.8 - uTime * 0.65));
        float wisps = fbm(c * 4.2 + vec2(-uTime * 0.25, uTime * 0.42));
        float rim = smoothstep(0.58, 0.82, r) * (1.0 - smoothstep(0.84, 0.94, r));
        float bottomFade = smoothstep(0.08, 0.36, vUv.y);
        float centerVeil = (1.0 - smoothstep(0.0, 0.72, r)) * 0.025;
        float shimmer = swirl * 0.65 + wisps * 0.35;
        float alpha = clamp((rim * 0.28 + centerVeil) * bottomFade * (0.45 + 0.75 * shimmer) * (1.0 + 0.22 * uProximity), 0.0, 0.17);
        vec3 col = mix(vec3(0.03, 0.12, 0.20), vec3(0.14, 0.56, 0.52), smoothstep(0.38, 0.90, shimmer + rim * 0.3));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const objects = [];
  const add = (geometry, material) => {
    const mesh = new T.Mesh(geometry, material);
    group.add(mesh);
    objects.push(mesh);
    return mesh;
  };

  // Watertight cave interior shell & floor apron (fog disabled inside so sky fog never washes out darkness).
  const shellRock = rock.clone();
  shellRock.fog = false;
  shellRock.needsUpdate = true;
  add(sweepShell(world, random), shellRock);
  add(sweepFloor(world), shellRock);
  add(portalHeadwall(world, random, cave.s0, -1), rock);
  add(portalHeadwall(world, random, cave.s1, 1), rock);

  const dummy = new T.Object3D();
  const matrices = [];
  const push = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, order = 'XYZ') => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz, order);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  };
  const instance = (geometry, material, list) => {
    if (!list.length) return null;
    const mesh = new T.InstancedMesh(geometry, material, list.length);
    list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.computeBoundingSphere();
    group.add(mesh);
    objects.push(mesh);
    return mesh;
  };

  // Accumulators for instanced structural & horror parts across portals and interior.
  const stoneBlocks = [];
  const slateBlocks = [];
  const woodBeams = [];
  const ironParts = [];
  const waxCandles = [];
  const runeSlabs = [];
  const runeGlows = [];
  const brazierLights = [];
  const flameSpots = [];
  const emberSpots = [];
  const torchSpots = [];
  const spillMatrices = [];
  const wallSpillMatrices = [];
  const caveEyeSpots = [];
  const portalCenters = [];

  // Monumental gothic-mine sanctuary portals at BOTH cave mouths.
  for (const [s, outward] of [[cave.s0, -1], [cave.s1, 1]]) {
    const f = road.frameAt(s, {});
    const yaw = Math.atan2(-outward * f.tx, -outward * f.tz);
    const local = (lat, along, y) => ({
      x: f.x + lat * f.rx - outward * along * f.tx,
      y: f.y + y,
      z: f.z + lat * f.rz - outward * along * f.tz,
    });
    portalCenters.push({ x: f.x, y: f.y, z: f.z });

    // Flanking stepped stone monolith towers, dark slate collars, wing buttresses & iron braziers.
    for (const side of [-1, 1]) {
      const p1 = local(side * 10.6, 0.0, 4.6);
      push(p1.x, p1.y, p1.z, 2.7, 14.4, 3.4, 0, yaw, 0);
      stoneBlocks.push(matrices.pop());
      // Grounded stepped plinth base extending deep into hillside slopes (zero air gap).
      const pl = local(side * 10.7, -0.35, -1.6);
      push(pl.x, pl.y, pl.z, 3.6, 7.0, 4.5, 0, yaw, 0);
      stoneBlocks.push(matrices.pop());
      const collar = local(side * 10.6, -0.25, 2.15);
      push(collar.x, collar.y, collar.z, 3.6, 0.72, 4.5, 0, yaw, 0);
      slateBlocks.push(matrices.pop());
      const midBand = local(side * 10.6, 0.0, 6.2);
      push(midBand.x, midBand.y, midBand.z, 3.05, 0.36, 3.7, 0, yaw, 0);
      ironParts.push(matrices.pop());
      // Angled stone buttress wing wall keyed cleanly behind tower into hillside rock.
      const wing = local(side * 11.9, 1.1, -1.2);
      push(wing.x, wing.y, wing.z, 2.5, 8.8, 5.4, 0, yaw + outward * side * 0.24, 0);
      stoneBlocks.push(matrices.pop());
      // Corbelled cornice, slate cap, tapered monolith spire & finial spike.
      const cap = local(side * 10.6, 0.0, 12.15);
      push(cap.x, cap.y, cap.z, 3.35, 0.95, 4.1, 0, yaw, 0);
      slateBlocks.push(matrices.pop());
      const ob = local(side * 10.6, 0.0, 13.9);
      push(ob.x, ob.y, ob.z, 1.55, 2.7, 1.8, 0, yaw, 0);
      stoneBlocks.push(matrices.pop());
      const finial = local(side * 10.6, 0.0, 15.8);
      push(finial.x, finial.y, finial.z, 0.16, 1.4, 0.16, 0, yaw, 0);
      ironParts.push(matrices.pop());

      // Recessed carved rune stelae framed in dark basalt on BOTH inner jamb & front tower face.
      const jambYaw = Math.atan2(-side * f.rx, -side * f.rz);
      const frontYaw = Math.atan2(outward * f.tx, outward * f.tz);
      const jBack = local(side * 9.05, -0.35, 4.8);
      push(jBack.x, jBack.y, jBack.z, 1.45, 5.8, 0.22, 0, jambYaw, 0);
      slateBlocks.push(matrices.pop());
      const rPos = local(side * 8.91, -0.35, 4.8);
      push(rPos.x, rPos.y, rPos.z, 1.15, 5.2, 1.0, 0, jambYaw, 0);
      runeSlabs.push(matrices.pop());
      const rg = local(side * 8.85, -0.35, 4.8);
      push(rg.x, rg.y, rg.z, 2.5, 5.2, 1.0, 0, jambYaw, 0);
      runeGlows.push(matrices.pop());

      const fBack = local(side * 10.6, -1.78, 6.4);
      push(fBack.x, fBack.y, fBack.z, 1.72, 6.2, 0.24, 0, frontYaw, 0);
      slateBlocks.push(matrices.pop());
      const fRune = local(side * 10.6, -1.94, 6.4);
      push(fRune.x, fRune.y, fRune.z, 1.32, 5.6, 1.0, 0, frontYaw, 0);
      runeSlabs.push(matrices.pop());
      const fGlow = local(side * 10.6, -2.02, 6.4);
      push(fGlow.x, fGlow.y, fGlow.z, 2.6, 5.8, 1.0, 0, frontYaw, 0);
      runeGlows.push(matrices.pop());

      // Stepped octagonal-feel stone pedestal + roaring iron fire brazier clear outside guardrail.
      const pedBase = local(side * 8.95, -2.35, -0.4);
      push(pedBase.x, pedBase.y, pedBase.z, 1.9, 2.8, 1.9, 0, yaw, 0);
      slateBlocks.push(matrices.pop());
      const ped = local(side * 8.95, -2.35, 2.05);
      push(ped.x, ped.y, ped.z, 1.35, 2.3, 1.35, 0, yaw, 0);
      stoneBlocks.push(matrices.pop());
      const bowl = local(side * 8.95, -2.35, 3.45);
      push(bowl.x, bowl.y, bowl.z, 1.75, 0.62, 1.75, 0, yaw + Math.PI / 4, 0);
      ironParts.push(matrices.pop());
      const fire = local(side * 8.95, -2.35, 4.25);
      flameSpots.push({ x: fire.x, y: fire.y, z: fire.z, big: true });
      for (let e = 0; e < 4; e += 1) {
        emberSpots.push({ x: fire.x + (random() - 0.5) * 0.7, y: fire.y + 0.3 + random() * 1.1, z: fire.z + (random() - 0.5) * 0.7 });
      }
      const sp = local(side * 7.6, -2.35, 0.06);
      push(sp.x, sp.y, sp.z, 9.6, 1, 9.6, -Math.PI / 2, 0, 0);
      spillMatrices.push(matrices.pop());
      brazierLights.push({ x: fire.x, y: fire.y + 0.65, z: fire.z, strength: 1.9 });

      // Swaying wrought-iron cage lantern suspended from the arch shoulder.
      const arm = local(side * 7.4, -0.35, 9.4);
      push(arm.x, arm.y, arm.z, 1.8, 0.14, 0.14, 0, yaw, 0);
      ironParts.push(matrices.pop());
      const ch = local(side * 6.5, -0.35, 8.25);
      push(ch.x, ch.y, ch.z, 0.09, 2.2, 0.09, 0, yaw, 0);
      ironParts.push(matrices.pop());
      const cage = local(side * 6.5, -0.35, 6.85);
      push(cage.x, cage.y, cage.z, 0.54, 0.72, 0.54, 0, yaw, 0);
      ironParts.push(matrices.pop());
      const ln = local(side * 6.5, -0.35, 6.85);
      flameSpots.push({ x: ln.x, y: ln.y, z: ln.z, big: false });

      // Melted candle vigil shrine & skulls tucked beside each brazier base.
      for (let c = 0; c < 4; c += 1) {
        const cp = local(side * (7.5 + random() * 0.9), -2.9 + random() * 1.3, 0.12);
        const h = 0.22 + random() * 0.3;
        push(cp.x, f.y + h * 0.5, cp.z, 0.14, h, 0.14, 0, random() * TAU, 0);
        waxCandles.push(matrices.pop());
        flameSpots.push({ x: cp.x, y: f.y + h + 0.14, z: cp.z, big: false });
      }
    }

    // 17-stone tapered Gothic voussoir arch + outer hood molding + ornate keystone.
    const archBlocks = 17;
    for (let k = 0; k < archBlocks; k += 1) {
      const a = 0.10 + ((Math.PI - 0.20) * k) / (archBlocks - 1);
      const lat = Math.cos(a) * 9.5;
      const ay = Math.sin(a) * 11.7 + 0.7;
      const isKey = k === Math.floor(archBlocks / 2);
      const ap = local(lat, 0.08, ay);
      push(ap.x, ap.y, ap.z, isKey ? 2.1 : 1.95, isKey ? 2.25 : 1.85, isKey ? 3.5 : 3.2, 0, yaw, outward * (a - Math.PI / 2), 'YXZ');
      (isKey ? slateBlocks : k % 2 ? stoneBlocks : slateBlocks).push(matrices.pop());
      // Inner recessed dark stone soffit ribs framing the cave threshold.
      const hd = local(lat * 0.91, 0.48, ay * 0.96);
      push(hd.x, hd.y, hd.z, 1.45, 0.65, 2.2, 0, yaw, outward * (a - Math.PI / 2), 'YXZ');
      slateBlocks.push(matrices.pop());
    }
    // Iron portcullis spikes set well above high-clearance roof line.
    for (let sp = -5; sp <= 5; sp += 2) {
      const spike = local(sp * 1.15, 0.25, 10.65);
      push(spike.x, spike.y, spike.z, 0.13, 1.5, 0.13, 0, yaw, 0);
      ironParts.push(matrices.pop());
    }
    // Carved dark outer arch buttress corbels flanking the tower shoulders.
    for (const side of [-1, 1]) {
      const corb = local(side * 10.6, -0.1, 10.4);
      push(corb.x, corb.y, corb.z, 3.3, 0.65, 4.1, 0, yaw, 0);
      slateBlocks.push(matrices.pop());
    }

    // Hanging Signal Tunnel nameplate slung cleanly on wrought-iron chains beneath crown + warm lantern.
    for (const cSide of [-1, 1]) {
      const chain = local(cSide * 2.7, -1.25, 10.6);
      push(chain.x, chain.y, chain.z, 0.1, 2.1, 0.1, 0, yaw, 0);
      ironParts.push(matrices.pop());
    }
    const signPos = local(0, -1.25, 9.65);
    const signMesh = add(new T.BoxGeometry(6.8, 1.05, 0.18), bannerMat);
    signMesh.position.set(signPos.x, signPos.y, signPos.z);
    signMesh.rotation.y = yaw;
    const crownSpot = local(0, -2.2, 10.8);
    flameSpots.push({ x: crownSpot.x, y: crownSpot.y - 0.25, z: crownSpot.z, big: false });
    brazierLights.push({ x: crownSpot.x, y: crownSpot.y, z: crownSpot.z, strength: 1.65 });

    // Subtle swirling eldritch mist portal recessed inside the stone threshold.
    const veilPos = local(0, 0.6, 0);
    const veilMesh = add(portalVeilGeometry(8.6, 11.2), veilMaterial);
    veilMesh.position.set(veilPos.x, veilPos.y, veilPos.z);
    veilMesh.rotation.y = yaw;
    veilMesh.renderOrder = 4;
  }

  // Timber mine-shoring arch ribs & rusted chains along the 600 m bore.
  for (let s = cave.s0 + 38, idx = 0; s < cave.s1 - 38; s += 74, idx += 1) {
    const f = road.frameAt(s, {});
    const yaw = Math.atan2(f.tx, f.tz);
    for (const side of [-1, 1]) {
      if (Math.abs(f.curvature) > 0.045 && side === Math.sign(f.curvature)) continue;
      const lat = side * 8.55;
      const px = f.x + lat * f.rx, pz = f.z + lat * f.rz;
      push(px, f.y + 4.9, pz, 0.42, 9.8, 0.42, 0, yaw, side * 0.08, 'YXZ');
      woodBeams.push(matrices.pop());
      // Diagonal knee brace into ceiling crossbeam.
      const kx = f.x + side * 6.8 * f.rx, kz = f.z + side * 6.8 * f.rz;
      push(kx, f.y + 8.5, kz, 0.34, 4.2, 0.34, 0, yaw, -side * 0.72, 'YXZ');
      woodBeams.push(matrices.pop());
    }
    push(f.x, f.y + 9.8, f.z, 17.2, 0.48, 0.48, 0, yaw, 0);
    woodBeams.push(matrices.pop());
    if (idx % 2 === 0) {
      const cx = f.x + (idx % 4 === 0 ? -4.5 : 4.5) * f.rx;
      const cz = f.z + (idx % 4 === 0 ? -4.5 : 4.5) * f.rz;
      push(cx, f.y + 8.4, cz, 0.08, 2.8, 0.08, 0, yaw, 0);
      ironParts.push(matrices.pop());
    }
  }

  // Stalactites hanging from the vault & stalagmites outside the 7.7 m clearance line.
  const coneMatrices = [];
  for (let s = cave.s0 + 6; s < cave.s1 - 6; s += 4.8) {
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    let lat = (random() - .5) * 11.4;
    if (curveSign !== 0 && Math.sign(lat) === curveSign && Math.abs(lat) > maxIn - 0.6) {
      lat = -lat;
    }
    const ceiling = f.y + archHeight(lat, cave.shellHalf, cave.shellHeight) - .1;
    const length = .9 + random() * 3.1;
    const width = .28 + random() * .58;
    push(f.x + lat * f.rx, ceiling - length * .5 + .55, f.z + lat * f.rz, width, length, width, Math.PI, random() * TAU, 0);
    coneMatrices.push(matrices.pop());
  }
  for (let s = cave.s0 + 10; s < cave.s1 - 10; s += 7.5) {
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    let side = random() < .5 ? -1 : 1;
    if (curveSign !== 0 && side === curveSign && maxIn < 8.4) side = -side;
    const lat = side * (7.9 + random() * 1.9);
    const length = .45 + random() * 1.9;
    const width = .18 + random() * .38;
    push(f.x + lat * f.rx, f.y + length * .5 - .25, f.z + lat * f.rz, width, length, width, 0, random() * TAU, 0);
    coneMatrices.push(matrices.pop());
  }
  instance(new T.ConeGeometry(.5, 1, 6), darkRock, coneMatrices);

  // Fallen rock boulders outside the driving corridor (no lane or guardrail intrusion).
  const rockMatrices = [];
  for (const s of [cave.s0 - 3, cave.s1 + 3]) {
    const f = road.frameAt(s, {});
    for (let i = 0; i < 8; i += 1) {
      const side = i % 2 ? 1 : -1;
      const lat = side * (11.5 + random() * 5.0);
      const bx = f.x + lat * f.rx, bz = f.z + lat * f.rz;
      const gy = world.heightAt(bx, bz);
      const sz = 1.2 + random() * 2.0;
      const y = Math.min(f.y + 0.1, gy) + sz * 0.18;
      push(bx, y, bz, sz, sz * 0.72, sz,
        random() * TAU, random() * TAU, random() * TAU);
      rockMatrices.push(matrices.pop());
    }
  }
  for (let s = cave.s0 + 18; s < cave.s1 - 18; s += 21) {
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    let side = random() < .5 ? -1 : 1;
    if (curveSign !== 0 && side === curveSign && maxIn < 8.6) side = -side;
    const lat = side * (8.1 + random() * 1.8);
    const size = .75 + random() * 1.5;
    push(f.x + lat * f.rx, f.y + size * .22 - .25, f.z + lat * f.rz, size, size * .78, size,
      random() * TAU, random() * TAU, random() * TAU);
    rockMatrices.push(matrices.pop());
  }
  instance(new T.DodecahedronGeometry(.5), darkRock, rockMatrices);

  // Abandoned derailed minecarts & cave skeletons tucked against rock alcoves.
  const boneMat = new T.MeshStandardMaterial({ color: 0xcbc2aa, roughness: .93 });
  const skullMatrices = [], boneMatrices = [];
  for (let s = cave.s0 + 68, idx = 0; s < cave.s1 - 68; s += 118, idx += 1) {
    const f = road.frameAt(s, {});
    const side = idx % 2 ? -1 : 1;
    const yaw = Math.atan2(f.tx, f.tz) + (random() - .5) * .4;
    const lat = side * 8.45;
    const mx = f.x + lat * f.rx, mz = f.z + lat * f.rz;
    const tilt = side * (0.14 + random() * 0.14);
    push(mx, f.y + 0.55, mz, 1.25, 0.88, 2.0, 0, yaw, tilt, 'YXZ');
    ironParts.push(matrices.pop());
    for (const ax of [-0.62, 0.62]) {
      push(mx + ax * f.tx, f.y + 0.12, mz + ax * f.tz, 1.28, 0.28, 0.28, 0, yaw, 0);
      ironParts.push(matrices.pop());
    }
    // Candle & skeleton near each minecart.
    const cx = f.x + (lat - side * 0.85) * f.rx, cz = f.z + (lat - side * 0.85) * f.rz;
    push(cx, f.y + 0.02, cz, 0.14, 0.34, 0.14, 0, random() * TAU, 0);
    waxCandles.push(matrices.pop());
    flameSpots.push({ x: cx, y: f.y + 0.25, z: cz, big: false });
    push(cx, f.y - 0.15, cz, 2.6, 1, 2.6, -Math.PI / 2, 0, 0);
    spillMatrices.push(matrices.pop());

    const skx = f.x + side * 8.1 * f.rx + 1.8 * f.tx, skz = f.z + side * 8.1 * f.rz + 1.8 * f.tz;
    push(skx, f.y + 0.18, skz, 0.3, 0.34, 0.28, 0, yaw + 0.5, 0);
    skullMatrices.push(matrices.pop());
    push(skx + 0.3 * f.tx, f.y + 0.02, skz + 0.3 * f.tz, 0.45, 0.08, 0.22, 0, yaw, 0);
    boneMatrices.push(matrices.pop());
  }

  // Wooden wall fire torches alternating along the cavern walls (~26 torches + dense hairpin lighting).
  const addWallTorch = (f, side, wallDist = cave.shellHalf - 0.55) => {
    const inward = -side;
    const wx = f.x + side * wallDist * f.rx, wz = f.z + side * wallDist * f.rz;
    const yaw = Math.atan2(inward * f.rx, inward * f.rz);
    push(wx + inward * .5 * f.rx, f.y + 2.7, wz + inward * .5 * f.rz, .18, 1.35, .18, .52, yaw, 0, 'YXZ');
    ironParts.push(matrices.pop());
    push(wx + inward * 1.1 * f.rx, f.y + 3.25, wz + inward * 1.1 * f.rz, .14, .95, .14, .52, yaw, 0, 'YXZ');
    woodBeams.push(matrices.pop());
    const fx = wx + inward * 1.45 * f.rx, fz = wz + inward * 1.45 * f.rz;
    const fy = f.y + 3.65;
    push(fx - inward * 1.9 * f.rx, f.y - 0.18, fz - inward * 1.9 * f.rz, 7.6, 1, 7.6, -Math.PI / 2, 0, 0);
    spillMatrices.push(matrices.pop());
    push(wx + inward * .18 * f.rx, f.y + 2.8, wz + inward * .18 * f.rz, 5.6, 4.2, 1, 0, yaw, 0);
    wallSpillMatrices.push(matrices.pop());
    torchSpots.push({ x: fx, y: fy, z: fz });
    flameSpots.push({ x: fx, y: fy + 0.12, z: fz, big: true });
    for (let e = 0; e < 2; e += 1) {
      emberSpots.push({ x: fx + (random() - 0.5) * 0.35, y: fy + 0.25 + random() * 0.65, z: fz + (random() - 0.5) * 0.35 });
    }
  };
  for (let s = cave.s0 + 22, i = 0; s < cave.s1 - 20; s += 24, i += 1) {
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    let side = i % 2 ? 1 : -1;
    if (curveSign !== 0 && side === curveSign && maxIn < 8.5) side = -side;
    addWallTorch(f, side);
    if (s > 4062 && s < 4148 && maxIn > 6.8) {
      // Paired hairpin curve torches illuminate the tight bend arches & rock strata.
      addWallTorch(f, -side);
    }
  }

  // Roadside wax candle clusters along the cave floor shelves.
  for (let s = cave.s0 + 18, i = 0; s < cave.s1 - 18; s += 38, i += 1) {
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    let side = i % 2 ? -1 : 1;
    if (curveSign !== 0 && side === curveSign && maxIn < 8.2) side = -side;
    const baseLat = side * 7.75;
    for (let k = 0; k < 3; k += 1) {
      const cx = f.x + (baseLat + (random() - 0.5) * 0.55) * f.rx + (random() - 0.5) * 0.8 * f.tx;
      const cz = f.z + (baseLat + (random() - 0.5) * 0.55) * f.rz + (random() - 0.5) * 0.8 * f.tz;
      const h = 0.18 + random() * 0.24;
      push(cx, f.y - 0.22 + h * 0.5, cz, 0.12, h, 0.12, 0, random() * TAU, 0);
      waxCandles.push(matrices.pop());
      flameSpots.push({ x: cx, y: f.y - 0.22 + h + 0.11, z: cz, big: false });
      if (k === 0) {
        push(cx, f.y - 0.22, cz, 2.5, 1, 2.5, -Math.PI / 2, 0, 0);
        spillMatrices.push(matrices.pop());
      }
    }
  }

  // Stalking glowing cave eyes tucked in dark crevices that vanish when headlights hit them.
  for (let s = cave.s0 + 44, i = 0; s < cave.s1 - 44; s += 31, i += 1) {
    const f = road.frameAt(s, {});
    const { maxIn, curveSign } = innerCurveConstraint(road, s);
    let side = i % 2 ? 1 : -1;
    if (curveSign !== 0 && side === curveSign && maxIn < 8.6) side = -side;
    const lat = side * (8.55 + random() * 0.9);
    const ey = f.y + 1.45 + random() * 2.2;
    const ex = f.x + lat * f.rx, ez = f.z + lat * f.rz;
    caveEyeSpots.push({ x: ex, y: ey, z: ez, tx: f.tx, tz: f.tz, rx: f.rx, rz: f.rz });
  }

  instance(new T.BoxGeometry(1, 1, 1), portalStone, stoneBlocks);
  instance(new T.BoxGeometry(1, 1, 1), slateMat, slateBlocks);
  instance(new T.BoxGeometry(1, 1, 1), wood, woodBeams);
  instance(new T.BoxGeometry(1, 1, 1), rustedIron, ironParts);
  instance(new T.CylinderGeometry(.42, .56, 1, 8), waxMat, waxCandles);
  instance(new T.SphereGeometry(.5, 8, 6), boneMat, skullMatrices);
  instance(new T.BoxGeometry(1, 1, 1), boneMat, boneMatrices);
  instance(new T.PlaneGeometry(1, 1), runeMat, runeSlabs);
  instance(new T.PlaneGeometry(1, 1), runeGlowMaterial, runeGlows);

  const spillGeo = new T.PlaneGeometry(1, 1);
  const spills = instance(spillGeo, spillMaterial, spillMatrices);
  if (spills) spills.renderOrder = 2;
  const wallSpills = instance(spillGeo, spillMaterial, wallSpillMatrices);
  if (wallSpills) wallSpills.renderOrder = 2;

  const eyeGeo = new T.SphereGeometry(0.065, 6, 5);
  const eyeMesh = new T.InstancedMesh(eyeGeo, eyeMat, Math.max(1, caveEyeSpots.length * 2));
  eyeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  eyeMesh.frustumCulled = false;
  group.add(eyeMesh);
  objects.push(eyeMesh);

  const glowPositions = new Float32Array(flameSpots.length * 3);
  const bigPositions = [];
  const smallPositions = [];
  for (let i = 0; i < flameSpots.length; i += 1) {
    const f = flameSpots[i];
    glowPositions.set([f.x, f.y, f.z], i * 3);
    if (f.big) bigPositions.push(f.x, f.y, f.z);
    else smallPositions.push(f.x, f.y, f.z);
  }
  const glowGeometry = new T.BufferGeometry();
  glowGeometry.setAttribute('position', new T.BufferAttribute(glowPositions, 3));
  const glowMaterial = new T.PointsMaterial({
    map: glowMap, color: 0xff9a4a, size: 2.8, transparent: true, opacity: .55,
    blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const glow = new T.Points(glowGeometry, glowMaterial);
  group.add(glow);
  objects.push(glow);

  const bigFlameGeo = new T.BufferGeometry();
  bigFlameGeo.setAttribute('position', new T.Float32BufferAttribute(bigPositions, 3));
  const bigFlames = new T.Points(bigFlameGeo, flameMaterial);
  bigFlames.renderOrder = 3;
  group.add(bigFlames);
  objects.push(bigFlames);

  const smallFlameMat = flameMaterial.clone();
  smallFlameMat.size = 0.56;
  const smallFlameGeo = new T.BufferGeometry();
  smallFlameGeo.setAttribute('position', new T.Float32BufferAttribute(smallPositions, 3));
  const smallFlames = new T.Points(smallFlameGeo, smallFlameMat);
  smallFlames.renderOrder = 3;
  group.add(smallFlames);
  objects.push(smallFlames);

  const emberBase = new Float32Array(emberSpots.length * 3);
  const emberPos = new Float32Array(emberSpots.length * 3);
  emberSpots.forEach((e, i) => { emberBase.set([e.x, e.y, e.z], i * 3); });
  emberPos.set(emberBase);
  const emberGeo = new T.BufferGeometry();
  emberGeo.setAttribute('position', new T.BufferAttribute(emberPos, 3).setUsage(T.DynamicDrawUsage));
  const embers = new T.Points(emberGeo, emberMaterial);
  embers.renderOrder = 3;
  group.add(embers);
  objects.push(embers);

  // Dynamic point lights: 8 follow the nearest torches/braziers inside or at portal mouths.
  const allWarmSpots = [...torchSpots, ...brazierLights];
  const ranked = allWarmSpots.map(spot => ({ d: 0, spot })); // scratch, resorted each frame
  let eyesLive = true;
  const lights = Array.from({ length: 8 }, () => new T.PointLight(0xff9848, 0, 44, 1.45));
  for (const light of lights) group.add(light);

  // Solid cave wall obstacles outside the 7.45 m road ribbon/shoulder.
  const obstacles = [];
  for (let s = cave.s0 - 2; s <= cave.s1 + 2; s += 3.5) {
    const f = road.frameAt(s, {});
    for (const side of [-1, 1]) {
      const lat = side * 8.65;
      obstacles.push(f.x + lat * f.rx, f.z + lat * f.rz, 1.2);
    }
  }

  const time = { value: 0 };
  return {
    lights,
    group,
    obstacles,
    torchSpots,
    update(dt, carPosition, inside) {
      time.value += dt;
      const t = time.value;
      portalTime.value = t;
      const flicker = .82 + .11 * Math.sin(t * 9.5) + .07 * Math.sin(t * 23.1 + 1.7);
      flameMaterial.opacity = .74 + .24 * flicker;
      flameMaterial.size = 1.25 + .32 * flicker;
      smallFlameMat.opacity = .78 + .2 * flicker;
      smallFlameMat.size = .52 + .12 * flicker;
      runeMat.opacity = .52 + .28 * Math.sin(t * 1.9);
      runeGlowMaterial.opacity = .18 + .14 * Math.sin(t * 1.9);

      // Animate rising torch & brazier ember sparks.
      for (let i = 0; i < emberSpots.length; i += 1) {
        const phase = (t * 0.85 + i * 0.37) % 1;
        const o = i * 3;
        emberPos[o] = emberBase[o] + Math.sin(t * 4.5 + i) * 0.14;
        emberPos[o + 1] = emberBase[o + 1] + phase * 1.35;
        emberPos[o + 2] = emberBase[o + 2] + Math.cos(t * 3.9 + i) * 0.14;
      }
      emberGeo.attributes.position.needsUpdate = true;

      if (!carPosition) return;
      let minPortal = Infinity;
      for (const pc of portalCenters) {
        const dp = Math.hypot(pc.x - carPosition.x, pc.z - carPosition.z);
        if (dp < minPortal) minPortal = dp;
      }
      portalProx.value = Math.max(0, Math.min(1, 1 - (minPortal - 6) / 36));

      // Cave eyes stare from dark crevices until headlights sweep close, then snap shut.
      // Outside the cave every eye is hidden, so rewrite the matrices once on exit and then skip.
      if (inside || eyesLive) for (let i = 0; i < caveEyeSpots.length; i += 1) {
        const e = caveEyeSpots[i];
        const dist = Math.hypot(e.x - carPosition.x, e.z - carPosition.z);
        const visible = inside && dist > 22 && dist < 135 && Math.sin(t * 0.7 + i * 1.9) > -0.82;
        for (const eyeSide of [-1, 1]) {
          const idx = i * 2 + (eyeSide < 0 ? 0 : 1);
          if (!visible) {
            dummy.position.set(0, -500, 0);
            dummy.scale.setScalar(0);
          } else {
            dummy.position.set(e.x + e.tx * eyeSide * 0.13, e.y, e.z + e.tz * eyeSide * 0.13);
            dummy.scale.setScalar(1);
          }
          dummy.updateMatrix();
          eyeMesh.setMatrixAt(idx, dummy.matrix);
        }
      }
      if (inside || eyesLive) eyeMesh.instanceMatrix.needsUpdate = true;
      eyesLive = inside;

      for (let i = 0; i < allWarmSpots.length; i += 1) {
        const spot = allWarmSpots[i];
        ranked[i].d = Math.hypot(spot.x - carPosition.x, spot.z - carPosition.z);
        ranked[i].spot = spot;
      }
      ranked.sort((a, b) => a.d - b.d);
      for (let i = 0; i < lights.length; i += 1) {
        const item = ranked[i];
        const light = lights[i];
        if (!item || item.d > 68) { light.intensity = 0; continue; }
        light.position.set(item.spot.x, item.spot.y, item.spot.z);
        const boost = item.spot.strength || 1;
        light.intensity = Math.max(0, 1 - item.d / 68) * boost * (22 + 5 * Math.sin(t * 11 + i * 3));
      }
    },
    dispose() {
      for (const object of objects) {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach(m => m.dispose());
        else object.material?.dispose();
      }
      for (const material of [rock, shellRock, darkRock, portalStone, slateMat, wood, rustedIron, waxMat, eyeMat, runeMat, bannerMat, flameMaterial, smallFlameMat, emberMaterial, spillMaterial, runeGlowMaterial, glowMaterial, veilMaterial]) {
        material.dispose();
      }
      glowMap.dispose();
      flameMap.dispose();
      rockMap.dispose();
      runeMap.dispose();
      bannerMap.dispose();
      for (const light of lights) light.dispose();
      group.removeFromParent();
    },
  };
}
