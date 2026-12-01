import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Live bloom for High/Ultra (QUALITY_PRESETS[...].bloom): tail lights, brake glow, nitro, neon and street lamps.
//
// The scene is still drawn straight to the screen, so MSAA, tone mapping and every material's colour output
// are exactly what they are without bloom. That frame is then copied (like SpeedBlur does), UnrealBloom's
// threshold + mip blur chain runs on the copy at half resolution, and only the glow is added back onto the
// screen with a raw additive pass (no second colour conversion). The blur runs at quarter resolution
// (~2.4 ms extra at 1536x1152 on an M2, about 1 ms of it the frame copy). Because the copy is display-ready (0..1),
// bloom keys on brightness near white: gentle by day so a bright sky does not glow, stronger at night when
// only lights are that bright.

const DAY = Object.freeze({ strength: 0.16, radius: 0.35, threshold: 0.97 });
const NIGHT = Object.freeze({ strength: 0.4, radius: 0.45, threshold: 0.8 });

export class LiveBloom {
  /** @param {THREE.WebGLRenderer} renderer */
  constructor(renderer) {
    this.renderer = renderer;
    this.size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // Plain 8-bit, no depth, no MSAA: it only holds the resolved screen copy.
    this.frame = new THREE.WebGLRenderTarget(Math.max(1, this.size.x), Math.max(1, this.size.y), {
      type: THREE.UnsignedByteType, depthBuffer: false,
    });
    renderer.initRenderTarget(this.frame);
    // Half the buffer here: UnrealBloom halves again, so its threshold + blur chain runs at quarter resolution.
    this.bloom = new UnrealBloomPass(this.size.clone().multiplyScalar(0.5).round(), DAY.strength, DAY.radius, DAY.threshold);
    // The pass would finish by blending into `frame`; only its mip result is used, so skip that draw.
    this.bloom.blendMaterial.visible = false;
    this.add = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tBloom: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D tBloom; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tBloom, vUv).rgb, 1.0); }',
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
    }));
    this.setNight(false);
  }

  setNight(night) {
    const look = night ? NIGHT : DAY;
    this.bloom.strength = look.strength;
    this.bloom.radius = look.radius;
    this.bloom.threshold = look.threshold;
  }

  /** Follow the drawing buffer (canvas size x pixel ratio, dynamic resolution included). */
  setSize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (size.equals(this.size)) return;
    this.size.copy(size);
    this.frame.setSize(Math.max(1, size.x), Math.max(1, size.y));
    this.renderer.initRenderTarget(this.frame);
    this.bloom.setSize(Math.round(size.x / 2), Math.round(size.y / 2));
  }

  /** Call right after the scene was rendered to the screen. */
  apply() {
    const renderer = this.renderer;
    if (renderer.getRenderTarget() !== null) return;
    // Several draws: keep renderer.info counting the scene too (the debug panel reads it).
    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    try {
      renderer.copyFramebufferToTexture(this.frame.texture);
      this.bloom.renderToScreen = false;
      this.bloom.render(renderer, null, this.frame, 0, false);
      renderer.setRenderTarget(null);
      this.add.material.uniforms.tBloom.value = this.bloom.renderTargetsHorizontal[0].texture;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      this.add.render(renderer);
      renderer.autoClear = autoClear;
    } finally {
      renderer.info.autoReset = autoReset;
    }
  }

  dispose() {
    this.bloom.dispose();
    this.frame.dispose();
    this.add.material.dispose();
    this.add.dispose();
  }
}
