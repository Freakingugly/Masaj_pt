(function(root){
  function createAdminActions(deps){
    const {S,tg,$,run,say,render,discoverNearbySettlements,stopChatPolling,loadMine,loadCab,loadAdmin,isAdmin,rejectModal,loadPublicReviews,openRescheduleRequestModal,openChat,fetchStaffAppointments,spId,api,loadDays}=deps;
    const confirmAction=(message,callback)=>{if(tg&&typeof tg.showConfirm==="function"){tg["showConfirm"](message,callback);return;}const accepted=typeof root.confirm==="function"?root.confirm(message):false;callback(accepted);};
    const handled=new Set(["support-filter","support-reply","admin-when","analytics-apply","analytics-csv","review-visibility","review-delete","archive-spec","restore-spec","toggle-spec-archive","admin-sched-add","admin-sched-del","admin-sched-save","admin-sched-off","admin-sched-hours","admin-sched-deloff","catalog-manage-assignments","admin-service-add","admin-service-save","admin-service-toggle","admin-service-remove","admin-ok","admin-no","new-spec","delete-spec","edit-spec","new-service","edit-service","cancel-edit","admin-specialist-media-delete","save-spec","admin-service-delete","save-service","save-role","admin-partner-invite","admin-partner-owner-invite","admin-partner-type-save","admin-partner-create-open","admin-partner-create-cancel","admin-partner-create","admin-referral-create","admin-referral-copy"]);
    function handle(a,d,el){
      if(!handled.has(a))return false;
      if (a==='support-filter') {
        {S.supportFilter=d.v;if(S.me.user.role==='moderator')run(async()=>{S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;render()});else loadAdmin()}
        return true;
      }
      if (a==='support-reply') {
        run(async()=>{const admin_reply=$('#support-reply-'+d.id).value,status=$('#support-status-'+d.id).value;await api('/admin/support/reply',{id:d.id,admin_reply,status});S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;render();say('Відповідь і статус збережено')})
        return true;
      }
      if (a=='admin-when') {
        {S.adminWhen=d.v;S.adminApps=null;loadAdmin()}
        return true;
      }
      if (a==='analytics-apply') {
        {const from=$('#analytics-from').value,to=$('#analytics-to').value;if(!from||!to||from>to)return say('Перевірте дати');S.analyticsFrom=from;S.analyticsTo=to;S.analytics=null;loadAdmin()}
        return true;
      }
      if (a==='analytics-csv') {
        {const a=S.analytics;if(!a)return;const rows=[['Тип','Назва','Записів','Завершено','Дохід, грн'],...a.by_day.map(x=>['День',x.date,x.appointments,'',x.revenue]),...Object.entries(a.status).map(([k,v])=>['Статус',k,v,'','']),...a.by_specialist.map(x=>['Спеціаліст',x.name,x.appointments,x.completed,x.revenue]),...a.by_service.map(x=>['Послуга',x.name,x.appointments,'',x.revenue])];const csv='\\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\\r\\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='masaj-analytics-'+a.from+'-'+a.to+'.csv';link.click();URL.revokeObjectURL(url)}
        return true;
      }
      if (a==='review-visibility') {
        run(async()=>{await api('/admin/review/visibility',{id:d.id,is_published:d.published!=='1'});S.adminReviews=(await api('/admin/reviews')).reviews})
        return true;
      }
      if (a==='review-delete') {
        confirmAction('Видалити цей відгук назавжди? Дію неможливо скасувати.',ok=>ok&&run(async()=>{await api('/admin/review/delete',{id:d.id});S.adminReviews=(await api('/admin/reviews')).reviews;say('Відгук остаточно видалено')}))
        return true;
      }
      if (a==='toggle-spec-archive') {S.at='archive';S.adminMenuOpen=false;loadAdmin();return true;}
      if (a==='archive-spec') {
        const p=(Array.isArray(S.admin?.specialists)?S.admin.specialists:[]).find(x=>x.id===d.id);
        confirmAction('Прибрати «'+(p?.display_name||'спеціаліста')+'» з робочого переліку? Історія записів і відгуки збережуться в архіві.',ok=>ok&&run(async()=>{await api('/admin/specialist/archive',{id:d.id,archived:true});S.admin=await api('/admin/overview');S.adminShowArchived=false;render();say('Спеціаліста переміщено до архіву')}))
        return true;
      }
      if (a==='restore-spec') {
        confirmAction('Повернути спеціаліста з архіву? Він залишиться вимкненим, доки ти окремо не активуєш його.',ok=>ok&&run(async()=>{await api('/admin/specialist/archive',{id:d.id,archived:false});S.admin=await api('/admin/overview');S.at='archive';S.admin=await api('/admin/overview');render();say('Спеціаліста відновлено з архіву')}))
        return true;
      }
      if (a=='admin-sched-add') {
        {const day=+d.day;S.adminScheduleDraft[day]=S.adminScheduleDraft[day]||[];if(S.adminScheduleDraft[day].length<5){const prev=S.adminScheduleDraft[day].at(-1);let start=prev?prev.end_time:'09:00';let [h,m]=start.split(':').map(Number);m+=30;h+=Math.floor(m/60);m%=60;start=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');let eh=Math.min(23,h+2);let end=String(eh).padStart(2,'0')+':00';if(end<=start)return say('На цей день більше немає вільного часу для інтервалу');S.adminScheduleDraft[day].push({start_time:start,end_time:end});render()}}
        return true;
      }
      if (a=='admin-sched-del') {
        {S.adminScheduleDraft[+d.day].splice(+d.index,1);render()}
        return true;
      }
      if (a=='admin-sched-save') {
        run(async()=>{const weekly=Object.keys(S.adminScheduleDraft).map(i=>({day_of_week:Number(i),intervals:S.adminScheduleDraft[i]}));await api('/staff/schedule',{specialist_id:S.adminScheduleId,weekly});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);say('Графік спеціаліста збережено')})
        return true;
      }
      if (a=='admin-sched-off') {
        run(async()=>{const date=$('#admin-od').value;if(!date)throw new Error('Оберіть дату');const r=await api('/staff/override',{specialist_id:S.adminScheduleId,date,is_day_off:true});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);if(r.existing_active_appointments)say('Увага: на цю дату вже є активні записи: '+r.existing_active_appointments+'. Їх потрібно обробити вручну.')})
        return true;
      }
      if (a=='admin-sched-hours') {
        run(async()=>{const date=$('#admin-od').value,start_time=$('#admin-od-start').value,end_time=$('#admin-od-end').value;if(!date)throw new Error('Оберіть дату');if(!start_time||!end_time||end_time<=start_time)throw new Error('Перевірте час початку та завершення');const r=await api('/staff/override',{specialist_id:S.adminScheduleId,date,is_day_off:false,intervals:[{start_time,end_time}]});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId);if(r.existing_active_appointments)say('Увага: на цю дату вже є активні записи: '+r.existing_active_appointments+'. Їх потрібно обробити вручну.')})
        return true;
      }
      if (a=='admin-sched-deloff') {
        run(async()=>{await api('/staff/override/delete',{specialist_id:S.adminScheduleId,date:d.v});S.adminSch=await api('/staff/schedule?specialist_id='+S.adminScheduleId)})
        return true;
      }
      if (a==='catalog-manage-assignments') {
        {const row=(S.adminServiceAssignments||[]).find(x=>x.service_id===d.id);S.adminSpecId=row?.specialist_id||S.admin.specialists[0]?.id;S.at='specialist-services';loadAdmin()}
        return true;
      }
      if (a=='admin-service-add') {
        run(async()=>{await api('/admin/specialist-service/update',{specialist_id:S.adminSpecId,service_id:d.id,is_active:true});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services})
        return true;
      }
      if (a=='admin-service-save') {
        run(async()=>{const price=$('#asp-price-'+d.id).value,duration_minutes=$('#asp-duration-'+d.id).value,title=$('#asp-title-'+d.id).value,description=$('#asp-description-'+d.id).value,equipment_fee=$('#asp-equipment-fee-'+d.id).value,equipment_fee_title=$('#asp-equipment-title-'+d.id).value;await api('/admin/specialist-service/update',{specialist_id:S.adminSpecId,service_id:d.id,is_active:d.active==='1',price,duration_minutes,title,description,equipment_fee,equipment_fee_title});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services;S.adminServiceAssignments=(await Promise.all((Array.isArray(S.admin?.specialists)?S.admin.specialists:[]).map(async p=>(await api('/admin/specialist-services?specialist_id='+p.id)).services.map(row=>({...row,specialist_id:p.id,specialist_name:p.display_name}))))).flat();say('Повні налаштування послуги збережено')})
        return true;
      }
      if (a=='admin-service-toggle') {
        run(async()=>{const price=$('#asp-price-'+d.id).value,duration_minutes=$('#asp-duration-'+d.id).value,title=$('#asp-title-'+d.id).value,description=$('#asp-description-'+d.id).value,equipment_fee=$('#asp-equipment-fee-'+d.id).value,equipment_fee_title=$('#asp-equipment-title-'+d.id).value;await api('/admin/specialist-service/update',{specialist_id:S.adminSpecId,service_id:d.id,is_active:d.active!=='1',price,duration_minutes,title,description,equipment_fee,equipment_fee_title});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services})
        return true;
      }
      if (a=='admin-service-remove') {
        confirmAction('Відв’язати послугу від цього спеціаліста? Історія записів залишиться.',ok=>ok&&run(async()=>{await api('/admin/specialist-service/delete',{specialist_id:S.adminSpecId,service_id:d.id});S.adminServiceRows=(await api('/admin/specialist-services?specialist_id='+S.adminSpecId)).services}))
        return true;
      }
      if (a=='admin-ok') {
        run(async()=>{await api('/staff/decide',{id:d.id,decision:'confirm'});S.adminApps=(await api('/staff/appointments'+(S.adminWhen==='past'?'?when=past':''))).appointments})
        return true;
      }
      if (a=='admin-no') {
        rejectModal(d.id,true)
        return true;
      }
      if (a=='new-spec') {
        {S.editSpec=null;render()}
        return true;
      }
      if (a=='delete-spec') {
        {const p=(Array.isArray(S.admin?.specialists)?S.admin.specialists:[]).find(x=>x.id===d.id);if(p&&S.at==='archive')confirmAction('УВАГА! Видалити «'+p.display_name+'» повністю та безповоротно? Будуть видалені всі його записи, чати й повідомлення, відгуки, графіки, послуги, налаштування та файли дипломів/фото. Відновити ці дані буде неможливо. Обліковий запис Telegram залишиться як акаунт пацієнта, щоб не втратити його інші дані.',ok=>ok&&run(async()=>{const result=await api('/admin/specialist/delete',{id:d.id});S.editSpec=undefined;S.admin=await api('/admin/overview');S.cat=await api('/catalog');S.tsp=S.cat.specialists?.[0]?.id||'';S.staffCalendar=null;S.reqs=null;S.adminApps=null;S.at='archive';render();say(result.storage_cleanup_pending?'Профіль і пов’язані дані видалено. Частину файлів сховища потрібно буде очистити повторно.':'Спеціаліста повністю видалено разом із пов’язаними даними.')}));else if(p)confirmAction('Перемістити спеціаліста «'+p.display_name+'» до архіву? Він зникне з робочого переліку, але записи й відгуки залишаться.',ok=>ok&&run(async()=>{await api('/admin/specialist/archive',{id:d.id,archived:true});S.editSpec=undefined;S.admin=await api('/admin/overview');S.at='specialists';say('Спеціаліста переміщено до архіву.')}))}
        return true;
      }
      if (a=='edit-spec') {
        {S.editSpec=S.admin.specialists.find(x=>x.id===d.id);render()}
        return true;
      }
      if (a=='new-service') {
        {S.editSvc=null;render()}
        return true;
      }
      if (a=='edit-service') {
        {S.editSvc=S.admin.services.find(x=>x.id===d.id);render()}
        return true;
      }
      if (a=='cancel-edit') {
        {S.editSpec=undefined;S.editSvc=undefined;render()}
        return true;
      }
      if (a=='admin-specialist-media-delete') {
        confirmAction('Видалити цей диплом або сертифікат із профілю?',ok=>ok&&run(async()=>{await api('/admin/specialist/media-delete',{specialist_id:d.id,path:d.path});S.admin=await api('/admin/overview');S.editSpec=S.admin.specialists.find(x=>x.id===d.id);say('Документ видалено')}))
        return true;
      }
      if (a=='save-spec') {
        run(async()=>{const service_ids=Array.from($('input[data-service]:checked')||[]).map(x=>x.dataset.service),region=$('#loc-region').value.trim(),district=$('#loc-district').value.trim(),settlement=$('#loc-settlement').value.trim(),studio=$('#loc-studio').checked,baseVisit=$('#loc-base-visit').checked,travelEnabled=$('#loc-travel').checked,radius=Number($('#loc-radius').value||0),feeMode=$('#loc-fee-mode').value,feeAmount=Number($('#loc-fee-amount').value||0);if((region||district||settlement)&&(!region||!settlement))throw new Error('Для основного місця вкажи область і населений пункт');if(settlement&&!studio&&!baseVisit)throw new Error('Для основного місця обери кабінет або виїзд');if(travelEnabled&&!baseVisit&&!$('#loc-additional').value.trim())throw new Error('Для виїзду додай хоча б один населений пункт');if(!Number.isFinite(feeAmount)||feeAmount<0||feeAmount>100000)throw new Error('Перевір суму доплати');const additional=$('#loc-additional').value.split(/\r?\n/).map(line=>line.split('|').map(x=>x.trim())).filter(x=>x[0]).map(x=>({settlement:x[0],district:x[1]||'',region:x[2]||region,mode:x[3]==='кабінет'?'studio':x[3]==='обидва'?'both':'visit'}));if(additional.some(x=>!x.region))throw new Error('Для кожного додаткового населеного пункту вкажи область');const exclude=$('#loc-excluded').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const location_settings={base:{region,district,settlement,studio,visit:baseVisit},travel:{enabled:travelEnabled,radius_km:radius,fee_mode:feeMode,fee_amount:feeAmount,exclude},additional};await api('/admin/specialist',{id:d.id||undefined,display_name:$('#as-name').value,telegram_id:$('#as-tg').value||undefined,bio:$('#as-bio').value,experience_years:$('#as-exp').value||null,photo_url:$('#as-photo').value,credentials:$('#as-credentials').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),slot_step_minutes:$('#as-step').value,is_active:$('#as-active').checked,service_ids,location_settings});S.editSpec=undefined;S.admin=await api('/admin/overview');S.admin=S.admin&&typeof S.admin==='object'?S.admin:{};S.admin.specialists=Array.isArray(S.admin.specialists)?S.admin.specialists:[];S.admin.services=Array.isArray(S.admin.services)?S.admin.services:[];S.admin.users=Array.isArray(S.admin.users)?S.admin.users:[];say('Дані майстра збережено')})
        return true;
      }
      if (a=='admin-service-delete') {
        confirmAction('Видалити цю послугу з каталогу та відключити її від усіх спеціалістів? Якщо є історія записів або доплат за інвентар, вона буде прихована, але історія збережеться.',ok=>ok&&run(async()=>{const result=await api('/admin/service/delete',{service_id:d.id});S.admin=await api('/admin/overview');S.cat=await api('/catalog');if(result.service_archived)say('Послугу приховано, історію збережено');else say('Послугу видалено')}))
        return true;
      }
      if (a=='save-service') {
        run(async()=>{await api('/admin/service',{id:d.id||undefined,title:$('#av-title').value,description:$('#av-desc').value,duration_minutes:$('#av-duration').value,price:$('#av-price').value,is_active:$('#av-active').checked});S.editSvc=undefined;S.admin=await api('/admin/overview');say('Послугу збережено')})
        return true;
      }
      if (a==='admin-partner-create-open') { S.adminPartnerCreateOpen=true;render();return true; }
      if (a==='admin-partner-create-cancel') { S.adminPartnerCreateOpen=false;render();return true; }
      if (a==='admin-partner-create') {
        if(S.me?.user?.role!=='admin'){say('Ця дія доступна лише адміністратору.');return true;}
        const payload={partner_type:$('#ap-type')?.value,display_name:$('#ap-name')?.value?.trim(),owner_phone:$('#ap-phone')?.value?.trim(),contact_email:$('#ap-contact-email')?.value?.trim()||undefined,phone:$('#ap-phone')?.value?.trim(),description:$('#ap-description')?.value?.trim()||undefined,website:$('#ap-website')?.value?.trim()||undefined,location:$('#ap-location')?.value?.trim()||undefined};
        if(!payload.display_name||!payload.owner_phone){say('Вкажіть назву партнера та телефон власника, прив’язаний до Telegram.');return true;}
        run(async()=>{const result=await api('/admin/partner/profiles',payload);S.adminPartnerCreateOpen=false;S.adminPartnerApplications=(await api('/admin/partner-applications')).applications||[];S.adminPartnerProfiles=(await api('/admin/partner-profiles')).profiles||[];S.adminReferrals=(await api('/admin/referrals')).referrals||[];render();if(result.invite_url){let copied=false;try{if(root.navigator?.clipboard?.writeText){await root.navigator.clipboard.writeText(result.invite_url);copied=true;}}catch(e){}if(copied){say('Профіль створено. Посилання для підтвердження номера скопійовано. Надішли його майбутньому власнику — після підтвердження контакту він отримає роль партнера.');}else if(typeof root.prompt==='function')root.prompt('Надішли це запрошення майбутньому власнику (діє 30 днів; потрібне підтвердження власного Telegram-контакту):',result.invite_url);else say('Профіль і рефералку створено. Надішли власнику посилання для підтвердження номера: '+result.invite_url);}else{let copied=false;try{if(root.navigator?.clipboard?.writeText){await root.navigator.clipboard.writeText(result.referral_url);copied=true;}}catch(e){}if(copied)say('Партнера створено. Реферальне посилання скопійовано.');else if(typeof root.prompt==='function')root.prompt('Партнера створено. Скопіюйте реферальне посилання:',result.referral_url);else say('Партнера створено, реферальний код: '+result.referral_code);}});
        return true;
      }
      if (a==='admin-referral-create') {
        if(S.me?.user?.role!=='admin'){say('Ця дія доступна лише адміністратору.');return true;}
        run(async()=>{const result=await api('/admin/partner/referrals/create',{profile_id:d.id});S.adminReferrals=(await api('/admin/referrals')).referrals||[];render();say(result.already_exists?'Для цього партнера реферальне посилання вже існує.':'Реферальне посилання створено.');});
        return true;
      }
      if (a==='admin-referral-copy') {
        const url='https://masaj-pt.pages.dev/?ref='+encodeURIComponent(d.code||'');
        run(async()=>{if(root.navigator?.clipboard?.writeText)await root.navigator.clipboard.writeText(url);else if(typeof root.prompt==='function')root.prompt('Скопіюйте реферальне посилання:',url);say('Реферальне посилання готове до передачі.');});
        return true;
      }
      if (a==='admin-partner-type-save') {
        run(async()=>{const partner_type=$('#admin-partner-type-'+d.id).value;await api('/admin/partner/profile/type',{profile_id:d.id,partner_type});S.adminPartnerProfiles=(await api('/admin/partner-profiles')).profiles;render();say('Категорію партнерського профілю оновлено.');});
        return true;
      }
      if (a==='admin-partner-invite') {
        if(S.me?.user?.role!=='admin'){say('Ця дія доступна лише адміністратору.');return true;}
        const phone=typeof root.prompt==='function'?root.prompt('Введіть номер телефону, підтверджений у Telegram, людини, яку потрібно запросити до команди:'):'';
        if(!phone)return true;
        run(async()=>{
          const result=await api('/admin/partner/invitations',{profile_id:d.id,phone:phone.trim(),invite_role:'member'});
          let copied=false;
          try{if(root.navigator?.clipboard?.writeText){await root.navigator.clipboard.writeText(result.invite_url);copied=true;}}catch(e){}
          if(!copied&&typeof root.prompt==='function')root.prompt('Скопіюйте персональне посилання та передайте його людині. Воно діє 7 днів:',result.invite_url);
          say(result.telegram_sent?'Запрошення учаснику створено та надіслано в Telegram.':copied?'Запрошення учаснику створено, посилання скопійовано.':'Запрошення учаснику створено. Передайте посилання вручну.');
        });
        return true;
      }
      if (a==='admin-partner-owner-invite') {
        if(S.me?.user?.role!=='admin'){say('Ця дія доступна лише адміністратору.');return true;}
        if(typeof root.confirm==='function'&&!root.confirm('Після прийняття запрошення поточний власник втратить право власності, а запрошена людина стане новим власником профілю. Продовжити?'))return true;
        const phone=typeof root.prompt==='function'?root.prompt('Введіть номер телефону майбутнього власника. Людина має підтвердити саме цей номер у Telegram:'):'';
        if(!phone)return true;
        run(async()=>{
          const result=await api('/admin/partner/owner-invitations',{profile_id:d.id,phone:phone.trim()});
          let copied=false;
          try{if(root.navigator?.clipboard?.writeText){await root.navigator.clipboard.writeText(result.invite_url);copied=true;}}catch(e){}
          if(!copied&&typeof root.prompt==='function')root.prompt('Скопіюйте посилання для майбутнього власника. Воно діє 7 днів:',result.invite_url);
          say(result.telegram_sent?'Запрошення нового власника створено та надіслано в Telegram.':copied?'Запрошення нового власника створено, посилання скопійовано.':'Запрошення нового власника створено. Передайте посилання вручну.');
        });
        return true;
      }
      if (a=='save-role') {
        run(async()=>{const role=$('select[data-role-user="'+d.id+'"]').value;await api('/admin/role',{telegram_id:d.id,role});S.admin=await api('/admin/overview');say('Роль користувача оновлено')})
        return true;
      }
      return true;
    }
    return handle;
  }
  root.MasajAdminActions=Object.freeze({createAdminActions});
})(window);
