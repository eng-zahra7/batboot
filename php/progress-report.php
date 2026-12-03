<?php
/**
 * بطبوط - تقرير تقدم الطفل لولي الأمر.
 * يفتح تقريرًا قابلًا للطباعة والحفظ بصيغة PDF من نافذة الطباعة في المتصفح.
 * لا يسمح بالتقرير إلا إذا كانت صلة القرابة المسجلة guardian.
 */
declare(strict_types=1);

require_once __DIR__ . '/auth.php';
start_registration_session();

$parentId = session_parent_id();
if ($parentId === null) {
    header('Location: ../login.html');
    exit;
}

$parentPk = pk_column($pdo, 'parents');
$parentStmt = $pdo->prepare("SELECT relationship, full_name FROM parents WHERE `{$parentPk}` = :id LIMIT 1");
$parentStmt->execute([':id' => $parentId]);
$parent = $parentStmt->fetch();

if (!$parent || (string)$parent['relationship'] !== 'guardian') {
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>غير مسموح</title><body><h2>هذه الخدمة متاحة لحساب ولي الأمر فقط.</h2><a href="../profile.html">العودة إلى الملف الشخصي</a></body></html>';
    exit;
}

$child = current_child($pdo, $parentId);
if (!$child) {
    http_response_code(404);
    exit('لا يوجد طفل مرتبط بهذا الحساب.');
}
$childId = (int)$child['id'];
$reportChild = public_child($child);

$progress = child_progress($pdo, $childId);
$lessonsStmt = $pdo->prepare(
    'SELECT subject_code, lesson_code, unit_key, correct_answers, attempts, stars_earned, is_completed, completed_at
     FROM child_lesson_progress WHERE child_id = :child ORDER BY completed_at ASC'
);
$lessonsStmt->execute([':child' => $childId]);
$lessonRows = $lessonsStmt->fetchAll();

$catalog = [
    'arabic-letters' => ['name' => 'الحروف العربية', 'subject' => 'arabic-letters', 'total' => 4],
    'arabic-words' => ['name' => 'الكلمات العربية', 'subject' => 'arabic-words', 'total' => 4],
    'arabic-sentences' => ['name' => 'الجمل العربية', 'subject' => 'arabic-sentences', 'total' => 4],
    'english-letters' => ['name' => 'الحروف الإنجليزية', 'subject' => 'english-letters', 'total' => 4],
    'english-words' => ['name' => 'الكلمات الإنجليزية', 'subject' => 'english-words', 'total' => 4],
    'english-sentences' => ['name' => 'الجمل الإنجليزية', 'subject' => 'english-sentences', 'total' => 4],
    'numbers' => ['name' => 'الأرقام', 'subject' => 'numbers', 'total' => 10],
    'addition' => ['name' => 'الجمع', 'subject' => 'addition', 'total' => 15],
    'subtraction' => ['name' => 'الطرح', 'subject' => 'subtraction', 'total' => 15],
];
$enrollStmt = $pdo->prepare(
    'SELECT lesson_code, enrolled_at FROM child_enrolled_lessons
     WHERE child_id = :child ORDER BY enrolled_at ASC, enrollment_id ASC'
);
$enrollStmt->execute([':child' => $childId]);
$enrolledRows = $enrollStmt->fetchAll();

$completedBySubject = [];
$correctBySubject = [];
$attemptsBySubject = [];
foreach ($lessonRows as $row) {
    $subject = (string)$row['subject_code'];
    $completedBySubject[$subject] = ($completedBySubject[$subject] ?? 0) + ((int)$row['is_completed'] === 1 ? 1 : 0);
    $correctBySubject[$subject] = ($correctBySubject[$subject] ?? 0) + (int)$row['correct_answers'];
    $attemptsBySubject[$subject] = ($attemptsBySubject[$subject] ?? 0) + (int)$row['attempts'];
}
$achStmt = $pdo->prepare(
    'SELECT a.title, a.description, ca.earned_at
     FROM child_achievements ca JOIN achievements a ON a.achievement_id = ca.achievement_id
     WHERE ca.child_id = :child ORDER BY ca.earned_at DESC'
);
$achStmt->execute([':child' => $childId]);
$achievements = $achStmt->fetchAll();

