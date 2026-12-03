<?php
declare(strict_types=1);
require_once __DIR__ . '/auth.php';
start_registration_session();
no_cache_headers();
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') { http_response_code(405); exit('Method Not Allowed'); }
verify_post_request();
$parentId=require_parent_json($pdo);
try {
    $pdo->beginTransaction();
    $childrenStmt=$pdo->prepare('SELECT child_id FROM children WHERE parent_id=:p');
    $childrenStmt->execute([':p'=>$parentId]);
    $ids=array_map('intval',$childrenStmt->fetchAll(PDO::FETCH_COLUMN));
    foreach($ids as $id) {
        foreach(['child_lesson_progress','child_enrolled_lessons','child_achievements','child_progress'] as $table) {
            $q=$pdo->prepare("DELETE FROM `{$table}` WHERE child_id=:id");
            $q->execute([':id'=>$id]);
        }
    }
    $delChildren=$pdo->prepare('DELETE FROM children WHERE parent_id=:p');
    $delChildren->execute([':p'=>$parentId]);
    $pk=pk_column($pdo,'parents');
    $delParent=$pdo->prepare("DELETE FROM parents WHERE `{$pk}`=:p");
    $delParent->execute([':p'=>$parentId]);
    if($delParent->rowCount()!==1) throw new RuntimeException('Parent account delete failed');
    $pdo->commit();
    $_SESSION=[];
    if(ini_get('session.use_cookies')) {
        $c=session_get_cookie_params();
        setcookie(session_name(),'',time()-42000,$c['path'],$c['domain'],$c['secure'],$c['httponly']);
    }
    session_destroy();
    header('Location: ../login.html',true,303); exit;
} catch(Throwable $e) {
    if($pdo->inTransaction()) $pdo->rollBack();
    error_log('[batboot delete-parent] '.$e->getMessage());
    http_response_code(500); exit('تعذر حذف حساب ولي الأمر. لم يتم اعتماد الحذف.');
}
