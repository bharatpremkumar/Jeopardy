// ===== STATE =====
let teams = [];
let currentTeamIndex = 0;
let gameStarted = false;
let gameFinished = false;
let usedQuestions = new Set();
let countdownEndsAt = null;
let countdownPausedMs = null;
let countdownInterval = null;
let spotifyApi = null;
let spotifyController = null;
let songPosition = null;
let songInterval = null;
let countdownDurationSeconds = quizSettings.answerSeconds;
let songDurationSeconds = 20;
let questionsLeft = categories.reduce((total, category) =>
  total + category.questions.filter(q => q.q && q.a).length, 0);

function saveGame() {
  const modal = document.getElementById('modal');
  const activeQuestion = modal.classList.contains('active') && !modal.classList.contains('closing') ? {
    col: Number(modal.dataset.col),
    row: Number(modal.dataset.row),
    revealed: document.getElementById('modal-answer').style.display !== 'none',
    imageVisible: !document.getElementById('question-image').hidden,
    mapVisible: !document.getElementById('question-map').hidden,
    countdownEndsAt,
    countdownPausedMs
  } : null;

  try {
    localStorage.setItem('jeopardy-game', JSON.stringify({
      teams,
      currentTeamIndex,
      gameStarted,
      gameFinished,
      quizSelected,
      quiz: { ...quizSettings, categories },
      usedQuestions: [...usedQuestions],
      activeQuestion
    }));
    document.getElementById('game-storage-error').hidden = true;
  } catch (error) {
    console.warn('Kunne ikke lagre spillet i nettleseren.', error);
    const warning = document.getElementById('game-storage-error');
    warning.textContent = 'Endringene kunne ikke lagres. Nettleserlagringen er full eller utilgjengelig. Ikke last siden på nytt.';
    warning.hidden = false;
  }
}

function restoreGame() {
  try {
    const saved = JSON.parse(localStorage.getItem('jeopardy-game'));
    if (!saved || !Array.isArray(saved.teams) || saved.teams.length > 8 ||
        !saved.teams.every(team => team && typeof team.name === 'string' &&
          team.name.trim() && Number.isSafeInteger(team.score)) ||
        !Number.isInteger(saved.currentTeamIndex) || saved.currentTeamIndex < 0 ||
        saved.currentTeamIndex >= Math.max(saved.teams.length, 1) ||
        typeof saved.gameStarted !== 'boolean' ||
        (saved.gameStarted && saved.quizSelected === false) ||
        (saved.gameStarted && saved.teams.length < 2) ||
        !Array.isArray(saved.usedQuestions)) return;

    const restoredQuiz = saved.quiz ? validateQuiz(saved.quiz) : validateQuiz({ ...quizSettings, categories });
    const restoredQuestions = new Set(saved.usedQuestions);
    for (const key of restoredQuestions) {
      if (typeof key !== 'string' || !/^\d+-\d+$/.test(key)) return;
      const [col, row] = key.split('-').map(Number);
      const question = restoredQuiz.categories[col]?.questions[row];
      if (!question?.q || !question.a) return;
    }

    if (saved.quizSelected !== false) applyQuiz(restoredQuiz);
    quizDraft = JSON.parse(JSON.stringify(restoredQuiz));
    renderQuizEditor();
    teams = saved.teams.map(team => ({ ...team, score: Math.max(0, team.score) }));
    currentTeamIndex = saved.currentTeamIndex;
    gameFinished = saved.gameFinished === true;
    usedQuestions = restoredQuestions;
    questionsLeft = categories.reduce((total, category) =>
      total + category.questions.filter(q => q.q && q.a).length, 0) - usedQuestions.size;

    if (!saved.gameStarted) {
      renderTeamList();
      return;
    }

    startGame(false);
    if (gameFinished || questionsLeft === 0) {
      showWinner();
      return;
    }

    const active = saved.activeQuestion;
    if (active && Number.isInteger(active.col) && Number.isInteger(active.row) &&
        categories[active.col]?.questions[active.row]?.q &&
        !usedQuestions.has(`${active.col}-${active.row}`)) {
      openQuestion(active.col, active.row, false);
      if (active.imageVisible === true) toggleQuestionMedia('image', false, false);
      if (active.mapVisible === true) toggleQuestionMedia('map', false, false);
      if (Number.isSafeInteger(active.countdownPausedMs) && active.countdownPausedMs > 0) {
        startCountdown(Date.now() + active.countdownPausedMs, false);
        toggleCountdown();
      } else if (Number.isSafeInteger(active.countdownEndsAt) && active.countdownEndsAt > 0) {
        startCountdown(active.countdownEndsAt, false);
      }
      if (active.revealed) revealAnswer(false);
    }
  } catch (error) {
    console.warn('Kunne ikke hente lagret spill fra nettleseren.', error);
  }
}

