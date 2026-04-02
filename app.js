import {
  ANSWER_KEY_CONFIG,
  ENDINGS_CONFIG,
  MUSIC_CONFIG,
  QUESTIONS_CONFIG,
  SCORING_CONFIG,
} from "./config.js";

const dom = {
  startScreen: document.getElementById("start-screen"),
  quizScreen: document.getElementById("quiz-screen"),
  resultScreen: document.getElementById("result-screen"),
  startBtn: document.getElementById("start-btn"),
  nextBtn: document.getElementById("next-btn"),
  restartBtn: document.getElementById("restart-btn"),
  questionCounter: document.getElementById("question-counter"),
  questionText: document.getElementById("question-text"),
  answers: document.getElementById("answers"),
  feedback: document.getElementById("feedback"),
  scoreValue: document.getElementById("score-value"),
  finalScore: document.getElementById("final-score"),
  resultTitle: document.getElementById("result-title"),
  resultText: document.getElementById("result-text"),
  resultStats: document.getElementById("result-stats"),
  correctDeltaInput: document.getElementById("correct-delta"),
  wrongDeltaInput: document.getElementById("wrong-delta"),
  masterVolumeInput: document.getElementById("master-volume"),
  bgmVolumeInput: document.getElementById("bgm-volume"),
  sfxVolumeInput: document.getElementById("sfx-volume"),
};

const state = {
  currentQuestionIndex: 0,
  score: SCORING_CONFIG.start,
  correctCount: 0,
  wrongCount: 0,
  answeredCurrent: false,
};

const runtimeSettings = {
  correctDelta: SCORING_CONFIG.correctDelta,
  wrongDelta: normalizeWrongDelta(SCORING_CONFIG.wrongDelta),
  masterVolume: 0.9,
  bgmVolume: 0.6,
  sfxVolume: 0.85,
};

const questionTrackById = new Map(
  (Array.isArray(MUSIC_CONFIG.questionTracks) ? MUSIC_CONFIG.questionTracks : []).map((track) => [
    track.questionId,
    track.src,
  ]),
);

let currentBgmAudio = null;

init();

function init() {
  try {
    validateConfig();
    setScreen("start");
    syncInputsWithSettings();
    bindEvents();
    updateScoreUI();
  } catch (error) {
    console.error(error);
    showFatalError(error);
  }
}

function validateConfig() {
  const errors = [];

  if (!Array.isArray(QUESTIONS_CONFIG) || QUESTIONS_CONFIG.length !== 12) {
    errors.push("QUESTIONS_CONFIG должен содержать ровно 12 вопросов.");
  }

  if (!Array.isArray(ENDINGS_CONFIG) || ENDINGS_CONFIG.length !== 5) {
    errors.push("ENDINGS_CONFIG должен содержать ровно 5 концовок.");
  }

  if (!Array.isArray(MUSIC_CONFIG.questionTracks) || MUSIC_CONFIG.questionTracks.length !== 12) {
    errors.push("MUSIC_CONFIG.questionTracks должен содержать ровно 12 треков.");
  }

  const seenQuestionIds = new Set();

  for (const question of QUESTIONS_CONFIG) {
    if (!question?.id) {
      errors.push("Каждый вопрос должен иметь id.");
      continue;
    }

    if (seenQuestionIds.has(question.id)) {
      errors.push(`Найден дублирующийся question.id: ${question.id}`);
    }
    seenQuestionIds.add(question.id);

    if (!Array.isArray(question.options) || question.options.length !== 4) {
      errors.push(`Вопрос ${question.id} должен содержать ровно 4 варианта ответа.`);
      continue;
    }

    if (!Object.hasOwn(ANSWER_KEY_CONFIG, question.id)) {
      errors.push(`Для вопроса ${question.id} отсутствует правильный ответ в ANSWER_KEY_CONFIG.`);
      continue;
    }

    const answerOptionIds = new Set(question.options.map((option) => option.id));
    if (!answerOptionIds.has(ANSWER_KEY_CONFIG[question.id])) {
      errors.push(
        `Для вопроса ${question.id} правильный ответ (${ANSWER_KEY_CONFIG[question.id]}) не найден в списке options.`,
      );
    }

    if (!questionTrackById.has(question.id)) {
      errors.push(`Для вопроса ${question.id} отсутствует трек в MUSIC_CONFIG.questionTracks.`);
    }
  }

  const endingIds = new Set();
  for (const ending of ENDINGS_CONFIG) {
    endingIds.add(ending.id);
    if (!Object.hasOwn(MUSIC_CONFIG.endingTracks, ending.id)) {
      errors.push(`Для концовки ${ending.id} отсутствует трек в MUSIC_CONFIG.endingTracks.`);
    }
  }

  if (endingIds.size !== 5) {
    errors.push("ENDINGS_CONFIG содержит дублирующиеся id концовок.");
  }

  if (!MUSIC_CONFIG.sfx?.correct || !MUSIC_CONFIG.sfx?.wrong) {
    errors.push("MUSIC_CONFIG.sfx должен содержать пути correct и wrong.");
  }

  if (errors.length > 0) {
    throw new Error(`Ошибка в конфигурации:\n- ${errors.join("\n- ")}`);
  }
}

