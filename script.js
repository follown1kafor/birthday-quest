(function () {
  const C = window.QUEST_CONTENT;
  const app = document.getElementById('app');
  const STORAGE_KEY = 'quest_progress_v1';
  let currentScene = 0;
  let fxTimers = [];

  if (!C || !C.scenes) {
    console.error('content.js не загружен или содержит ошибку');
    return;
  }

  // =========================================================
  // 🎵 ГЛОБАЛЬНЫЙ МУЗЫКАЛЬНЫЙ ДВИЖОК + КНОПКА ВКЛ/ВЫКЛ
  // =========================================================
  const MusicEngine = (function () {
    const cfg = Object.assign({
      enabled: true,
      src: 'assets/audio/music.mp3',
      volume: 0.55,
      loop: true,
      useSynthFallback: true
    }, C.music || {});

    const PREF_KEY = 'quest_music_paused';
    let userPaused = localStorage.getItem(PREF_KEY) === '1';
    let gestureUnlocked = false;

    let audioEl = null;
    let btnEl = null;
    let useSynth = !cfg.src;
    let audioFailed = false;

    let audioCtx = null;
    let masterGain = null;
    let synthTimer = null;
    let synthRunning = false;
    let nextNoteTime = 0;
    let stepIndex = 0;

    const N = {
      C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
      C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
      C6: 1046.50, D6: 1174.66, E6: 1318.51, G6: 1567.98
    };

    const MELODY = [
      N.E5, N.G5, N.C6, N.G5,
      N.A5, N.F5, N.C5, N.F5,
      N.D5, N.F5, N.B5, N.F5,
      N.G5, N.E5, N.C5, 0,
      N.E5, N.G5, N.C6, N.E6,
      N.D6, N.B5, N.G5, N.B5,
      N.C6, N.A5, N.F5, N.A5,
      N.G5, N.E5, N.C5, 0
    ];
    const BASS = [
      N.C4, 0, N.C4, 0, N.F4, 0, N.F4, 0,
      N.G4, 0, N.G4, 0, N.C4, 0, N.C4, 0,
      N.C4, 0, N.C4, 0, N.G4, 0, N.G4, 0,
      N.F4, 0, N.F4, 0, N.C4, 0, N.G4, 0
    ];

    function injectStyles() {
      if (document.getElementById('music-engine-styles')) return;
      const st = document.createElement('style');
      st.id = 'music-engine-styles';
      st.textContent = `
        #top-controls {
          position: fixed;
          top: 12px;
          right: 12px;
          z-index: 10005;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        #bg-music-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          min-height: 38px;
          padding: 7px 14px;
          border-radius: 999px;
          background: rgba(7, 20, 27, 0.84);
          border: 1.5px solid rgba(92, 198, 195, 0.85);
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45), 0 0 14px rgba(92, 198, 195, 0.35);
          color: #fff;
          font-family: inherit;
          font-size: 0.82rem;
          font-weight: 700;
          cursor: pointer;
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          touch-action: manipulation;
          user-select: none;
          transition: transform 0.2s, border-color 0.2s, box-shadow 0.2s, background 0.2s;
        }
        #bg-music-btn:hover {
          transform: scale(1.04);
          border-color: #F7D070;
          box-shadow: 0 8px 22px rgba(0,0,0,0.5), 0 0 20px rgba(247, 208, 112, 0.5);
        }
        #bg-music-btn:active {
          transform: scale(0.96);
        }
        #bg-music-btn.playing {
          border-color: #F7D070;
          box-shadow: 0 6px 18px rgba(0,0,0,0.45), 0 0 18px rgba(247, 208, 112, 0.45);
          background: linear-gradient(135deg, rgba(30,107,115,0.9), rgba(7,20,27,0.9));
        }
        #bg-music-btn.paused {
          border-color: rgba(255, 92, 122, 0.75);
          box-shadow: 0 6px 18px rgba(0,0,0,0.45), 0 0 12px rgba(255, 92, 122, 0.3);
          opacity: 0.92;
        }
        #bg-music-btn .music-icon {
          font-size: 1rem;
          line-height: 1;
        }
        #bg-music-btn .music-text {
          white-space: nowrap;
        }
        .reset-btn {
          position: static !important;
          min-height: 38px;
          padding: 7px 14px !important;
          font-size: 0.82rem !important;
        }
        @media (max-width: 480px) {
          #top-controls {
            top: 8px;
            right: 8px;
            gap: 6px;
          }
          #bg-music-btn, .reset-btn {
            min-height: 34px;
            padding: 6px 10px !important;
            font-size: 0.75rem !important;
          }
        }
      `;
      document.head.appendChild(st);
    }

    function ensureCtx() {
      if (audioCtx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = Math.max(0.01, Math.min(0.8, cfg.volume * 0.45));
      masterGain.connect(audioCtx.destination);
    }

    function playSynthNote(freq, time, dur, type = 'triangle', vol = 0.13) {
      if (!freq || !audioCtx || !masterGain) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);

      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(vol, time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(time);
      osc.stop(time + dur + 0.04);
    }

    function scheduleSynth() {
      if (!audioCtx || audioCtx.state !== 'running' || !synthRunning || userPaused) return;
      const stepDur = 0.17;

      if (nextNoteTime < audioCtx.currentTime) {
        nextNoteTime = audioCtx.currentTime + 0.06;
      }

      while (nextNoteTime < audioCtx.currentTime + 0.3) {
        const idx = stepIndex % MELODY.length;
        const mel = MELODY[idx];
        const bass = BASS[idx];

        if (mel) {
          playSynthNote(mel, nextNoteTime, stepDur * 1.3, 'triangle', 0.13);
          if (idx % 4 === 0) {
            playSynthNote(mel * 2, nextNoteTime, stepDur * 0.85, 'sine', 0.055);
          }
        }
        if (bass) {
          playSynthNote(bass / 2, nextNoteTime, stepDur * 1.5, 'sine', 0.09);
        }

        nextNoteTime += stepDur;
        stepIndex++;
      }
    }

    function startSynth() {
      ensureCtx();
      if (!audioCtx) return;

      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }

      if (!synthTimer) {
        nextNoteTime = audioCtx.currentTime + 0.08;
        stepIndex = 0;
        synthRunning = true;
        scheduleSynth();
        synthTimer = setInterval(scheduleSynth, 80);
      }
      updateBtn();
    }

    function stopSynth() {
      synthRunning = false;
      if (synthTimer) {
        clearInterval(synthTimer);
        synthTimer = null;
      }
      if (audioCtx && audioCtx.state === 'running') {
        try { audioCtx.suspend(); } catch {}
      }
    }

    function isActuallyPlaying() {
      if (useSynth) {
        return !!(synthRunning && audioCtx && audioCtx.state === 'running');
      }
      return !!(audioEl && !audioEl.paused && !audioEl.ended);
    }

    function startAll() {
      if (userPaused || !gestureUnlocked) return;
      if (isActuallyPlaying()) { updateBtn(); return; }

      if (useSynth) {
        startSynth();
        return;
      }

      if (audioEl) {
        audioEl.volume = Math.max(0, Math.min(1, cfg.volume));
        audioEl.loop = cfg.loop !== false;
        const p = audioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => updateBtn()).catch(err => {
            console.warn('Не удалось воспроизвести MP3, включаем встроенную мелодию:', err);
            if (cfg.useSynthFallback !== false) {
              useSynth = true;
              startSynth();
            }
            updateBtn();
          });
        }
      } else if (cfg.useSynthFallback !== false) {
        useSynth = true;
        startSynth();
      }
      updateBtn();
    }

    function stopAll() {
      if (audioEl) {
        try { audioEl.pause(); } catch {}
      }
      stopSynth();
      updateBtn();
    }

    function toggle() {
      gestureUnlocked = true;
      if (isActuallyPlaying()) {
        userPaused = true;
        localStorage.setItem(PREF_KEY, '1');
        stopAll();
      } else {
        userPaused = false;
        localStorage.setItem(PREF_KEY, '0');
        startAll();
      }
    }

    function updateBtn() {
      if (!btnEl) return;
      const playing = isActuallyPlaying();

      btnEl.classList.toggle('playing', playing);
      btnEl.classList.toggle('paused', !playing);

      const icon = btnEl.querySelector('.music-icon');
      const text = btnEl.querySelector('.music-text');

      if (playing) {
        if (icon) icon.textContent = '🔊';
        if (text) text.textContent = 'Музыка вкл';
        btnEl.title = 'Отключить музыку';
      } else {
        if (icon) icon.textContent = '🔇';
        if (text) text.textContent = 'Музыка выкл';
        btnEl.title = 'Включить музыку';
      }
    }

    function initAudioObj() {
      const src = cfg.src ? String(cfg.src).trim() : '';
      if (!src) {
        useSynth = true;
        return;
      }

      audioEl = new Audio();
      audioEl.loop = cfg.loop !== false;
      audioEl.volume = Math.max(0, Math.min(1, cfg.volume));
      audioEl.preload = 'auto';
      audioEl.src = src;

      audioEl.addEventListener('canplaythrough', () => {
        audioFailed = false;
        useSynth = false;
        if (gestureUnlocked && !userPaused) startAll();
        updateBtn();
      }, { once: true });

      audioEl.addEventListener('error', () => {
        if (audioFailed) return;
        audioFailed = true;
        console.warn('Файл музыки не найден (' + src + '), включаем встроенную мелодию.');
        if (cfg.useSynthFallback !== false) {
          useSynth = true;
          if (gestureUnlocked && !userPaused) startSynth();
        }
        updateBtn();
      }, { once: true });
    }

    function mountButton() {
      injectStyles();

      let topControls = document.getElementById('top-controls');
      if (!topControls) {
        topControls = document.createElement('div');
        topControls.id = 'top-controls';
        document.body.appendChild(topControls);
      }

      const existingReset = document.querySelector('.reset-btn');
      if (existingReset && existingReset.parentNode !== topControls) {
        topControls.appendChild(existingReset);
      }

      btnEl = document.getElementById('bg-music-btn');
      if (!btnEl) {
        btnEl = document.createElement('button');
        btnEl.id = 'bg-music-btn';
        btnEl.type = 'button';
        btnEl.setAttribute('aria-label', 'Включить или выключить музыку');
        btnEl.innerHTML = `
          <span class="music-icon">🔇</span>
          <span class="music-text">Музыка выкл</span>
        `;
        topControls.insertBefore(btnEl, topControls.firstChild);
      }

      btnEl.onclick = (e) => {
        e.stopPropagation();
        toggle();
      };

      updateBtn();
    }

    function init() {
      initAudioObj();
      mountButton();

      if (audioEl && audioEl.readyState >= 3 && !audioFailed) {
        useSynth = false;
      }

      const unlockHandler = (e) => {
        if (gestureUnlocked) return;
        if (e && e.target && e.target.closest && e.target.closest('#bg-music-btn')) {
          gestureUnlocked = true;
          return;
        }
        gestureUnlocked = true;
        window.removeEventListener('pointerdown', unlockHandler);
        window.removeEventListener('touchstart', unlockHandler);
        window.removeEventListener('keydown', unlockHandler);
        if (!userPaused && cfg.enabled !== false) startAll();
      };

      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('touchstart', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler);
    }

    return { init, toggle };
  })();

  // ===== ТЕМА =====
  function applyTheme() {
    const t = C.theme || {};
    document.documentElement.style.setProperty('--primary', t.primary || '#5CC6C3');
    document.documentElement.style.setProperty('--secondary', t.secondary || '#1E6B73');
    document.documentElement.style.setProperty('--accent', t.accent || '#F7D070');
    document.documentElement.style.setProperty('--bg', t.background || '');
  }

  // ===== ПРОГРЕСС =====
  function saveProgress() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ scene: currentScene }));
  }
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY))?.scene || 0; }
    catch { return 0; }
  }
  function resetProgress() {
    localStorage.removeItem(STORAGE_KEY);
    currentScene = 0;
    render();
  }

  // ===== УТИЛИТЫ =====
  function toast(msg, type = '') {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.className = 'toast show ' + type;
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function lightbox(src) {
    const lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.innerHTML = `<img src="${src}">`;
    lb.onclick = () => lb.remove();
    document.body.appendChild(lb);
  }

  function confetti() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = innerWidth; canvas.height = innerHeight;
    const palette = ['#5CC6C3', '#F7D070', '#FFFFFF', '#1E6B73', '#A8F0ED'];
    const pieces = Array.from({ length: 200 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height,
      w: 6 + Math.random() * 8,
      h: 8 + Math.random() * 8,
      color: palette[Math.floor(Math.random() * palette.length)],
      vy: 2 + Math.random() * 4,
      vx: -2 + Math.random() * 4,
      rot: Math.random() * Math.PI,
      vr: -0.2 + Math.random() * 0.4
    }));
    let frames = 0;
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        p.vy += 0.05;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h);
        ctx.restore();
      });
      frames++;
      if (frames < 400) requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    draw();
  }

  // ===== ФОНОВЫЕ ЭФФЕКТЫ =====
  function initBackgroundFX() {
    fxTimers.forEach(clearInterval);
    fxTimers = [];

    let layer = document.getElementById('bg-fx-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'bg-fx-layer';
      document.body.appendChild(layer);
    }
    layer.innerHTML = `
      <div class="pantone-glow g1"></div>
      <div class="pantone-glow g2"></div>
      <div class="pantone-glow g3"></div>
      <div class="festive-grid"></div>
    `;

    if (C.theme?.animations === false) return;
    const fx = C.effects || {};
    const isMobile = window.innerWidth < 640;

    // 1) Прыгающие мартышки
    if (fx.monkeys !== false) {
      const monkeys = ['🐒', '🐵', '🙈', '🙉', '🙊'];
      const spawnMonkey = () => {
        const m = document.createElement('div');
        m.className = 'fx-monkey';
        m.textContent = monkeys[Math.floor(Math.random() * monkeys.length)];
        m.style.left = (Math.random() * 86 + 4) + 'vw';
        m.style.top = (Math.random() * 78 + 8) + 'vh';
        m.style.fontSize = (isMobile ? 24 + Math.random() * 16 : 32 + Math.random() * 24) + 'px';
        m.style.animationDelay = (Math.random() * 1.5) + 's';
        layer.appendChild(m);
        setTimeout(() => m.remove(), 4500);
      };
      spawnMonkey();
      fxTimers.push(setInterval(spawnMonkey, isMobile ? 1700 : 1300));
    }

    // 2) Падающие бананы
    if (fx.bananas !== false) {
      fxTimers.push(setInterval(() => {
        const b = document.createElement('div');
        b.className = 'fx-banana';
        b.textContent = '🍌';
        b.style.left = (Math.random() * 92) + 'vw';
        const dur = 5 + Math.random() * 4;
        b.style.animationDuration = dur + 's';
        b.style.fontSize = (isMobile ? 20 + Math.random() * 14 : 26 + Math.random() * 20) + 'px';
        layer.appendChild(b);
        setTimeout(() => b.remove(), dur * 1000 + 200);
      }, isMobile ? 1900 : 1500));
    }

    // 3) Падающие GIF Рикардо
    let ricardoUrls = [];
    if (Array.isArray(fx.ricardoGifs)) {
      ricardoUrls = fx.ricardoGifs
        .flatMap(item => String(item).split(/[\s,;]+/))
        .map(s => s.trim())
        .filter(Boolean);
    }
    if (!ricardoUrls.length) {
      ricardoUrls = [
        'https://media.giphy.com/media/26tn33aiTi1jkl6H6/giphy.gif',
        'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif'
      ];
    }

    ricardoUrls.forEach(url => {
      const pre = new Image();
      pre.src = url;
    });

    if (fx.ricardo !== false) {
      let ricardoCounter = 0;
      fxTimers.push(setInterval(() => {
        const url = ricardoUrls[ricardoCounter % ricardoUrls.length];
        ricardoCounter++;

        const wrap = document.createElement('div');
        wrap.style.position = 'absolute';
        wrap.style.top = '-110px';
        wrap.style.left = (Math.random() * 84) + 'vw';
        const dur = 7 + Math.random() * 5;
        wrap.style.animation = `ricardoFall ${dur}s linear forwards`;

        const size = (isMobile ? 46 + Math.random() * 18 : 60 + Math.random() * 26) + 'px';
        const img = document.createElement('img');
        img.src = url;
        img.alt = 'Ricardo';
        img.style.position = 'static';
        img.style.width = size;
        img.style.height = size;
        img.style.borderRadius = '16px';
        img.style.objectFit = 'cover';
        img.style.border = '2px solid #F7D070';
        img.style.boxShadow = '0 0 18px rgba(92,198,195,0.7)';
        img.onerror = () => {
          wrap.innerHTML = `<div class="fx-ricardo-fallback" style="position:static;width:${size};height:${size};font-size:${isMobile ? 24 : 34}px;">💃</div>`;
        };
        wrap.appendChild(img);
        layer.appendChild(wrap);
        setTimeout(() => wrap.remove(), dur * 1000 + 300);
      }, isMobile ? 2800 : 2200));
    }

    // 4) Новогодние и праздничные частицы
    if (fx.festive !== false) {
      const icons = ['❄️', '✨', '🌟', '🎈', '🎁', '🎂', '🥂', '🎄'];
      fxTimers.push(setInterval(() => {
        const f = document.createElement('div');
        f.className = 'fx-festive';
        f.textContent = icons[Math.floor(Math.random() * icons.length)];
        f.style.left = (Math.random() * 95) + 'vw';
        const dur = 6 + Math.random() * 5;
        f.style.animationDuration = dur + 's';
        f.style.fontSize = (isMobile ? 15 + Math.random() * 12 : 18 + Math.random() * 18) + 'px';
        layer.appendChild(f);
        setTimeout(() => f.remove(), dur * 1000 + 200);
      }, isMobile ? 800 : 550));
    }
  }

  // ===== ГАЛЕРЕЯ =====
  function renderGallery(list) {
    if (!list || !list.length) return '';
    return `<div class="gallery">${list.map(g => `
      <div class="gallery-item">
        <img src="${g.src}" alt="">
        ${g.caption ? `<div class="caption">${g.caption}</div>` : ''}
      </div>`).join('')}</div>`;
  }
  function bindGallery() {
    document.querySelectorAll('.gallery-item img').forEach(img => {
      img.onclick = () => lightbox(img.src);
    });
  }

  // ===== ПОСЛЕДОВАТЕЛЬНЫЕ 3D-КАРТОЧКИ (только фото) =====
  function renderFlipCardsSection(cards) {
    if (!Array.isArray(cards) || !cards.length) return '';
    const limited = cards.slice(0, 4);
    return `
      <div class="flip-section">
        <div class="flip-progress" id="flipProgress">ЖМАЙ 1 из ${limited.length} • ТЫЧЬ</div>
        <div class="flip-stage" id="flipStage"></div>
        <div class="flip-done" id="flipDone">
          <p>✨ Все секреты открыты! ✨</p>
          <button class="btn" id="replayFlip">🔄 Показать карточки ещё раз</button>
        </div>
      </div>`;
  }

  function initFlipSequence(cards) {
    const stage = document.getElementById('flipStage');
    const progressEl = document.getElementById('flipProgress');
    const doneEl = document.getElementById('flipDone');
    const replayBtn = document.getElementById('replayFlip');

    if (!stage || !progressEl || !Array.isArray(cards) || !cards.length) return;

    const limited = cards.slice(0, 4);
    let index = 0;
    let isAnimating = false;

    function updateProgress() {
      progressEl.textContent = index < limited.length
        ? `ЖМАЙ ${index + 1} из ${limited.length} • ТЫЧЬ`
        : `Все карточки просмотрены (${limited.length}/${limited.length})`;
    }

    function showCard(i) {
      stage.innerHTML = '';
      doneEl.classList.remove('show');

      const c = limited[i];
      const cardEl = document.createElement('div');
      const animIndex = i % 4;
      cardEl.className = `flip-stage-card enter-anim-${animIndex}`;
      cardEl.setAttribute('role', 'button');
      cardEl.setAttribute('tabindex', '0');

      // Только фото спереди и только фото сзади — без текстовых плашек
      cardEl.innerHTML = `
        <div class="flip-card-inner">
          <div class="flip-card-front">
            ${c.frontImg ? `<img src="${c.frontImg}" alt="">` : `<div class="flip-placeholder">📸</div>`}
          </div>
          <div class="flip-card-back">
            ${c.backImg ? `<img src="${c.backImg}" alt="">` : `<div class="flip-placeholder">📸</div>`}
          </div>
        </div>`;

      stage.appendChild(cardEl);
      updateProgress();

      const handleActivate = () => {
        if (isAnimating || !cardEl) return;

        if (!cardEl.classList.contains('flipped')) {
          cardEl.classList.add('flipped');
        } else {
          isAnimating = true;
          cardEl.classList.remove('flipped');

          setTimeout(() => {
            cardEl.classList.add('leaving');
            setTimeout(() => {
              index++;
              isAnimating = false;
              if (index < limited.length) {
                showCard(index);
              } else {
                stage.innerHTML = '';
                progressEl.textContent = '';
                doneEl.classList.add('show');
                confetti();
              }
            }, 460);
          }, 500);
        }
      };

      cardEl.addEventListener('click', handleActivate);
      cardEl.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleActivate();
        }
      });
    }

    if (replayBtn) {
      replayBtn.onclick = () => {
        if (isAnimating) return;
        index = 0;
        showCard(0);
      };
    }

    showCard(0);
  }

  // ===== СЦЕНА 1 =====
  function renderScene1() {
    const s = C.scenes.scene1;
    const hasFlip = Array.isArray(s.flipCards) && s.flipCards.length > 0;
    const hasMainPhoto = !!s.photo;

    app.innerHTML = `
      <div class="scene scene1-scene">
        <div class="gift-header-banner">
          ${hasMainPhoto ? `
            <div class="gift-header-photo" id="heroPhotoBanner" title="Нажми, чтобы увеличить фото">
              <img src="${s.photo}" alt="hero">
              <div class="gift-header-badge">🎂 </div>
              <div class="gift-header-zoom" aria-hidden="true">🔍</div>
            </div>
          ` : `
            <div class="gift-header-photo gift-header-placeholder" id="heroPhotoBanner">
              <span>🎁✨</span>
              <div style="font-size:0.95rem;opacity:0.85;text-align:center;padding:0 14px;">Добавь главное фото в редакторе</div>
            </div>
          `}
          <div class="gift-header-caption">
            <h1>${C.meta.greeting}</h1>
            <p class="hero-subtitle">${s.greetingText || C.meta.subtitle}</p>
          </div>
        </div>

        ${hasFlip ? renderFlipCardsSection(s.flipCards) : ''}

        <div class="hero-cta">
          <button class="btn btn-primary" id="startBtn">${s.buttonText || '🎪 Начать операцию'}</button>
        </div>

        ${s.gallery && s.gallery.length ? `
          <div class="scene1-secondary">
            ${renderGallery(s.gallery)}
          </div>` : ''}
      </div>`;

    document.getElementById('startBtn').onclick = () => goTo(1);
    if (hasMainPhoto) {
      document.getElementById('heroPhotoBanner')?.addEventListener('click', () => lightbox(s.photo));
    }
    initFlipSequence(s.flipCards || []);
    bindGallery();
  }

  // ===== СЦЕНА 2 =====
  function renderScene2() {
    const s = C.scenes.scene2;
    const scenePhoto = s.chefPhoto || s.sceneImage || '';
    let selected = new Set();
    const correctCount = s.ingredients.filter(i => i.correct).length;

    app.innerHTML = `
      <div class="scene">
        <h2>${s.title}</h2>

        ${scenePhoto ? `
          <div style="text-align:center;margin:10px 0 16px;">
            <div class="photo-frame" style="display:inline-block;">
              <img src="${scenePhoto}" alt="" id="scene2Photo"
                   style="max-width:min(420px, 86vw); max-height:270px; object-fit:cover; border-radius:16px;">
            </div>
          </div>` : ''}

        <p style="text-align:center;font-size:1.02rem;margin-bottom:16px;padding:0 6px;">${s.subtitle}</p>

        <div class="pot" id="pot">🍲<span class="steam">💨</span></div>
        <div class="ingredients-grid" id="ingredients">
          ${s.ingredients.map(ing => `
            <div class="ingredient-card" data-id="${ing.id}">
              ${ing.img ? `<img src="${ing.img}" alt="${ing.name}">` : `<span class="emoji">${ing.emoji || '🍽'}</span>`}
              <div class="name">${ing.name}</div>
            </div>`).join('')}
        </div>
        <div id="scene2-next" style="text-align:center;margin-top:18px;"></div>
      </div>`;

    const photoEl = document.getElementById('scene2Photo');
    if (photoEl) photoEl.onclick = () => lightbox(scenePhoto);

    document.querySelectorAll('.ingredient-card').forEach(card => {
      card.onclick = () => {
        if (selected.has(card.dataset.id)) return;
        const ing = s.ingredients.find(i => i.id === card.dataset.id);
        if (ing.correct) {
          selected.add(ing.id);
          card.classList.add('selected');
          toast(`✅ ${ing.name} добавлен!`, 'success');
          if (selected.size === correctCount) {
            toast(s.successMessage || 'Суп готов!', 'success');
            confetti();
            document.getElementById('scene2-next').innerHTML = `<button class="btn btn-primary" id="next2">➡ Дальше</button>`;
            document.getElementById('next2').onclick = () => goTo(2);
          }
        } else {
          toast(s.wrongMessage || 'Не то!', 'error');
          card.style.animation = 'shake 0.4s';
          setTimeout(() => card.style.animation = '', 400);
        }
      };
    });
  }

  // ===== СЦЕНА 3 =====
  function renderScene3() {
    const s = C.scenes.scene3;
    app.innerHTML = `
      <div class="scene" style="text-align:center;">
        <h2>${s.title}</h2>
        <div class="chat-container">
          ${s.chatImage ? `<img src="${s.chatImage}" alt="chat">` : `<div class="card">Загрузите изображение переписки в редакторе</div>`}
          ${s.chatImage ? `<div class="chat-blur" style="left:${s.blurX}%;top:${s.blurY}%;width:${s.blurW}%;height:${s.blurH}%;"></div>` : ''}
        </div>
        <p style="margin:14px 0;color:var(--accent);padding:0 8px;">💡 Подсказка: ${s.hint}</p>
        <div class="chat-input-row" style="max-width:500px;margin:0 auto;">
          <input type="text" id="answerInput" placeholder="Введи слово...">
          <button class="btn" id="checkBtn">Проверить</button>
        </div>
        <div id="scene3-next" style="margin-top:14px;"></div>
      </div>`;

    document.getElementById('checkBtn').onclick = () => {
      const val = document.getElementById('answerInput').value.trim().toLowerCase();
      if (val === s.answer.toLowerCase()) {
        toast(s.successMessage || 'Верно!', 'success');
        confetti();
        document.getElementById('scene3-next').innerHTML = `<button class="btn btn-primary" id="next3">➡ Дальше</button>`;
        document.getElementById('next3').onclick = () => goTo(3);
      } else {
        toast(s.wrongMessage || 'Не то!', 'error');
      }
    };
  }

  // ===== СЦЕНА 4 =====
  function renderScene4() {
    const s = C.scenes.scene4;
    let qi = 0;

    function showQuestion() {
      if (qi >= s.questions.length) {
        app.innerHTML = `<div class="scene"><h2>🏆 Все вопросы пройдены!</h2>
          <div style="text-align:center;margin-top:26px;">
            <button class="btn btn-primary" id="next4">➡ Дальше</button>
          </div></div>`;
        document.getElementById('next4').onclick = () => goTo(4);
        return;
      }
      const q = s.questions[qi];
      const sceneImg = qi === 0 && s.sceneImage ? `
        <div style="text-align:center;margin-bottom:18px;">
          <div class="photo-frame" style="display:inline-block;">
            <img src="${s.sceneImage}" alt="" class="scene4-img" style="max-width:min(320px, 82vw);">
          </div>
          ${s.sceneImageCaption ? `<div style="margin-top:8px;color:var(--accent);">${s.sceneImageCaption}</div>` : ''}
        </div>` : '';

      const qImg = q.image ? `
        <div style="text-align:center;margin-bottom:14px;">
          <img src="${q.image}" alt="" class="scene4-img" style="max-width:100%;max-height:240px;border-radius:12px;border:2px solid var(--accent);cursor:zoom-in;">
          ${q.imageCaption ? `<div style="margin-top:6px;color:var(--accent);font-size:0.92rem;">${q.imageCaption}</div>` : ''}
        </div>` : '';

      app.innerHTML = `
        <div class="scene">
          <h2>${s.title}</h2>
          <p style="text-align:center;">Вопрос ${qi + 1} из ${s.questions.length}</p>
          ${sceneImg}
          <div class="card question-card">
            <div class="question-text">${q.text}</div>
            ${qImg}
            <div class="options">
              ${q.options.map((opt, i) => `<button class="option-btn" data-i="${i}">${opt}</button>`).join('')}
            </div>
          </div>
        </div>`;

      document.querySelectorAll('.scene4-img').forEach(img => {
        img.onclick = () => lightbox(img.src);
      });

      document.querySelectorAll('.option-btn').forEach(btn => {
        btn.onclick = () => {
          const i = +btn.dataset.i;
          if (i === q.correctIndex) {
            btn.classList.add('correct');
            confetti();
            toast('✅ Верно!', 'success');
            setTimeout(() => { qi++; showQuestion(); }, 900);
          } else {
            btn.classList.add('wrong');
            toast('🤡 Не то!', 'error');
            setTimeout(() => btn.classList.remove('wrong'), 600);
          }
        };
      });
    }
    showQuestion();
  }

  // ===== СЦЕНА 5 (кнопка Дальше сверху над фото) =====
  function renderScene5() {
    const s = C.scenes.scene5;
    let found = new Set();

    if (!s.img1 || !s.img2) {
      app.innerHTML = `<div class="scene"><h2>${s.title}</h2>
        <div class="card" style="text-align:center;">Загрузите две картинки в редакторе для сцены 5</div>
      </div>`;
      return;
    }

    app.innerHTML = `
      <div class="scene">
        <h2>${s.title}</h2>
        <p style="text-align:center;">${s.subtitle || ''}</p>
        <div class="progress-bar"><div class="progress-bar-fill" id="progFill" style="width:0%"></div></div>
        <p style="text-align:center;margin-bottom:6px;" id="progText">Найдено: 0 / ${s.differences.length}</p>

        <div id="scene5-next" style="text-align:center;margin:4px 0 12px;"></div>

        <div class="diff-container">
          <div class="diff-image-wrap" id="img1Wrap"><img src="${s.img1}" id="img1"></div>
          <div class="diff-image-wrap" id="img2Wrap"><img src="${s.img2}" id="img2"></div>
        </div>

        <div style="text-align:center;margin-top:14px;">
          <button class="btn" id="resetDiff">🔄 Сброс</button>
        </div>
      </div>`;

    function handleClick(e, wrap) {
      const img = wrap.querySelector('img');
      const rect = img.getBoundingClientRect();
      const clientX = e.clientX ?? e.touches?.[0]?.clientX;
      const clientY = e.clientY ?? e.touches?.[0]?.clientY;
      if (clientX == null || clientY == null) return;

      const x = ((clientX - rect.left) / rect.width) * 100;
      const y = ((clientY - rect.top) / rect.height) * 100;

      for (let i = 0; i < s.differences.length; i++) {
        if (found.has(i)) continue;
        const d = s.differences[i];
        const dist = Math.hypot(x - d.x, y - d.y);
        if (dist <= d.r) {
          found.add(i);
          document.querySelectorAll('.diff-image-wrap').forEach(w => {
            const hs = document.createElement('div');
            hs.className = 'diff-hotspot';
            hs.style.left = (d.x - d.r) + '%';
            hs.style.top = (d.y - d.r) + '%';
            hs.style.width = (d.r * 2) + '%';
            hs.style.height = (d.r * 2) + '%';
            w.appendChild(hs);
          });
          updateProgress();
          toast(`🎯 Найдено ${found.size}/${s.differences.length}`, 'success');
          return;
        }
      }
      toast(s.wrongMessage || 'Мимо!', 'error');
    }

    function updateProgress() {
      const pct = (found.size / s.differences.length) * 100;
      document.getElementById('progFill').style.width = pct + '%';
      document.getElementById('progText').textContent = `Найдено: ${found.size} / ${s.differences.length}`;
      if (found.size === s.differences.length) {
        confetti();
        toast('🎉 Все отличия найдены!', 'success');
        document.getElementById('scene5-next').innerHTML =
          `<button class="btn btn-primary" id="next5">➡ Дальше</button>`;
        document.getElementById('next5').onclick = () => goTo(5);
      }
    }

    const w1 = document.getElementById('img1Wrap');
    const w2 = document.getElementById('img2Wrap');
    w1.onclick = e => handleClick(e, w1);
    w2.onclick = e => handleClick(e, w2);

    document.getElementById('resetDiff').onclick = () => {
      found.clear();
      document.querySelectorAll('.diff-hotspot').forEach(x => x.remove());
      document.getElementById('scene5-next').innerHTML = '';
      updateProgress();
    };
  }

  // ===== СЦЕНА 6 =====
  function renderScene6() {
    const s = C.scenes.scene6;
    if (!s.photo) {
      app.innerHTML = `<div class="scene"><h2>${s.title}</h2>
        <div class="card" style="text-align:center;">Загрузите фото для финала в редакторе</div></div>`;
      return;
    }
    app.innerHTML = `
      <div class="scene">
        <h2>${s.title}</h2>
        <p style="text-align:center;">${s.subtitle || ''}</p>
        <div id="catch-arena">
          <img id="catch-photo" src="${s.photo}" alt="catch">
        </div>
      </div>`;

    const arena = document.getElementById('catch-arena');
    const photo = document.getElementById('catch-photo');

    const isMobile = window.innerWidth < 640;
    const TUNING = {
      cruiseSpeed: isMobile ? 9.5 : 12.5,       // обычная крейсерская скорость
      maxSpeed: isMobile ? 19 : 23.5,           // максимальная скорость при убегании
      fleeAccel: isMobile ? 2.4 : 3.0,          // сила рывка от пальца/курсора
      steer: 0.14,                              // плавность поворота
      fleeRadius: isMobile ? 135 : 175,         // радиус реакции на палец
      energyDrain: 0.0055,                      // как быстро устаёт при погоне
      energyRecover: 0.012,                     // как быстро восстанавливается
      tiredThreshold: 0.25,
      tiredSpeedFactor: 0.52,                   // во сколько раз медленнее, когда устала
      teleportInterval: 1600,
      teleportChance: 0.36,
      fingerCatchBonus: isMobile ? 48 : 24      // щедрый допуск нажатия пальцем, px
    };

    let pos = { x: 50, y: 50 };
    let vel = { x: 7, y: 5 };
    let mouse = { x: -2000, y: -2000 };
    let caught = false;
    let energy = 1;
    let wasTired = false;
    let tpTimer = null;
    let lastTime = performance.now();

    function updateMouse(clientX, clientY) {
      const r = arena.getBoundingClientRect();
      mouse.x = clientX - r.left;
      mouse.y = clientY - r.top;
    }

    // Отслеживаем палец/курсор по всей арене
    arena.addEventListener('pointermove', e => updateMouse(e.clientX, e.clientY), { passive: true });
    arena.addEventListener('mousemove', e => updateMouse(e.clientX, e.clientY), { passive: true });
    arena.addEventListener('touchmove', e => {
      const t = e.touches[0];
      if (t) updateMouse(t.clientX, t.clientY);
    }, { passive: true });
    arena.addEventListener('touchstart', e => {
      const t = e.touches[0];
      if (t) updateMouse(t.clientX, t.clientY);
    }, { passive: true });

    function onCaught() {
      if (caught) return;
      caught = true;
      if (tpTimer) clearInterval(tpTimer);
      confetti();
      toast(s.caughtText || 'Пойман!', 'success');
      setTimeout(() => showFinale(s), 800);
    }

    // Щедрая проверка попадания пальцем/курсором
    function tryCatchAt(clientX, clientY) {
      if (caught) return;
      const r = arena.getBoundingClientRect();
      const px = clientX - r.left;
      const py = clientY - r.top;
      const cx = pos.x + photo.offsetWidth / 2;
      const cy = pos.y + photo.offsetHeight / 2;
      const photoRadius = Math.max(photo.offsetWidth, photo.offsetHeight) / 2;
      const hitRadius = photoRadius + TUNING.fingerCatchBonus;
      if (Math.hypot(px - cx, py - cy) <= hitRadius) {
        onCaught();
      }
    }

    arena.addEventListener('pointerdown', e => {
      updateMouse(e.clientX, e.clientY);
      tryCatchAt(e.clientX, e.clientY);
    });
    photo.addEventListener('click', onCaught);

    function step(now) {
      if (caught) return;
      if (!document.body.contains(photo)) {
        if (tpTimer) clearInterval(tpTimer);
        return;
      }
      if (!now) now = performance.now();
      const dt = Math.min(2, (now - lastTime) / 16.6667);
      lastTime = now;

      const maxX = Math.max(0, arena.clientWidth - photo.offsetWidth);
      const maxY = Math.max(0, arena.clientHeight - photo.offsetHeight);
      const cx = pos.x + photo.offsetWidth / 2;
      const cy = pos.y + photo.offsetHeight / 2;
      const dist = Math.hypot(cx - mouse.x, cy - mouse.y);

      const tired = energy <= TUNING.tiredThreshold;

      if (tired && !wasTired) {
        wasTired = true;
        toast('💨 Фото запыхалось! Лови момент!', 'success');
        photo.style.filter = 'brightness(1.1) drop-shadow(0 0 18px #F7D070)';
      }
      if (!tired && wasTired) {
        wasTired = false;
        photo.style.filter = '';
      }

      // Текущее направление
      let speed = Math.hypot(vel.x, vel.y);
      let angle = speed > 0.01 ? Math.atan2(vel.y, vel.x) : Math.random() * Math.PI * 2;

      // 1) Реакция на палец/курсор
      if (dist < TUNING.fleeRadius) {
        const fleeAngle = Math.atan2(cy - mouse.y, cx - mouse.x);
        const accel = tired ? TUNING.fleeAccel * 0.25 : TUNING.fleeAccel;
        vel.x += Math.cos(fleeAngle) * accel * dt;
        vel.y += Math.sin(fleeAngle) * accel * dt;
        energy = Math.max(0, energy - TUNING.energyDrain * dt);
      } else {
        energy = Math.min(1, energy + TUNING.energyRecover * dt);
      }

      // 2) Плавное поддержание крейсерской скорости (без дёрганья на месте)
      const desiredCruise = (tired ? TUNING.cruiseSpeed * TUNING.tiredSpeedFactor : TUNING.cruiseSpeed);
      const curSpeed = Math.hypot(vel.x, vel.y);

      if (curSpeed > 0.1) {
        angle = Math.atan2(vel.y, vel.x);
        // Лёгкое случайное изменение курса
        angle += (Math.random() - 0.5) * 0.16 * dt;
      }

      let targetSpeed = Math.max(desiredCruise, curSpeed * Math.pow(0.965, dt));
      targetSpeed = Math.min(targetSpeed, TUNING.maxSpeed);

      // Плавно применяем новую скорость и угол
      const newVx = Math.cos(angle) * targetSpeed;
      const newVy = Math.sin(angle) * targetSpeed;
      vel.x += (newVx - vel.x) * Math.min(1, TUNING.steer * 2.2 * dt);
      vel.y += (newVy - vel.y) * Math.min(1, TUNING.steer * 2.2 * dt);

      // Случайный импульс, чтобы траектория не была прямой
      vel.x += (Math.random() - 0.5) * 0.6 * dt;
      vel.y += (Math.random() - 0.5) * 0.6 * dt;

      // Ограничиваем максимум
      speed = Math.hypot(vel.x, vel.y);
      const maxAllowed = tired ? TUNING.maxSpeed * TUNING.tiredSpeedFactor : TUNING.maxSpeed;
      if (speed > maxAllowed) {
        vel.x = (vel.x / speed) * maxAllowed;
        vel.y = (vel.y / speed) * maxAllowed;
      }

      pos.x += vel.x * dt;
      pos.y += vel.y * dt;

      // Отскок от стен
      if (pos.x < 0) { pos.x = 0; vel.x = Math.abs(vel.x); }
      if (pos.y < 0) { pos.y = 0; vel.y = Math.abs(vel.y); }
      if (pos.x > maxX) { pos.x = maxX; vel.x = -Math.abs(vel.x); }
      if (pos.y > maxY) { pos.y = maxY; vel.y = -Math.abs(vel.y); }

      photo.style.left = pos.x + 'px';
      photo.style.top = pos.y + 'px';
      requestAnimationFrame(step);
    }

    // Телепорты: не слишком часто и только когда палец далеко
    tpTimer = setInterval(() => {
      if (caught || !document.body.contains(photo)) {
        if (tpTimer) clearInterval(tpTimer);
        return;
      }
      if (energy <= TUNING.tiredThreshold) return;

      const cxNow = pos.x + photo.offsetWidth / 2;
      const cyNow = pos.y + photo.offsetHeight / 2;
      const distNow = Math.hypot(cxNow - mouse.x, cyNow - mouse.y);
      if (distNow < TUNING.fleeRadius * 1.25) return;

      if (Math.random() < TUNING.teleportChance) {
        const maxX = Math.max(1, arena.clientWidth - photo.offsetWidth);
        const maxY = Math.max(1, arena.clientHeight - photo.offsetHeight);
        let nx, ny, tries = 0;
        do {
          nx = Math.random() * maxX;
          ny = Math.random() * maxY;
          tries++;
        } while (
          Math.hypot(nx + photo.offsetWidth / 2 - mouse.x, ny + photo.offsetHeight / 2 - mouse.y) < 150
          && tries < 8
        );
        pos.x = nx;
        pos.y = ny;
        const a = Math.random() * Math.PI * 2;
        const sp = TUNING.cruiseSpeed;
        vel = { x: Math.cos(a) * sp, y: Math.sin(a) * sp };
      }
    }, TUNING.teleportInterval);

    requestAnimationFrame(step);
  }

  function showFinale(s) {
    const finaleImg = s.finalePhoto || s.photo;
    app.innerHTML = `
      <div class="scene" style="text-align:center;">
        <h1>${s.caughtText}</h1>
        <div class="photo-frame" style="margin:18px auto;"><img src="${finaleImg}" alt="finale"></div>
        <div class="card" style="margin:18px auto;max-width:700px;">
          <p style="font-size:1.1rem;line-height:1.45;">${s.finalMessage}</p>
        </div>
        ${s.gallery && s.gallery.length ? `<h3>📸 Наши моменты</h3>${renderGallery(s.gallery)}` : ''}
        <button class="btn" id="restartBtn">🔄 Пройти заново</button>
      </div>`;
    bindGallery();
    document.getElementById('restartBtn').onclick = resetProgress;
    mountResetButton();
  }

  // ===== ПЕРЕХОДЫ =====
  const renderers = [renderScene1, renderScene2, renderScene3, renderScene4, renderScene5, renderScene6];
  function goTo(n) {
    currentScene = n;
    render();
  }
  function render() {
    saveProgress();
    app.innerHTML = '';
    const fn = renderers[currentScene];
    if (fn) fn();
    mountResetButton();
  }

  function mountResetButton() {
    let topControls = document.getElementById('top-controls');
    if (!topControls) {
      topControls = document.createElement('div');
      topControls.id = 'top-controls';
      document.body.appendChild(topControls);
    }

    let btn = document.querySelector('.reset-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'reset-btn';
      btn.textContent = '🔄 Заново';
      btn.onclick = () => { if (confirm('Начать квест сначала?')) resetProgress(); };
    }
    if (btn.parentNode !== topControls) {
      topControls.appendChild(btn);
    }
  }

  // ===== СТАРТ =====
  applyTheme();
  try { initBackgroundFX(); } catch (e) { console.error('Ошибка фоновых эффектов:', e); }
  try { MusicEngine.init(); } catch (e) { console.error('Ошибка музыки:', e); }
  currentScene = loadProgress();
  render();
})();