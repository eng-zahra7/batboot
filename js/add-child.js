(function(){
'use strict';
var form=document.getElementById('add_child_form'), msg=document.getElementById('add_child_message'), token=document.getElementById('add_child_csrf');
fetch('php/add-child.php',{credentials:'same-origin',cache:'no-store',headers:{'Accept':'application/json','X-Requested-With':'fetch'}})
.then(function(r){return r.json().then(function(d){if(!r.ok)throw d;return d;});})
.then(function(d){token.value=d.csrf||'';})
.catch(function(){msg.hidden=false;msg.textContent='انتهت الجلسة أو تعذر الاتصال. سجّل الدخول مرة أخرى.';});
form.addEventListener('submit',function(e){
e.preventDefault();var b=form.querySelector('[type=submit]');b.disabled=true;
fetch('php/add-child.php',{method:'POST',body:new FormData(form),credentials:'same-origin',cache:'no-store',headers:{'Accept':'application/json','X-Requested-With':'fetch'}})
.then(function(r){return r.json().then(function(d){if(!r.ok)throw d;return d;});})
.then(function(d){msg.hidden=false;msg.textContent=d.message||'تمت الإضافة';window.location.href=d.redirect||'main-page.html';})
.catch(function(e){msg.hidden=false;msg.textContent=e.message||'تعذرت إضافة الطفل. حاول مرة أخرى.';b.disabled=false;});
});
})();