// Default slider values (0–100 raw range)
const DEFAULTS = {
  chromaEnabled:    true,  chromaAmount:    40,
  glitchEnabled:    true,  glitchIntensity: 25,
  scanlineEnabled:  true,  scanlineDensity: 55, scanlineDarkness: 35,
  grainEnabled:     true,  grainAmount:     28,
  bloomEnabled:     true,  bloomThreshold:  55, bloomStrength: 45,
  vignetteEnabled:  true,  vignetteStrength: 50, barrelAmount: 18,
  ghostEnabled:     false, ghostDecay:      80,
};

export class UI {
  constructor() {
    this.state     = { ...DEFAULTS };
    this.chaosMode = false;
    this.bypassed  = false;
    this._wireToggles();
    this._wireSliders();
    this._wireActions();
  }

  // ── DOM wiring ───────────────────────────────────────────────────────────

  _wireToggles() {
    document.querySelectorAll('[data-toggle]').forEach(btn => {
      const key = btn.dataset.toggle + 'Enabled';
      btn.addEventListener('click', () => {
        this.state[key] = !this.state[key];
        btn.textContent = this.state[key] ? 'ON' : 'OFF';
        btn.classList.toggle('active', this.state[key]);
      });
    });
  }

  _wireSliders() {
    document.querySelectorAll('[data-param]').forEach(slider => {
      const param = slider.dataset.param;
      if (param in this.state) slider.value = this.state[param];
      slider.addEventListener('input', () => {
        this.state[param] = parseFloat(slider.value);
      });
    });
  }

  _wireActions() {
    document.getElementById('bypass-btn').addEventListener('click', () => {
      this.bypassed = !this.bypassed;
      const btn = document.getElementById('bypass-btn');
      btn.classList.toggle('active', this.bypassed);
      btn.textContent = this.bypassed ? 'BYPASS: ON' : 'BYPASS ALL';
      // Update toggle button visuals only — never mutate this.state so
      // individual settings are preserved when bypass is turned off.
      document.querySelectorAll('[data-toggle]').forEach(b => {
        const on = this.bypassed ? false : this.state[b.dataset.toggle + 'Enabled'];
        b.textContent = on ? 'ON' : 'OFF';
        b.classList.toggle('active', on);
      });
    });

    document.getElementById('chaos-btn').addEventListener('click', () => {
      this.chaosMode = !this.chaosMode;
      const btn = document.getElementById('chaos-btn');
      btn.classList.toggle('active', this.chaosMode);
      btn.textContent = this.chaosMode ? 'CHAOS: ON' : 'CHAOS MODE';
      if (this.chaosMode) {
        // Force all effects on
        const toggleKeys = Object.keys(this.state).filter(k => k.endsWith('Enabled'));
        toggleKeys.forEach(k => { this.state[k] = true; });
        document.querySelectorAll('[data-toggle]').forEach(b => {
          b.textContent = 'ON';
          b.classList.add('active');
        });
      }
    });

    document.getElementById('save-btn').addEventListener('click', () => {
      const canvas = document.getElementById('glcanvas');
      const a = document.createElement('a');
      a.download = `glitch-pop-${Date.now()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    });
  }

  // ── Uniform export ───────────────────────────────────────────────────────
  // Returns normalised values ready to pass directly to the pipeline.
  // `time` is seconds (from performance.now / 1000) — used for chaos animation.
  getUniforms(time) {
    if (this.chaosMode) return this._chaosUniforms(time);

    const s = this.state;
    const on = (key) => (!this.bypassed && s[key]) ? 1.0 : 0.0;
    return {
      // Toggles → 0.0 or 1.0 for GLSL mix() weight
      ghostEnabled:    on('ghostEnabled'),
      chromaEnabled:   on('chromaEnabled'),
      glitchEnabled:   on('glitchEnabled'),
      scanlineEnabled: on('scanlineEnabled'),
      grainEnabled:    on('grainEnabled'),
      bloomEnabled:    on('bloomEnabled'),
      vignetteEnabled: on('vignetteEnabled'),

      // Normalised values
      ghostDecay:       s.ghostDecay      / 100 * 0.93,        // 0 – 0.93
      chromaAmount:     s.chromaAmount    / 100 * 0.035,       // 0 – 0.035 UV units
      glitchIntensity:  s.glitchIntensity / 100,               // 0 – 1
      scanlineSpacing:  3.0 + (1 - s.scanlineDensity / 100) * 11.0, // 3 – 14 px
      scanlineDarkness: s.scanlineDarkness / 100 * 0.85,       // 0 – 0.85
      grainAmount:      s.grainAmount     / 100 * 0.18,        // 0 – 0.18
      bloomThreshold:   0.45 + s.bloomThreshold / 100 * 0.5,  // 0.45 – 0.95
      bloomStrength:    s.bloomStrength   / 100 * 2.5,         // 0 – 2.5
      vignetteStrength: s.vignetteStrength / 100 * 2.0,        // 0 – 2.0
      barrelAmount:     s.barrelAmount    / 100 * 0.35,        // 0 – 0.35
    };
  }

  // Animated chaos values — all effects pushed high with sine modulation
  _chaosUniforms(time) {
    const osc = (phase, speed, lo, hi) =>
      lo + (hi - lo) * (0.5 + 0.5 * Math.sin(time * speed + phase));

    return {
      ghostEnabled:    1.0,
      chromaEnabled:   1.0,
      glitchEnabled:   1.0,
      scanlineEnabled: 1.0,
      grainEnabled:    1.0,
      bloomEnabled:    1.0,
      vignetteEnabled: 1.0,

      ghostDecay:       osc(0.0, 0.5,  0.6,  0.92),
      chromaAmount:     osc(1.0, 2.1,  0.008, 0.035),
      glitchIntensity:  osc(2.0, 1.8,  0.35,  1.0),
      scanlineSpacing:  osc(3.0, 0.7,  3.0,  14.0),
      scanlineDarkness: osc(4.0, 1.3,  0.3,   0.85),
      grainAmount:      osc(5.0, 3.1,  0.06,  0.18),
      bloomThreshold:   osc(6.0, 0.9,  0.45,  0.85),
      bloomStrength:    osc(7.0, 1.6,  0.8,   2.5),
      vignetteStrength: osc(8.0, 0.8,  0.5,   2.0),
      barrelAmount:     osc(9.0, 1.1,  0.0,   0.3),
    };
  }
}