function bindEvents() {
  dom.startBtn.addEventListener("click", startGame);
  dom.nextBtn.addEventListener("click", goNextQuestion);
  dom.restartBtn.addEventListener("click", restartToStart);
}

function syncInputsWithSettings() {
  dom.correctDeltaInput.value = String(runtimeSettings.correctDelta);
  dom.wrongDeltaInput.value = String(Math.abs(runtimeSettings.wrongDelta));
  dom.masterVolumeInput.value = String(Math.round(runtimeSettings.masterVolume * 100));
  dom.bgmVolumeInput.value = String(Math.round(runtimeSettings.bgmVolume * 100));
  dom.sfxVolumeInput.value = String(Math.round(runtimeSettings.sfxVolume * 100));
}

function applySettingsFromInputs() {
  const inputCorrect = Number(dom.correctDeltaInput.value);
  const inputWrongPenalty = Number(dom.wrongDeltaInput.value);
  const inputMaster = Number(dom.masterVolumeInput.value);
  const inputBgm = Number(dom.bgmVolumeInput.value);
  const inputSfx = Number(dom.sfxVolumeInput.value);

  runtimeSettings.correctDelta = clampNumber(
    Number.isFinite(inputCorrect) ? inputCorrect : SCORING_CONFIG.correctDelta,
    1,
    100,
  );
  runtimeSettings.wrongDelta = normalizeWrongDelta(
    Number.isFinite(inputWrongPenalty) ? -inputWrongPenalty : SCORING_CONFIG.wrongDelta,
  );
  runtimeSettings.masterVolume = clamp01(
    Number.isFinite(inputMaster) ? inputMaster / 100 : runtimeSettings.masterVolume,
  );
  runtimeSettings.bgmVolume = clamp01(
    Number.isFinite(inputBgm) ? inputBgm / 100 : runtimeSettings.bgmVolume,
  );
  runtimeSettings.sfxVolume = clamp01(
    Number.isFinite(inputSfx) ? inputSfx / 100 : runtimeSettings.sfxVolume,
  );

  syncInputsWithSettings();
}

function startGame() {
  applySettingsFromInputs();
  resetGameState();
  setScreen("quiz");
  renderQuestion();
}

function resetGameState() {
  state.currentQuestionIndex = 0;
  state.score = clampNumber(SCORING_CONFIG.start, SCORING_CONFIG.min, SCORING_CONFIG.max);
  state.correctCount = 0;
  state.wrongCount = 0;
  state.answeredCurrent = false;
  updateScoreUI();
}

