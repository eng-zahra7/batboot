/* =========================================================
   بطبوط - اختبار تحديد المستوى (placement.js)
   9 أسئلة: 3 عربية + 3 إنجليزية + 3 رياضيات.
   كل سؤال له محاولة واحدة لأن الهدف قياس معرفة الطفل،
   وعند الخطأ تظهر الإجابة الصحيحة بلطف.
   في النهاية: نتيجة كل مادة + نقاط الضعف والدرس المناسب لها،
   مع زر (+) لتسجيل الدرس للطفل وزر حذف (php/enrollments.php).
   ========================================================= */

'use strict';

/* ---------- 1) البيانات ---------- */
const DATA = JSON.parse(document.getElementById('quiz-data').textContent);
const QUESTIONS = DATA.questions;
const SUBJECTS = DATA.subjects;
const LESSONS = DATA.lessons;
const PLACEMENT_STATUS_API = 'php/placement-status.php';
let placementCsrf = '';

async function loadPlacementCsrf() {
    try {
        const response = await fetch(PLACEMENT_STATUS_API, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
        const data = await response.json();
        if (response.ok && data.ok) placementCsrf = data.csrf || '';
    } catch (error) { console.warn('تعذّر تجهيز حفظ اختبار المستوى:', error); }
}

async function savePlacementCompletion(total) {
    if (!placementCsrf) return;
    const body = new FormData();
    body.append('total_score', String(total));
    body.append('csrf_token', placementCsrf);
    try {
        let response = await fetch(PLACEMENT_STATUS_API, { method: 'POST', body, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' } });
        let data = await response.json();
        if (response.status === 403 && data.csrf) {
            placementCsrf = data.csrf; body.set('csrf_token', placementCsrf);
            response = await fetch(PLACEMENT_STATUS_API, { method: 'POST', body, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' } });
            data = await response.json();
        }
        if (!response.ok || !data.ok) console.error('لم يتم حفظ حالة الاختبار:', data.message);
    } catch (error) { console.error('تعذّر حفظ حالة الاختبار:', error); }
}

/* ---------- 2) عناصر الصفحة ---------- */
const $ = (selector) => document.querySelector(selector);

const ui = {
    main: $('.quiz-main'),
    intro: $('#screen-intro'),
    question: $('#screen-question'),
    result: $('#screen-result'),
    startBtn: $('#start-btn'),
    badge: $('#subject-badge'),
    counter: $('#quiz-counter'),
    muteBtn: $('#mute-btn'),
    dots: $('#quiz-dots'),
    promptText: $('#prompt-text'),
    promptHint: $('#prompt-hint'),
    promptSound: $('#prompt-sound'),
    visual: $('#quiz-visual'),
    answers: $('#quiz-answers'),
    feedback: $('#quiz-feedback'),
    nextBtn: $('#next-btn'),
    nextLabel: $('#next-label'),
    confetti: $('#confetti'),
    resultTitle: $('#result-title'),
    resultTotal: $('#result-total'),
    resultStars: $('#result-stars'),
    subjectResults: $('#subject-results'),
    retryBtn: $('#retry-btn'),
    resultsInput: $('#results-input'),
    enrolledList: $('#enrolled-list'),
    enrolledEmpty: $('#enrolled-empty'),
    enrolledCount: $('#enrolled-count'),
    enrolledStatus: $('#enrolled-status'),
    moreList: $('#more-list')
};

/* ---------- 3) الحالة ---------- */
const state = {
    index: 0,
    answered: false,
    muted: false,
    results: [],    // لكل سؤال: { id, subject, lesson, selected, correct }
    enrolled: new Map(),   // الدروس المسجّلة: lesson_code => source
    weak: new Set(),       // الدروس المقترحة من نتيجة الاختبار
    busy: false
};

const current = () => QUESTIONS[state.index];

/* ---------- 4) أدوات مساعدة ---------- */
function el(tag, attrs = {}, text = '') {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
        if (key === 'class') node.className = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else node.setAttribute(key, value);
    }
    if (text) node.textContent = text;
    return node;
}

function svgIcon(id, size, className = '') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + id);
    svg.appendChild(use);
    return svg;
}

function shuffle(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

/* ---------- 5) الأصوات ---------- */

// نطق النص: العربية أو الإنجليزية حسب السؤال
function speak(text, lang = 'ar') {
    if (state.muted || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'en' ? 'en-US' : 'ar-SA';
    utterance.rate = 0.85;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
}

// نغمات قصيرة بدون ملفات صوت (Web Audio API)
let audioCtx = null;
function playTones(frequencies, wave = 'sine') {
    if (state.muted) return;
    try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        const start = audioCtx.currentTime;
        frequencies.forEach((freq, i) => {
            const t = start + i * 0.12;
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = wave;
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
            osc.connect(gain).connect(audioCtx.destination);
            osc.start(t);
            osc.stop(t + 0.3);
        });
    } catch (error) {
        // المتصفح لا يدعم الصوت: نكمل بدونه
    }
}

const soundCorrect = () => playTones([523, 659, 784]);
const soundWrong = () => playTones([260, 200], 'triangle');

/* ---------- 6) التنقل بين الشاشات ---------- */
function showScreen(screen) {
    [ui.intro, ui.question, ui.result].forEach((s) => { s.hidden = s !== screen; });
}

function startQuiz() {
    state.index = 0;
    state.results = [];
    showScreen(ui.question);
    renderQuestion();
}

/* ---------- 7) عرض السؤال ---------- */
function renderQuestion() {
    const q = current();
    const subject = SUBJECTS[q.subject];
    state.answered = false;

    // لون الصفحة حسب المادة
    ui.question.dataset.subject = q.subject;

    ui.badge.replaceChildren(el('span', { class: 'chip-icon', 'aria-hidden': 'true' }, subject.icon), ' ' + subject.name);
    ui.counter.textContent = `السؤال ${state.index + 1} من ${QUESTIONS.length}`;

    // نقاط التقدم
    ui.dots.replaceChildren(...QUESTIONS.map((item, i) => {
        const dot = el('li', { class: `quiz-dot dot-${item.subject}` });
        const label = `السؤال ${i + 1}`;
        if (i < state.index) {
            const ok = state.results[i]?.correct;
            dot.classList.add(ok ? 'is-correct' : 'is-wrong');
            dot.setAttribute('aria-label', `${label}: ${ok ? 'صحيح' : 'خطأ'}`);
        } else if (i === state.index) {
            dot.classList.add('is-current');
            dot.setAttribute('aria-current', 'step');
            dot.setAttribute('aria-label', `${label}: الحالي`);
        } else {
            dot.setAttribute('aria-label', label);
        }
        return dot;
    }));

    // نص السؤال (الإنجليزي يُكتب من اليسار لليمين مع تلميح عربي)
    ui.promptText.textContent = q.prompt;
    ui.promptText.lang = q.lang === 'en' ? 'en' : 'ar';
    ui.promptText.dir = q.lang === 'en' ? 'ltr' : 'rtl';
    ui.promptHint.hidden = !q.hint;
    ui.promptHint.textContent = q.hint || '';

    renderVisual(q.visual);
    renderAnswers(q);

    ui.feedback.hidden = true;
    ui.nextBtn.hidden = true;

    // حركة دخول السؤال
    ui.question.classList.remove('is-entering');
    void ui.question.offsetWidth;
    ui.question.classList.add('is-entering');

    speak(q.prompt, q.lang);
}

// الصورة أو العدّ أو المسألة
function renderVisual(visual) {
    ui.visual.replaceChildren();
    ui.visual.hidden = visual.kind === 'none';

    if (visual.kind === 'image') {
        const fig = el('figure', { class: 'visual-image' });
        fig.append(svgIcon(visual.image, 140));
        if (visual.caption) fig.append(el('figcaption', {}, visual.caption));
        ui.visual.append(fig);
    }

    if (visual.kind === 'big-text') {
        ui.visual.append(el('p', { class: 'visual-big', lang: 'en', dir: 'ltr' }, visual.text));
    }

    // أشياء للعدّ: تظهر واحدة تلو الأخرى
    if (visual.kind === 'count') {
        const row = el('div', { class: 'visual-count', role: 'img', 'aria-label': 'مجموعة نجوم للعدّ' });
        for (let i = 0; i < visual.count; i++) {
            const item = svgIcon(visual.image, 64, 'count-item');
            item.style.animationDelay = `${i * 0.15}s`;
            row.append(item);
        }
        ui.visual.append(row);
    }

    // مسألة جمع بالصور: مجموعة + مجموعة
    if (visual.kind === 'equation') {
        const eq = el('div', { class: 'visual-equation', dir: 'ltr', role: 'img',
            'aria-label': `${visual.left} تفاحة زائد ${visual.right} تفاحة` });
        const group = (n) => {
            const g = el('span', { class: 'eq-group' });
            for (let i = 0; i < n; i++) g.append(svgIcon(visual.image, 54, 'count-item'));
            g.append(el('span', { class: 'eq-num' }, String(n)));
            return g;
        };
        eq.append(group(visual.left), el('span', { class: 'eq-sign' }, '+'), group(visual.right),
            el('span', { class: 'eq-sign' }, '='), el('span', { class: 'eq-sign eq-ask' }, '?'));
        ui.visual.append(eq);
    }
}

/* ---------- 8) الإجابات ---------- */
function renderAnswers(q) {
    ui.answers.replaceChildren();
    ui.answers.className = 'quiz-answers';
    if (q.type === 'arrange') return buildArrange(q);

    ui.answers.classList.add(`answers-${q.options.length}`);
    q.options.forEach((option, i) => {
        const btn = el('button', {
            type: 'button',
            class: `answer-tile style-${q.style.split(' ').join(' style-')} tile-color-${i % 4}`,
            dataset: { value: option }
        }, option);
        if (q.lang === 'en') {
            btn.lang = 'en';
            btn.dir = 'ltr';
        }
        btn.addEventListener('click', () => choose(btn, option));
        ui.answers.append(btn);
    });
}

function choose(btn, option) {
    if (state.answered) return;
    const q = current();
    const correct = option === q.answer;
    btn.classList.add(correct ? 'is-correct' : 'is-wrong');

    if (!correct) {
        // إظهار الإجابة الصحيحة
        const right = ui.answers.querySelector(`[data-value="${CSS.escape(q.answer)}"]`);
        if (right) right.classList.add('is-correct', 'is-reveal');
    }
    ui.answers.querySelectorAll('.answer-tile').forEach((b) => {
        b.disabled = true;
        if (!b.classList.contains('is-correct') && !b.classList.contains('is-wrong')) b.classList.add('is-dim');
    });
    finishQuestion(option, correct);
}

// رتّب الحروف: الضغط على حرف ينقله لأول خانة، وعند امتلاء الخانات نتحقق تلقائيًا
function buildArrange(q) {
    const parts = Array.from(q.answer);
    const slots = el('ol', { class: 'quiz-slots', 'aria-label': 'خانات الكلمة' });
    const tiles = el('ul', { class: 'quiz-tiles', 'aria-label': 'الحروف المتاحة' });

    parts.forEach((_, i) => {
        const slot = el('button', { type: 'button', class: 'quiz-slot', disabled: '', 'aria-label': `الخانة ${i + 1} فارغة` });
        slot.addEventListener('click', () => {
            if (state.answered || !slot.dataset.part) return;
            const tile = [...tiles.querySelectorAll('.answer-tile')].find((t) => t.disabled && t.dataset.value === slot.dataset.part);
            if (tile) tile.disabled = false;
            delete slot.dataset.part;
            slot.textContent = '';
            slot.disabled = true;
            slot.classList.remove('is-filled');
        });
        const li = el('li');
        li.append(slot);
        slots.append(li);
    });

    shuffle(q.tiles).forEach((part, i) => {
        const tile = el('button', { type: 'button', class: `answer-tile style-letter tile-color-${i % 4}`, dataset: { value: part } }, part);
        tile.addEventListener('click', () => {
            if (state.answered) return;
            const empty = [...slots.querySelectorAll('.quiz-slot')].find((s) => !s.dataset.part);
            if (!empty) return;
            empty.dataset.part = part;
            empty.textContent = part;
            empty.disabled = false;
            empty.classList.add('is-filled');
            tile.disabled = true;
            playTones([440]);

            const all = [...slots.querySelectorAll('.quiz-slot')];
            if (all.every((s) => s.dataset.part)) {
                const word = all.map((s) => s.dataset.part).join('');
                const correct = word === q.answer;
                all.forEach((s, k) => {
                    s.disabled = true;
                    s.classList.add(correct ? 'is-correct' : 'is-wrong');
                    if (!correct) s.dataset.right = parts[k];
                });
                if (!correct) showArrangeAnswer(all, parts);
                finishQuestion(word, correct);
            }
        });
        const li = el('li');
        li.append(tile);
        tiles.append(li);
    });

    ui.answers.classList.add('answers-arrange');
    ui.answers.append(slots, tiles);
}

// بعد الخطأ في الترتيب: نعرض الترتيب الصحيح بعد لحظة
function showArrangeAnswer(slots, parts) {
    setTimeout(() => {
        slots.forEach((s, k) => {
            s.textContent = parts[k];
            s.classList.remove('is-wrong');
            s.classList.add('is-correct', 'is-reveal');
        });
    }, 900);
}

/* ---------- 9) بعد الإجابة ---------- */
const PRAISE = ['رائع!', 'ممتاز!', 'أحسنت!', 'بطل!', 'عبقري!'];

function finishQuestion(selected, correct) {
    const q = current();
    state.answered = true;
    state.results[state.index] = { id: q.id, subject: q.subject, lesson: q.lesson, selected, correct };

    // تحديث نقطة السؤال الحالي فورًا
    const dot = ui.dots.children[state.index];
    dot.classList.remove('is-current');
    dot.classList.add(correct ? 'is-correct' : 'is-wrong');

    ui.feedback.hidden = false;
    ui.feedback.classList.toggle('is-correct', correct);
    ui.feedback.classList.toggle('is-wrong', !correct);

    if (correct) {
        const word = PRAISE[Math.floor(Math.random() * PRAISE.length)];
        ui.feedback.textContent = `${word} إجابة صحيحة ⭐`;
        soundCorrect();
        burstConfetti();
    } else {
        ui.feedback.textContent = `لا بأس! الإجابة الصحيحة: ${q.answer}`;
        soundWrong();
    }

    const isLast = state.index === QUESTIONS.length - 1;
    ui.nextLabel.textContent = isLast ? 'اعرض نتيجتي' : 'السؤال التالي';
    ui.nextBtn.hidden = false;
    ui.nextBtn.focus({ preventScroll: true });
}

// نجوم وقطع ملونة تتطاير من وسط البطاقة
function burstConfetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ui.confetti.replaceChildren();
    const colors = ['#ffc727', '#2f8cf0', '#2fb36b', '#ff6b9d', '#8a5cf6', '#ff8a1f'];
    for (let i = 0; i < 26; i++) {
        const piece = el('span', { class: 'confetti-piece' + (i % 3 === 0 ? ' is-star' : '') });
        const angle = Math.random() * Math.PI * 2;
        const distance = 120 + Math.random() * 160;
        piece.style.setProperty('--x', `${Math.cos(angle) * distance}px`);
        piece.style.setProperty('--y', `${Math.sin(angle) * distance - 60}px`);
        piece.style.setProperty('--r', `${Math.random() * 540 - 270}deg`);
        piece.style.setProperty('--c', colors[i % colors.length]);
        piece.style.animationDelay = `${Math.random() * 0.1}s`;
        if (i % 3 === 0) piece.textContent = '★';
        ui.confetti.append(piece);
    }
    setTimeout(() => ui.confetti.replaceChildren(), 1300);
}

function nextQuestion() {
    if (state.index < QUESTIONS.length - 1) {
        state.index++;
        renderQuestion();
    } else {
        showResult();
    }
}

/* ---------- 10) النتيجة ---------- */
function levelFor(score) {
    if (score === 3) return { label: 'ممتاز', note: 'مستعد للتحدي! ابدأ من المستوى الثاني.', className: 'lvl-high' };
    if (score === 2) return { label: 'جيد جدًا', note: 'معرفة جيدة، نراجع قليلًا ثم ننطلق.', className: 'lvl-mid' };
    return { label: 'لنبدأ معًا', note: 'سنبدأ من الأساسيات خطوة بخطوة.', className: 'lvl-start' };
}

async function showResult() {
    const total = state.results.filter((r) => r.correct).length;
    const scores = {};
    Object.keys(SUBJECTS).forEach((key) => {
        scores[key] = state.results.filter((r) => r.subject === key && r.correct).length;
    });

    ui.resultTitle.textContent = total >= 7 ? 'رائع يا بطل!' : total >= 4 ? 'أحسنت يا بطل!' : 'بداية رائعة يا بطل!';
    ui.resultTotal.textContent = `أجبت ${total} من ${QUESTIONS.length} إجابات صحيحة`;

    ui.resultStars.replaceChildren(...state.results.map((r, i) => {
        const star = el('span', { class: 'result-star' + (r.correct ? ' is-on' : '') });
        star.style.animationDelay = `${i * 0.08}s`;
        star.append(svgIcon('i-star', 34));
        return star;
    }));
    ui.resultStars.setAttribute('aria-label', `${total} نجوم من ${QUESTIONS.length}`);

    // نقاط الضعف: الدروس التي أخطأ الطفل في أسئلتها
    const weakness = findWeakness();
    state.weak = new Set(Object.values(weakness).flatMap((list) => list.map((w) => w.code)));

    // بطاقة لكل مادة: الدرجة + شريط + توصية + نقاط الضعف + رابط
    ui.subjectResults.replaceChildren(...Object.entries(SUBJECTS).map(([key, subject]) => {
        const score = scores[key];
        const level = levelFor(score);
        const li = el('li', { class: `subject-result result-${key} ${level.className}` });

        const head = el('div', { class: 'sr-head' });
        head.append(el('span', { class: 'chip-icon', 'aria-hidden': 'true' }, subject.icon),
            el('h3', { class: 'sr-name' }, subject.name),
            el('span', { class: 'sr-score' }, `${score} من 3`));

        const bar = el('progress', { class: 'sr-bar', max: '3', value: String(score), 'aria-label': `${subject.name}: ${score} من 3` });

        const note = el('p', { class: 'sr-note' });
        note.append(el('strong', {}, level.label + ': '), level.note);

        const weakList = weakness[key];
        const firstLink = weakList.length ? LESSONS[weakList[0].code].link : subject.link;
        const link = el('a', { href: firstLink, class: 'sr-link' }, 'ابدأ هنا ←');
        li.append(head, bar, note, buildWeakBox(weakList), link);
        return li;
    }));

    // بيانات الربط مع PHP
    ui.main.dataset.arabicScore = scores.arabic;
    ui.main.dataset.englishScore = scores.english;
    ui.main.dataset.mathScore = scores.math;
    ui.main.dataset.totalScore = total;
    ui.main.dataset.testDate = new Date().toISOString().slice(0, 10);
    ui.resultsInput.value = JSON.stringify({ scores, total, answers: state.results });
    await savePlacementCompletion(total);

    renderEnrollment();
    showScreen(ui.result);
    if (total >= 4) burstConfetti();
    soundCorrect();
    speak(ui.resultTitle.textContent);
}

/* ---------- 10-ب) نقاط الضعف ---------- */

// يجمع الأسئلة الخاطئة حسب الدرس: { arabic: [{ code, skills: [...] }], ... }
function findWeakness() {
    const result = {};
    Object.keys(SUBJECTS).forEach((key) => { result[key] = []; });
    state.results.forEach((r, i) => {
        if (r.correct) return;
        const q = QUESTIONS[i];
        const list = result[q.subject];
        let item = list.find((w) => w.code === q.lesson);
        if (!item) {
            item = { code: q.lesson, skills: [] };
            list.push(item);
        }
        if (!item.skills.includes(q.skill)) item.skills.push(q.skill);
    });
    return result;
}

// صندوق "يحتاج تقوية في" داخل بطاقة المادة
function buildWeakBox(weakList) {
    const box = el('div', { class: 'sr-weak' });
    if (!weakList.length) {
        box.classList.add('is-strong');
        box.append(el('p', { class: 'weak-none' }, '✓ لا توجد نقاط ضعف في هذه المادة'));
        return box;
    }
    box.append(el('h4', { class: 'weak-title' }, 'يحتاج تقوية في:'));
    const ul = el('ul', { class: 'weak-list' });
    weakList.forEach((w) => {
        const lesson = LESSONS[w.code];
        const item = el('li', { class: 'weak-item' });
        const text = el('div', { class: 'weak-text' });
        text.append(el('a', { href: lesson.link, class: 'weak-lesson' }, 'درس ' + lesson.name),
            el('span', { class: 'weak-skill' }, w.skills.join('، ')));
        item.append(text, enrollButton(w.code, 'placement'));
        ul.append(item);
    });
    box.append(ul);
    return box;
}

/* ---------- 10-ج) الدروس المسجّلة (إضافة / حذف) ---------- */

// زر (+) بجانب الدرس: يضيف الدرس، وإن كان مضافًا يظهر ✓ والضغط يحذفه
function enrollButton(code, source) {
    const btn = el('button', { type: 'button', class: 'enroll-btn', dataset: { lesson: code, source } });
    btn.addEventListener('click', () => {
        toggleLesson(code, state.enrolled.has(code) ? 'remove' : 'add', source);
    });
    paintEnrollButton(btn);
    return btn;
}

function paintEnrollButton(btn) {
    const code = btn.dataset.lesson;
    const on = state.enrolled.has(code);
    const name = LESSONS[code].name;
    btn.classList.toggle('is-added', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? `حذف درس ${name} من دروس الطفل` : `إضافة درس ${name} لدروس الطفل`);
    btn.title = on ? 'مُضاف (اضغط للحذف)' : 'إضافة الدرس';
    btn.textContent = on ? '✓' : '+';
    btn.disabled = state.busy;
}

// إعادة رسم كل ما يتعلق بالتسجيل
function renderEnrollment() {
    document.querySelectorAll('.enroll-btn').forEach(paintEnrollButton);

    const codes = [...state.enrolled.keys()];
    ui.enrolledCount.textContent = String(codes.length);
    ui.enrolledEmpty.hidden = codes.length > 0;

    ui.enrolledList.replaceChildren(...codes.map((code) => {
        const lesson = LESSONS[code];
        const li = el('li', { class: `enrolled-item item-${lesson.subject}` });
        const icon = el('span', { class: 'chip-icon', 'aria-hidden': 'true' }, lesson.icon);
        const name = el('a', { href: lesson.link, class: 'enrolled-name' }, lesson.name);
        if (state.weak.has(code)) name.append(el('span', { class: 'enrolled-tag' }, 'مقترح'));
        const remove = el('button', { type: 'button', class: 'remove-btn', 'aria-label': `حذف درس ${lesson.name}`, title: 'حذف' }, '🗑');
        remove.disabled = state.busy;
        remove.addEventListener('click', () => toggleLesson(code, 'remove'));
        li.append(icon, name, remove);
        return li;
    }));

    // باقي الدروس غير المسجّلة: لإضافتها يدويًا
    const others = Object.keys(LESSONS).filter((code) => !state.enrolled.has(code));
    ui.moreList.replaceChildren(...others.map((code) => {
        const lesson = LESSONS[code];
        const li = el('li', { class: `more-item item-${lesson.subject}` });
        li.append(el('span', { class: 'chip-icon', 'aria-hidden': 'true' }, lesson.icon),
            el('span', { class: 'enrolled-name' }, lesson.name),
            enrollButton(code, 'manual'));
        return li;
    }));
    if (!others.length) ui.moreList.append(el('li', { class: 'more-done' }, 'كل الدروس مسجّلة 🎉'));
}

function setStatus(text, isError = false) {
    ui.enrolledStatus.textContent = text;
    ui.enrolledStatus.classList.toggle('is-error', isError);
}

// الاتصال بالخادم. إن لم يتوفر (بدون PHP أو بدون دخول) نحفظ في المتصفح مؤقتًا
const ENROLL_API = 'php/enrollments.php';
const LOCAL_KEY = 'batboot-enrolled';
const enrollServer = { csrf: '', online: true };

function applyServerList(data) {
    if (data.csrf) enrollServer.csrf = data.csrf;
    state.enrolled = new Map((data.lessons || [])
        .filter((row) => LESSONS[row.lesson_code])
        .map((row) => [row.lesson_code, row.source]));
}

function saveLocal() {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify([...state.enrolled])); } catch (e) { /* التخزين غير متاح */ }
}

