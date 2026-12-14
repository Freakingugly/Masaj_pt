const tg=window.Telegram&&Telegram.WebApp,API="https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api";
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const say=m=>tg&&tg.initData?tg.showAlert(m):alert(m);
const hap=t=>tg&&tg.HapticFeedback&&tg.HapticFeedback.selectionChanged();
const fd=d=>d.split('-').reverse().join('.');
const money=p=>Math.round(p)+' грн';
const ST={pending:'Очікує підтвердження',confirmed:'Підтверджено',rejected:'Відхилено',cancelled:'Скасовано'};
const S={tab:'book',step:1,mode:'spec',spec:null,svc:null,off:0,days:[],date:null,slots:[],slot:null,f:{name:'',phone:'+380',comment:''},ct:'req'};

async function api(path,body){
  const r=await fetch(API+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':tg?tg.initData:''},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||('Помилка '+r.status));
  return j;
}
const run=f=>f().catch(e=>say(e.message)).finally(render);

function mask(v){const d=v.replace(/\D/g,'').replace(/^380|^0/,'').slice(0,9);let r='+380';
  if(d)r+=' ('+d.slice(0,2);if(d.length>2)r+=') '+d.slice(2,5);if(d.length>5)r+='-'+d.slice(5,7);if(d.length>7)r+='-'+d.slice(7,9);return r}
const phoneOk=v=>v.replace(/\D/g,'').length===12;

// ---------- booking ----------
const okSpec=p=>!S.svc||p.service_ids.includes(S.svc.id);
const okSvc=s=>!S.spec||S.spec.service_ids.includes(s.id);
function viewStep1(){
  const c=S.cat;
  const specs='<h3>Спеціаліст</h3>'+c.specialists.map(p=>`<div class="card ${S.spec?.id==p.id?'on':''} ${okSpec(p)?'':'dis'}" data-a="spec" data-id="${p.id}">${p.photo_url?`<img src="${esc(p.photo_url)}" alt="">`:`<div class="av">${esc(p.display_name[0])}</div>`}<div><b>${esc(p.display_name)}</b><small>${p.experience_years?'Досвід '+p.experience_years+' р. ':''}${esc(p.bio||'')}</small><div class="tags">${p.service_ids.map(id=>`<i>${esc(c.services.find(s=>s.id==id)?.title||'')}</i>`).join('')}</div></div></div>`).join('');
  const svcs='<h3>Вид масажу</h3>'+c.services.map(s=>`<div class="card ${S.svc?.id==s.id?'on':''} ${okSvc(s)?'':'dis'}" data-a="svc" data-id="${s.id}"><div><b>${esc(s.title)}</b><small>${esc(s.description||'')}</small><small>${s.duration_minutes} хв · ${money(s.price)}</small></div></div>`).join('');
  return `<div class="seg"><button class="${S.mode=='spec'?'on':''}" data-a="mode" data-v="spec">Обрати спеціаліста</button><button class="${S.mode=='svc'?'on':''}" data-a="mode" data-v="svc">Обрати масаж</button></div>`+(S.mode=='spec'?specs+svcs:svcs+specs);
}
function viewStep2(){
  const n=new Date(),m=new Date(n.getFullYear(),n.getMonth()+S.off,1),y=m.getFullYear(),mo=m.getMonth();
  const lead=(m.getDay()+6)%7,len=new Date(y,mo+1,0).getDate();
  let cells='';for(let i=0;i<lead;i++)cells+='<i></i>';
  for(let d=1;d<=len;d++){const k=`${y}-${String(mo+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    cells+=`<button class="d ${S.date==k?'on':''}" data-a="date" data-v="${k}" ${S.days.includes(k)?'':'disabled'}>${d}</button>`}
  const title=m.toLocaleDateString('uk-UA',{month:'long',year:'numeric'});
  return `<div class="card col"><b>${esc(S.spec.display_name)}</b><small>${esc(S.svc.title)} · ${S.svc.duration_minutes} хв</small></div>
  <div class="cal"><button data-a="month" data-v="0" ${S.off?'':'disabled'}>‹</button><b>${title}</b><button data-a="month" data-v="1" ${S.off?'disabled':''}>›</button></div>
  <div class="grid">${['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(d=>`<b>${d}</b>`).join('')}${cells}</div>
  <h3>Вільний час</h3>`+(S.date?(S.slots.length?`<div class="slots">${S.slots.map(t=>`<button class="s ${S.slot==t?'on':''}" data-a="slot" data-v="${t}">${t}</button>`).join('')}</div>`:'<div class="empty">На цю дату немає вільних годин</div>'):'<div class="empty">Оберіть дату в календарі</div>');
}
function viewStep3(){
  return `<div class="card col"><b>${esc(S.svc.title)} · ${money(S.svc.price)}</b><small>Майстер: ${esc(S.spec.display_name)}</small><small>${fd(S.date)} о ${S.slot}, ${S.svc.duration_minutes} хв</small></div>
  <label>ПІБ</label><input id="fn" value="${esc(S.f.name)}" autocomplete="name">
  <label>Телефон</label><input id="fp" value="${esc(S.f.phone)}" inputmode="tel">
  <label>Побажання / протипоказання (необов’язково)</label><textarea id="fc" rows="3" maxlength="500">${esc(S.f.comment)}</textarea>`;
}
async function loadDays(){
  const n=new Date(),m=new Date(n.getFullYear(),n.getMonth()+S.off,1),k=`${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}`;
  S.days=(await api(`/days?specialist_id=${S.spec.id}&service_id=${S.svc.id}&month=${k}`)).available;
}
async function submit(){
  tg.MainButton.showProgress();
  try{
    await Promise.race([new Promise(r=>tg.requestWriteAccess?tg.requestWriteAccess(()=>r()):r()),new Promise(r=>setTimeout(r,4000))]);
    await api('/appointments',{specialist_id:S.spec.id,service_id:S.svc.id,date:S.date,start_time:S.slot,full_name:S.f.name,phone:S.f.phone,comment:S.f.comment});
    tg.HapticFeedback.notificationOccurred('success');
    Object.assign(S,{step:1,spec:null,svc:null,date:null,slot:null,days:[],slots:[],tab:'mine',mine:null});
    say('Заявку надіслано майстру. Ми повідомимо, щойно її підтвердять.');
    loadMine();
  }catch(e){tg.HapticFeedback.notificationOccurred('error');say(e.message)}
  finally{tg.MainButton.hideProgress();render()}
}
function main(){
  if(S.step==1)return run(async()=>{S.step=2;S.off=0;S.date=null;S.slot=null;S.slots=[];await loadDays()});
  if(S.step==2)return run(async()=>{S.step=3});
  if(!S.f.name.trim()||S.f.name.trim().length<2)return say('Вкажіть ПІБ');
  if(!phoneOk(S.f.phone))return say('Вкажіть номер телефону повністю: +380 XX XXX-XX-XX');
  submit();
}

// ---------- my appointments ----------
function loadMine(){return run(async()=>{S.mine=(await api('/appointments/mine')).appointments})}
function viewMine(){
  if(!S.mine)return '<div class="empty">Завантаження…</div>';
  if(!S.mine.length)return '<div class="empty">У вас ще немає записів.<br>Оберіть майстра на вкладці «Запис».</div>';
  return '<h3>Мої записи</h3>'+S.mine.map(a=>`<div class="card col"><div class="top"><b>${esc(a.service_title)}</b><span class="st ${a.status}">${ST[a.status]}</span></div><small>${esc(a.specialist_name)} · ${fd(a.date)} о ${a.start_time}</small>${a.rejection_reason?`<small>Причина: ${esc(a.rejection_reason)}</small>`:''}${a.can_cancel?`<button class="btn g" data-a="cancel" data-id="${a.id}">Скасувати запис</button>`:''}</div>`).join('');
}

// ---------- staff cabinet ----------
const isStaff=()=>S.me&&S.me.user.role!=='patient';
const spId=()=>S.me.user.role==='specialist'?'':`${S.tsp}`;
function loadCab(){return run(async()=>{
  if(S.ct==='req')S.reqs=(await api('/staff/appointments')).appointments;
  else{if(S.me.user.role!=='specialist')S.tsp=S.tsp||S.cat.specialists[0]?.id;S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''))}
})}
function viewCab(){
  const tabs=`<div class="seg"><button class="${S.ct=='req'?'on':''}" data-a="ct" data-v="req">Заявки</button><button class="${S.ct=='sch'?'on':''}" data-a="ct" data-v="sch">Графік</button></div>`;
  if(S.ct==='req'){
    if(!S.reqs)return tabs+'<div class="empty">Завантаження…</div>';
    if(!S.reqs.length)return tabs+'<div class="empty">Немає майбутніх записів</div>';
    return tabs+S.reqs.map(a=>`<div class="card col"><div class="top"><b>${fd(a.date)} · ${a.start_time}–${a.end_time}</b><span class="st ${a.status}">${ST[a.status]}</span></div><div>${esc(a.patient_full_name)} · <a href="tel:${esc(a.patient_phone)}" style="color:var(--ac)">${esc(a.patient_phone)}</a></div><small>${esc(a.service_title)} · ${esc(a.specialist_name)}</small>${a.comment?`<small>«${esc(a.comment)}»</small>`:''}${a.status=='pending'?`<div class="row"><button class="btn" data-a="ok" data-id="${a.id}">Підтвердити</button><button class="btn r" data-a="no" data-id="${a.id}">Відхилити</button></div>`:''}</div>`).join('');
  }
  if(!S.sch)return tabs+'<div class="empty">Завантаження…</div>';
  const w={};S.sch.weekly.forEach(d=>w[d.day_of_week]=d);
  const names=['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
  const sel=S.me.user.role==='specialist'?'':`<label>Спеціаліст</label><select data-a="tsp">${S.cat.specialists.map(p=>`<option value="${p.id}" ${p.id==S.tsp?'selected':''}>${esc(p.display_name)}</option>`).join('')}</select>`;
  return tabs+sel+'<h3>Тижневий графік</h3>'+[1,2,3,4,5,6,0].map(d=>{const x=w[d]||{start_time:'09:00',end_time:'18:00',is_working:false};
    return `<div class="wd"><b>${names[d]}</b><input type="time" id="a${d}" value="${x.start_time.slice(0,5)}"><input type="time" id="b${d}" value="${x.end_time.slice(0,5)}"><input type="checkbox" id="w${d}" ${x.is_working?'checked':''}></div>`}).join('')+
    `<button class="btn" data-a="save">Зберегти графік</button><h3>Вихідні та відпустки</h3><div class="row"><input type="date" id="od" min="${new Date().toISOString().slice(0,10)}"><button class="btn g" data-a="off" style="margin:4px 0 12px">Вихідний</button></div>`+
    S.sch.overrides.map(o=>`<div class="card top"><span>${fd(o.override_date)} — ${o.is_day_off?'вихідний':o.custom_start.slice(0,5)+'–'+o.custom_end.slice(0,5)}</span><button class="chip" data-a="deloff" data-v="${o.override_date}">✕</button></div>`).join('');
}
function rejectModal(id){
  const m=document.createElement('div');m.className='mod';
  m.innerHTML=`<div class="box"><b>Причина відмови</b><input id="rr" placeholder="Необов’язково" maxlength="300"><div class="row">${['Зайнятий час','Потрібне перенесення'].map(t=>`<button class="chip">${t}</button>`).join('')}</div><button class="btn r" id="go">Відхилити заявку</button><button class="btn g" id="x">Назад</button></div>`;
  document.body.append(m);
  m.querySelectorAll('.chip').forEach(b=>b.onclick=()=>m.querySelector('#rr').value=b.textContent);
  m.querySelector('#x').onclick=()=>m.remove();
  m.querySelector('#go').onclick=()=>{const reason=m.querySelector('#rr').value;m.remove();run(async()=>{await api('/staff/decide',{id,decision:'reject',reason});S.reqs=(await api('/staff/appointments')).appointments})};
}

// ---------- shell ----------
function render(){
  if(!tg||!tg.initData){$('#app').innerHTML='<div class="empty">Відкрийте застосунок через Telegram-бота.</div>';$('#nav').innerHTML='';return}
  if(!S.cat||!S.me){$('#app').innerHTML='<div class="empty">Завантаження…</div>';return}
  const keep=document.activeElement&&document.activeElement.id;
  const hero=S.tab=='book'&&S.step==1?'<div class="hero"><h1>Запис на масаж</h1><p>Оберіть майстра, послугу й зручний час за три кроки</p></div>':'';
  const prog=S.tab=='book'?`<div class="prog">${[1,2,3].map(i=>`<i class="${i<=S.step?'on':''}"></i>`).join('')}</div>`:'';
  $('#app').innerHTML=hero+prog+(S.tab=='book'?[viewStep1,viewStep2,viewStep3][S.step-1]():S.tab=='mine'?viewMine():viewCab());
  if(S.tab!='book')$('#app').style.paddingTop='16px';else $('#app').style.paddingTop='';
  $('#nav').innerHTML=[['book','Запис'],['mine','Мої записи'],...(isStaff()?[['cab','Кабінет']]:[])].map(([k,t])=>`<button class="${S.tab==k?'on':''}" data-a="tab" data-v="${k}">${t}</button>`).join('');
  if(keep){const e=document.getElementById(keep);e&&e.focus()}
  const mb=tg.MainButton,bk=tg.BackButton;
  if(S.tab=='book'){
    const ready=S.step==1?S.spec&&S.svc:S.step==2?S.slot:true;
    mb.setText(['Обрати дату і час','Далі','Підтвердити запис'][S.step-1]);mb.show();ready?mb.enable():mb.disable();
    mb.color=ready?'#2D6A4F':'#9aa7a0';mb.setParams({color:ready?'#2D6A4F':'#9aa7a0',text_color:'#ffffff'});
    S.step>1?bk.show():bk.hide();
  }else{mb.hide();bk.hide()}
}
function act(a,d,el){
  hap();
  if(a=='tab'){S.tab=d.v;S.step=S.tab=='book'?S.step:S.step;if(S.tab=='mine')loadMine();else if(S.tab=='cab')loadCab();else render()}
  else if(a=='mode'){S.mode=d.v;render()}
  else if(a=='spec'){const p=S.cat.specialists.find(x=>x.id==d.id);
    if(!okSpec(p)){const names=S.cat.specialists.filter(okSpec).map(x=>x.display_name).join(', ');return say('Цей спеціаліст не проводить обраний вид масажу. Доступні майстри: '+names)}
    S.spec=S.spec?.id==p.id?null:p;render()}
  else if(a=='svc'){const s=S.cat.services.find(x=>x.id==d.id);
    if(!okSvc(s))return say('Цей майстер не проводить такий масаж. Оберіть позначені послуги.');
    S.svc=S.svc?.id==s.id?null:s;render()}
  else if(a=='month'){S.off=+d.v;S.date=null;S.slot=null;S.slots=[];run(loadDays)}
  else if(a=='date')run(async()=>{S.date=d.v;S.slot=null;S.slots=(await api(`/slots?specialist_id=${S.spec.id}&service_id=${S.svc.id}&date=${d.v}`)).slots});
  else if(a=='slot'){S.slot=d.v;render()}
  else if(a=='cancel')tg.showConfirm('Скасувати цей запис?',ok=>ok&&run(async()=>{await api('/appointments/cancel',{id:d.id});S.mine=(await api('/appointments/mine')).appointments}));
  else if(a=='ct'){S.ct=d.v;S.reqs=null;S.sch=null;loadCab()}
  else if(a=='ok')run(async()=>{await api('/staff/decide',{id:d.id,decision:'confirm'});S.reqs=(await api('/staff/appointments')).appointments});
  else if(a=='no')rejectModal(d.id);
  else if(a=='save')run(async()=>{const weekly=[0,1,2,3,4,5,6].map(i=>({day_of_week:i,start_time:$('#a'+i).value,end_time:$('#b'+i).value,is_working:$('#w'+i).checked}));
    await api('/staff/schedule',{specialist_id:spId()||undefined,weekly});say('Графік збережено')});
  else if(a=='off')run(async()=>{const v=$('#od').value;if(!v)throw new Error('Оберіть дату');
    const r=await api('/staff/override',{specialist_id:spId()||undefined,date:v,is_day_off:true});
    S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));
    if(r.existing_active_appointments)say(`Увага: на цю дату вже є активних записів: ${r.existing_active_appointments}. Їх потрібно обробити вручну.`)});
  else if(a=='deloff')run(async()=>{await api('/staff/override/delete',{specialist_id:spId()||undefined,date:d.v});S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''))});
}
document.addEventListener('click',e=>{const t=e.target.closest('[data-a]');if(t&&t.tagName!=='SELECT')act(t.dataset.a,t.dataset,t)});
document.addEventListener('change',e=>{if(e.target.dataset.a=='tsp'){S.tsp=e.target.value;S.sch=null;loadCab()}});
document.addEventListener('input',e=>{
  if(e.target.id=='fn')S.f.name=e.target.value;
  if(e.target.id=='fc')S.f.comment=e.target.value;
  if(e.target.id=='fp'){S.f.phone=mask(e.target.value);e.target.value=S.f.phone}
});

(async function init(){
  if(!tg||!tg.initData)return render();
  tg.ready();tg.expand();
  tg.MainButton.onClick(main);
  tg.BackButton.onClick(()=>{if(S.step>1){S.step--;render()}});
  try{
    const [me,cat]=await Promise.all([api('/me'),api('/catalog')]);
    S.me=me;S.cat=cat;S.f.name=me.user.full_name||'';if(me.user.phone)S.f.phone=mask(me.user.phone);
  }catch(e){$('#app').innerHTML=`<div class="empty">${esc(e.message)}</div>`;return}
  render();
})();