function renderQuestion() {
  const question = QUESTIONS_CONFIG[state.currentQuestionIndex];
  if (!question) {
    showResult();
    return;
  }

  state.answeredCurrent = false;
  dom.feedback.classList.add("hidden");
  dom.feedback.textContent = "";
  dom.nextBtn.classList.add("hidden");
  dom.nextBtn.disabled = true;
  dom.nextBtn.textContent =
    state.currentQuestionIndex === QUESTIONS_CONFIG.length - 1 ? "Показать результат" : "Далее";

  dom.questionCounter.textContent = `Вопрос ${state.currentQuestionIndex + 1} из ${QUESTIONS_CONFIG.length}`;
  dom.questionText.textContent = question.text;

  dom.answers.innerHTML = "";
  question.options.forEach((option) => {
    const optionBtn = document.createElement("button");
    optionBtn.type = "button";
    optionBtn.className = "answer-btn";
    optionBtn.dataset.optionId = option.id;
    optionBtn.textContent = option.text;
    optionBtn.addEventListener("click", () => handleAnswer(option.id));
    dom.answers.append(optionBtn);
  });

  playQuestionTrack(question.id);
}

function handleAnswer(selectedOptionId) {
  if (state.answeredCurrent) {
    return;
  }

  const question = QUESTIONS_CONFIG[state.currentQuestionIndex];
  const correctOptionId = ANSWER_KEY_CONFIG[question.id];
  const isCorrect = selectedOptionId === correctOptionId;
  const delta = getDeltaForQuestion(question.id, isCorrect);

  state.score = clampNumber(state.score + delta, SCORING_CONFIG.min, SCORING_CONFIG.max);
  if (isCorrect) {
    state.correctCount += 1;
  } else {
    state.wrongCount += 1;
  }
  state.answeredCurrent = true;

  const answerButtons = [...dom.answers.querySelectorAll(".answer-btn")];
  answerButtons.forEach((button) => {
    const optionId = button.dataset.optionId;
    button.disabled = true;
    button.classList.add("answer-btn--locked");

    if (optionId === correctOptionId) {
      button.classList.add("answer-btn--correct");
    } else if (optionId === selectedOptionId) {
      button.classList.add("answer-btn--wrong");
    }
  });

  dom.feedback.classList.remove("hidden");
  dom.feedback.classList.toggle("feedback--ok", isCorrect);
  dom.feedback.classList.toggle("feedback--bad", !isCorrect);

  const deltaText = formatDelta(delta);
  if (isCorrect) {
    dom.feedback.textContent = `Верно! ${deltaText} к похожести.`;
    playSfx("correct");
  } else {
    const rightOption = question.options.find((option) => option.id === correctOptionId);
    dom.feedback.textContent = `Неверно. ${deltaText} к похожести. Правильный ответ: ${rightOption?.text ?? "—"}`;
    playSfx("wrong");
  }

  updateScoreUI();
  dom.nextBtn.classList.remove("hidden");
  dom.nextBtn.disabled = false;
}

function getDeltaForQuestion(questionId, isCorrect) {
  const override = SCORING_CONFIG.questionOverrides?.[questionId];

  if (isCorrect) {
    return Number.isFinite(override?.correctDelta) ? override.correctDelta : runtimeSettings.correctDelta;
  }

  const sourceWrongDelta = Number.isFinite(override?.wrongDelta)
    ? override.wrongDelta
    : runtimeSettings.wrongDelta;
  return normalizeWrongDelta(sourceWrongDelta);
}

function goNextQuestion() {
  if (!state.answeredCurrent) {
    return;
  }

  const isLastQuestion = state.currentQuestionIndex >= QUESTIONS_CONFIG.length - 1;
  if (isLastQuestion) {
    showResult();
    return;
  }

  state.currentQuestionIndex += 1;
  renderQuestion();
}

function showResult() {
  const ending = pickEnding(state.score);
  setScreen("result");

  dom.finalScore.textContent = `${Math.round(state.score)}%`;
  dom.resultTitle.textContent = ending.title;
  dom.resultText.textContent = ending.text;
  dom.resultStats.textContent = `Верных ответов: ${state.correctCount}. Ошибок: ${state.wrongCount}.`;

  playEndingTrack(ending.id);
}

