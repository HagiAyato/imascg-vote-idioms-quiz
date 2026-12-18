"use strict";

/**
 * 1回のクイズで出題する問題数。
 *
 * @constant
 * @type {number}
 */
const QUIZ_COUNT = 10;

/**
 * 1問あたりの選択肢数。
 *
 * @constant
 * @type {number}
 */
const CHOICE_COUNT = 4;

/**
 * クイズデータのCSVファイル。
 *
 * @constant
 * @type {string}
 */
const DATA_URL = "idioms.csv";

/**
 * クイズモード。
 *
 * @typedef {"idiom-to-idol"|"idol-to-idiom"} QuizMode
 */

/**
 * CSVから読み込むクイズデータ。
 *
 * @typedef {Object} QuizData
 * @property {string} idol - アイドル名
 * @property {string} idiom - 公約四字熟語
 */

/**
 * 1問分の回答結果。
 *
 * @typedef {Object} QuestionResult
 * @property {string} idol - 出題されたアイドル
 * @property {string} idiom - そのアイドルの公約四字熟語
 * @property {string} correctAnswer - 正解
 * @property {string} userAnswer - ユーザーの回答
 * @property {boolean} isCorrect - 正解だったか
 */

/**
 * クイズモードごとの設定。
 *
 * @typedef {Object} ModeConfig
 * @property {string} title - モードタイトル
 * @property {string} questionLabel - 問題文
 * @property {"idol"|"idiom"} targetField - 問題として表示するフィールド
 * @property {"idol"|"idiom"} choiceField - 選択肢にするフィールド
 * @property {string} shareTitle - シェア文に使用するモード名
 */

/**
 * クイズモードごとの表示・出題設定。
 *
 * @type {Record<QuizMode, ModeConfig>}
 */
const MODE_CONFIG = {
  "idiom-to-idol": {
    title: "デレマス公約四字熟語アイドル当て",
    questionLabel: "この公約四字熟語を掲げたアイドルは誰？",
    targetField: "idiom",
    choiceField: "idol",
    shareTitle: "デレマス公約四字熟語アイドル当て"
  },
  "idol-to-idiom": {
    title: "デレマスアイドル公約四字熟語当て",
    questionLabel: "このアイドルの公約四字熟語は？",
    targetField: "idol",
    choiceField: "idiom",
    shareTitle: "デレマスアイドル公約四字熟語当て"
  }
};

/**
 * CSVから読み込んだ全クイズデータ。
 *
 * @type {QuizData[]}
 */
let quizData = [];

/**
 * 現在のプレイで使用する10問。
 *
 * クイズ開始時に確定し、プレイ中は変更しない。
 *
 * @type {QuizData[]}
 */
let quizQuestions = [];

/**
 * 現在のクイズモード。
 *
 * @type {QuizMode|null}
 */
let currentMode = null;

/**
 * 現在の問題インデックス。
 *
 * @type {number}
 */
let currentQuestionIndex = 0;

/**
 * 現在の正解数。
 *
 * @type {number}
 */
let score = 0;

/**
 * 現在のプレイにおける回答履歴。
 *
 * 結果画面のおさらいに使用する。
 *
 * @type {QuestionResult[]}
 */
let questionResults = [];

/**
 * 結果画面に表示する投稿文。
 *
 * @type {string}
 */
let resultPostText = "";

/**
 * 画面要素。
 *
 * @type {Object<string, HTMLElement>}
 */
const elements = {
  loadingView: document.getElementById("loading-view"),
  errorView: document.getElementById("error-view"),
  errorMessage: document.getElementById("error-message"),
  startView: document.getElementById("start-view"),
  quizView: document.getElementById("quiz-view"),
  resultView: document.getElementById("result-view"),

  siteTitle: document.getElementById("site-title"),
  idolModeButton: document.getElementById("idol-mode-button"),
  idiomModeButton: document.getElementById("idiom-mode-button"),

  questionProgress: document.getElementById("question-progress"),
  scoreDisplay: document.getElementById("score-display"),
  questionLabel: document.getElementById("question-label"),
  quizTarget: document.getElementById("quiz-target"),
  choices: document.getElementById("choices"),
  answerFeedback: document.getElementById("answer-feedback"),
  nextButton: document.getElementById("next-button"),

  resultKicker: document.getElementById("result-kicker"),
  resultScore: document.getElementById("result-score"),
  resultRate: document.getElementById("result-rate"),
  shareXButton: document.getElementById("share-x-button"),
  copyResultButton: document.getElementById("copy-result-button"),
  retryButton: document.getElementById("retry-button"),
  reviewList: document.getElementById("review-list")
};

