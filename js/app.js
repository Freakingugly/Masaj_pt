const tg=window.Telegram&&Telegram.WebApp,API="https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api";
const {esc,fd,money,ST,mask,phoneOk}=window.MasajUtils;
const {normPlace,specialistPlaces,placeKey}=window.MasajLocation;
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const say=m=>tg&&tg.initData?tg.showAlert(m):alert(m);
const hap=t=>tg&&tg.HapticFeedback&&tg.HapticFeedback.selectionChanged();
const S={tab:'book',step:1,mode:'spec',spec:null,svc:null,off:0,days:[],date:null,slots:[],slot:null,f:{name:'',phone:'+380',comment:''},ct:'req',profile:null,publicReviews:[],reviewPage:1,reviewPages:1,reviewTotal:0,supportTickets:[],adminSupport:[],supportFilter:'all',minePage:10,mineFilter:'planned',staffPage:10,staffFilter:'planned',mineHideHistory:false};

const api=window.MasajApi.createClient({baseUrl:API,getInitData:()=>tg?tg.initData:''});
const run=f=>f().catch(e=>say(e.message)).finally(render);
const {viewPublicReviews,loadPublicReviews}=window.MasajReviews.createReviews({state:S,api,escapeHtml:esc});


const discoverNearbySettlements=window.MasajLocation.discoverNearbySettlements;
const {allAvailablePlaces,viewStep1,viewStep2,viewStep3,viewStep4}=window.MasajBookingViews.createBookingViews({state:S,escapeHtml:esc,money,formatDate:fd,specialistPlaces,placeKey,viewPublicReviews});
const {chatMessagesHtml,viewChat,openChat,stopChatPolling,startChatPolling,loadMine,rescheduleControls,openRescheduleRequestModal,viewMine}=window.MasajPatientArea.createPatientArea({state:S,api,run,render:()=>render(),say,escapeHtml:esc,formatDate:fd,statusLabels:ST,fetchStaffAppointments:()=>fetchStaffAppointments()});
const {spId,fetchStaffAppointments,loadCab,viewCab,rejectModal}=window.MasajSpecialistArea.createSpecialistArea({state:S,api,run,escapeHtml:esc,formatDate:fd,statusLabels:ST,money,rescheduleControls});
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
// ---------- staff cabinet ----------
const isStaff=()=>S.me&&['specialist','admin'].includes(S.me.user.role);
/* ---------- admin panel ---------- */
const {isAdmin,loadAdmin,adminTabs,specialistForm,serviceForm,viewAdminAppointments,viewAdminSpecialistServices,viewAdminSchedule,viewAdminAnalytics,viewAdminSupport,viewAdmin}=window.MasajAdminArea.createAdminArea({state:S,api,run,escapeHtml:esc,formatDate:fd,money,statusLabels:ST,rescheduleControls});
const {viewSupport,legalFooter,viewLegal}=window.MasajInformationViews.createInformationViews({state:S,escapeHtml:esc,viewAdminSupport});

// ---------- shell ----------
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
window.MasajEvents.bindEvents({state:S,api,run,render,act,loadCab,loadAdmin,mask,$,say,documentRef:document});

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
