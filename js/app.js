const tg=window.Telegram&&Telegram.WebApp,API="https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api";
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const say=m=>tg&&tg.initData?tg.showAlert(m):alert(m);
const hap=t=>tg&&tg.HapticFeedback&&tg.HapticFeedback.selectionChanged();
const fd=d=>d.split('-').reverse().join('.');
const money=p=>Math.round(p)+' грн';
const ST={pending:'Очікує підтвердження',confirmed:'Підтверджено',completed:'Завершено',no_show:'Не з’явився',rejected:'Відхилено',cancelled:'Скасовано'};
const S={tab:'book',step:1,mode:'spec',spec:null,svc:null,off:0,days:[],date:null,slots:[],slot:null,f:{name:'',phone:'+380',comment:''},ct:'req',profile:null,publicReviews:[],reviewPage:1,reviewPages:1,reviewTotal:0,supportTickets:[],adminSupport:[],supportFilter:'all',minePage:10,mineFilter:'planned',staffPage:10,staffFilter:'planned',mineHideHistory:false};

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


async function discoverNearbySettlements(){
 const region=$('#loc-region')?.value.trim(),district=$('#loc-district')?.value.trim(),settlement=$('#loc-settlement')?.value.trim(),radius=Number($('#loc-radius')?.value||0),status=$('#geo-discover-status'),area=$('#loc-additional');
 if(!region||!settlement)throw new Error('Спочатку вкажи область і основний населений пункт.');
 if(!radius)throw new Error('Обери радіус виїзду від 10 до 100 км.');
 if(status)status.textContent='Шукаємо координати населеного пункту…';
 const query=encodeURIComponent([settlement,district,region,'Україна'].filter(Boolean).join(', '));
 const geo=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q='+query,{headers:{'Accept':'application/json'}});
 if(!geo.ok)throw new Error('Сервіс пошуку адрес тимчасово недоступний. Спробуй пізніше.');
 const places=await geo.json(),origin=places[0];
 if(!origin||origin.address?.country_code!=='ua')throw new Error('Не вдалося точно визначити населений пункт в Україні. Перевір назву й область.');
 if(status)status.textContent='Знайшли координати. Шукаємо населені пункти в радіусі '+radius+' км…';
 const meters=radius*1000,lat=Number(origin.lat),lon=Number(origin.lon);
 const overpass='[out:json][timeout:25];(nwr(around:'+meters+','+lat+','+lon+')["place"~"city|town|village|hamlet|isolated_dwelling"];);out center tags;';
 const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
 let data=null,lastError=null;
 for(const endpoint of endpoints){try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:'data='+encodeURIComponent(overpass)});if(!response.ok)throw new Error('HTTP '+response.status);data=await response.json();break}catch(err){lastError=err}}
 if(!data)throw new Error('Не вдалося отримати список населених пунктів. '+(lastError?.message||''));
 const found=new Map();
 for(const item of data.elements||[]){const tags=item.tags||{},name=tags['name:uk']||tags.name;if(!name)continue;const p=item.center||item;if(!Number.isFinite(Number(p.lat))||!Number.isFinite(Number(p.lon)))continue;const key=name.trim().toLocaleLowerCase('uk-UA');if(key===settlement.toLocaleLowerCase('uk-UA'))continue;const addr=tags['addr:district']||tags['is_in:county']||district||'';found.set(key,[name,addr,region,'виїзд'].join(' | '))}
 const lines=[...found.values()].sort((a,b)=>a.localeCompare(b,'uk'));
 if(!lines.length)throw new Error('У цьому радіусі не знайдено населених пунктів. Можеш додати їх вручну.');
 const existing=(area.value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),seen=new Set(existing.map(x=>x.split('|')[0].trim().toLocaleLowerCase('uk-UA'))),added=lines.filter(x=>!seen.has(x.split('|')[0].trim().toLocaleLowerCase('uk-UA')));
 area.value=[...existing,...added].join('\n');
 if(status)status.textContent='Знайдено '+lines.length+' населених пунктів; додано нових: '+added.length+'. Перевір список перед збереженням.';
}

function normPlace(v){return String(v||'').trim().toLocaleLowerCase('uk-UA').replace(/\s+/g,' ')}
function specialistPlaces(p){const cfg=p.location_settings||{},rows=[],base=cfg.base||{};if(base.settlement&&(base.studio!==false||base.visit===true))rows.push({region:base.region||'',district:base.district||'',settlement:base.settlement,mode:base.studio&&base.visit?'both':base.visit?'visit':'studio'});(Array.isArray(cfg.additional)?cfg.additional:[]).forEach(x=>{if(x.settlement)rows.push({...x,mode:['studio','both'].includes(x.mode)?x.mode:'visit'})});const excluded=new Set((Array.isArray(cfg.travel?.exclude)?cfg.travel.exclude:[]).map(normPlace));return rows.filter(x=>!excluded.has(normPlace(x.settlement)))}
function placeKey(x){return [normPlace(x.region),normPlace(x.district),normPlace(x.settlement)].join('|')}
function allAvailablePlaces(){const map=new Map();(S.cat?.specialists||[]).forEach(p=>specialistPlaces(p).forEach(x=>{const k=placeKey(x);if(!map.has(k))map.set(k,x)}));return [...map.values()].sort((a,b)=>a.region.localeCompare(b.region,'uk')||a.settlement.localeCompare(b.settlement,'uk'))}