function h($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
function date_label($value): string {
    if (!$value) return '—';
    try { return (new DateTime((string)$value))->format('Y-m-d'); }
    catch (Throwable $e) { return '—'; }
}

$today = date('Y-m-d');
?>
<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>تقرير تقدم <?= h($reportChild['name']) ?> - بطبوط</title>
<style>
@page { size: A4; margin: 16mm; }
* { box-sizing: border-box; }
body { margin:0; background:#f4f8fc; color:#1d315f; font-family:Tahoma,Arial,sans-serif; line-height:1.7; }
.toolbar { max-width:900px; margin:20px auto 12px; display:flex; gap:10px; justify-content:flex-start; }
button,a { border:0; border-radius:10px; padding:10px 18px; background:#2388e8; color:white; text-decoration:none; font:inherit; cursor:pointer; }
a { background:#71819c; }
.report { max-width:900px; margin:0 auto 30px; background:white; padding:34px; border-radius:18px; box-shadow:0 4px 20px #17365d14; }
header { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #e4f1ff; padding-bottom:18px; margin-bottom:22px; }
h1 { margin:0; color:#e99a00; font-size:28px; }
h2 { margin:24px 0 10px; font-size:19px; }
.muted { color:#71819c; font-size:13px; }
.stats { display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin:18px 0; }
.stat { border:1px solid #e3edf8; border-radius:12px; padding:14px; text-align:center; background:#fbfdff; }
.stat strong { display:block; font-size:24px; color:#2388e8; }
table { width:100%; border-collapse:collapse; margin-top:10px; font-size:13px; }
th,td { border:1px solid #dce7f3; padding:9px 10px; text-align:right; }
th { background:#edf6ff; }
.empty { color:#71819c; padding:12px; border:1px dashed #c9d9e9; border-radius:10px; }
@media print {
 body { background:white; }
 .toolbar { display:none !important; }
 .report { max-width:none; margin:0; padding:0; border-radius:0; box-shadow:none; }
 tr { break-inside:avoid; }
}
@media(max-width:650px) { .report{padding:18px}.stats{grid-template-columns:repeat(2,1fr)} }
</style>
</head>
<body>
<div class="toolbar">
<button type="button" onclick="window.print()">تحميل / حفظ PDF</button>
<a href="../profile.html">العودة للملف الشخصي</a>
</div>
<main class="report">
<header>
  <div><h1>بطبوط</h1><div class="muted">تقرير تقدم الطفل التعليمي</div></div>
  <div class="muted">تاريخ التقرير: <?= h($today) ?></div>
</header>
<h2>معلومات الطفل</h2>
<table>
<tr><th>اسم الطفل</th><td><?= h($reportChild['name']) ?></td><th>تاريخ الميلاد</th><td><?= h(date_label($reportChild['birthDate'] ?? '')) ?></td></tr>
<tr><th>ولي الأمر</th><td><?= h($parent['full_name'] ?? '') ?></td><th>اللغة المفضلة</th><td><?= h(($reportChild['language'] ?? '') === 'en' ? 'الإنجليزية' : 'العربية') ?></td></tr>
</table>
<h2>ملخص التقدم</h2>
<div class="stats">
 <div class="stat"><strong><?= (int)$progress['totalStars'] ?></strong>إجمالي النجوم</div>
 <div class="stat"><strong><?= (int)$progress['completedLessons'] ?></strong>الأنشطة المكتملة</div>
 <div class="stat"><strong><?= (int)$progress['currentLevel'] ?></strong>المستوى الحالي</div>
 <div class="stat"><strong><?= (int)$progress['totalPoints'] ?></strong>النقاط</div>
</div>
<h2>الكورسات المسجلة والتقدم</h2>
<?php if (!$enrolledRows): ?>
<p class="empty">لا توجد كورسات مسجلة حتى الآن.</p>
<?php else: ?>
<table>
<thead><tr><th>الكورس</th><th>الأنشطة المكتملة</th><th>إجمالي الأنشطة</th><th>نسبة الإنجاز</th><th>تاريخ التسجيل</th></tr></thead>
<tbody>
<?php foreach ($enrolledRows as $enrollment):
 $code=(string)$enrollment['lesson_code']; if (!isset($catalog[$code])) continue;
 $meta=$catalog[$code]; $done=min($meta['total'],(int)($completedBySubject[$meta['subject']]??0));
 $percent=$meta['total']>0?(int)round($done/$meta['total']*100):0;
?>
<tr><td><?= h($meta['name']) ?></td><td><?= $done ?></td><td><?= (int)$meta['total'] ?></td><td><?= $percent ?>%</td><td><?= h(date_label($enrollment['enrolled_at'])) ?></td></tr>
<?php endforeach; ?>
</tbody></table>
<?php endif; ?>
<h2>الإنجازات المكتسبة</h2>
<?php if (!$achievements): ?>
<p class="empty">لم يحصل الطفل على إنجازات حتى الآن.</p>
<?php else: ?>
<table><thead><tr><th>الإنجاز</th><th>الوصف</th><th>تاريخ الحصول</th></tr></thead><tbody>
<?php foreach ($achievements as $achievement): ?>
<tr><td><?= h($achievement['title']) ?></td><td><?= h($achievement['description']) ?></td><td><?= h(date_label($achievement['earned_at'])) ?></td></tr>
<?php endforeach; ?>
</tbody></table>
<?php endif; ?>
<h2>ملخص الأنشطة حسب المادة</h2>
<table><thead><tr><th>المادة</th><th>أنشطة مكتملة</th><th>إجابات صحيحة</th><th>المحاولات</th></tr></thead><tbody>
<?php foreach (['arabic-letters'=>'الحروف العربية','arabic-words'=>'الكلمات العربية','arabic-sentences'=>'الجمل العربية','english-letters'=>'الحروف الإنجليزية','english-words'=>'الكلمات الإنجليزية','english-sentences'=>'الجمل الإنجليزية','numbers'=>'الأرقام','addition'=>'الجمع','subtraction'=>'الطرح'] as $code=>$name): ?>
<tr><td><?= h($name) ?></td><td><?= (int)($completedBySubject[$code]??0) ?></td><td><?= (int)($correctBySubject[$code]??0) ?></td><td><?= (int)($attemptsBySubject[$code]??0) ?></td></tr>
<?php endforeach; ?>
</tbody></table>
<p class="muted">تم إنشاء هذا التقرير من بيانات تقدم الطفل المسجلة في قاعدة بيانات بطبوط.</p>
</main>
</body>
</html>
