let quizSettings = { name: 'Min quiz', answerSeconds: 60 };
let quizSelected = false;
let quizBusy = false;
let quizDraft = {
  ...quizSettings,
  categories: JSON.parse(JSON.stringify(categories))
};
let savedQuizzes = [];
let selectedCategoryIndex = 0;
const exportQuizMarkup = document.getElementById('export-quiz').innerHTML;
const importQuizMarkup = document.getElementById('import-quiz').innerHTML;
const maxQuizImageBytes = 200 * 1024;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function spotifyTrackId(value) {
  const text = value.trim();
  if (!text) return '';
  if (/^[A-Za-z0-9]{22}$/.test(text)) return text;
  const uri = text.match(/^spotify:track:([A-Za-z0-9]{22})$/);
  if (uri) return uri[1];
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') return null;
    return url.pathname.match(/^\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})\/?$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

function googleMapsEmbedUrl(value) {
  let text = value.trim();
  if (!text) return '';
  if (text.length > 20000) return null;
  if (/^<iframe\b/i.test(text)) {
    text = text.match(/\ssrc\s*=\s*(["'])(.*?)\1/i)?.[2]?.replace(/&amp;/g, '&') ?? '';
  }
  try {
    const url = new URL(text);
    const pb = url.searchParams.get('pb');
    if (url.protocol !== 'https:' || !['google.com', 'www.google.com'].includes(url.hostname) ||
        url.port || url.username || url.password || url.pathname !== '/maps/embed' || !pb) return null;
    const embed = `https://www.google.com/maps/embed?${new URLSearchParams({ pb })}`;
    return embed.length <= 20000 ? embed : null;
  } catch {
    return null;
  }
}

function quizImageData(value) {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > Math.ceil(maxQuizImageBytes / 3) * 4 + 30 ||
      !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  try {
    const bytes = atob(value.slice(value.indexOf(',') + 1));
    if (bytes.length > maxQuizImageBytes) return null;
    const valid = value.startsWith('data:image/jpeg;')
      ? bytes.startsWith('\xff\xd8\xff')
      : value.startsWith('data:image/png;')
        ? bytes.startsWith('\x89PNG\r\n\x1a\n')
        : bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP';
    return valid ? value : null;
  } catch {
    return null;
  }
}

async function prepareQuizImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error('Velg et JPG-, PNG- eller WebP-bilde på høyst 10 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('Velg en gyldig JPG-, PNG- eller WebP-fil.');
    }
    if (image.naturalWidth * image.naturalHeight > 40000000) {
      throw new Error('Bildet er for stort. Velg et bilde med lavere oppløsning.');
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    let scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    let data;
    do {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      data = canvas.toDataURL('image/jpeg', 0.8);
      scale *= 0.75;
    } while (data.length > Math.ceil(maxQuizImageBytes / 3) * 4 + 23);
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function validateQuiz(quiz) {
  const validSeconds = value => Number.isInteger(value) && value >= 1 && value <= 3600;
  if (!quiz || typeof quiz.name !== 'string' || !quiz.name.trim() ||
      !validSeconds(quiz.answerSeconds) || !Array.isArray(quiz.categories) ||
      quiz.categories.length < 1 || quiz.categories.length > 20) {
    throw new Error('Fyll ut navn, 1 til 20 kolonner og en svartid fra 1 til 3600 sekunder.');
  }
  let questionCount = 0;
  const validatedCategories = quiz.categories.map((category, col) => {
    if (!category || typeof category.name !== 'string' || !category.name.trim() ||
        !Array.isArray(category.questions) || category.questions.length !== 5) {
      throw new Error(`Kolonne ${col + 1} må ha et kategorinavn og fem spørsmålsfelt.`);
    }
    const questions = category.questions.map((question, row) => {
      const location = `Kolonne ${col + 1}, spørsmål ${row + 1}`;
      if (!question || typeof question.q !== 'string' || typeof question.a !== 'string' ||
          !Number.isSafeInteger(question.points) || question.points < 1 ||
          (question.answerSeconds != null && !validSeconds(question.answerSeconds)) ||
          (question.songSeconds != null && !validSeconds(question.songSeconds)) ||
          (question.spotify != null && typeof question.spotify !== 'string')) {
        throw new Error(`${location}: Sjekk poeng og tider. Bruk hele, positive tall og tider på høyst 3600 sekunder.`);
      }
      const spotify = spotifyTrackId(question.spotify ?? '');
      if (spotify === null) {
        throw new Error(`${location}: Lim inn en gyldig Spotify-lenke til en sang.`);
      }
      const image = quizImageData(question.image ?? '');
      if (image === null) {
        throw new Error(`${location}: Velg bildet på nytt. Bruk JPG, PNG eller WebP på høyst 200 kB i JSON-filen.`);
      }
      if ((question.imageAlt != null && typeof question.imageAlt !== 'string') ||
          (image && (!question.imageAlt?.trim() || question.imageAlt.length > 300))) {
        throw new Error(`${location}: Beskriv bildet med 1 til 300 tegn, uten å røpe svaret.`);
      }
      if (question.mapEmbed != null && typeof question.mapEmbed !== 'string') {
        throw new Error(`${location}: Lim inn en innebyggingslenke fra Google Maps.`);
      }
      const mapEmbed = googleMapsEmbedUrl(question.mapEmbed ?? '');
      if (mapEmbed === null) {
        throw new Error(`${location}: Bruk «Del» og «Bygg inn et kart» i Google Maps, og lim inn HTML-koden derfra.`);
      }
      const q = question.q.trim();
      const a = question.a.trim();
      if ((q || a || spotify || image || mapEmbed) && (!q || !a)) {
        throw new Error(`${location}: Fyll ut både spørsmål og svar, eller fjern innholdet fra spørsmålet.`);
      }
      if (q && a) questionCount++;
      return {
        points: question.points, q, a, spotify, image,
        imageAlt: image ? question.imageAlt.trim() : '', mapEmbed,
        answerSeconds: question.answerSeconds ?? null,
        songSeconds: question.songSeconds ?? 20
      };
    });
    return { name: category.name.trim(), isAudio: questions.some(question => question.spotify), questions };
  });
  if (!questionCount) throw new Error('Legg inn minst ett spørsmål med svar før du lagrer eller starter.');
  return { name: quiz.name.trim(), answerSeconds: quiz.answerSeconds, categories: validatedCategories };
}

function applyQuiz(quiz) {
  quizSettings = { name: quiz.name, answerSeconds: quiz.answerSeconds };
  categories.splice(0, categories.length, ...JSON.parse(JSON.stringify(quiz.categories)));
  quizSelected = true;
  renderSavedQuizzes(quiz.name);
  renderQuizStatus();
  document.getElementById('edit-quiz').hidden = false;
}

function renderQuizStatus(title, description) {
  document.getElementById('selected-quiz').textContent = title ??
    (quizSelected ? `Valgt quiz: ${quizSettings.name}` : 'Ingen quiz valgt');
  document.getElementById('quiz-status-description').textContent = description ??
    (quizSelected ? 'Legg til lagene under. Start spillet når alle er klare.' : 'Hent en lagret quiz, eller lag en ny quiz.');
  document.getElementById('quiz-status').dataset.state = title || quizSelected ? 'ready' : 'empty';
}

function renderQuizEditor() {
  document.getElementById('quiz-name').value = quizDraft.name;
  document.getElementById('column-count').value = quizDraft.categories.length;
  document.getElementById('answer-seconds').value = quizDraft.answerSeconds;
  selectedCategoryIndex = Math.min(selectedCategoryIndex, quizDraft.categories.length - 1);
  document.getElementById('category-navigation').innerHTML = quizDraft.categories.map((category, col) =>
    `<button type="button" id="category-nav-${col}" data-category="${col}" aria-controls="category-panel-${col}" aria-pressed="${col === selectedCategoryIndex}">${col + 1}. ${escapeHtml(category.name || 'Ny kategori')}</button>`
  ).join('');
  document.getElementById('category-editor').innerHTML = quizDraft.categories.map((category, col) => `
    <section id="category-panel-${col}" class="category-editor" data-col="${col}" aria-labelledby="category-title-${col}" ${col === selectedCategoryIndex ? '' : 'hidden'}>
      <h2 id="category-title-${col}">Kolonne ${col + 1}</h2>
      <label for="category-name-${col}">Kategorinavn
        <input id="category-name-${col}" data-field="name" value="${escapeHtml(category.name)}" required maxlength="100">
      </label>
      ${category.questions.map((question, row) => `
        <details class="question-editor" data-row="${row}">
          <summary>Spørsmål ${row + 1}</summary>
          <div class="editor-fields">
            <label for="points-${col}-${row}">Poeng
              <input id="points-${col}-${row}" data-field="points" type="number" min="1" max="9007199254740991" step="1" value="${question.points}" required>
            </label>
            <label for="time-${col}-${row}">Egen svartid i sekunder (valgfritt)
              <input id="time-${col}-${row}" data-field="answerSeconds" type="number" min="1" max="3600" step="1" value="${question.answerSeconds ?? ''}" placeholder="Bruk quizens svartid">
            </label>
          </div>
          <label for="question-${col}-${row}">Spørsmål
            <textarea id="question-${col}-${row}" data-field="q" rows="2">${escapeHtml(question.q)}</textarea>
          </label>
          <label for="answer-${col}-${row}">Svar
            <textarea id="answer-${col}-${row}" data-field="a" rows="2">${escapeHtml(question.a)}</textarea>
          </label>
          <fieldset class="song-editor">
            <legend>Legg til sang</legend>
            <label for="spotify-${col}-${row}">Spotify-lenke (valgfritt)
              <input id="spotify-${col}-${row}" data-field="spotify" type="text" value="${escapeHtml(question.spotify ?? '')}" placeholder="https://open.spotify.com/track/…">
            </label>
            <label for="song-time-${col}-${row}">Spilletid i sekunder
              <input id="song-time-${col}-${row}" data-field="songSeconds" type="number" min="1" max="3600" step="1" value="${question.songSeconds ?? 20}" required>
            </label>
          </fieldset>
          <fieldset class="media-editor">
            <legend>Legg til bilde (valgfritt)</legend>
            <label for="image-${col}-${row}">Velg bilde
              <input id="image-${col}-${row}" data-image-upload type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="image-help-${col}-${row}">
            </label>
            <p id="image-help-${col}-${row}" class="media-help">JPG, PNG eller WebP, maks 10 MB. Bildet tilpasses automatisk og følger med når du eksporterer quizen.</p>
            <img class="editor-image-preview" data-image-preview ${question.image ? `src="${escapeHtml(question.image)}"` : 'hidden'} alt="${escapeHtml(question.imageAlt ?? '')}">
            <div data-image-description ${question.image ? '' : 'hidden'}>
              <label for="image-alt-${col}-${row}">Bildebeskrivelse
                <input id="image-alt-${col}-${row}" data-field="imageAlt" value="${escapeHtml(question.imageAlt ?? '')}" maxlength="300" ${question.image ? 'required' : ''} placeholder="Beskriv motivet uten å røpe svaret">
              </label>
            </div>
            <button type="button" class="secondary-btn" data-remove-image ${question.image ? '' : 'disabled'}>Fjern bilde</button>
            <p class="media-status" data-image-status role="status"></p>
          </fieldset>
          <fieldset class="media-editor">
            <legend>Legg til område (valgfritt)</legend>
            <label for="map-${col}-${row}">Google Maps eller Street View
              <textarea id="map-${col}-${row}" data-field="mapEmbed" rows="2" aria-describedby="map-help-${col}-${row}" placeholder="Lim inn innebyggingslenken eller HTML-koden">${escapeHtml(question.mapEmbed ?? '')}</textarea>
            </label>
            <p id="map-help-${col}-${row}" class="media-help">I Google Maps eller Street View: Åpne delingsmenyen, velg fanen for innebygging og «Kopier HTML». Krever internett. Visningen kan røpe stedsnavnet.</p>
          </fieldset>
        </details>`).join('')}
    </section>`).join('');
}

function selectCategory(index) {
  selectedCategoryIndex = index;
  document.querySelectorAll('.category-editor').forEach((section, col) => {
    section.hidden = col !== index;
  });
  document.querySelectorAll('[data-category]').forEach((button, col) => {
    button.setAttribute('aria-pressed', String(col === index));
  });
}

document.getElementById('category-navigation').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (button) selectCategory(Number(button.dataset.category));
});

function renderSavedQuizzes(selectedName = '') {
  const select = document.getElementById('saved-quizzes');
  select.innerHTML = `<option value="">${savedQuizzes.length ? 'Velg quiz' : 'Ingen quizer lagret'}</option>` +
    savedQuizzes.map(quiz => `<option value="${escapeHtml(quiz.name)}">${escapeHtml(quiz.name)}</option>`).join('');
  select.value = selectedName;
  select.disabled = savedQuizzes.length === 0;
  document.getElementById('load-quiz').disabled = !select.value;
  document.getElementById('load-quiz').textContent = 'Hent quiz';
  document.getElementById('delete-quiz').disabled = !select.value;
  document.getElementById('delete-quiz').textContent = 'Slett quiz';
  document.getElementById('export-quiz').disabled = !select.value;
  document.getElementById('export-quiz').innerHTML = exportQuizMarkup;
}

document.getElementById('saved-quizzes').addEventListener('change', event => {
  document.getElementById('load-quiz').disabled = !event.target.value;
  document.getElementById('load-quiz').textContent = 'Hent quiz';
  document.getElementById('delete-quiz').disabled = !event.target.value;
  document.getElementById('delete-quiz').textContent = 'Slett quiz';
  document.getElementById('export-quiz').disabled = !event.target.value;
  document.getElementById('export-quiz').innerHTML = exportQuizMarkup;
  quizSelected = false;
  document.getElementById('edit-quiz').hidden = true;
  renderQuizStatus();
  renderTeamList();
  saveGame();
  document.getElementById('quiz-picker-error').textContent = '';
  document.getElementById('quiz-picker-status').textContent = '';
});

document.getElementById('export-quiz').addEventListener('click', async () => {
  const saved = savedQuizzes.find(quiz => quiz.name === document.getElementById('saved-quizzes').value);
  if (!saved || quizBusy) return;
  const button = document.getElementById('export-quiz');
  const controls = ['load-quiz', 'saved-quizzes', 'delete-quiz', 'new-quiz', 'edit-quiz', 'export-quiz', 'import-quiz'].map(id => {
    const element = document.getElementById(id);
    return { element, disabled: element.disabled };
  });
  let downloaded = false;
  quizBusy = true;
  controls.forEach(({ element }) => { element.disabled = true; });
  renderTeamList();
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>Klargjør nedlasting';
  document.getElementById('quiz-picker-error').textContent = '';
  renderQuizStatus();
  try {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await button.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 300 }).finished;
    }
    const quiz = validateQuiz(saved);
    const blob = new Blob([JSON.stringify(quiz, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${quiz.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 100)}.json`;
    document.body.append(link);
    try {
      link.click();
      downloaded = true;
      renderQuizStatus('Quizen er eksportert', 'Du kan importere quizen på en annen PC.');
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch {
    document.getElementById('quiz-picker-error').textContent = 'Kunne ikke laste ned quizen. Prøv igjen.';
  } finally {
    quizBusy = false;
    controls.forEach(({ element, disabled }) => { element.disabled = disabled; });
    button.removeAttribute('aria-busy');
    button.innerHTML = downloaded ? '<span aria-hidden="true">✓</span> Eksportert' : exportQuizMarkup;
    renderTeamList();
  }
});

document.getElementById('import-quiz').addEventListener('click', () => {
  if (!quizBusy) document.getElementById('quiz-file').click();
});

document.getElementById('quiz-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || quizBusy) return;
  const controls = ['load-quiz', 'saved-quizzes', 'delete-quiz', 'new-quiz', 'edit-quiz', 'export-quiz', 'import-quiz'].map(id => {
    const element = document.getElementById(id);
    return { element, disabled: element.disabled };
  });
  let selectedName = document.getElementById('saved-quizzes').value;
  const button = document.getElementById('import-quiz');
  quizBusy = true;
  controls.forEach(({ element }) => { element.disabled = true; });
  renderTeamList();
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>Importerer quiz';
  document.getElementById('quiz-picker-error').textContent = '';
  document.getElementById('quiz-picker-status').textContent = '';
  renderQuizStatus();
  try {
    const quiz = validateQuiz(JSON.parse(await file.text()));
    if (savedQuizzes.some(saved => saved.name === quiz.name) &&
        !confirm(`En quiz med navnet «${quiz.name}» finnes allerede. Vil du erstatte den?`)) return;
    const next = savedQuizzes.filter(saved => saved.name !== quiz.name).concat(quiz);
    localStorage.setItem('jeopardy-quizzes', JSON.stringify(next));
    savedQuizzes = next;
    selectedName = quiz.name;
    renderQuizStatus('Quizen er importert', 'Velg «Hent quiz» for å bruke den.');
  } catch (error) {
    document.getElementById('quiz-picker-error').textContent = error instanceof SyntaxError
      ? 'Filen inneholder ikke gyldig JSON. Velg en JSON-fil som er lastet ned fra quizappen.'
      : `Kunne ikke importere quizen. ${error.message}`;
  } finally {
    quizBusy = false;
    controls.forEach(({ element, disabled }) => { element.disabled = disabled; });
    renderSavedQuizzes(selectedName);
    renderTeamList();
    button.removeAttribute('aria-busy');
    button.innerHTML = importQuizMarkup;
    button.focus();
  }
});

function readQuizEditor() {
  const form = document.getElementById('quiz-editor');
  const invalidInput = form.querySelector('input:invalid, textarea:invalid, select:invalid');
  if (invalidInput) {
    const category = invalidInput.closest('[data-col]');
    if (category) selectCategory(Number(category.dataset.col));
    const details = invalidInput.closest('details');
    if (details) details.open = true;
    invalidInput.reportValidity();
    return null;
  }
  try {
    return validateQuiz(quizDraft);
  } catch (error) {
    document.getElementById('editor-error').textContent = error.message;
    return null;
  }
}

document.getElementById('quiz-editor').addEventListener('input', event => {
  const input = event.target;
  document.getElementById('editor-error').textContent = '';
  document.getElementById('editor-status').textContent = '';
  if (input.id === 'quiz-name') quizDraft.name = input.value;
  if (input.id === 'answer-seconds') quizDraft.answerSeconds = input.valueAsNumber;
  if (!input.dataset.field) return;
  const category = quizDraft.categories[Number(input.closest('[data-col]').dataset.col)];
  const questionElement = input.closest('[data-row]');
  if (!questionElement) {
    category.name = input.value;
    const col = Number(input.closest('[data-col]').dataset.col);
    document.getElementById(`category-nav-${col}`).textContent = `${col + 1}. ${input.value || 'Ny kategori'}`;
    return;
  }
  const value = input.type === 'number' ? (input.value === '' ? null : input.valueAsNumber) : input.value;
  category.questions[Number(questionElement.dataset.row)][input.dataset.field] = value;
  if (input.dataset.field === 'mapEmbed') {
    input.setCustomValidity(googleMapsEmbedUrl(value) === null
      ? 'Bruk «Del» og «Bygg inn et kart» i Google Maps, og lim inn HTML-koden derfra.' : '');
  }
  if (input.dataset.field === 'imageAlt') {
    questionElement.querySelector('[data-image-preview]').alt = value;
  }
});

document.getElementById('category-editor').addEventListener('change', async event => {
  const input = event.target;
  if (!input.matches('[data-image-upload]')) return;
  const file = input.files[0];
  input.value = '';
  if (!file || quizBusy) return;
  const element = input.closest('[data-row]');
  const question = quizDraft.categories[Number(input.closest('[data-col]').dataset.col)].questions[Number(element.dataset.row)];
  const status = element.querySelector('[data-image-status]');
  const controls = [...document.getElementById('quiz-editor').querySelectorAll('button, input, textarea, select')].map(control => ({
    element: control, disabled: control.disabled
  }));
  quizBusy = true;
  controls.forEach(({ element }) => { element.disabled = true; });
  input.setAttribute('aria-busy', 'true');
  status.dataset.state = 'loading';
  status.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>Klargjør bildet';
  let added = false;
  try {
    question.image = await prepareQuizImage(file);
    const preview = element.querySelector('[data-image-preview]');
    preview.src = question.image;
    preview.hidden = false;
    element.querySelector('[data-image-description]').hidden = false;
    element.querySelector('[data-field="imageAlt"]').required = true;
    status.dataset.state = 'ready';
    status.textContent = 'Bildet er lagt til.';
    added = true;
  } catch (error) {
    status.dataset.state = 'error';
    status.textContent = `Kunne ikke legge til bildet. ${error.message}`;
  } finally {
    quizBusy = false;
    controls.forEach(({ element, disabled }) => { element.disabled = disabled; });
    element.querySelector('[data-remove-image]').disabled = !question.image;
    input.removeAttribute('aria-busy');
    if (added) element.querySelector('[data-field="imageAlt"]').focus();
  }
});

document.getElementById('category-editor').addEventListener('click', event => {
  const button = event.target.closest('[data-remove-image]');
  if (!button || quizBusy) return;
  const element = button.closest('[data-row]');
  const question = quizDraft.categories[Number(button.closest('[data-col]').dataset.col)].questions[Number(element.dataset.row)];
  question.image = '';
  question.imageAlt = '';
  const preview = element.querySelector('[data-image-preview]');
  preview.hidden = true;
  preview.removeAttribute('src');
  preview.alt = '';
  element.querySelector('[data-image-description]').hidden = true;
  const description = element.querySelector('[data-field="imageAlt"]');
  description.value = '';
  description.required = false;
  button.disabled = true;
  const status = element.querySelector('[data-image-status]');
  status.dataset.state = 'ready';
  status.textContent = 'Bildet er fjernet.';
  document.getElementById('editor-status').textContent = '';
  document.getElementById('editor-error').textContent = '';
  element.querySelector('[data-image-upload]').focus();
});

document.getElementById('column-count').addEventListener('change', event => {
  const input = event.target;
  if (!input.reportValidity()) return;
  const count = input.valueAsNumber;
  if (count < quizDraft.categories.length &&
      !confirm('Kolonnene du fjerner, og spørsmålene i dem, blir borte fra dette utkastet. Vil du fortsette?')) {
    input.value = quizDraft.categories.length;
    return;
  }
  while (quizDraft.categories.length < count) {
    quizDraft.categories.push({
      name: '',
      questions: Array.from({ length: 5 }, (_, row) => ({
        points: (row + 1) * 100, q: '', a: '', answerSeconds: null, spotify: '', songSeconds: 20
      }))
    });
  }
  quizDraft.categories.length = count;
  renderQuizEditor();
});

document.getElementById('save-quiz').addEventListener('click', async () => {
  const button = document.getElementById('save-quiz');
  if (quizBusy || button.disabled) return;
  document.getElementById('editor-error').textContent = '';
  document.getElementById('editor-status').textContent = '';
  const quiz = readQuizEditor();
  if (!quiz) return;
  const next = savedQuizzes.filter(saved => saved.name !== quiz.name).concat(quiz);
  const controls = [...document.getElementById('quiz-editor').querySelectorAll('button, input, textarea, select')].map(element => ({
    element, disabled: element.disabled
  }));
  quizBusy = true;
  controls.forEach(({ element }) => { element.disabled = true; });
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>Lagrer quiz';
  try {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await button.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 300 }).finished;
    }
    localStorage.setItem('jeopardy-quizzes', JSON.stringify(next));
    savedQuizzes = next;
    renderSavedQuizzes(quiz.name);
    document.getElementById('editor-status').textContent = '✓ Quizen er lagret. Du kan gå videre til lag, eller laste ned quizen fra startsiden.';
  } catch {
    document.getElementById('editor-error').textContent = 'Kunne ikke lagre quizen. Sjekk om nettleseren tillater lokal lagring og har ledig plass.';
  } finally {
    quizBusy = false;
    controls.forEach(({ element, disabled }) => { element.disabled = disabled; });
    button.removeAttribute('aria-busy');
    button.textContent = 'Lagre quiz';
    renderTeamList();
  }
});

document.getElementById('load-quiz').addEventListener('click', async () => {
  const quiz = savedQuizzes.find(saved => saved.name === document.getElementById('saved-quizzes').value);
  if (!quiz || quizBusy) return;
  const button = document.getElementById('load-quiz');
  const controls = ['load-quiz', 'saved-quizzes', 'delete-quiz', 'new-quiz', 'edit-quiz', 'export-quiz', 'import-quiz'].map(id => {
    const element = document.getElementById(id);
    return { element, disabled: element.disabled };
  });
  quizBusy = true;
  controls.forEach(({ element }) => { element.disabled = true; });
  renderTeamList();
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>Henter quiz';
  document.getElementById('quiz-picker-error').textContent = '';
  document.getElementById('quiz-picker-status').textContent = 'Henter quiz.';
  renderQuizStatus();
  try {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await button.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 300 }).finished;
    }
    quizDraft = JSON.parse(JSON.stringify(quiz));
    selectedCategoryIndex = 0;
    renderQuizEditor();
    document.getElementById('quiz-picker-error').textContent = '';
    document.getElementById('quiz-picker-status').textContent = '';
    document.getElementById('quiz-editor').requestSubmit();
    button.innerHTML = '<span aria-hidden="true">✓</span> Hentet';
  } catch {
    button.textContent = 'Hent quiz';
    document.getElementById('quiz-picker-status').textContent = '';
    document.getElementById('quiz-picker-error').textContent = 'Kunne ikke hente quizen. Prøv igjen.';
  } finally {
    quizBusy = false;
    controls.forEach(({ element, disabled }) => { element.disabled = disabled; });
    button.removeAttribute('aria-busy');
    renderTeamList();
  }
});

document.getElementById('delete-quiz').addEventListener('click', async () => {
  const quiz = savedQuizzes.find(saved => saved.name === document.getElementById('saved-quizzes').value);
  if (!quiz || quizBusy) return;
  const button = document.getElementById('delete-quiz');
  const controls = ['load-quiz', 'saved-quizzes', 'delete-quiz', 'new-quiz', 'edit-quiz', 'export-quiz', 'import-quiz'].map(id => {
    const element = document.getElementById(id);
    return { element, disabled: element.disabled };
  });
  let deleted = false;
  quizBusy = true;
  controls.forEach(({ element }) => { element.disabled = true; });
  renderTeamList();
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>Sletter quiz';
  document.getElementById('quiz-picker-error').textContent = '';
  document.getElementById('quiz-picker-status').textContent = 'Sletter quiz.';
  renderQuizStatus();
  try {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await button.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 300 }).finished;
    }
    const next = savedQuizzes.filter(saved => saved.name !== quiz.name);
    localStorage.setItem('jeopardy-quizzes', JSON.stringify(next));
    savedQuizzes = next;
    deleted = true;
    document.getElementById('quiz-picker-status').textContent = `Quizen «${quiz.name}» er slettet.`;
  } catch {
    document.getElementById('quiz-picker-status').textContent = '';
    document.getElementById('quiz-picker-error').textContent = 'Kunne ikke slette quizen. Sjekk om nettleseren tillater lokal lagring.';
  } finally {
    quizBusy = false;
    controls.forEach(({ element, disabled }) => { element.disabled = disabled; });
    renderSavedQuizzes(deleted ? '' : quiz.name);
    button.removeAttribute('aria-busy');
    renderTeamList();
    if (deleted) {
      button.innerHTML = '<span aria-hidden="true">✓</span> Slettet';
      document.getElementById(savedQuizzes.length ? 'saved-quizzes' : 'new-quiz').focus();
    }
  }
});

document.getElementById('quiz-editor').noValidate = true;
document.getElementById('quiz-editor').addEventListener('submit', event => {
  event.preventDefault();
  const quiz = readQuizEditor();
  if (!quiz) return;
  applyQuiz(quiz);
  renderTeamList();
  saveGame();
  document.getElementById('editor-screen').classList.remove('active');
  document.getElementById('setup-screen').classList.add('active');
  document.getElementById('team-name-input').focus();
});

document.getElementById('edit-quiz').addEventListener('click', () => {
  quizDraft = JSON.parse(JSON.stringify({ ...quizSettings, categories }));
  selectedCategoryIndex = 0;
  renderQuizEditor();
  document.getElementById('editor-error').textContent = '';
  document.getElementById('editor-status').textContent = '';
  document.getElementById('setup-screen').classList.remove('active');
  document.getElementById('editor-screen').classList.add('active');
  document.getElementById('quiz-name').focus();
});

document.getElementById('new-quiz').addEventListener('click', () => {
  selectedCategoryIndex = 0;
  quizDraft = {
    name: 'Min quiz',
    answerSeconds: 60,
    categories: [{
      name: '',
      questions: Array.from({ length: 5 }, (_, row) => ({
        points: (row + 1) * 100, q: '', a: '', answerSeconds: null, spotify: '', songSeconds: 20
      }))
    }]
  };
  renderQuizEditor();
  document.getElementById('editor-error').textContent = '';
  document.getElementById('editor-status').textContent = '';
  document.getElementById('setup-screen').classList.remove('active');
  document.getElementById('editor-screen').classList.add('active');
  document.getElementById('quiz-name').focus();
});

document.getElementById('back-to-start').addEventListener('click', () => {
  document.getElementById('editor-screen').classList.remove('active');
  document.getElementById('setup-screen').classList.add('active');
  document.getElementById(quizSelected ? 'edit-quiz' : 'new-quiz').focus();
});

try {
  const stored = JSON.parse(localStorage.getItem('jeopardy-quizzes'));
  if (stored !== null) {
    if (!Array.isArray(stored)) throw new Error();
    savedQuizzes = stored.map(validateQuiz);
  }
} catch {
  document.getElementById('quiz-picker-error').textContent = 'Kunne ikke hente lagrede quizer. Nettleserlagringen er utilgjengelig eller inneholder ugyldige data.';
}
renderSavedQuizzes();
renderQuizEditor();
