<?php
declare(strict_types=1);
require_once __DIR__ . '/auth.php';
start_registration_session();
no_cache_headers();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET', 'POST'], true)) {
    json_out(['ok' => false, 'message' => 'طريقة الطلب غير مسموحة.'], 405);
}
$parentId = require_parent_json($pdo);
$child = current_child($pdo, $parentId);
if ($child === null) {
    json_out(['ok' => false, 'message' => 'لا يوجد طفل محدد.'], 404);
}
$childId = (int) $child['id'];

try {
    if ($method === 'POST') {
        verify_post_request();
        $total = filter_var($_POST['total_score'] ?? null, FILTER_VALIDATE_INT);
        if ($total === false || $total < 0 || $total > 9) {
            json_out(['ok' => false, 'message' => 'نتيجة الاختبار غير صحيحة.'], 422);
        }
        $stmt = $pdo->prepare(
            'INSERT INTO child_placement_tests (child_id, total_score, completed_at)
             VALUES (:child, :score, NOW())
             ON DUPLICATE KEY UPDATE total_score = VALUES(total_score), completed_at = NOW()'
        );
        $stmt->execute([':child' => $childId, ':score' => $total]);
    }
    $stmt = $pdo->prepare('SELECT total_score, completed_at FROM child_placement_tests WHERE child_id = :child LIMIT 1');
    $stmt->execute([':child' => $childId]);
    $record = $stmt->fetch(PDO::FETCH_ASSOC);
    json_out([
        'ok' => true,
        'completed' => $record !== false,
        'total_score' => $record !== false ? (int) $record['total_score'] : null,
        'csrf' => csrf_token(),
        'child_id' => $childId
    ]);
} catch (Throwable $e) {
    error_log('[batboot] placement status failed: ' . $e->getMessage());
    json_out(['ok' => false, 'message' => 'تعذّر حفظ حالة اختبار المستوى.'], 500);
}