function pickEnding(score) {
  const matchedEnding = ENDINGS_CONFIG.find((ending) => score >= ending.min && score <= ending.max);
  return matchedEnding ?? ENDINGS_CONFIG[ENDINGS_CONFIG.length - 1];
}

function restartToStart() {
  stopCurrentBgm();
  setScreen("start");
}

function setScreen(screenName) {
  dom.startScreen.classList.toggle("hidden", screenName !== "start");
  dom.quizScreen.classList.toggle("hidden", screenName !== "quiz");
  dom.resultScreen.classList.toggle("hidden", screenName !== "result");
}

function updateScoreUI() {
  dom.scoreValue.textContent = `${Math.round(state.score)}%`;
}

function playQuestionTrack(questionId) {
  const trackSrc = questionTrackById.get(questionId);
  if (!trackSrc) {
    console.warn(`[music] Для вопроса "${questionId}" не найден track src.`);
    stopCurrentBgm();
    return;
  }
  playBgm(trackSrc);
}

function playEndingTrack(endingId) {
  const trackSrc = MUSIC_CONFIG.endingTracks[endingId];
  if (!trackSrc) {
    console.warn(`[music] Для концовки "${endingId}" не найден track src.`);
    stopCurrentBgm();
    return;
  }
  playBgm(trackSrc);
}

function playBgm(src) {
  stopCurrentBgm();
  currentBgmAudio = buildAudio(src, true, "BGM");
  currentBgmAudio.volume = getBgmVolume();

  const playPromise = currentBgmAudio.play();
  if (playPromise && typeof playPromise.catch === "function") {
    playPromise.catch((error) => {
      console.warn(`[music] Не удалось воспроизвести BGM "${src}".`, error);
    });
  }
}

function stopCurrentBgm() {
  if (!currentBgmAudio) {
    return;
  }
  currentBgmAudio.pause();
  currentBgmAudio.currentTime = 0;
  currentBgmAudio = null;
}

function playSfx(kind) {
  const src = MUSIC_CONFIG.sfx?.[kind];
  if (!src) {
    console.warn(`[sfx] Для эффекта "${kind}" не указан путь в MUSIC_CONFIG.sfx.`);
    return;
  }

  const sfxAudio = buildAudio(src, false, `SFX:${kind}`);
  sfxAudio.volume = getSfxVolume();

  const playPromise = sfxAudio.play();
  if (playPromise && typeof playPromise.catch === "function") {
    playPromise.catch((error) => {
      console.warn(`[sfx] Не удалось воспроизвести "${src}".`, error);
    });
  }
}

function buildAudio(src, loop, label) {
  const audio = new Audio(src);
  audio.loop = loop;
  audio.preload = "auto";
  audio.addEventListener("error", () => {
    console.warn(`[audio] ${label}: файл "${src}" не найден или не поддерживается.`);
  });
  return audio;
}

function getBgmVolume() {
  return clamp01(runtimeSettings.masterVolume * runtimeSettings.bgmVolume);
}

function getSfxVolume() {
  return clamp01(runtimeSettings.masterVolume * runtimeSettings.sfxVolume);
}

function normalizeWrongDelta(value) {
  if (!Number.isFinite(value)) {
    return -Math.abs(SCORING_CONFIG.wrongDelta);
  }
  return value > 0 ? -value : value;
}

function clampNumber(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function clamp01(value) {
  return clampNumber(value, 0, 1);
}

function formatDelta(value) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value}%`;
}

function showFatalError(error) {
  document.body.innerHTML = `
    <main class="fatal">
      <h1>Ошибка запуска игры</h1>
      <p>Проверьте конфигурацию в <code>config.js</code>.</p>
      <pre>${escapeHtml(error.message)}</pre>
    </main>
  `;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
