/**
 * 4.50, 4.58: a soft window through the venue onto your room (your real guitar, your real piano and hands). It only
 * clears what's drawn behind it, so it needs a session that can show your room. Clear in the middle, fading at its edge.
 */
export function roomWindow(THREE, geometry) {
  const m = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main() { float a = smoothstep(0.08, 0.55, abs(dot(normalize(vN), normalize(vV)))); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
    })
  );
  m.renderOrder = -10; // after the venue, before the notes, hands and outlines
  m.visible = false;
  return m;
}
