// CCA Prep Hub — flashcards + mock exam controller.
// Data shape:
//   cards.json: [{ id, domain, q, a, hint? }]
//   exams.json: { exams: [{ id, title, questions: [{ id, domain, q, choices: [..4..], correct: <index>, explanation }] }] }
// Domains: agentic | code | prompt | tools | context

const DOMAIN_LABEL = {
  agentic: "Agentic Architecture",
  code:    "Claude Code",
  prompt:  "Prompt Engineering",
  tools:   "Tool Design & MCP",
  context: "Context & Reliability",
};

async function fetchJSON(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Failed to load ${path}: ${r.status}`);
  return r.json();
}

/* ============== Flashcards ============== */
async function renderFlashcards() {
  const grid = document.getElementById('cards-grid');
  const meta = document.getElementById('cards-meta');
  const toolbar = document.getElementById('filter-toolbar');
  let cards = [];
  try {
    cards = await fetchJSON('data/cards.json');
  } catch (e) {
    meta.textContent = `Could not load flashcards: ${e.message}`;
    return;
  }
  meta.textContent = `${cards.length} cards across 5 domains. Tap a card to flip.`;

  let activeFilter = 'all';
  function paint() {
    const visible = activeFilter === 'all' ? cards : cards.filter(c => c.domain === activeFilter);
    grid.innerHTML = '';
    visible.forEach(c => {
      const el = document.createElement('div');
      el.className = 'flashcard';
      el.dataset.domain = c.domain;
      el.innerHTML = `
        <div class="inner">
          <div class="face front">
            <span class="domain-tag">${DOMAIN_LABEL[c.domain] || c.domain}</span>
            <div class="q">${escapeHTML(c.q)}</div>
            <div class="hint">${c.hint ? escapeHTML(c.hint) : 'Tap to reveal'}</div>
          </div>
          <div class="face back">
            <span class="domain-tag">${DOMAIN_LABEL[c.domain] || c.domain}</span>
            <div class="a">${escapeHTML(c.a)}</div>
            <div class="hint">Tap to flip back</div>
          </div>
        </div>`;
      el.addEventListener('click', () => el.classList.toggle('flipped'));
      grid.appendChild(el);
    });
    if (!visible.length) {
      grid.innerHTML = '<p style="color: var(--muted)">No cards in this domain yet.</p>';
    }
  }

  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-chip');
    if (!btn) return;
    toolbar.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    activeFilter = btn.dataset.domain;
    paint();
  });

  paint();
}

/* ============== Mock exam ============== */
async function renderMockExam() {
  const params = new URLSearchParams(location.search);
  const examId = parseInt(params.get('exam') || '1', 10);

  const titleEl = document.getElementById('exam-title');
  const progressEl = document.getElementById('exam-progress');
  const timerEl = document.getElementById('exam-timer');
  const introEl = document.getElementById('exam-intro');
  const containerEl = document.getElementById('questions-container');
  const actionsEl = document.getElementById('exam-actions');
  const resultsEl = document.getElementById('results');
  const startBtn = document.getElementById('start-btn');
  const submitBtn = document.getElementById('submit-btn');
  const resetBtn = document.getElementById('reset-btn');
  const answerCountEl = document.getElementById('answer-count');

  let exam = null;
  try {
    const data = await fetchJSON('data/exams.json');
    exam = (data.exams || []).find(e => e.id === examId) || data.exams[0];
  } catch (e) {
    titleEl.textContent = 'Could not load exam';
    introEl.innerHTML = `<p style="color: var(--d-context)">Failed to load: ${e.message}</p>`;
    return;
  }
  if (!exam) {
    titleEl.textContent = 'Exam not found';
    return;
  }

  titleEl.textContent = exam.title || `Mock Exam ${examId}`;
  progressEl.textContent = `${exam.questions.length} questions · 120 min`;

  const answers = new Array(exam.questions.length).fill(null);
  let started = false;
  let submitted = false;
  let endsAt = 0;
  let tickHandle = null;

  function paintQuestions() {
    containerEl.innerHTML = '';
    exam.questions.forEach((q, idx) => {
      const card = document.createElement('article');
      card.className = 'question-card';
      card.dataset.domain = q.domain;
      card.id = `q-${idx}`;
      const choices = q.choices.map((choice, ci) => {
        const inputId = `q${idx}c${ci}`;
        const checked = answers[idx] === ci ? 'checked' : '';
        return `<li><label for="${inputId}" class="${answers[idx] === ci ? 'is-selected' : ''}">
          <input type="radio" name="q-${idx}" id="${inputId}" value="${ci}" ${checked} ${submitted ? 'disabled' : ''}>
          <span>${escapeHTML(choice)}</span>
        </label></li>`;
      }).join('');
      card.innerHTML = `
        <span class="q-domain">${DOMAIN_LABEL[q.domain] || q.domain}</span>
        <div class="q-num">Question ${idx + 1} of ${exam.questions.length}</div>
        <p class="q-prompt">${escapeHTML(q.q)}</p>
        <ul class="choices">${choices}</ul>
        <div class="explanation"><strong>Answer:</strong> ${String.fromCharCode(65 + q.correct)}. ${escapeHTML(q.choices[q.correct])}<br><br>${escapeHTML(q.explanation || '')}</div>
      `;
      card.querySelectorAll('input[type=radio]').forEach(input => {
        input.addEventListener('change', () => {
          answers[idx] = parseInt(input.value, 10);
          card.querySelectorAll('label').forEach((lbl, li) => {
            lbl.classList.toggle('is-selected', li === answers[idx]);
          });
          updateAnswerCount();
        });
      });
      containerEl.appendChild(card);
    });
  }

  function updateAnswerCount() {
    const filled = answers.filter(a => a !== null).length;
    answerCountEl.textContent = `${filled} / ${exam.questions.length} answered`;
  }

  function start() {
    started = true;
    introEl.style.display = 'none';
    actionsEl.style.display = 'flex';
    paintQuestions();
    updateAnswerCount();
    endsAt = Date.now() + 120 * 60 * 1000;
    tick();
    tickHandle = setInterval(tick, 1000);
  }

  function tick() {
    const left = Math.max(0, endsAt - Date.now());
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    timerEl.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    timerEl.classList.toggle('warning', left < 5 * 60 * 1000);
    if (left === 0 && !submitted) submit();
  }

  function submit() {
    submitted = true;
    clearInterval(tickHandle);

    let correct = 0;
    const byDomain = {};
    exam.questions.forEach((q, idx) => {
      const a = answers[idx];
      const isRight = a === q.correct;
      if (isRight) correct++;
      const d = q.domain;
      if (!byDomain[d]) byDomain[d] = { correct: 0, total: 0 };
      byDomain[d].total++;
      if (isRight) byDomain[d].correct++;

      const card = document.getElementById(`q-${idx}`);
      if (!card) return;
      card.classList.add('revealed');
      card.querySelectorAll('label').forEach((lbl, li) => {
        lbl.classList.remove('is-selected');
        if (li === q.correct) lbl.classList.add('is-correct');
        if (a === li && a !== q.correct) lbl.classList.add('is-wrong');
        const inp = lbl.querySelector('input');
        if (inp) inp.disabled = true;
      });
    });

    const pct = Math.round((correct / exam.questions.length) * 100);
    const passed = pct >= 70;
    const rows = Object.keys(byDomain).map(d => {
      const { correct: c, total: t } = byDomain[d];
      const p = Math.round((c / t) * 100);
      return `<div class="domain-row" data-domain="${d}">
        <span><strong>${DOMAIN_LABEL[d]}</strong></span>
        <span class="bar"><span style="width:${p}%"></span></span>
        <span style="font-variant-numeric:tabular-nums">${c}/${t} · ${p}%</span>
      </div>`;
    }).join('');

    resultsEl.classList.add('show');
    resultsEl.innerHTML = `
      <h2>Results</h2>
      <p style="color: var(--muted); margin: 0;">${exam.title || `Mock Exam ${examId}`}</p>
      <div class="score-big ${passed ? 'pass' : 'fail'}">${pct}%</div>
      <p>${correct} correct · ${exam.questions.length - correct} incorrect · passing threshold ~70%</p>
      <div class="domain-breakdown">${rows}</div>
      <p style="margin-top: 20px;">
        <a class="btn btn-secondary" href="index.html">Back to home</a>
        <button class="btn btn-primary" id="review-jump">Review questions</button>
      </p>`;
    document.getElementById('review-jump').addEventListener('click', () => {
      containerEl.scrollIntoView({ behavior: 'smooth' });
    });
    submitBtn.disabled = true;
    resultsEl.scrollIntoView({ behavior: 'smooth' });
  }

  function reset() {
    if (!confirm('Reset all answers and the timer?')) return;
    location.reload();
  }

  startBtn.addEventListener('click', start);
  submitBtn.addEventListener('click', () => {
    const filled = answers.filter(a => a !== null).length;
    if (filled < exam.questions.length) {
      if (!confirm(`Submit with ${exam.questions.length - filled} unanswered question${exam.questions.length - filled === 1 ? '' : 's'}?`)) return;
    }
    submit();
  });
  resetBtn.addEventListener('click', reset);
}

/* ============== Utility ============== */
function escapeHTML(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
