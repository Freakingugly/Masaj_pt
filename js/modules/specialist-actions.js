(function(root){
  function createSpecialistActions(deps){
    const {S,tg,$,run,say,render,discoverNearbySettlements,stopChatPolling,loadMine,loadCab,loadAdmin,isAdmin,rejectModal,loadPublicReviews,openRescheduleRequestModal,openChat,fetchStaffAppointments,spId,api,loadDays}=deps;
    const confirmAction=(message,callback)=>{if(tg&&typeof tg.showConfirm==="function"){tg["showConfirm"](message,callback);return;}callback(typeof root.confirm==="function"?root.confirm(message):false);};
    const handled=new Set(["geo-discover","staff-more","staff-filter","appointment-complete","appointment-no-show","patient-review-submit","patient-profile-open","share-earnings","profile-save","profile-media-delete","staff-cal-month","staff-cal-date","service-form-open","service-form-close","service-create","service-edit","service-edit-close","service-edit-save","service-toggle","service-remove","sched-add","sched-del","reschedule-propose","ok","no","save","off","off-hours","deloff"]);
    function handle(a,d,el){
      if(!handled.has(a))return false;
      if (a==='geo-discover') {
        {run(async()=>{const status=$('#geo-discover-status');if(status)status.textContent='Пошук…';await discoverNearbySettlements()})}
        return true;
      }
      if (a==='staff-more') {
        if(d.v==='fetch'){
          run(async()=>{
            const future=S.staffFutureHasMore?await api('/staff/appointments?offset='+Number(S.staffFutureNextOffset||0)):{appointments:[],has_more:false,next_offset:S.staffFutureNextOffset||0};
            const past=S.staffPastHasMore?await api('/staff/appointments?when=past&offset='+Number(S.staffPastNextOffset||0)):{appointments:[],has_more:false,next_offset:S.staffPastNextOffset||0};
            S.reqs=[...(S.reqs||[]),...(future.appointments||[]),...(past.appointments||[])];
            S.staffFutureHasMore=future.has_more===true;S.staffPastHasMore=past.has_more===true;
            S.staffFutureNextOffset=Number(future.next_offset)||S.staffFutureNextOffset||0;S.staffPastNextOffset=Number(past.next_offset)||S.staffPastNextOffset||0;
            S.staffPage=(S.staffPage||10)+10;
          });
        }else{S.staffPage=(S.staffPage||10)+10;render()}
        return true;
      }
      if (a==='staff-filter'&&['planned','completed','rejected','cancelled','transferred','all'].includes(d.v)) {
        {S.staffFilter=d.v;S.staffPage=10;render()}
        return true;
      }
      if (a==='patient-profile-open') {
        run(async()=>{
          const result=await api('/staff/patient-profile?appointment_id='+encodeURIComponent(d.id));
          const p=result.profile,modal=document.createElement('div');
          modal.className='patient-profile-modal';
          modal.innerHTML='<section class="patient-profile-dialog" role="dialog" aria-modal="true" aria-label="Профіль пацієнта"><button type="button" class="patient-profile-close" aria-label="Закрити">×</button><div class="patient-avatar">👤</div><h2 class="patient-profile-name"></h2><p class="patient-profile-caption">Профіль пацієнта</p><div class="patient-profile-stats"><div class="patient-profile-stat"><small>Зареєстрований</small><b class="patient-profile-date"></b></div><div class="patient-profile-stat"><small>Отримано послуг</small><b class="patient-profile-count"></b></div><div class="patient-profile-stat"><small>Середній рейтинг</small><b class="patient-profile-average"></b><span class="patient-profile-stars"></span><small class="patient-profile-reviews"></small></div></div><p class="patient-profile-caption">Статистика сформована за завершеними послугами та оцінками спеціалістів.</p></section>';
          const date=p.registered_at?new Date(p.registered_at).toLocaleDateString('uk-UA',{day:'numeric',month:'long',year:'numeric'}):'Немає даних',avg=p.rating_average;
          modal.querySelector('.patient-profile-name').textContent=p.full_name||'Пацієнт';
          modal.querySelector('.patient-profile-date').textContent=date;
          modal.querySelector('.patient-profile-count').textContent=String(p.completed_services||0);
          modal.querySelector('.patient-profile-average').textContent=avg===null?'Без оцінок':Number(avg).toFixed(1)+'/5';
          modal.querySelector('.patient-profile-stars').textContent=avg===null?'☆☆☆☆☆':'★'.repeat(Math.round(avg))+'☆'.repeat(5-Math.round(avg));
          modal.querySelector('.patient-profile-reviews').textContent=String(p.rating_count||0)+' оцінок';
          const close=()=>modal.remove();
          modal.querySelector('.patient-profile-close').addEventListener('click',close);
          modal.addEventListener('click',e=>{if(e.target===modal)close()});
          const onKey=e=>{if(e.key==='Escape'){close();document.removeEventListener('keydown',onKey)}};
          document.addEventListener('keydown',onKey);
          document.body.append(modal);
        });
        return true;
      }
      if (a==='patient-review-submit') {
        run(async()=>{const rating=Number($('#patient-review-rating-'+d.id).value),comment=$('#patient-review-comment-'+d.id).value;await api('/patient-reviews',{appointment_id:d.id,rating,comment});S.reqs=await fetchStaffAppointments();if(S.ct==='cal')S.staffCalendar=(await api('/staff/appointments')).appointments;say('Оцінку пацієнта збережено')})
        return true;
      }
      if (a==='appointment-complete'||a==='appointment-no-show') {
        confirmAction(a==='appointment-complete'?'Позначити процедуру як завершену?':'Позначити, що пацієнт не з’явився?',ok=>ok&&run(async()=>{await api('/staff/appointment-status',{id:d.id,status:a==='appointment-complete'?'completed':'no_show'});S.reqs=await fetchStaffAppointments();if(S.ct==='cal')S.staffCalendar=(await api('/staff/appointments')).appointments;if(S.ct==='stats')S.staffStats=await api('/staff/stats')}))
        return true;
      }
      if (a==='share-earnings') {
        run(async()=>{await api('/staff/profile',{share_earnings:!!d.v});S.staffStats=await api('/staff/stats');say('Налаштування приватності збережено')})
        return true;
      }
      if (a==='profile-save') {
        run(async()=>{const display_name=$('#profile-name').value.trim(),bio=$('#profile-bio').value,experience_years=$('#profile-exp').value,credentials=$('#profile-credentials').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(!display_name)throw new Error('Вкажи ім’я та прізвище');const region=$('#loc-region').value.trim(),district=$('#loc-district').value.trim(),settlement=$('#loc-settlement').value.trim(),studio=$('#loc-studio').checked,baseVisit=$('#loc-base-visit').checked,travelEnabled=$('#loc-travel').checked,radius=Number($('#loc-radius').value||0),feeMode=$('#loc-fee-mode').value,feeAmount=Number($('#loc-fee-amount').value||0);if((region||district||settlement)&&(!region||!settlement))throw new Error('Для основного місця вкажи область і населений пункт');if(settlement&&!studio&&!baseVisit)throw new Error('Для основного місця обери кабінет або виїзд');if(travelEnabled&&!baseVisit&&!$('#loc-additional').value.trim())throw new Error('Для виїзду додай хоча б один населений пункт');if(!Number.isFinite(feeAmount)||feeAmount<0||feeAmount>100000)throw new Error('Перевір суму доплати');const additional=$('#loc-additional').value.split(/\r?\n/).map(line=>line.split('|').map(x=>x.trim())).filter(x=>x[0]).map(x=>({settlement:x[0],district:x[1]||'',region:x[2]||region,mode:x[3]==='кабінет'?'studio':x[3]==='обидва'?'both':'visit'}));if(additional.some(x=>!x.region))throw new Error('Для кожного додаткового населеного пункту вкажи область');const exclude=$('#loc-excluded').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const location_settings={base:{region,district,settlement,studio,visit:baseVisit},travel:{enabled:travelEnabled,radius_km:radius,fee_mode:feeMode,fee_amount:feeAmount,exclude},additional};await api('/staff/profile',{display_name,bio,experience_years:experience_years||null,credentials,location_settings});S.profile=(await api('/staff/profile')).profile;S.cat=await api('/catalog');say('Профіль успішно оновлено')})
        return true;
      }
      if (a==='profile-media-delete') {
        confirmAction('Видалити цей документ із публічного профілю?',ok=>ok&&run(async()=>{await api('/staff/profile/media-delete',{path:d.path});S.profile=(await api('/staff/profile')).profile;S.cat=await api('/catalog')}))
        return true;
      }
      if (a=='staff-cal-month') {
        {S.staffCalOff=Math.max(0,Math.min(5,(S.staffCalOff||0)+Number(d.v)));S.staffCalDate=null;render()}
        return true;
      }
      if (a=='staff-cal-date') {
        {S.staffCalDate=d.v;render()}
        return true;
      }
      if (a=='service-form-open') {
        {S.serviceForm=true;render()}
        return true;
      }
      if (a=='service-form-close') {
        {S.serviceForm=false;render()}
        return true;
      }
      if (a=='service-create') {
        run(async()=>{const title=$('#ss-title').value.trim(),description=$('#ss-desc').value,duration_minutes=Number($('#ss-duration').value),price=Number($('#ss-price').value),equipment_enabled=$('#ss-equipment-enabled').checked,equipment_fee=equipment_enabled?Number($('#ss-equipment-fee').value||0):0,equipment_fee_title=equipment_enabled?$('#ss-equipment-title').value.trim():'Індивідуальний інвентар';if(!title)throw new Error('Вкажи назву послуги');if(equipment_enabled&&(!Number.isFinite(equipment_fee)||equipment_fee<0))throw new Error('Вкажи коректну вартість інвентарю');const result=await api('/staff/service',{title,description,duration_minutes,price,equipment_enabled,equipment_fee,equipment_fee_title,specialist_id:spId()||undefined});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;S.cat=await api('/catalog');S.serviceForm=false;say(result.duplicate_warning?'Послугу додано. Увага: у тебе вже є послуга з такою назвою — перевір, чи це не дубль.':'Послугу додано')})
        return true;
      }
      if (a=='service-edit') {
        {S.serviceEditId=d.id;render()}
        return true;
      }
      if (a=='service-edit-close') {
        {S.serviceEditId=null;render()}
        return true;
      }
      if (a=='service-edit-save') {
        run(async()=>{const title=$('#se-title').value.trim(),description=$('#se-desc').value,duration_minutes=Number($('#se-duration').value),price=Number($('#se-price').value),equipment_enabled=$('#se-equipment-enabled').checked,equipment_fee=equipment_enabled?Number($('#se-equipment-fee').value||0):0,equipment_fee_title=equipment_enabled?$('#se-equipment-title').value.trim():'Індивідуальний інвентар';if(!title)throw new Error('Вкажи назву послуги');if(!Number.isFinite(price)||price<0||!Number.isInteger(duration_minutes)||duration_minutes<5||duration_minutes>480)throw new Error('Перевір ціну та тривалість');if(equipment_enabled&&(!Number.isFinite(equipment_fee)||equipment_fee<0))throw new Error('Вкажи коректну вартість інвентарю');await api('/staff/service/update',{service_id:d.id,specialist_id:spId()||undefined,title,description,duration_minutes,price,equipment_fee,equipment_fee_title});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;S.serviceEditId=null;S.cat=await api('/catalog');say('Послугу оновлено')})
        return true;
      }
      if (a=='service-toggle') {
        run(async()=>{await api('/staff/service/update',{service_id:d.id,is_active:d.v==='1',specialist_id:spId()||undefined});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services})
        return true;
      }
      if (a=='service-remove') {
        confirmAction('Прибрати цю послугу зі свого переліку? Якщо її не використовує інший спеціаліст, вона зникне з каталогу. Історія записів, якщо вона є, збережеться.',ok=>ok&&run(async()=>{const result=await api('/staff/service/delete',{service_id:d.id,specialist_id:spId()||undefined});S.staffServices=(await api('/staff/services'+(spId()?'?specialist_id='+spId():''))).services;S.cat=await api('/catalog');if(result.service_deleted)say('Послугу видалено з каталогу');else if(result.service_archived)say('Послугу приховано, історію записів збережено')}))
        return true;
      }
      if (a=='sched-add') {
        {const day=+d.day;S.scheduleDraft[day]=S.scheduleDraft[day]||[];if(S.scheduleDraft[day].length<5){const prev=S.scheduleDraft[day].at(-1);let start=prev?prev.end_time:'09:00';let [h,m]=start.split(':').map(Number);m+=30;h+=Math.floor(m/60);m%=60;start=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');let eh=Math.min(23,h+2);let end=String(eh).padStart(2,'0')+':00';if(end<=start)return say('На цей день більше немає вільного часу для інтервалу');S.scheduleDraft[day].push({start_time:start,end_time:end});render()}}
        return true;
      }
      if (a=='sched-del') {
        {S.scheduleDraft[+d.day].splice(+d.index,1);render()}
        return true;
      }
      if (a==='reschedule-propose') {
        openRescheduleRequestModal(d.id)
        return true;
      }
      if (a=='ok') {
        run(async()=>{await api('/staff/decide',{id:d.id,decision:'confirm'});S.reqs=await fetchStaffAppointments()});
        return true;
      }
      if (a=='no') {
        rejectModal(d.id);
        return true;
      }
      if (a=='save') {
        run(async()=>{
          const weekly=Object.keys(S.scheduleDraft).map(i=>({day_of_week:Number(i),intervals:S.scheduleDraft[i]}));
          const result=await api('/staff/schedule',{specialist_id:spId()||undefined,weekly});
          S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));
          if(result.affected_active_appointments){
            say(`Графік збережено. Увага: ${result.affected_active_appointments} активних записів більше не відповідають новому графіку. Вони НЕ скасовані — відкрий «Мої записи» та узгодь перенесення або скасування з пацієнтами.`);
          } else say('Графік збережено. Наявні записи не змінювалися.');
        });
        return true;
      }
      if (a=='off') {
        run(async()=>{
          const v=$('#od').value;if(!v)throw new Error('Оберіть дату');
          const r=await api('/staff/override',{specialist_id:spId()||undefined,date:v,is_day_off:true});
          S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));
          if(r.existing_active_appointments){
            say(`Вихідний встановлено. Є ${r.existing_active_appointments} активних записів на цю дату. Вони НЕ скасовані — відкрий «Мої записи» та зв’яжися з пацієнтами для перенесення або скасування.`);
          } else say('Дату позначено вихідним. Активних записів на неї немає.');
        });
        return true;
      }
      if (a=='off-hours') {
        run(async()=>{
          const v=$('#od').value,start_time=$('#od-start').value,end_time=$('#od-end').value;
          if(!v)throw new Error('Оберіть дату');
          if(!start_time||!end_time||end_time<=start_time)throw new Error('Перевірте час початку та завершення');
          const r=await api('/staff/override',{specialist_id:spId()||undefined,date:v,is_day_off:false,intervals:[{start_time,end_time}]});
          S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''));
          if(r.existing_active_appointments){
            say(`Особливий графік збережено. Є ${r.existing_active_appointments} активних записів на цю дату. Вони НЕ скасовані — перевір їх у «Мої записи» та узгодь зміни з пацієнтами.`);
          } else say('Особливий графік збережено.');
        });
        return true;
      }
      if (a=='deloff') {
        run(async()=>{await api('/staff/override/delete',{specialist_id:spId()||undefined,date:d.v});S.sch=await api('/staff/schedule'+(spId()?'?specialist_id='+spId():''))});
        return true;
      }
      return true;
    }
    return handle;
  }
  root.MasajSpecialistActions=Object.freeze({createSpecialistActions});
})(window);
