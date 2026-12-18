(function(root){
  function createAdminArea({state,api,run,escapeHtml,formatDate,money,statusLabels,rescheduleControls}){
    const S=state,esc=escapeHtml,fd=formatDate,ST=statusLabels;
    const isAdmin=()=>S.me?.user?.role==='admin';
    function loadAdmin(){return run(async()=>{
      S.admin=await api('/admin/overview');S.admin=S.admin&&typeof S.admin==='object'?S.admin:{};S.admin.specialists=Array.isArray(S.admin.specialists)?S.admin.specialists:[];S.admin.services=Array.isArray(S.admin.services)?S.admin.services:[];S.admin.users=Array.isArray(S.admin.users)?S.admin.users:[];
      if(S.at==='audit')S.audit=(await api('/admin/audit?limit=100')).logs;
      if(S.at==='reviews')S.adminReviews=(await api('/admin/reviews')).reviews;
      if(S.at==='referrals')S.adminReferrals=(await api('/admin/referrals')).referrals;
      if(S.at==='partners'){
        const [applications,profiles]=await Promise.all([api('/admin/partner-applications'),api('/admin/partner-profiles')]);
        S.adminPartnerApplications=Array.isArray(applications.applications)?applications.applications:[];
        S.adminPartnerProfiles=Array.isArray(profiles.profiles)?profiles.profiles:[];
      }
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
        const all=await Promise.all((S.admin.specialists||[]).map(async p=>({specialist_id:p.id,rows:(await api('/admin/specialist-services?specialist_id='+p.id)).services})));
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
          S.adminScheduleDraft={};for(let d=0;d<7;d++)S.adminScheduleDraft[d]=(Array.isArray(S.adminSch.weekly)?S.adminSch.weekly:[]).filter(x=>x.day_of_week===d).map(x=>({start_time:x.start_time.slice(0,5),end_time:x.end_time.slice(0,5)}));
        }else{S.adminSch=null;S.adminScheduleDraft={};}
      }
    })}
    function adminTabs(){
      const groups=[
        ['Головне','Загальна інформація та показники',[['overview','Огляд'],['analytics','Аналітика']]],
        ['Записи та розклад','Керування прийомами й робочим часом',[['appointments','Усі записи'],['schedules','Графіки майстрів']]],
        ['Спеціалісти та послуги','Персонал, призначення послуг і каталог',[['specialists','Майстри'],['specialist-services','Послуги майстрів'],['services','Каталог послуг']]],
        ['Відгуки та підтримка','Зворотний зв’язок від користувачів',[['reviews','Відгуки'],['support','Технічна підтримка']]],
        ['Партнери та реферали','Партнерські заявки, профілі та рекомендаційна програма',[['partners','Партнери'],['referrals','Реферальна програма']]],
        ['Користувачі та система','Облікові записи й історія дій',[['users','Користувачі'],['audit','Журнал дій']]],
        ['Архів','Приховані з робочого переліку спеціалісти',[['archive','Архів спеціалістів']]]
      ];
      const active=groups.find(g=>g[2].some(x=>x[0]===S.at));
      return '<div class="admin-toolbar"><div><small>РОЗДІЛ АДМІНІСТРУВАННЯ</small><b>'+(active?active[0]:'Головне')+'</b><span>'+(active?active[1]:'Керування застосунком')+'</span></div><button class="admin-menu-trigger" data-a="admin-menu-open">☰ Розділи</button></div>'+
      (S.adminMenuOpen?'<div class="admin-drawer-backdrop" data-a="admin-menu-close"></div><aside class="admin-drawer"><div class="admin-drawer-head"><div><small>MASAJ · ADMIN</small><b>Навігація</b></div><button data-a="admin-menu-close">✕</button></div>'+
      groups.map(g=>'<section class="admin-nav-group"><b>'+g[0]+'</b><small>'+g[1]+'</small>'+g[2].map(([k,v])=>'<button class="admin-nav-link '+(S.at===k?'active':'')+'" data-a="atab" data-v="'+k+'"><span>'+(k==='overview'?'⌂':k==='analytics'?'▥':k==='appointments'?'▣':k==='schedules'?'◷':k==='specialists'?'♙':k==='specialist-services'?'◇':k==='services'?'▤':k==='reviews'?'★':k==='support'?'☏':k==='users'?'♧':k==='archive'?'▣':'≡')+'</span>'+v+(S.at===k?'<i>Відкрито</i>':'')+'</button>').join('')+'</section>').join('')+'</aside>':'');
    }
    function specialistForm(p={}){
      const ids=p.service_ids||[],loc=p.location_settings||{},base=loc.base||{},travel=loc.travel||{},additional=Array.isArray(loc.additional)?loc.additional:[],excluded=Array.isArray(travel.exclude)?travel.exclude:[];
      return '<div class="card col admin-form"><h3>'+(p.id?'Редагувати профіль спеціаліста':'Новий спеціаліст')+'</h3>'+
        '<input id="as-name" placeholder="Ім’я майстра" maxlength="100" value="'+esc(p.display_name||'')+'">'+
        '<input id="as-tg" inputmode="numeric" placeholder="Telegram ID (обов’язково для нового)" value="'+esc(p.telegram_id||'')+'">'+
        '<textarea id="as-bio" rows="2" maxlength="1000" placeholder="Опис">'+esc(p.bio||'')+'</textarea>'+
        '<input id="as-exp" type="number" min="0" max="80" placeholder="Досвід, років" value="'+(p.experience_years??'')+'">'+
        '<div class="profile-photo-editor admin-photo-editor">'+(p.photo_url?'<img id="as-photo-preview" src="'+esc(p.photo_url)+'" alt="Фото спеціаліста">':'<div class="profile-photo-placeholder" id="as-photo-preview">＋</div>')+'<div><b>Фото спеціаліста</b><small>JPG, PNG або WEBP · до 50 МБ</small><label class="btn profile-upload-label" for="admin-specialist-photo-file">Завантажити фото файлом</label><input id="admin-specialist-photo-file" type="file" accept="image/jpeg,image/png,image/webp" hidden></div></div><label>Або встав посилання на фото</label><input id="as-photo" placeholder="Посилання на фото" value="'+esc(p.photo_url||'')+'">'+
        '<label>Сертифікати та кваліфікації (назви — кожна з нового рядка)</label><textarea id="as-credentials" rows="3" maxlength="3000" placeholder="Сертифікат з класичного масажу&#10;Диплом...">'+esc((p.credentials||[]).join('\n'))+'</textarea>'+'<div class="admin-documents"><b>Файли дипломів і сертифікатів</b><small>Завантаж JPG, PNG, WEBP або PDF · до 50 МБ за файл</small><label class="btn profile-upload-label" for="admin-specialist-certificate-files">＋ Додати дипломи або сертифікати</label><input id="admin-specialist-certificate-files" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden>'+(Array.isArray(p.credentials_media)&&p.credentials_media.length?p.credentials_media.map(x=>'<div class="profile-document-row">'+(x.mime_type==='application/pdf'?'<span class="profile-doc-icon">📄</span>':'<img src="'+esc(x.url)+'" alt="">')+'<a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.name||'Документ')+'</a><button class="chip danger-text" data-a="admin-specialist-media-delete" data-id="'+p.id+'" data-path="'+esc(x.path)+'">Видалити</button></div>').join(''):'<div class="empty">Документи ще не додані.</div>')+'</div>'+
        '<section class="card col specialist-location-editor admin-location-editor"><h3>Місце роботи та виїзди</h3><div class="location-form-grid"><label>Область<input id="loc-region" maxlength="80" value="'+esc(base.region||'')+'" placeholder="Кіровоградська область"></label><label>Район<input id="loc-district" maxlength="100" value="'+esc(base.district||'')+'" placeholder="Голованівський район"></label><label>Основний населений пункт<input id="loc-settlement" maxlength="100" value="'+esc(base.settlement||'')+'" placeholder="Голованівськ"></label></div><label><input id="loc-studio" type="checkbox" '+(base.studio!==false?'checked':'')+'> Приймає у власному кабінеті</label><label><input id="loc-base-visit" type="checkbox" '+(base.visit?'checked':'')+'> Виїжджає до клієнта за основною адресою</label><label><input id="loc-travel" type="checkbox" '+(travel.enabled?'checked':'')+'> Дозволити виїзди в інші населені пункти</label><label>Орієнтовний радіус<select id="loc-radius">'+[0,10,20,30,50,75,100].map(n=>'<option value="'+n+'" '+(Number(travel.radius_km||0)===n?'selected':'')+'>'+(n?n+' км':'Не вказано')+'</option>').join('')+'</select></label><small class="hint">Радіус — орієнтир. Можна знайти населені пункти поблизу основної адреси.</small><button type="button" class="btn btn-secondary" data-a="geo-discover">⌖ Знайти населені пункти в радіусі</button><small id="geo-discover-status" class="hint" aria-live="polite"></small><label>Додаткові населені пункти<textarea id="loc-additional" rows="4" placeholder="Побузьке | Голованівський район | Кіровоградська область | виїзд">'+(Array.isArray(additional)?additional:[]).map(x=>[x.settlement,x.district,x.region,x.mode==='studio'?'кабінет':x.mode==='both'?'обидва':'виїзд'].join(' | ')).map(esc).join('&#10;')+'</textarea></label><small class="hint">По одному на рядок: населений пункт | район | область | тип (виїзд / кабінет / обидва).</small><label>Населені пункти, куди не виїжджає<textarea id="loc-excluded" rows="2" placeholder="Назва населеного пункту">'+(Array.isArray(excluded)?excluded:[]).map(esc).join('&#10;')+'</textarea></label><label>Оплата виїзду<select id="loc-fee-mode"><option value="none" '+((travel.fee_mode||'none')==='none'?'selected':'')+'>Без доплати</option><option value="fixed" '+(travel.fee_mode==='fixed'?'selected':'')+'>Фіксована доплата</option><option value="distance" '+(travel.fee_mode==='distance'?'selected':'')+'>Індивідуально за відстанню</option></select></label><label>Сума доплати, грн<input id="loc-fee-amount" type="number" min="0" max="100000" value="'+Number(travel.fee_amount||0)+'"></label><small class="hint">Вартість виїзду погоджується з клієнтом до підтвердження запису.</small></section>'+
        '<label>Крок запису, хвилин</label><input id="as-step" type="number" min="5" max="240" value="'+(p.slot_step_minutes||30)+'">'+
        '<label><input id="as-active" type="checkbox" '+(p.is_active!==false?'checked':'')+'> Активний майстер</label>'+
        '<b>Послуги майстра</b>'+(Array.isArray(S.admin.services)?S.admin.services:[]).map(s=>'<label class="admin-check"><input type="checkbox" data-service="'+s.id+'" '+(ids.includes(s.id)?'checked':'')+'> '+esc(s.title)+'</label>').join('')+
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
      return filter+(Array.isArray(S.adminApps)?S.adminApps:[]).map(a=>'<div class="card col"><div class="top appointment-head"><b class="appointment-time">'+fd(a.date)+' · '+a.start_time+'–'+a.end_time+'</b><span class="st '+a.status+'">'+ST[a.status]+'</span></div><b>'+esc(a.patient_full_name)+'</b><small>'+esc(a.patient_phone)+'</small><small>'+esc(a.specialist_name)+' · '+esc(a.service_title)+'</small>'+(a.comment?'<small>Побажання: '+esc(a.comment)+'</small>':'')+rescheduleControls(a)+(a.status==='pending'?'<div class="row"><button class="btn" data-a="admin-ok" data-id="'+a.id+'">Підтвердити</button><button class="btn r" data-a="admin-no" data-id="'+a.id+'">Відхилити</button></div>':'')+'</div>').join('');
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
      return selector+'<p class="hint">Усі зміни нижче стосуються тільки обраного спеціаліста. Його власний кабінет показуватиме той самий графік.</p><div class="section-head"><div><h3>Щотижневий графік</h3><small>Можна задати до п’яти проміжків на день, наприклад до та після обідньої перерви.</small></div></div>'+weekly+'<button class="btn" data-a="admin-sched-save">Зберегти графік</button><h3>Особливі дати</h3><div class="card col special-date-card"><div class="special-date-grid"><div class="special-date-field date-field"><label>Дата</label><input type="date" id="admin-od" min="'+new Date().toISOString().slice(0,10)+'"></div><button class="btn g dayoff-btn" data-a="admin-sched-off">Зробити вихідним</button><div class="special-date-field"><label>Початок прийому</label><input type="time" id="admin-od-start" value="09:00"></div><div class="special-date-field"><label>Кінець прийому</label><input type="time" id="admin-od-end" value="18:00"></div><button class="btn special-hours-btn" data-a="admin-sched-hours">Задати особливий графік</button></div></div>'+(Array.isArray(S.adminSch.overrides)?S.adminSch.overrides:[]).map(o=>'<div class="card top"><span>'+fd(o.override_date)+' — '+(o.is_day_off?'вихідний':(o.intervals||[]).map(x=>x.start_time.slice(0,5)+'–'+x.end_time.slice(0,5)).join(', ')||((o.custom_start||'').slice(0,5)+'–'+(o.custom_end||'').slice(0,5)))+'</span><button class="chip" data-a="admin-sched-deloff" data-v="'+o.override_date+'">Скасувати</button></div>').join('');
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
    function viewAdminSupport(){
      const rows=(Array.isArray(S.adminSupport)?S.adminSupport:[]),labels={open:'Нове',in_progress:'У роботі',resolved:'Вирішено',closed:'Закрито'};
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
      if(S.at==='reviews')body=(Array.isArray(S.adminReviews)?S.adminReviews:[]).map(r=>'<div class="card col"><div class="top"><b>'+esc(r.specialists?.display_name||'Спеціаліст')+'</b><span class="specialist-rating">'+('★'.repeat(r.rating))+'</span></div><small>'+new Date(r.created_at).toLocaleString('uk-UA')+' · '+(r.is_published?'Опублікований':'Прихований')+'</small><p>'+esc(r.comment||'Без текстового коментаря')+'</p><div class="row"><button class="chip" data-a="review-visibility" data-id="'+r.id+'" data-published="'+(r.is_published?'1':'0')+'">'+(r.is_published?'Приховати':'Опублікувати')+'</button><button class="chip danger" data-a="review-delete" data-id="'+r.id+'">Видалити назавжди</button></div></div>').join('')||'<div class="empty">Відгуків поки немає.</div>';
      if(S.at==='partners'){
        const applications=Array.isArray(S.adminPartnerApplications)?S.adminPartnerApplications:[];
        const profiles=Array.isArray(S.adminPartnerProfiles)?S.adminPartnerProfiles:[];
        const typeNames={specialist:'Партнер-спеціаліст',salon:'Салон / SPA / студія',brand:'Бренд / постачальник',training:'Навчальний центр'};
        const statusNames={new:'Нова',reviewing:'На розгляді',needs_info:'Потрібна інформація',approved:'Схвалена',rejected:'Відхилена',suspended:'Призупинена'};
        body='<div class="grid admin-stats"><div class="card col"><b>'+applications.filter(x=>['new','reviewing','needs_info'].includes(x.status)).length+'</b><small>Заявки на розгляді</small></div><div class="card col"><b>'+profiles.length+'</b><small>Партнерських профілів</small></div><div class="card col"><b>'+profiles.filter(x=>x.is_public).length+'</b><small>Публічних профілів</small></div></div>'+
        '<div class="card col"><div class="top"><div><h3>Заявки партнерів</h3><small>Перегляд і рішення щодо нових партнерів</small></div><button class="btn" data-a="tab" data-v="moderation">Відкрити модерацію заявок</button></div>'+
        (applications.map(x=>'<div class="partner-profile-row"><div><b>'+esc(x.applicant_name||'Заявник')+'</b><small>'+esc(typeNames[x.partner_type]||x.partner_type)+' · '+esc(x.email||'email не вказано')+' · '+esc(x.phone||'телефон не вказано')+'</small><small>'+new Date(x.created_at).toLocaleString('uk-UA')+'</small></div><span class="chip">'+esc(statusNames[x.status]||x.status)+'</span></div>').join('')||'<div class="empty">Партнерських заявок поки немає.</div>')+'</div>'+
        '<div class="card col"><h3>Партнерські профілі</h3><small>Схвалені профілі та стан публікації</small>'+
        (profiles.map(x=>'<div class="partner-profile-row"><div><b>'+esc(x.display_name)+'</b><small>'+esc(typeNames[x.partner_type]||x.partner_type)+' · '+x.team_count+' учасн. · '+(x.is_public?'Публічний':'Приватний')+'</small><small>'+esc(x.email||'')+' '+esc(x.phone||'')+'</small></div><div class="col"><span class="chip">'+esc(statusNames[x.status]||x.status)+'</span>'+(x.status==='approved'?'<button class="chip" type="button" data-a="admin-partner-invite" data-id="'+esc(x.id)+'">Запросити людину</button>':'')+'</div></div>').join('')||'<div class="empty">Партнерських профілів поки немає.</div>')+'</div>';
      }
      if(S.at==='referrals'){const rows=Array.isArray(S.adminReferrals)?S.adminReferrals:[];body='<div class="card col"><h3>Реферальна програма</h3><p>Статистика переходів і нових реєстрацій. Винагороди поки не нараховуються — правила програми ще не затверджені.</p><div class="table-wrap"><table><thead><tr><th>Партнер</th><th>Код</th><th>Переходи</th><th>Реєстрації</th><th>Статус</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.display_name)+'</td><td>'+esc(x.code||'—')+'</td><td>'+Number(x.clicks||0)+'</td><td>'+Number(x.registrations||0)+'</td><td>'+esc(x.status)+'</td></tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<p class="muted">Партнерських профілів поки немає.</p>')+'</div>';}
      if(S.at==='overview')body='<div class="grid admin-stats"><div class="card col"><b>'+a.specialists.length+'</b><small>Майстрів</small></div><div class="card col"><b>'+a.services.length+'</b><small>Послуг</small></div><div class="card col"><b>'+a.users.length+'</b><small>Користувачів</small></div></div><p class="hint">Дані оновлюються із сервера. Доступ до змін контролюється сервером.</p>';
      if(S.at==='specialists'||S.at==='archive'){
        const allSpecs=Array.isArray(a.specialists)?a.specialists:[];
        const isArchive=S.at==='archive';
        const shown=allSpecs.filter(p=>!!p.is_archived===isArchive);
        body=(isArchive?'<div class="card col"><h3>Архів спеціалістів</h3><p class="hint">Тут зберігаються спеціалісти, яких прибрали з робочого переліку. Їхні записи та відгуки не втрачаються.</p></div>':(S.editSpec!==undefined?specialistForm(S.editSpec||{}):'<button class="btn" data-a="new-spec">+ Додати спеціаліста</button>'))+
        shown.map(p=>'<div class="card top"><div><b>'+esc(p.display_name)+'</b><small>'+(p.is_archived?'В архіві':p.is_active?'Активний':'Вимкнений')+' · '+(p.telegram_id?'TG '+esc(p.telegram_id):'без Telegram ID')+'</small><small>'+(Array.isArray(p.service_ids)?p.service_ids.length:0)+' послуг</small></div><div class="row">'+(isArchive?'<button class="chip" data-a="restore-spec" data-id="'+p.id+'">Відновити</button><button class="chip danger" data-a="delete-spec" data-id="'+p.id+'">Видалити назавжди</button>':'<button class="chip" data-a="edit-spec" data-id="'+p.id+'">Редагувати профіль</button><button class="chip danger" data-a="delete-spec" data-id="'+p.id+'">Видалити</button>')+'</div></div>').join('')||'<div class="empty">'+(isArchive?'Архів порожній.':'Список спеціалістів порожній.')+'</div>';
      }
      if(S.at==='services')body=(S.editSvc!==undefined?serviceForm(S.editSvc||{}):'<button class="btn" data-a="new-service">+ Додати послугу</button>')+a.services.map(s=>{const links=(S.adminServiceAssignments||[]).filter(row=>row.service_id===s.id);const linked=links.length?'<ul class="catalog-specialist-list">'+links.map(row=>'<li><span>'+esc(row.specialist_name)+'</span><span class="availability '+(row.is_active?'available':'paused')+'">'+(row.is_active?'Активна':'Призупинена')+'</span></li>').join('')+'</ul>':'<small class="catalog-no-specialists">Не призначена жодному спеціалісту</small>';return '<div class="card col admin-catalog-service"><div class="top"><div><b>'+esc(s.title)+'</b><small>'+s.duration_minutes+' хв · '+money(s.price)+' · '+(s.is_active?'У каталозі':'Вимкнена в каталозі')+'</small></div><div class="row"><button class="chip" data-a="edit-service" data-id="'+s.id+'">Змінити</button><button class="chip danger" data-a="admin-service-delete" data-id="'+s.id+'">Видалити</button></div></div><div class="catalog-assignment-info"><b>Підключення до спеціалістів ('+links.length+')</b>'+linked+'</div><button class="chip" data-a="catalog-manage-assignments" data-id="'+s.id+'">Керувати призначеннями</button></div>'}).join('');
      if(S.at==='users')body='<div class="hint">Показано до 300 останніх користувачів.</div>'+a.users.map(u=>'<div class="card col"><b>'+esc(u.full_name||u.username||('Telegram '+u.telegram_id))+'</b><small>TG ID: '+esc(u.telegram_id)+' · '+esc(u.phone||'телефон не вказано')+'</small><div class="row"><select data-role-user="'+u.telegram_id+'">'+[['patient','Клієнт'],['specialist','Майстер'],['moderator','Модератор'],['admin','Адміністратор']].map(([v,t])=>'<option value="'+v+'" '+(u.role===v?'selected':'')+'>'+t+'</option>').join('')+'</select><button class="chip" data-a="save-role" data-id="'+u.telegram_id+'">Зберегти роль</button></div></div>').join('');
      if(S.at==='audit')body=(Array.isArray(S.audit)?S.audit:[]).map(x=>'<div class="card col"><b>'+esc(x.action)+'</b><small>'+new Date(x.created_at).toLocaleString('uk-UA')+' · TG '+esc(x.actor_telegram_id||'—')+'</small><small>'+esc(x.target_id||'')+' · '+esc(JSON.stringify(x.details||{}))+'</small></div>').join('')||'<div class="empty">Журнал порожній.</div>';
      return '<h2>Адміністрування</h2>'+adminTabs()+body;
    }
    return {isAdmin,loadAdmin,adminTabs,specialistForm,serviceForm,viewAdminAppointments,viewAdminSpecialistServices,viewAdminSchedule,viewAdminAnalytics,viewAdminSupport,viewAdmin};
  }
  root.MasajAdminArea=Object.freeze({createAdminArea});
})(window);
