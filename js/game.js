const params = new URLSearchParams(window.location.search);
const themeId = params.get("theme");

const themeTitle = document.getElementById("themeTitle");
const themeDescription = document.getElementById("themeDescription");
const answerInput = document.getElementById("answerInput");
const judgeButton = document.getElementById("judgeButton");
const giveUpButton = document.getElementById("giveUpButton");
const resetButton = document.getElementById("resetButton");
const retryButton = document.getElementById("retryButton");
const resumeButton = document.getElementById("resumeButton");
const status = document.getElementById("status");
const count = document.getElementById("count");
const answeredSection = document.getElementById("answeredSection");
const answeredList = document.getElementById("answeredList");
const allAnswersSection = document.getElementById("allAnswersSection");
const allAnswers = document.getElementById("allAnswers");
const hintToggle = document.getElementById("hintToggle");

// リザルト表示用
const result = document.getElementById("result");
const resultTitle = document.getElementById("resultTitle");
const resultSummary = document.getElementById("resultSummary");


let correctAnswers = [];
let answeredSet = new Set();
let lastAnswered = null;
let duplicateAnswers = null;
let wrongCount = 0;

let isGameOver = false;
let resultType = null;
let isProgressReady = false;

let aliases = {};

// お題ごとに進捗を分けて保存する。index.js の「続きあり」表示でも同じ接頭辞を使う。
const PROGRESS_STORAGE_PREFIX = "onew-app:progress:v1:";
const progressStorageKey = themeId
  ? `${PROGRESS_STORAGE_PREFIX}${themeId}`
  : null;

function setPlayControlsEnabled(enabled) {
  answerInput.disabled = !enabled;
  judgeButton.disabled = !enabled;
  giveUpButton.disabled = !enabled;
  hintToggle.disabled = !enabled;
}

function hasProgressToSave() {
  return answeredSet.size > 0
    || wrongCount > 0
    || answerInput.value.length > 0
    || hintToggle.checked
    || isGameOver;
}

function saveProgress() {
  if (!isProgressReady || !progressStorageKey) return;

  try {
    if (!hasProgressToSave()) {
      localStorage.removeItem(progressStorageKey);
      return;
    }

    localStorage.setItem(progressStorageKey, JSON.stringify({
      version: 1,
      answered: Array.from(answeredSet),
      wrongCount,
      draft: answerInput.value,
      hint: hintToggle.checked,
      isGameOver,
      resultType,
      savedAt: new Date().toISOString()
    }));
  } catch (error) {
    // プライベートブラウズや容量不足などで保存できなくても、ゲーム自体は続行する。
    console.warn("進捗を保存できませんでした。", error);
  }
}

function clearSavedProgress() {
  if (!progressStorageKey) return;

  try {
    localStorage.removeItem(progressStorageKey);
  } catch (error) {
    console.warn("保存された進捗を削除できませんでした。", error);
  }
}

function loadSavedProgress() {
  if (!progressStorageKey) return false;

  try {
    const raw = localStorage.getItem(progressStorageKey);
    if (!raw) return false;

    const saved = JSON.parse(raw);
    if (!saved || saved.version !== 1) return false;

    // お題データが更新されていた場合は、現在も存在する解答だけを復元する。
    const validAnswers = new Set(correctAnswers);
    answeredSet = new Set(
      Array.isArray(saved.answered)
        ? saved.answered.filter(answer => validAnswers.has(answer))
        : []
    );
    wrongCount = Number.isInteger(saved.wrongCount) && saved.wrongCount >= 0
      ? saved.wrongCount
      : 0;
    answerInput.value = typeof saved.draft === "string" ? saved.draft : "";
    hintToggle.checked = saved.hint === true;
    resultType = saved.resultType === "clear" || saved.resultType === "giveup"
      ? saved.resultType
      : null;
    isGameOver = saved.isGameOver === true && resultType !== null;

    if (
      !isGameOver
      && correctAnswers.length > 0
      && answeredSet.size === correctAnswers.length
    ) {
      isGameOver = true;
      resultType = "clear";
    }

    return hasProgressToSave();
  } catch (error) {
    console.warn("保存された進捗を読み込めませんでした。", error);
    return false;
  }
}

