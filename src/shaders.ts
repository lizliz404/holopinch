/** Flat normal-to-RGB with saturation + slight hue twist so facets rainbow harder. */
export const normalRgbShader = {
  vertexShader: /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLoftU;
    attribute float loftU;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vLoftU = loftU;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLoftU;
    uniform float uOpacity;

    vec3 hsv2rgb(vec3 c) {
      vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
      vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
      return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
    }

    void main() {
      vec3 n = normalize(vWorldNormal);
      if (!gl_FrontFacing) n = -n;

      vec3 base = n * 0.5 + 0.5;
      float lum = dot(base, vec3(0.299, 0.587, 0.114));
      base = clamp(mix(vec3(lum), base, 1.55), 0.0, 1.0);

      float hue = fract(atan(n.y, n.x) / 6.2831853 + n.z * 0.25 + 0.55);
      vec3 spectral = hsv2rgb(vec3(hue, 0.85, 1.0));
      vec3 c = mix(base, spectral, 0.55);
      c = c * 0.92 + 0.08;
      gl_FragColor = vec4(c, uOpacity);
    }
  `,
};

/** View-dependent thin-film holographic wash. */
export const holoShader = {
  vertexShader: /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLoftU;
    attribute float loftU;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vLoftU = loftU;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLoftU;
    uniform vec3 uCameraPos;
    uniform float uTime;
    uniform float uOpacity;
    uniform float uPulse;
    uniform float uPulseStrength;
    uniform float uEnergy;
    uniform float uHueShift;
    uniform float uLattice;
    uniform float uFrozen;

    vec3 hsv2rgb(vec3 c) {
      vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
      vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
      return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
    }

    float lineAt(float x, float width) {
      float f = fract(x);
      float d = min(f, 1.0 - f);
      return 1.0 - smoothstep(0.0, width, d);
    }

    void main() {
      vec3 n = normalize(vWorldNormal);
      if (!gl_FrontFacing) n = -n;
      vec3 v = normalize(uCameraPos - vWorldPos);
      float ndv = abs(dot(n, v));
      float fresnel = pow(1.0 - ndv, 2.2);

      float phase =
        vWorldPos.x * 0.22
        + vWorldPos.y * 0.16
        + n.x * 0.35
        + n.y * 0.2
        + fresnel * 0.85
        + uTime * 0.04;
      float hue = fract(0.82 + phase + uHueShift);
      vec3 core = hsv2rgb(vec3(hue, 0.88, 0.98));
      vec3 rim = hsv2rgb(vec3(fract(hue + 0.22 + fresnel * 0.15), 0.75, 1.0));
      vec3 col = mix(core, rim, smoothstep(0.15, 0.95, fresnel));
      col = mix(col, hsv2rgb(vec3(fract(phase * 1.7 + 0.35 + uHueShift), 0.7, 1.0)), 0.25 * (1.0 - ndv));

      float longitude = lineAt(vLoftU * 9.0 + uTime * 0.025, 0.055);
      float crosswise = lineAt((vWorldPos.x - vWorldPos.y) * 2.4 + fresnel * 0.8, 0.045);
      float lattice = max(longitude * 0.72, crosswise * 0.42) * uLattice;
      vec3 latticeCol = hsv2rgb(vec3(fract(hue + 0.48), 0.48, 1.0));
      col += latticeCol * lattice * (0.18 + fresnel * 0.26);

      float pulseActive = step(0.0, uPulse) * step(uPulse, 1.0);
      float radius = uPulse * 0.54;
      float distFromCenter = abs(vLoftU - 0.5);
      float band = exp(-pow((distFromCenter - radius) * 28.0, 2.0));
      float envelope = pulseActive * (1.0 - uPulse) * uPulseStrength;
      vec3 pulseCol = hsv2rgb(vec3(fract(hue + 0.58), 0.42, 1.0));
      col += pulseCol * band * envelope * 1.35;
      col += vec3(1.0) * pow(fresnel, 3.2) * (0.34 + uEnergy * 0.18 + envelope * 0.25);
      col *= 0.92 + uEnergy * 0.14;

      float grey = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 frozen = mix(col, vec3(grey), 0.48) + vec3(0.12, 0.34, 0.38) * fresnel;
      col = mix(col, frozen, clamp(uFrozen, 0.0, 1.0) * 0.72);
      gl_FragColor = vec4(col, uOpacity);
    }
  `,
};

/**
 * Hybrid default: normalRGB × thin-film.
 * flatness↑ → more foil + magenta core; flatness↓ → more facet color + green center bias.
 */
