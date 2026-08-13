"use strict";

/**
 * クイズ1回あたりの出題数。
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
 * @typedef {Object} QuizData
 * @property {string} idol - アイドル名
 * @property {string} idiom - 公約四字熟語
 */

/**
 * @typedef {Object} QuestionResult
 * @property {string} idiom - 出題された四字熟語
 * @property {string} correctIdol - 正解のアイドル
 * @property {string} userAnswer - ユーザーが選択したアイドル
 * @property {boolean} isCorrect - 正解だったか
 */

/**
 * CSVから読み込んだ全クイズデータ。
 *
 * @type {QuizData[]}
 */
let quizData = [];

/**
 * 今回のプレイで出題する10問。
 *
 * クイズ開始時に確定し、プレイ中は変更しない。
 *
 * @type {QuizData[]}
 */
let quizQuestions = [];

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

  startButton: document.getElementById("start-button"),
  questionProgress: document.getElementById("question-progress"),
  scoreDisplay: document.getElementById("score-display"),
  idiomText: document.getElementById("idiom-text"),
  choices: document.getElementById("choices"),
  answerFeedback: document.getElementById("answer-feedback"),
  nextButton: document.getElementById("next-button"),

  resultScore: document.getElementById("result-score"),
  resultRate: document.getElementById("result-rate"),
  shareXButton: document.getElementById("share-x-button"),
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
 * @throws {Error} CSVの引用符が閉じられていない場合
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
 * 不正な行は読み飛ばす。
 * 完全重複データも除外する。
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

  const lines = normalizedText.split("\n");
  const nonEmptyLines = lines.filter((line) => line.trim() !== "");

  if (nonEmptyLines.length === 0) {
    throw new Error("CSVが空です。");
  }

  let header;

  try {
    header = parseCsvLine(nonEmptyLines[0]).map((value) =>
      value.toLowerCase()
    );
  } catch (error) {
    throw new Error("CSVヘッダーを読み込めませんでした。");
  }

  const idolIndex = header.indexOf("idol");
  const idiomIndex = header.indexOf("idiom");

  if (idolIndex === -1 || idiomIndex === -1) {
    throw new Error(
      "CSVに必要なヘッダー（idol, idiom）がありません。"
    );
  }

  const rows = [];

  for (const line of nonEmptyLines.slice(1)) {
    let columns;

    try {
      columns = parseCsvLine(line);
    } catch (error) {
      console.warn("CSV行を読み飛ばしました:", line);
      continue;
    }

    const maxIndex = Math.max(idolIndex, idiomIndex);

    if (columns.length <= maxIndex) {
      console.warn("列数不足のためCSV行を読み飛ばしました:", line);
      continue;
    }

    const idol = columns[idolIndex].trim();
    const idiom = columns[idiomIndex].trim();

    if (!idol || !idiom) {
      console.warn("必須値が空のためCSV行を読み飛ばしました:", line);
      continue;
    }

    rows.push({
      idol,
      idiom
    });
  }

  const uniqueRows = [];
  const seen = new Set();

  for (const row of rows) {
    const key = `${row.idol}\u0000${row.idiom}`;

    if (seen.has(key)) {
      console.warn("完全重複したCSVデータを除外しました:", row);
      continue;
    }

    seen.add(key);
    uniqueRows.push(row);
  }

  const uniqueIdols = new Set(
    uniqueRows.map((row) => row.idol)
  );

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
 * @param {string} message - 表示するエラーメッセージ
 * @returns {void}
 */
function showError(message) {
  elements.errorMessage.textContent = message;
  showView("error");
}

/**
 * CSVファイルを読み込み、クイズデータを初期化する。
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

    const csvText = await response.text();

    quizData = parseCsv(csvText);

    showView("start");
  } catch (error) {
    console.error(error);

    showError(
      "クイズデータを読み込めませんでした。ページを再読み込みしてください。"
    );
  }
}

/**
 * クイズ開始時に出題する問題を10問確定する。
 *
 * @returns {QuizData[]} 今回のプレイで使用する問題
 */
