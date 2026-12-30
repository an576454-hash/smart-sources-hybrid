export default `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Smart Sources Hybrid</title><style>
body{font-family:system-ui;margin:0;padding:16px;background:#f4f6f8;color:#111}
.card{background:#fff;border-radius:12px;padding:12px;margin:8px 0;overflow-wrap:anywhere}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.grid .card{margin:0}
input,select,textarea,button{font:inherit;font-size:16px;padding:10px;border-radius:8px;border:1px solid #ccc;margin:4px 0;box-sizing:border-box}
input,select,textarea{width:100%}button{background:#fff}
</style></head><body>
<h2>Smart Sources Hybrid</h2>
<div id="login" class="card"><input id="tok" type="password" placeholder="ADMIN_TOKEN"><button id="go">دخول</button></div>
<div id="msg" class="card" hidden></div>
<div id="app" hidden>
<div id="stats" class="grid"></div>
<h3>المصادر</h3><div id="sources"></div>
<div class="card"><b>إضافة مصدر</b>
<input id="n" placeholder="الاسم"><input id="u" placeholder="https://..." dir="ltr">
<select id="a"><option>rss</option><option>json</option><option>frankfurter</option><option>opentdb</option><option>thesportsdb</option></select>
<select id="c"><option>economy</option><option>sports</option><option>gulf</option><option>challenges</option></select>
<input id="m" type="number" value="360" placeholder="كل كم دقيقة"><input id="r" type="number" value="50" placeholder="الموثوقية 0-100">
<textarea id="cfg" dir="ltr" placeholder='JSON فقط: {"items":"data","title":"name"}'></textarea>
<button id="add">إضافة (متوقف)</button></div>
<h3>التطبيقات</h3><div id="apps"></div>
<h3>آخر التحديثات</h3><div id="runs"></div>
</div>
<script>
const $=id=>document.getElementById(id);
let token=sessionStorage.getItem('t')||'';
function show(t){$('msg').hidden=false;$('msg').textContent=t}
async function api(path,method,body){
  const r=await fetch('/admin/api/'+path,{method:method||'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const j=await r.json();if(!r.ok)throw new Error(j.error);return j;
}
function el(tag,text,parent,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;parent.appendChild(e);return e}
function btn(label,parent,fn){el('button',label,parent).onclick=async()=>{try{await fn()}catch(e){show(e.message)}}}
async function load(){
  const d=await api('overview');$('login').hidden=true;$('app').hidden=false;
  const names={sources:'إجمالي المصادر',active:'النشطة',disabled:'المتوقفة',failing:'فيها أخطاء',items:'المعلومات',conflicted:'متضاربة',avg_ms_24h:'متوسط الزمن ms',errors_24h:'أخطاء 24 ساعة'};
  $('stats').textContent='';for(const k in names)el('div',names[k]+': '+d.stats[k],$('stats'),'card');
  $('sources').textContent='';
  for(const s of d.sources){
    const c=el('div',undefined,$('sources'),'card');
    el('b',s.name,c);el('div',(s.enabled?'🟢 مفعل':'⚪ متوقف')+' | '+s.status+' | '+s.category+' | '+s.adapter+' | كل '+s.interval_minutes+' دقيقة | موثوقية '+s.reliability,c);
    el('div',s.url,c).dir='ltr';
    el('div','آخر نجاح: '+(s.last_success_at?new Date(s.last_success_at).toLocaleString('ar-EG'):'لا يوجد'),c);
    if(s.terms_note)el('small',s.terms_note,c);
    if(s.last_error)el('div','خطأ: '+s.last_error,c);
    el('div',undefined,c);
    btn('اختبار',c,async()=>{const r=await api('sources/'+s.id+'/test','POST');show(r.ok?'نجح الاتصال: '+r.count+' عنصر':'فشل: '+r.error)});
    btn('تحديث الآن',c,async()=>{const r=await api('sources/'+s.id+'/run','POST');show(r.ok?'تم حفظ '+r.items+' عنصر':'فشل: '+r.error);await load()});
    btn(s.enabled?'إيقاف':'تفعيل',c,async()=>{
      const body={enabled:!s.enabled};
      if(!s.enabled&&!s.terms_verified){if(!confirm('هل قرأت شروط المصدر وتأكدت أن استخدامك مسموح؟'))return;body.terms_verified=true}
      await api('sources/'+s.id,'PATCH',body);await load()});
    btn('حذف',c,async()=>{if(confirm('حذف المصدر وكل بياناته؟')){await api('sources/'+s.id,'DELETE');await load()}});
  }
  $('apps').textContent='';
  for(const a of d.apps){
    const c=el('div',undefined,$('apps'),'card');el('b',a.name+' ('+a.category+') '+(a.has_key?'✅':'بدون مفتاح'),c);el('div',undefined,c);
    btn('مفتاح جديد',c,async()=>{if(a.has_key&&!confirm('المفتاح القديم هيتلغي. متأكد؟'))return;const r=await api('apps/'+a.id+'/key','POST');prompt('انسخ المفتاح الآن، لن يظهر مرة أخرى',r.key);await load()});
  }
  $('runs').textContent='';
  for(const r of d.runs)el('div',(r.ok?'✅ ':'❌ ')+(r.sources?r.sources.name:'')+' | '+r.item_count+' | '+r.duration_ms+'ms | '+new Date(r.created_at).toLocaleString('ar-EG')+(r.error?' | '+r.error:''),$('runs'),'card');
}
$('go').onclick=async()=>{token=$('tok').value.trim();try{await load();sessionStorage.setItem('t',token);$('msg').hidden=true}catch(e){show(e.message)}};
$('add').onclick=async()=>{try{
  const config=$('cfg').value.trim()?JSON.parse($('cfg').value):{};
  await api('sources','POST',{name:$('n').value.trim(),url:$('u').value.trim(),adapter:$('a').value,category:$('c').value,interval_minutes:Number($('m').value),reliability:Number($('r').value),config});
  show('تمت الإضافة');await load()}catch(e){show(e.message)}};
if(token)load().catch(e=>show(e.message));
</script></body></html>`;
