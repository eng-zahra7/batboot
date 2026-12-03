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
    // لا نحذف جلسة ولي الأمر إذا لم يبقَ أطفال؛ فقد حذف آخر طفل ويحتاج
    // إلى إضافة طفل جديد دون إعادة تسجيل الدخول.
    unset($_SESSION['child_id']);
    $parentPk = pk_column($pdo, 'parents');
    $parentColumns = table_columns($pdo, 'parents');
    $needsAddChild = false;
    if (isset($parentColumns['has_had_child'])) {
        $history = $pdo->prepare(
            "SELECT has_had_child FROM parents WHERE `{$parentPk}` = :id LIMIT 1"
        );
        $history->execute([':id' => $parentId]);
        $needsAddChild = (int) $history->fetchColumn() === 1;
    }

    json_out([
        'ok'       => false,
        'message'  => $needsAddChild
            ? 'لا يوجد أطفال مرتبطون بهذا الحساب. أضف طفلًا للمتابعة.'
            : 'لا يوجد طفل مرتبط بهذا الحساب.',
        'redirect' => $needsAddChild ? 'add-child.html' : REG_PAGES['login'],
    ], 409);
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

// الكورسات المسجلة للطفل ونسبة إنجاز الأنشطة داخل كل كورس.
$courseCatalog = [
    'arabic-letters' => ['category' => 'arabic', 'subject' => 'arabic-letters', 'total' => 4],
    'arabic-words' => ['category' => 'arabic', 'subject' => 'arabic-words', 'total' => 4],
    'arabic-sentences' => ['category' => 'arabic', 'subject' => 'arabic-sentences', 'total' => 4],
    'english-letters' => ['category' => 'english', 'subject' => 'english-letters', 'total' => 4],
    'english-words' => ['category' => 'english', 'subject' => 'english-words', 'total' => 4],
    'english-sentences' => ['category' => 'english', 'subject' => 'english-sentences', 'total' => 4],
    'numbers' => ['category' => 'math', 'subject' => 'numbers', 'total' => 10],
    'addition' => ['category' => 'math', 'subject' => 'addition', 'total' => 15],
    'subtraction' => ['category' => 'math', 'subject' => 'subtraction', 'total' => 15],
];
$enrollStmt = $pdo->prepare(
    'SELECT lesson_code, enrolled_at FROM child_enrolled_lessons
     WHERE child_id = :child ORDER BY enrolled_at ASC, enrollment_id ASC'
);
$enrollStmt->execute([':child' => $childId]);
$enrolledRows = $enrollStmt->fetchAll();
$courseProgress = [
    'arabic' => ['enrolledCourses' => 0, 'completedUnits' => 0, 'totalUnits' => 0, 'percent' => 0],
    'english' => ['enrolledCourses' => 0, 'completedUnits' => 0, 'totalUnits' => 0, 'percent' => 0],
    'math' => ['enrolledCourses' => 0, 'completedUnits' => 0, 'totalUnits' => 0, 'percent' => 0],
];
$enrolledCourses = [];
foreach ($enrolledRows as $enrollment) {
    $code = (string)$enrollment['lesson_code'];
    if (!isset($courseCatalog[$code])) continue;
    $meta = $courseCatalog[$code];
    $subjectStats = $summary['bySubject'][$meta['subject']] ?? ['completedUnits' => 0];
    $completedUnits = min((int)$meta['total'], (int)$subjectStats['completedUnits']);
    $totalUnits = (int)$meta['total'];
    $percent = $totalUnits > 0 ? (int)round($completedUnits / $totalUnits * 100) : 0;
    $enrolledCourses[] = [
        'courseCode' => $code,
        'category' => $meta['category'],
        'completedUnits' => $completedUnits,
        'totalUnits' => $totalUnits,
        'percent' => $percent,
        'enrolledAt' => $enrollment['enrolled_at'],
    ];
    $courseProgress[$meta['category']]['enrolledCourses']++;
    $courseProgress[$meta['category']]['completedUnits'] += $completedUnits;
    $courseProgress[$meta['category']]['totalUnits'] += $totalUnits;
}
foreach ($courseProgress as &$courseSummary) {
    $courseSummary['percent'] = $courseSummary['totalUnits'] > 0
        ? (int)round($courseSummary['completedUnits'] / $courseSummary['totalUnits'] * 100)
        : 0;
}
unset($courseSummary);

$achievementStmt = $pdo->prepare(
    'SELECT a.achievement_code, a.title, a.description, a.icon, ca.earned_at
     FROM child_achievements ca
     INNER JOIN achievements a ON a.achievement_id = ca.achievement_id
     WHERE ca.child_id = :child
     ORDER BY ca.earned_at DESC, ca.child_achievement_id DESC'
);
$achievementStmt->execute([':child' => $childId]);
$earnedAchievements = $achievementStmt->fetchAll();

$parentPk = pk_column($pdo, 'parents');
$parentRelationStmt = $pdo->prepare("SELECT relationship FROM parents WHERE `{$parentPk}` = :parent LIMIT 1");
$parentRelationStmt->execute([':parent' => $parentId]);
$parentRelationship = (string)($parentRelationStmt->fetchColumn() ?: '');

json_out([
    'ok' => true,
    'parentRelationship' => $parentRelationship,
    'csrf' => csrf_token(),
    'child' => public_child($child),
    'children' => array_map('public_child', parent_children($pdo, $parentId)),
    'progress' => child_progress($pdo, $childId),
    'lessonProgress' => $lessonRows,
    'statistics' => $summary,
    'enrolledCourses' => $enrolledCourses,
    'courseProgress' => $courseProgress,
    'achievements' => $earnedAchievements,
]);
