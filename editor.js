(function () {
  const C = window.QUEST_CONTENT;

  if (!C || !C.scenes) {
    document.getElementById('editorContent').innerHTML =
      `<div class="card"><h2>Ошибка загрузки</h2>
       <p>Файл <code>content.js</code> не загружен или содержит синтаксическую ошибку.</p></div>`;
    return;
  }

  let working;
  try {
    working = JSON.parse(JSON.stringify(C));
  } catch (e) {
    document.getElementById('editorContent').innerHTML =
      `<div class="card"><h2>Ошибка структуры content.js</h2><p>${e.message}</p></div>`;
    return;
  }

  if (!Array.isArray(working.scenes.scene1.flipCards)) {
    working.scenes.scene1.flipCards = [];
  }
  if (!working.music) {
    working.music = {
      enabled: true,
      src: 'assets/audio/music.mp3',
      volume: 0.55,
      loop: true,
      useSynthFallback: true
    };
  }

  let currentScene = 'scene1';
  const STORAGE_KEY = 'quest_editor_draft';
  const serverAvailable = location.protocol !== 'file:';

  const sceneNames = {
    scene1: '1. Вход в цирк',
    scene2: '2. Обезьяний суп',
    scene3: '3. Переписка',
    scene4: '4. Интеллектуальный цирк',
    scene5: '5. Найди отличия',
    scene6: '6. Поймай легенду'
  };

  function toast(msg, type = '') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = type;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function fileToDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  async function uploadMedia(file) {
    const dataUrl = await fileToDataURL(file);
    if (!serverAvailable) return dataUrl;

    try {
      const res = await fetch('/api/upload-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataUrl })
      });
      const ans = await res.json();
      if (res.ok && ans.ok && ans.path) {
        return ans.path;
      }
    } catch (e) {
      console.warn('uploadMedia fallback to base64:', e);
    }
    return dataUrl;
  }

  function buildNav() {
    const nav = document.getElementById('sceneNav');
    nav.innerHTML = Object.entries(sceneNames).map(([k, name]) =>
      `<button data-scene="${k}" class="${k === currentScene ? 'active' : ''}">${name}</button>`
    ).join('') + `<button data-scene="theme" class="${currentScene === 'theme' ? 'active' : ''}">🎨 Тема</button>`;
    nav.querySelectorAll('button').forEach(b => {
      b.onclick = () => { currentScene = b.dataset.scene; buildNav(); renderEditor(); };
    });
  }

  function renderEditor() {
    const el = document.getElementById('editorContent');
    if (currentScene === 'theme') return renderTheme(el);
    const renderers = {
      scene1: renderScene1, scene2: renderScene2, scene3: renderScene3,
      scene4: renderScene4, scene5: renderScene5, scene6: renderScene6
    };
    renderers[currentScene](el);
  }

  function textField(label, value, onChange, isTextarea = false) {
    const id = 'txt_' + Math.random().toString(36).slice(2);
    const el = isTextarea
      ? `<textarea id="${id}">${value || ''}</textarea>`
      : `<input type="text" id="${id}" value="${(value || '').replace(/"/g, '&quot;')}">`;
    setTimeout(() => {
      const inp = document.getElementById(id);
      if (inp) inp.oninput = e => onChange(e.target.value);
    });
    return `<div class="field"><label>${label}</label>${el}</div>`;
  }

  function imageBlock(label, value, onSet, onClear) {
    const id = 'img_' + Math.random().toString(36).slice(2);
    setTimeout(() => {
      const inp = document.getElementById(id);
      if (inp) {
        inp.onchange = async e => {
          const file = e.target.files[0];
          if (!file) return;
          toast('⏳ Загружаю файл...');
          const url = await uploadMedia(file);
          onSet(url);
          renderEditor();
          toast('✅ Файл загружен');
        };
      }
      const clr = document.querySelector(`[data-clear="${id}"]`);
      if (clr) clr.onclick = () => { onClear(); renderEditor(); };
    });
    return `
      <div class="field">
        <label>${label}</label>
        <input type="file" id="${id}" accept="image/*">
        <div class="image-preview">
          ${value
            ? `<img src="${value}"><button class="btn" data-clear="${id}">Удалить</button>`
            : '<span style="color:#666;">Не задано</span>'}
        </div>
      </div>`;
  }

  function galleryEditor(arr, onChange, wrapId, addId) {
    setTimeout(() => {
      const wrap = document.getElementById(wrapId);
      const addBtn = document.getElementById(addId);
      if (!wrap || !addBtn) return;

      function re() {
        wrap.innerHTML = arr.map((g, i) => `
          <div class="gallery-editor-item">
            <img src="${g.src || ''}" alt="">
            <input type="text" placeholder="Подпись"
                   value="${(g.caption || '').replace(/"/g, '&quot;')}"
                   data-i="${i}" data-f="caption">
            <input type="file" accept="image/*" data-i="${i}" data-f="src">
            <button class="btn btn-danger" data-i="${i}" data-f="del">🗑</button>
          </div>`).join('');

        wrap.querySelectorAll('input[type=file]').forEach(inp => {
          inp.onchange = async e => {
            const file = e.target.files[0];
            if (!file) return;
            toast('⏳ Загружаю файл...');
            arr[+inp.dataset.i].src = await uploadMedia(file);
            onChange(arr);
            renderEditor();
            toast('✅ Файл загружен');
          };
        });
        wrap.querySelectorAll('input[type=text]').forEach(inp => {
          inp.oninput = e => { arr[+inp.dataset.i].caption = e.target.value; onChange(arr); };
        });
        wrap.querySelectorAll('[data-f="del"]').forEach(b => {
          b.onclick = () => { arr.splice(+b.dataset.i, 1); onChange(arr); renderEditor(); };
        });
      }

      addBtn.onclick = () => { arr.push({ src: '', caption: '' }); onChange(arr); renderEditor(); };
      re();
    }, 0);
  }

  // ===== SCENE 1 =====
  function renderScene1(el) {
    const s = working.scenes.scene1;
    if (!Array.isArray(s.flipCards)) s.flipCards = [];

    el.innerHTML = `<h2>Сцена 1: Вход в цирк</h2>
      ${textField('Приветствие (заголовок)', working.meta.greeting, v => working.meta.greeting = v)}
      ${textField('Текст приветствия', s.greetingText, v => s.greetingText = v, true)}
      ${textField('Текст кнопки', s.buttonText, v => s.buttonText = v)}
      ${imageBlock('Главное фото (шапка-баннер)', s.photo, v => s.photo = v, () => s.photo = '')}

      <h3>📸 Фото-карточки с переворотом (до 4 шт.)</h3>
      <div id="flipEditor"></div>
      <button class="btn" id="addFlip">+ Добавить карточку</button>

      <h3 style="margin-top:26px;">Дополнительные фото галереи</h3>
      <div id="galleryEditor"></div>
      <button class="btn" id="addGallery">+ Добавить фото</button>`;

    const flipWrap = document.getElementById('flipEditor');
    const addFlipBtn = document.getElementById('addFlip');

    function reFlip() {
      flipWrap.innerHTML = s.flipCards.map((c, i) => `
        <div class="card" style="margin-bottom:14px;padding:14px;background:#0a0a12;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong>Карточка ${i + 1}</strong>
            <button class="btn btn-danger" data-delflip="${i}" style="font-size:0.8rem;">🗑 Удалить</button>
          </div>

          <div class="field">
            <label>Фото на лицевой стороне (можно GIF)</label>
            <input type="file" accept="image/*" data-flipfrontimg="${i}">
            <div class="image-preview">
              ${c.frontImg
                ? `<img src="${c.frontImg}"><button class="btn" data-clearfrontimg="${i}">Удалить</button>`
                : '<span style="color:#666;">Не задано (будет 📸)</span>'}
            </div>
          </div>

          <div class="field">
            <label>Подпись на лицевой стороне</label>
            <input type="text" value="${(c.frontTitle || '').replace(/"/g, '&quot;')}" data-flipfronttitle="${i}">
          </div>

          <div class="field">
            <label>Фото на обороте (необязательно, можно GIF)</label>
            <input type="file" accept="image/*" data-flipbackimg="${i}">
            <div class="image-preview">
              ${c.backImg
                ? `<img src="${c.backImg}"><button class="btn" data-clearbackimg="${i}">Удалить</button>`
                : '<span style="color:#666;">Не задано</span>'}
            </div>
          </div>

          <div class="field">
            <label>Текст на обороте</label>
            <textarea data-flipbacktext="${i}">${c.backText || ''}</textarea>
          </div>
        </div>`).join('');

      flipWrap.querySelectorAll('[data-flipfrontimg]').forEach(inp => {
        inp.onchange = async e => {
          const file = e.target.files[0];
          if (!file) return;
          toast('⏳ Загружаю файл...');
          s.flipCards[+inp.dataset.flipfrontimg].frontImg = await uploadMedia(file);
          renderEditor();
          toast('✅ Файл загружен');
        };
      });
      flipWrap.querySelectorAll('[data-clearfrontimg]').forEach(b => {
        b.onclick = () => { s.flipCards[+b.dataset.clearfrontimg].frontImg = ''; renderEditor(); };
      });

      flipWrap.querySelectorAll('[data-flipbackimg]').forEach(inp => {
        inp.onchange = async e => {
          const file = e.target.files[0];
          if (!file) return;
          toast('⏳ Загружаю файл...');
          s.flipCards[+inp.dataset.flipbackimg].backImg = await uploadMedia(file);
          renderEditor();
          toast('✅ Файл загружен');
        };
      });
      flipWrap.querySelectorAll('[data-clearbackimg]').forEach(b => {
        b.onclick = () => { s.flipCards[+b.dataset.clearbackimg].backImg = ''; renderEditor(); };
      });

      flipWrap.querySelectorAll('[data-flipfronttitle]').forEach(inp => {
        inp.oninput = e => { s.flipCards[+inp.dataset.flipfronttitle].frontTitle = e.target.value; };
      });
      flipWrap.querySelectorAll('[data-flipbacktext]').forEach(ta => {
        ta.oninput = e => { s.flipCards[+ta.dataset.flipbacktext].backText = e.target.value; };
      });

      flipWrap.querySelectorAll('[data-delflip]').forEach(b => {
        b.onclick = () => { s.flipCards.splice(+b.dataset.delflip, 1); renderEditor(); };
      });

      addFlipBtn.disabled = s.flipCards.length >= 4;
      addFlipBtn.textContent = s.flipCards.length >= 4
        ? 'Достигнут максимум (4 карточки)'
        : `+ Добавить карточку (${s.flipCards.length}/4)`;
    }
    reFlip();

    addFlipBtn.onclick = () => {
      if (s.flipCards.length >= 4) return;
      s.flipCards.push({
        frontImg: '',
        frontTitle: `Секрет №${s.flipCards.length + 1} ✨`,
        backImg: '',
        backText: 'Нажми, чтобы перевернуть! 🎉'
      });
      renderEditor();
    };

    galleryEditor(s.gallery || [], arr => { s.gallery = arr; }, 'galleryEditor', 'addGallery');
  }

  // ===== SCENE 2 =====
  function renderScene2(el) {
    const s = working.scenes.scene2;

    el.innerHTML = `<h2>Сцена 2: Рецепт супа</h2>
      ${textField('Заголовок', s.title, v => s.title = v)}
      ${textField('Вопрос / подзаголовок', s.subtitle, v => s.subtitle = v, true)}
      ${imageBlock(
        'Изображение над вопросом (например, шеф-повар или суп)',
        s.chefPhoto || s.sceneImage || '',
        v => s.chefPhoto = v,
        () => s.chefPhoto = ''
      )}
      ${textField('Сообщение при ошибке', s.wrongMessage, v => s.wrongMessage = v)}
      ${textField('Сообщение при успехе', s.successMessage, v => s.successMessage = v)}
      <h3>Ингредиенты</h3>
      <div id="ingredientsEditor"></div>
      <button class="btn" id="addIng">+ Добавить ингредиент</button>`;

    const wrap = document.getElementById('ingredientsEditor');

    function re() {
      wrap.innerHTML = s.ingredients.map((ing, i) => `
        <div class="ingredient-row">
          <input type="text" class="emoji-input" value="${ing.emoji || ''}" data-i="${i}" data-f="emoji" placeholder="🍜">
          <input type="text" value="${(ing.name || '').replace(/"/g, '&quot;')}" data-i="${i}" data-f="name">
          <label style="font-size:0.8rem;display:flex;align-items:center;gap:6px;">
            <input type="checkbox" ${ing.correct ? 'checked' : ''} data-i="${i}" data-f="correct"> Правильный
          </label>
          <button class="btn btn-danger" data-i="${i}" data-f="del">🗑</button>
        </div>`).join('');

      wrap.querySelectorAll('input[type=text]').forEach(inp => {
        inp.oninput = e => { s.ingredients[+inp.dataset.i][inp.dataset.f] = e.target.value; };
      });
      wrap.querySelectorAll('input[type=checkbox]').forEach(cb => {
        cb.onchange = e => { s.ingredients[+cb.dataset.i].correct = e.target.checked; };
      });
      wrap.querySelectorAll('[data-f="del"]').forEach(b => {
        b.onclick = () => { s.ingredients.splice(+b.dataset.i, 1); re(); };
      });
    }
    re();

    document.getElementById('addIng').onclick = () => {
      s.ingredients.push({ id: 'ing_' + Date.now(), name: 'Новый', emoji: '🍽', img: '', correct: false });
      re();
    };
  }

  // ===== SCENE 3 =====
  function renderScene3(el) {
    const s = working.scenes.scene3;
    el.innerHTML = `<h2>Сцена 3: Переписка</h2>
      ${textField('Заголовок', s.title, v => s.title = v)}
      ${imageBlock('Скриншот переписки', s.chatImage, v => s.chatImage = v, () => s.chatImage = '')}
      ${textField('Подсказка', s.hint, v => s.hint = v)}
      ${textField('Правильный ответ', s.answer, v => s.answer = v)}
      ${textField('Сообщение при ошибке', s.wrongMessage, v => s.wrongMessage = v)}
      ${textField('Сообщение при успехе', s.successMessage, v => s.successMessage = v)}
      <h3>Позиция блюра (в %)</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="field"><label>X</label><input type="number" id="blurX" value="${s.blurX}"></div>
        <div class="field"><label>Y</label><input type="number" id="blurY" value="${s.blurY}"></div>
        <div class="field"><label>Ширина</label><input type="number" id="blurW" value="${s.blurW}"></div>
        <div class="field"><label>Высота</label><input type="number" id="blurH" value="${s.blurH}"></div>
      </div>`;

    ['blurX', 'blurY', 'blurW', 'blurH'].forEach(k => {
      document.getElementById(k).oninput = e => s[k] = +e.target.value;
    });
  }

  // ===== SCENE 4 =====
  function renderScene4(el) {
    const s = working.scenes.scene4;

    el.innerHTML = `<h2>Сцена 4: Тест</h2>
      ${textField('Заголовок', s.title, v => s.title = v)}
      <h3>Общее изображение сцены</h3>
      ${imageBlock('Картинка (например, портрет Фребеля)', s.sceneImage || '', v => s.sceneImage = v, () => s.sceneImage = '')}
      ${textField('Подпись к общей картинке', s.sceneImageCaption || '', v => s.sceneImageCaption = v)}
      <h3>Вопросы</h3>
      <div id="questionsEditor"></div>
      <button class="btn" id="addQ">+ Добавить вопрос</button>`;

    const wrap = document.getElementById('questionsEditor');

    function re() {
      wrap.innerHTML = s.questions.map((q, qi) => `
        <div class="card" style="margin-bottom:14px;padding:14px;background:#0a0a12;">
          <div class="field">
            <label>Вопрос ${qi + 1}</label>
            <input type="text" value="${(q.text || '').replace(/"/g, '&quot;')}" data-qi="${qi}" data-f="text">
          </div>
          <div class="field">
            <label>Картинка к вопросу</label>
            <input type="file" accept="image/*" data-img="${qi}">
            <div class="image-preview" id="qprev_${qi}">
              ${q.image
                ? `<img src="${q.image}"><button class="btn" data-clearimg="${qi}">Удалить</button>`
                : '<span style="color:#666;">Не задано</span>'}
            </div>
          </div>
          <div class="field">
            <label>Подпись к картинке</label>
            <input type="text" value="${(q.imageCaption || '').replace(/"/g, '&quot;')}" data-qi="${qi}" data-f="imageCaption">
          </div>
          <label style="font-size:0.85rem;color:#888;">Варианты (отметь правильный):</label>
          <div id="opts_${qi}">
            ${q.options.map((o, oi) => `
              <div class="ingredient-row" style="grid-template-columns:30px 1fr 40px;">
                <input type="radio" name="correct_${qi}" ${oi === q.correctIndex ? 'checked' : ''} data-qi="${qi}" data-oi="${oi}">
                <input type="text" value="${(o || '').replace(/"/g, '&quot;')}" data-qi="${qi}" data-oi="${oi}">
                <button class="btn btn-danger" data-delopt="${qi}_${oi}">🗑</button>
              </div>`).join('')}
          </div>
          <button class="btn" data-addopt="${qi}" style="margin-top:6px;font-size:0.8rem;">+ Вариант</button>
          <button class="btn btn-danger" data-delq="${qi}" style="margin-top:6px;font-size:0.8rem;">🗑 Удалить вопрос</button>
        </div>`).join('');

      wrap.querySelectorAll('input[type=file][data-img]').forEach(inp => {
        inp.onchange = async e => {
          const file = e.target.files[0];
          if (!file) return;
          toast('⏳ Загружаю файл...');
          s.questions[+inp.dataset.img].image = await uploadMedia(file);
          renderEditor();
          toast('✅ Файл загружен');
        };
      });
      wrap.querySelectorAll('[data-clearimg]').forEach(b => {
        b.onclick = () => { s.questions[+b.dataset.clearimg].image = ''; renderEditor(); };
      });
      wrap.querySelectorAll('input[type=radio]').forEach(r => {
        r.onchange = () => { s.questions[+r.dataset.qi].correctIndex = +r.dataset.oi; };
      });
      wrap.querySelectorAll('input[type=text]').forEach(inp => {
        if (inp.dataset.oi !== undefined) {
          inp.oninput = e => { s.questions[+inp.dataset.qi].options[+inp.dataset.oi] = e.target.value; };
        } else if (inp.dataset.f === 'imageCaption') {
          inp.oninput = e => { s.questions[+inp.dataset.qi].imageCaption = e.target.value; };
        } else if (inp.dataset.f === 'text') {
          inp.oninput = e => { s.questions[+inp.dataset.qi].text = e.target.value; };
        }
      });
      wrap.querySelectorAll('[data-addopt]').forEach(b => {
        b.onclick = () => { s.questions[+b.dataset.addopt].options.push(''); re(); };
      });
      wrap.querySelectorAll('[data-delq]').forEach(b => {
        b.onclick = () => { s.questions.splice(+b.dataset.delq, 1); re(); };
      });
      wrap.querySelectorAll('[data-delopt]').forEach(b => {
        b.onclick = () => {
          const [qi, oi] = b.dataset.delopt.split('_').map(Number);
          s.questions[qi].options.splice(oi, 1);
          if (s.questions[qi].correctIndex >= s.questions[qi].options.length) {
            s.questions[qi].correctIndex = 0;
          }
          re();
        };
      });
    }
    re();

    document.getElementById('addQ').onclick = () => {
      s.questions.push({
        text: 'Новый вопрос', image: '', imageCaption: '',
        options: ['Вариант 1', 'Вариант 2'], correctIndex: 0
      });
      re();
    };
  }

  // ===== SCENE 5 =====
  function renderScene5(el) {
    const s = working.scenes.scene5;
    el.innerHTML = `<h2>Сцена 5: Найди отличия</h2>
      ${textField('Заголовок', s.title, v => s.title = v)}
      ${textField('Подзаголовок', s.subtitle, v => s.subtitle = v)}
      ${textField('Сообщение при ошибке', s.wrongMessage, v => s.wrongMessage = v)}
      ${imageBlock('Картинка 1', s.img1, v => s.img1 = v, () => s.img1 = '')}
      ${imageBlock('Картинка 2', s.img2, v => s.img2 = v, () => s.img2 = '')}
      <h3>Области отличий (в %)</h3>
      <div id="diffEditor"></div>
      <button class="btn" id="addDiff">+ Добавить отличие</button>`;

    const wrap = document.getElementById('diffEditor');

    function re() {
      wrap.innerHTML = s.differences.map((d, i) => `
        <div class="ingredient-row" style="grid-template-columns:1fr 1fr 1fr 40px;">
          <input type="number" placeholder="X %" value="${d.x}" data-i="${i}" data-f="x">
          <input type="number" placeholder="Y %" value="${d.y}" data-i="${i}" data-f="y">
          <input type="number" placeholder="Радиус %" value="${d.r}" data-i="${i}" data-f="r">
          <button class="btn btn-danger" data-del="${i}">🗑</button>
        </div>`).join('');

      wrap.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => { s.differences[+inp.dataset.i][inp.dataset.f] = +e.target.value; };
      });
      wrap.querySelectorAll('[data-del]').forEach(b => {
        b.onclick = () => { s.differences.splice(+b.dataset.del, 1); re(); };
      });
    }
    re();

    document.getElementById('addDiff').onclick = () => {
      s.differences.push({ x: 50, y: 50, r: 4 });
      re();
    };
  }

  // ===== SCENE 6 =====
  function renderScene6(el) {
    const s = working.scenes.scene6;
    if (typeof s.finalePhoto === 'undefined') s.finalePhoto = '';

    el.innerHTML = `<h2>Сцена 6: Поймай легенду</h2>
      ${textField('Заголовок', s.title, v => s.title = v)}
      ${textField('Подзаголовок', s.subtitle, v => s.subtitle = v)}
      ${textField('Текст при поимке', s.caughtText, v => s.caughtText = v)}
      ${textField('Финальное сообщение', s.finalMessage, v => s.finalMessage = v, true)}
      ${imageBlock('Фото для ловли (которое убегает по экрану)', s.photo, v => s.photo = v, () => s.photo = '')}
      ${imageBlock('Финальное фото (откроется после поимки)', s.finalePhoto || '', v => s.finalePhoto = v, () => s.finalePhoto = '')}
      <h3>Финальная галерея</h3>
      <div id="finalGallery"></div>
      <button class="btn" id="addFinal">+ Добавить фото</button>`;

    galleryEditor(s.gallery || [], arr => { s.gallery = arr; }, 'finalGallery', 'addFinal');
  }

  // ===== THEME =====
  function renderTheme(el) {
    const fx = working.effects || (working.effects = {
      monkeys: true, bananas: true, ricardo: true, festive: true, ricardoGifs: []
    });
    const mus = working.music || (working.music = {
      enabled: true, src: 'assets/audio/music.mp3', volume: 0.55, loop: true, useSynthFallback: true
    });

    el.innerHTML = `<h2>🎨 Тема, музыка и фоновые эффекты</h2>
      <div class="field"><label>Primary (Pantone 14-4912)</label>
        <input type="color" id="cPrimary" value="${working.theme.primary}"></div>
      <div class="field"><label>Secondary</label>
        <input type="color" id="cSecondary" value="${working.theme.secondary}"></div>
      <div class="field"><label>Accent (Золото)</label>
        <input type="color" id="cAccent" value="${working.theme.accent}"></div>
      <div class="field"><label>
        <input type="checkbox" id="cAnim" ${working.theme.animations !== false ? 'checked' : ''}>
        Включить все анимации</label></div>
      <div class="field"><label>Фон (CSS)</label>
        <input type="text" id="cBg" value="${(working.theme.background || '').replace(/"/g, '&quot;')}" style="width:100%;"></div>

      <h3>🎵 Фоновая музыка</h3>
      <div class="field">
        <label><input type="checkbox" id="musEnabled" ${mus.enabled !== false ? 'checked' : ''}> Включить фоновую музыку</label>
      </div>
      <div class="field">
        <label><input type="checkbox" id="musSynth" ${mus.useSynthFallback !== false ? 'checked' : ''}>
          Если файл не найден — играть встроенную мелодию</label>
      </div>
      <div class="field">
        <label>Путь к аудиофайлу или ссылка (MP3 / OGG / WAV)</label>
        <input type="text" id="musSrc" value="${(mus.src || '').replace(/"/g, '&quot;')}">
      </div>
      <div class="field">
        <label>Загрузить свой MP3</label>
        <input type="file" id="musFile" accept="audio/*">
      </div>
      <div class="field">
        <label>Громкость: <span id="musVolLabel">${Math.round((mus.volume ?? 0.55) * 100)}%</span></label>
        <input type="range" id="musVol" min="0" max="1" step="0.05" value="${mus.volume ?? 0.55}" style="width:100%;">
      </div>

      <h3>🎪 Фоновые эффекты</h3>
      <div class="field"><label><input type="checkbox" id="fxMonkeys" ${fx.monkeys !== false ? 'checked' : ''}> Прыгающие мартышки</label></div>
      <div class="field"><label><input type="checkbox" id="fxBananas" ${fx.bananas !== false ? 'checked' : ''}> Падающие бананы 🍌</label></div>
      <div class="field"><label><input type="checkbox" id="fxRicardo" ${fx.ricardo !== false ? 'checked' : ''}> Падающие GIF Рикардо Милоса</label></div>
      <div class="field"><label><input type="checkbox" id="fxFestive" ${fx.festive !== false ? 'checked' : ''}> Новогодние / праздничные частицы</label></div>
      <div class="field">
        <label>Ссылки на GIF Рикардо (по одной в строке или через запятую)</label>
        <textarea id="ricardoList" style="width:100%;min-height:110px;">${(fx.ricardoGifs || []).join('\n')}</textarea>
      </div>`;

    document.getElementById('cPrimary').oninput = e => working.theme.primary = e.target.value;
    document.getElementById('cSecondary').oninput = e => working.theme.secondary = e.target.value;
    document.getElementById('cAccent').oninput = e => working.theme.accent = e.target.value;
    document.getElementById('cAnim').onchange = e => working.theme.animations = e.target.checked;
    document.getElementById('cBg').oninput = e => working.theme.background = e.target.value;

    document.getElementById('musEnabled').onchange = e => working.music.enabled = e.target.checked;
    document.getElementById('musSynth').onchange = e => working.music.useSynthFallback = e.target.checked;
    document.getElementById('musSrc').oninput = e => working.music.src = e.target.value.trim();
    document.getElementById('musVol').oninput = e => {
      working.music.volume = +e.target.value;
      document.getElementById('musVolLabel').textContent = Math.round(working.music.volume * 100) + '%';
    };

    document.getElementById('musFile').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      toast('⏳ Загружаю аудио...');
      const dataUrl = await fileToDataURL(file);
      if (serverAvailable) {
        try {
          const res = await fetch('/api/upload-audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name, dataUrl })
          });
          const ans = await res.json();
          if (ans.ok) {
            working.music.src = ans.path;
            working.music.enabled = true;
            toast('🎵 Аудио загружено: ' + ans.path);
            renderEditor();
            return;
          }
        } catch {}
      }
      working.music.src = dataUrl;
      working.music.enabled = true;
      toast('🎵 Аудио встроено в content.js');
      renderEditor();
    };

    document.getElementById('fxMonkeys').onchange = e => working.effects.monkeys = e.target.checked;
    document.getElementById('fxBananas').onchange = e => working.effects.bananas = e.target.checked;
    document.getElementById('fxRicardo').onchange = e => working.effects.ricardo = e.target.checked;
    document.getElementById('fxFestive').onchange = e => working.effects.festive = e.target.checked;

    document.getElementById('ricardoList').oninput = e => {
      working.effects.ricardoGifs = e.target.value
        .split(/[\s,;]+/)
        .map(s => s.trim())
        .filter(Boolean);
    };
  }

  // ===== SAVE / LOAD =====
  async function save() {
    try {
      const serialized = JSON.stringify(working);
      if (serialized.length < 4_000_000) {
        localStorage.setItem(STORAGE_KEY, serialized);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      console.warn('localStorage переполнен, пропускаем кэш:', e);
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
    }

    if (serverAvailable) {
      try {
        const res = await fetch('/api/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(working)
        });
        if (res.ok) { toast('💾 Сохранено на сервер!'); return; }
      } catch (e) {
        console.warn('Ошибка сохранения на сервер:', e);
      }
    }
    toast('💾 Сохранено только в браузер (скачайте content.js)');
  }

  function download() {
    const text = `// Автосохранено из редактора\nwindow.QUEST_CONTENT = ${JSON.stringify(working, null, 2)};\n`;
    const blob = new Blob([text], { type: 'application/javascript' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'content.js';
    a.click();
    toast('⬇ Файл content.js скачан');
  }

  async function upload(file) {
    const text = await file.text();
    try {
      const match = text.match(/window\.QUEST_CONTENT\s*=\s*(\{[\s\S]*\});?\s*$/);
      const obj = match ? JSON.parse(match[1]) : JSON.parse(text);
      working = obj;
      renderEditor();
      toast('📤 Загружено!');
    } catch (e) {
      toast('Ошибка парсинга файла', 'error');
    }
  }

  function reset() {
    if (!confirm('Сбросить все изменения?')) return;
    localStorage.removeItem(STORAGE_KEY);
    working = JSON.parse(JSON.stringify(window.QUEST_CONTENT));
    renderEditor();
    toast('♻ Сброшено');
  }

  buildNav();
  renderEditor();

  document.getElementById('saveBtn').onclick = save;
  document.getElementById('downloadBtn').onclick = download;
  document.getElementById('resetBtn').onclick = reset;
  document.getElementById('uploadInput').onchange = e => {
    if (e.target.files[0]) upload(e.target.files[0]);
  };

  const draft = localStorage.getItem(STORAGE_KEY);
  if (draft) {
    try {
      const obj = JSON.parse(draft);
      if (confirm('Найден черновик. Загрузить?')) {
        working = obj;
        renderEditor();
      }
    } catch {}
  }
})();