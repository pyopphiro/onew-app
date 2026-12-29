// game.js と同じ接頭辞で、お題ごとの保存済み進捗を読む。
const PROGRESS_STORAGE_PREFIX = "onew-app:progress:v1:";

function getSavedProgress(themeId) {
  try {
    const raw = localStorage.getItem(`${PROGRESS_STORAGE_PREFIX}${themeId}`);
    if (!raw) return null;

    const saved = JSON.parse(raw);
    if (!saved || saved.version !== 1) return null;

    const answeredCount = Array.isArray(saved.answered)
      ? new Set(saved.answered.filter(answer => typeof answer === "string")).size
      : 0;
    const hasProgress = answeredCount > 0
      || (Number.isInteger(saved.wrongCount) && saved.wrongCount > 0)
      || (typeof saved.draft === "string" && saved.draft.length > 0)
      || saved.hint === true
      || saved.isGameOver === true;

    return hasProgress
      ? { answeredCount, resultType: saved.resultType }
      : null;
  } catch (error) {
    console.warn("保存された進捗を読み込めませんでした。", error);
    return null;
  }
}

// 最近の更新を読み込む
fetch("data/updates.json")
  .then(res => res.json())
  .then(updates => {
    const list = document.getElementById("updatesList");
    updates.forEach(item => {
      const div = document.createElement("div");
      div.className = "update-item";

      const badge = document.createElement("span");
      badge.className = `update-badge update-badge--${item.type}`;
      badge.textContent =
        item.type === "theme" ? "お題追加" :
          item.type === "feature" ? "機能追加" :
            item.type === "fix" ? "バグ修正" : item.type;

      const date = document.createElement("span");
      date.className = "update-date";
      date.textContent = item.date;

      const text = document.createElement("span");
      text.className = "update-text";
      text.textContent = item.text;

      div.appendChild(badge);
      div.appendChild(date);
      div.appendChild(text);
      list.appendChild(div);
    });
  });

const container = document.getElementById("themeContainer");


fetch("data/index.json")
  .then(res => res.json())
  .then(index => {

    index.categories.forEach(cat => {

      // カテゴリコンテナ（details/summary）
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = cat.title;
      details.appendChild(summary);

      const themes = index.themes.filter(t => t.category === cat.id);
      const VISIBLE = 3;

      const ul = document.createElement("ul");

      themes.forEach((theme, i) => {
        const li = document.createElement("li");
        // 先頭3件は表示、それ以降は隠す
        if (i >= VISIBLE) li.style.display = "none";

        const a = document.createElement("a");
        a.href = `theme.html?theme=${theme.id}`;
        a.textContent = theme.title;

        li.appendChild(a);

        const savedProgress = getSavedProgress(theme.id);
        if (savedProgress) {
          const badge = document.createElement("span");
          badge.className = "progress-badge";
          badge.textContent =
            savedProgress.resultType === "clear" ? "全問正解済み" :
              savedProgress.resultType === "giveup" ? "ギブアップ済み" :
                savedProgress.answeredCount > 0
                  ? `続きあり（${savedProgress.answeredCount}問解答済み）`
                  : "続きあり";
          li.appendChild(badge);
        }
        ul.appendChild(li);
      });

      details.appendChild(ul);

      // 4件以上ある場合は「もっと見る」ボタンを追加
      if (themes.length > VISIBLE) {
        const toggle = document.createElement("button");
        toggle.className = "toggle-more";
        toggle.textContent = `もっと見る（残り ${themes.length - VISIBLE} 件）`;
        let expanded = false;

        toggle.addEventListener("click", () => {
          expanded = !expanded;
          ul.querySelectorAll("li").forEach((li, i) => {
            if (i >= VISIBLE) li.style.display = expanded ? "" : "none";
          });
          toggle.textContent = expanded
            ? "閉じる"
            : `もっと見る（残り ${themes.length - VISIBLE} 件）`;
        });

        details.appendChild(toggle);
      }

      details.open = true; // 初期状態は開いておく
      container.appendChild(details);
    });

  });