/**
 * 配列をシャッフルした新しい配列を返す。
 *
 * Fisher-Yates法を使用する。
 * 元の配列は変更しない。
 *
 * @template T
 * @param {T[]} array - シャッフル対象の配列
 * @returns {T[]} シャッフルされた新しい配列
 */
function shuffle(array) {
  const result = [...array];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));

    [result[index], result[randomIndex]] = [
      result[randomIndex],
      result[index]
    ];
  }

  return result;
}

/**
 * CSVの1行をパースする。
 *
 * ダブルクォートおよびエスケープされたダブルクォートを処理する。
 *
 * @param {string} line - CSVの1行
 * @returns {string[]} パースされたカラム
 * @throws {Error} 引用符が正しく閉じられていない場合
 */
function parseCsvLine(line) {
  const values = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }

      continue;
    }

    if (char === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  if (inQuotes) {
    throw new Error("CSVの引用符が正しく閉じられていません。");
  }

  values.push(current.trim());

  return values;
}

/**
 * CSVテキストをクイズデータへ変換する。
 *
 * 不正な行は読み飛ばし、完全重複データは除外する。
 *
 * @param {string} text - CSVテキスト
 * @returns {QuizData[]} 正常なクイズデータ
 * @throws {Error} ヘッダー不正または必要データ不足の場合
 */
function parseCsv(text) {
  const normalizedText = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const lines = normalizedText
    .split("\n")
    .filter((line) => line.trim() !== "");

  if (lines.length === 0) {
    throw new Error("CSVが空です。");
  }

  let header;

  try {
    header = parseCsvLine(lines[0]).map((value) => value.toLowerCase());
  } catch (error) {
    throw new Error("CSVヘッダーを読み込めませんでした。");
  }

  const idolIndex = header.indexOf("idol");
  const idiomIndex = header.indexOf("idiom");

  if (idolIndex === -1 || idiomIndex === -1) {
    throw new Error("CSVに必要なヘッダー（idol, idiom）がありません。");
  }

  const rows = [];

  for (const line of lines.slice(1)) {
    let columns;

    try {
      columns = parseCsvLine(line);
    } catch (error) {
      console.warn("CSV行を読み飛ばしました:", line);
      continue;
    }

    const requiredIndex = Math.max(idolIndex, idiomIndex);

    if (columns.length <= requiredIndex) {
      console.warn("列数不足のためCSV行を読み飛ばしました:", line);
      continue;
    }

    const idol = columns[idolIndex].trim();
    const idiom = columns[idiomIndex].trim();

    if (!idol || !idiom) {
      console.warn("必須値が空のためCSV行を読み飛ばしました:", line);
      continue;
    }

    rows.push({ idol, idiom });
  }

  const uniqueRows = [];
  const seenRows = new Set();

  for (const row of rows) {
    const key = `${row.idol}\u0000${row.idiom}`;

    if (seenRows.has(key)) {
      console.warn("完全重複したCSVデータを除外しました:", row);
      continue;
    }

    seenRows.add(key);
    uniqueRows.push(row);
  }

  const uniqueIdols = new Set(uniqueRows.map((row) => row.idol));

  if (uniqueIdols.size < QUIZ_COUNT) {
    throw new Error(
      `クイズを開始するには${QUIZ_COUNT}人以上のアイドルデータが必要です。`
    );
  }

  return uniqueRows;
}

/**
 * 指定した画面だけを表示する。
 *
 * @param {"loading"|"error"|"start"|"quiz"|"result"} viewName - 表示する画面
 * @returns {void}
 */
