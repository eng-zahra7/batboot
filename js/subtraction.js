/* =========================================================
   بطبوط - صفحة الطرح (subtraction.js)
   - يعتمد على عناصر subtraction.html وتنسيق subtraction.css الموجودة، دون أي مكتبات.
   - أسئلة عشوائية، تحقق من الإجابة، نجوم، تقدّم، فتح المستويات، وحفظ في localStorage.
   - لا يغيّر HTML/CSS: كل ما يُضاف يُنشأ هنا باستخدام كلاسات الصفحة الموجودة.
   ========================================================= */
(function () {
    'use strict';

    /* ---------------------------------------------------------
       1) الإعدادات (غيّر الأرقام من هنا فقط)
       --------------------------------------------------------- */
    var QUESTIONS_PER_LEVEL = 3;   // عدد أسئلة كل مستوى (كما في «السؤال 1 من 3»)
    var OPTIONS_COUNT       = 4;   // عدد الخيارات أمام الطفل
    var STARS_FIRST_TRY     = 1;   // نجمة واحدة لكل سؤال مكتمل
    var STARS_RETRY         = 1;   // نجمة واحدة لكل سؤال مكتمل
    var STARS_LEVEL_BONUS   = 0;   // لا توجد مكافأة إضافية للمستوى
    var NEXT_DELAY          = 1800; // مهلة عرض التشجيع قبل السؤال التالي (مللي ثانية)
    var LEVEL_DONE_DELAY    = 1100; // مهلة قبل نافذة التهنئة
    var STORAGE_PREFIX      = 'batboot:subtraction:v1:';

    /*
       المستويات الخمسة كما هي في بطاقات الصفحة:
       1: حتى 5 | 2: حتى 10 | 3: حتى 10 بدون صور | 4: حتى 20 | 5: خانتان حتى 100
       visual: طريقة العرض داخل المعادلة (apples / cubes / numbers)
    */
    var LEVELS = [
        { id: 1, sub: 'الطرح حتى 5',   visual: 'apples',  minA: 2,  maxA: 5,  minB: 1, maxB: 4,
          intro: 'عندنا تفاحات، وسنأخذ المشطوبة منها. كم تفاحة تبقى؟' },
        { id: 2, sub: 'الطرح حتى 10',  visual: 'cubes',   minA: 6,  maxA: 10, minB: 2, maxB: 8,
          intro: 'هيا نشيل المكعبات ونعدّ الباقي معًا!' },
        { id: 3, sub: 'الطرح حتى 10 بدون صور', visual: 'numbers', minA: 7, maxA: 10, minB: 2, maxB: 8,
          intro: 'فكّر قليلًا، كم سيبقى بعد الطرح؟' },
        { id: 4, sub: 'الطرح حتى 20',  visual: 'numbers', minA: 11, maxA: 20, minB: 2, maxB: 9,
          intro: 'ابدأ من الرقم الأول واقفز إلى الخلف على خط الأعداد.' },
        { id: 5, sub: 'الطرح حتى 100', visual: 'numbers', minA: 22, maxA: 99, minB: 11, maxB: 88, noBorrow: true,
          intro: 'اطرح الآحاد أولًا، ثم اطرح العشرات.' }
    ];
    var LEVEL_COUNT = LEVELS.length;

    var CORRECT_MSGS = ['أحسنت يا بطل!', 'ممتاز! إجابة صحيحة', 'رائع جدًا!', 'برافو عليك!', 'شاطر يا بطل!', 'عمل رائع!'];

    /* ---------------------------------------------------------
       2) أدوات صغيرة
       --------------------------------------------------------- */
    var SVGNS = 'http://www.w3.org/2000/svg';
    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) { e.className = cls; }
        if (text != null) { e.textContent = text; }
        return e;
    }

    function svgUse(id, w, h, cls) {
        var s = document.createElementNS(SVGNS, 'svg');
        s.setAttribute('width', w);
        s.setAttribute('height', h || w);
        s.setAttribute('aria-hidden', 'true');
        if (cls) { s.setAttribute('class', cls); }
        var u = document.createElementNS(SVGNS, 'use');
        u.setAttribute('href', '#' + id);
        s.appendChild(u);
        return s;
    }

    function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

    function shuffle(arr) {
        var a = arr.slice();
        for (var i = a.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
    }

    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
    function toInt(v) { var n = parseInt(v, 10); return isNaN(n) ? 0 : n; }

    /* نص يُقرأ من اليسار لليمين داخل جملة عربية (للمعادلات) */
    function ltr(text) { return '⁦' + text + '⁩'; }

    function countWord(n, one, two, few, many) {
        if (n === 1) { return one; }
        if (n === 2) { return two; }
        return n + ' ' + (n <= 10 ? few : many);
    }

    function starsWord(n) { return countWord(n, 'نجمة واحدة', 'نجمتان', 'نجوم', 'نجمة'); }

    function animate(node, frames, opts) {
        if (reduceMotion || !node || !node.animate) { return; }
        try { node.animate(frames, opts); } catch (e) { /* لا شيء */ }
    }

    function pairKey(p) { return p.a + '-' + p.b; }
    function answerOf(q) { return q.a - q.b; }

    /* السؤال صالح: العدد الأول أكبر من الثاني (الناتج ≥ 1)، وفي مدى المستوى، وفي الأخير دون استلاف */
    function isValidPair(cfg, a, b) {
        if (a < cfg.minA || a > cfg.maxA || b < cfg.minB || b > cfg.maxB || a <= b) { return false; }
        if (cfg.noBorrow && (a % 10 < b % 10)) { return false; }
        return true;
    }

    /* ---------------------------------------------------------
       3) توليد الأسئلة والخيارات
       --------------------------------------------------------- */
    function randomPair(cfg) {
        for (var i = 0; i < 1000; i++) {
            var a = randInt(cfg.minA, cfg.maxA);
            var b = randInt(cfg.minB, Math.min(cfg.maxB, a - 1));
            if (isValidPair(cfg, a, b)) { return { a: a, b: b }; }
        }
        return { a: cfg.minA, b: cfg.minB };
    }

    /* مجموعة أسئلة مختلفة؛ والأول فيها لا يساوي آخر سؤال ظهر (avoidKey) */
    function makeSet(level, avoidKey) {
        var cfg = LEVELS[level - 1];
        var set = [];
        var seen = {};
        var tries = 0;
        while (set.length < QUESTIONS_PER_LEVEL && tries < 2000) {
            tries++;
            var p = randomPair(cfg);
            var k = pairKey(p);
            if (seen[k]) { continue; }
            if (set.length === 0 && k === avoidKey) { continue; }
            seen[k] = true;
            set.push(p);
        }
        return set;
    }

    /* خيارات منطقية: الناتج الصحيح + 3 أخطاء شائعة (±1، ±2، الجمع بدل الطرح، أو خطأ العشرات) */
    function buildOptions(q) {
        var res = q.a - q.b;
        var near = shuffle([res - 1, res + 1, res - 2, res + 2]);
        var wrong = [];
        if (q.a >= 22) {
            wrong.push(pick([res - 10, res + 10].filter(function (v) { return v > 0; })));
        } else {
            wrong.push(q.a + q.b); // الخطأ الشائع: الجمع بدل الطرح
        }
        wrong = wrong.concat(near);
        var opts = [res];
        for (var i = 0; i < wrong.length && opts.length < OPTIONS_COUNT; i++) {
            if (wrong[i] > 0 && opts.indexOf(wrong[i]) === -1) { opts.push(wrong[i]); }
        }
        var extra = res + 3;
        while (opts.length < OPTIONS_COUNT) { if (opts.indexOf(extra) === -1) { opts.push(extra); } extra++; }
        return shuffle(opts);
    }

    /* ---------------------------------------------------------
       4) الحالة والحفظ (localStorage)
       --------------------------------------------------------- */
    var main = $('.subtraction-page');
    if (!main) { return; }

    function freshState() {
        var levels = {};
        for (var i = 1; i <= LEVEL_COUNT; i++) {
            levels[i] = { questions: null, correct: 0, completed: false, stars: 0, completedAt: null };
        }
        return { levels: levels, last: '' };
    }

    function validSet(raw, level) {
        var cfg = LEVELS[level - 1];
        if (!Array.isArray(raw) || raw.length !== QUESTIONS_PER_LEVEL) { return null; }
        var out = [];
        for (var i = 0; i < raw.length; i++) {
            var a = raw[i] && raw[i].a, b = raw[i] && raw[i].b;
            if (!Number.isInteger(a) || !Number.isInteger(b)) { return null; }
            if (!isValidPair(cfg, a, b)) { return null; }
            out.push({ a: a, b: b });
        }
        return out;
    }

    function sanitize(raw) {
        var s = freshState();
        if (!raw || typeof raw !== 'object' || !raw.levels || typeof raw.levels !== 'object') { return s; }
        var prevDone = true;
        for (var i = 1; i <= LEVEL_COUNT; i++) {
            var r = raw.levels[i];
            if (!prevDone || !r || typeof r !== 'object') { prevDone = false; continue; }
            var lv = s.levels[i];
            lv.completed = r.completed === true;
            lv.questions = validSet(r.questions, i);
            lv.correct = lv.completed ? QUESTIONS_PER_LEVEL : clamp(toInt(r.correct), 0, QUESTIONS_PER_LEVEL - 1);
            if (!lv.completed && !lv.questions) { lv.correct = 0; }
            lv.stars = clamp(toInt(r.stars), 0, 99);
            lv.completedAt = (lv.completed && typeof r.completedAt === 'string') ? r.completedAt.slice(0, 30) : null;
            prevDone = lv.completed;
        }
        s.last = typeof raw.last === 'string' ? raw.last.slice(0, 12) : '';
        return s;
    }

    function storageKey() { return STORAGE_PREFIX + (main.dataset.childId || 'guest'); }

    function loadState() {
        try {
            var raw = window.localStorage.getItem(storageKey());
            return raw ? sanitize(JSON.parse(raw)) : freshState();
        } catch (e) {
            return freshState();
        }
    }

    var state = loadState();
    var lastKey = state.last;

    function saveState() {
        state.last = lastKey;
        try { window.localStorage.setItem(storageKey(), JSON.stringify(state)); } catch (e) { /* التخزين غير متاح */ }
    }

    function saveLevelToDatabase(levelNumber, levelState) {
        // التقدم الرياضي يُحفظ سؤالًا بسؤال في قاعدة البيانات، وليس كمكافأة مستوى.
        return Promise.resolve();
    }

    function saveQuestionToDatabase(levelNumber, question, mistakes) {
        if (!window.BatbootProgress || typeof window.BatbootProgress.save !== 'function') {
            return Promise.reject(new Error('خدمة حفظ التقدم غير جاهزة'));
        }
        return window.BatbootProgress.save({
            subject_code: 'subtraction',
            lesson_code: 'subtraction-level-' + levelNumber,
            unit_key: 'question-' + pairKey(question),
            correct_answers: 1,
            attempts: Math.max(1, mistakes + 1),
            first_try_correct: mistakes === 0 ? 1 : 0,
            retry_correct: mistakes > 0 ? 1 : 0,
            is_completed: 1
        });
    }

    /* أعلى مستوى مفتوح: أول مستوى غير مكتمل، أو الأخير إذا اكتملت كلها */
    function frontier() {
        for (var i = 1; i <= LEVEL_COUNT; i++) { if (!state.levels[i].completed) { return i; } }
        return LEVEL_COUNT;
    }

    function allDone() { return state.levels[LEVEL_COUNT].completed; }
    function levelPct(lv) { return lv.completed ? 100 : Math.round(lv.correct / QUESTIONS_PER_LEVEL * 100); }

    function totalStars() {
        var t = 0;
        for (var i = 1; i <= LEVEL_COUNT; i++) { t += state.levels[i].stars; }
        return t;
    }

    function totalPct() {
        var c = 0;
        for (var i = 1; i <= LEVEL_COUNT; i++) { c += state.levels[i].completed ? QUESTIONS_PER_LEVEL : state.levels[i].correct; }
        return Math.round(c / (LEVEL_COUNT * QUESTIONS_PER_LEVEL) * 100);
    }

    /* ---------------------------------------------------------
       5) عناصر الصفحة
       --------------------------------------------------------- */
    var equation  = $('.equation', main);
    var answerBox = $('.answer-box', main);
    var fieldset  = $('.answer-options', main);
    var bubble    = $('.mascot-bubble', main);
    var checkBtn  = $('.check-btn', main);
    var cards     = $$('.level-card', main);

    if (!equation || !answerBox || !fieldset || !bubble || !checkBtn) { return; }

    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');

    var view = {
        level: 1, practice: false, questions: [], index: 0,
        mistakes: 0, solved: false, busy: false, timers: []
    };

    function later(fn, ms) { view.timers.push(window.setTimeout(fn, ms)); }
    function clearTimers() { view.timers.forEach(window.clearTimeout); view.timers = []; }
    function currentQuestion() { return view.questions[view.index]; }

    /* ---------------------------------------------------------
       6) عرض السؤال
       --------------------------------------------------------- */
    /* removed = الصندوق الثاني: العناصر التي نأخذها (باهتة ومشطوبة بحسب CSS الصفحة) */
    function fillBox(box, n, visual, removed) {
        box.removeAttribute('style');
        while (box.firstChild) { box.removeChild(box.firstChild); }
        box.style.flexWrap = 'wrap';
        box.style.maxWidth = '100%';

        if (visual === 'apples') {
            var w = n === 1 ? 78 : (n === 2 ? 60 : (n <= 4 ? 48 : 40));
            for (var i = 0; i < n; i++) {
                box.appendChild(svgUse('i-apple', w, Math.round(w * 1.13), removed ? 'apple is-removed' : 'apple'));
            }
            box.setAttribute('aria-label', removed
                ? countWord(n, 'تفاحة واحدة', 'تفاحتان', 'تفاحات', 'تفاحة') + ' نأخذها'
                : countWord(n, 'تفاحة واحدة', 'تفاحتان', 'تفاحات', 'تفاحة'));
        } else if (visual === 'cubes') {
            box.style.maxWidth = '230px';
            for (var j = 0; j < n; j++) { box.appendChild(el('span', 'cube cube-a' + (removed ? ' cube-out' : ''))); }
            box.setAttribute('aria-label', countWord(n, 'مكعب واحد', 'مكعبان', 'مكعبات', 'مكعبًا') + (removed ? ' نأخذها' : ''));
        } else {
            var t = el('span', null, String(n));
            t.style.cssText = 'font-size:3.4rem;font-weight:800;line-height:1;color:var(--navy,#1b2a5c)';
            box.appendChild(t);
            box.setAttribute('aria-label', 'العدد ' + n);
        }
    }

    function renderEquation(q) {
        var cfg = LEVELS[view.level - 1];
        var boxes = $$('.eq-box', equation);
        equation.style.flexWrap = 'wrap';
        fillBox(boxes[0], q.a, cfg.visual, false);
        fillBox(boxes[1], q.b, cfg.visual, true);
        equation.setAttribute('aria-label', q.a + ' ناقص ' + q.b + ' يساوي كم؟');
    }

    function renderOptions(q) {
        $$('.answer-option', fieldset).forEach(function (n) { fieldset.removeChild(n); });
        buildOptions(q).forEach(function (v) {
            var label = el('label', 'answer-option');
            var input = document.createElement('input');
            input.type = 'radio';
            input.name = 'selected_answer';
            input.value = String(v);
            label.appendChild(input);
            label.appendChild(el('span', null, String(v)));
            fieldset.appendChild(label);
        });
    }

    /* القيمة داخل صندوق الإجابة (تغطي مؤشر الكتابة الشكلي) */
    function showAnswer(value, status) {
        var old = $('.ans-value', answerBox);
        if (old) { answerBox.removeChild(old); }
        answerBox.style.borderColor = status === 'ok' ? 'var(--green,#2fb36b)' : (status === 'bad' ? '#e5484d' : '');
        if (value === null) { return; }
        var v = el('span', 'ans-value', String(value));
        var color = status === 'ok' ? 'var(--green,#2fb36b)' : (status === 'bad' ? '#e5484d' : 'var(--navy,#1b2a5c)');
        v.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;border-radius:24px;' +
            'background:var(--card,#fff);font-size:3.4rem;font-weight:800;color:' + color;
        answerBox.appendChild(v);
        animate(v, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 180, easing: 'ease-out' });
    }

    function setBubble(text, mood) {
        bubble.textContent = text;
        var tint = { ok: ['#e9f9ef', '#9be0b8'], retry: ['#fff4e0', '#ffd79a'] }[mood];
        bubble.style.background = tint ? tint[0] : '';
        bubble.style.borderColor = tint ? tint[1] : '';
    }

    function setBusy(b) {
        view.busy = b;
        checkBtn.disabled = b;
        checkBtn.style.opacity = b ? '0.6' : '';
        checkBtn.style.cursor = b ? 'not-allowed' : '';
    }

    function hintFor(q) {
        if (view.mistakes >= 2) {
            if (view.level <= 4) {
                var steps = [q.a];
                for (var i = 1; i <= q.b; i++) { steps.push(q.a - i); }
                return 'عُدّ معي إلى الخلف من ' + q.a + ': ' + ltr(steps.join(' ← '));
            }
            var ua = q.a % 10, ub = q.b % 10;
            var ta = q.a - ua, tb = q.b - ub;
            return 'الآحاد: ' + ltr(ua + ' \u2212 ' + ub + ' = ' + (ua - ub)) +
                '، والعشرات: ' + ltr(ta + ' \u2212 ' + tb + ' = ' + (ta - tb)) +
                '. الآن اجمع ' + ltr((ta - tb) + ' + ' + (ua - ub)) + '!';
        }
        switch (view.level) {
            case 1: return 'عُدّ التفاحات الباقية بعد أن نأخذ التفاحات المشطوبة.';
            case 2: return 'شِل المكعبات المشطوبة ثم عُدّ المكعبات الباقية.';
            case 3: return 'ابدأ من ' + q.a + ' وعُدّ للخلف ' + q.b + ' خطوات.';
            case 4: return 'ابدأ من ' + q.a + ' واقفز ' + q.b + ' خطوات إلى الخلف على خط الأعداد.';
            default: return 'اطرح الآحاد أولًا، ثم اطرح العشرات.';
        }
    }

    function updateData(q) {
        var lv = state.levels[view.level];
        main.dataset.levelId = String(view.level);
        main.dataset.questionId = view.level + '-' + (view.index + 1);
        main.dataset.question = q.a + '-' + q.b;
        main.dataset.selectedAnswer = '';
        main.dataset.isCorrect = '';
        main.dataset.isCompleted = String(!view.practice && lv.completed);
        main.dataset.starsEarned = String(lv.stars);
        main.dataset.completionDate = lv.completedAt ? lv.completedAt.slice(0, 10) : '';
    }

    function renderQuestion() {
        var q = currentQuestion();
        var cfg = LEVELS[view.level - 1];
        lastKey = pairKey(q);
        view.mistakes = 0;
        view.solved = false;
        renderEquation(q);
        renderOptions(q);
        showAnswer(null);
        setBubble(cfg.intro + (view.practice ? ' (تدريب بدون نجوم)' : ''));
        updateData(q);
        setBusy(false);
        renderLevelUI();
    }

    /* ---------------------------------------------------------
       7) واجهة المستويات والتقدم (البطاقات، النقاط، النجوم)
       --------------------------------------------------------- */
    var GREEN_BG = '#d9f5e4', GREEN_TX = '#1d7a45';

    function renderChips() {
        cards.forEach(function (card) {
            var L = toInt(card.dataset.levelId);
            var lv = state.levels[L];
            var set = null, done = 0, isView = L === view.level;
            if (isView) { set = view.questions; done = view.index + (view.solved ? 1 : 0); }
            else if (lv && lv.questions) { set = lv.questions; done = lv.completed ? QUESTIONS_PER_LEVEL : lv.correct; }
            if (!set) { return; }
            $$('.exercise-list li', card).forEach(function (li, i) {
                var p = set[i];
                if (!p) { return; }
                li.dataset.questionId = L + '-' + (i + 1);
                li.dataset.question = p.a + '+' + p.b;
                var span = $('.ltr-eq', li);
                if (span) { span.textContent = p.a + ' \u2212 ' + p.b; }
                li.style.background = i < done ? '#bfe9cf' : '';
                li.style.boxShadow = (isView && i === done) ? '0 0 0 3px #ffd75e' : '';
            });
        });
    }

    function renderCards() {
        var front = frontier();
        cards.forEach(function (card) {
            var L = toInt(card.dataset.levelId);
            var lv = state.levels[L];
            var locked = L > front;
            var isView = L === view.level;
            var pct = levelPct(lv);

            card.classList.toggle('is-locked', locked);
            card.classList.toggle('is-current', isView && !locked);
            card.dataset.state = locked ? 'locked' : (isView ? 'current' : (lv.completed ? 'done' : 'open'));
            if (locked) { card.setAttribute('aria-disabled', 'true'); } else { card.removeAttribute('aria-disabled'); }
            if (isView) { card.setAttribute('aria-current', 'step'); } else { card.removeAttribute('aria-current'); }
            card.style.borderColor = (!locked && !isView && lv.completed) ? '#9be0b8' : '';

            var lock = $('.lvl-lock', card);
            if (lock) { lock.style.display = locked ? '' : 'none'; }

            // شارة الحالة
            var pill = $('.lvl-state', card);
            if (pill) {
                pill.removeAttribute('style');
                var cls = 'lvl-state', text;
                if (locked) { cls += ' state-locked'; text = 'مقفل'; }
                else if (isView) {
                    if (view.practice) { cls += ' state-now'; text = 'تدريب'; }
                    else if (lv.completed) { cls += ' state-now'; text = 'مكتمل'; }
                    else { cls += ' state-now'; text = 'المستوى الحالي'; }
                } else if (lv.completed) { text = 'مكتمل'; pill.style.cssText = 'color:' + GREEN_TX + ';background:' + GREEN_BG; }
                else { text = 'مفتوح'; pill.style.cssText = 'color:#8a5a00;background:#fff0c2'; }
                pill.className = cls;
                pill.textContent = text;
            }

            // الشريط السفلي: نسبة التقدم داخل المستوى
            var foot = $('.lvl-foot', card);
            if (foot) {
                foot.removeAttribute('style');
                foot.className = 'lvl-foot';
                while (foot.firstChild) { foot.removeChild(foot.firstChild); }
                if (locked) {
                    foot.textContent = 'يُفتح بعد إكمال المستوى ' + (L - 1);
                } else if (isView) {
                    foot.className = 'lvl-foot foot-open';
                    var shown = view.practice ? 100 : pct;
                    foot.textContent = (view.practice ? 'تدريب حر' : (lv.completed ? 'مكتمل' : 'أنت هنا')) + ' • ' +
                        (view.practice || lv.completed ? QUESTIONS_PER_LEVEL : lv.correct) + ' من ' + QUESTIONS_PER_LEVEL + ' • ' + shown + '%';
                    foot.style.background = 'linear-gradient(to left, #ffd75e ' + shown + '%, #fff0c2 ' + shown + '%)';
                } else {
                    var btn = el('button', null, (lv.completed ? '✓ مكتمل • تدرّب من جديد' : pct + '% • تابع هذا المستوى'));
                    btn.type = 'button';
                    btn.style.cssText = 'width:100%;padding:0.1rem 0;border:0;background:none;font:inherit;color:inherit;cursor:pointer';
                    btn.addEventListener('click', function () { startLevel(L); scrollToLesson(); });
                    foot.appendChild(btn);
                    foot.style.color = lv.completed ? GREEN_TX : '#8a5a00';
                    foot.style.background = lv.completed ? GREEN_BG :
                        'linear-gradient(to left, #ffd75e ' + pct + '%, #fff0c2 ' + pct + '%)';
                }
            }
        });
    }

    function renderHeader() {
        var cfg = LEVELS[view.level - 1];
        var lv = state.levels[view.level];

        var num = $('.level-badge-main span', main);
        if (num) { num.textContent = String(view.level); }
        var sub = $('.level-badge-sub', main);
        if (sub) { sub.textContent = cfg.sub; }
        var q = $('.level-badge-q', main);
        if (q) {
            var n = Math.min(view.index + 1, QUESTIONS_PER_LEVEL);
            q.textContent = 'السؤال ' + n + ' من ' + QUESTIONS_PER_LEVEL;
        }

        var txt = $('.level-track-text .ltr-eq', main);
        if (txt) { txt.textContent = view.level + ' / ' + LEVEL_COUNT; }
        var track = $('.level-track', main);
        if (track) {
            track.setAttribute('aria-label', 'المستوى ' + view.level + ' من ' + LEVEL_COUNT);
            $$('li', track).forEach(function (li, i) {
                var L = i + 1;
                var isView = L === view.level;
                li.classList.toggle('is-current', isView);
                if (isView) { li.setAttribute('aria-current', 'step'); } else { li.removeAttribute('aria-current'); }
                li.style.background = (!isView && state.levels[L] && state.levels[L].completed) ? 'var(--green,#2fb36b)' : '';
            });
        }

        var stars = totalStars();
        var starNum = $('.path-stars strong', main);
        if (starNum) { starNum.textContent = String(stars); }
        var starIcon = $('.path-stars svg', main);
        if (starIcon) { starIcon.style.color = stars > 0 ? 'var(--gold,#ffc727)' : ''; }

        var pct = totalPct();
        var bar = $('.path-progress .progress-bar', main);
        if (bar) { bar.value = pct; bar.max = 100; bar.textContent = pct + '%'; }
        var pctText = $('.path-progress p strong', main);
        if (pctText) { pctText.textContent = pct + '%'; }

        main.dataset.starsEarned = String(lv.stars);
        main.dataset.isCompleted = String(!view.practice && lv.completed);
        main.dataset.completionDate = lv.completedAt ? lv.completedAt.slice(0, 10) : '';
    }

    function renderLevelUI() {
        renderHeader();
        renderCards();
        renderChips();
    }

    function scrollToLesson() {
        var card = $('.lesson-card', main);
        if (card && card.scrollIntoView) { card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); }
    }

    /* ---------------------------------------------------------
       8) رسائل النتيجة (تستخدم تصميم result-card الموجود)
       --------------------------------------------------------- */
    var toastEl = null;
    var dialogEl = null;

    function resultCard(kind, iconId, iconSize, title, hint, starsGain) {
        var card = el('div', 'result-card is-' + kind);
        var icon = el('span', 'result-icon');
        icon.setAttribute('aria-hidden', 'true');
        icon.appendChild(svgUse(iconId, iconSize));
        card.appendChild(icon);
        card.appendChild(el('p', 'result-title', title));
        if (hint) { card.appendChild(el('p', 'result-hint', hint)); }
        if (starsGain > 0) {
            var st = el('p', 'result-stars');
            st.appendChild(svgUse('i-star', 40));
            st.appendChild(el('span', null, starsGain === 1 ? 'نجمة جديدة' : '+' + starsWord(starsGain)));
            card.appendChild(st);
        }
        return card;
    }

    function removeToast() {
        if (toastEl && toastEl.parentNode) { toastEl.parentNode.removeChild(toastEl); }
        toastEl = null;
    }

    function showToast(kind, iconId, title, hint, starsGain, ms) {
        removeToast();
        var wrap = el('div', 'subtraction-toast');
        wrap.setAttribute('aria-hidden', 'true'); // النص نفسه موجود في فقاعة بطبوط
        wrap.style.cssText = 'position:fixed;left:50%;bottom:1.2rem;transform:translateX(-50%);z-index:400;' +
            'width:min(360px,92vw);pointer-events:none';
        var card = resultCard(kind, iconId, kind === 'success' ? 48 : 42, title, hint, starsGain);
        wrap.appendChild(card);
        document.body.appendChild(wrap);
        toastEl = wrap;
        animate(card, [{ opacity: 0, transform: 'translateY(24px) scale(.92)' }, { opacity: 1, transform: 'none' }],
            { duration: 260, easing: 'ease-out' });
        later(function () { if (toastEl === wrap) { removeToast(); } }, ms);
    }

    function closeDialog() {
        if (dialogEl && dialogEl.parentNode) { dialogEl.parentNode.removeChild(dialogEl); }
        dialogEl = null;
        document.removeEventListener('keydown', onDialogKey, true);
    }

    var dialogAction = null;
    function onDialogKey(e) {
        if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault();
            if (e.key === 'Escape' && dialogAction) { dialogAction(); }
        }
    }

    function showDialog(kind, iconId, title, hint, starsText, btnText, action) {
        closeDialog();
        var overlay = el('div', 'subtraction-dialog');
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'subtraction-dialog-title');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:500;display:flex;align-items:center;justify-content:center;' +
            'padding:1rem;background:rgba(27,42,92,.45)';
        var card = resultCard(kind, iconId, 44, title, hint, 0);
        card.style.cssText = 'width:min(420px,100%);padding:1.6rem 1.4rem;box-shadow:0 18px 50px rgba(0,0,0,.3)';
        $('.result-title', card).id = 'subtraction-dialog-title';
        if (starsText) {
            var st = el('p', 'result-stars');
            st.appendChild(svgUse('i-star', 40));
            st.appendChild(el('span', null, starsText));
            card.appendChild(st);
        }
        var btn = el('button', 'btn-next btn-confirm', btnText);
        btn.type = 'button';
        btn.style.marginTop = '0.6rem';
        dialogAction = function () { dialogAction = null; closeDialog(); action(); };
        btn.addEventListener('click', function () { if (dialogAction) { dialogAction(); } });
        card.appendChild(btn);
        overlay.appendChild(card);
        document.body.appendChild(overlay);
        dialogEl = overlay;
        document.addEventListener('keydown', onDialogKey, true);
        animate(card, [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
        btn.focus();
    }

    /* ---------------------------------------------------------
       9) منطق الإجابة
       --------------------------------------------------------- */
    function onChange(e) {
        if (!e.target || e.target.name !== 'selected_answer' || view.busy || view.solved) { return; }
        showAnswer(e.target.value);
        main.dataset.selectedAnswer = e.target.value;
        main.dataset.isCorrect = '';
    }

    function onCheck() {
        if (view.busy || view.solved) { return; }
        var sel = $('input[name="selected_answer"]:checked', fieldset);
        if (!sel) {
            setBubble('اختر إجابة أولًا يا بطل، ثم اضغط «تحقق من إجابتي».', 'retry');
            animate(fieldset, [{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 });
            return;
        }
        var q = currentQuestion();
        var value = toInt(sel.value);
        var ok = value === answerOf(q);
        main.dataset.selectedAnswer = String(value);
        main.dataset.isCorrect = String(ok);
        if (ok) { handleCorrect(q); } else { handleWrong(q, sel); }
    }

    async function handleCorrect(q) {
        var L = view.level;
        var lv = state.levels[L];
        var gain = view.practice ? 0 : (view.mistakes === 0 ? STARS_FIRST_TRY : STARS_RETRY);
        var levelDone;

        setBusy(true);
        if (!view.practice) {
            try {
                await saveQuestionToDatabase(L, q, view.mistakes);
            } catch (error) {
                console.error('[Batboot {subject}] question progress save failed:', error);
                view.solved = false;
                setBusy(false);
                setBubble('إجابتك صحيحة، لكن تعذّر حفظ التقدم. حاول التحقق مرة أخرى.', 'retry');
                return;
            }
        }
        view.solved = true;
        $$('input[name="selected_answer"]', fieldset).forEach(function (i) { i.disabled = true; });
        showAnswer(answerOf(q), 'ok');

        if (view.practice) {
            levelDone = view.index + 1 >= QUESTIONS_PER_LEVEL;
        } else {
            lv.correct += 1;
            lv.stars += gain;
            levelDone = lv.correct >= QUESTIONS_PER_LEVEL;
            if (levelDone) {
                lv.completed = true;
                lv.completedAt = new Date().toISOString();
                lv.stars += STARS_LEVEL_BONUS;
                if (L < LEVEL_COUNT && !state.levels[L + 1].questions) {
                    state.levels[L + 1].questions = makeSet(L + 1, pairKey(q));
                }
            }
            lastKey = pairKey(q);
            saveState();
            if (levelDone) { saveLevelToDatabase(L, lv); }
        }

        main.dataset.isCorrect = 'true';
        renderLevelUI();
        if (gain > 0) {
            var sn = $('.path-stars', main);
            animate(sn, [{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 400 });
        }

        var msg = pick(CORRECT_MSGS);
        setBubble(ltr(q.a + ' \u2212 ' + q.b + ' = ' + answerOf(q)) + ' • ' + msg, 'ok');

        if (levelDone) {
            later(function () { removeToast(); showLevelDone(L, lv); }, LEVEL_DONE_DELAY);
        } else {
            showToast('success', 'i-check', msg, null, gain, NEXT_DELAY);
            later(function () { view.index += 1; renderQuestion(); }, NEXT_DELAY);
        }
    }

    function handleWrong(q, sel) {
        view.mistakes += 1;
        // نعطّل الخيار الخاطئ حتى لا يكرره الطفل، ونتيح المحاولة مجددًا
        sel.checked = false;
        sel.disabled = true;
        var label = sel.parentNode;
        label.style.opacity = '0.4';
        label.style.cursor = 'not-allowed';
        sel.style.cursor = 'not-allowed';

        showAnswer(sel.value, 'bad');
        animate(answerBox, [{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(9px)' },
            { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 420 });
        later(function () { if (!view.solved) { showAnswer(null); } }, 900);

        setBubble('هذه ليست الإجابة الصحيحة، لكن لا بأس! حاول مرة أخرى. ' + hintFor(q), 'retry');
        showToast('retry', 'i-retry', 'محاولة رائعة! جرّب مرة أخرى', 'اختر إجابة أخرى', 0, 1700);
    }

    function showLevelDone(L, lv) {
        var last = L === LEVEL_COUNT;
        if (view.practice) {
            var finished = allDone();
            showDialog('success', 'i-check', 'أحسنت! أنهيت التدريب', 'تدريب ممتاز يا بطل',
                null, finished ? 'تدرّب مرة أخرى' : 'تابع مستواي',
                function () { startLevel(frontier()); scrollToLesson(); });
            return;
        }
        showDialog('level', 'i-trophy',
            'مبروك! أكملت المستوى ' + L + ' بنجاح',
            last ? 'أكملت رحلة الطرح كلها! أنت بطل الطرح' : 'المستوى التالي صار متاحًا',
            'حصلت على ' + starsWord(lv.stars) + ' في هذا المستوى',
            last ? 'تدرّب مرة أخرى' : 'ابدأ المستوى ' + (L + 1),
            function () { startLevel(last ? LEVEL_COUNT : L + 1); scrollToLesson(); });
    }

    /* ---------------------------------------------------------
       10) بدء مستوى
       --------------------------------------------------------- */
    function startLevel(L) {
        clearTimers();
        closeDialog();
        removeToast();
        var lv = state.levels[L];
        view.level = L;
        if (lv.completed) {
            // مستوى مكتمل: وضع تدريب بأسئلة جديدة دون نجوم وبدون تغيير التقدم
            view.practice = true;
            view.questions = makeSet(L, lastKey);
            view.index = 0;
        } else {
            view.practice = false;
            if (!lv.questions) { lv.questions = makeSet(L, lastKey); saveState(); }
            view.questions = lv.questions;
            view.index = lv.correct;
        }
        renderQuestion();
    }

    /* ---------------------------------------------------------
       11) الربط والتشغيل
       --------------------------------------------------------- */
    checkBtn.addEventListener('click', onCheck);
    fieldset.addEventListener('change', onChange);
    fieldset.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); onCheck(); }
    });

    function hydrateFromDatabase(data) {
        var rows = (data.lessonProgress || []).filter(function (r) {
            return r.subject_code === 'subtraction' && r.is_completed == 1;
        });
        for (var level = 1; level <= LEVEL_COUNT; level++) {
            var code = 'subtraction-level-' + level;
            var levelRows = rows.filter(function (r) { return r.lesson_code === code; });
            var questionRows = levelRows.filter(function (r) { return String(r.unit_key).indexOf('question-') === 0; });
            var legacyLevel = levelRows.some(function (r) { return r.unit_key === 'level-' + level; });
            var completedCount = Math.min(QUESTIONS_PER_LEVEL, questionRows.length);
            var lv = state.levels[level];
            lv.correct = legacyLevel ? QUESTIONS_PER_LEVEL : completedCount;
            lv.completed = legacyLevel || completedCount >= QUESTIONS_PER_LEVEL;
            lv.stars = legacyLevel ? 1 : completedCount;
            if (lv.completed && levelRows.length) {
                lv.completedAt = levelRows[levelRows.length - 1].completed_at || lv.completedAt || new Date().toISOString();
            }
            if (lv.completed && level < LEVEL_COUNT && !state.levels[level + 1].questions) {
                state.levels[level + 1].questions = makeSet(level + 1, lastKey);
            }
        }
        saveState();
    }

    if (window.BatbootProgress && window.BatbootProgress.ready) {
        window.BatbootProgress.ready.then(function (data) {
            hydrateFromDatabase(data);
            startLevel(frontier());
        }).catch(function (error) {
            console.error('[Batboot subtraction] database progress load failed:', error);
            setBubble('تعذر تحميل تقدمك المحفوظ من قاعدة البيانات.', 'retry');
            startLevel(frontier());
        });
    } else {
        setBubble('تعذر الاتصال بنظام حفظ التقدم. حدّث الصفحة وحاول مرة أخرى.', 'retry');
        startLevel(frontier());
    }
})();