export const hybridShader = {
  vertexShader: /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLoftU;
    attribute float loftU;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vLoftU = loftU;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLoftU;
    uniform vec3 uCameraPos;
    uniform float uTime;
    uniform float uOpacity;
    uniform float uFilmMix;
    uniform float uFlatness;
    uniform float uPulse;
    uniform float uPulseStrength;
    uniform float uEnergy;
    uniform float uHueShift;
    uniform float uLattice;
    uniform float uFrozen;

    vec3 hsv2rgb(vec3 c) {
      vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
      vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
      return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
    }

    float lineAt(float x, float width) {
      float f = fract(x);
      float d = min(f, 1.0 - f);
      return 1.0 - smoothstep(0.0, width, d);
    }

    void main() {
      vec3 n = normalize(vWorldNormal);
      if (!gl_FrontFacing) n = -n;
      vec3 viewDir = normalize(uCameraPos - vWorldPos);
      float ndv = abs(dot(n, viewDir));
      float fresnel = pow(1.0 - ndv, 2.2);

      vec3 base = n * 0.5 + 0.5;
      float lum = dot(base, vec3(0.299, 0.587, 0.114));
      base = clamp(mix(vec3(lum), base, 1.55), 0.0, 1.0);
      float nHue = fract(atan(n.y, n.x) / 6.2831853 + n.z * 0.25 + 0.55 + uHueShift);
      vec3 spectral = hsv2rgb(vec3(nHue, 0.48, 0.92));
      vec3 normalCol = mix(base, spectral, 0.34) * 0.84 + 0.08;

      float centerMask = 1.0 - smoothstep(0.22, 0.55, abs(vLoftU - 0.5));
      float barBias = (1.0 - uFlatness) * centerMask;
      vec3 greenCenter = hsv2rgb(vec3(fract(0.43 + uHueShift * 0.35), 0.54, 0.86));
      normalCol = mix(normalCol, greenCenter, barBias * 0.55);

      float phase =
        vWorldPos.x * 0.22
        + vWorldPos.y * 0.16
        + n.x * 0.35
        + n.y * 0.2
        + fresnel * 0.85
        + uTime * 0.04
        + vLoftU * 0.15;
      float cardHue = fract(0.58 + phase * 0.28 + vWorldPos.y * 0.06 + uHueShift);
      float barHue = fract(0.42 + phase * 0.55 + (vLoftU - 0.5) * 0.4 + uHueShift);
      float hue = mix(barHue, cardHue, uFlatness);
      vec3 core = hsv2rgb(vec3(hue, mix(0.42, 0.62, uFlatness), 0.9));
      vec3 rim = hsv2rgb(vec3(fract(hue + 0.18 + fresnel * 0.1), 0.5, 0.95));
      vec3 film = mix(core, rim, smoothstep(0.12, 0.92, fresnel));
      film = mix(film, hsv2rgb(vec3(fract(phase * 1.6 + 0.3 + uHueShift), 0.68, 1.0)), 0.22 * (1.0 - ndv));

      float longitude = lineAt(vLoftU * 10.0 + uTime * 0.025, 0.052);
      float crosswise = lineAt((vWorldPos.x - vWorldPos.y) * 2.2 + fresnel * 0.65, 0.042);
      float lattice = max(longitude * 0.68, crosswise * 0.38) * uLattice;
      vec3 latticeCol = hsv2rgb(vec3(fract(hue + 0.5), 0.3, 0.9));
      film += latticeCol * lattice * (0.1 + fresnel * 0.2);

      float pulseActive = step(0.0, uPulse) * step(uPulse, 1.0);
      float radius = uPulse * 0.54;
      float distFromCenter = abs(vLoftU - 0.5);
      float band = exp(-pow((distFromCenter - radius) * 30.0, 2.0));
      float envelope = pulseActive * (1.0 - uPulse) * uPulseStrength;
      vec3 pulseCol = hsv2rgb(vec3(fract(hue + 0.57), 0.38, 1.0));
      film += pulseCol * band * envelope * 1.45;
      film += vec3(1.0) * pow(fresnel, 3.2) * (0.3 + uEnergy * 0.2 + envelope * 0.28);

      vec3 col = mix(normalCol, film, clamp(uFilmMix, 0.0, 1.0));
      col *= 0.92 + uEnergy * 0.14;
      float grey = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 frozen = mix(col, vec3(grey), 0.48) + vec3(0.12, 0.34, 0.38) * fresnel;
      col = mix(col, frozen, clamp(uFrozen, 0.0, 1.0) * 0.72);
      gl_FragColor = vec4(col, uOpacity);
    }
  `,
};