function showView(viewName) {
  const views = {
    loading: elements.loadingView,
    error: elements.errorView,
    start: elements.startView,
    quiz: elements.quizView,
    result: elements.resultView
  };

  Object.values(views).forEach((view) => {
    view.classList.add("d-none");
  });

  views[viewName].classList.remove("d-none");
}

/**
 * エラー画面を表示する。
 *
 * @param {string} message - 表示するメッセージ
 * @returns {void}
 */
function showError(message) {
  elements.errorMessage.textContent = message;
  showView("error");
}

/**
 * CSVを読み込んでクイズデータを初期化する。
 *
 * @returns {Promise<void>}
 */
async function loadQuizData() {
  try {
    const response = await fetch(DATA_URL, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    quizData = parseCsv(await response.text());
    showView("start");
  } catch (error) {
    console.error(error);

    showError(
      "クイズデータを読み込めませんでした。ページを再読み込みしてください。"
    );
  }
}

/**
 * クイズ状態を初期化する。
 *
 * @returns {void}
 */
function resetQuizState() {
  currentQuestionIndex = 0;
  score = 0;
  quizQuestions = [];
  questionResults = [];
}

/**
 * 現在のモード設定を取得する。
 *
 * @returns {ModeConfig} 現在のモード設定
 * @throws {Error} モードが未選択の場合
 */
function getCurrentModeConfig() {
  if (!currentMode || !MODE_CONFIG[currentMode]) {
    throw new Error("クイズモードが選択されていません。");
  }

  return MODE_CONFIG[currentMode];
}

/**
 * クイズ開始時に出題する10問を確定する。
 *
 * @returns {QuizData[]} 今回のプレイで使用する問題
 */
function selectQuizQuestions() {
  return shuffle(quizData).slice(0, QUIZ_COUNT);
}

/**
 * 現在のモードに対応した4択を作成する。
 *
 * 「選択肢にするフィールド」を基準に完全ランダムで3件の不正解候補を選ぶ。
 *
 * @param {QuizData} question - 現在の問題
 * @returns {string[]} 4つの選択肢
 * @throws {Error} 4択生成に必要なデータが不足している場合
 */
function buildChoices(question) {
  const config = getCurrentModeConfig();
  const correctAnswer = question[config.choiceField];

  const choicesPool = [
    ...new Set(
      quizData
        .map((row) => row[config.choiceField])
        .filter((value) => value !== correctAnswer)
    )
  ];

  if (choicesPool.length < CHOICE_COUNT - 1) {
    throw new Error("4択を作成するためのデータが不足しています。");
  }

  const wrongChoices = shuffle(choicesPool).slice(0, CHOICE_COUNT - 1);

  return shuffle([correctAnswer, ...wrongChoices]);
}

/**
 * 指定したモードでクイズを開始する。
 *
 * @param {QuizMode} mode - 開始するクイズモード
 * @returns {void}
 */
function startQuiz(mode) {
  resetQuizState();
  currentMode = mode;

  if (quizData.length < QUIZ_COUNT) {
    showError("クイズデータが不足しているため、クイズを開始できません。");
    return;
  }

  try {
    quizQuestions = selectQuizQuestions();
    updateSiteTitle();
    renderQuestion();
    showView("quiz");
  } catch (error) {
    console.error(error);
    showError(
      "クイズを開始できませんでした。クイズデータを確認してください。"
    );
  }
}

/**
 * ヘッダーのモードタイトルを更新する。
 *
 * @returns {void}
 */
function updateSiteTitle() {
  const config = getCurrentModeConfig();
  elements.siteTitle.textContent = config.title;
}

/**
 * 現在の問題を表示する。
 *
 * @returns {void}
 */
function renderQuestion() {
  const config = getCurrentModeConfig();
  const question = quizQuestions[currentQuestionIndex];

  if (!question) {
    showResult();
    return;
  }

  elements.questionProgress.textContent =
    `第${currentQuestionIndex + 1}問 / ${QUIZ_COUNT}問`;

  elements.scoreDisplay.textContent = `正解数：${score}`;
  elements.questionLabel.textContent = config.questionLabel;
  elements.quizTarget.textContent = question[config.targetField];

  elements.choices.replaceChildren();
  elements.answerFeedback.className = "mt-4 d-none";
  elements.answerFeedback.replaceChildren();
  elements.nextButton.classList.add("d-none");
  elements.nextButton.textContent =
    currentQuestionIndex === QUIZ_COUNT - 1 ? "結果を見る" : "次の問題";

  const choices = buildChoices(question);
  const fragment = document.createDocumentFragment();

  choices.forEach((choice) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "btn btn-outline-primary btn-lg choice-button";
    button.textContent = choice;
    button.dataset.answer = choice;

    button.addEventListener("click", () => {
      handleAnswer(button, choice);
    });

    fragment.appendChild(button);
  });

  elements.choices.appendChild(fragment);
}