function restartGame() {
  try {
    localStorage.removeItem('jeopardy-game');
  } catch (error) {
    console.warn('Kunne ikke fjerne lagret spill fra nettleseren.', error);
  }
  location.reload();
}

// ===== SETUP =====
const teamInput = document.getElementById('team-name-input');
teamInput.addEventListener('keydown', e => { if (e.key === 'Enter') addTeam(); });
teamInput.addEventListener('input', () => {
  document.getElementById('team-error').textContent = '';
  teamInput.removeAttribute('aria-invalid');
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
  if (document.getElementById('modal').classList.contains('active')) {
    e.preventDefault();
    closeModal();
  } else if (gameStarted && !gameFinished) {
    e.preventDefault();
    endGame();
  }
});

function addTeam() {
  const name = teamInput.value.trim();
  let message = '';
  if (!name) {
    message = 'Skriv inn et lagnavn.';
  } else if (teams.some(t => t.name.toLowerCase() === name.toLowerCase())) {
    message = 'Et lag med dette navnet finnes allerede.';
  } else if (teams.length >= 8) {
    message = 'Du kan legge til maksimalt 8 lag.';
  }
  if (message) {
    document.getElementById('team-error').textContent = message;
    teamInput.setAttribute('aria-invalid', 'true');
    teamInput.focus();
    return;
  }
  teams.push({ name, score: 0 });
  teamInput.value = '';
  renderTeamList();
  saveGame();
}

function removeTeam(i) {
  teams.splice(i, 1);
  renderTeamList();
  saveGame();
}

function renderTeamList() {
  document.getElementById('team-error').textContent = '';
  teamInput.removeAttribute('aria-invalid');
  const list = document.getElementById('team-list');
  const colors = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c','#e67e22','#e91e63'];
  list.innerHTML = teams.map((t, i) =>
    `<li><span><span style="color:${colors[i%colors.length]}">● </span>${escapeHtml(t.name)}</span><button class="remove-team" onclick="removeTeam(${i})">✕</button></li>`
  ).join('');
  document.getElementById('start-btn').disabled = teams.length < 2 || !quizSelected || quizBusy;
}

async function startGame(animate = true) {
  const loading = document.getElementById('loading-screen');
  if (teams.length < 2 || !quizSelected || quizBusy || gameStarted ||
      loading.classList.contains('active')) return;
  try {
    if (animate) {
      document.getElementById('setup-screen').classList.remove('active');
      loading.classList.add('active');
      loading.focus();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await loading.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400 }).finished;
      }
    }
    questionsLeft = categories.reduce((total, category) =>
      total + category.questions.filter(q => q.q && q.a).length, 0) - usedQuestions.size;
    renderScoreboard();
    renderBoard();
    updateTurn();
    gameStarted = true;
    document.getElementById('editor-screen').classList.remove('active');
    document.getElementById('setup-screen').classList.remove('active');
    document.getElementById('game-screen').classList.add('active');
    if (animate) document.querySelector('.board-scroll').focus();
    saveGame();
  } catch {
    document.getElementById('setup-screen').classList.add('active');
    document.getElementById('quiz-picker-error').textContent = 'Kunne ikke starte spillet. Prøv igjen.';
    document.getElementById('start-btn').focus();
  } finally {
    loading.classList.remove('active');
  }
}