function loadTheme(themeId) {
  return fetch("data/index.json")
    .then(res => res.json())
    .then(index => {
      const theme = index.themes.find(t => t.id === themeId);
      if (!theme) throw new Error("Theme not found");
      return theme;
    });
}

// 復元前に操作されて保存済み進捗を上書きしないよう、読み込み完了まで無効化する。
setPlayControlsEnabled(false);
resetButton.disabled = true;

loadTheme(themeId)
  .then(theme => {
    themeTitle.textContent = theme.title;
    themeDescription.innerHTML = theme.description || "";

    return fetch(`data/bases/${theme.base}.json`)
      .then(res => res.json())
      .then(base => ({ theme, base }));
  })
  .then(({ theme, base }) => {
    const filtered = applyFilter(base.answers, theme.filter);

    correctAnswers = filtered.map(a => a.name);

    aliases = {};
    filtered.forEach(a => {
      aliases[a.name] = a.aliases || [];
    });

    const restored = loadSavedProgress();
    isProgressReady = true;
    resetButton.disabled = false;

    renderAnsweredList();
    updateCount();

    if (isGameOver) {
      showResult(resultType);
      if (restored) {
        status.textContent = "前回の結果を復元しました。";
        status.className = "status ok";
      }
    } else {
      setPlayControlsEnabled(true);
      if (restored) {
        status.textContent =
          `前回の続きを復元しました（${answeredSet.size} / ${correctAnswers.length} 問解答済み）。`;
        status.className = "status ok";
      }
    }

    // 現在のお題データに合わせて検証した状態で保存し直す。
    saveProgress();
  })
  .catch(error => {
    console.error(error);
    status.textContent = "お題を読み込めませんでした。";
    status.className = "status ng";
  });

function applyFilter(answers, filter) {
  if (!filter) return answers;

  return answers.filter(a => {
    if (filter.tags) {
      return a.tags?.some(tag => filter.tags.includes(tag));
    }
    return true;
  });
}

