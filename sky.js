// The night outside: moon and stars, and a moving sea below the hotel, both drawn by formula.
import * as THREE from 'three';

const SEA_Y = -4.2;
const SKY_GLSL = /* glsl */`
uniform vec3 moonDir;
vec3 skyBase(vec3 d){
  float haze = pow(clamp(1.0 - abs(d.y), 0.0, 1.0), 10.0);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 sky = mix(vec3(0.010, 0.020, 0.045), vec3(0.003, 0.007, 0.020), sqrt(up));
  sky += vec3(0.010, 0.016, 0.030) * haze;
  // moon halo (cheap)
  float c = max(dot(d, moonDir), 0.0);
  sky += vec3(0.30, 0.38, 0.55) * pow(c, 220.0) * 0.55 + vec3(0.08, 0.10, 0.16) * pow(c, 18.0) * 0.25;
  return sky;
}
`;
// tileable normal-slope map for the sea (mip-mapped, so distant water averages out instead of aliasing)
function makeWaveTexture(N = 512) {
  const h = new Float32Array(N * N);
  let seed = 1234567; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (const [cells, amp] of [[4, 1.0], [8, .6], [16, .38], [32, .22], [64, .12], [128, .06]]) {
    const g = new Float32Array(cells * cells).map(() => rnd());
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / N * cells, fy = y / N * cells; const ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x1 = (ix + 1) % cells, y1 = (iy + 1) % cells;
      const a = g[iy * cells + ix], b = g[iy * cells + x1], c = g[y1 * cells + ix], d = g[y1 * cells + x1];
      h[y * N + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty);
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const xp = h[y * N + (x + 1) % N], xm = h[y * N + (x + N - 1) % N], yp = h[((y + 1) % N) * N + x], ym = h[((y + N - 1) % N) * N + x];
    const sx = (xp - xm) * 0.5 * 9, sy = (yp - ym) * 0.5 * 9;     // slope per texel scaled
    const i = (y * N + x) * 4;
    data[i] = Math.max(0, Math.min(255, 128 + sx * 127)); data[i + 1] = Math.max(0, Math.min(255, 128 + sy * 127)); data[i + 2] = 128; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

export function createSky(scene, fog) {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: true,
    uniforms: { haze: { value: fog ? .025 : 0 }, moonDir: { value: new THREE.Vector3(-1, .197, -.36).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: 'precision highp float;\n' + SKY_GLSL + /* glsl */`
    varying vec3 vD; uniform float haze;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 d = normalize(vD);
      vec3 col = skyBase(d);
      // stars
      vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, acos(clamp(d.y, -1., 1.)) / 3.14159265);
      vec2 g = uv * vec2(1500., 750.);
      vec2 cell = floor(g); float h = hash(cell);
      vec2 f = fract(g) - 0.5;
      float star = step(0.9965, h) * smoothstep(0.35, 0.02, length(f)) * smoothstep(0.02, 0.12, d.y);
      col += star * vec3(0.9, 0.95, 1.15) * (0.4 + 1.2 * hash(cell + 3.1));
      // moon disc
      float c = dot(d, moonDir);
      float disc = smoothstep(0.99982, 0.99988, c);
      col += disc * vec3(9.0, 8.8, 8.0);
      col = mix(col, vec3(.003, .007, .006), haze);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const seaMat = new THREE.ShaderMaterial({
    transparent: false, toneMapped: true, depthWrite: true,
    uniforms: { haze: { value: fog ? 1 : 0 }, moonDir: skyMat.uniforms.moonDir, t: { value: 0 }, waves: { value: makeWaveTexture() } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: 'precision highp float;\n' + SKY_GLSL + /* glsl */`
    varying vec3 vW; uniform float haze; uniform float t; uniform sampler2D waves;
    vec2 sl(vec2 p, float scale, vec2 vel, float amp, float rot){
      float c = cos(rot), s = sin(rot);
      vec2 q = mat2(c, -s, s, c) * p / scale + vel * t / scale;
      vec2 v = texture2D(waves, q).xy - 0.5;
      return mat2(c, s, -s, c) * v * 2.0 * amp;
    }
    void main(){
      vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
      vec2 s = sl(vW.xz, 70.0, vec2(0.9, 0.3), 0.55, 0.0) + sl(vW.xz, 23.0, vec2(-0.5, 0.8), 0.45, 0.9)
             + sl(vW.xz, 7.0, vec2(0.6, -0.7), 0.35, 2.1) + sl(vW.xz, 2.3, vec2(-0.9, -0.2), 0.22, 4.0);
      vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
      vec3 R = reflect(-V, N); R.y = abs(R.y);
      float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
      vec3 col = skyBase(R) * F + vec3(0.0008, 0.0022, 0.0042) * (1.0 - F);
      float c = max(dot(R, moonDir), 0.0);
      float glint = pow(c, 4000.0) * 120.0 + pow(c, 700.0) * 10.0 + pow(c, 80.0) * 0.5;
      col += vec3(0.85, 0.92, 1.0) * glint * (0.35 + F);
      float fog = (1.0 - exp(-dist * 0.00035)) * haze;
      col = mix(col, skyBase(normalize(vec3(-V.x, 0.0, -V.z))), fog * 0.85);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), skyMat); dome.frustumCulled = false; dome.renderOrder = -2;
  const sea = new THREE.Mesh(new THREE.CircleGeometry(6000, 64).rotateX(-Math.PI / 2), seaMat); sea.frustumCulled = false; sea.renderOrder = -1;
  scene.add(dome, sea);
  return {
    around(p) { dome.position.copy(p); sea.position.set(p.x, SEA_Y, p.z); },   // both go with whoever looks
    move(t) { seaMat.uniforms.t.value = t; },
  };
}
