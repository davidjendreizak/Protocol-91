import { t, getLang, setLang, translateDOM } from './i18n.js';
/**
 * UI Controller for BUNKER 09:
 * - Minimalist White In-Game HUD & Prompts (Alien: Isolation style)
 * - TAB Hexagonal Ring-Menü (BO3 Cybercore style)
 * - Fullscreen BO3 Menus: Title, Pause (Info / Settings / Quit), Inventory, Notes, Credits
 */
export class UIManager {
  constructor(audio, callbacks) {
    this.audio = audio;
    this.cb = callbacks;

    this.health = 100;
    this.maxHealth = 100;
    this.inventory = [];
    this.maxCarryWeight = 25.0;
    this.invFilter = 'all';
    this.selectedInvUid = null;

    // Collected Bunker Notes (accessible from TAB Ring-Menü -> Notizen)
    this.notes = [
      {
        id: 'entry',
        title: 'Einstiegsschacht',
        subtitle: 'Sektor 09 — Eingang',
        body: 'Der obere Schacht ist von außen vollständig verriegelt. Es gibt keinen Weg zurück nach oben. Einzige Möglichkeit ist der tiefere Sektor hinter der Sicherheitsschleuse.',
      },
      {
        id: 'terminal',
        title: 'Veltrax Bunker-Terminal',
        subtitle: 'Deepfield Research Lab',
        body: 'Auf dem Veltrax-Terminal liegen interne E-Mails und verschlüsselte Akten zu Projekt Counterweight. Der Zugangscode steht auf einer gelben Haftnotiz im Hauptraum. Um Schleuse Sektor 13 zu öffnen, muss der Wartungsdroide im Zwischengang mit der fehlenden Energiezelle aktiviert werden.',
      },
      {
        id: 'elevator',
        title: 'Aufzugschacht Floor -2',
        subtitle: 'Betriebsstatus',
        body: 'Mittlerer Aufzug blockiert. Wartungsleiter im Schacht führt hinab auf das Kabinendach. Die Notausstiegsluke oben auf dem Dach ist verschweißt — zum Öffnen wird ein Schneidbrenner benötigt.',
      },
    ];
    this.selectedNoteId = this.notes[0].id;

    this.el = {
      crosshair: document.getElementById('crosshair'),
      prompt: document.getElementById('interact-prompt'),
      promptKey: document.getElementById('prompt-key'),
      promptName: document.getElementById('prompt-name'),
      promptActions: document.getElementById('prompt-actions'),
      heldHint: document.getElementById('held-hint'),
      heldTitle: document.getElementById('held-title'),
      heldStowHint: document.getElementById('held-stow-hint'),
      computerBar: document.getElementById('computer-bar'),
      btnExitComputer: document.getElementById('btn-exit-computer'),
      hudHpFill: document.getElementById('hud-hp-fill'),
      hudStance: document.getElementById('pixel-stance'),
      pixelHud: document.getElementById('pixel-hud'),
      weaponHud: document.getElementById('weapon-hud'),
      weaponHudName: document.getElementById('weapon-hud-name'),
      weaponHudStatus: document.getElementById('weapon-hud-status'),
      weaponHudMag: document.getElementById('weapon-hud-mag'),
      weaponHudRes: document.getElementById('weapon-hud-res'),
      weaponHudSep: document.querySelector('.weapon-hud-sep'),
      weaponHudHints: document.querySelector('.weapon-hud-hints'),
      invOverlay: document.getElementById('inventory-overlay'),
      invGrid: document.getElementById('inv-grid'),
      invDetail: document.getElementById('inv-detail'),
      invWeight: document.getElementById('inv-weight-display'),
      invHp: document.getElementById('inv-hp-display'),
      btnCloseInv: document.getElementById('btn-close-inventory'),
      notesOverlay: document.getElementById('notes-overlay'),
      notesList: document.getElementById('notes-list'),
      notesDetail: document.getElementById('notes-detail'),
      btnCloseNotes: document.getElementById('btn-close-notes'),
      radialOverlay: document.getElementById('radial-overlay'),
      radialTitle: document.getElementById('radial-center-title'),
      radialDesc: document.getElementById('radial-center-desc'),
      menuOverlay: document.getElementById('menu-overlay'),
      btnPlay: document.getElementById('btn-play'),
      btnReturnTitle: document.getElementById('btn-return-title'),
      loadingStatus: document.getElementById('loading-status'),
      toastContainer: document.getElementById('toast-container'),
      fpsCounter: document.getElementById('fps-counter'),
      fpsVal: document.getElementById('fps-val'),
      fpsMs: document.getElementById('fps-ms'),
      setShadows: document.getElementById('set-shadows'),
      setPhysical: document.getElementById('set-physical'),
      setFog: document.getElementById('set-fog'),
      setPostFX: document.getElementById('set-postfx'),
      setBloom: document.getElementById('set-bloom'),
      setAO: document.getElementById('set-ao'),
      setGodrays: document.getElementById('set-godrays'),
      setDust: document.getElementById('set-dust'),
      setRim: document.getElementById('set-rim'),
      setOcclusion: document.getElementById('set-occlusion'),
      setAdaptive: document.getElementById('set-adaptive'),
      setCamMotion: document.getElementById('set-cam-motion'),
      setLightmaps: document.getElementById('set-lightmaps'),
      setSurfaceDetails: document.getElementById('set-surface-details'),
      setDebugOverlay: document.getElementById('set-debug-overlay'),
      setFps: document.getElementById('set-fps'),
      setExposure: document.getElementById('set-exposure'),
      setExposureVal: document.getElementById('set-exposure-val'),
      setFov: document.getElementById('set-fov'),
      setFovVal: document.getElementById('set-fov-val'),
      setSens: document.getElementById('set-sens'),
      setSensVal: document.getElementById('set-sens-val'),
      setVol: document.getElementById('set-vol'),
      setVolVal: document.getElementById('set-vol-val'),
      setDescTitle: document.getElementById('settings-desc-title'),
      setDescBody: document.getElementById('settings-desc-body'),
      btnFullscreen: document.getElementById('btn-fullscreen'),
      btnSettingsResume: document.getElementById('btn-settings-resume'),
      btnConfirmQuit: document.getElementById('btn-confirm-quit'),
      btnCancelQuit: document.getElementById('btn-cancel-quit'),
      quitHint: document.getElementById('quit-hint'),
      titleOverlay: document.getElementById('title-overlay'),
      titleLoading: document.getElementById('title-loading'),
      btnTitleContinue: document.getElementById('btn-title-continue'),
      btnTitleStart: document.getElementById('btn-title-start'),
      btnTitleSettings: document.getElementById('btn-title-settings'),
      btnTitleCredits: document.getElementById('btn-title-credits'),
      btnTitleQuit: document.getElementById('btn-title-quit'),
      titleQuitHint: document.getElementById('title-quit-hint'),
      creditsPanel: document.getElementById('credits-panel'),
      btnCloseCredits: document.getElementById('btn-close-credits'),
      fadeCurtain: document.getElementById('fade-curtain'),
      checkpointBanner: document.getElementById('checkpoint-banner'),
      checkpointSub: document.getElementById('checkpoint-sub'),
      chapterOutro: document.getElementById('chapter-outro'),
      btnOutroMenu: document.getElementById('btn-outro-menu'),
    };

    this._bindEvents();
    this.setHealth(85);
  }

