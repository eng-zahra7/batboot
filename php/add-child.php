<?php
declare(strict_types=1);
require_once __DIR__ . '/auth.php';
start_registration_session();
no_cache_headers();
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
    $parentId = require_parent_json($pdo);
    json_out(['ok'=>true,'csrf'=>csrf_token()]);
}
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') { http_response_code(405); exit('Method Not Allowed'); }
verify_post_request();
$parentId = require_parent_json($pdo);
[$children, $errors] = validate_children(['children' => $_POST['children'] ?? null]);
if ($errors || !$children || count($children) !== 1) {
    json_out(['ok'=>false,'message'=>'تحقق من بيانات الطفل ثم حاول مرة أخرى.','errors'=>$errors],422);
}
try {
    $count=$pdo->prepare('SELECT COUNT(*) FROM children WHERE parent_id=:p');
    $count->execute([':p'=>$parentId]);
    if ((int)$count->fetchColumn() >= REG_MAX_CHILDREN) json_out(['ok'=>false,'message'=>'وصلت إلى الحد الأقصى لعدد الأطفال.'],422);
    $pdo->beginTransaction();
    $ins=$pdo->prepare('INSERT INTO children (parent_id,child_name,birth_date,gender,preferred_language) VALUES (:p,:n,:b,:g,:l)');
    $c=$children[0];
    $ins->execute([':p'=>$parentId,':n'=>$c['name'],':b'=>$c['birthdate'],':g'=>$c['gender'],':l'=>$c['language']]);
    $id=(int)$pdo->lastInsertId();
    $progress=$pdo->prepare('INSERT INTO child_progress (child_id,total_stars,current_level,completed_lessons,streak_days,last_activity_date) VALUES (:id,0,1,0,0,NULL)');
    $progress->execute([':id'=>$id]);
    if (isset(table_columns($pdo, 'parents')['has_had_child'])) {
        $mark=$pdo->prepare('UPDATE parents SET has_had_child=1 WHERE parent_id=:p');
        $mark->execute([':p'=>$parentId]);
    }
    $pdo->commit();
    $_SESSION['child_id']=$id;
    json_out(['ok'=>true,'message'=>'تمت إضافة الطفل بنجاح.','redirect'=>'main-page.html']);
} catch(Throwable $e) {
    if($pdo->inTransaction()) $pdo->rollBack();
    error_log('[batboot add-child] '.$e->getMessage());
    json_out(['ok'=>false,'message'=>'تعذرت إضافة الطفل. حاول مرة أخرى.'],500);
}