// ---------- booking ----------
const okSpec=p=>!S.svc||p.service_ids.includes(S.svc.id);
const okSvc=s=>!S.spec||S.spec.service_ids.includes(s.id);
function viewStep1(){
  const c=S.cat, places=allAvailablePlaces(), selectedPlace=places.find(x=>placeKey(x)===S.locationFilter);
  const visibleSpecialists=c.specialists.filter(p=>!selectedPlace||specialistPlaces(p).some(x=>placeKey(x)===S.locationFilter));
  const cards=visibleSpecialists.map((p,i)=>{
    const docs=(p.credentials||[]).filter(Boolean);const docsMedia=p.credentials_media||[];
    const offered=(p.service_options||[]).filter(s=>s.is_active!==false);
    const massageList=offered.length?'<div class="specialist-massages"><div class="specialist-massages-label">МАСАЖІ, ЯКІ ПРОВОДИТЬ</div><div class="specialist-massage-tags">'+offered.map(s=>'<span class="specialist-massage-tag">'+esc(s.title)+'</span>').join('')+'</div></div>':'';
    return '<article class="specialist-slide" data-a="spec" data-id="'+p.id+'"><div class="specialist-portrait">'+(p.photo_url?'<img class="specialist-photo" src="'+esc(p.photo_url)+'" alt="'+esc(p.display_name)+'">':'<div class="specialist-placeholder">'+esc((p.display_name||'М').slice(0,1))+'</div>')+'</div><div class="specialist-details"><div class="specialist-kicker">СПЕЦІАЛІСТ '+String(i+1).padStart(2,'0')+'</div><h2>'+esc(p.display_name)+'</h2>'+(p.rating_count?'<div class="specialist-rating">★ '+Number(p.rating_average).toFixed(1)+' <small>· '+p.rating_count+' оцінок</small></div>':'<div class="specialist-rating muted">Ще немає оцінок</div>')+(p.review_preview||[]).map(r=>'<div class="review-preview"><span>'+'★'.repeat(r.rating)+'</span><small>'+esc(r.comment)+'</small></div>').join('')+(p.experience_years!==null&&p.experience_years!==undefined?'<p class="specialist-experience">Досвід '+p.experience_years+' років</p>':'')+(p.bio?'<p class="specialist-bio">'+esc(p.bio)+'</p>':'')+(specialistPlaces(p).length?'<div class="specialist-location-summary"><span>МІСЦЯ НАДАННЯ ПОСЛУГ</span>'+specialistPlaces(p).map(x=>'<small>📍 '+esc(x.settlement)+' · '+(x.mode==='studio'?'Кабінет':x.mode==='visit'?'Виїзд':'Кабінет і виїзд')+'</small>').join('')+(p.location_settings?.travel?.enabled&&p.location_settings.travel.radius_km?'<small>🚗 Орієнтовний радіус виїзду: '+p.location_settings.travel.radius_km+' км</small>':'')+'</div>':'')+massageList+(docs.length?'<div class="credential-list">'+docs.map(x=>'<span class="credential">'+esc(x)+'</span>').join('')+'</div>':'')+(docsMedia.length?'<div class="credential-media-list">'+docsMedia.map(x=>'<a class="credential-media" href="'+esc(x.url)+'" target="_blank" rel="noopener">'+(x.mime_type==='application/pdf'?'📄':'🏅')+' '+esc(x.name||'Документ')+'</a>').join('')+'</div>':'')+'<div class="specialist-bottom"><span>Переглянути послуги</span><span class="specialist-arrow">→</span></div></div></article>';
  }).join('');
  return '<section class="booking-intro"><span class="eyebrow">MASSAGE · REESTR</span><h1>Наші спеціалісти</h1><p>Оберіть населений пункт, щоб побачити майстрів, які там приймають або готові приїхати.</p></section>'+(places.length?'<section class="location-filter card col"><label for="booking-location">Де потрібен масаж?</label><select id="booking-location"><option value="">Усі доступні населені пункти</option>'+places.map(x=>'<option value="'+esc(placeKey(x))+'" '+(S.locationFilter===placeKey(x)?'selected':'')+'>'+esc(x.settlement)+' · '+esc(x.region)+'</option>').join('')+'</select><small>Показуємо лише населені пункти, де є доступні спеціалісти.</small></section>':'')+'<div class="specialist-carousel-wrap"><div class="specialist-carousel" id="specialist-carousel">'+(cards||'<div class="empty">'+(selectedPlace?'У цьому населеному пункті поки немає доступних спеціалістів.':'Наразі немає доступних спеціалістів.')+'</div>')+'</div></div><div class="carousel-hint"><span>Гортайте, щоб переглянути майстрів</span><span class="carousel-controls"><button data-a="spec-scroll" data-v="-1" aria-label="Попередній спеціаліст">‹</button><button data-a="spec-scroll" data-v="1" aria-label="Наступний спеціаліст">›</button></span></div>'+viewPublicReviews();
}
function viewPublicReviews(){
  const rows=S.publicReviews||[];
  const cards=rows.map(r=>'<article class="public-review-card"><div class="public-review-top"><b>'+esc(r.author||'Клієнт')+'</b><time>'+new Date(r.created_at).toLocaleDateString('uk-UA')+'</time></div><div class="public-review-rating">'+('★'.repeat(r.rating))+'<span>'+('☆'.repeat(5-r.rating))+'</span></div><div class="public-review-specialist">Спеціаліст: <b>'+esc(r.specialist_name||'Спеціаліст')+'</b></div><p>'+esc(r.comment||'Без текстового коментаря')+'</p></article>').join('');
  const pages=S.reviewPages||1;
  return '<section class="public-reviews"><div class="public-reviews-head"><div><span class="eyebrow">ВРАЖЕННЯ КЛІЄНТІВ</span><h2>Відгуки</h2></div><small>'+Number(S.reviewTotal||0)+' відгуків</small></div>'+(cards||'<div class="empty">Відгуків поки немає. Будьте першим, хто поділиться враженнями!</div>')+(pages>1?'<div class="reviews-pagination"><button class="btn g" data-a="reviews-page" data-v="-1" '+(S.reviewPage<=1?'disabled':'')+'>← Назад</button><span>Сторінка '+S.reviewPage+' з '+pages+'</span><button class="btn g" data-a="reviews-page" data-v="1" '+(S.reviewPage>=pages?'disabled':'')+'>Далі →</button></div>':'')+'</section>';
}
async function loadPublicReviews(page=1){
  const result=await api('/reviews?page='+page);
  S.publicReviews=result.reviews||[];S.reviewPage=result.page||1;S.reviewPages=result.pages||1;S.reviewTotal=result.total||0;
}
function viewStep2(){
  const services=S.spec?.service_options||[];
  return '<div class="booking-step-head"><span class="eyebrow">КРОК 2 З 4</span><h1>Оберіть масаж</h1><p>Послуги спеціаліста '+esc(S.spec.display_name)+'</p></div><div class="selected-specialist-mini">'+(S.spec.photo_url?'<img src="'+esc(S.spec.photo_url)+'" alt="">':'<span class="mini-avatar">'+esc(S.spec.display_name.slice(0,1))+'</span>')+'<b>'+esc(S.spec.display_name)+'</b><button data-a="back-spec">Змінити</button></div>'+services.map(s=>'<article class="service-choice '+(S.svc?.id===s.id?'selected':'')+'" data-a="svc" data-id="'+s.id+'"><div class="service-choice-mark">'+(S.svc?.id===s.id?'✓':'＋')+'</div><div class="service-choice-copy"><b>'+esc(s.title)+'</b>'+(s.description?'<p>'+esc(s.description)+'</p>':'')+'<small>'+s.duration_minutes+' хвилин</small>'+(Number(s.equipment_fee||0)>0?'<small class="service-equipment-note">＋ '+esc(s.equipment_fee_title||"Індивідуальний інвентар")+' — '+money(s.equipment_fee)+' одноразово при першому візиті</small>':'')+'</div><strong>'+money(s.price)+'</strong></article>').join('')+(services.length?'':'<div class="empty">Для цього спеціаліста поки не додано послуг.</div>');
}
function viewStep3(){
  const n=new Date(),m=new Date(n.getFullYear(),n.getMonth()+S.off,1),y=m.getFullYear(),mo=m.getMonth();
  const lead=(m.getDay()+6)%7,len=new Date(y,mo+1,0).getDate();
  let cells='';for(let i=0;i<lead;i++)cells+='<span class="calendar-empty"></span>';
  for(let d=1;d<=len;d++){
    const k=y+'-'+String(mo+1).padStart(2,'0')+'-'+String(d).padStart(2,'0'),available=S.days.includes(k);
    const now=new Date(),today=k===now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    cells+='<button class="calendar-day '+(S.date===k?'selected':'')+' '+(available?'available':'unavailable')+' '+(today?'today':'')+'" data-a="date" data-v="'+k+'" '+(available?'':'disabled')+'><span>'+d+'</span>'+(available?'<i></i>':'')+'</button>';
  }
  const title=m.toLocaleDateString('uk-UA',{month:'long',year:'numeric'});
  return '<div class="booking-step-head"><span class="eyebrow">КРОК 3 З 4</span><h1>Оберіть дату та час</h1><p>Заплануйте візит до '+esc(S.spec.display_name)+'</p></div><div class="calendar-summary"><div><small>ОБРАНА ПОСЛУГА</small><b>'+esc(S.svc.title)+'</b><span>'+S.svc.duration_minutes+' хв · '+money(S.svc.price)+'</span>'+(Number(S.svc.equipment_fee||0)>0?'<small class="service-equipment-note">'+esc(S.svc.equipment_fee_title||"Індивідуальний інвентар")+' — '+money(S.svc.equipment_fee)+' (одноразово для нового пацієнта)</small>':'')+'</div><button data-a="back-service">Змінити</button></div><section class="calendar-panel"><div class="calendar-toolbar"><button class="calendar-nav" data-a="month" data-v="-1" '+(S.off<=0?'disabled':'')+' aria-label="Попередній місяць">‹</button><div><b>'+title+'</b><small>Доступні дні позначені крапкою</small></div><button class="calendar-nav" data-a="month" data-v="1" aria-label="Наступний місяць" '+(S.off>=2?'disabled':'')+'>›</button></div><div class="calendar-weekdays">'+['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(d=>'<span>'+d+'</span>').join('')+'</div><div class="calendar-days">'+cells+'</div></section><section class="time-section"><div class="section-head"><div><h3>Вільний час</h3><small>'+(S.date?fd(S.date):'Спочатку оберіть доступну дату')+'</small></div>'+(S.date?'<span class="selected-date-pill">'+new Date(S.date+'T12:00:00').toLocaleDateString('uk-UA',{day:'numeric',month:'short'})+'</span>':'')+'</div>'+(S.date?(S.slots.length?'<div class="slots">'+S.slots.map(t=>'<button class="time-slot '+(S.slot===t?'selected':'')+'" data-a="slot" data-v="'+t+'"><span>'+t+'</span><i>'+(S.slot===t?'✓':'')+'</i></button>').join('')+'</div>':'<div class="calendar-empty-state">На цю дату вільного часу немає. Спробуйте інший день.</div>'):'<div class="calendar-empty-state">Оберіть день із позначкою доступності.</div>')+'</section>';
}
function viewStep4(){
  return `<div class="booking-step-head"><span class="eyebrow">КРОК 4 З 4</span><h1>Ваші контакти</h1><p>Залишилось підтвердити заявку</p></div><div class="card col"><b>${esc(S.svc.title)} · ${money(S.svc.price)}</b><small>Майстер: ${esc(S.spec.display_name)}</small><small>${fd(S.date)} о ${S.slot}, ${S.svc.duration_minutes} хв</small>${Number(S.svc.equipment_fee||0)>0?`<small>${esc(S.svc.equipment_fee_title||"Індивідуальний інвентар")}: ${money(S.svc.equipment_fee)} — одноразово при першому візиті</small>`:""}</div>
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
  if(S.step===1)return;
  if(S.step===2)return run(async()=>{if(!S.svc)return say('Оберіть вид масажу');S.step=3;S.off=0;S.date=null;S.slot=null;S.slots=[];await loadDays()});
  if(S.step===3)return run(async()=>{if(!S.date||!S.slot)return say('Оберіть дату та час');S.step=4});
  if(!S.f.name.trim()||S.f.name.trim().length<2)return say('Вкажіть ПІБ');
  if(!phoneOk(S.f.phone))return say('Вкажіть номер телефону повністю: +380 XX XXX-XX-XX');
  submit();
}

// ---------- my appointments ----------
function chatMessagesHtml(){
  if(!S.chatData)return '<div class="empty">Завантаження чату…</div>';
  if(!S.chatData.messages.length)return '<div class="chat-empty">Почніть розмову. Можна уточнити деталі запису ще до його підтвердження.</div>';
  return S.chatData.messages.map(m=>'<div class="chat-line '+(m.mine?'mine':'theirs')+'"><div class="chat-bubble">'+esc(m.body)+'</div><small>'+esc(m.mine?'Ви':m.sender_name)+' · '+new Date(m.created_at).toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'})+'</small></div>').join('');
}
function viewChat(){
  if(!S.chatData)return '<div class="chat-head"><button class="chip" data-a="chat-close">← Назад</button><b>Чат запису</b></div><div class="empty">Завантаження чату…</div>';
  const a=S.chatData.appointment;
  return '<section class="chat-shell"><header class="chat-head"><button class="chip" data-a="chat-close">← Назад</button><div><b>'+(a.is_patient?'Чат зі спеціалістом':'Чат із пацієнтом')+'</b><small>'+esc(a.is_patient?a.specialist_name:a.patient_name)+'</small></div><span class="st '+a.status+'">'+(ST[a.status]||a.status)+'</span></header>'+(a.status==='rejected'&&!a.chat_closed_at?'<button class="btn r chat-delete-top" data-a="chat-delete-rejected" data-id="'+a.id+'">🗑 Видалити чат зараз</button>':'')+'<div class="chat-context"><b>'+esc(a.service_title||'Запис на масаж')+'</b><small>'+fd(a.date)+' · '+a.start_time+'</small>'+(a.chat_closed_at?'<div class="chat-closed-notice">🔒 Чат закрито. Історія буде автоматично видалена через 3 дні після закриття.</div>':'<small>Можна листуватися ще до підтвердження заявки.</small>')+'</div><div class="chat-messages" id="chat-messages">'+chatMessagesHtml()+'</div>'+(a.chat_closed_at?'<small class="chat-footnote">Чат доступний лише для перегляду до автоматичного видалення повідомлень.</small>':'<form class="chat-compose" id="chat-form"><textarea id="chat-input" rows="1" maxlength="2000" placeholder="Напишіть повідомлення…">'+esc(S.chatDraft)+'</textarea><button class="chat-send" type="submit" aria-label="Надіслати">➤</button></form><small class="chat-footnote">Повідомлення зберігаються в історії цього запису.</small>')+(a.is_specialist&&a.status==='completed'&&a.has_review&&!a.chat_closed_at?'<button class="btn r" data-a="chat-close-for-all" data-id="'+a.id+'">🔒 Завершити чат і запланувати видалення через 3 дні</button>':'')+'</section>';
}
async function openChat(id){
  stopChatPolling();S.chatId=id;S.chatData=null;S.chatDraft='';
  S.chatData=await api('/chat?appointment_id='+encodeURIComponent(id));
  render();startChatPolling();
}
function stopChatPolling(){if(chatPollTimer){clearInterval(chatPollTimer);chatPollTimer=null}}
function startChatPolling(){
  stopChatPolling();
  chatPollTimer=setInterval(async()=>{
    if(!S.chatId)return;
    try{
      const fresh=await api('/chat?appointment_id='+encodeURIComponent(S.chatId));
      if(!S.chatData||fresh.messages.length!==S.chatData.messages.length||fresh.messages.at(-1)?.id!==S.chatData.messages.at(-1)?.id){
        S.chatData=fresh;
        const box=$('#chat-messages'),nearBottom=box?box.scrollHeight-box.scrollTop-box.clientHeight<90:true;
        if(box){box.innerHTML=chatMessagesHtml();if(nearBottom)box.scrollTop=box.scrollHeight}
      }
    }catch(e){console.warn('chat refresh',e)}
  },4000);
}

function loadMine(){return run(async()=>{S.mine=(await api('/appointments/mine')).appointments})}
function rescheduleControls(a){
  const r=a.reschedule_request;
  if(r?.status==='pending'){
    const proposal=`<div class="reschedule-request"><b>Запит на перенесення</b><small>Нова дата й час: ${fd(r.proposed_date)} о ${r.proposed_start_time}</small>`;
    if(r.is_recipient)return proposal+`<div class="row"><button class="btn" data-a="reschedule-respond" data-id="${a.id}" data-v="accept">Погодити</button><button class="btn r" data-a="reschedule-respond" data-id="${a.id}" data-v="reject">Відхилити</button></div></div>`;
    return proposal+`<small>Очікуємо відповідь іншої сторони. Поточний запис не змінено.</small></div>`;
  }
  if(!['pending','confirmed'].includes(a.status))return '';
  const role=S.me?.user?.role;
  const startsAt=new Date(`${a.date}T${String(a.start_time).slice(0,5)}:00`);
  const patientHasTime=Number.isFinite(startsAt.getTime())&&(startsAt.getTime()-Date.now())>120*60*1000;
  const staffCanPropose=role==='specialist'||(['admin','moderator'].includes(role)&&a.can_request_reschedule===true);
  const patientCanPropose=role==='patient'&&patientHasTime;
  const allowed=staffCanPropose||patientCanPropose||a.can_request_reschedule===true;
  const notice=r?.status==='accepted'?'<small class="hint">Останню пропозицію щодо перенесення погоджено.</small>':r?.status==='rejected'?'<small class="hint">Попередню пропозицію щодо перенесення відхилено. Можна надіслати нову.</small>':'';
  if(allowed)return notice+`<button class="btn g" data-a="reschedule-propose" data-id="${a.id}">Запропонувати перенесення</button>`;
  return notice+'<small class="hint">Пацієнт може запропонувати перенесення лише тоді, коли до початку запису залишається більше ніж 2 години. За 2 години до початку та пізніше перенесення пацієнтом заборонене. Спеціаліст може запропонувати перенесення в будь-який час.</small>';
}
function openRescheduleRequestModal(id){
  const a=[...(S.mine||[]),...(S.reqs||[]),...(S.staffCalendar||[]),...(S.adminApps||[])].find(x=>x.id===id);
  if(!a)return say('Не вдалося знайти запис. Оновіть список.');
  const minDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv'}).format(new Date());
  const modal=document.createElement('div');modal.className='mod';
  modal.innerHTML=`<div class="box"><b>Запропонувати перенесення</b><p class="hint">Поточний запис: ${fd(a.date)} о ${a.start_time}. Він залишиться без змін, поки інша сторона не погодить новий час.</p><label>Нова дата</label><input id="rs-date" type="date" min="${minDate}"><label>Доступний час</label><select id="rs-time" disabled><option value="">Спочатку оберіть дату</option></select><button class="btn" id="rs-send" disabled>Надіслати запит</button><button class="btn g" id="rs-cancel">Скасувати</button></div>`;
  document.body.append(modal);
  const date=modal.querySelector('#rs-date'),time=modal.querySelector('#rs-time'),send=modal.querySelector('#rs-send');
  modal.querySelector('#rs-cancel').onclick=()=>modal.remove();
  date.onchange=()=>{time.disabled=true;send.disabled=true;time.innerHTML='<option value="">Завантаження вільного часу…</option>';run(async()=>{
    const result=await api('/appointments/reschedule-slots?appointment_id='+encodeURIComponent(id)+'&date='+encodeURIComponent(date.value));
    time.innerHTML=result.slots.length?'<option value="">Оберіть час</option>'+result.slots.map(s=>'<option value="'+esc(s)+'">'+esc(s)+'</option>').join(''):'<option value="">На цю дату немає вільного часу</option>';
    time.disabled=!result.slots.length;
  })};
  time.onchange=()=>{send.disabled=!time.value};
  send.onclick=()=>{if(!date.value||!time.value)return;send.disabled=true;run(async()=>{
    await api('/appointments/reschedule-request',{id,date:date.value,start_time:time.value});
    modal.remove();
    if(S.tab==='mine')S.mine=(await api('/appointments/mine')).appointments;
    else {S.reqs=await fetchStaffAppointments();if(S.ct==='cal')S.staffCalendar=S.reqs;}
    render();say('Запит на перенесення надіслано. Запис зміниться після згоди іншої сторони.');
  })};
}
function viewMine(){
  if(!S.mine)return '<div class="empty">Завантаження…</div>';
  const isTransferred=a=>a.reschedule_request?.status==='accepted'||a.reschedule_status==='accepted'||a.was_rescheduled===true;
  const filtered=S.mine.filter(a=>{
    if(S.mineFilter==='planned')return ['pending','confirmed'].includes(a.status);
    if(S.mineFilter==='completed')return a.status==='completed'||a.status==='no_show';
    if(S.mineFilter==='rejected')return a.status==='rejected';
    if(S.mineFilter==='cancelled')return a.status==='cancelled';
    if(S.mineFilter==='transferred')return isTransferred(a);
    return true;
  });
  const visible=filtered.slice(0,S.minePage||10);
  const cards=visible.map(a=>`<div class="card col"><div class="top"><b>${esc(a.service_title)}</b><span class="st ${a.status}">${ST[a.status]}</span></div><small>${esc(a.specialist_name)} · ${fd(a.date)} о ${a.start_time}</small>${isTransferred(a)?'<small class="hint">↪ Час запису було перенесено</small>':''}${a.rejection_reason?`<small>Причина: ${esc(a.rejection_reason)}</small>`:''}${a.review?`<div class="review-done"><b>Ваша оцінка: ${'★'.repeat(a.review.rating)}${'☆'.repeat(5-a.review.rating)}</b>${a.review.comment?`<small>${esc(a.review.comment)}</small>`:''}</div>`:a.can_review?`<div class="review-form"><b>Оцініть візит</b><select id="review-rating-${a.id}"><option value="5">★★★★★ — Чудово</option><option value="4">★★★★☆ — Добре</option><option value="3">★★★☆☆ — Нормально</option><option value="2">★★☆☆☆ — Незадовільно</option><option value="1">★☆☆☆☆ — Погано</option></select><textarea id="review-comment-${a.id}" rows="2" maxlength="1000" placeholder="Ваш відгук (необов’язково)"></textarea><button class="btn" data-a="review-submit" data-id="${a.id}">Надіслати відгук</button></div>`:''}<button class="btn chat-open-btn" data-a="chat-open" data-id="${a.id}">${a.chat_closed_at?'🔒 Чат завершено':'💬 Чат зі спеціалістом'} ${a.chat_unread?`<span class="chat-unread">${a.chat_unread}</span>`:''}</button>${rescheduleControls(a)}${a.status==='rejected'&&!a.chat_closed_at?`<button class="btn r" data-a="chat-delete-rejected" data-id="${a.id}">🗑 Видалити чат зараз</button>`:''}${a.can_cancel?`<button class="btn g" data-a="cancel" data-id="${a.id}">Скасувати запис</button>`:''}</div>`).join('');
  const filterOptions=[['planned','Заплановані'],['completed','Завершені'],['rejected','Відхилені'],['cancelled','Скасовані'],['transferred','Перенесені'],['all','Усі']];
  const tools='<div class="mine-filters" role="group" aria-label="Фільтр моїх записів">'+filterOptions.map(([value,label])=>'<button type="button" class="mine-filter-btn '+(S.mineFilter===value?'on':'')+'" data-a="mine-filter" data-v="'+value+'" aria-pressed="'+(S.mineFilter===value?'true':'false')+'">'+label+'</button>').join('')+'</div>';
  return '<h3>Мої записи</h3>'+tools+'<small class="hint">Показано '+visible.length+' із '+filtered.length+'</small>'+(cards||'<div class="empty">Записів у цій категорії немає.</div>')+(visible.length<filtered.length?'<button class="btn g" data-a="mine-more">Показати ще</button>':'');
}

// ---------- staff cabinet ----------
const isStaff=()=>S.me&&['specialist','admin'].includes(S.me.user.role);
const spId=()=>S.me.user.role==='specialist'?'':`${S.tsp}`;
async function fetchStaffAppointments(){
  const [future,past]=await Promise.all([api('/staff/appointments'),api('/staff/appointments?when=past')]);
  return [...(future.appointments||[]),...(past.appointments||[])];
}
function loadCab(){return run(async()=>{
  if(S.me.user.role!=='specialist')S.tsp=S.tsp||S.cat.specialists[0]?.id;
  if(S.ct==='req')S.reqs=await fetchStaffAppointments();
  else if(S.ct==='stats')S.staffStats=await api('/staff/stats');
  else if(S.ct==='profile')S.profile=(await api('/staff/profile')).profile;
  else if(S.ct==='sch'){
    S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));
    S.scheduleDraft={};for(let d=0;d<7;d++)S.scheduleDraft[d]=S.sch.weekly.filter(x=>x.day_of_week===d).map(x=>({start_time:x.start_time.slice(0,5),end_time:x.end_time.slice(0,5)}));
  } else if(S.ct==='cal')S.staffCalendar=(await api('/staff/appointments')).appointments;
  else if(S.ct==='services')S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;
})}
function viewCab(){
  const tabs=`<div class="seg staff-tabs"><button class="${S.ct=='req'?'on':''}" data-a="ct" data-v="req">Заявки</button><button class="${S.ct=='cal'?'on':''}" data-a="ct" data-v="cal">Календар</button><button class="${S.ct=='sch'?'on':''}" data-a="ct" data-v="sch">Графік</button><button class="${S.ct=='services'?'on':''}" data-a="ct" data-v="services">Мої послуги</button>${S.me.user.role==='specialist'?'<button class="'+(S.ct==='profile'?'on':'')+'" data-a="ct" data-v="profile">Мій профіль</button><button class="'+(S.ct==='stats'?'on':'')+'" data-a="ct" data-v="stats">Статистика</button>':''}</div>`;
  const sel=S.me.user.role==='specialist'?'':`<label class="field-label">Спеціаліст</label><select data-a="tsp">${S.cat.specialists.map(p=>`<option value="${p.id}" ${p.id==S.tsp?'selected':''}>${esc(p.display_name)}</option>`).join('')}</select>`;
  if(S.ct==='profile'){
    if(!S.profile)return tabs+'<div class="empty">Завантаження профілю…</div>';
    const p=S.profile, media=p.credentials_media||[], loc=p.location_settings||{}, base=loc.base||{}, travel=loc.travel||{}, additional=Array.isArray(loc.additional)?loc.additional:[], excluded=Array.isArray(travel.exclude)?travel.exclude:[];
    return tabs+'<section class="card col specialist-profile-editor"><div class="section-head"><div><h3>Мій профіль</h3><small>Ця інформація відображається пацієнтам у списку спеціалістів.</small></div></div><div class="profile-photo-editor">'+(p.photo_url?'<img src="'+esc(p.photo_url)+'" alt="Фото профілю">':'<div class="profile-photo-placeholder">＋</div>')+'<div><b>Фото спеціаліста</b><small>JPG, PNG або WEBP · до 50 МБ</small><label class="btn profile-upload-label" for="profile-photo-file">Завантажити фото</label><input id="profile-photo-file" type="file" accept="image/jpeg,image/png,image/webp" hidden></div></div><label>Ім’я та прізвище</label><input id="profile-name" maxlength="100" value="'+esc(p.display_name||'')+'" placeholder="Як вас бачать пацієнти"><label>Про себе</label><textarea id="profile-bio" rows="4" maxlength="1000" placeholder="Освіта, спеціалізація, підхід до роботи…">'+esc(p.bio||'')+'</textarea><label>Досвід роботи, років</label><input id="profile-exp" type="number" min="0" max="80" value="'+(p.experience_years??'')+'" placeholder="Наприклад, 5"><label>Сертифікати та кваліфікації (кожен з нового рядка)</label><textarea id="profile-credentials" rows="4" maxlength="3000" placeholder="Сертифікат з класичного масажу\nДиплом…">'+(p.credentials||[]).map(esc).join('\n')+'</textarea><section class="card col specialist-location-editor"><h3>Де ти надаєш послуги</h3><div class="location-form-grid"><label>Область<input id="loc-region" maxlength="80" value="'+esc(base.region||'')+'" placeholder="Кіровоградська область"></label><label>Район<input id="loc-district" maxlength="100" value="'+esc(base.district||'')+'" placeholder="Голованівський район"></label><label>Основний населений пункт<input id="loc-settlement" maxlength="100" value="'+esc(base.settlement||'')+'" placeholder="Голованівськ"></label></div><label><input id="loc-studio" type="checkbox" '+(base.studio!==false?'checked':'')+'> Приймаю у власному кабінеті</label><label><input id="loc-base-visit" type="checkbox" '+(base.visit?'checked':'')+'> Виїжджаю до клієнта</label><label><input id="loc-travel" type="checkbox" '+(travel.enabled?'checked':'')+'> Дозволити виїзди в інші населені пункти</label><label>Орієнтовний радіус<select id="loc-radius">'+[0,10,20,30,50,75,100].map(n=>'<option value="'+n+'" '+(Number(travel.radius_km||0)===n?'selected':'')+'>'+(n?n+' км':'Не вказано')+'</option>').join('')+'</select></label><small class="hint">Радіус — орієнтир. Можна автоматично знайти населені пункти поблизу основної адреси, а потім відредагувати список.</small><button type="button" class="btn btn-secondary" data-a="geo-discover">⌖ Знайти населені пункти в радіусі</button><small id="geo-discover-status" class="hint" aria-live="polite"></small><label>Додаткові населені пункти для виїзду<textarea id="loc-additional" rows="4" placeholder="Побузьке | Голованівський район | Кіровоградська область">'+additional.map(x=>[x.settlement,x.district,x.region].join(' | ')).map(esc).join('\n')+'</textarea></label><small class="hint">По одному на рядок: населений пункт | район | область | тип (виїзд / кабінет / обидва).</small><label>Населені пункти, куди не виїжджаю<textarea id="loc-excluded" rows="2" placeholder="Назва населеного пункту">'+excluded.map(esc).join('\n')+'</textarea></label><label>Оплата виїзду<select id="loc-fee-mode"><option value="none" '+((travel.fee_mode||'none')==='none'?'selected':'')+'>Без доплати</option><option value="fixed" '+(travel.fee_mode==='fixed'?'selected':'')+'>Фіксована доплата</option><option value="distance" '+(travel.fee_mode==='distance'?'selected':'')+'>Індивідуально за відстанню</option></select></label><label>Сума доплати, грн<input id="loc-fee-amount" type="number" min="0" max="100000" value="'+Number(travel.fee_amount||0)+'"></label><small class="hint">Вартість виїзду потрібно погодити з клієнтом до підтвердження запису.</small></section><button class="btn" data-a="profile-save">Зберегти інформацію</button></section><section class="card col"><div class="section-head"><div><h3>Сертифікати та дипломи</h3><small>Додай фото або PDF документів. Вони відображатимуться у твоєму профілі.</small></div></div><label class="btn profile-upload-label" for="profile-certificate-files">＋ Додати сертифікат або диплом</label><input id="profile-certificate-files" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden>'+(media.length?media.map(x=>'<div class="profile-document-row">'+(x.mime_type==='application/pdf'?'<span class="profile-doc-icon">📄</span>':'<img src="'+esc(x.url)+'" alt="">')+'<a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.name||'Документ')+'</a><button class="chip danger-text" data-a="profile-media-delete" data-path="'+esc(x.path)+'">Видалити</button></div>').join(''):'<div class="empty">Документи ще не додані. Якщо їх немає, цей блок у публічному профілі буде прихований.</div>')+'</section>';
  }
  if(S.ct==='stats'){
    if(!S.staffStats)return tabs+'<div class="empty">Завантаження статистики…</div>';
    const z=S.staffStats;
    return tabs+'<section class="card col"><h3>Моя статистика</h3><div class="grid admin-stats"><div class="card col"><b>'+z.by_status.completed+'</b><small>Завершено процедур</small></div><div class="card col"><b>'+z.by_status.pending+'</b><small>Очікують підтвердження</small></div><div class="card col"><b>'+z.by_status.no_show+'</b><small>Не з’явилися</small></div></div><div class="earnings-own"><small>Мій заробіток за завершені процедури</small><strong>'+money(z.earnings)+'</strong></div><label class="privacy-toggle"><input type="checkbox" id="share-earnings" '+(z.share_earnings?'checked':'')+'> Дозволити іншим спеціалістам бачити мій заробіток</label><small class="hint">Пацієнти ніколи не бачать цю інформацію. За замовчуванням доступ вимкнений.</small></section><section class="card col"><h3>Заробіток колег</h3>'+(z.colleagues?.length?z.colleagues.map(p=>'<div class="row earnings-peer"><b>'+esc(p.display_name)+'</b><strong>'+money(p.earnings)+'</strong></div>').join(''):'<div class="empty">Колеги поки не відкрили свою фінансову статистику.</div>')+'</section>';
  }
  if(S.ct==='cal'){
    if(!S.staffCalendar)return tabs+sel+'<div class="empty">Завантаження календаря…</div>';
    const base=new Date(),month=new Date(base.getFullYear(),base.getMonth()+(S.staffCalOff||0),1),yy=month.getFullYear(),mm=month.getMonth(),first=(month.getDay()+6)%7,total=new Date(yy,mm+1,0).getDate();
    const key=d=>yy+'-'+String(mm+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    const active=S.staffCalendar.filter(x=>['pending','confirmed','completed','no_show'].includes(x.status));
    const byDay={};active.forEach(x=>(byDay[x.date]??=[]).push(x));
    let cells='';for(let i=0;i<first;i++)cells+='<span class="calendar-empty"></span>';
    for(let d=1;d<=total;d++){const k=key(d),count=(byDay[k]||[]).length,selected=(S.staffCalDate||base.toISOString().slice(0,10))===k,today=k===base.getFullYear()+'-'+String(base.getMonth()+1).padStart(2,'0')+'-'+String(base.getDate()).padStart(2,'0');cells+='<button class="calendar-day '+(count?'available':'unavailable')+(selected?' selected':'')+(today?' today':'')+'" data-a="staff-cal-date" data-v="'+k+'"><span>'+d+'</span>'+(count?'<i></i><small class="cal-count">'+count+'</small>':'')+'</button>'}
    const chosen=S.staffCalDate||base.toISOString().slice(0,10),list=(byDay[chosen]||[]).sort((a,b)=>a.start_time.localeCompare(b.start_time));
    const monthTitle=month.toLocaleDateString('uk-UA',{month:'long',year:'numeric'});
    return tabs+sel+'<section class="calendar-panel staff-calendar-panel"><div class="calendar-toolbar"><button class="calendar-nav" data-a="staff-cal-month" data-v="-1">‹</button><div><b>'+monthTitle+'</b><small>'+active.length+' активних записів у завантаженому періоді</small></div><button class="calendar-nav" data-a="staff-cal-month" data-v="1">›</button></div><div class="calendar-weekdays">'+['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="calendar-days">'+cells+'</div><div class="calendar-legend"><span><i></i> Є записи</span><span>Кількість показана на даті</span></div></section><section class="time-section"><div class="section-head"><div><h3>'+new Date(chosen+'T12:00:00').toLocaleDateString('uk-UA',{weekday:'long',day:'numeric',month:'long'})+'</h3><small>'+list.length+' активних записів</small></div></div>'+(list.length?list.map(a=>'<div class="card col staff-agenda-item"><div class="top"><b class="appointment-time">'+a.start_time+'–'+a.end_time+'</b><span class="st '+a.status+'">'+(ST[a.status]||a.status)+'</span></div><b>'+esc(a.patient_full_name)+'</b><small>'+esc(a.service_title)+'</small><small>'+esc(a.patient_phone)+'</small><button class="btn chat-open-btn" data-a="chat-open" data-id="'+a.id+'">💬 Відкрити чат</button>'+(a.status==='confirmed'?'<div class="row"><button class="btn" data-a="appointment-complete" data-id="'+a.id+'">✓ Завершити</button><button class="btn r" data-a="appointment-no-show" data-id="'+a.id+'">Не з’явився</button></div>':a.status==='completed'?'<button class="btn r" data-a="appointment-no-show" data-id="'+a.id+'">Позначити: не з’явився</button>':'')+'</div>').join(''):'<div class="calendar-empty-state">На цей день активних записів немає. День вільний.</div>')+'</section>';
  }
  if(S.ct==='req'){
    if(!S.reqs)return tabs+'<div class="empty">Завантаження…</div>';
    const isTransferred=a=>a.reschedule_request?.status==='accepted'||a.reschedule_status==='accepted'||a.was_rescheduled===true;
    const filtered=S.reqs.filter(a=>{
      if(S.staffFilter==='planned')return ['pending','confirmed'].includes(a.status);
      if(S.staffFilter==='completed')return a.status==='completed'||a.status==='no_show';
      if(S.staffFilter==='rejected')return a.status==='rejected';
      if(S.staffFilter==='cancelled')return a.status==='cancelled';
      if(S.staffFilter==='transferred')return isTransferred(a);
      return true;
    });
    const visible=filtered.slice(0,S.staffPage||10);
    const filterOptions=[['planned','Заплановані'],['completed','Завершені'],['rejected','Відхилені'],['cancelled','Скасовані'],['transferred','Перенесені'],['all','Усі']];
    const tools='<div class="mine-filters" role="group" aria-label="Фільтр записів спеціаліста">'+filterOptions.map(([value,label])=>'<button type="button" class="mine-filter-btn '+(S.staffFilter===value?'on':'')+'" data-a="staff-filter" data-v="'+value+'" aria-pressed="'+(S.staffFilter===value?'true':'false')+'">'+label+'</button>').join('')+'</div>';
    const cards=visible.map(a=>'<div class="card col"><div class="top appointment-head"><b class="appointment-time">'+fd(a.date)+' · '+a.start_time+'–'+a.end_time+'</b><span class="st '+a.status+'">'+(ST[a.status]||a.status)+'</span></div><div>'+esc(a.patient_full_name)+' · <a href="tel:'+esc(a.patient_phone)+'" style="color:var(--ac)">'+esc(a.patient_phone)+'</a></div><small>'+esc(a.service_title)+' · '+esc(a.specialist_name)+'</small>'+(a.comment?'<small>«'+esc(a.comment)+'»</small>':'')+'<button class="btn chat-open-btn" data-a="chat-open" data-id="'+a.id+'">'+(a.chat_closed_at?'🔒 Чат завершено':'💬 Чат із пацієнтом')+(a.chat_unread?'<span class="chat-unread">'+a.chat_unread+'</span>':'')+'</button>'+rescheduleControls(a)+(a.status==='rejected'&&!a.chat_closed_at?'<button class="btn r" data-a="chat-delete-rejected" data-id="'+a.id+'">🗑 Видалити чат зараз</button>':'')+(a.status==='completed'&&a.has_review&&!a.chat_closed_at?'<button class="btn r" data-a="chat-close-for-all" data-id="'+a.id+'">🔒 Завершити чат і видалити переписку через 3 дні</button>':'')+(a.status==='pending'?'<div class="row"><button class="btn" data-a="ok" data-id="'+a.id+'">Підтвердити</button><button class="btn r" data-a="no" data-id="'+a.id+'">Відхилити</button></div>':a.status==='confirmed'?'<div class="row"><button class="btn" data-a="appointment-complete" data-id="'+a.id+'">✓ Завершити</button><button class="btn r" data-a="appointment-no-show" data-id="'+a.id+'">Не з’явився</button></div>':a.status==='completed'?'<button class="btn r" data-a="appointment-no-show" data-id="'+a.id+'">Позначити: не з’явився</button>':'')+'</div>').join('');
    return tabs+tools+'<small class="hint">Показано '+visible.length+' із '+filtered.length+'</small>'+(cards||'<div class="empty">Записів у цій категорії немає.</div>')+(visible.length<filtered.length?'<button class="btn g" data-a="staff-more">Показати ще</button>':'');
  }
  if(S.ct==='services'){
    if(!S.staffServices)return tabs+sel+'<div class="empty">Завантаження послуг…</div>';
    const form=S.serviceForm?'<div class="card col service-editor"><div class="section-head"><b>Нова послуга</b><button class="chip" data-a="service-form-close">Закрити</button></div><label>Назва послуги</label><input id="ss-title" maxlength="120" placeholder="Наприклад, масаж спини"><label>Опис</label><textarea id="ss-desc" rows="2" maxlength="1000" placeholder="Коротко про послугу"></textarea><div class="row"><div><label>Тривалість, хв</label><input id="ss-duration" type="number" min="5" max="480" value="60"></div><div><label>Ціна сеансу, грн</label><input id="ss-price" type="number" min="0" max="1000000" value="500"></div></div><label class="inventory-opt-in"><input id="ss-equipment-enabled" type="checkbox"> Використовувати додатковий інвентар</label><div id="ss-equipment-fields" class="service-equipment-editor" hidden><small>Ця сума буде додана лише під час першого запису пацієнта на цю послугу.</small><label>Назва інвентарю</label><input id="ss-equipment-title" maxlength="120" value="Індивідуальний інвентар" placeholder="Наприклад, набір для процедури"><label>Одноразова вартість, грн</label><input id="ss-equipment-fee" type="number" min="0" max="1000000" step="1" value="0"></div><button class="btn" data-a="service-create">Додати послугу</button></div>':'<button class="btn" data-a="service-form-open">＋ Додати власну послугу</button>';
    return tabs+sel+'<div class="section-head"><div><h3>Мої послуги</h3><small>Керуй тим, що клієнти можуть забронювати саме у тебе.</small></div></div>'+form+(S.staffServices.length?S.staffServices.map(s=>{const editing=S.serviceEditId===s.id;return `<div class="card col staff-service-card"><div class="service-row"><div class="service-info"><b>${esc(s.title)}</b><small>${s.duration_minutes} хв · ${money(s.price)}</small><span class="availability ${s.is_available?'available':'paused'}">${s.is_available?'Запис відкритий':'Запис призупинено'}</span></div><div class="service-actions"><button class="chip" data-a="service-edit" data-id="${s.id}">Редагувати</button><button class="chip" data-a="service-toggle" data-id="${s.id}" data-v="${s.is_available?'0':'1'}">${s.is_available?'Призупинити':'Увімкнути'}</button><button class="chip danger-text" data-a="service-remove" data-id="${s.id}">Прибрати</button></div></div>${editing?`<div class="service-editor"><div class="section-head"><b>Редагування послуги</b><button class="chip" data-a="service-edit-close">Закрити</button></div><label>Назва послуги</label><input id="se-title" maxlength="120" value="${esc(s.title)}"><label>Опис</label><textarea id="se-desc" rows="2" maxlength="1000">${esc(s.description||'')}</textarea><div class="row"><div><label>Тривалість, хв</label><input id="se-duration" type="number" min="5" max="480" value="${s.duration_minutes}"></div><div><label>Ціна сеансу, грн</label><input id="se-price" type="number" min="0" max="1000000" value="${s.price}"></div></div><label class="inventory-opt-in"><input id="se-equipment-enabled" type="checkbox" ${s.equipment_fee>0?'checked':''}> Використовувати додатковий інвентар</label><div id="se-equipment-fields" class="service-equipment-editor" ${s.equipment_fee>0?'':'hidden'}><small>Одноразова доплата під час першого запису пацієнта.</small><label>Назва інвентарю</label><input id="se-equipment-title" maxlength="120" value="${esc(s.equipment_fee_title||'Індивідуальний інвентар')}"><label>Одноразова вартість, грн</label><input id="se-equipment-fee" type="number" min="0" max="1000000" value="${s.equipment_fee||0}"></div><button class="btn" data-a="service-edit-save" data-id="${s.id}">Зберегти зміни</button></div>`:''}</div>`}).join(''):'<div class="empty">Поки немає власних послуг. Додай першу.</div>');
  }
  if(!S.sch)return tabs+sel+'<div class="empty">Завантаження графіка…</div>';
  const names=['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
  const days=[1,2,3,4,5,6,0];
  const weekly=days.map(d=>{const intervals=S.scheduleDraft?.[d]||[];return `<div class="schedule-day"><div class="schedule-day-head"><b>${names[d]}</b><span class="hint-inline">${intervals.length?intervals.length+' інтерв.':'Вихідний'}</span></div>${intervals.map((x,i)=>`<div class="interval-row"><input type="time" data-sched="start" data-day="${d}" data-index="${i}" value="${x.start_time}"><span>—</span><input type="time" data-sched="end" data-day="${d}" data-index="${i}" value="${x.end_time}"><button class="icon-btn" title="Видалити інтервал" data-a="sched-del" data-day="${d}" data-index="${i}">×</button></div>`).join('')}<button class="add-interval" data-a="sched-add" data-day="${d}" ${intervals.length>=5?'disabled':''}>＋ Додати проміжок</button></div>`}).join('');
  return tabs+sel+'<div class="section-head"><div><h3>Щотижневий графік</h3><small>Додавай кілька проміжків, наприклад до та після обідньої перерви.</small></div></div>'+weekly+`<button class="btn" data-a="save">Зберегти графік</button><h3>Особливі дати</h3><div class="card col special-date-card"><div class="special-date-grid"><div class="special-date-field date-field"><label>Дата</label><input type="date" id="od" min="${new Date().toISOString().slice(0,10)}"></div><button class="btn g dayoff-btn" data-a="off">Зробити вихідним</button><div class="special-date-field"><label>Початок прийому</label><input type="time" id="od-start" value="09:00"></div><div class="special-date-field"><label>Кінець прийому</label><input type="time" id="od-end" value="18:00"></div><button class="btn special-hours-btn" data-a="off-hours">Задати особливий графік</button></div></div>`+S.sch.overrides.map(o=>`<div class="card top"><span>${fd(o.override_date)} — ${o.is_day_off?'вихідний':(o.intervals||[]).map(x=>x.start_time.slice(0,5)+'–'+x.end_time.slice(0,5)).join(', ')||((o.custom_start||'').slice(0,5)+'–'+(o.custom_end||'').slice(0,5))}</span><button class="chip" data-a="deloff" data-v="${o.override_date}">Скасувати</button></div>`).join('');
}
function rejectModal(id,admin=false){
  const m=document.createElement('div');m.className='mod';
  m.innerHTML=`<div class="box"><b>Причина відмови</b><input id="rr" placeholder="Необов’язково" maxlength="300"><div class="row">${['Зайнятий час','Потрібне перенесення'].map(t=>`<button class="chip">${t}</button>`).join('')}</div><button class="btn r" id="go">Відхилити заявку</button><button class="btn g" id="x">Назад</button></div>`;
  document.body.append(m);
  m.querySelectorAll('.chip').forEach(b=>b.onclick=()=>m.querySelector('#rr').value=b.textContent);
  m.querySelector('#x').onclick=()=>m.remove();
  m.querySelector('#go').onclick=()=>{const reason=m.querySelector('#rr').value;m.remove();run(async()=>{await api('/staff/decide',{id,decision:'reject',reason});if(admin)S.adminApps=(await api('/staff/appointments'+(S.adminWhen==='past'?'?when=past':''))).appointments;else S.reqs=await fetchStaffAppointments()})};
}


/* ---------- admin panel ---------- */
const isAdmin=()=>S.me?.user?.role==='admin';
function loadAdmin(){return run(async()=>{
  S.admin=await api('/admin/overview');
  if(S.at==='audit')S.audit=(await api('/admin/audit?limit=100')).logs;
  if(S.at==='reviews')S.adminReviews=(await api('/admin/reviews')).reviews;
  if(S.at==='support')S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;
  if(S.at==='analytics'){
    const from=S.analyticsFrom||new Date(Date.now()-29*86400000).toISOString().slice(0,10);
    const to=S.analyticsTo||new Date().toISOString().slice(0,10);
    S.analyticsFrom=from;S.analyticsTo=to;
    S.analytics=await api('/admin/analytics?from='+from+'&to='+to);
  }
  if(S.at==='appointments')S.adminApps=(await api('/staff/appointments'+(S.adminWhen==='past'?'?when=past':''))).appointments;
  if(S.at==='specialist-services'){
    S.adminSpecId=S.adminSpecId||S.admin.specialists[0]?.id;
    const all=await Promise.all(S.admin.specialists.map(async p=>({specialist_id:p.id,rows:(await api('/admin/specialist-services?specialist_id='+p.id)).services})));
    S.adminServiceAssignments=all.flatMap(x=>x.rows.map(row=>({...row,specialist_id:x.specialist_id,specialist_name:S.admin.specialists.find(p=>p.id===x.specialist_id)?.display_name||'Спеціаліст'})));
    S.adminServiceRows=all.find(x=>x.specialist_id===S.adminSpecId)?.rows||[];
  }
  if(S.at==='services'){
    const all=await Promise.all(S.admin.specialists.map(async p=>({specialist_id:p.id,rows:(await api('/admin/specialist-services?specialist_id='+p.id)).services})));
    S.adminServiceAssignments=all.flatMap(x=>x.rows.map(row=>({...row,specialist_id:x.specialist_id,specialist_name:S.admin.specialists.find(p=>p.id===x.specialist_id)?.display_name||'Спеціаліст'})));
  }
  if(S.at==='schedules'){
    S.adminScheduleId=S.adminScheduleId||S.admin.specialists[0]?.id;
    if(S.adminScheduleId){
      S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);
      S.adminScheduleDraft={};for(let d=0;d<7;d++)S.adminScheduleDraft[d]=S.adminSch.weekly.filter(x=>x.day_of_week===d).map(x=>({start_time:x.start_time.slice(0,5),end_time:x.end_time.slice(0,5)}));
    }else{S.adminSch=null;S.adminScheduleDraft={};}
  }
})}
function adminTabs(){
  const groups=[
    ['Головне','Загальна інформація та показники',[['overview','Огляд'],['analytics','Аналітика']]],
    ['Записи та розклад','Керування прийомами й робочим часом',[['appointments','Усі записи'],['schedules','Графіки майстрів']]],
    ['Спеціалісти та послуги','Персонал, призначення послуг і каталог',[['specialists','Майстри'],['specialist-services','Послуги майстрів'],['services','Каталог послуг']]],
    ['Відгуки та підтримка','Зворотний зв’язок від користувачів',[['reviews','Відгуки'],['support','Технічна підтримка']]],
    ['Користувачі та система','Облікові записи й історія дій',[['users','Користувачі'],['audit','Журнал дій']]]
  ];
  const active=groups.find(g=>g[2].some(x=>x[0]===S.at));
  return '<div class="admin-toolbar"><div><small>РОЗДІЛ АДМІНІСТРУВАННЯ</small><b>'+(active?active[0]:'Головне')+'</b><span>'+(active?active[1]:'Керування застосунком')+'</span></div><button class="admin-menu-trigger" data-a="admin-menu-open">☰ Розділи</button></div>'+
  (S.adminMenuOpen?'<div class="admin-drawer-backdrop" data-a="admin-menu-close"></div><aside class="admin-drawer"><div class="admin-drawer-head"><div><small>MASAJ · ADMIN</small><b>Навігація</b></div><button data-a="admin-menu-close">✕</button></div>'+
  groups.map(g=>'<section class="admin-nav-group"><b>'+g[0]+'</b><small>'+g[1]+'</small>'+g[2].map(([k,v])=>'<button class="admin-nav-link '+(S.at===k?'active':'')+'" data-a="atab" data-v="'+k+'"><span>'+(k==='overview'?'⌂':k==='analytics'?'▥':k==='appointments'?'▣':k==='schedules'?'◷':k==='specialists'?'♙':k==='specialist-services'?'◇':k==='services'?'▤':k==='reviews'?'★':k==='support'?'☏':k==='users'?'♧':'≡')+'</span>'+v+(S.at===k?'<i>Відкрито</i>':'')+'</button>').join('')+'</section>').join('')+'</aside>':'');
}
function specialistForm(p={}){
  const ids=p.service_ids||[];
  return '<div class="card col admin-form"><h3>'+(p.id?'Редагувати профіль спеціаліста':'Новий спеціаліст')+'</h3>'+
    '<input id="as-name" placeholder="Ім’я майстра" maxlength="100" value="'+esc(p.display_name||'')+'">'+
    '<input id="as-tg" inputmode="numeric" placeholder="Telegram ID (обов’язково для нового)" value="'+esc(p.telegram_id||'')+'">'+
    '<textarea id="as-bio" rows="2" maxlength="1000" placeholder="Опис">'+esc(p.bio||'')+'</textarea>'+
    '<input id="as-exp" type="number" min="0" max="80" placeholder="Досвід, років" value="'+(p.experience_years??'')+'">'+
    '<div class="profile-photo-editor admin-photo-editor">'+(p.photo_url?'<img id="as-photo-preview" src="'+esc(p.photo_url)+'" alt="Фото спеціаліста">':'<div class="profile-photo-placeholder" id="as-photo-preview">＋</div>')+'<div><b>Фото спеціаліста</b><small>JPG, PNG або WEBP · до 50 МБ</small><label class="btn profile-upload-label" for="admin-specialist-photo-file">Завантажити фото файлом</label><input id="admin-specialist-photo-file" type="file" accept="image/jpeg,image/png,image/webp" hidden></div></div><label>Або встав посилання на фото</label><input id="as-photo" placeholder="Посилання на фото" value="'+esc(p.photo_url||'')+'">'+
    '<label>Сертифікати та кваліфікації (назви — кожна з нового рядка)</label><textarea id="as-credentials" rows="3" maxlength="3000" placeholder="Сертифікат з класичного масажу&#10;Диплом...">'+esc((p.credentials||[]).join('\n'))+'</textarea>'+'<div class="admin-documents"><b>Файли дипломів і сертифікатів</b><small>Завантаж JPG, PNG, WEBP або PDF · до 50 МБ за файл</small><label class="btn profile-upload-label" for="admin-specialist-certificate-files">＋ Додати дипломи або сертифікати</label><input id="admin-specialist-certificate-files" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden>'+(p.credentials_media?.length?p.credentials_media.map(x=>'<div class="profile-document-row">'+(x.mime_type==='application/pdf'?'<span class="profile-doc-icon">📄</span>':'<img src="'+esc(x.url)+'" alt="">')+'<a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.name||'Документ')+'</a><button class="chip danger-text" data-a="admin-specialist-media-delete" data-id="'+p.id+'" data-path="'+esc(x.path)+'">Видалити</button></div>').join(''):'<div class="empty">Документи ще не додані.</div>')+'</div>'+
    '<label>Крок запису, хвилин</label><input id="as-step" type="number" min="5" max="240" value="'+(p.slot_step_minutes||30)+'">'+
    '<label><input id="as-active" type="checkbox" '+(p.is_active!==false?'checked':'')+'> Активний майстер</label>'+
    '<b>Послуги майстра</b>'+S.admin.services.map(s=>'<label class="admin-check"><input type="checkbox" data-service="'+s.id+'" '+(ids.includes(s.id)?'checked':'')+'> '+esc(s.title)+'</label>').join('')+
    '<div class="row"><button class="btn" data-a="save-spec" data-id="'+(p.id||'')+'">Зберегти</button><button class="btn g" data-a="cancel-edit">Назад</button></div></div>';
}
function serviceForm(s={}){
  return '<div class="card col admin-form"><h3>'+(s.id?'Редагувати послугу':'Нова послуга')+'</h3>'+
    '<input id="av-title" maxlength="120" placeholder="Назва" value="'+esc(s.title||'')+'">'+
    '<textarea id="av-desc" rows="2" maxlength="1000" placeholder="Опис">'+esc(s.description||'')+'</textarea>'+
    '<div class="row"><input id="av-duration" type="number" min="5" max="480" placeholder="Тривалість, хв" value="'+(s.duration_minutes||60)+'">'+
    '<input id="av-price" type="number" min="0" max="1000000" step="1" placeholder="Ціна, грн" value="'+(s.price??'')+'"></div>'+
    '<label><input id="av-active" type="checkbox" '+(s.is_active!==false?'checked':'')+'> Активна послуга</label>'+
    '<div class="row"><button class="btn" data-a="save-service" data-id="'+(s.id||'')+'">Зберегти</button><button class="btn g" data-a="cancel-edit">Назад</button></div></div>';
}
function viewAdminAppointments(){
  if(!S.adminApps)return '<div class="empty">Завантаження записів…</div>';
  const filter='<div class="seg"><button class="'+(S.adminWhen!=='past'?'on':'')+'" data-a="admin-when" data-v="future">Майбутні</button><button class="'+(S.adminWhen==='past'?'on':'')+'" data-a="admin-when" data-v="past">Минулі</button></div>';
  if(!S.adminApps.length)return filter+'<div class="empty">Записів у цьому періоді немає.</div>';
  return filter+S.adminApps.map(a=>'<div class="card col"><div class="top appointment-head"><b class="appointment-time">'+fd(a.date)+' · '+a.start_time+'–'+a.end_time+'</b><span class="st '+a.status+'">'+ST[a.status]+'</span></div><b>'+esc(a.patient_full_name)+'</b><small>'+esc(a.patient_phone)+'</small><small>'+esc(a.specialist_name)+' · '+esc(a.service_title)+'</small>'+(a.comment?'<small>Побажання: '+esc(a.comment)+'</small>':'')+rescheduleControls(a)+(a.status==='pending'?'<div class="row"><button class="btn" data-a="admin-ok" data-id="'+a.id+'">Підтвердити</button><button class="btn r" data-a="admin-no" data-id="'+a.id+'">Відхилити</button></div>':'')+'</div>').join('');
}
function viewAdminSpecialistServices(){
  const specs=S.admin.specialists;
  if(!specs.length)return '<div class="empty">Спочатку додай спеціалістів.</div>';
  const selector='<label>Спеціаліст</label><select data-a="admin-service-specialist">'+specs.map(p=>'<option value="'+p.id+'" '+(p.id===S.adminSpecId?'selected':'')+'>'+esc(p.display_name)+'</option>').join('')+'</select>';
  if(!S.adminServiceRows)return selector+'<div class="empty">Завантаження послуг…</div>';
  const linked=new Map(S.adminServiceRows.map(x=>[x.service_id,x]));
  const allLinks=S.adminServiceAssignments||[];
  const cards=S.admin.services.map(s=>{
    const x=linked.get(s.id);
    const assigned=allLinks.filter(row=>row.service_id===s.id);
    const assignmentSummary='<div class="service-assignment-summary"><b>Підключення до спеціалістів</b>'+(assigned.length?'<ul>'+assigned.map(row=>'<li><span>'+esc(row.specialist_name)+'</span><span class="availability '+(row.is_active?'available':'paused')+'">'+(row.is_active?'Активна':'Призупинена')+'</span></li>').join('')+'</ul>':'<small>Цю послугу ще не підключено жодному спеціалісту.</small>')+'</div>';
    if(!x)return '<div class="card col admin-service-unassigned"><div class="service-row-head"><div class="service-info"><b>'+esc(s.title)+'</b><small>'+s.duration_minutes+' хв · '+money(s.price)+' · у каталозі</small></div><button class="chip" data-a="admin-service-add" data-id="'+s.id+'">Призначити</button></div>'+assignmentSummary+'</div>';
    return '<div class="card col"><div class="top"><div><b>'+esc(x.custom_title||s.title)+'</b><small>'+(x.is_active?'Запис відкритий':'Запис призупинено')+'</small></div><span class="availability '+(x.is_active?'available':'paused')+'">'+(x.is_active?'Активна':'Пауза')+'</span></div>'+assignmentSummary+'<label>Назва послуги</label><input id="asp-title-'+s.id+'" maxlength="120" value="'+esc(x.custom_title||s.title)+'"><label>Опис послуги</label><textarea id="asp-description-'+s.id+'" rows="2" maxlength="1000">'+esc(x.custom_description||s.description||'')+'</textarea><div class="row"><div><label>Ціна сеансу, грн</label><input id="asp-price-'+s.id+'" type="number" min="0" max="1000000" placeholder="'+s.price+'" value="'+(x.custom_price??'')+'"></div><div><label>Тривалість, хв</label><input id="asp-duration-'+s.id+'" type="number" min="5" max="480" placeholder="'+s.duration_minutes+'" value="'+(x.custom_duration_minutes??'')+'"></div></div><div class="service-equipment-editor"><b>Одноразова доплата за інвентар</b><small>Нараховується лише під час першого запису пацієнта на цю послугу.</small><label>Назва доплати</label><input id="asp-equipment-title-'+s.id+'" maxlength="120" value="'+esc(x.equipment_fee_title||'Індивідуальний інвентар')+'"><label>Вартість інвентарю, грн</label><input id="asp-equipment-fee-'+s.id+'" type="number" min="0" max="1000000" value="'+(x.equipment_fee||0)+'"></div><div class="row"><button class="btn" data-a="admin-service-save" data-id="'+s.id+'" data-active="'+(x.is_active?'1':'0')+'">Зберегти</button><button class="chip" data-a="admin-service-toggle" data-id="'+s.id+'" data-active="'+(x.is_active?'1':'0')+'">'+(x.is_active?'Призупинити':'Увімкнути')+'</button><button class="chip danger-text" data-a="admin-service-remove" data-id="'+s.id+'">Відв’язати</button></div></div>';
  }).join('');
  return selector+'<p class="hint">Можна повністю налаштувати назву, опис, тривалість і ціну для конкретного майстра. Порожні ціна та тривалість використовують значення каталогу; доплата за інвентар стягується лише один раз для пацієнта на цю послугу.</p>'+cards;
}
function viewAdminSchedule(){
  const specs=S.admin.specialists;
  if(!specs.length)return '<div class="empty">Спочатку додай спеціалістів.</div>';
  const selector='<label>Спеціаліст</label><select data-a="admin-schedule-specialist">'+specs.map(p=>'<option value="'+p.id+'" '+(p.id===S.adminScheduleId?'selected':'')+'>'+esc(p.display_name)+'</option>').join('')+'</select>';
  if(!S.adminSch)return selector+'<div class="empty">Завантаження графіка…</div>';
  const names=['Нд','Пн','Вт','Ср','Чт','Пт','Сб'],days=[1,2,3,4,5,6,0];
  const weekly=days.map(d=>{const intervals=S.adminScheduleDraft?.[d]||[];return '<div class="schedule-day"><div class="schedule-day-head"><b>'+names[d]+'</b><span class="hint-inline">'+(intervals.length?intervals.length+' інтерв.':'Вихідний')+'</span></div>'+intervals.map((x,i)=>'<div class="interval-row"><input type="time" data-admin-sched="start" data-day="'+d+'" data-index="'+i+'" value="'+x.start_time+'"><span>—</span><input type="time" data-admin-sched="end" data-day="'+d+'" data-index="'+i+'" value="'+x.end_time+'"><button class="icon-btn" title="Видалити інтервал" data-a="admin-sched-del" data-day="'+d+'" data-index="'+i+'">×</button></div>').join('')+'<button class="add-interval" data-a="admin-sched-add" data-day="'+d+'" '+(intervals.length>=5?'disabled':'')+'>＋ Додати проміжок</button></div>'}).join('');
  return selector+'<p class="hint">Усі зміни нижче стосуються тільки обраного спеціаліста. Його власний кабінет показуватиме той самий графік.</p><div class="section-head"><div><h3>Щотижневий графік</h3><small>Можна задати до п’яти проміжків на день, наприклад до та після обідньої перерви.</small></div></div>'+weekly+'<button class="btn" data-a="admin-sched-save">Зберегти графік</button><h3>Особливі дати</h3><div class="card col special-date-card"><div class="special-date-grid"><div class="special-date-field date-field"><label>Дата</label><input type="date" id="admin-od" min="'+new Date().toISOString().slice(0,10)+'"></div><button class="btn g dayoff-btn" data-a="admin-sched-off">Зробити вихідним</button><div class="special-date-field"><label>Початок прийому</label><input type="time" id="admin-od-start" value="09:00"></div><div class="special-date-field"><label>Кінець прийому</label><input type="time" id="admin-od-end" value="18:00"></div><button class="btn special-hours-btn" data-a="admin-sched-hours">Задати особливий графік</button></div></div>'+S.adminSch.overrides.map(o=>'<div class="card top"><span>'+fd(o.override_date)+' — '+(o.is_day_off?'вихідний':(o.intervals||[]).map(x=>x.start_time.slice(0,5)+'–'+x.end_time.slice(0,5)).join(', ')||((o.custom_start||'').slice(0,5)+'–'+(o.custom_end||'').slice(0,5)))+'</span><button class="chip" data-a="admin-sched-deloff" data-v="'+o.override_date+'">Скасувати</button></div>').join('');
}
function viewAdminAnalytics(){
  const a=S.analytics;
  const controls='<div class="card col analytics-filter"><div class="row"><label>Від<input type="date" id="analytics-from" value="'+esc(S.analyticsFrom||'')+'"></label><label>До<input type="date" id="analytics-to" value="'+esc(S.analyticsTo||'')+'"></label></div><button class="btn" data-a="analytics-apply">Застосувати період</button></div>';
  if(!a)return controls+'<div class="empty">Завантаження аналітики…</div>';
  const maxDay=Math.max(1,...a.by_day.map(x=>x.revenue));
  const days=a.by_day.slice(-31).map(x=>'<div class="analytics-bar-row"><small>'+fd(x.date)+'</small><div class="analytics-bar-track"><i style="width:'+Math.max(2,x.revenue/maxDay*100)+'%"></i></div><b>'+money(x.revenue)+'</b></div>').join('');
  const specs=a.by_specialist.map(x=>'<div class="card col analytics-row"><b>'+esc(x.name)+'</b><small>'+x.appointments+' записів · '+x.completed+' завершено</small><strong>'+money(x.revenue)+'</strong></div>').join('')||'<div class="empty">Немає даних за період.</div>';
  const services=a.by_service.map(x=>'<div class="card analytics-row"><div><b>'+esc(x.name)+'</b><small>'+x.appointments+' записів</small></div><strong>'+money(x.revenue)+'</strong></div>').join('')||'<div class="empty">Немає даних за період.</div>';
  return controls+'<div class="grid admin-stats"><div class="card col"><b>'+a.total+'</b><small>Усього записів</small></div><div class="card col"><b>'+money(a.revenue)+'</b><small>Дохід</small></div><div class="card col"><b>'+a.status.completed+'</b><small>Завершено</small></div><div class="card col"><b>'+a.cancellation_rate+'%</b><small>Скасування</small></div><div class="card col"><b>'+a.no_show_rate+'%</b><small>Неявки</small></div></div><div class="card col"><div class="section-head"><h3>Дохід за днями</h3></div>'+(days||'<div class="empty">Немає доходу за цей період.</div>')+'</div><h3>Результати спеціалістів</h3>'+specs+'<h3>Популярність послуг</h3>'+services+'<button class="btn" data-a="analytics-csv">Експортувати CSV для Excel</button>';
}
function viewSupport(){
  if(S.me?.user?.role==='moderator')return '<section class="support-page"><h2>Технічна підтримка</h2><p class="hint">Черга звернень користувачів. Відповідайте на звернення та оновлюйте їхній статус.</p>'+viewAdminSupport()+'</section>';
  const rows=S.supportTickets||[];
  const labels={open:'Нове',in_progress:'У роботі',resolved:'Вирішено',closed:'Закрито'};
  const cards=rows.map(t=>'<article class="card col support-ticket"><div class="top"><b>'+esc(t.subject)+'</b><span class="support-status '+esc(t.status)+'">'+labels[t.status]+'</span></div><small>'+({complaint:'Скарга',bug:'Помилка в застосунку',booking:'Проблема із записом',payment:'Оплата',account:'Акаунт',other:'Інше'}[t.category]||'Інше')+' · '+new Date(t.created_at).toLocaleString('uk-UA')+'</small><p>'+esc(t.message)+'</p>'+(t.admin_reply?'<div class="support-reply"><b>Відповідь підтримки</b><p>'+esc(t.admin_reply)+'</p></div>':'')+'</article>').join('');
  return '<section class="support-page"><span class="eyebrow">MASAJ · ДОПОМОГА</span><h2>Технічна підтримка</h2><p class="hint">Повідомте про помилку, проблему із записом або залиште скаргу. Адміністратор розгляне звернення та відповість тут.</p><form id="support-form" class="card col support-form"><label>Тип звернення<select id="support-category"><option value="bug">Помилка в застосунку</option><option value="complaint">Скарга</option><option value="booking">Проблема із записом</option><option value="payment">Оплата</option><option value="account">Проблема з акаунтом</option><option value="other">Інше питання</option></select></label><label>Тема<input id="support-subject" maxlength="120" minlength="3" required placeholder="Коротко опишіть проблему"></label><label>Деталі<textarea id="support-message" rows="5" maxlength="5000" minlength="10" required placeholder="Що сталося? Які дії призвели до проблеми? Якщо є текст помилки — додайте його."></textarea></label><button class="btn" type="submit">Надіслати звернення</button></form><h3>Мої звернення</h3>'+(cards||'<div class="empty">Ви ще не надсилали звернень.</div>')+'</section>';
}
function viewAdminSupport(){
  const rows=S.adminSupport||[],labels={open:'Нове',in_progress:'У роботі',resolved:'Вирішено',closed:'Закрито'};
  const filters=[['all','Усі'],['open','Нові'],['in_progress','У роботі'],['resolved','Вирішені'],['closed','Закриті']];
  return '<div class="seg">'+filters.map(([v,l])=>'<button class="'+(S.supportFilter===v?'on':'')+'" data-a="support-filter" data-v="'+v+'">'+l+'</button>').join('')+'</div>'+(rows.map(t=>'<article class="card col support-ticket"><div class="top"><b>'+esc(t.subject)+'</b><span class="support-status '+t.status+'">'+labels[t.status]+'</span></div><small>'+esc(t.author)+' · TG '+esc(t.telegram_id||'—')+' · '+esc(t.phone||'телефон не вказано')+'</small><small>'+({complaint:'Скарга',bug:'Помилка',booking:'Запис',payment:'Оплата',account:'Акаунт',other:'Інше'}[t.category]||t.category)+' · '+new Date(t.created_at).toLocaleString('uk-UA')+'</small><p>'+esc(t.message)+'</p>'+(t.admin_reply?'<div class="support-reply"><b>Попередня відповідь</b><p>'+esc(t.admin_reply)+'</p></div>':'')+'<label>Відповідь<textarea id="support-reply-'+t.id+'" rows="3" maxlength="5000" placeholder="Відповідь користувачу">'+esc(t.admin_reply||'')+'</textarea></label><label>Статус<select id="support-status-'+t.id+'">'+[['open','Нове'],['in_progress','У роботі'],['resolved','Вирішено'],['closed','Закрито']].map(([v,l])=>'<option value="'+v+'" '+(t.status===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><button class="btn" data-a="support-reply" data-id="'+t.id+'">Зберегти відповідь і статус</button></article>').join('')||'<div class="empty">Звернень у цій категорії немає.</div>');
}
function viewAdmin(){
  if(!isAdmin())return '<div class="empty">Недостатньо прав.</div>';
  const a=S.admin;if(!a)return '<div class="empty">Завантаження адмін-панелі…</div>';
  let body='';
  if(S.at==='appointments')body=viewAdminAppointments();
  if(S.at==='schedules')body=viewAdminSchedule();
  if(S.at==='specialist-services')body=viewAdminSpecialistServices();
  if(S.at==='analytics')body=viewAdminAnalytics();
  if(S.at==='support')body=viewAdminSupport();
  if(S.at==='reviews')body=(S.adminReviews||[]).map(r=>'<div class="card col"><div class="top"><b>'+esc(r.specialists?.display_name||'Спеціаліст')+'</b><span class="specialist-rating">'+('★'.repeat(r.rating))+'</span></div><small>'+new Date(r.created_at).toLocaleString('uk-UA')+' · '+(r.is_published?'Опублікований':'Прихований')+'</small><p>'+esc(r.comment||'Без текстового коментаря')+'</p><button class="chip" data-a="review-visibility" data-id="'+r.id+'" data-published="'+(r.is_published?'1':'0')+'">'+(r.is_published?'Приховати':'Опублікувати')+'</button></div>').join('')||'<div class="empty">Відгуків поки немає.</div>';
  if(S.at==='overview')body='<div class="grid admin-stats"><div class="card col"><b>'+a.specialists.length+'</b><small>Майстрів</small></div><div class="card col"><b>'+a.services.length+'</b><small>Послуг</small></div><div class="card col"><b>'+a.users.length+'</b><small>Користувачів</small></div></div><p class="hint">Дані оновлюються із сервера. Доступ до змін контролюється сервером.</p>';
  if(S.at==='specialists')body=(S.editSpec!==undefined?specialistForm(S.editSpec||{}):'<button class="btn" data-a="new-spec">+ Додати спеціаліста</button>')+a.specialists.map(p=>'<div class="card top"><div><b>'+esc(p.display_name)+'</b><small>'+(p.is_active?'Активний':'Вимкнений')+' · '+(p.telegram_id?'TG '+esc(p.telegram_id):'без Telegram ID')+'</small><small>'+p.service_ids.length+' послуг</small></div><div class="row"><button class="chip" data-a="edit-spec" data-id="'+p.id+'">Редагувати профіль</button>'+(p.is_active?'<button class="chip danger" data-a="delete-spec" data-id="'+p.id+'">Видалити</button>':'')+'</div></div>').join('');
  if(S.at==='services')body=(S.editSvc!==undefined?serviceForm(S.editSvc||{}):'<button class="btn" data-a="new-service">+ Додати послугу</button>')+a.services.map(s=>{const links=(S.adminServiceAssignments||[]).filter(row=>row.service_id===s.id);const linked=links.length?'<ul class="catalog-specialist-list">'+links.map(row=>'<li><span>'+esc(row.specialist_name)+'</span><span class="availability '+(row.is_active?'available':'paused')+'">'+(row.is_active?'Активна':'Призупинена')+'</span></li>').join('')+'</ul>':'<small class="catalog-no-specialists">Не призначена жодному спеціалісту</small>';return '<div class="card col admin-catalog-service"><div class="top"><div><b>'+esc(s.title)+'</b><small>'+s.duration_minutes+' хв · '+money(s.price)+' · '+(s.is_active?'У каталозі':'Вимкнена в каталозі')+'</small></div><div class="row"><button class="chip" data-a="edit-service" data-id="'+s.id+'">Змінити</button><button class="chip danger" data-a="admin-service-delete" data-id="'+s.id+'">Видалити</button></div></div><div class="catalog-assignment-info"><b>Підключення до спеціалістів ('+links.length+')</b>'+linked+'</div><button class="chip" data-a="catalog-manage-assignments" data-id="'+s.id+'">Керувати призначеннями</button></div>'}).join('');
  if(S.at==='users')body='<div class="hint">Показано до 300 останніх користувачів.</div>'+a.users.map(u=>'<div class="card col"><b>'+esc(u.full_name||u.username||('Telegram '+u.telegram_id))+'</b><small>TG ID: '+esc(u.telegram_id)+' · '+esc(u.phone||'телефон не вказано')+'</small><div class="row"><select data-role-user="'+u.telegram_id+'">'+[['patient','Клієнт'],['specialist','Майстер'],['moderator','Модератор'],['admin','Адміністратор']].map(([v,t])=>'<option value="'+v+'" '+(u.role===v?'selected':'')+'>'+t+'</option>').join('')+'</select><button class="chip" data-a="save-role" data-id="'+u.telegram_id+'">Зберегти роль</button></div></div>').join('');
  if(S.at==='audit')body=(S.audit||[]).map(x=>'<div class="card col"><b>'+esc(x.action)+'</b><small>'+new Date(x.created_at).toLocaleString('uk-UA')+' · TG '+esc(x.actor_telegram_id||'—')+'</small><small>'+esc(x.target_id||'')+' · '+esc(JSON.stringify(x.details||{}))+'</small></div>').join('')||'<div class="empty">Журнал порожній.</div>';
  return '<h2>Адміністрування</h2>'+adminTabs()+body;
}


function legalFooter(){
  return '<button class="legal-footer-link" data-a="legal-open"><span><b>Документи та правила</b><small>Умови користування · Конфіденційність · Права</small></span><span aria-hidden="true">→</span></button><div class="legal-copyright">© 2026 · MASSAGE REESTR. Усі права захищені.</div>';
}
function viewLegal(){
  const back='<button class="chip" data-a="legal-back">← Назад</button>';
  return '<section class="legal-page">'+back+
    '<div class="legal-hero"><span class="eyebrow">MASSAGE · REESTR</span><h1>Документи та правила</h1><p>Прозорі умови для клієнтів і спеціалістів. Ознайомтеся з документами перед використанням сервісу.</p><small>Редакція від 15 грудня 2026 року · Версія 1.0</small></div>'+
    '<details class="legal-document" open><summary><span>Користувацька угода</span><small>Правила для клієнтів</small></summary><div class="legal-copy">'+
    '<h3>1. Роль сервісу</h3><p>Сервіс є інформаційно-технічною платформою для пошуку спеціалістів, перегляду послуг і організації запису. Якщо інше прямо не зазначено, адміністрація не є виконавцем масажних послуг, роботодавцем спеціаліста, медичним закладом, представником або агентом спеціаліста та не укладає замість нього договір про надання послуг.</p>'+
    '<h3>2. Самостійність спеціаліста</h3><p>Послугу надає обраний клієнтом спеціаліст від власного імені та під власну відповідальність. Спеціаліст самостійно визначає перелік і зміст послуг, ціну, тривалість, графік, місце та умови прийому, а також вирішує, чи може прийняти конкретну заявку. Профіль у сервісі є інформаційною карткою і сам по собі не означає гарантії адміністрації щодо кваліфікації, результату або доступності спеціаліста.</p>'+
    '<h3>3. Запис і підтвердження</h3><p>Клієнт самостійно обирає послугу, спеціаліста, дату та час і надає коректні контактні дані. Надсилання заявки не гарантує прийом. Запис вважається погодженим після підтвердження спеціалістом у сервісі. Клієнт повинен перевірити повідомлення про підтвердження та погоджені умови.</p>'+
    '<h3>4. Оплата — чинний порядок</h3><p><b>На поточному етапі оплата здійснюється безпосередньо спеціалісту після особистої зустрічі та фактичного надання послуги:</b> готівкою або переказом на банківську картку спеціаліста. Кошти не сплачуються адміністрації через застосунок; сервіс не приймає і не зберігає оплату за сеанси. До початку процедури клієнт має уточнити у спеціаліста остаточну вартість і спосіб оплати. Питання щодо розрахунку, повернення оплати за фактично надану послугу або претензії до розрахунку вирішуються безпосередньо між клієнтом і спеціалістом відповідно до закону.</p>'+
    '<h3>5. Скасування та перенесення</h3><p>Клієнт може ініціювати перенесення не пізніше ніж за 2 години до початку запису. Спеціаліст може запропонувати перенесення у будь-який час, зокрема через хворобу, форс-мажор або іншу обґрунтовану обставину. Перенесення набуває чинності лише після підтвердження іншою стороною. Якщо клієнт не може прийти, він повинен повідомити спеціаліста якомога раніше. Неявка без повідомлення може враховуватися під час вирішення питання про подальше підтвердження записів, але сама по собі не створює автоматичного грошового штрафу.</p>'+
    '<h3>6. Здоров’я та безпека</h3><p>Клієнт повинен до початку процедури повідомити спеціаліста про відомі протипоказання, травми, алергії та інші обставини, які можуть вплинути на безпеку. Спеціаліст має право поставити уточнювальні запитання, відмовити в процедурі або припинити її, якщо є обґрунтований ризик. Масаж не замінює медичну діагностику, консультацію лікаря чи лікування. Клієнт не повинен приховувати важливу для безпеки інформацію.</p>'+
    '<h3>7. Поведінка та добросовісне використання</h3><p>Заборонені образи, погрози, домагання, дискримінація, спам, шахрайство, фальшиві заявки, видавання себе за іншу особу, спроби отримати чужі дані, втручання в роботу сервісу та використання платформи для незаконної діяльності. Клієнт зобов’язаний спілкуватися зі спеціалістом коректно та дотримуватися погодженого часу й умов зустрічі.</p>'+
    '<h3>8. Відгуки</h3><p>Відгуки мають стосуватися реального досвіду, бути правдивими та не містити погроз, образ, розголошення чужих персональних даних або завідомо неправдивих тверджень. Адміністрація може приховати відгук на час перевірки або видалити матеріал, що порушує правила чи закон. Це не позбавляє користувача права подати обґрунтовану скаргу через підтримку.</p>'+
    '<h3>9. Модерація та обмеження доступу</h3><p>Для захисту клієнтів, спеціалістів і стабільності сервісу адміністрація може перевіряти скарги, приховувати профілі або матеріали, тимчасово обмежувати функції чи блокувати облікові записи у разі порушення угоди, підозри шахрайства, загрози безпеці, незаконного контенту або зловживання сервісом. За можливості користувачу повідомляється причина та спосіб звернутися для перегляду рішення. У невідкладних випадках обмеження може бути застосоване без попередження.</p>'+
    '<h3>10. Межі відповідальності сервісу</h3><p>Адміністрація відповідає за власні дії та технічні функції платформи в межах законодавства, але не керує особистою зустріччю, методикою роботи спеціаліста, фактичним проведенням процедури або розрахунком між сторонами. Адміністрація не гарантує конкретного терапевтичного чи косметичного результату, безперервної роботи Telegram, інтернету або сторонніх платформ. Жодне положення угоди не виключає відповідальності, яку закон прямо покладає на адміністрацію, і не обмежує обов’язкові права споживача.</p>'+
    '<h3>11. Зміни сервісу та майбутня онлайн-оплата</h3><p>Функції, дизайн, порядок доступу та правила можуть оновлюватися. Якщо буде запроваджено передоплату або оплату в застосунку, до запуску буде опубліковано окремі умови щодо одержувача коштів, комісій, підтвердження платежу, скасування та повернення. До такого оголошення діє лише порядок оплати безпосередньо спеціалісту після зустрічі.</p>'+
    '<h3>12. Звернення та спори</h3><p>Технічні проблеми, питання облікового запису та скарги на роботу платформи можна передати через розділ «Тех.підтримка». Питання щодо змісту, безпечності, якості та оплати конкретної послуги насамперед адресуються спеціалісту. Права сторін та спори регулюються законодавством України.</p>'+
    '</div></details>'+
    '<details class="legal-document"><summary><span>Правила для спеціалістів</span><small>Умови розміщення та роботи на платформі</small></summary><div class="legal-copy">'+
    '<h3>1. Статус спеціаліста</h3><p>Спеціаліст використовує платформу самостійно та не стає працівником, партнером, агентом чи представником адміністрації лише через створення профілю. Якщо окремий письмовий договір не передбачає іншого, спеціаліст самостійно організовує свою діяльність, взаємодіє з клієнтом, приймає оплату та несе відповідальність за надання послуг.</p>'+
    '<h3>2. Достовірність профілю та кваліфікація</h3><p>Спеціаліст зобов’язаний надавати правдиві відомості про ім’я, досвід, освіту, кваліфікацію, документи, послуги, ціни та місце прийому. Заборонено завантажувати підроблені документи, використовувати чужі фото або заявляти про кваліфікацію, якої немає. Спеціаліст самостійно перевіряє, чи має право надавати обрані послуги, та отримує необхідну освіту, дозвільні документи, ліцензії або реєстрацію, якщо цього вимагає закон.</p>'+
    '<h3>3. Обов’язки під час роботи</h3><p>Спеціаліст зобов’язаний підтримувати актуальність графіка, своєчасно відповідати на заявки, повідомляти про зміни, дотримуватися професійної етики, санітарних і безпекових вимог та працювати в межах своєї компетенції. Він самостійно оцінює можливість безпечного проведення процедури та може відмовити за наявності обґрунтованих протипоказань або загрози.</p>'+
    '<h3>4. Вартість та розрахунки</h3><p>Спеціаліст самостійно встановлює та завчасно повідомляє клієнту ціну й можливі додаткові платежі. За чинною моделлю клієнт сплачує спеціалісту після особистої зустрічі та фактичного надання послуги готівкою або переказом на його картку. Спеціаліст самостійно відповідає за приймання коштів, підтвердження розрахунку, податкові та інші обов’язки, які покладає на нього закон. Адміністрація не утримує оплату за сеанси та не є платіжним агентом за цією моделлю.</p>'+
    '<h3>5. Записи, перенесення та неявки</h3><p>Спеціаліст зобов’язаний підтримувати актуальність доступного часу та не підтверджувати записи, які не може виконати. Він може запропонувати перенесення, але зміна часу потребує погодження клієнта. Про скасування або затримку слід повідомити якомога раніше. Спеціаліст не повинен вимагати неузгоджених платежів або штрафів.</p>'+
    '<h3>6. Дані клієнтів та комунікація</h3><p>Дані клієнта можна використовувати лише для обробки заявки, підготовки та надання послуги, виконання законних обов’язків і розгляду звернень. Заборонено продавати, передавати стороннім або використовувати контактні дані для небажаної реклами. Необхідно зберігати конфіденційність листування та не публікувати фото, відгуки чи історії клієнта без належної правової підстави та необхідної згоди.</p>'+
    '<h3>7. Матеріали спеціаліста</h3><p>Спеціаліст зберігає права на власні фото, тексти та документи. Розміщуючи їх, він надає сервісу невиключний, безоплатний дозвіл використовувати, відображати, технічно змінювати розмір і поширювати ці матеріали лише настільки, наскільки це потрібно для роботи, реклами профілю та просування сервісу. Спеціаліст підтверджує, що має права та дозволи на завантажені матеріали.</p>'+
    '<h3>8. Модерація профілю</h3><p>Адміністрація може перевіряти профілі та документи, запитувати уточнення, тимчасово приховувати профіль або зупиняти прийом нових заявок у разі неповних чи сумнівних відомостей, скарг, ризиків для безпеки, порушення правил або закону. У разі серйозного чи повторного порушення доступ може бути припинений. За можливості спеціалісту надається причина та можливість звернутися до підтримки.</p>'+
    '<h3>9. Відсутність гарантій потоку клієнтів</h3><p>Адміністрація не гарантує певної кількості заявок, доходу, завантаженості, позиції в каталозі або безперервної доступності платформи. Розміщення профілю не є гарантією працевлаштування чи медичного схвалення спеціаліста адміністрацією.</p>'+
    '<h3>10. Припинення користування</h3><p>Спеціаліст може звернутися до адміністрації для припинення розміщення профілю. Адміністрація може обмежити або припинити доступ з підстав, передбачених угодою та законом. Наявні підтверджені записи слід узгодити з клієнтами до припинення роботи, якщо це можливо.</p>'+
    '</div></details>'+
    '<details class="legal-document"><summary><span>Політика конфіденційності</span><small>Які дані використовуються і для чого</small></summary><div class="legal-copy">'+
    '<h3>1. Дані, які можуть оброблятися</h3><p>Для роботи сервісу можуть оброблятися Telegram ID та ім’я профілю, номер телефону й ім’я, які надає користувач, відомості про записи, обрані послуги, листування в межах запису, звернення до підтримки, відгуки, а для спеціалістів — дані профілю, графік, фото та документи про кваліфікацію.</p>'+
    '<h3>2. Мета використання</h3><p>Дані використовуються для створення й обслуговування облікового запису, організації записів, зв’язку клієнта зі спеціалістом, надсилання сервісних повідомлень, роботи підтримки, запобігання зловживанням, модерації, безпеки та виконання вимог закону.</p>'+
    '<h3>3. Передача та інфраструктура</h3><p>Мінімально необхідні дані про запис передаються обраному спеціалісту. Для роботи платформи використовуються Telegram як канал доступу та комунікації, а також технічна інфраструктура хостингу й бази даних. Дані можуть оброблятися такими постачальниками в обсязі, необхідному для надання послуг, із застосуванням їхніх умов та заходів безпеки. Дані можуть бути розкриті на законну вимогу компетентного органу.</p>'+
    '<h3>4. Дані про здоров’я</h3><p>Не надсилайте через вільні поля чату детальні медичні документи, діагнози чи інші чутливі відомості, якщо це не є необхідним. Інформацію про протипоказання повідомляйте спеціалісту безпосередньо та лише в обсязі, потрібному для безпечної процедури. Якщо сервіс запровадить окрему обробку даних про здоров’я, порядок і правова підстава мають бути пояснені окремо до збору таких даних.</p>'+
    '<h3>5. Строки зберігання та захист</h3><p>Дані зберігаються протягом часу, необхідного для цілей сервісу, підтримки, безпеки, вирішення спорів та виконання законних обов’язків. Адміністрація застосовує розумні технічні й організаційні заходи, однак не може гарантувати абсолютну безпеку передавання даних через інтернет або сторонні платформи.</p>'+
    '<h3>6. Права користувача</h3><p>Користувач може звернутися через розділ «Тех.підтримка» із запитом щодо доступу, виправлення, обмеження або видалення персональних даних у випадках і порядку, передбачених законодавством. Видалення окремих даних може бути обмежене необхідністю зберегти інформацію для виконання закону, захисту прав або розгляду спору.</p>'+
    '<h3>7. Контакт</h3><p>З питань персональних даних звертайтеся через вбудовану технічну підтримку сервісу. Перед публічним запуском власник сервісу має зазначити у цій політиці своє повне найменування або ПІБ, контакт для звернень та актуальні відомості про володільця персональних даних.</p>'+
    '</div></details>'+
    '<details class="legal-document"><summary><span>Авторські права та інтелектуальна власність</span><small>Захист матеріалів платформи</small></summary><div class="legal-copy">'+
    '<h3>Права на платформу</h3><p>© 2026 MASSAGE REESTR. Програмний код, оригінальні тексти, графічне оформлення, логотипи, структура та інші матеріали платформи охороняються законодавством України. Усі права належать відповідним правовласникам.</p><p>Без попереднього письмового дозволу правовласника забороняється копіювати, відтворювати, переробляти, поширювати або комерційно використовувати охоронювані матеріали платформи, крім випадків, прямо дозволених законом.</p><p>Користувачі та спеціалісти зберігають права на власні матеріали, які завантажують до сервісу, і відповідають за наявність дозволів на їх використання. Вони надають платформі лише обсяг прав, необхідний для показу та функціонування відповідного профілю.</p><p>Повідомлення про можливе порушення прав можна надіслати через технічну підтримку із зазначенням матеріалу, правовласника та підтвердження права.</p>'+
    '</div></details>'+
    '<div class="legal-contact"><b>Потрібна допомога?</b><p>Питання щодо роботи платформи або документів можна передати через розділ «Тех.підтримка».</p><button class="btn" data-a="legal-back">Повернутися до сервісу</button></div>'+
    '<p class="legal-disclaimer">Це опублікована інформаційна редакція правил, а не індивідуальний юридичний висновок. Перед масштабним комерційним запуском власнику сервісу необхідно перевірити документи з юристом і заповнити ідентифікаційні дані володільця персональних даних.</p>'+
    '</section>';
}

// ---------- shell ----------
let chatPollTimer=null;
function render(){
  if(!tg||!tg.initData){$('#app').innerHTML='<div class="empty">Відкрийте застосунок через Telegram-бота.</div>';$('#nav').innerHTML='';return}
  if(!S.cat||!S.me){$('#app').innerHTML='<div class="empty">Завантаження…</div>';return}
  const keep=document.activeElement&&document.activeElement.id;
  const hero='';
  const prog=S.tab=='book'?`<div class="prog">${[1,2,3,4].map(i=>`<i class="${i<=S.step?'on':''}"></i>`).join('')}</div>`:'';
  const pageContent=S.tab==='legal'?viewLegal():hero+prog+(S.tab=='book'?[viewStep1,viewStep2,viewStep3,viewStep4][S.step-1]():S.tab=='mine'?viewMine():S.tab=='admin'?viewAdmin():S.tab=='support'?viewSupport():viewCab());
  $('#app').innerHTML=S.chatId?viewChat():pageContent+(S.tab==='legal'?'':legalFooter());
  if(S.tab!='book')$('#app').style.paddingTop='16px';else $('#app').style.paddingTop='';
  $('#nav').innerHTML=[['book','Запис'],['mine','Мої записи'],...(isStaff()?[['cab','Кабінет']]:[]),['support','Тех.підтримка'],...(isAdmin()?[['admin','Адмін']]:[])].map(([k,t])=>`<button class="${S.tab==k?'on':''}" data-a="tab" data-v="${k}">${t}</button>`).join('');
  if(keep){const e=document.getElementById(keep);e&&e.focus()}
  const mb=tg.MainButton,bk=tg.BackButton;
  if(S.tab=='book'){
    const ready=S.step===1?false:S.step===2?!!S.svc:S.step===3?!!(S.date&&S.slot):true;
    mb.setText(S.step===2?'До календаря':S.step===3?'До контактів':'Підтвердити запис');
    if(S.step===1)mb.hide();else{mb.show();ready?mb.enable():mb.disable()}
    mb.color=ready?'#cbd5e1':'#65748a';mb.setParams({color:ready?'#cbd5e1':'#65748a',text_color:'#142033'});
    S.step>1?bk.show():bk.hide();
  }else{mb.hide();bk.hide()}
}
function act(a,d,el){
  hap();
  if(a==='geo-discover'){run(async()=>{const status=$('#geo-discover-status');if(status)status.textContent='Пошук…';await discoverNearbySettlements()})}
  else if(a==='mine-more'){S.minePage=(S.minePage||10)+10;render()}
  else if(a==='staff-more'){S.staffPage=(S.staffPage||10)+10;render()}
  else if(a==='staff-filter'&&['planned','completed','rejected','cancelled','transferred','all'].includes(d.v)){S.staffFilter=d.v;S.staffPage=10;render()}
  else if(a==='mine-filter'&&['planned','completed','rejected','cancelled','transferred','all'].includes(d.v)){S.mineFilter=d.v;S.minePage=10;render()}
  else if(a==='legal-open'){if(S.chatId){S.chatId=null;S.chatData=null;stopChatPolling()}S.legalReturn=S.tab;S.tab='legal';render()}
  else if(a==='legal-back'){S.tab=S.legalReturn&&S.legalReturn!=='legal'?S.legalReturn:'book';render()}
  else if(a=='tab'){if(S.chatId){S.chatId=null;S.chatData=null;stopChatPolling()}S.tab=d.v;if(S.tab=='mine')loadMine();else if(S.tab=='cab')loadCab();else if(S.tab=='support'){if(S.me.user.role==='moderator'){run(async()=>{S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;render()})}else{S.supportTickets=null;run(async()=>{S.supportTickets=(await api('/support/tickets')).tickets})}}else if(S.tab=='admin'){S.at='overview';S.editSpec=undefined;S.editSvc=undefined;loadAdmin()}else render()}
  else if(a==='admin-menu-open'){S.adminMenuOpen=true;render()}
  else if(a==='admin-menu-close'){S.adminMenuOpen=false;render()}
  else if(a=='atab'){S.adminMenuOpen=false;S.at=d.v;S.editSpec=undefined;S.editSvc=undefined;S.adminServiceRows=null;S.adminApps=null;loadAdmin()}
  else if(a==='support-filter'){S.supportFilter=d.v;if(S.me.user.role==='moderator')run(async()=>{S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;render()});else loadAdmin()}
  else if(a==='support-reply')run(async()=>{const admin_reply=$('#support-reply-'+d.id).value,status=$('#support-status-'+d.id).value;await api('/admin/support/reply',{id:d.id,admin_reply,status});S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;render();say('Відповідь і статус збережено')})
  else if(a=='admin-when'){S.adminWhen=d.v;S.adminApps=null;loadAdmin()}
  else if(a==='analytics-apply'){const from=$('#analytics-from').value,to=$('#analytics-to').value;if(!from||!to||from>to)return say('Перевірте дати');S.analyticsFrom=from;S.analyticsTo=to;S.analytics=null;loadAdmin()}
  else if(a==='analytics-csv'){const a=S.analytics;if(!a)return;const rows=[['Тип','Назва','Записів','Завершено','Дохід, грн'],...a.by_day.map(x=>['День',x.date,x.appointments,'',x.revenue]),...Object.entries(a.status).map(([k,v])=>['Статус',k,v,'','']),...a.by_specialist.map(x=>['Спеціаліст',x.name,x.appointments,x.completed,x.revenue]),...a.by_service.map(x=>['Послуга',x.name,x.appointments,'',x.revenue])];const csv='\\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\\r\\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='masaj-analytics-'+a.from+'-'+a.to+'.csv';link.click();URL.revokeObjectURL(url)}
  else if(a==='reviews-page')run(async()=>{const next=Math.max(1,Math.min(S.reviewPages,S.reviewPage+Number(d.v)));if(next!==S.reviewPage){await loadPublicReviews(next);render();$('#app').scrollIntoView({behavior:'smooth',block:'end'})}})
  else if(a==='review-submit')run(async()=>{const rating=Number($('#review-rating-'+d.id).value),comment=$('#review-comment-'+d.id).value;await api('/reviews',{appointment_id:d.id,rating,comment});S.mine=(await api('/appointments/mine')).appointments;await loadPublicReviews(1);say('Дякуємо за ваш відгук!')})
  else if(a==='review-visibility')run(async()=>{await api('/admin/review/visibility',{id:d.id,is_published:d.published!=='1'});S.adminReviews=(await api('/admin/reviews')).reviews})
  else if(a=='admin-sched-add'){const day=+d.day;S.adminScheduleDraft[day]=S.adminScheduleDraft[day]||[];if(S.adminScheduleDraft[day].length<5){const prev=S.adminScheduleDraft[day].at(-1);let start=prev?prev.end_time:'09:00';let [h,m]=start.split(':').map(Number);m+=30;h+=Math.floor(m/60);m%=60;start=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');let eh=Math.min(23,h+2);let end=String(eh).padStart(2,'0')+':00';if(end<=start)return say('На цей день більше немає вільного часу для інтервалу');S.adminScheduleDraft[day].push({start_time:start,end_time:end});render()}}
  else if(a=='admin-sched-del'){S.adminScheduleDraft[+d.day].splice(+d.index,1);render()}
  else if(a=='admin-sched-save')run(async()=>{const weekly=Object.keys(S.adminScheduleDraft).map(i=>({day_of_week:Number(i),intervals:S.adminScheduleDraft[i]}));await api('/staff/schedule',{specialist_id:S.adminScheduleId,weekly});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);say('Графік спеціаліста збережено')})
  else if(a=='admin-sched-off')run(async()=>{const date=$('#admin-od').value;if(!date)throw new Error('Оберіть дату');const r=await api('/staff/override',{specialist_id:S.adminScheduleId,date,is_day_off:true});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);if(r.existing_active_appointments)say('Увага: на цю дату вже є активні записи: '+r.existing_active_appointments+'. Їх потрібно обробити вручну.')})
  else if(a=='admin-sched-hours')run(async()=>{const date=$('#admin-od').value,start_time=$('#admin-od-start').value,end_time=$('#admin-od-end').value;if(!date)throw new Error('Оберіть дату');if(!start_time||!end_time||end_time<=start_time)throw new Error('Перевірте час початку та завершення');const r=await api('/staff/override',{specialist_id:S.adminScheduleId,date,is_day_off:false,intervals:[{start_time,end_time}]});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);if(r.existing_active_appointments)say('Увага: на цю дату вже є активні записи: '+r.existing_active_appointments+'. Їх потрібно обробити вручну.')})
  else if(a=='admin-sched-deloff')run(async()=>{await api('/staff/override/delete',{specialist_id:S.adminScheduleId,date:d.v});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId)})
  else if(a==='catalog-manage-assignments'){const row=(S.adminServiceAssignments||[]).find(x=>x.service_id===d.id);S.adminSpecId=row?.specialist_id||S.admin.specialists[0]?.id;S.at='specialist-services';loadAdmin()}
   else if(a=='admin-service-add')run(async()=>{await api('/admin/specialist-service/update',{specialist_id:S.adminSpecId,service_id:d.id,is_active:true});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services})
  else if(a=='admin-service-save')run(async()=>{const price=$('#asp-price-'+d.id).value,duration_minutes=$('#asp-duration-'+d.id).value,title=$('#asp-title-'+d.id).value,description=$('#asp-description-'+d.id).value,equipment_fee=$('#asp-equipment-fee-'+d.id).value,equipment_fee_title=$('#asp-equipment-title-'+d.id).value;await api('/admin/specialist-service/update',{specialist_id:S.adminSpecId,service_id:d.id,is_active:d.active==='1',price,duration_minutes,title,description,equipment_fee,equipment_fee_title});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services;S.adminServiceAssignments=(await Promise.all(S.admin.specialists.map(async p=>(await api('/admin/specialist-services?specialist_id='+p.id)).services.map(row=>({...row,specialist_id:p.id,specialist_name:p.display_name}))))).flat();say('Повні налаштування послуги збережено')})
  else if(a=='admin-service-toggle')run(async()=>{const price=$('#asp-price-'+d.id).value,duration_minutes=$('#asp-duration-'+d.id).value,title=$('#asp-title-'+d.id).value,description=$('#asp-description-'+d.id).value,equipment_fee=$('#asp-equipment-fee-'+d.id).value,equipment_fee_title=$('#asp-equipment-title-'+d.id).value;await api('/admin/specialist-service/update',{specialist_id:S.adminSpecId,service_id:d.id,is_active:d.active!=='1',price,duration_minutes,title,description,equipment_fee,equipment_fee_title});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services})
  else if(a=='admin-service-remove')tg.showConfirm('Відв’язати послугу від цього спеціаліста? Історія записів залишиться.',ok=>ok&&run(async()=>{await api('/admin/specialist-service/delete',{specialist_id:S.adminSpecId,service_id:d.id});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services}))
  else if(a=='admin-ok')run(async()=>{await api('/staff/decide',{id:d.id,decision:'confirm'});S.adminApps=(await api('/staff/appointments'+(S.adminWhen==='past'?'?when=past':''))).appointments})
  else if(a=='admin-no')rejectModal(d.id,true)
  else if(a=='new-spec'){S.editSpec=null;render()}
  else if(a=='delete-spec'){const p=S.admin.specialists.find(x=>x.id===d.id);if(p)tg.showConfirm('Видалити профіль спеціаліста «'+p.display_name+'» назавжди? Графік і прив’язки послуг також буде видалено. Якщо є історія записів, сервер не дозволить видалення.',ok=>ok&&run(async()=>{await api('/admin/specialist/delete',{id:d.id});S.editSpec=undefined;S.admin=await api('/admin/overview');say('Профіль спеціаліста видалено. Його Telegram-акаунт залишився звичайним пацієнтом.')}))}
  else if(a=='edit-spec'){S.editSpec=S.admin.specialists.find(x=>x.id===d.id);render()}
  else if(a=='new-service'){S.editSvc=null;render()}
  else if(a=='edit-service'){S.editSvc=S.admin.services.find(x=>x.id===d.id);render()}
  else if(a=='cancel-edit'){S.editSpec=undefined;S.editSvc=undefined;render()}
  else if(a=='admin-specialist-media-delete')tg.showConfirm('Видалити цей диплом або сертифікат із профілю?',ok=>ok&&run(async()=>{await api('/admin/specialist/media-delete',{specialist_id:d.id,path:d.path});S.admin=await api('/admin/overview');S.editSpec=S.admin.specialists.find(x=>x.id===d.id);say('Документ видалено')}))
  else if(a=='save-spec')run(async()=>{const service_ids=$('input[data-service]:checked').map(x=>x.dataset.service);await api('/admin/specialist',{id:d.id||undefined,display_name:$('#as-name').value,telegram_id:$('#as-tg').value||undefined,bio:$('#as-bio').value,experience_years:$('#as-exp').value||null,photo_url:$('#as-photo').value,credentials:$('#as-credentials').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),slot_step_minutes:$('#as-step').value,is_active:$('#as-active').checked,service_ids});S.editSpec=undefined;S.admin=await api('/admin/overview');say('Дані майстра збережено')})
  else if(a=='admin-service-delete')tg.showConfirm('Видалити цю послугу з каталогу та відключити її від усіх спеціалістів? Якщо є історія записів або доплат за інвентар, вона буде прихована, але історія збережеться.',ok=>ok&&run(async()=>{const result=await api('/admin/service/delete',{service_id:d.id});S.admin=await api('/admin/overview');S.cat=await api('/catalog');if(result.service_archived)say('Послугу приховано, історію збережено');else say('Послугу видалено')}))
  else if(a=='save-service')run(async()=>{await api('/admin/service',{id:d.id||undefined,title:$('#av-title').value,description:$('#av-desc').value,duration_minutes:$('#av-duration').value,price:$('#av-price').value,is_active:$('#av-active').checked});S.editSvc=undefined;S.admin=await api('/admin/overview');say('Послугу збережено')})
  else if(a=='save-role')run(async()=>{const role=$('select[data-role-user="'+d.id+'"]').value;await api('/admin/role',{telegram_id:d.id,role});S.admin=await api('/admin/overview');say('Роль користувача оновлено')})
  else if(a=='mode'){S.mode=d.v;render()}
  else if(a=='spec'){const p=S.cat.specialists.find(x=>x.id==d.id);if(!p)return;S.spec=p;S.svc=null;S.step=2;render()}
  else if(a=='svc'){const s=S.spec?.service_options?.find(x=>x.id===d.id);if(!s)return;S.svc=s;S.date=null;S.slot=null;S.slots=[];render()}
  else if(a=='back-spec'){S.step=1;S.svc=null;render()}
  else if(a=='back-service'){S.step=2;S.date=null;S.slot=null;S.slots=[];render()}
  else if(a=='month'){S.off=Math.max(0,Math.min(2,S.off+Number(d.v)));S.date=null;S.slot=null;S.slots=[];run(loadDays)}
  else if(a=='spec-scroll'){const track=$('#specialist-carousel');if(track)track.scrollBy({left:track.clientWidth*.86*Number(d.v),behavior:'smooth'})}
  else if(a=='date')run(async()=>{S.date=d.v;S.slot=null;S.slots=(await api(`/slots?specialist_id=${S.spec.id}&service_id=${S.svc.id}&date=${d.v}`)).slots});
  else if(a=='slot'){S.slot=d.v;render()}
  else if(a=='chat-open')run(async()=>{await openChat(d.id)});
  else if(a=='chat-close'){const wasStaff=!S.chatData?.appointment?.is_patient;S.chatId=null;S.chatData=null;S.chatDraft='';stopChatPolling();if(wasStaff)loadCab();else loadMine()}
  else if(a==='chat-delete-rejected')tg.showConfirm('Видалити всю переписку цього запису без можливості відновлення? Чат буде видалено одразу для вас і співрозмовника.',ok=>ok&&run(async()=>{await api('/chat/delete',{appointment_id:d.id});stopChatPolling();S.chatId=null;S.chatData=null;if(S.tab==='mine')S.mine=(await api('/appointments/mine')).appointments;else S.reqs=await fetchStaffAppointments();say('Переписку видалено для обох учасників')}))
  else if(a==='chat-close-for-all')tg.showConfirm('Закрити чат для обох учасників? Переписка стане недоступною для надсилання повідомлень і буде автоматично видалена через 3 дні.',ok=>ok&&run(async()=>{await api('/chat/close',{appointment_id:d.id});if(S.chatId===d.id){S.chatData=await api('/chat?appointment_id='+encodeURIComponent(d.id));stopChatPolling()}await api('/staff/appointments').then(x=>{S.reqs=x.appointments});render()}))
  else if(a=='chat-send')run(async()=>{const message=S.chatDraft.trim();if(!message)return;const id=S.chatId;await api('/chat/send',{appointment_id:id,message});S.chatDraft='';S.chatData=await api('/chat?appointment_id='+encodeURIComponent(id));render();const box=$('#chat-messages');if(box)box.scrollTop=box.scrollHeight});
  else if(a=='cancel')tg.showConfirm('Скасувати цей запис?',ok=>ok&&run(async()=>{await api('/appointments/cancel',{id:d.id});S.mine=(await api('/appointments/mine')).appointments}));
  else if(a=='ct'){S.ct=d.v;S.reqs=null;S.sch=null;S.staffServices=null;S.staffCalendar=null;S.staffStats=null;S.profile=null;S.serviceForm=false;loadCab()}
  else if(a==='appointment-complete'||a==='appointment-no-show')tg.showConfirm(a==='appointment-complete'?'Позначити процедуру як завершену?':'Позначити, що пацієнт не з’явився?',ok=>ok&&run(async()=>{await api('/staff/appointment-status',{id:d.id,status:a==='appointment-complete'?'completed':'no_show'});S.reqs=await fetchStaffAppointments();if(S.ct==='cal')S.staffCalendar=(await api('/staff/appointments')).appointments;if(S.ct==='stats')S.staffStats=await api('/staff/stats')}))
  else if(a==='share-earnings')run(async()=>{await api('/staff/profile',{share_earnings:!!d.v});S.staffStats=await api('/staff/stats');say('Налаштування приватності збережено')})
  else if(a==='profile-save')run(async()=>{const display_name=$('#profile-name').value.trim(),bio=$('#profile-bio').value,experience_years=$('#profile-exp').value,credentials=$('#profile-credentials').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(!display_name)throw new Error('Вкажи ім’я та прізвище');const region=$('#loc-region').value.trim(),district=$('#loc-district').value.trim(),settlement=$('#loc-settlement').value.trim(),studio=$('#loc-studio').checked,baseVisit=$('#loc-base-visit').checked,travelEnabled=$('#loc-travel').checked,radius=Number($('#loc-radius').value||0),feeMode=$('#loc-fee-mode').value,feeAmount=Number($('#loc-fee-amount').value||0);if((region||district||settlement)&&(!region||!settlement))throw new Error('Для основного місця вкажи область і населений пункт');if(settlement&&!studio&&!baseVisit)throw new Error('Для основного місця обери кабінет або виїзд');if(travelEnabled&&!baseVisit&&!$('#loc-additional').value.trim())throw new Error('Для виїзду додай хоча б один населений пункт');if(!Number.isFinite(feeAmount)||feeAmount<0||feeAmount>100000)throw new Error('Перевір суму доплати');const additional=$('#loc-additional').value.split(/\r?\n/).map(line=>line.split('|').map(x=>x.trim())).filter(x=>x[0]).map(x=>({settlement:x[0],district:x[1]||'',region:x[2]||region,mode:x[3]==='кабінет'?'studio':x[3]==='обидва'?'both':'visit'}));if(additional.some(x=>!x.region))throw new Error('Для кожного додаткового населеного пункту вкажи область');const exclude=$('#loc-excluded').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const location_settings={base:{region,district,settlement,studio,visit:baseVisit},travel:{enabled:travelEnabled,radius_km:radius,fee_mode:feeMode,fee_amount:feeAmount,exclude},additional};await api('/staff/profile',{display_name,bio,experience_years:experience_years||null,credentials,location_settings});S.profile=(await api('/staff/profile')).profile;S.cat=await api('/catalog');say('Профіль успішно оновлено')})
  else if(a==='profile-media-delete')tg.showConfirm('Видалити цей документ із публічного профілю?',ok=>ok&&run(async()=>{await api('/staff/profile/media-delete',{path:d.path});S.profile=(await api('/staff/profile')).profile;S.cat=await api('/catalog')}))
  else if(a=='staff-cal-month'){S.staffCalOff=Math.max(0,Math.min(5,(S.staffCalOff||0)+Number(d.v)));S.staffCalDate=null;render()}
  else if(a=='staff-cal-date'){S.staffCalDate=d.v;render()}
  else if(a=='service-form-open'){S.serviceForm=true;render()}
  else if(a=='service-form-close'){S.serviceForm=false;render()}
  else if(a=='service-create')run(async()=>{const title=$('#ss-title').value.trim(),description=$('#ss-desc').value,duration_minutes=Number($('#ss-duration').value),price=Number($('#ss-price').value),equipment_enabled=$('#ss-equipment-enabled').checked,equipment_fee=equipment_enabled?Number($('#ss-equipment-fee').value||0):0,equipment_fee_title=equipment_enabled?$('#ss-equipment-title').value.trim():'Індивідуальний інвентар';if(!title)throw new Error('Вкажи назву послуги');if(equipment_enabled&&(!Number.isFinite(equipment_fee)||equipment_fee<0))throw new Error('Вкажи коректну вартість інвентарю');const result=await api('/staff/service',{title,description,duration_minutes,price,equipment_enabled,equipment_fee,equipment_fee_title,specialist_id:spId()||undefined});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;S.cat=await api('/catalog');S.serviceForm=false;say(result.duplicate_warning?'Послугу додано. Увага: у тебе вже є послуга з такою назвою — перевір, чи це не дубль.':'Послугу додано')})
  else if(a=='service-edit'){S.serviceEditId=d.id;render()}
   else if(a=='service-edit-close'){S.serviceEditId=null;render()}
   else if(a=='service-edit-save')run(async()=>{const title=$('#se-title').value.trim(),description=$('#se-desc').value,duration_minutes=Number($('#se-duration').value),price=Number($('#se-price').value),equipment_enabled=$('#se-equipment-enabled').checked,equipment_fee=equipment_enabled?Number($('#se-equipment-fee').value||0):0,equipment_fee_title=equipment_enabled?$('#se-equipment-title').value.trim():'Індивідуальний інвентар';if(!title)throw new Error('Вкажи назву послуги');if(!Number.isFinite(price)||price<0||!Number.isInteger(duration_minutes)||duration_minutes<5||duration_minutes>480)throw new Error('Перевір ціну та тривалість');if(equipment_enabled&&(!Number.isFinite(equipment_fee)||equipment_fee<0))throw new Error('Вкажи коректну вартість інвентарю');await api('/staff/service/update',{service_id:d.id,specialist_id:spId()||undefined,title,description,duration_minutes,price,equipment_fee,equipment_fee_title});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;S.serviceEditId=null;S.cat=await api('/catalog');say('Послугу оновлено')})
   else if(a=='service-toggle')run(async()=>{await api('/staff/service/update',{service_id:d.id,is_active:d.v==='1',specialist_id:spId()||undefined});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services})
  else if(a=='service-remove')tg.showConfirm('Прибрати цю послугу зі свого переліку? Якщо її не використовує інший спеціаліст, вона зникне з каталогу. Історія записів, якщо вона є, збережеться.',ok=>ok&&run(async()=>{const result=await api('/staff/service/delete',{service_id:d.id,specialist_id:spId()||undefined});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;S.cat=await api('/catalog');if(result.service_deleted)say('Послугу видалено з каталогу');else if(result.service_archived)say('Послугу приховано, історію записів збережено')}))
  else if(a=='sched-add'){const day=+d.day;S.scheduleDraft[day]=S.scheduleDraft[day]||[];if(S.scheduleDraft[day].length<5){const prev=S.scheduleDraft[day].at(-1);let start=prev?prev.end_time:'09:00';let [h,m]=start.split(':').map(Number);m+=30;h+=Math.floor(m/60);m%=60;start=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');let eh=Math.min(23,h+2);let end=String(eh).padStart(2,'0')+':00';if(end<=start)return say('На цей день більше немає вільного часу для інтервалу');S.scheduleDraft[day].push({start_time:start,end_time:end});render()}}
  else if(a=='sched-del'){S.scheduleDraft[+d.day].splice(+d.index,1);render()}
  else if(a==='reschedule-propose')openRescheduleRequestModal(d.id)
  else if(a==='reschedule-respond')tg.showConfirm(d.v==='accept'?'Погодити запропонований час? Після підтвердження запис буде перенесено.':'Відхилити пропозицію? Поточний час запису залишиться без змін.',ok=>ok&&run(async()=>{await api('/appointments/reschedule-request/respond',{id:d.id,decision:d.v});if(S.tab==='mine')S.mine=(await api('/appointments/mine')).appointments;else{S.reqs=await fetchStaffAppointments();if(S.ct==='cal')S.staffCalendar=S.reqs;}render();say(d.v==='accept'?'Перенесення погоджено':'Пропозицію відхилено')}))
  else if(a=='ok')run(async()=>{await api('/staff/decide',{id:d.id,decision:'confirm'});S.reqs=await fetchStaffAppointments()});
  else if(a=='no')rejectModal(d.id);
  else if(a=='save')run(async()=>{const weekly=Object.keys(S.scheduleDraft).map(i=>({day_of_week:Number(i),intervals:S.scheduleDraft[i]}));await api('/staff/schedule',{specialist_id:spId()||undefined,weekly});S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));say('Графік збережено')});
  else if(a=='off')run(async()=>{const v=$('#od').value;if(!v)throw new Error('Оберіть дату');
    const r=await api('/staff/override',{specialist_id:spId()||undefined,date:v,is_day_off:true});
    S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));
    if(r.existing_active_appointments)say(`Увага: на цю дату вже є активних записів: ${r.existing_active_appointments}. Їх потрібно обробити вручну.`)});
  else if(a=='off-hours')run(async()=>{const v=$('#od').value,start_time=$('#od-start').value,end_time=$('#od-end').value;if(!v)throw new Error('Оберіть дату');if(!start_time||!end_time||end_time<=start_time)throw new Error('Перевірте час початку та завершення');const r=await api('/staff/override',{specialist_id:spId()||undefined,date:v,is_day_off:false,intervals:[{start_time,end_time}]});S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));if(r.existing_active_appointments)say(`Увага: на цю дату вже є активних записів: ${r.existing_active_appointments}. Їх потрібно обробити вручну.`)});
  else if(a=='deloff')run(async()=>{await api('/staff/override/delete',{specialist_id:spId()||undefined,date:d.v});S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''))});
}
document.addEventListener('submit',e=>{if(e.target.id==='support-form'){e.preventDefault();run(async()=>{const result=await api('/support/tickets',{category:$('#support-category').value,subject:$('#support-subject').value,message:$('#support-message').value});$('#support-form').reset();S.supportTickets=(await api('/support/tickets')).tickets;say('Звернення №'+result.ticket.id.slice(0,8)+' надіслано. Дякуємо!')})}else if(e.target.id==='chat-form'){e.preventDefault();act('chat-send',{},e.target)}});
document.addEventListener('keydown',e=>{if(e.target.id==='chat-input'&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();act('chat-send',{},e.target)}});
document.addEventListener('click',e=>{const t=e.target.closest('[data-a]');if(t&&t.tagName!=='SELECT')act(t.dataset.a,t.dataset,t)});
document.addEventListener('change',e=>{if(e.target.id==='booking-location'){S.locationFilter=e.target.value;render()}else if(e.target.id==='ss-equipment-enabled'){const fields=$('#ss-equipment-fields');if(fields)fields.hidden=!e.target.checked}else if(e.target.id==='se-equipment-enabled'){const fields=$('#se-equipment-fields');if(fields)fields.hidden=!e.target.checked}else if(e.target.id==='share-earnings')act('share-earnings',{v:e.target.checked?'1':''});else if(e.target.id==='admin-specialist-photo-file'){const file=e.target.files?.[0];if(file)run(async()=>{if(!window.tus?.Upload)throw new Error('Не вдалося завантажити модуль завантаження. Оновіть сторінку.');if(file.size>50*1024*1024)throw new Error('Файл перевищує 50 МБ');if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Підтримуються JPG, PNG або WEBP');const specialistId=$('[data-a="save-spec"]')?.dataset.id;if(!specialistId)throw new Error('Спочатку збережіть профіль спеціаліста');const signed=await api('/admin/specialist/photo/upload/sign',{specialist_id:specialistId,file_name:file.name,mime_type:file.type,size:file.size});await new Promise((resolve,reject)=>{const upload=new window.tus.Upload(file,{endpoint:'https://fzhhiwyyvvzmakmhumdj.storage.supabase.co/storage/v1/upload/resumable',headers:{'x-signature':signed.token},metadata:{bucketName:'specialist-assets',objectName:signed.path,contentType:file.type,cacheControl:'3600'},chunkSize:6*1024*1024,retryDelays:[0,3000,5000,10000,20000],removeFingerprintOnSuccess:true,onError:reject,onSuccess:resolve});upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start()}).catch(reject)});const result=await api('/admin/specialist/photo/upload/complete',{specialist_id:specialistId,path:signed.path,file_name:file.name,mime_type:file.type});$('#as-photo').value=result.url;const preview=$('#as-photo-preview');if(preview){if(preview.tagName==='IMG')preview.src=result.url;else{const img=document.createElement('img');img.id='as-photo-preview';img.alt='Фото спеціаліста';img.src=result.url;preview.replaceWith(img)}}say('Фото завантажено. Натисніть «Зберегти», щоб завершити редагування профілю')});e.target.value=''}else if(e.target.id==='admin-specialist-certificate-files'){const files=[...(e.target.files||[])];if(files.length)run(async()=>{if(!window.tus?.Upload)throw new Error('Не вдалося завантажити модуль відновлюваного завантаження. Оновіть сторінку.');const specialistId=$('[data-a="save-spec"]')?.dataset.id;if(!specialistId)throw new Error('Спочатку збережіть профіль спеціаліста');for(const file of files){if(file.size>50*1024*1024)throw new Error('Файл '+file.name+' перевищує 50 МБ');if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))throw new Error('Підтримуються JPG, PNG, WEBP та PDF');const signed=await api('/admin/specialist/media/upload/sign',{specialist_id:specialistId,file_name:file.name,mime_type:file.type,size:file.size});await new Promise((resolve,reject)=>{const upload=new window.tus.Upload(file,{endpoint:'https://fzhhiwyyvvzmakmhumdj.storage.supabase.co/storage/v1/upload/resumable',headers:{'x-signature':signed.token},metadata:{bucketName:'specialist-assets',objectName:signed.path,contentType:file.type,cacheControl:'3600'},chunkSize:6*1024*1024,retryDelays:[0,3000,5000,10000,20000],removeFingerprintOnSuccess:true,onError:reject,onSuccess:resolve});upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start()}).catch(reject)});await api('/admin/specialist/media/upload/complete',{specialist_id:specialistId,path:signed.path,file_name:file.name,mime_type:file.type})}S.admin=await api('/admin/overview');S.editSpec=S.admin.specialists.find(x=>x.id===specialistId);say('Документи завантажено')});e.target.value=''}else if(e.target.id==='profile-photo-file'||e.target.id==='profile-certificate-files'){const files=[...(e.target.files||[])],kind=e.target.id==='profile-photo-file'?'photo':'certificate';if(files.length)run(async()=>{if(!window.tus?.Upload)throw new Error('Не вдалося завантажити модуль відновлюваного завантаження. Оновіть сторінку.');for(const file of files){if(file.size>50*1024*1024)throw new Error('Файл '+file.name+' перевищує 50 МБ');const signed=await api('/staff/profile/upload/sign',{kind,file_name:file.name,mime_type:file.type,size:file.size});await new Promise((resolve,reject)=>{const upload=new window.tus.Upload(file,{endpoint:'https://fzhhiwyyvvzmakmhumdj.storage.supabase.co/storage/v1/upload/resumable',headers:{'x-signature':signed.token},metadata:{bucketName:'specialist-assets',objectName:signed.path,contentType:file.type,cacheControl:'3600'},chunkSize:6*1024*1024,retryDelays:[0,3000,5000,10000,20000],removeFingerprintOnSuccess:true,onError:reject,onSuccess:resolve});upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start()}).catch(reject)});await api('/staff/profile/upload/complete',{kind,path:signed.path,file_name:file.name,mime_type:file.type})}S.profile=(await api('/staff/profile')).profile;S.cat=await api('/catalog');say('Файл завантажено')});e.target.value=''}else if(e.target.dataset.a==='mine-filter'){S.mineFilter=e.target.value;S.minePage=10;render()}else if(e.target.dataset.a=='tsp'){S.tsp=e.target.value;S.sch=null;S.staffServices=null;S.staffCalendar=null;S.staffCalDate=null;S.staffCalOff=0;loadCab()}else if(e.target.dataset.a==='admin-service-specialist'){S.adminSpecId=e.target.value;S.adminServiceRows=null;loadAdmin()}else if(e.target.dataset.a==='admin-schedule-specialist'){S.adminScheduleId=e.target.value;S.adminSch=null;loadAdmin()}});
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.sched){const d=+t.dataset.day,i=+t.dataset.index;if(!S.scheduleDraft[d])return;S.scheduleDraft[d][i][t.dataset.sched==='start'?'start_time':'end_time']=t.value}if(t.dataset.adminSched){const d=+t.dataset.day,i=+t.dataset.index;if(!S.adminScheduleDraft?.[d]?.[i])return;S.adminScheduleDraft[d][i][t.dataset.adminSched==='start'?'start_time':'end_time']=t.value}});
document.addEventListener('input',e=>{
  if(e.target.id==='chat-input')S.chatDraft=e.target.value;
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
    const [me,cat]=await Promise.all([api('/me'),api('/catalog'),loadPublicReviews(1)]);
    S.me=me;S.cat=cat;S.f.name=me.user.full_name||'';if(me.user.phone)S.f.phone=mask(me.user.phone);
  }catch(e){$('#app').innerHTML=`<div class="empty">${esc(e.message)}</div>`;return}
  render();
})();