/**
 * ユーザーの回答を判定し、スコアと回答履歴を更新する。
 *
 * @param {HTMLButtonElement} selectedButton - 選択されたボタン
 * @param {string} userAnswer - ユーザーの回答
 * @returns {void}
 */
function handleAnswer(selectedButton, userAnswer) {
  const config = getCurrentModeConfig();
  const question = quizQuestions[currentQuestionIndex];

  if (!question) {
    return;
  }

  const buttons = [...elements.choices.querySelectorAll("button")];
  const correctAnswer = question[config.choiceField];
  const isCorrect = userAnswer === correctAnswer;

  buttons.forEach((button) => {
    button.disabled = true;
  });

  if (isCorrect) {
    score += 1;
  }

  updateChoiceStyles(
    buttons,
    selectedButton,
    correctAnswer,
    isCorrect
  );

  questionResults.push({
    idol: question.idol,
    idiom: question.idiom,
    correctAnswer,
    userAnswer,
    isCorrect
  });

  elements.scoreDisplay.textContent = `正解数：${score}`;
  renderFeedback(correctAnswer, isCorrect);
  elements.nextButton.classList.remove("d-none");
}

/**
 * 回答後の選択肢スタイルを更新する。
 *
 * @param {HTMLButtonElement[]} buttons - 全選択肢
 * @param {HTMLButtonElement} selectedButton - 選択したボタン
 * @param {string} correctAnswer - 正解
 * @param {boolean} isCorrect - 正解だったか
 * @returns {void}
 */
function updateChoiceStyles(
  buttons,
  selectedButton,
  correctAnswer,
  isCorrect
) {
  buttons.forEach((button) => {
    const answer = button.dataset.answer;

    if (answer === correctAnswer) {
      button.classList.remove("btn-outline-primary");
      button.classList.add("btn-success");
      button.textContent = `✓ ${answer}`;
      return;
    }

    if (button === selectedButton && !isCorrect) {
      button.classList.remove("btn-outline-primary");
      button.classList.add("btn-danger");
      button.textContent = `✕ ${answer}`;
    }
  });
}

/**
 * 回答後のフィードバックを表示する。
 *
 * @param {string} correctAnswer - 正解
 * @param {boolean} isCorrect - 正解だったか
 * @returns {void}
 */
function renderFeedback(correctAnswer, isCorrect) {
  elements.answerFeedback.className =
    `mt-4 alert ${isCorrect ? "alert-success" : "alert-danger"}`;

  const result = document.createElement("div");
  result.className = "fw-bold mb-1";
  result.textContent = isCorrect ? "✓ 正解！" : "✕ 不正解！";

  const answer = document.createElement("div");
  answer.textContent = `正解：${correctAnswer}`;

  elements.answerFeedback.replaceChildren(result, answer);
}

/**
 * 次の問題へ進む。
 *
 * @returns {void}
 */
function goToNextQuestion() {
  currentQuestionIndex += 1;

  if (currentQuestionIndex >= QUIZ_COUNT) {
    showResult();
    return;
  }

  renderQuestion();
}

/**
 * 結果画面を表示する。
 *
 * @returns {void}
 */
function showResult() {
  const config = getCurrentModeConfig();
  const rate = Math.round((score / QUIZ_COUNT) * 100);

  elements.resultKicker.textContent = config.title;
  elements.resultScore.textContent = `${QUIZ_COUNT}問中 ${score}問正解！`;
  elements.resultRate.textContent = `正解率：${rate}%`;

  resultPostText = buildResultPostText(config);

  elements.shareXButton.href =
    `https://x.com/intent/tweet?text=${encodeURIComponent(resultPostText)}`;

  renderReview();
  showView("result");
}