  _bindEvents() {
    // Global crisp MENU_CLICK.mp3 sound for all Game Menu, Title Screen, Settings & Inventory buttons!
    document.addEventListener('click', (e) => {
      const target = e.target?.closest?.('button, .menu-tab, .seg-btn, .filter-chip, .bo3-btn, .title-btn');
      if (target) {
        this.audio.playMenuClick?.();
      }
    });

    this.el.btnPlay?.addEventListener('click', () => this.cb.onPlay());
    this.el.btnReturnTitle?.addEventListener('click', () => this.cb.onReturnToTitle?.());
    this.el.btnCloseInv?.addEventListener('click', () => this.cb.onCloseInventory());
    this.el.btnCloseNotes?.addEventListener('click', () => this.cb.onCloseNotes?.());
    this.el.btnExitComputer?.addEventListener('click', () => this.cb.onExitComputer());

    // TAB Hex Ring-Menü interactions
    document.querySelectorAll('.radial-hex').forEach((hex) => {
      hex.addEventListener('mouseenter', () => {
        document.querySelectorAll('.radial-hex').forEach((h) => h.classList.remove('active'));
        hex.classList.add('active');
        if (this.el.radialTitle) this.el.radialTitle.textContent = hex.dataset.title || '';
        if (this.el.radialDesc) this.el.radialDesc.textContent = hex.dataset.desc || '';
      });
      hex.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.playComputerClick();
        this.cb.onRadialSelect?.(hex.dataset.action);
      });
    });

    this.el.radialOverlay?.addEventListener('click', (e) => {
      if (e.target === this.el.radialOverlay) {
        this.cb.onCloseRadial?.();
      }
    });

    // Inventory category filters
    document.querySelectorAll('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        this.invFilter = chip.dataset.filter;
        this.renderInventory();
      });
    });

    // ESC Menu Tabs (INFO | EINSTELLUNGEN | BEENDEN)
    document.querySelectorAll('.menu-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.switchMenuTab(tab.dataset.tab);
      });
    });

    // BO3 Settings row hover updates right-side description panel
    document.querySelectorAll('.bo3-setting-row').forEach((row) => {
      row.addEventListener('mouseenter', () => {
        if (this.el.setDescTitle && row.dataset.title) {
          this.el.setDescTitle.textContent = row.dataset.title;
        }
        if (this.el.setDescBody && row.dataset.desc) {
          this.el.setDescBody.textContent = row.dataset.desc;
        }
      });
    });

    // Language selector (Deutsch / English)
    const langBtns = document.querySelectorAll('#set-lang .seg-btn');
    const syncLangBtns = () => langBtns.forEach((b) => b.classList.toggle('active', b.dataset.val === getLang()));
    langBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        setLang(btn.dataset.val);
        syncLangBtns();
        this.refreshLanguage?.();
        const row = btn.closest('.bo3-setting-row');
        if (row) {
          if (this.el.setDescTitle && row.dataset.title) this.el.setDescTitle.textContent = row.dataset.title;
          if (this.el.setDescBody && row.dataset.desc) this.el.setDescBody.textContent = row.dataset.desc;
        }
      });
    });
    syncLangBtns();
    translateDOM(document.body);

    // Settings controls
    document.querySelectorAll('#set-quality .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#set-quality .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onSettingChange?.('quality', btn.dataset.val);
      });
    });
    document.querySelectorAll('#set-tonemapping .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#set-tonemapping .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onSettingChange?.('toneMapping', btn.dataset.val);
      });
    });
    this.el.setExposure?.addEventListener('input', (e) => {
      const exp = Number(e.target.value) / 100;
      if (this.el.setExposureVal) this.el.setExposureVal.textContent = exp.toFixed(2);
      this.cb.onSettingChange?.('exposure', exp);
    });
    this.el.setShadows?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('shadows', e.target.checked);
    });
    this.el.setPhysical?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('physicalMaterials', e.target.checked);
    });
    this.el.setFog?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('fog', e.target.checked);
    });
    this.el.setPostFX?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('postProcessing', e.target.checked);
    });
    this.el.setBloom?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('bloom', e.target.checked);
    });
    this.el.setAO?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('ao', e.target.checked);
    });
    this.el.setGodrays?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('godrays', e.target.checked);
    });
    this.el.setDust?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('dustMotes', e.target.checked);
    });
    this.el.setRim?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('rimHighlight', e.target.checked);
    });
    this.el.setOcclusion?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('occlusionCulling', e.target.checked);
    });
    this.el.setAdaptive?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('adaptiveQuality', e.target.checked);
    });
    this.el.setCamMotion?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('cameraMotion', e.target.checked);
    });
    this.el.setLightmaps?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('lightmaps', e.target.checked);
    });
    this.el.setSurfaceDetails?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('surfaceDetails', e.target.checked);
    });
    this.el.setDebugOverlay?.addEventListener('change', (e) => {
      this.cb.onSettingChange?.('debugOverlay', e.target.checked);
    });
    this.el.setFps?.addEventListener('change', (e) => {
      this.el.fpsCounter?.classList.toggle('hidden', !e.target.checked);
    });
    this.el.setFov?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      this.el.setFovVal.textContent = `${v}°`;
      this.cb.onSettingChange?.('fov', v);
    });
    this.el.setSens?.addEventListener('input', (e) => {
      const mult = Number(e.target.value) / 100;
      this.el.setSensVal.textContent = `${mult.toFixed(1)}x`;
      this.cb.onSettingChange?.('sensitivity', mult);
    });
    this.el.setVol?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      this.el.setVolVal.textContent = `${v}%`;
      this.cb.onSettingChange?.('volume', v / 100);
    });
    this.el.btnFullscreen?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
    this.el.btnSettingsResume?.addEventListener('click', () => this.cb.onPlay());

    // Title Screen Buttons
    this.el.btnTitleContinue?.addEventListener('click', () => this.cb.onContinueFromTitle?.());
    this.el.btnTitleStart?.addEventListener('click', () => this.cb.onStartFromTitle?.());
    this.el.btnTitleSettings?.addEventListener('click', () => {
      this.el.creditsPanel?.classList.add('hidden');
      this.switchMenuTab('settings');
      this.el.menuOverlay.classList.remove('hidden');
    });
    this.el.btnTitleCredits?.addEventListener('click', () => {
      this.el.creditsPanel?.classList.remove('hidden');
    });
    this.el.btnCloseCredits?.addEventListener('click', () => {
      this.el.creditsPanel?.classList.add('hidden');
    });
    this.el.btnTitleQuit?.addEventListener('click', () => {
      window.close();
      if (this.el.titleQuitHint) {
        this.el.titleQuitHint.textContent = t('Tab schließen: Cmd+W / Strg+W');
      }
    });

    // Quit Tab actions
    this.el.btnCancelQuit?.addEventListener('click', () => this.switchMenuTab('info'));
    this.el.btnConfirmQuit?.addEventListener('click', () => {
      window.close();
      if (this.el.quitHint) {
        this.el.quitHint.textContent = t('Tab schließen: Cmd+W / Strg+W');
      }
    });
  }

  setTitleMode(active) {
    this.el.titleOverlay?.classList.toggle('hidden', !active);
    this.el.pixelHud?.classList.toggle('hidden', active);
    this.el.crosshair?.classList.toggle('hidden', active);
    if (active) {
      this.el.weaponHud?.classList.add('hidden');
      this.el.menuOverlay.classList.add('hidden');
      if (this.el.btnSettingsResume) this.el.btnSettingsResume.textContent = t('Zurück zum Hauptmenü');
    } else {
      if (this._weaponHudVisible) this.el.weaponHud?.classList.remove('hidden');
      if (this.el.btnSettingsResume) this.el.btnSettingsResume.textContent = t('Zurück ins Spiel');
    }
  }

  setWeaponHUD({ visible, equipped, inMag, reserve, reloading }) {
    this._weaponHudVisible = !!visible;
    if (!this.el.weaponHud) return;
    const hideBecauseTitle = !this.el.titleOverlay?.classList.contains('hidden');
    this.el.weaponHud.classList.toggle('hidden', !visible || hideBecauseTitle);
    this.el.weaponHud.classList.toggle('holstered', !equipped);
    this.el.weaponHud.classList.toggle('low-ammo', equipped && inMag <= 3 && inMag > 0);
    this.el.weaponHud.classList.toggle('empty-ammo', equipped && inMag === 0);
    if (this.el.weaponHudName) this.el.weaponHudName.textContent = 'PX-91 KINETIC';
    if (this.el.weaponHudMag) this.el.weaponHudMag.textContent = String(inMag).padStart(2, '0');
    if (this.el.weaponHudSep) this.el.weaponHudSep.textContent = '/';
    if (this.el.weaponHudRes) this.el.weaponHudRes.textContent = String(reserve).padStart(2, '0');
    if (this.el.weaponHudHints) {
      this.el.weaponHudHints.innerHTML = `<span>${t('1 PISTOLE')}</span><span>${t('2 GRAV-GUN')}</span><span>${t('LMB FEUER')}</span><span>${t('RMB ZIELEN')}</span><span>${t('R LADEN')}</span>`;
    }
    if (this.el.weaponHudStatus) {
      if (reloading) this.el.weaponHudStatus.textContent = t('NACHLADEN...');
      else if (!equipped) this.el.weaponHudStatus.textContent = t('VERSTAUT [1]');
      else if (inMag === 0) this.el.weaponHudStatus.textContent = t('LEER [R]');
      else this.el.weaponHudStatus.textContent = t('BEREIT');
    }
  }

  setGravGunHUD({ visible, equipped, status, holding, weightKg }) {
    this._weaponHudVisible = !!visible;
    if (!this.el.weaponHud) return;
    const hideBecauseTitle = !this.el.titleOverlay?.classList.contains('hidden');
    this.el.weaponHud.classList.toggle('hidden', !visible || hideBecauseTitle);
    this.el.weaponHud.classList.toggle('holstered', !equipped);
    this.el.weaponHud.classList.remove('low-ammo', 'empty-ammo');
    if (this.el.weaponHudName) this.el.weaponHudName.textContent = 'GX-91 GRAV-EMITTER';
    if (this.el.weaponHudStatus) this.el.weaponHudStatus.textContent = t(status || 'BEREIT');
    if (this.el.weaponHudMag) this.el.weaponHudMag.textContent = holding ? String(weightKg) : 'GRAV';
    if (this.el.weaponHudSep) this.el.weaponHudSep.textContent = holding ? 'KG' : '∞';
    if (this.el.weaponHudRes) this.el.weaponHudRes.textContent = holding ? 'LOCK' : 'SYNC';
    if (this.el.weaponHudHints) {
      this.el.weaponHudHints.innerHTML = `<span>${t('1 PISTOLE')}</span><span>${t('2 GRAV-GUN')}</span><span>${t('LMB HEBEN')}</span><span>${t('RMB SCHUBSEN')}</span><span>${t('RAD DISTANZ')}</span>`;
    }
  }

  pulseCrosshairShot() {
    if (!this.el.crosshair) return;
    this.el.crosshair.classList.remove('shot');
    void this.el.crosshair.offsetWidth;
    this.el.crosshair.classList.add('shot');
  }

  setCrosshairADS(isADS) {
    this.el.crosshair?.classList.toggle('ads', !!isADS);
  }

  syncExposureUI(exp) {
    if (this.el.setExposure) this.el.setExposure.value = String(Math.round(exp * 100));
    if (this.el.setExposureVal) this.el.setExposureVal.textContent = Number(exp).toFixed(2);
  }

  syncGraphicsUI(vals) {
    if (!vals) return;
    if (this.el.setPhysical) this.el.setPhysical.checked = !!vals.physicalMaterials;
    if (this.el.setShadows) this.el.setShadows.checked = !!vals.shadowsEnabled;
    if (this.el.setFog) this.el.setFog.checked = !!vals.fogEnabled;
    if (this.el.setPostFX) this.el.setPostFX.checked = !!vals.postProcessing;
    if (this.el.setBloom) this.el.setBloom.checked = !!vals.bloomEnabled;
    if (this.el.setAO) this.el.setAO.checked = !!vals.aoEnabled;
    if (this.el.setGodrays) this.el.setGodrays.checked = !!vals.godraysEnabled;
    if (this.el.setDust) this.el.setDust.checked = !!vals.dustMotesEnabled;
    if (this.el.setRim) this.el.setRim.checked = !!vals.rimHighlightEnabled;
    if (this.el.setOcclusion) this.el.setOcclusion.checked = !!vals.occlusionCulling;
    if (this.el.setAdaptive) this.el.setAdaptive.checked = !!vals.adaptiveQuality;
    if (this.el.setCamMotion) this.el.setCamMotion.checked = !!vals.cameraMotion;
    if (this.el.setLightmaps) this.el.setLightmaps.checked = !!vals.lightmapsEnabled;
    if (this.el.setSurfaceDetails) this.el.setSurfaceDetails.checked = !!vals.surfaceDetailsEnabled;
    if (this.el.setDebugOverlay) this.el.setDebugOverlay.checked = !!vals.debugOverlay;
    if (vals.exposure !== undefined) this.syncExposureUI(vals.exposure);
  }

  setFade(active) {
    this.el.fadeCurtain?.classList.toggle('active', !!active);
  }

  switchMenuTab(tabName) {
    document.querySelectorAll('.menu-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === tabName);
    });
    ['info', 'settings', 'quit'].forEach((id) => {
      const panel = document.getElementById(`menu-panel-${id}`);
      if (panel) panel.classList.toggle('hidden', id !== tabName);
    });
  }

  updateFPS(fps, ms) {
    if (!this.el.fpsVal || !this.el.fpsCounter) return;
    const rounded = Math.round(fps);
    this.el.fpsVal.textContent = String(rounded);
    this.el.fpsMs.textContent = `${ms.toFixed(1)} ms`;
    this.el.fpsCounter.classList.remove('fps-mid', 'fps-low');
    if (rounded < 30) this.el.fpsCounter.classList.add('fps-low');
    else if (rounded < 50) this.el.fpsCounter.classList.add('fps-mid');
  }

  setHasSave(hasSave) {
    this.el.btnTitleContinue?.classList.toggle('hidden', !hasSave);
    this.el.btnTitleStart?.classList.toggle('bo3-btn-primary', !hasSave);
  }

  setLoaded(ready, msg = '') {
    if (this.el.btnPlay) this.el.btnPlay.disabled = !ready;
    if (this.el.btnTitleStart) this.el.btnTitleStart.disabled = !ready;
    if (this.el.btnTitleContinue) this.el.btnTitleContinue.disabled = !ready;
    if (this.el.loadingStatus) this.el.loadingStatus.textContent = ready ? t('Bereit') : t(msg);
    if (this.el.titleLoading) this.el.titleLoading.textContent = ready ? '' : msg;
  }

  setHealth(val) {
    this.health = Math.max(0, Math.min(this.maxHealth, Math.round(val)));
    if (this.el.hudHpFill) {
      this.el.hudHpFill.style.width = `${(this.health / this.maxHealth) * 100}%`;
    }
    if (this.el.pixelHud) {
      this.el.pixelHud.classList.toggle('low-hp', this.health <= 45 && this.health > 25);
      this.el.pixelHud.classList.toggle('crit-hp', this.health <= 25);
    }
    if (this.el.invHp) this.el.invHp.textContent = `${this.health}%`;
  }

  heal(amount) {
    this.setHealth(this.health + amount);
    this.audio.playHeal();
  }

  damage(amount) {
    this.setHealth(this.health - amount);
    this.audio.playDamage();
  }

  showCheckpoint(label = 'FORTSCHRITT GESPEICHERT') {
    const el = this.el.checkpointBanner;
    if (!el) return;
    if (this.el.checkpointSub) this.el.checkpointSub.textContent = t(label);
    el.classList.remove('hidden');
    void el.offsetWidth;
    el.classList.add('visible');
    clearTimeout(this._cpTimer);
    this._cpTimer = setTimeout(() => {
      el.classList.remove('visible');
      setTimeout(() => el.classList.add('hidden'), 380);
    }, 3400);
  }

  showChapterOutro(show, onReturnMenu = null) {
    const el = this.el.chapterOutro;
    if (!el) return;
    if (this._outroKeyHandler) {
      window.removeEventListener('keydown', this._outroKeyHandler);
      this._outroKeyHandler = null;
    }
    el.onclick = null;
    clearTimeout(this._outroTimer);
    if (show) {
      el.classList.remove('hidden');
      void el.offsetWidth;
      el.classList.add('visible');
      // Arm click/key continuation once the fade-in has settled (prevents accidental instant skip)
      this._outroTimer = setTimeout(() => {
        const proceed = () => {
          el.onclick = null;
          if (this._outroKeyHandler) {
            window.removeEventListener('keydown', this._outroKeyHandler);
            this._outroKeyHandler = null;
          }
          onReturnMenu?.();
          el.classList.remove('visible');
          setTimeout(() => el.classList.add('hidden'), 1400);
        };
        el.onclick = proceed;
        this._outroKeyHandler = (e) => {
          if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') proceed();
        };
        window.addEventListener('keydown', this._outroKeyHandler);
      }, 2200);
    } else {
      el.classList.remove('visible');
      el.classList.add('hidden');
    }
  }

  setStance(crouching, jumping) {
    if (!this.el.hudStance) return;
    if (jumping) this.el.hudStance.textContent = t('SPRUNG');
    else if (crouching) this.el.hudStance.textContent = t('DUCKEN');
    else this.el.hudStance.textContent = t('STAND');
  }

  showMenu(show, isResume = false) {
    this.el.menuOverlay.classList.toggle('hidden', !show);
    if (isResume && this.el.btnPlay) this.el.btnPlay.textContent = t('Weiterspielen');
  }

  showRadial(show) {
    this.el.radialOverlay?.classList.toggle('hidden', !show);
  }

  showInventory(show) {
    this.el.invOverlay.classList.toggle('hidden', !show);
    if (show) this.renderInventory();
  }

  showNotes(show) {
    this.el.notesOverlay?.classList.toggle('hidden', !show);
    if (show) this.renderNotes();
  }

  setComputerMode(active) {
    this.el.computerBar.classList.toggle('hidden', !active);
    this.el.crosshair.classList.toggle('hidden', active);
    if (active) {
      this.hidePrompt();
      this.setHeldObject(null);
    }
  }

  setCrosshairState(state) {
    this.el.crosshair.classList.remove('active', 'heavy');
    if (state === 'active') this.el.crosshair.classList.add('active');
    else if (state === 'heavy') this.el.crosshair.classList.add('heavy');
  }

  // Alien: Isolation minimalist pure-white interaction prompt
  showPrompt(meta) {
    this.el.prompt.classList.remove('hidden');
    let mainAction = t(meta.label);
    if (meta.interactiveAction) {
      mainAction = t(meta.interactiveAction);
    } else if (meta.liftable) {
      mainAction = t('{label} aufheben', { label: t(meta.label) });
    } else {
      mainAction = t('{label} (zu schwer)', { label: t(meta.label) });
    }
    this.el.promptName.textContent = mainAction.toUpperCase();

    const sub = [];
    if (!meta.interactiveAction && meta.liftable && meta.storable) {
      sub.push(`<span><span class="prompt-key-circle">F</span> ${t('INS INVENTAR')}</span>`);
    }
    this.el.promptActions.innerHTML = sub.join('');
  }

  hidePrompt() {
    this.el.prompt.classList.add('hidden');
  }

  setHeldObject(meta) {
    if (!meta) {
      this.el.heldHint.classList.add('hidden');
      return;
    }
    this.el.heldHint.classList.remove('hidden');
    this.el.heldTitle.textContent = t(meta.label).toUpperCase();
    this.el.heldStowHint.classList.toggle('hidden', !meta.storable);
  }

  // Alien: Isolation top-center white-bar notification
  showToast(text, warn = false) {
    text = t(text);
    const div = document.createElement('div');
    div.className = `toast${warn ? ' warn' : ''}`;
    div.innerHTML = `
      <div class="toast-header">${warn ? t('HINWEIS') : t('MELDUNG')}</div>
      <div class="toast-body">${text}</div>
    `;
    this.el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.25s';
      setTimeout(() => div.remove(), 260);
    }, 2800);
  }

  getTotalWeight() {
    return this.inventory.reduce((sum, item) => sum + item.weight, 0);
  }

  addInventoryItem(entry) {
    if (this.getTotalWeight() + entry.weight > this.maxCarryWeight) {
      this.showToast('Inventar voll — maximale Traglast 25.0 kg erreicht.', true);
      return false;
    }
    this.inventory.push(entry);
    this.selectedInvUid = entry.uid;
    this.showToast(t('{label} ins Inventar gelegt.', { label: t(entry.label) }));
    return true;
  }

  renderInventory() {
    const totalW = this.getTotalWeight();
    if (this.el.invWeight) this.el.invWeight.textContent = `${totalW.toFixed(1)} / ${this.maxCarryWeight.toFixed(1)} KG`;
    if (this.el.invHp) this.el.invHp.textContent = `${this.health}%`;

    const list = this.inventory.filter((it) => this.invFilter === 'all' || it.category === this.invFilter);
    this.el.invGrid.innerHTML = '';

    // Always show a clean BO3-style grid (fill up to 15 slots with empty slots if fewer items)
    const minSlots = Math.max(15, list.length);
    for (let i = 0; i < minSlots; i++) {
      const item = list[i];
      const card = document.createElement('div');
      if (item) {
        card.className = `inv-card${item.uid === this.selectedInvUid ? ' selected' : ''}`;
        card.innerHTML = `
          <div class="inv-card-top">
            <span class="inv-card-wt">${item.weight.toFixed(1)} kg</span>
          </div>
          <div class="inv-card-name">${t(item.label)}</div>
        `;
        card.addEventListener('click', () => {
          this.selectedInvUid = item.uid;
          this.audio.playComputerClick();
          this.renderInventory();
        });
      } else {
        card.className = 'inv-card inv-card-empty';
      }
      this.el.invGrid.appendChild(card);
    }

    const sel = this.inventory.find((i) => i.uid === this.selectedInvUid);
    if (!sel) {
      this.el.invDetail.innerHTML = `
        <div class="inv-empty-detail">
          <div class="bo3-detail-title-bar">${t('KEIN GEGENSTAND GEWÄHLT')}</div>
          <p class="detail-desc">${t('Hebe Gegenstände im Bunker mit E auf und lege sie mit F ins Inventar.')}</p>
        </div>`;
      return;
    }

    this.el.invDetail.innerHTML = `
      <div class="detail-top-row">
        <div>
          <div class="bo3-detail-title-bar">${t(sel.label)}</div>
          <div class="detail-cat">${t(sel.catLabel)}</div>
        </div>
        <div class="bo3-score-box">
          <span>${t('GEWICHT')}</span>
          <strong>${sel.weight.toFixed(1)} kg</strong>
        </div>
      </div>
      <p class="detail-desc">${t(sel.description)}</p>
      <div class="detail-actions">
        ${sel.heal ? `<button id="inv-btn-use" class="bo3-btn bo3-btn-primary">${t('Benutzen (+{hp} HP)', { hp: sel.heal })}</button>` : ''}
        <button id="inv-btn-drop" class="bo3-btn">${t('Im Bunker ablegen')}</button>
      </div>`;

    const useBtn = document.getElementById('inv-btn-use');
    if (useBtn) {
      useBtn.addEventListener('click', () => {
        this.heal(sel.heal);
        this.inventory = this.inventory.filter((i) => i.uid !== sel.uid);
        this.selectedInvUid = this.inventory[0]?.uid || null;
        this.cb.onUseItem(sel);
        this.showToast(t('{label} benutzt (+{hp} HP)', { label: t(sel.label), hp: sel.heal }));
        this.renderInventory();
      });
    }
    const dropBtn = document.getElementById('inv-btn-drop');
    if (dropBtn) {
      dropBtn.addEventListener('click', () => {
        this.inventory = this.inventory.filter((i) => i.uid !== sel.uid);
        this.selectedInvUid = this.inventory[0]?.uid || null;
        this.cb.onDropItem(sel);
        this.showToast(t('{label} abgelegt.', { label: t(sel.label) }));
        this.renderInventory();
      });
    }
  }

  refreshLanguage() {
    try { this.renderInventory(); this.renderNotes(); } catch { /* ignore */ }
    this.setStance?.(false, false);
  }

  renderNotes() {
    if (!this.el.notesList || !this.el.notesDetail) return;
    this.el.notesList.innerHTML = '';

    for (const note of this.notes) {
      const btn = document.createElement('button');
      btn.className = `bo3-btn bo3-note-row${note.id === this.selectedNoteId ? ' active' : ''}`;
      btn.innerHTML = `<span>${t(note.title)}</span><span class="note-sub">${t(note.subtitle)}</span>`;
      btn.addEventListener('click', () => {
        this.selectedNoteId = note.id;
        this.audio.playComputerClick();
        this.renderNotes();
      });
      this.el.notesList.appendChild(btn);
    }

    const sel = this.notes.find((n) => n.id === this.selectedNoteId) || this.notes[0];
    this.el.notesDetail.innerHTML = `
      <div class="bo3-detail-title-bar">${t(sel.title)}</div>
      <div class="detail-cat">${t(sel.subtitle)}</div>
      <p class="detail-desc" style="margin-top: 18px; font-size: 15px; line-height: 1.75;">${t(sel.body)}</p>
    `;
  }
}
