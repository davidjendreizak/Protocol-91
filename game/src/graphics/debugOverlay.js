/**
 * Phase 0: Non-Intrusive Real-Time Graphics Profiler & Debug Overlay
 * Reads exact WebGL stats from renderer.info across BOTH passes (Main Scene + Viewmodel).
 * Toggle anytime with [F3]. Zero DOM work when hidden.
 */
export class GraphicsDebugOverlay {
  constructor(renderer, settings) {
    this.renderer = renderer;
    this.settings = settings;
    this.visible = !!settings.get('debugOverlay');

    // Rolling frame time history (60 samples for 1% low & sparkline)
    this.samples = new Float32Array(60);
    this.sampleIdx = 0;
    this.sampleCount = 0;
    this.accumTime = 0;
    this.accumFrames = 0;
    this.smoothedFps = 60;
    this.smoothedMs = 16.6;
    this.minFps = 60;

    // Pass breakdown captured per frame
    this.passStats = {
      mainCalls: 0,
      mainTris: 0,
      vmCalls: 0,
      vmTris: 0,
    };

    this._buildDOM();
    this.setVisible(this.visible);

    settings.subscribe((key, val) => {
      if (key === 'debugOverlay') this.setVisible(!!val);
    });
  }

  _buildDOM() {
    const el = document.createElement('div');
    el.id = 'gfx-debug-overlay';
    el.innerHTML = `
      <div class="gfx-dbg-header">
        <span class="gfx-dbg-title">GFX PROFILER</span>
        <span class="gfx-dbg-preset" id="gfx-dbg-preset">MEDIUM</span>
      </div>
      <div class="gfx-dbg-row gfx-dbg-perf">
        <span>FPS</span>
        <strong id="gfx-dbg-fps">60 (min 60)</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>FRAME TIME</span>
        <strong id="gfx-dbg-ms">16.6 ms</strong>
      </div>
      <canvas id="gfx-dbg-graph" width="196" height="28"></canvas>
      <div class="gfx-dbg-sep"></div>
      <div class="gfx-dbg-row">
        <span>DRAW CALLS</span>
        <strong id="gfx-dbg-calls">0 (W:0 + VM:0)</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>TRIANGLES</span>
        <strong id="gfx-dbg-tris">0</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>TEXTURES / GEOS</span>
        <strong id="gfx-dbg-mem">0 / 0</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>SHADERS</span>
        <strong id="gfx-dbg-progs">0</strong>
      </div>
      <div class="gfx-dbg-sep"></div>
      <div class="gfx-dbg-row">
        <span>BUFFER (DPR)</span>
        <strong id="gfx-dbg-res">0×0 (1.0x)</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>TONEMAP</span>
        <strong id="gfx-dbg-tm">AgX (1.04)</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>PBR / ANISO</span>
        <strong id="gfx-dbg-pbr">PHYS · 8x</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>IBL / SHDW</span>
        <strong id="gfx-dbg-ibl">SCIFI · 1024</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>POST FX</span>
        <strong id="gfx-dbg-post">BLM · GRD · AA4</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>ATMO FX</span>
        <strong id="gfx-dbg-atmo">RAYS · DUST · RIM</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>OPT / ADAPT</span>
        <strong id="gfx-dbg-opt">BATCH · OCCL · FULL</strong>
      </div>
      <div class="gfx-dbg-row">
        <span>ZONE</span>
        <strong id="gfx-dbg-zone">MAIN ROOM</strong>
      </div>
    `;
    document.body.appendChild(el);

    this.el = el;
    this.dom = {
      preset: el.querySelector('#gfx-dbg-preset'),
      fps: el.querySelector('#gfx-dbg-fps'),
      ms: el.querySelector('#gfx-dbg-ms'),
      calls: el.querySelector('#gfx-dbg-calls'),
      tris: el.querySelector('#gfx-dbg-tris'),
      mem: el.querySelector('#gfx-dbg-mem'),
      progs: el.querySelector('#gfx-dbg-progs'),
      res: el.querySelector('#gfx-dbg-res'),
      tm: el.querySelector('#gfx-dbg-tm'),
      pbr: el.querySelector('#gfx-dbg-pbr'),
      ibl: el.querySelector('#gfx-dbg-ibl'),
      post: el.querySelector('#gfx-dbg-post'),
      atmo: el.querySelector('#gfx-dbg-atmo'),
      opt: el.querySelector('#gfx-dbg-opt'),
      zone: el.querySelector('#gfx-dbg-zone'),
      graph: el.querySelector('#gfx-dbg-graph'),
    };
    this.gctx = this.dom.graph.getContext('2d');
  }

  setVisible(show) {
    this.visible = !!show;
    if (this.el) this.el.classList.toggle('hidden', !this.visible);
  }

  toggle() {
    const next = this.settings.toggle('debugOverlay');
    this.setVisible(next);
    return next;
  }

  /** Call once at the start of each frame before renderer.render() passes */
  beginFrame() {
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
  }

  /** Call right after main scene render, before viewmodel overlay render */
  markMainPassDone() {
    this.passStats.mainCalls = this.renderer.info.render.calls;
    this.passStats.mainTris = this.renderer.info.render.triangles;
  }

