<?php
/**
 * بطبوط - بيانات الطفل الحالي لصفحات الملف الشخصي والرئيسية وتعديل الملف
 * ----------------------------------------------------------------
 * GET فقط. بدون جلسة صالحة => 401 + redirect إلى login.html.
 * يُرجع: الطفل الحالي (بعد التحقق من ملكيته)، قائمة أطفال ولي الأمر
 * (للتبديل بينهم)، وتقدم الطفل من child_progress. لا يُنشئ أي بيانات.
 */

declare(strict_types=1);

require_once __DIR__ . '/auth.php';

start_registration_session();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    json_out(['ok' => false, 'message' => 'طريقة الطلب غير مسموحة.'], 405);
}

$parentId = require_parent_json($pdo);
$child = current_child($pdo, $parentId);

if ($child === null) {
    // لا يوجد ملف طفل مرتبط بالحساب: إنهاء الجلسة وإرجاع المستخدم لتسجيل الدخول.
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'],
            $params['secure'], $params['httponly']);
    }
    session_destroy();
    json_out([
        'ok'       => false,
        'message'  => 'الحساب غير موجود أو لا يوجد طفل مرتبط به. سجّل الدخول مرة أخرى.',
        'redirect' => REG_PAGES['login'],
    ], 401);
}

$childId = (int)$child['id'];
$lessonStmt = $pdo->prepare(
    'SELECT subject_code, lesson_code, unit_key, correct_answers, attempts, stars_earned, is_completed, completed_at
     FROM child_lesson_progress WHERE child_id = :child ORDER BY completed_at ASC, lesson_progress_id ASC'
);
$lessonStmt->execute([':child' => $childId]);
$lessonRows = $lessonStmt->fetchAll();
$summary = [
    'totalStars' => 0, 'completedUnits' => 0, 'correctAnswers' => 0, 'attempts' => 0,
    'bySubject' => [],
    'learnedNumbers' => 0,
    'learnedArabicLetters' => 0,
    'learnedEnglishLetters' => 0
];
$learnedItems = [
    'numbers' => [],
    'arabic-letters' => [],
    'english-letters' => []
];
foreach ($lessonRows as $r) {
    $subjectCode = (string)$r['subject_code'];
    $summary['totalStars'] += (int)$r['stars_earned'];
    if ((int)$r['is_completed'] === 1) {
        $summary['completedUnits']++;
        if (isset($learnedItems[$subjectCode])) {
            // unit_key يتكرر بين المستويات (question-1 مثلًا)، لذلك نميّز
            // النشاط باستخدام lesson_code + unit_key حتى لا تندمج حروف مستويات مختلفة.
            $uniqueUnit = (string)$r['lesson_code'] . "\x1F" . (string)$r['unit_key'];
            $learnedItems[$subjectCode][$uniqueUnit] = true;
        }
    }
    $summary['correctAnswers'] += (int)$r['correct_answers'];
    $summary['attempts'] += (int)$r['attempts'];
    if (!isset($summary['bySubject'][$subjectCode])) {
        $summary['bySubject'][$subjectCode] = ['stars' => 0, 'completedUnits' => 0, 'correctAnswers' => 0, 'attempts' => 0];
    }
    $summary['bySubject'][$subjectCode]['stars'] += (int)$r['stars_earned'];
    if ((int)$r['is_completed'] === 1) $summary['bySubject'][$subjectCode]['completedUnits']++;
    $summary['bySubject'][$subjectCode]['correctAnswers'] += (int)$r['correct_answers'];
    $summary['bySubject'][$subjectCode]['attempts'] += (int)$r['attempts'];
}
// احتساب العناصر المكتملة والفريدة من قاعدة البيانات مباشرة.
// الأرقام فريدة داخل مقرر الأرقام، أما الحروف فتُميّز بالمستوى لأن
// unit_key مثل question-1 يتكرر في أكثر من مستوى.
$learnedStmt = $pdo->prepare("SELECT
    COUNT(DISTINCT CASE WHEN subject_code = 'numbers'
        THEN unit_key END) AS learned_numbers,
    COUNT(DISTINCT CASE WHEN subject_code = 'arabic-letters'
        THEN CONCAT(lesson_code, CHAR(31), unit_key) END) AS learned_arabic_letters,
    COUNT(DISTINCT CASE WHEN subject_code = 'english-letters'
        THEN CONCAT(lesson_code, CHAR(31), unit_key) END) AS learned_english_letters
    FROM child_lesson_progress
    WHERE child_id = :child AND is_completed = 1");
$learnedStmt->execute([':child' => $childId]);
$learnedCounts = $learnedStmt->fetch() ?: [];
$summary['learnedNumbers'] = (int)($learnedCounts['learned_numbers'] ?? 0);
$summary['learnedArabicLetters'] = (int)($learnedCounts['learned_arabic_letters'] ?? 0);
$summary['learnedEnglishLetters'] = (int)($learnedCounts['learned_english_letters'] ?? 0);

$achievementStmt = $pdo->prepare(
    'SELECT a.achievement_code, a.title, a.description, a.icon, ca.earned_at
     FROM child_achievements ca
     INNER JOIN achievements a ON a.achievement_id = ca.achievement_id
     WHERE ca.child_id = :child
     ORDER BY ca.earned_at DESC, ca.child_achievement_id DESC'
);
$achievementStmt->execute([':child' => $childId]);
$earnedAchievements = $achievementStmt->fetchAll();

json_out([
    'ok' => true,
    'csrf' => csrf_token(),
    'child' => public_child($child),
    'children' => array_map('public_child', parent_children($pdo, $parentId)),
    'progress' => child_progress($pdo, $childId),
    'lessonProgress' => $lessonRows,
    'statistics' => $summary,
    'achievements' => $earnedAchievements,
]);
