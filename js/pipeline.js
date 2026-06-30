import * as S from './shaders.js';

export class Pipeline {
  constructor(renderer) {
    const r = this.r = renderer;

    // Compile one program per effect pass
    this.prog = {
      ghost:          r.createProgram(S.VERTEX, S.GHOST),
      chroma:         r.createProgram(S.VERTEX, S.CHROMA),
      glitch:         r.createProgram(S.VERTEX, S.GLITCH),
      scanline:       r.createProgram(S.VERTEX, S.SCANLINE),
      grain:          r.createProgram(S.VERTEX, S.GRAIN),
      bloomThresh:    r.createProgram(S.VERTEX, S.BLOOM_THRESHOLD),
      bloomBlur:      r.createProgram(S.VERTEX, S.BLOOM_BLUR),
      bloomComposite: r.createProgram(S.VERTEX, S.BLOOM_COMPOSITE),
      vignette:       r.createProgram(S.VERTEX, S.VIGNETTE),
      passthrough:    r.createProgram(S.VERTEX, S.PASSTHROUGH),
    };

    this.w = 0;
    this.h = 0;
    this._ghostIdx = 0;
  }

  // Call whenever canvas / video dimensions change.
  resize(w, h) {
    this.w = w;
    this.h = h;
    const bw = Math.max(1, Math.floor(w / 2));
    const bh = Math.max(1, Math.floor(h / 2));

    // Ping-pong FBOs for mid-pipeline passes (full resolution)
    this.fbo = [
      this.r.createFBO(w, h),
      this.r.createFBO(w, h),
    ];

    // Ghost accumulation FBOs (ping-pong so we never read+write same texture)
    this.ghostFbo = [
      this.r.createFBO(w, h),
      this.r.createFBO(w, h),
    ];

    // Bloom FBOs at half resolution
    this.bloomFbo = [
      this.r.createFBO(bw, bh),
      this.r.createFBO(bw, bh),
    ];

    this._ghostIdx = 0;
  }

  // ── Per-frame render ─────────────────────────────────────────────────────
  // webcamTex : WebGLTexture  — freshly uploaded webcam frame
  // u         : object        — normalised uniform values from UI
  // time      : float         — seconds from performance.now()
  render(webcamTex, u, time) {
    const r   = this.r;
    const p   = this.prog;
    const bw  = Math.max(1, Math.floor(this.w / 2));
    const bh  = Math.max(1, Math.floor(this.h / 2));

    // ── Ghost pass ────────────────────────────────────────────────────────
    // Read from the *other* ghost FBO (previous frame) to avoid feedback.
    const gWrite = this._ghostIdx;
    const gRead  = 1 - this._ghostIdx;
    r.drawQuad(p.ghost, {
      u_current:  webcamTex,
      u_previous: this.ghostFbo[gRead].tex,
      u_decay:    u.ghostDecay,
      u_enabled:  u.ghostEnabled,
    }, this.ghostFbo[gWrite]);
    this._ghostIdx = gRead; // next frame writes to the other slot

    // srcTex walks through the pipeline; dst alternates between fbo[0]/fbo[1]
    let srcTex   = this.ghostFbo[gWrite].tex;
    let pingpong = 0;

    const swap = () => {
      srcTex   = this.fbo[pingpong].tex;
      pingpong = 1 - pingpong;
    };

    // ── Chromatic aberration ──────────────────────────────────────────────
    r.drawQuad(p.chroma, {
      u_tex:     srcTex,
      u_amount:  u.chromaAmount,
      u_enabled: u.chromaEnabled,
    }, this.fbo[pingpong]);
    swap();

    // ── Glitch tearing ────────────────────────────────────────────────────
    r.drawQuad(p.glitch, {
      u_tex:       srcTex,
      u_time:      time,
      u_intensity: u.glitchIntensity,
      u_enabled:   u.glitchEnabled,
    }, this.fbo[pingpong]);
    swap();

    // ── Scanlines ─────────────────────────────────────────────────────────
    r.drawQuad(p.scanline, {
      u_tex:      srcTex,
      u_spacing:  u.scanlineSpacing,
      u_darkness: u.scanlineDarkness,
      u_enabled:  u.scanlineEnabled,
    }, this.fbo[pingpong]);
    swap();

    // ── VHS grain ─────────────────────────────────────────────────────────
    r.drawQuad(p.grain, {
      u_tex:     srcTex,
      u_time:    time,
      u_amount:  u.grainAmount,
      u_enabled: u.grainEnabled,
    }, this.fbo[pingpong]);
    swap();

    // ── Bloom (threshold → blur H → blur V → composite) ──────────────────
    const sceneBeforeBloom = srcTex; // reference stays valid through swap calls

    r.drawQuad(p.bloomThresh, {
      u_tex:       srcTex,
      u_threshold: u.bloomThreshold,
    }, this.bloomFbo[0]);

    r.drawQuad(p.bloomBlur, {
      u_tex:   this.bloomFbo[0].tex,
      u_dir:   [1.0, 0.0],
      u_texel: [1.0 / bw, 1.0 / bh],
    }, this.bloomFbo[1]);

    r.drawQuad(p.bloomBlur, {
      u_tex:   this.bloomFbo[1].tex,
      u_dir:   [0.0, 1.0],
      u_texel: [1.0 / bw, 1.0 / bh],
    }, this.bloomFbo[0]);

    // Composite bloom on top of the pre-bloom scene
    r.drawQuad(p.bloomComposite, {
      u_scene:    sceneBeforeBloom,
      u_bloom:    this.bloomFbo[0].tex,
      u_strength: u.bloomStrength,
      u_enabled:  u.bloomEnabled,
    }, this.fbo[pingpong]);
    swap();

    // ── CRT vignette + barrel → screen ───────────────────────────────────
    r.drawQuad(p.vignette, {
      u_tex:              srcTex,
      u_vignetteStrength: u.vignetteStrength,
      u_barrelAmount:     u.barrelAmount,
      u_enabled:          u.vignetteEnabled,
    }, null); // null = draw directly to canvas
  }
}
