// 墨线风格后处理：Sobel 描边 + 纸纹颗粒 + 去饱和
// 仅当 manifest.scene.render.style === "ink" 时启用。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const InkShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uOutline: { value: 1.0 },
    uGrain: { value: 0.055 },
    uDesat: { value: 0.5 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uOutline, uGrain, uDesat;
    varying vec2 vUv;
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      vec2 tx = 1.0 / uResolution;
      float l1 = lum(texture2D(tDiffuse, vUv + vec2(-tx.x, -tx.y)).rgb);
      float l2 = lum(texture2D(tDiffuse, vUv + vec2(0.0, -tx.y)).rgb);
      float l3 = lum(texture2D(tDiffuse, vUv + vec2(tx.x, -tx.y)).rgb);
      float l4 = lum(texture2D(tDiffuse, vUv + vec2(-tx.x, 0.0)).rgb);
      float l6 = lum(texture2D(tDiffuse, vUv + vec2(tx.x, 0.0)).rgb);
      float l7 = lum(texture2D(tDiffuse, vUv + vec2(-tx.x, tx.y)).rgb);
      float l8 = lum(texture2D(tDiffuse, vUv + vec2(0.0, tx.y)).rgb);
      float l9 = lum(texture2D(tDiffuse, vUv + vec2(tx.x, tx.y)).rgb);
      float gx = (l3 + 2.0 * l6 + l9) - (l1 + 2.0 * l4 + l7);
      float gy = (l7 + 2.0 * l8 + l9) - (l1 + 2.0 * l2 + l3);
      float edge = clamp(length(vec2(gx, gy)) * uOutline * 3.0, 0.0, 1.0);
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c, vec3(0.16, 0.15, 0.13), edge * 0.85);
      float g = lum(c);
      c = mix(c, vec3(g), uDesat);
      float n = fract(sin(dot(vUv * uResolution, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * uGrain;
      gl_FragColor = vec4(c, 1.0);
    }
  `
};

export function createComposer(renderer, scene, camera, style) {
  // MSAA 渲染目标：EffectComposer 默认无抗锯齿，显式开 4x
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  let inkPass = null;
  if (style === 'ink') {
    inkPass = new ShaderPass(InkShader);
    composer.addPass(inkPass);
  }
  return {
    render() { composer.render(); },
    resize(w, h) {
      composer.setSize(w, h);
      if (inkPass) inkPass.uniforms.uResolution.value.set(w, h);
    }
  };
}
