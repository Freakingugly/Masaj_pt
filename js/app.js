const tg=window.Telegram&&Telegram.WebApp,API="https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api";
const {esc,fd,money,ST,mask,phoneOk}=window.MasajUtils;
const {normPlace,specialistPlaces,placeKey}=window.MasajLocation;
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const say=m=>tg&&tg.initData?tg.showAlert(m):alert(m);
const hap=t=>tg&&tg.HapticFeedback&&tg.HapticFeedback.selectionChanged();
const S={tab:'book',step:1,mode:'spec',spec:null,svc:null,off:0,days:[],date:null,slots:[],slot:null,f:{name:'',phone:'+380',comment:''},ct:'req',profile:null,publicReviews:[],reviewPage:1,reviewPages:1,reviewTotal:0,supportTickets:[],adminSupport:[],supportFilter:'all',minePage:10,mineFilter:'planned',staffPage:10,staffFilter:'planned',mineHideHistory:false};

const api=window.MasajApi.createClient({baseUrl:API,getInitData:()=>tg?tg.initData:'',getAccessToken:()=>window.MasajAuth.getAccessToken()});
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
  const navItems=[['book','Запис','Запис'],['mine','Мої записи','Записи'],...(isStaff()?[['cab','Кабінет','Кабінет']]:[]),['support','Тех.підтримка','Допомога'],...(isAdmin()?[['admin','Адмін','Адмін']]:[])];
  $('#nav').innerHTML=navItems.map(([k,label,compact])=>`<button type="button" class="nav-item ${S.tab==k?'on':''}" data-a="tab" data-v="${k}" aria-current="${S.tab==k?'page':'false'}"><span class="nav-label-full">${label}</span><span class="nav-label-compact">${compact}</span></button>`).join('');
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
const act=window.MasajActions.createActionDispatcher({S,tg,hap,$,run,say,render,discoverNearbySettlements,stopChatPolling,loadMine,loadCab,loadAdmin,isAdmin,rejectModal,loadPublicReviews,openRescheduleRequestModal,openChat,fetchStaffAppointments,spId,api,loadDays});
window.MasajEvents.bindEvents({state:S,api,run,render,act,loadCab,loadAdmin,mask,$,say,documentRef:document});

// Keep appointment and reschedule-request lists fresh for both participants without a page reload.
let appointmentPollBusy=false;
async function refreshVisibleAppointments(){
  if(appointmentPollBusy||document.visibilityState!=='visible'||!S.me||S.chatId)return;
  appointmentPollBusy=true;
  try{
    let changed=false;
    if(S.tab==='mine'&&S.mine){
      const fresh=(await api('/appointments/mine')).appointments||[];
      if(JSON.stringify(fresh)!==JSON.stringify(S.mine)){S.mine=fresh;changed=true;}
    }else if(S.tab==='cab'&&S.ct==='req'&&S.reqs){
      const fresh=await fetchStaffAppointments();
      if(JSON.stringify(fresh)!==JSON.stringify(S.reqs)){S.reqs=fresh;changed=true;}
    }else if(S.tab==='cab'&&S.ct==='cal'&&S.staffCalendar){
      const suffix=spId()?'?specialist_id='+encodeURIComponent(spId()):'';
      const fresh=(await api('/staff/appointments'+suffix)).appointments||[];
      if(JSON.stringify(fresh)!==JSON.stringify(S.staffCalendar)){S.staffCalendar=fresh;changed=true;}
    }
    if(changed)render();
  }catch(e){console.warn('appointment list refresh',e)}
  finally{appointmentPollBusy=false;}
}
const appointmentPollTimer=setInterval(refreshVisibleAppointments,8000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshVisibleAppointments()});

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