function selectQuizQuestions() {
  return shuffle(quizData).slice(0, QUIZ_COUNT);
}

/**
 * 指定した問題の4択を作成する。
 *
 * 正解1件＋不正解3件を完全ランダムに選択する。
 *
 * @param {QuizData} question - 現在の問題
 * @returns {string[]} 4つのアイドル名
 * @throws {Error} 4択生成に必要なデータが不足している場合
 */
function buildChoices(question) {
  const otherIdols = [
    ...new Set(
      quizData
        .map((row) => row.idol)
        .filter((idol) => idol !== question.idol)
    )
  ];

  if (otherIdols.length < CHOICE_COUNT - 1) {
    throw new Error(
      "4択を作成するためのアイドルデータが不足しています。"
    );
  }

  const wrongChoices = shuffle(otherIdols).slice(
    0,
    CHOICE_COUNT - 1
  );

  return shuffle([
    question.idol,
    ...wrongChoices
  ]);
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
 * クイズを開始する。
 *
 * 開始時に10問を確定し、その後は確定した問題だけを使用する。
 *
 * @returns {void}
 */
function startQuiz() {
  resetQuizState();

  if (quizData.length < QUIZ_COUNT) {
    showError(
      "クイズデータが不足しているため、クイズを開始できません。"
    );
    return;
  }

  try {
    quizQuestions = selectQuizQuestions();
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
 * 現在の問題を画面へ表示する。
 *
 * @returns {void}
 */
function renderQuestion() {
  const question = quizQuestions[currentQuestionIndex];

  if (!question) {
    showResult();
    return;
  }

  elements.questionProgress.textContent =
    `第${currentQuestionIndex + 1}問 / ${QUIZ_COUNT}問`;

  elements.scoreDisplay.textContent =
    `正解数：${score}`;

  elements.idiomText.textContent = question.idiom;

  elements.choices.replaceChildren();

  elements.answerFeedback.className =
    "mt-4 d-none";

  elements.answerFeedback.replaceChildren();

  elements.nextButton.classList.add("d-none");

  elements.nextButton.textContent =
    currentQuestionIndex === QUIZ_COUNT - 1
      ? "結果を見る"
      : "次の問題";

  const choices = buildChoices(question);
  const fragment = document.createDocumentFragment();

  choices.forEach((idol) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className =
      "btn btn-outline-primary btn-lg choice-button";
    button.textContent = idol;

    button.addEventListener("click", () => {
      handleAnswer(button, idol);
    });

    fragment.appendChild(button);
  });

  elements.choices.appendChild(fragment);
}

/**
 * ユーザーの回答を判定する。
 *
 * スコア、回答履歴、ボタン状態を更新する。
 *
 * @param {HTMLButtonElement} selectedButton - 選択されたボタン
 * @param {string} userAnswer - ユーザーの回答
 * @returns {void}
 */
function handleAnswer(selectedButton, userAnswer) {
  const question = quizQuestions[currentQuestionIndex];

  if (!question) {
    return;
  }

  const buttons = [
    ...elements.choices.querySelectorAll("button")
  ];

  buttons.forEach((button) => {
    button.disabled = true;
  });

  const isCorrect = userAnswer === question.idol;

  if (isCorrect) {
    score += 1;
  }

  updateChoiceStyles(
    buttons,
    selectedButton,
    question.idol,
    userAnswer,
    isCorrect
  );

  questionResults.push({
    idiom: question.idiom,
    correctIdol: question.idol,
    userAnswer,
    isCorrect
  });

  elements.scoreDisplay.textContent =
    `正解数：${score}`;

  renderFeedback(question, isCorrect);

  elements.nextButton.classList.remove("d-none");
}

/**
 * 回答後の選択肢スタイルを更新する。
 *
 * @param {HTMLButtonElement[]} buttons - 全選択肢
 * @param {HTMLButtonElement} selectedButton - ユーザーが選択したボタン
 * @param {string} correctIdol - 正解のアイドル
 * @param {string} userAnswer - ユーザーの回答
 * @param {boolean} isCorrect - 正解か
 * @returns {void}
 */
function updateChoiceStyles(
  buttons,
  selectedButton,
  correctIdol,
  userAnswer,
  isCorrect
) {
  buttons.forEach((button) => {
    const idol = button.textContent;

    if (idol === correctIdol) {
      button.classList.remove("btn-outline-primary");
      button.classList.add("btn-success");
      button.textContent = `✓ ${idol}`;
      return;
    }

    if (button === selectedButton && !isCorrect) {
      button.classList.remove("btn-outline-primary");
      button.classList.add("btn-danger");
      button.textContent = `✕ ${userAnswer}`;
    }
  });
}

/**
 * 回答結果を表示する。
 *
 * @param {QuizData} question - 現在の問題
 * @param {boolean} isCorrect - 正解か
 * @returns {void}
 */
function renderFeedback(question, isCorrect) {
  elements.answerFeedback.className =
    `mt-4 alert ${
      isCorrect ? "alert-success" : "alert-danger"
    }`;

  const result = document.createElement("div");
  result.className = "fw-bold mb-1";
  result.textContent = isCorrect
    ? "✓ 正解！"
    : "✕ 不正解！";

  const answer = document.createElement("div");
  answer.textContent = `正解：${question.idol}`;

  elements.answerFeedback.replaceChildren(
    result,
    answer
  );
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
 * クイズ終了後の結果を表示する。
 *
 * 正解数、正解率、XシェアURL、おさらいを設定する。
 *
 * @returns {void}
 */
function showResult() {
  const rate = Math.round(
    (score / QUIZ_COUNT) * 100
  );

  elements.resultScore.textContent =
    `${QUIZ_COUNT}問中 ${score}問正解！`;

  elements.resultRate.textContent =
    `正解率：${rate}%`;

  const shareText =
    `公約四字熟語アイドル当てで、${QUIZ_COUNT}問中${score}問正解しました！\n${getSiteUrl()}\n#公約四字熟語アイドル当て
`;

  elements.shareXButton.href =
    `https://x.com/intent/tweet?text=${encodeURIComponent(
      shareText
    )}`;

  renderReview();

  showView("result");
}

/**
 * 現在のページURLからクエリ・ハッシュを除いたサイトURLを取得する。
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
  elements.reviewList.replaceChildren();

  questionResults.forEach((result, index) => {
    const item = document.createElement("div");
    item.className = "review-item p-3";

    const heading = document.createElement("h4");
    heading.className = "h6 mb-2";
    heading.textContent =
      `第${index + 1}問：${result.idiom}`;

    const correct = document.createElement("p");
    correct.className = "mb-1 small";
    correct.textContent =
      `正解：${result.correctIdol}`;

    const user = document.createElement("p");
    user.className = "mb-1 small";
    user.textContent =
      `あなたの回答：${result.userAnswer}`;

    const resultText = document.createElement("p");
    resultText.className =
      `mb-0 small fw-semibold ${
        result.isCorrect
          ? "text-success"
          : "text-danger"
      }`;

    resultText.textContent = result.isCorrect
      ? "✓ 正解"
      : "✕ 不正解";

    item.append(
      heading,
      correct,
      user,
      resultText
    );

    elements.reviewList.appendChild(item);
  });
}

/**
 * クイズを最初からやり直す。
 *
 * @returns {void}
 */
function retryQuiz() {
  startQuiz();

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
  elements.startButton.addEventListener(
    "click",
    startQuiz
  );

  elements.nextButton.addEventListener(
    "click",
    goToNextQuestion
  );

  elements.retryButton.addEventListener(
    "click",
    retryQuiz
  );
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