<?php
/**
 * بطبوط - الدروس المسجّلة للطفل الحالي
 * ----------------------------------------------------------------
 * GET  => قائمة الدروس المسجّلة للطفل.
 * POST => action=add | remove مع lesson_code (و csrf_token).
 * الطفل يؤخذ من الجلسة بعد التحقق من أنه يتبع ولي الأمر (current_child)،
 * لذلك لا يستطيع أحد تعديل دروس طفل غيره بإرسال رقم مختلف.
 */

declare(strict_types=1);

require_once __DIR__ . '/auth.php';

start_registration_session();
no_cache_headers();

// الدروس المسموحة فقط (نفس رموز save-progress.php)
const ENROLL_LESSONS = [
    'arabic-letters', 'arabic-words', 'arabic-sentences',
    'english-letters', 'english-words', 'english-sentences',
    'numbers', 'addition', 'subtraction',
];
const ENROLL_SOURCES = ['placement', 'manual'];

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'POST') {
    json_out(['ok' => false, 'message' => 'طريقة الطلب غير مسموحة.'], 405);
}

$parentId = require_parent_json($pdo);
$child = current_child($pdo, $parentId);
if ($child === null) {
    json_out(['ok' => false, 'message' => 'لا يوجد طفل محدد.'], 404);
}
$childId = (int) $child['id'];

// نص الخطأ: التفاصيل تظهر فقط على جهاز التطوير (localhost) لتسهيل الإصلاح
function db_error_text(Throwable $e): string
{
    $host = strtolower(explode(':', $_SERVER['HTTP_HOST'] ?? '')[0]);
    $local = in_array($host, ['localhost', '127.0.0.1'], true) || str_ends_with($host, '.local');
    return $local ? $e->getMessage() : 'حاول مرة أخرى بعد قليل.';
}

// قائمة دروس الطفل مرتبة حسب وقت الإضافة
function enrolled_lessons(PDO $pdo, int $childId): array
{
    $stmt = $pdo->prepare(
        'SELECT lesson_code, source, enrolled_at
         FROM child_enrolled_lessons
         WHERE child_id = :child
         ORDER BY enrolled_at ASC, enrollment_id ASC'
    );
    $stmt->execute([':child' => $childId]);
    return $stmt->fetchAll();
}

if ($method === 'POST') {
    verify_post_request();

    $action = reg_text($_POST['action'] ?? '');
    $lesson = reg_text($_POST['lesson_code'] ?? '');
    $source = reg_text($_POST['source'] ?? 'manual');

    if (!in_array($action, ['add', 'remove'], true) || !in_array($lesson, ENROLL_LESSONS, true)) {
        json_out(['ok' => false, 'message' => 'الدرس المطلوب غير صحيح.'], 422);
    }
    if (!in_array($source, ENROLL_SOURCES, true)) {
        $source = 'manual';
    }

    try {
        if ($action === 'add') {
            // نتحقق أولًا: إن كان الدرس مسجّلًا لا نضيفه مرة ثانية
            $check = $pdo->prepare(
                'SELECT 1 FROM child_enrolled_lessons WHERE child_id = :child AND lesson_code = :lesson LIMIT 1'
            );
            $check->execute([':child' => $childId, ':lesson' => $lesson]);
            if ($check->fetchColumn() === false) {
                $stmt = $pdo->prepare(
                    'INSERT INTO child_enrolled_lessons (child_id, lesson_code, source)
                     VALUES (:child, :lesson, :source)'
                );
                $stmt->execute([':child' => $childId, ':lesson' => $lesson, ':source' => $source]);
            }
        } else {
            $stmt = $pdo->prepare(
                'DELETE FROM child_enrolled_lessons WHERE child_id = :child AND lesson_code = :lesson'
            );
            $stmt->execute([':child' => $childId, ':lesson' => $lesson]);
        }
    } catch (Throwable $e) {
        error_log('[batboot] enrollment failed: ' . $e->getMessage());
        json_out(['ok' => false, 'message' => 'تعذّر حفظ التغيير: ' . db_error_text($e)], 500);
    }
}

try {
    $lessons = enrolled_lessons($pdo, $childId);
} catch (Throwable $e) {
    error_log('[batboot] enrollment list failed: ' . $e->getMessage());
    json_out(['ok' => false, 'message' => 'تعذّر قراءة جدول الدروس المسجلة: ' . db_error_text($e)], 500);
}

json_out([
    'ok'      => true,
    'csrf'    => csrf_token(),
    'child'   => ['id' => $childId, 'name' => (string) $child['child_name']],
    'lessons' => $lessons,
]);