function loadLocal() {
    try {
        const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
        state.enrolled = new Map(saved.filter(([code]) => LESSONS[code]));
    } catch (e) {
        state.enrolled = new Map();
    }
}

async function requestJson(options = {}) {
    const response = await fetch(ENROLL_API, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' },
        ...options
    });
    const text = await response.text();
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        // الرد ليس JSON: غالبًا تحذير أو خطأ PHP ظهر قبل البيانات
        console.error('رد enrollments.php:', text);
        throw new Error(`رد غير صالح من الخادم (${response.status})`);
    }
    return { response, data };
}

async function loadEnrollment() {
    try {
        const { response, data } = await requestJson();
        if (response.status === 401) throw new Error('لم يتم تسجيل الدخول، سجّل الدخول لحفظ الدروس في حساب الطفل.');
        if (response.status === 404 && !data.message) throw new Error('ملف php/enrollments.php غير موجود.');
        if (!response.ok || !data.ok) throw new Error(data.message || 'تعذّر تحميل الدروس');
        applyServerList(data);
        setStatus(data.child ? `دروس ${data.child.name} تُحفظ في حسابك.` : '');
    } catch (error) {
        enrollServer.online = false;
        loadLocal();
        setStatus(`${error.message} (تُحفظ الدروس على هذا الجهاز مؤقتًا)`, true);
    }
    renderEnrollment();
}

