// Shared vertex shader — fullscreen quad, outputs v_uv in [0,1]
export const VERTEX = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

// ── Pass 1: Temporal ghost / trail ──────────────────────────────────────────
// Reads webcam + previous ghost frame, blends them additively with decay.
// u_enabled=0 → pure webcam passthrough.
export const GHOST = `
  precision mediump float;
  uniform sampler2D u_current;
  uniform sampler2D u_previous;
  uniform float u_decay;
  uniform float u_enabled;
  varying vec2 v_uv;
  void main() {
    vec4 curr = texture2D(u_current, v_uv);
    vec4 prev = texture2D(u_previous, v_uv);
    vec4 ghosted = clamp(curr + prev * u_decay, 0.0, 1.0);
    gl_FragColor = mix(curr, ghosted, u_enabled);
  }
`;

// ── Pass 2a: Chromatic aberration ───────────────────────────────────────────
// Offsets R and B channels radially away from center.
// Asymmetric multipliers (R pushes more than B) match real lens dispersion.
export const CHROMA = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_amount;
  uniform float u_enabled;
  varying vec2 v_uv;
  void main() {
    vec2 dir = v_uv - 0.5;
    float r = texture2D(u_tex, v_uv + dir * u_amount).r;
    float g = texture2D(u_tex, v_uv).g;
    float b = texture2D(u_tex, v_uv - dir * u_amount * 0.75).b;
    float a = texture2D(u_tex, v_uv).a;
    vec4 aberrated = vec4(r, g, b, a);
    gl_FragColor = mix(texture2D(u_tex, v_uv), aberrated, u_enabled);
  }
`;

// ── Pass 2b: Glitch tearing ─────────────────────────────────────────────────
// Randomly shifts horizontal bands of pixels.
// floor(time * 8) makes tears snap at 8hz — stuttery glitch rhythm.
export const GLITCH = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_time;
  uniform float u_intensity;
  uniform float u_enabled;
  varying vec2 v_uv;

  float hash(float n) { return fract(sin(n) * 43758.5453); }

  void main() {
    vec2 uv = v_uv;
    float band     = floor(uv.y * 40.0);
    float t        = floor(u_time * 8.0);
    float seed     = hash(band + t * 137.0);
    float active   = step(1.0 - u_intensity * 0.45, seed);
    float shift    = (hash(band * 7.3 + t * 0.1) - 0.5) * 0.09 * u_intensity;
    uv.x = mix(uv.x, fract(uv.x + shift), active * u_enabled);

    // Occasional full-width colour block corruption
    float blockSeed = hash(t * 3.7 + 0.5);
    float blockY    = hash(t * 2.1);
    float inBlock   = step(blockY, uv.y) * step(uv.y, blockY + 0.02);
    vec4 blockCol   = vec4(hash(t), hash(t + 1.0), hash(t + 2.0), 1.0);
    float doBlock   = step(0.92, blockSeed) * u_intensity * u_enabled;

    vec4 base = texture2D(u_tex, uv);
    gl_FragColor = mix(base, blockCol, doBlock * inBlock);
  }
`;

// ── Pass 2c: Scanlines ──────────────────────────────────────────────────────
// Darkens every Nth row to simulate CRT phosphor lines.
export const SCANLINE = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_spacing;
  uniform float u_darkness;
  uniform float u_enabled;
  varying vec2 v_uv;
  void main() {
    vec4 color = texture2D(u_tex, v_uv);
    float line  = mod(gl_FragCoord.y, u_spacing);
    float mask  = 1.0 - step(1.0, line) * u_darkness;
    gl_FragColor = mix(color, color * vec4(mask, mask, mask, 1.0), u_enabled);
  }