// ===== GAME =====
function renderScoreboard() {
  const sb = document.getElementById('scoreboard');
  sb.innerHTML = teams.map((t, i) =>
    `<div class="team-score" id="team-${i}">
      <button type="button" class="team-select" onclick="selectTeam(${i})" aria-pressed="${i === currentTeamIndex}">
        <span class="team-name">${escapeHtml(t.name)}</span>
        <span class="score-value">${t.score}</span>
      </button>
      <div class="score-controls">
        <button type="button" onclick="adjustScore(${i}, 100)" aria-label="Legg til 100 poeng for lag ${i + 1}">+100</button>
        <button type="button" onclick="adjustScore(${i}, -100)" aria-label="Trekk fra 100 poeng for lag ${i + 1}" ${t.score === 0 ? 'disabled' : ''}>−100</button>
      </div>
    </div>`
  ).join('');
}

function adjustScore(teamIndex, amount) {
  teams[teamIndex].score = Math.max(0, teams[teamIndex].score + amount);
  renderScoreboard();
  updateTurn();
  saveGame();
}

function selectTeam(teamIndex) {
  currentTeamIndex = teamIndex;
  updateTurn();
  saveGame();
}

function updateTurn() {
  document.querySelectorAll('.team-score').forEach((el, i) => {
    el.classList.toggle('active-team', i === currentTeamIndex);
  });
  document.querySelectorAll('.team-select').forEach((el, i) => {
    el.setAttribute('aria-pressed', String(i === currentTeamIndex));
  });
}

function renderBoard() {
  const board = document.getElementById('board');
  board.style.gridTemplateColumns = `repeat(${categories.length}, minmax(0, 1fr))`;
  board.style.minWidth = `${categories.length * 120}px`;
  let html = '';
  categories.forEach(c => {
    html += `<div class="category-header"><span>${escapeHtml(c.name)}</span></div>`;
  });
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < categories.length; col++) {
      const q = categories[col].questions[row];
      if (q.q && q.a && !usedQuestions.has(`${col}-${row}`)) {
        html += `<button type="button" class="cell" id="cell-${col}-${row}" onclick="openQuestion(${col},${row})" aria-label="${escapeHtml(categories[col].name)}, ${q.points} poeng">${q.points}</button>`;
      } else {
        html += `<div class="cell used" id="cell-${col}-${row}"></div>`;
      }
    }
  }
  categoryHeaderObserver.disconnect();
  board.innerHTML = html;
  board.querySelectorAll('.category-header').forEach(header => categoryHeaderObserver.observe(header));
  fitCategoryHeaders();
}

function fitCategoryHeaders() {
  document.querySelectorAll('.category-header').forEach(header => {
    const style = getComputedStyle(header);
    const height = header.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (header.clientWidth === 0 || height <= 0) return;
    const label = header.firstElementChild;
    const width = header.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    let min = 8;
    let max = Math.floor(height / 1.05);
    label.style.fontSize = `${min}px`;
    label.style.overflowWrap = 'normal';
    if (label.scrollWidth > width) label.style.overflowWrap = 'anywhere';
    while (min < max) {
      const size = Math.ceil((min + max) / 2);
      label.style.fontSize = `${size}px`;
      if (label.scrollHeight <= height && label.scrollWidth <= width) {
        min = size;
      } else {
        max = size - 1;
      }
    }
    label.style.fontSize = `${min}px`;
  });
}

const categoryHeaderObserver = new ResizeObserver(fitCategoryHeaders);
document.fonts.ready.then(fitCategoryHeaders);
document.fonts.addEventListener('loadingdone', fitCategoryHeaders);