  /** Call at end of frame after all render passes */
  endFrame(dt, zoneLabel = 'MAIN ROOM', optLabel = '') {
    const totalCalls = this.renderer.info.render.calls;
    const totalTris = this.renderer.info.render.triangles;
    this.passStats.vmCalls = Math.max(0, totalCalls - this.passStats.mainCalls);
    this.passStats.vmTris = Math.max(0, totalTris - this.passStats.mainTris);

    const frameMs = Math.max(0.1, dt * 1000);
    this.samples[this.sampleIdx] = frameMs;
    this.sampleIdx = (this.sampleIdx + 1) % this.samples.length;
    if (this.sampleCount < this.samples.length) this.sampleCount++;

    this.accumTime += dt;
    this.accumFrames++;
    if (this.accumTime < 0.25) return;

    this.smoothedFps = this.accumFrames / this.accumTime;
    this.smoothedMs = (this.accumTime / this.accumFrames) * 1000;
    let maxMs = 0;
    for (let i = 0; i < this.sampleCount; i++) {
      if (this.samples[i] > maxMs) maxMs = this.samples[i];
    }
    this.minFps = maxMs > 0 ? 1000 / maxMs : this.smoothedFps;
    this.accumTime = 0;
    this.accumFrames = 0;

    if (!this.visible) return;

    const info = this.renderer.info;
    const dpr = this.renderer.getPixelRatio();
    const w = this.renderer.domElement.width;
    const h = this.renderer.domElement.height;
    const fpsRounded = Math.round(this.smoothedFps);

    this.dom.preset.textContent = String(this.settings.get('preset') || 'medium').toUpperCase();
    this.dom.fps.textContent = `${fpsRounded} (min ${Math.round(this.minFps)})`;
    this.dom.fps.className = fpsRounded < 35 ? 'gfx-bad' : (fpsRounded < 55 ? 'gfx-warn' : 'gfx-ok');
    this.dom.ms.textContent = `${this.smoothedMs.toFixed(1)} ms`;
    this.dom.calls.textContent = `${totalCalls} (W:${this.passStats.mainCalls} + VM:${this.passStats.vmCalls})`;
    this.dom.tris.textContent = totalTris.toLocaleString('de-DE');
    this.dom.mem.textContent = `${info.memory.textures} tex / ${info.memory.geometries} geo`;
    this.dom.progs.textContent = String(info.programs ? info.programs.length : 0);
    this.dom.res.textContent = `${w}×${h} (${dpr.toFixed(2)}x)`;
    this.dom.tm.textContent = `${this.settings.get('toneMapping') || 'AgX'} (${(this.renderer.toneMappingExposure || 1).toFixed(2)})`;
    const physLbl = this.settings.get('physicalMaterials') ? 'PHYS' : 'STD';
    const aniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.settings.get('anisotropy') || 8);
    this.dom.pbr.textContent = `${physLbl} · ${aniso}x`;
    const shdwTxt = this.settings.get('shadowsEnabled') ? `${this.settings.get('shadowMapSize') || 1024}px` : 'OFF';
    const giTxt = this.settings.get('lightmapsEnabled') ? 'GI' : 'NO-GI';
    this.dom.ibl.textContent = `${giTxt} · ${shdwTxt}`;
    if (!this.settings.get('postProcessing')) {
      this.dom.post.textContent = 'OFF (NATIVE)';
    } else {
      const tags = [];
      if (this.settings.get('aoEnabled')) tags.push('AO');
      if (this.settings.get('bloomEnabled')) tags.push('BLM');
      if (this.settings.get('colorGradingEnabled')) tags.push('GRD');
      tags.push(this.settings.get('aaMode') === 'smaa' ? 'SMAA' : 'AA4');
      this.dom.post.textContent = tags.join(' · ');
    }
    const atmoTags = [];
    if (this.settings.get('godraysEnabled')) atmoTags.push('RAYS');
    if (this.settings.get('dustMotesEnabled')) atmoTags.push('DUST');
    if (this.settings.get('rimHighlightEnabled')) atmoTags.push('RIM');
    this.dom.atmo.textContent = atmoTags.length > 0 ? atmoTags.join(' · ') : 'OFF';
    if (this.dom.opt && optLabel) this.dom.opt.textContent = optLabel;
    this.dom.zone.textContent = zoneLabel;

    this._drawSparkline();
  }

  _drawSparkline() {
    const ctx = this.gctx;
    const W = this.dom.graph.width;
    const H = this.dom.graph.height;
    ctx.clearRect(0, 0, W, H);

    // 60 FPS target line (16.67ms)
    const y60 = H - Math.min(H, (16.67 / 33.33) * H);
    ctx.strokeStyle = 'rgba(94, 238, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y60);
    ctx.lineTo(W, y60);
    ctx.stroke();

    const n = this.sampleCount;
    if (n < 2) return;
    const step = W / (this.samples.length - 1);
    for (let i = 0; i < n; i++) {
      const idx = (this.sampleIdx - n + i + this.samples.length) % this.samples.length;
      const ms = this.samples[idx];
      const barH = Math.max(1, Math.min(H, (ms / 33.33) * H));
      ctx.fillStyle = ms > 24 ? '#ff595e' : (ms > 17.5 ? '#ffbf69' : '#5eeeff');
      ctx.fillRect(i * step, H - barH, Math.max(1.5, step - 0.8), barH);
    }
  }
}