/**
 * 結果投稿文を生成する。
 *
 * @param {ModeConfig} config - 現在のモード設定
 * @returns {string} 投稿文
 */
function buildResultPostText(config) {
  return (
    `${config.shareTitle}で、${QUIZ_COUNT}問中${score}問正解しました！\n` +
    `${getSiteUrl()}\n` +
    "#公約四字熟語アイドル当て"
  );
}

/**
 * 指定したテキストをクリップボードへコピーする。
 *
 * @param {string} text - コピーするテキスト
 * @returns {Promise<void>}
 * @throws {Error} コピーに失敗した場合
 */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch (error) {
    console.warn("Clipboard APIでのコピーに失敗したため、フォールバックを使用します:", error);
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();

  let copied = false;

  try {
    copied = document.execCommand("copy");
  } finally {
    textarea.remove();
  }

  if (!copied) {
    throw new Error("クリップボードへのコピーに失敗しました。");
  }
}

/**
 * 結果投稿文をクリップボードへコピーする。
 *
 * @param {MouseEvent} event - クリックイベント
 * @returns {Promise<void>}
 */
async function copyResultPost(event) {
  event.preventDefault();

  const originalText = "結果投稿文をコピー";

  try {
    await copyText(resultPostText);
    elements.copyResultButton.textContent = "コピーしました！";
  } catch (error) {
    console.error(error);
    elements.copyResultButton.textContent = "コピーできませんでした";
  }

  window.setTimeout(() => {
    elements.copyResultButton.textContent = originalText;
  }, 2000);
}

/**
 * 現在のサイトURLからクエリとハッシュを除いたURLを取得する。
 *
 * @returns {string} シェア用サイトURL
 */
function getSiteUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  return url.toString();
}

/**
 * 結果画面のおさらいを生成する。
 *
 * 出題順を維持して表示する。
 *
 * @returns {void}
 */
function renderReview() {
  const config = getCurrentModeConfig();

  elements.reviewList.replaceChildren();

  questionResults.forEach((result, index) => {
    const item = document.createElement("div");
    item.className = "review-item p-3";

    const heading = document.createElement("h4");
    heading.className = "h6 mb-2";
    heading.textContent =
      `第${index + 1}問：${result[config.targetField]}`;

    const correct = document.createElement("p");
    correct.className = "mb-1 small";
    correct.textContent = `正解：${result.correctAnswer}`;

    const user = document.createElement("p");
    user.className = "mb-1 small";
    user.textContent = `あなたの回答：${result.userAnswer}`;

    const resultText = document.createElement("p");
    resultText.className =
      `mb-0 small fw-semibold ${result.isCorrect ? "text-success" : "text-danger"}`;
    resultText.textContent = result.isCorrect ? "✓ 正解" : "✕ 不正解";

    item.append(heading, correct, user, resultText);
    elements.reviewList.appendChild(item);
  });
}

/**
 * クイズを最初からやり直す。
 *
 * タイトルに戻る(モード選択からはじめるため)
 *
 * @returns {void}
 */
function retryQuiz() {
  resetQuizState();
  currentMode = null;
  resultPostText = "";
  elements.siteTitle.textContent = "公約四字熟語アイドル当て";
  showView("start");

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

/**
 * イベントリスナーを初期化する。
 *
 * @returns {void}
 */
function initializeEvents() {
  elements.idolModeButton.addEventListener(
    "click",
    () => startQuiz("idiom-to-idol")
  );

  elements.idiomModeButton.addEventListener(
    "click",
    () => startQuiz("idol-to-idiom")
  );

  elements.nextButton.addEventListener("click", goToNextQuestion);
  elements.copyResultButton.addEventListener("click", copyResultPost);
  elements.retryButton.addEventListener("click", retryQuiz);
}

/**
 * アプリケーションを初期化する。
 *
 * @returns {void}
 */
function initialize() {
  initializeEvents();
  showView("loading");
  loadQuizData();
}

initialize();