function openQuestion(col, row, animate = true) {
  if (document.getElementById('modal').classList.contains('active')) return;
  const cell = document.getElementById(`cell-${col}-${row}`);
  if (cell.classList.contains('used')) return;
  const cat = categories[col];
  const q = cat.questions[row];
  countdownDurationSeconds = q.answerSeconds ?? quizSettings.answerSeconds;
  songDurationSeconds = q.songSeconds ?? 20;

  clearInterval(countdownInterval);
  countdownEndsAt = null;
  countdownPausedMs = null;
  const mediaCountdown = !q.spotify && Boolean(q.image || q.mapEmbed);
  const countdown = document.getElementById('countdown');
  countdown.hidden = true;
  countdown.classList.toggle('countdown-bar', mediaCountdown);
  document.getElementById(mediaCountdown ? 'question-media-actions' : 'countdown-controls').append(countdown);
  const countdownButton = document.getElementById('countdown-btn');
  countdownButton.hidden = Boolean(q.spotify) || mediaCountdown;
  countdownButton.textContent = 'Start nedtelling';
  document.getElementById('countdown-controls').hidden = mediaCountdown;
  document.getElementById('modal-category').textContent = cat.name;
  document.getElementById('modal-points').textContent = q.points + ' poeng';
  document.getElementById('modal-question').textContent = q.spotify ? `🎧\n${q.q}` : q.q;
  document.getElementById('modal-answer').textContent = q.a;
  document.getElementById('modal-answer').style.display = 'none';
  document.getElementById('question-media-actions').hidden = !q.image && !q.mapEmbed;
  ['image', 'map'].forEach(type => {
    const container = document.getElementById(`question-${type}`);
    container.hidden = true;
    container.replaceChildren();
    const button = document.getElementById(`show-${type}-btn`);
    button.hidden = !(type === 'image' ? q.image : q.mapEmbed);
    button.textContent = type === 'image' ? 'Vis bilde' : 'Vis område';
    button.setAttribute('aria-expanded', 'false');
  });
  document.querySelector('.modal').scrollTop = 0;
  document.getElementById('reveal-btn').style.display = 'inline-block';
  document.getElementById('team-award').style.display = 'none';
  document.getElementById('modal').classList.add('active');
  document.getElementById('modal').dataset.col = col;
  document.getElementById('modal').dataset.row = row;
  document.getElementById('question-front').textContent = q.points;
  cell.classList.add('open');
  const playButton = document.getElementById('play-song-btn');
  playButton.hidden = !q.spotify;
  playButton.textContent = 'Spill av sangen';
  playButton.classList.remove('playing', 'paused', 'warning');
  loadSong();

  if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const source = cell.getBoundingClientRect();
    const target = document.getElementById('modal').getBoundingClientRect();
    document.querySelector('.question-card').animate([
      {
        left: `${source.left - target.left}px`,
        top: `${source.top - target.top}px`,
        width: `${source.width}px`,
        height: `${source.height}px`,
        transform: 'rotateY(0deg)'
      },
      {
        left: '0px',
        top: '0px',
        width: '100%',
        height: '100%',
        transform: 'rotateY(180deg)'
      }
    ], { duration: 600, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
  }
  saveGame();
}

function toggleQuestionMedia(type, animate = true, startTimer = true) {
  const modal = document.getElementById('modal');
  if (!['image', 'map'].includes(type) || !modal.classList.contains('active') ||
      modal.classList.contains('closing')) return;
  const question = categories[modal.dataset.col].questions[modal.dataset.row];
  const source = type === 'image' ? quizImageData(question.image ?? '') : googleMapsEmbedUrl(question.mapEmbed ?? '');
  if (!source) return;
  const container = document.getElementById(`question-${type}`);
  const button = document.getElementById(`show-${type}-btn`);
  const show = container.hidden;
  container.replaceChildren();
  container.hidden = !show;
  button.textContent = type === 'image' ? (show ? 'Skjul bilde' : 'Vis bilde') : (show ? 'Skjul område' : 'Vis område');
  button.setAttribute('aria-expanded', String(show));
  if (show) {
    const media = document.createElement(type === 'image' ? 'img' : 'iframe');
    if (type === 'image') {
      media.alt = question.imageAlt;
      media.addEventListener('load', () => {
        if (container.contains(media)) fitQuestionMedia(true);
      }, { once: true });
      media.addEventListener('error', () => {
        container.textContent = 'Kunne ikke vise bildet. Velg bildet på nytt i redigeringen.';
      }, { once: true });
    } else {
      media.title = 'Google Maps eller Street View for spørsmålet';
      media.allowFullscreen = true;
      media.referrerPolicy = 'no-referrer';
      media.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
    }
    media.src = source;
    container.append(media);
    if (startTimer && !question.spotify && countdownEndsAt === null) startCountdown();
    if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      container.animate([
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 240, easing: 'ease-out' });
    }
  }
  if (!show && ['image', 'map'].every(mediaType => document.getElementById(`question-${mediaType}`).hidden)) {
    if (!question.spotify) {
      clearInterval(countdownInterval);
      countdownEndsAt = null;
      countdownPausedMs = null;
      document.getElementById('countdown').hidden = true;
    }
    document.querySelector('.modal').scrollTo({ top: 0, behavior: 'instant' });
  } else {
    fitQuestionMedia(true);
  }
  saveGame();
}