function normalize(str) {
  return str
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

function resolveAnswers(input) {
  const normInput = normalize(input);
  const results = new Set();

  // 正式名一致
  for (const ans of correctAnswers) {
    if (normalize(ans) === normInput) {
      results.add(ans);
    }
  }

  // 別名一致
  for (const [official, aliasList] of Object.entries(aliases)) {
    for (const alias of aliasList) {
      if (normalize(alias) === normInput) {
        results.add(official);
      }
    }
  }

  return Array.from(results);
}


function updateCount() {
  count.textContent =
    `正解数: ${answeredSet.size} / ${correctAnswers.length}　誤答数: ${wrongCount}`;
}

function renderAnsweredList() {
  answeredList.innerHTML = "";

  correctAnswers.forEach(ans => {
    if (answeredSet.has(ans)) {
      const li = document.createElement("li");
      li.textContent = ans;

      if (lastAnswered && lastAnswered.includes(ans)) {
        li.classList.add("recent");
      } else if (duplicateAnswers && duplicateAnswers.includes(ans)) {
        li.classList.add("duplicate");
      }

      answeredList.appendChild(li);
    } else if (hintToggle.checked) {
      // ヒント表示（未解答の項目分スペースを開ける）
      const li = document.createElement("li");
      li.classList.add("hint-placeholder");
      answeredList.appendChild(li);
    }
  });
}

function judge() {
  if (!isProgressReady || isGameOver) return;

  const input = answerInput.value;
  if (!input.trim()) return;

  const resolvedList = resolveAnswers(input);

  if (resolvedList.length === 0) {
    wrongCount++;
    status.textContent = `不正解… : ${input}`;
    status.className = "status ng";
    answerInput.value = "";
    updateCount();
    saveProgress();
    return;
  }

  // 新しく正解になったものだけ追加
  const newlyAnswered = resolvedList.filter(
    ans => !answeredSet.has(ans)
  );

  if (newlyAnswered.length === 0) {
    status.innerHTML = `すでに解答済みです : ${input}<br><small>${resolvedList.join("<br>")}</small>`;
    status.className = "status ng";
    duplicateAnswers = resolvedList;
    lastAnswered = null;
    renderAnsweredList();
  } else {
    newlyAnswered.forEach(ans => answeredSet.add(ans));
    lastAnswered = newlyAnswered;
    duplicateAnswers = null;
    renderAnsweredList();
    const resultMsg = newlyAnswered.length > 1
      ? `${newlyAnswered.length} 件正解！ : ${input}`
      : `正解！ : ${input}`;
    status.innerHTML = `${resultMsg}<br><small>${resolvedList.join("<br>")}</small>`;
    status.className = "status ok";
  }

  answerInput.value = "";
  updateCount();

  // 全問正解チェック
  if (answeredSet.size === correctAnswers.length) {
    showResult("clear");
  } else {
    saveProgress();
  }
}


let isComposing = false;

// IME変換中フラグ管理
answerInput.addEventListener("compositionstart", () => {
  isComposing = true;
});

answerInput.addEventListener("compositionend", () => {
  isComposing = false;
  saveProgress();
});

// 入力途中の文字列も保存し、ブラウザを離れても続きから入力できるようにする。
answerInput.addEventListener("input", saveProgress);

// Enterキー対応（IME考慮）
answerInput.addEventListener("keydown", e => {
  if (e.key === "Enter" && !isComposing) {
    judge();
  }
});

judgeButton.addEventListener("click", judge);

// ヒントトグル
hintToggle.addEventListener("change", () => {
  renderAnsweredList();
  saveProgress();
});

// ギブアップ
giveUpButton.addEventListener("click", () => {
  if (!isProgressReady || isGameOver) return;

  status.textContent = "ギブアップしました";
  status.className = "status ng";

  showResult("giveup");
});

// 続きから再開
resumeButton.addEventListener("click", () => {
  isGameOver = false;
  resultType = null;

  setPlayControlsEnabled(true);
  answerInput.focus();

  status.textContent = "再開しました。続けて解答してください。";
  status.className = "status ok";

  // 全解答・リザルトを隠す
  allAnswersSection.style.display = "none";
  result.style.display = "none";
  answeredSection.style.display = "";

  saveProgress();
});

// 保存された進捗を消して最初からやり直す
resetButton.addEventListener("click", () => {
  if (!isProgressReady) return;

  if (
    hasProgressToSave()
    && !window.confirm("保存された解答を消して、最初からやり直しますか？")
  ) {
    return;
  }

  answeredSet.clear();
  wrongCount = 0;
  lastAnswered = null;
  duplicateAnswers = null;
  isGameOver = false;
  resultType = null;
  answerInput.value = "";
  hintToggle.checked = false;

  result.style.display = "none";
  allAnswersSection.style.display = "none";
  answeredSection.style.display = "";
  setPlayControlsEnabled(true);
  renderAnsweredList();
  updateCount();

  status.textContent = "最初からやり直します。";
  status.className = "status ok";

  clearSavedProgress();
  answerInput.focus();
});

// 結果画面から同じお題に再挑戦する
retryButton.addEventListener("click", () => {
  clearSavedProgress();

  // pagehide 時の自動保存で、削除した進捗を復活させない。
  isProgressReady = false;
  window.location.reload();
});

// タブを閉じる・別ページへ移動する直前にも、念のため最新状態を保存する。
window.addEventListener("pagehide", saveProgress);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    saveProgress();
  }
});

function renderAllAnswers() {
  allAnswersSection.style.display = "block";
  allAnswers.innerHTML = "";

  correctAnswers.forEach(a => {
    const li = document.createElement("li");
    li.textContent = a;

    if (answeredSet.has(a)) {
      li.classList.add("answer-ok");
    } else {
      li.classList.add("answer-ng");
    }

    allAnswers.appendChild(li);
  });
}

function showResult(type) {
  // 入力停止
  isGameOver = true;
  resultType = type;
  setPlayControlsEnabled(false);

  result.style.display = "block";
  // ★ 解答済みリストを非表示
  answeredSection.style.display = "none";

  renderAllAnswers();

  if (type === "clear") {
    resultTitle.textContent = "🎉 全問正解！";
    resultSummary.textContent =
      `${correctAnswers.length} 問すべて正解！（誤答: ${wrongCount} 回）`;
    resumeButton.style.display = "none";
  }

  if (type === "giveup") {
    resultTitle.textContent = "ギブアップ";
    resultSummary.textContent =
      `${answeredSet.size} / ${correctAnswers.length} 問 正解（誤答: ${wrongCount} 回）`;
    resumeButton.style.display = "inline-block";
  }

  saveProgress();
}
