import * as T from 'three';

const TAU = Math.PI * 2;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Fractal branching lightning bolt texture: jagged main trunk plus forked side branches.
function buildBoltTexture(seed) {
  const rnd = createRng(seed);
  const w = 256, h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, w, h);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  c.lineJoin = 'round';

  const subdivide = (x0, y0, x1, y1, disp, depth) => {
    if (depth <= 0) return [[x0, y0], [x1, y1]];
    const mx = (x0 + x1) * 0.5 + (rnd() - 0.5) * disp;
    const my = (y0 + y1) * 0.5 + (rnd() - 0.5) * disp * 0.22;
    const a = subdivide(x0, y0, mx, my, disp * 0.55, depth - 1);
    const b = subdivide(mx, my, x1, y1, disp * 0.55, depth - 1);
    return a.slice(0, -1).concat(b);
  };

  const drawStroke = (pts, scaleWidth) => {
    for (const [width, alpha, col] of [
      [18 * scaleWidth, 0.14, '140,185,255'],
      [8 * scaleWidth, 0.42, '195,228,255'],
      [3.2 * scaleWidth, 0.98, '246,252,255'],
    ]) {
      c.strokeStyle = `rgba(${col},${alpha})`;
      c.lineWidth = Math.max(1, width);
      c.beginPath();
      pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
      c.stroke();
    }
  };

  const startX = w * (0.42 + rnd() * 0.16);
  const endX = w * (0.34 + rnd() * 0.32);
  const main = subdivide(startX, 6, endX, h - 10, 56, 5);
  drawStroke(main, 1.0);

  // Add 4-6 dramatic forked branches radiating from the upper and middle sky.
  const branches = 4 + Math.floor(rnd() * 3);
  for (let b = 0; b < branches; b += 1) {
    const idx = 2 + Math.floor(rnd() * Math.max(1, Math.floor(main.length * 0.65)));
    const [bx, by] = main[idx];
    const dir = (b % 2 === 0 ? -1 : 1) * (rnd() < 0.8 ? 1 : -1);
    const lenY = 80 + rnd() * 145;
    const tx = Math.max(10, Math.min(w - 10, bx + dir * (48 + rnd() * 78)));
    const ty = Math.min(h - 12, by + lenY);
    const sub = subdivide(bx, by, tx, ty, 32, 3);
    drawStroke(sub, 0.64);
    if (rnd() < 0.7 && sub.length > 4) {
      const [sx, sy] = sub[Math.floor(sub.length * 0.45)];
      const twig = subdivide(sx, sy, Math.max(8, Math.min(w - 8, sx + dir * (24 + rnd() * 44))), Math.min(h - 8, sy + 50 + rnd() * 60), 16, 2);
      drawStroke(twig, 0.38);
    }
  }

  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export class HollowWeather {
  constructor(world, random) {
    this.group = new T.Group();
    this.t = 0;
    this.night = false;
    this.random = random;

    // Ground mist sprites drifting over roads, creek and graveyards.
    const cloud = document.createElement('canvas');
    cloud.width = 256;
    cloud.height = 100;
    const c = cloud.getContext('2d');
    for (let i = 0; i < 65; i += 1) {
      const x = 30 + random() * 196, y = 36 + random() * 26, r = 10 + random() * 26;
      const puff = c.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, 'rgba(195,218,224,.24)');
      puff.addColorStop(1, 'rgba(195,218,224,0)');
      c.fillStyle = puff;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.map = new T.CanvasTexture(cloud);
    this.veil = new T.SpriteMaterial({ map: this.map, color: 0xa2bec4, opacity: .24, transparent: true, depthWrite: false });
    this.mist = [];
    for (const rd of world.roads.slice(0, 3)) {
      for (let s = 55; s < rd.length; s += 55 + random() * 110) {
        if (world.cave && rd.id === world.cave.roadId && s > world.cave.s0 - 15 && s < world.cave.s1 + 15) continue;
        const f = rd.frameAt(s, {}), side = (random() - .5) * 36;
        const sp = new T.Sprite(this.veil);
        sp.position.set(f.x + f.rx * side, f.y + 1.5, f.z + f.rz * side);
        sp.userData.start = sp.position.x;
        sp.scale.set(38 + random() * 36, 4.5 + random() * 5.5, 1);
        this.mist.push(sp);
        this.group.add(sp);
      }
    }

    // Animated storm-cloud dome with faint moon halo and localized sheet-lightning glow.
    this.sky = new T.Mesh(
      new T.SphereGeometry(1, 28, 16),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          mist: { value: new T.Color(0x15222d) },
          night: { value: 1 },
          uTime: { value: 0 },
          uFlashDir: { value: new T.Vector3(0, 0.35, -1) },
          uFlashPower: { value: 0 },
        },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          uniform vec3 mist;
          uniform float night;
          uniform float uTime;
          uniform vec3 uFlashDir;
          uniform float uFlashPower;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                       mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
          }
          void main() {
            vec3 d = normalize(vDir);
            float h = max(0.0, d.y);
            vec2 uv = d.xz / max(0.09, h + 0.08);
            vec2 drift1 = uv * 1.45 + vec2(uTime * 0.014, uTime * 0.008);
            vec2 drift2 = uv * 3.8 - vec2(uTime * 0.022, -uTime * 0.012);
            float cloud = 0.56 * noise(drift1) + 0.30 * noise(drift2) + 0.14 * noise(uv * 9.5);
            float v = smoothstep(0.005, 0.25, h);
            vec3 stormDark = mist * mix(0.65, 0.38, night);
            vec3 stormLit = mist * mix(1.7, 1.25, night);
            vec3 sky = mix(mist, mix(stormDark, stormLit, cloud), v);

            // Faint pale moon corona veiled behind tearing storm clouds.
            vec3 moonDir = normalize(vec3(-0.46, 0.44, 0.77));
            float moonCos = max(0.0, dot(d, moonDir));
            float moonGlow = pow(moonCos, 16.0) * (1.0 - cloud * 0.72) * night * 0.34;
            float moonDisc = smoothstep(0.9992, 0.9996, moonCos) * (1.0 - smoothstep(0.45, 0.72, cloud)) * night * 0.75;
            sky += vec3(0.55, 0.72, 0.88) * (moonGlow + moonDisc);

            // Localized cloud-interior lightning sheet flash radiating around the bolt azimuth.
            float flashAng = max(0.0, dot(d, normalize(uFlashDir)));
            float cloudWindow = smoothstep(0.22, 0.88, 1.0 - cloud * 0.55);
            float sheet = (pow(flashAng, 4.5) * 1.2 + 0.22) * cloudWindow * uFlashPower;
            sky += vec3(0.58, 0.78, 1.0) * sheet * v;

            gl_FragColor = vec4(sky, 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.group.add(this.sky);

    // Dense storm rain streaks.
    const rainCount = 260;
    const positions = new Float32Array(rainCount * 6);
    for (let i = 0; i < positions.length; i += 6) {
      const x = random() * 52 - 26, y = random() * 22, z = random() * 52 - 26;
      positions.set([x, y, z, x - .1, y + .65, z + .04], i);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(positions, 3));
    this.rain = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0x9ebbc4, transparent: true, opacity: .23, depthWrite: false }));
    this.group.add(this.rain);

    // Flash sky dome + directional rim flash + 5 varied branching lightning bolts.
    this.flash = new T.Mesh(
      new T.SphereGeometry(1, 20, 10),
      new T.MeshBasicMaterial({
        color: 0xc2dfff, transparent: true, opacity: 0, blending: T.AdditiveBlending,
        side: T.BackSide, depthWrite: false, depthTest: true, fog: false,
      }),
    );
    this.flash.scale.setScalar(2800);
    this.flash.renderOrder = -99;
    this.flash.visible = false;
    this.group.add(this.flash);

    this.flashLight = new T.DirectionalLight(0xcbe4ff, 0);
    this.group.add(this.flashLight, this.flashLight.target);

    this.boltMaps = [101, 202, 303, 404, 505].map(buildBoltTexture);
    this.boltMaterial = new T.SpriteMaterial({
      map: this.boltMaps[0], color: 0xdff2ff, transparent: true, opacity: 0,
      blending: T.AdditiveBlending, depthWrite: false, fog: false,
    });
    this.bolt = new T.Sprite(this.boltMaterial);
    this.bolt.visible = false;
    this.bolt.scale.set(240, 780, 1);
    this.group.add(this.bolt);

    this.strikeIn = 3 + random() * 5;
    this.sheetIn = 2.5 + random() * 4;
    this.flashAt = -10;
    this.flashPower = 0;
    this.sheetAt = -10;
    this.sheetPower = 0;
    this.boltAzimuth = 0;
    this.hasBolt = true;
  }

  setQuality(q) {
    const scale = Math.max(0.25, Math.min(1, Number(q?.effects ?? 1)));
    this.rain.geometry.setDrawRange(0, Math.round(260 * scale) * 2);
  }

  update(pos, dt, night = this.night, weather = 1, inside = false) {
    this.night = night;
    this.t += dt;
    this.sky.position.copy(pos);
    this.sky.scale.setScalar(3200);
    this.sky.material.uniforms.mist.value.setHex(night ? 0x15222d : 0x6f939f);
    this.sky.material.uniforms.night.value = night ? 1 : 0;
    this.sky.material.uniforms.uTime.value = this.t;

    this.rain.visible = !inside && weather > .15;
    this.rain.position.set(pos.x, pos.y - 8 - (this.t * 14) % 14, pos.z);
    this.veil.opacity = .26 * weather;
    for (const m of this.mist) {
      m.visible = !inside && weather > 0 && Math.abs(m.position.z - pos.z) < 200 && Math.abs(m.userData.start - pos.x) < 200;
      if (m.visible) m.position.x = m.userData.start + 4.5 * Math.sin(this.t * .09 + m.userData.start);
    }

    // Major forked thunderbolt strikes at night (and occasional storm rumble at dusk/dawn).
    this.strikeIn -= dt;
    if (this.strikeIn <= 0 && (night || weather > 0.7)) {
      this.strikeIn = night ? (9 + this.random() * 14) : (24 + this.random() * 20);
      const distance = 460 + this.random() * 1650;
      this.flashAt = this.t;
      this.flashPower = night ? (.65 + this.random() * .4) : (.25 + this.random() * .2);
      this.boltAzimuth = this.random() * TAU;
      this.hasBolt = true;
      const map = this.boltMaps[Math.floor(this.random() * this.boltMaps.length)];
      this.boltMaterial.map = map;
      this.boltMaterial.rotation = (this.random() - 0.5) * 0.24;
      this.bolt.position.set(
        pos.x + Math.cos(this.boltAzimuth) * distance,
        pos.y + 300,
        pos.z + Math.sin(this.boltAzimuth) * distance,
      );
      const flip = this.random() < 0.5 ? -1 : 1;
      this.bolt.scale.set(flip * (210 + this.random() * 110), 700 + this.random() * 210, 1);
      this.sky.material.uniforms.uFlashDir.value.set(Math.cos(this.boltAzimuth), 0.36, Math.sin(this.boltAzimuth));
      this.onThunder?.(distance / 343, Math.max(.22, 1 - distance / 2300), inside);
    }

    // Subtle sheet-lightning cloud glows between main strikes.
    this.sheetIn -= dt;
    if (this.sheetIn <= 0 && night) {
      this.sheetIn = 4.5 + this.random() * 7.5;
      this.sheetAt = this.t;
      this.sheetPower = 0.22 + this.random() * 0.25;
      const az = this.random() * TAU;
      if (this.t - this.flashAt > 1.2) {
        this.sky.material.uniforms.uFlashDir.value.set(Math.cos(az), 0.32, Math.sin(az));
      }
    }

    // Multi-stroke realistic lightning envelope (initial leader + 2 sharp return strokes).
    const u = this.t - this.flashAt;
    let e = 0;
    if (u >= 0 && u < 1.35) {
      e = Math.exp(-u * 8.5) * (.65 + .35 * Math.cos(u * 54));
      if (u > .11 && u < .45) e = Math.max(e, Math.exp(-(u - .11) * 14) * 1.0);
      if (u > .27 && u < .68) e = Math.max(e, Math.exp(-(u - .27) * 15) * .62);
    }
    e *= this.flashPower;

    const su = this.t - this.sheetAt;
    let sheet = 0;
    if (su >= 0 && su < 0.55) {
      sheet = Math.exp(-su * 9) * (0.6 + 0.4 * Math.sin(su * 36)) * this.sheetPower;
    }
    const skyFlash = Math.min(.68, Math.max(e * .85, sheet));

    this.sky.material.uniforms.uFlashPower.value = inside ? 0 : skyFlash;
    this.flash.position.copy(pos);
    this.flash.visible = !inside && skyFlash > .006;
    this.flash.material.opacity = skyFlash * .15;

    const fx = Math.cos(this.boltAzimuth), fz = Math.sin(this.boltAzimuth);
    this.flashLight.position.set(pos.x + fx * 260, pos.y + 380, pos.z + fz * 260);
    this.flashLight.target.position.set(pos.x, pos.y, pos.z);
    // Minimal/zero lightning inside the cave bore: headlights, torches and candles rule inside.
    this.flashLight.intensity = inside ? 0 : (e * 11 + sheet * 3.5);
    if (this.flashLight.intensity > 0) this.flashLight.target.updateMatrixWorld();

    this.bolt.visible = !inside && this.hasBolt && e > .025;
    this.boltMaterial.opacity = Math.min(1, e * 1.1);
  }

  dispose() {
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.rain.geometry.dispose();
    this.rain.material.dispose();
    this.map.dispose();
    this.veil.dispose();
    this.flash.geometry.dispose();
    this.flash.material.dispose();
    for (const m of this.boltMaps) m.dispose();
    this.boltMaterial.dispose();
    this.flashLight.dispose();
  }
}