function fitQuestionMedia(scroll = false) {
  const overlay = document.getElementById('modal');
  if (!overlay.classList.contains('active') || overlay.classList.contains('closing')) return;
  const media = ['image', 'map'].map(type => document.getElementById(`question-${type}`))
    .filter(container => !container.hidden);
  if (!media.length) return;
  const modal = document.querySelector('.modal');
  const controls = document.getElementById('question-media-actions');
  const imageOnly = media.length === 1 && media[0].id === 'question-image';
  const anchor = imageOnly ? document.getElementById('modal-question') : controls;
  const outerHeight = element => {
    const style = getComputedStyle(element);
    return style.display === 'none' ? 0 :
      element.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
  };
  const reserved = [controls, document.getElementById('countdown-controls'),
    document.getElementById('modal-answer'), document.getElementById('reveal-btn'),
    document.getElementById('team-award')].reduce((height, element) => height + outerHeight(element),
      32 + (imageOnly ? outerHeight(anchor) : 0));
  const margins = media.reduce((height, element) => height + outerHeight(element) - element.offsetHeight, 0);
  const available = Math.max(imageOnly ? 80 : 160, (modal.clientHeight - reserved - margins) / media.length);
  media.forEach(container => container.style.setProperty('--media-height', `${available}px`));
  const last = Array.from(modal.children).filter(element => getComputedStyle(element).display !== 'none').at(-1);
  const contentHeight = last.getBoundingClientRect().bottom - anchor.getBoundingClientRect().top;
  modal.style.setProperty('--media-scroll-space', `${Math.max(0, modal.clientHeight - contentHeight - 16)}px`);
  if (scroll) {
    modal.scrollTo({
      top: modal.scrollTop + anchor.getBoundingClientRect().top - modal.getBoundingClientRect().top - 16,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  }
}

const questionMediaLayoutObserver = new ResizeObserver(() => fitQuestionMedia(true));
questionMediaLayoutObserver.observe(document.querySelector('.modal'), { box: 'border-box' });
questionMediaLayoutObserver.observe(document.getElementById('question-media-actions'));

window.onSpotifyIframeApiReady = IFrameAPI => {
  spotifyApi = IFrameAPI;
  loadSong();
};

function loadSong() {
  const modal = document.getElementById('modal');
  if (!spotifyApi || !modal.classList.contains('active')) return;
  const q = categories[modal.dataset.col].questions[modal.dataset.row];
  if (!q.spotify) return;
  const uri = `spotify:track:${q.spotify}`;
  if (spotifyController) {
    spotifyController.loadUri(uri);
    return;
  }
  spotifyApi.createController(document.getElementById('spotify-embed'), { uri }, controller => {
    spotifyController = controller;
    controller.addListener('playback_update', e => {
      if (!document.getElementById('play-song-btn').classList.contains('playing')) return;
      songPosition = { ms: e.data.position, at: Date.now(), running: !e.data.isPaused && !e.data.isBuffering };
    });
  });
}

function updateSongTimer() {
  const button = document.getElementById('play-song-btn');
  const played = songPosition.running ? songPosition.ms + Date.now() - songPosition.at : songPosition.ms;
  const seconds = Math.max(0, Math.ceil((songDurationSeconds * 1000 - played) / 1000));
  if (seconds > 0) {
    button.textContent = button.classList.contains('paused') ? `Pause ${seconds} sek` : `${seconds} sek`;
    button.classList.toggle('warning', seconds <= 10);
    button.style.setProperty('--countdown-hue', String(seconds / songDurationSeconds * 120));
    return;
  }
  clearInterval(songInterval);
  spotifyController.pause();
  button.textContent = 'Spill av på nytt';
  button.classList.remove('playing', 'warning');
}

function playSong() {
  const button = document.getElementById('play-song-btn');
  if (!spotifyController || document.getElementById('modal').classList.contains('closing')) return;
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    button.animate([
      { transform: 'scale(0.96)' },
      { transform: 'scale(1)' }
    ], { duration: 180, easing: 'ease-out' });
  }
  if (button.classList.contains('playing')) {
    clearInterval(songInterval);
    spotifyController.pause();
    const played = songPosition.running ? songPosition.ms + Date.now() - songPosition.at : songPosition.ms;
    songPosition = { ms: played, at: Date.now(), running: false };
    button.classList.replace('playing', 'paused');
    updateSongTimer();
    return;
  }
  if (button.classList.contains('paused')) {
    button.classList.replace('paused', 'playing');
    updateSongTimer();
    songInterval = setInterval(updateSongTimer, 250);
    spotifyController.resume();
    return;
  }
  button.classList.add('playing');
  songPosition = { ms: 0, at: Date.now(), running: false };
  updateSongTimer();
  songInterval = setInterval(updateSongTimer, 250);
  spotifyController.seek(0);
  spotifyController.play();
}

function toggleCountdown() {
  if (document.getElementById('modal').classList.contains('closing')) return;
  if (countdownPausedMs !== null) {
    startCountdown(Date.now() + countdownPausedMs);
    return;
  }
  if (countdownEndsAt <= Date.now()) return;
  clearInterval(countdownInterval);
  countdownPausedMs = countdownEndsAt - Date.now();
  updateCountdown();
  saveGame();
}

function startCountdown(endsAt = Date.now() + countdownDurationSeconds * 1000, animate = true) {
  const modal = document.getElementById('modal');
  if (!modal.classList.contains('active') || modal.classList.contains('closing') ||
      categories[modal.dataset.col].questions[modal.dataset.row].spotify) return;
  clearInterval(countdownInterval);
  countdownEndsAt = endsAt;
  countdownPausedMs = null;
  document.getElementById('countdown').hidden = false;
  document.getElementById('countdown-btn').textContent = 'Start på nytt';
  updateCountdown();
  if (countdownEndsAt > Date.now()) {
    countdownInterval = setInterval(updateCountdown, 250);
  }
  if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.getElementById('countdown').animate([
      { opacity: 0, transform: 'translateY(6px) scale(0.96)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' }
    ], { duration: 220, easing: 'ease-out' });
  }
  saveGame();
}