async function sendChange(action, code, source) {
    const body = new FormData();
    body.append('action', action);
    body.append('lesson_code', code);
    body.append('source', source);
    body.append('csrf_token', enrollServer.csrf);
    return requestJson({ method: 'POST', body });
}

async function toggleLesson(code, action, source = 'manual') {
    if (state.busy) return;
    const name = LESSONS[code].name;

    if (!enrollServer.online) {
        if (action === 'add') state.enrolled.set(code, source);
        else state.enrolled.delete(code);
        saveLocal();
        renderEnrollment();
        setStatus(action === 'add' ? `أُضيف درس ${name} (على هذا الجهاز).` : `حُذف درس ${name}.`);
        return;
    }

    state.busy = true;
    renderEnrollment();
    try {
        let { response, data } = await sendChange(action, code, source);
        // انتهت صلاحية رمز CSRF: الخادم يرسل رمزًا جديدًا فنعيد المحاولة مرة واحدة
        if (response.status === 403 && data.csrf) {
            enrollServer.csrf = data.csrf;
            ({ response, data } = await sendChange(action, code, source));
        }
        if (response.status === 401) {
            window.location.href = data.redirect || 'login.html';
            return;
        }
        if (!response.ok || !data.ok) throw new Error(data.message || 'تعذّر الحفظ');
        applyServerList(data);
        setStatus(action === 'add' ? `أُضيف درس ${name} لدروس الطفل ✓` : `حُذف درس ${name} من دروس الطفل.`);
        if (action === 'add') playTones([523, 784]);
    } catch (error) {
        setStatus(error.message || 'تعذّر الحفظ، حاول مرة أخرى.', true);
    } finally {
        state.busy = false;
        renderEnrollment();
    }
}

/* ---------- 11) الأحداث ---------- */
ui.startBtn.addEventListener('click', startQuiz);
ui.nextBtn.addEventListener('click', nextQuestion);
ui.retryBtn.addEventListener('click', startQuiz);
ui.promptSound.addEventListener('click', () => {
    const q = current();
    const wasMuted = state.muted;
    state.muted = false;           // زر السماعة يعمل حتى مع كتم المؤثرات
    speak(q.prompt, q.lang);
    state.muted = wasMuted;
});
ui.muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    if (state.muted && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    ui.muteBtn.setAttribute('aria-pressed', String(state.muted));
    ui.muteBtn.setAttribute('aria-label', state.muted ? 'تشغيل الأصوات' : 'كتم الأصوات');
    ui.muteBtn.firstElementChild.textContent = state.muted ? '🔇' : '🔊';
});

loadEnrollment();
loadPlacementCsrf();

if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}
