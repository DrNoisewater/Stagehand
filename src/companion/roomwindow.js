/**
 * 4.50, 4.58: a soft window through the venue onto your room (your real guitar, your real piano and hands). It only
 * clears what's drawn behind it, so it needs a session that can show your room. Clear in the middle, fading at its edge.
 */
export function windowMaterial(THREE, { edge = [0.08, 0.55], side = THREE.DoubleSide, depthTest = true } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest,
    side,
    fog: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 mv = modelViewMatrix * p;
        vN = normalize(normalMatrix * n);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; void main() { float a = smoothstep(${edge[0].toFixed(3)}, ${edge[1].toFixed(3)}, abs(dot(normalize(vN), normalize(vV)))); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`,
  });
}
export function roomWindow(THREE, geometry, opts) {
  const m = new THREE.Mesh(geometry, windowMaterial(THREE, opts));
  m.renderOrder = -9; // after the venue (its floor is at -10: sharing that, it could be painted over your piano), before the notes, hands and outlines
  m.visible = false;
  return m;
}
