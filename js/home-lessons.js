/* =========================================================
   بطبوط - دروس الطفل في الصفحة الرئيسية (JS/home-lessons.js)
   - "دروسي": الدروس المسجّلة مع زر متابعة وزر حذف (مع رسالة تأكيد).
   - "دروس يمكنك إضافتها": باقي الدروس مع زر "أضف هذا الدرس".
   - الحفظ في MySQL عبر php/enrollments.php (نفس ملف صفحة الاختبار).
   ========================================================= */

'use strict';

(function () {
    const LESSONS = JSON.parse(document.getElementById('lessons-data').textContent);
    const API = 'php/enrollments.php';
    const PLACEMENT_API = 'php/placement-status.php';

    const ui = {
        myList: document.getElementById('my-lessons'),
        myEmpty: document.getElementById('my-empty'),
        myCount: document.getElementById('my-count'),
        otherList: document.getElementById('other-lessons'),
        otherEmpty: document.getElementById('other-empty'),
        status: document.getElementById('lessons-status'),
        placementLink: document.getElementById('placement-test-link'),
        dialog: document.getElementById('remove-dialog'),
        dialogText: document.getElementById('remove-text')
    };

    const state = {
        csrf: '',
        enrolled: new Map(),   // lesson_code => source (placement | manual)
        busy: false
    };

    /* ---------- أدوات ---------- */
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function setStatus(text, isError) {
        ui.status.textContent = text || '';
        ui.status.classList.toggle('is-error', Boolean(isError));
    }

    // طلب إلى الخادم وقراءة JSON (مع رسالة واضحة إن لم يكن الرد JSON)
    async function request(options) {
        const response = await fetch(API, Object.assign({
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' }
        }, options || {}));
        const text = await response.text();
        let data;
        try {
            data = JSON.parse(text);
        } catch (e) {
            console.error('رد enrollments.php:', text);
            throw new Error('رد غير صالح من الخادم (' + response.status + ')');
        }
        if (data.csrf) state.csrf = data.csrf;
        if (response.status === 401) {
            window.location.replace(data.redirect || 'login.html');
            throw new Error('يجب تسجيل الدخول');
        }
        return { response, data };
    }

    function applyList(data) {
        state.enrolled = new Map((data.lessons || [])
            .filter((row) => LESSONS[row.lesson_code])
            .map((row) => [row.lesson_code, row.source]));
    }

    /* ---------- الرسم ---------- */

    // بطاقة درس واحدة: الأيقونة + الاسم + المادة + الأزرار
    function lessonCard(code, enrolled) {
        const lesson = LESSONS[code];
        const li = el('li', 'dash-card lesson-card lesson-' + lesson.subject);

        const icon = el('span', 'lesson-icon', lesson.icon);
        icon.setAttribute('aria-hidden', 'true');

        const info = el('div', 'lesson-info');
        info.append(el('h3', 'lesson-name', lesson.name), el('p', 'lesson-subject', lesson.subjectName));
        if (enrolled && state.enrolled.get(code) === 'placement') {
            info.append(el('span', 'lesson-tag', 'من نتيجة الاختبار'));
        }

        const actions = el('div', 'lesson-actions');
        if (enrolled) {
            const go = el('a', 'lesson-btn lesson-go', 'متابعة ←');
            go.href = lesson.link;
            go.setAttribute('aria-label', 'متابعة درس ' + lesson.name);

            const remove = el('button', 'lesson-btn lesson-remove', 'حذف');
            remove.type = 'button';
            remove.disabled = state.busy;
            remove.setAttribute('aria-label', 'حذف درس ' + lesson.name);
            remove.addEventListener('click', () => askRemove(code));
            actions.append(go, remove);
        } else {
            const add = el('button', 'lesson-btn lesson-add', '+ أضف هذا الدرس');
            add.type = 'button';
            add.disabled = state.busy;
            add.setAttribute('aria-label', 'إضافة درس ' + lesson.name);
            add.addEventListener('click', () => change('add', code));
            actions.append(add);
        }

        li.append(icon, info, actions);
        return li;
    }

    function render() {
        const mine = [...state.enrolled.keys()];
        const others = Object.keys(LESSONS).filter((code) => !state.enrolled.has(code));

        ui.myCount.textContent = String(mine.length);
        ui.myList.replaceChildren(...mine.map((code) => lessonCard(code, true)));
        ui.myEmpty.hidden = mine.length > 0;

        ui.otherList.replaceChildren(...others.map((code) => lessonCard(code, false)));
        ui.otherEmpty.hidden = others.length > 0;
    }

    /* ---------- الحذف مع رسالة تأكيد ---------- */
    function askRemove(code) {
        const name = LESSONS[code].name;
        ui.dialogText.textContent = 'هل تريد حذف درس «' + name + '» من دروسك؟ يمكنك إضافته مرة أخرى لاحقًا.';

        // المتصفحات القديمة التي لا تدعم <dialog>: نستخدم confirm العادية
        if (typeof ui.dialog.showModal !== 'function') {
            if (window.confirm(ui.dialogText.textContent)) change('remove', code);
            return;
        }
        ui.dialog.returnValue = '';
        ui.dialog.onclose = () => {
            if (ui.dialog.returnValue === 'yes') change('remove', code);
        };
        ui.dialog.showModal();
    }

    /* ---------- الإضافة والحذف ---------- */
    async function send(action, code) {
        const body = new FormData();
        body.append('action', action);
        body.append('lesson_code', code);
        body.append('source', 'manual');
        body.append('csrf_token', state.csrf);
        return request({ method: 'POST', body });
    }

    async function change(action, code) {
        if (state.busy) return;
        const name = LESSONS[code].name;
        state.busy = true;
        render();
        try {
            let { response, data } = await send(action, code);
            // رمز CSRF انتهى: الخادم أرسل رمزًا جديدًا فنعيد المحاولة مرة واحدة
            if (response.status === 403 && data.csrf) {
                ({ response, data } = await send(action, code));
            }
            if (!response.ok || !data.ok) throw new Error(data.message || 'تعذّر الحفظ');
            applyList(data);
            setStatus(action === 'add' ? 'أُضيف درس ' + name + ' إلى دروسك ✓' : 'حُذف درس ' + name + ' من دروسك.');
        } catch (error) {
            setStatus(error.message || 'تعذّر الحفظ، حاول مرة أخرى.', true);
        } finally {
            state.busy = false;
            render();
        }
    }

    /* ---------- اختبار تحديد المستوى: يظهر فقط إذا لم يكتمل لهذا الطفل ---------- */
    async function loadPlacementStatus() {
        if (!ui.placementLink) return;
        try {
            const response = await fetch(PLACEMENT_API, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
            const data = await response.json();
            if (response.status === 401) return;
            ui.placementLink.hidden = !(response.ok && data.ok && !data.completed);
        } catch (error) {
            console.warn('تعذّر التحقق من حالة اختبار المستوى:', error);
            ui.placementLink.hidden = true;
        }
    }

    /* ---------- التحميل ---------- */
    async function load() {
        try {
            const { response, data } = await request();
            if (!response.ok || !data.ok) throw new Error(data.message || 'تعذّر تحميل الدروس');
            applyList(data);
        } catch (error) {
            setStatus(error.message || 'تعذّر تحميل الدروس.', true);
        }
        render();
    }

    load();
    loadPlacementStatus();
})();