function updateCountdown() {
  const paused = countdownPausedMs !== null;
  const seconds = Math.max(0, Math.ceil((paused ? countdownPausedMs : countdownEndsAt - Date.now()) / 1000));
  const countdown = document.getElementById('countdown');
  document.getElementById('countdown-time').textContent =
    `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  document.getElementById('countdown-label').textContent = paused ? 'Pause' : seconds > 0 ? 'Tid igjen' : 'Tiden er ute!';
  document.getElementById('countdown-hint').textContent = paused
    ? 'Trykk for å fortsette' : seconds > 0 ? 'Trykk for å pause' : '';
  countdown.classList.toggle('paused', paused);
  countdown.style.setProperty('--elapsed', String(60 * (1 - Math.min(seconds / countdownDurationSeconds, 1))));
  countdown.style.setProperty('--remaining', String(Math.min(seconds / countdownDurationSeconds, 1)));
  countdown.style.setProperty('--countdown-hue', String(Math.min(seconds / countdownDurationSeconds, 1) * 120));
  countdown.classList.toggle('warning', seconds > 0 && seconds <= 10);
  countdown.classList.toggle('expired', seconds === 0);
  if (seconds === 0) clearInterval(countdownInterval);
}

function revealAnswer(animate = true) {
  if (document.getElementById('modal').classList.contains('closing')) return;
  document.getElementById('modal-answer').style.display = 'block';
  document.getElementById('reveal-btn').style.display = 'none';
  const award = document.getElementById('team-award');
  award.style.display = 'flex';
  award.innerHTML = teams.map((t, i) =>
    `<button class="award-btn" onclick="awardPoints(${i})">${escapeHtml(t.name)}</button>`
  ).join('') + `<button class="award-btn no-one" onclick="awardPoints(-1)">Ingen riktig</button>`;
  if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    [document.getElementById('modal-answer'), award].forEach(element => {
      element.animate([
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 240, easing: 'ease-out' });
    });
  }
  saveGame();
}

async function awardPoints(teamIndex) {
  const modal = document.getElementById('modal');
  if (!modal.classList.contains('active') || modal.classList.contains('closing')) return;
  const col = parseInt(modal.dataset.col);
  const row = parseInt(modal.dataset.row);
  const key = `${col}-${row}`;
  if (usedQuestions.has(key)) return;
  const points = categories[col].questions[row].points;

  if (teamIndex >= 0) {
    teams[teamIndex].score += points;
  }

  document.getElementById(`cell-${col}-${row}`).classList.add('used');
  document.getElementById(`cell-${col}-${row}`).textContent = '';
  usedQuestions.add(key);
  questionsLeft--;

  const closing = closeModal();
  renderScoreboard();

  updateTurn();
  saveGame();

  await closing;
  if (questionsLeft === 0 && !gameFinished) {
    showWinner();
  }
}

async function closeModal(animate = true) {
  const modal = document.getElementById('modal');
  if (animate && modal.classList.contains('closing')) return;
  const card = document.querySelector('.question-card');
  const cell = document.querySelector('.cell.open');
  const style = getComputedStyle(card);
  const start = {
    left: style.left, top: style.top, width: style.width, height: style.height,
    transform: style.transform
  };
  clearInterval(countdownInterval);
  countdownEndsAt = null;
  countdownPausedMs = null;
  clearInterval(songInterval);
  spotifyController?.pause();
  ['image', 'map'].forEach(type => {
    const container = document.getElementById(`question-${type}`);
    container.hidden = true;
    container.replaceChildren();
  });
  card.getAnimations().forEach(animation => animation.cancel());
  try {
    if (animate && cell && modal.classList.contains('active') &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      modal.classList.add('closing');
      modal.inert = true;
      saveGame();
      const target = cell.getBoundingClientRect();
      const overlay = modal.getBoundingClientRect();
      document.getElementById('question-front').textContent = cell.classList.contains('used') ? '' : categories[modal.dataset.col].questions[modal.dataset.row].points;
      await card.animate([
        start,
        {
          left: `${target.left - overlay.left}px`,
          top: `${target.top - overlay.top}px`,
          width: `${target.width}px`,
          height: `${target.height}px`,
          transform: 'rotateY(0deg)'
        }
      ], { duration: 320, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }).finished;
    }
  } catch {
  } finally {
    cell?.classList.remove('open');
    modal.classList.remove('active', 'closing');
    modal.inert = false;
    saveGame();
    if (animate && cell && !gameFinished) cell.focus();
  }
}

function endGame() {
  if (confirm('Vil dere avslutte spillet og vise resultatet?')) {
    showWinner();
  }
}

function showWinner() {
  gameFinished = true;
  closeModal(false);
  document.getElementById('game-screen').classList.remove('active');
  document.getElementById('winner-screen').classList.add('active');
  const sorted = [...teams].sort((a, b) => b.score - a.score);
  const container = document.getElementById('final-scores');
  container.innerHTML = sorted.map((t, i) =>
    `<div class="final-score-row ${i === 0 ? 'winner' : ''}">
      <div class="final-rank">#${i + 1}</div>
      <div class="final-name">${i === 0 ? '👑 ' : ''}${escapeHtml(t.name)}</div>
      <div class="final-pts">${t.score}</div>
    </div>`
  ).join('');
}

restoreGame();
if (!gameStarted) {
  document.getElementById('setup-screen').classList.add('active');
}