`;

// ── Pass 2d: VHS grain ──────────────────────────────────────────────────────
// Per-frame hash noise + horizontal luma banding (VHS head switch).
export const GRAIN = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_time;
  uniform float u_amount;
  uniform float u_enabled;
  varying vec2 v_uv;

  float noise(vec2 uv, float t) {
    return fract(sin(dot(uv * 500.0 + t, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec4  color    = texture2D(u_tex, v_uv);
    float grain    = noise(v_uv, u_time) * 2.0 - 1.0;
    float vhsBand  = noise(vec2(0.0, v_uv.y * 0.4), u_time * 0.25) * 0.05;
    vec4  noisy    = color + vec4(vec3(grain * u_amount + vhsBand), 0.0);
    gl_FragColor   = mix(color, clamp(noisy, 0.0, 1.0), u_enabled);
  }
`;

// ── Pass 3a: Bloom — threshold extract ─────────────────────────────────────
export const BLOOM_THRESHOLD = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_threshold;
  varying vec2 v_uv;
  void main() {
    vec4  color = texture2D(u_tex, v_uv);
    float luma  = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    float mask  = smoothstep(u_threshold, 1.0, luma);
    gl_FragColor = color * mask;
  }
`;

// ── Pass 3b: Bloom — separable Gaussian blur ────────────────────────────────
// Run once horizontal (u_dir = vec2(1,0)) then once vertical (u_dir = vec2(0,1)).
export const BLOOM_BLUR = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform vec2 u_dir;
  uniform vec2 u_texel;
  varying vec2 v_uv;
  void main() {
    vec4 c  = texture2D(u_tex, v_uv)                     * 0.2270270270;
    vec2 o1 = u_dir * u_texel * 1.3846153846;
    vec2 o2 = u_dir * u_texel * 3.2307692308;
    c += texture2D(u_tex, v_uv + o1) * 0.3162162162;
    c += texture2D(u_tex, v_uv - o1) * 0.3162162162;
    c += texture2D(u_tex, v_uv + o2) * 0.0702702703;
    c += texture2D(u_tex, v_uv - o2) * 0.0702702703;
    gl_FragColor = c;
  }
`;

// ── Pass 3c: Bloom — additive composite ────────────────────────────────────
export const BLOOM_COMPOSITE = `
  precision mediump float;
  uniform sampler2D u_scene;
  uniform sampler2D u_bloom;
  uniform float u_strength;
  uniform float u_enabled;
  varying vec2 v_uv;
  void main() {
    vec4 scene  = texture2D(u_scene, v_uv);
    vec4 bloom  = texture2D(u_bloom, v_uv);
    vec4 result = clamp(scene + bloom * u_strength, 0.0, 1.0);
    gl_FragColor = mix(scene, result, u_enabled);
  }
`;

// ── Pass 4: CRT vignette + barrel distortion (writes to screen) ─────────────
export const VIGNETTE = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform float u_vignetteStrength;
  uniform float u_barrelAmount;
  uniform float u_enabled;
  varying vec2 v_uv;

  vec2 barrel(vec2 uv, float k) {
    vec2 cc   = uv - 0.5;
    float r2  = dot(cc, cc);
    return uv + cc * r2 * k;
  }

  void main() {
    vec2 uv   = mix(v_uv, barrel(v_uv, u_barrelAmount), u_enabled);
    vec4 col  = texture2D(u_tex, clamp(uv, 0.001, 0.999));

    vec2  vc  = v_uv * 2.0 - 1.0;
    float vig = 1.0 - dot(vc, vc) * u_vignetteStrength * 0.45;
    vig       = clamp(vig, 0.0, 1.0);

    // Subtle green CRT phosphor tint
    col.g = mix(col.g, col.g * 1.03, u_enabled * 0.5);

    gl_FragColor = vec4(col.rgb * mix(1.0, vig, u_enabled), 1.0);
  }
`;

// ── Passthrough ─────────────────────────────────────────────────────────────
export const PASSTHROUGH = `
  precision mediump float;
  uniform sampler2D u_tex;
  varying vec2 v_uv;
  void main() {
    gl_FragColor = texture2D(u_tex, v_uv);
  }
`;
