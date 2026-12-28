const tg=window.Telegram&&Telegram.WebApp,hasTelegram=!!(tg&&tg.initData),API="https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api";
const {esc,fd,money,ST,mask,phoneOk}=window.MasajUtils;
const {normPlace,specialistPlaces,placeKey}=window.MasajLocation;
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const say=m=>hasTelegram&&tg.showAlert?tg.showAlert(m):alert(m);
const hap=t=>tg&&tg.HapticFeedback&&tg.HapticFeedback.selectionChanged();
const S={authPanelOpen:false,authMessage:'',tab:'book',step:1,mode:'spec',spec:null,svc:null,salonSelected:null,salonBooking:false,trainingSelected:null,trainingSessionSelected:null,off:0,days:[],date:null,slots:[],slot:null,f:{name:'',phone:'+380',comment:''},ct:'req',profile:null,publicReviews:[],reviewPage:1,reviewPages:1,reviewTotal:0,supportTickets:[],adminSupport:[],supportFilter:'all',minePage:10,mineFilter:'planned',staffPage:10,staffFilter:'planned',mineHideHistory:false};

const api=window.MasajApi.createClient({baseUrl:API,getInitData:()=>tg?tg.initData:'',getAccessToken:()=>window.MasajAuth.getAccessToken()});
const run=f=>f().catch(e=>say(e.message)).finally(render);
const {viewPublicReviews,loadPublicReviews}=window.MasajReviews.createReviews({state:S,api,escapeHtml:esc});


const discoverNearbySettlements=window.MasajLocation.discoverNearbySettlements;
const {allAvailablePlaces,viewStep1,viewStep2,viewStep3,viewStep4}=window.MasajBookingViews.createBookingViews({state:S,escapeHtml:esc,money,formatDate:fd,specialistPlaces,placeKey,viewPublicReviews});
const {chatMessagesHtml,viewChat,openChat,stopChatPolling,startChatPolling,loadMine,loadPatientProfile,viewPatientProfile,rescheduleControls,openRescheduleRequestModal,viewMine}=window.MasajPatientArea.createPatientArea({state:S,api,run,render:()=>render(),say,escapeHtml:esc,formatDate:fd,statusLabels:ST,fetchStaffAppointments:()=>fetchStaffAppointments()});
const {spId,fetchStaffAppointments,loadCab,viewCab,rejectModal}=window.MasajSpecialistArea.createSpecialistArea({state:S,api,run,escapeHtml:esc,formatDate:fd,statusLabels:ST,money,rescheduleControls});
async function loadDays(){
  const n=new Date(),m=new Date(n.getFullYear(),n.getMonth()+S.off,1),k=`${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}`;
  const salonQuery=S.svc.salon_profile_id?`&salon_profile_id=${encodeURIComponent(S.svc.salon_profile_id)}`:'';
  S.days=(await api(`/days?specialist_id=${S.spec.id}&service_id=${S.svc.id}&month=${k}${salonQuery}`)).available;
}
async function submit(){
  if(hasTelegram)tg.MainButton.showProgress();
  try{
    if(hasTelegram)await Promise.race([new Promise(r=>tg.requestWriteAccess?tg.requestWriteAccess(()=>r()):r()),new Promise(r=>setTimeout(r,4000))]);
    await api('/appointments',{specialist_id:S.spec.id,service_id:S.svc.id,...(S.svc.salon_profile_id?{salon_profile_id:S.svc.salon_profile_id}:{}),date:S.date,start_time:S.slot,full_name:S.f.name,phone:S.f.phone,comment:S.f.comment});
    if(hasTelegram&&tg.HapticFeedback)tg.HapticFeedback.notificationOccurred('success');
    Object.assign(S,{step:1,spec:null,svc:null,salonSelected:null,salonBooking:false,date:null,slot:null,days:[],slots:[],tab:'mine',mine:null});
    say('Заявку надіслано майстру. Ми повідомимо, щойно її підтвердять.');
    loadMine();
  }catch(e){if(hasTelegram&&tg.HapticFeedback)tg.HapticFeedback.notificationOccurred('error');say(e.message)}
  finally{if(hasTelegram)tg.MainButton.hideProgress();render()}
}
function main(){
  if(S.step===1)return;
  if(S.step===2)return run(async()=>{if(!S.svc)return say('Оберіть вид масажу');if(S.salonBooking&&!S.spec)return say('Оберіть майстра');S.step=3;S.off=0;S.date=null;S.slot=null;S.slots=[];await loadDays()});
  if(S.step===3)return run(async()=>{if(!S.date||!S.slot)return say('Оберіть дату та час');S.step=4});
  if(!S.f.name.trim()||S.f.name.trim().length<2)return say('Вкажіть ПІБ');
  if(!phoneOk(S.f.phone))return say('Вкажіть номер телефону повністю: +380 XX XXX-XX-XX');
  submit();
}

// ---------- my appointments ----------
// ---------- staff cabinet ----------
const isStaff=()=>S.me&&(['specialist','admin'].includes(S.me.user.role)||(S.me.user.role==='partner'&&((S.partnerTeamSpecialists||[]).length>0||!!S.me.specialist_id)));
/* ---------- admin panel ---------- */
const {isAdmin,loadAdmin,adminTabs,specialistForm,serviceForm,viewAdminAppointments,viewAdminSpecialistServices,viewAdminSchedule,viewAdminAnalytics,viewAdminSupport,viewAdmin}=window.MasajAdminArea.createAdminArea({state:S,api,run,escapeHtml:esc,formatDate:fd,money,statusLabels:ST,rescheduleControls});
const {viewSupport,legalFooter,viewLegal}=window.MasajInformationViews.createInformationViews({state:S,escapeHtml:esc,viewAdminSupport});
const partnerArea=window.MasajPartnerArea.createPartnerArea({state:S,api,escapeHtml:esc,formatDate:fd,render,say});window.MasajPartnerAreaInstance=partnerArea;
const notificationArea=window.MasajNotificationArea.createNotificationArea({state:S,api,escapeHtml:esc,formatDate:fd,render,say});window.MasajNotificationAreaInstance=notificationArea;

// ---------- shell ----------
function authScreen(){
  const recovery=window.location.hash.includes('type=recovery');
  const sessionMessage=S.authMessage?'<div class="auth-message">'+esc(S.authMessage)+'</div>':'';
  if(recovery)return '<section class="auth-page"><div class="auth-brand"><span class="eyebrow">MASAJ · REESTR</span><h1>Новий пароль</h1><p>Введіть новий пароль для свого акаунта.</p></div>'+sessionMessage+'<form id="browser-password-recovery" class="card col"><label for="recovery-password">Новий пароль</label><input id="recovery-password" type="password" autocomplete="new-password" minlength="8" required placeholder="Не менше 8 символів"><button class="btn" type="submit">Зберегти новий пароль</button></form></section>';
  if(S.browserNeedsProfile)return '<section class="auth-page"><div class="auth-brand"><span class="eyebrow">MASAJ · РЕЄСТРАЦІЯ</span><h1>Завершіть створення профілю</h1><p>Ваш email підтверджено. Вкажіть ім’я та телефон, щоб створити особистий профіль Masaj.pt.</p></div>'+sessionMessage+'<form id="browser-profile-onboarding" class="card col"><label for="browser-profile-name">Ім’я та прізвище</label><input id="browser-profile-name" maxlength="100" required autocomplete="name" placeholder="Ваше ім’я"><label for="browser-profile-phone">Телефон</label><input id="browser-profile-phone" type="tel" maxlength="30" required autocomplete="tel" placeholder="+380 XX XXX-XX-XX"><p class="muted">Буде створено профіль пацієнта. Якщо ви вже маєте профіль через Telegram, не створюйте другий — прив’яжіть email у своєму Telegram-профілі.</p><button class="btn" type="submit">Створити профіль</button><button class="btn g" type="button" data-auth-action="logout">Вийти</button></form></section>';

  return '<section class="auth-page"><div class="auth-brand"><span class="eyebrow">MASAJ · REESTR</span><h1>Вхід до особистого кабінету</h1><p>Увійдіть за електронною поштою, щоб відкрити свій профіль, записи та налаштування.</p></div>'+sessionMessage+'<form id="browser-auth-form" class="card col"><label for="auth-email">Електронна пошта</label><input id="auth-email" type="email" autocomplete="email" required placeholder="name@example.com"><label for="auth-password">Пароль</label><input id="auth-password" type="password" autocomplete="current-password" minlength="8" required placeholder="Не менше 8 символів"><button class="btn" type="submit">Увійти</button><button class="btn g" type="button" data-auth-action="signup">Створити акаунт</button><a class="btn telegram-auth-entry" href="https://web.telegram.org/a/#@Massaj_reestr_bot">Увійти через Telegram</a><a class="telegram-auth-fallback" href="https://t.me/Massaj_reestr_bot" target="_blank" rel="noopener noreferrer">Якщо Telegram не відкрився — відкрити вебверсію</a><button class="btn g" type="button" data-auth-action="reset">Забули пароль?</button></form><p class="auth-note">Можете увійти через Telegram або створити акаунт за електронною поштою. Для входу через Telegram натисніть кнопку вище.</p></section>';
}
function authLinkPanel(){
  if(!hasTelegram)return '<button class="legal-footer-link" data-auth-action="logout"><span><b>Вийти з акаунта</b><small>Завершити вхід через email на цьому пристрої</small></span><span>→</span></button>';
  const linkedEmail=S.me?.user?.email;
  const phoneVerifiedAt=S.me?.user?.phone_verified_at;
  const phoneConfirmAction=phoneVerifiedAt?'':'<a class="legal-footer-link" href="https://t.me/Massaj_reestr_bot?start=verifyphone" target="_blank" rel="noopener noreferrer"><span><b>Підтвердити номер телефону</b><small>Надіслати власний контакт через Telegram</small></span><span>→</span></a>';
  const phoneConfirmButton=phoneVerifiedAt?'':'<a class="btn g" href="https://t.me/Massaj_reestr_bot?start=verifyphone" target="_blank" rel="noopener noreferrer">Підтвердити номер телефону</a>';
  if(linkedEmail&&!S.authPanelOpen)return '<div class="account-security-actions"><button class="legal-footer-link" data-auth-action="open-account"><span><b>Безпека та акаунт</b><small>Email підключено: '+esc(linkedEmail)+'</small></span><span>→</span></button>'+phoneConfirmAction+'</div>';
  if(linkedEmail&&S.authPanelOpen)return '<section class="card col auth-link-panel"><div><b>Безпека та акаунт</b><small>До профілю підключено підтверджену пошту '+esc(linkedEmail)+'.</small></div><button class="btn r" type="button" data-auth-action="unlink">Відв’язати email від профілю</button>'+phoneConfirmButton+'<button class="chip" type="button" data-auth-action="close">Закрити</button></section>';
  if(!S.authPanelOpen)return '<div class="account-security-actions"><button class="legal-footer-link" data-auth-action="open"><span><b>Вхід через email</b><small>Підключити пошту та пароль до цього профілю</small></span><span>→</span></button>'+phoneConfirmAction+'</div>';
  return '<section class="card col auth-link-panel"><div><b>Підключення входу через email</b><small>Створіть акаунт або увійдіть у вже підтверджений акаунт. Потім прив’яжіть його до цього Telegram-профілю.</small></div><form id="telegram-auth-form"><label for="tg-auth-email">Електронна пошта</label><input id="tg-auth-email" type="email" autocomplete="email" required placeholder="name@example.com"><label for="tg-auth-password">Пароль</label><input id="tg-auth-password" type="password" minlength="8" required placeholder="Не менше 8 символів"><div class="row"><button class="btn g" type="button" data-auth-action="signup">Створити акаунт</button><button class="btn" type="submit">Увійти</button></div><button class="btn g" type="button" data-auth-action="link">Прив’язати до Telegram</button><button class="btn g" type="button" data-auth-action="reset">Відновити пароль</button></form>'+(S.authMessage?'<p class="auth-message">'+esc(S.authMessage)+'</p>':'')+'<button class="chip" type="button" data-auth-action="close">Закрити</button></section>';
}
async function handleAuthAction(action,form){
  const email=(form?.querySelector('input[type=email]')?.value||'').trim().toLowerCase();
  const password=form?.querySelector('input[type=password]')?.value||'';
  try{
    S.authMessage='';
    if(action==='open'||action==='open-account'){S.authPanelOpen=true;render();return}
    if(action==='close'){S.authPanelOpen=false;render();return}
    if(action==='signup'){
      if(!email||password.length<8)throw new Error('Вкажіть пошту та пароль не коротше 8 символів.');
      const result=await window.MasajAuth.signUp(email,password);
      S.authMessage=result.session?'Акаунт створено. Завершіть створення профілю або прив’яжіть його до Telegram.':'Ми надіслали лист для підтвердження пошти. Після підтвердження поверніться сюди та увійдіть, щоб завершити створення профілю.';
    }else if(action==='logout'){
      await window.MasajAuth.signOut();
      S.me=null;S.cat=null;S.browserNeedsProfile=false;S.authMessage='Ви вийшли з акаунта.';
      if(hasTelegram){S.authPanelOpen=false;const [me,cat]=await Promise.all([api('/me'),api('/catalog')]);S.me=me;S.cat=cat;}
    }else if(action==='reset'){
      if(!email)throw new Error('Спочатку вкажіть електронну пошту.');
      await window.MasajAuth.resetPassword(email);
      S.authMessage='Якщо акаунт із такою поштою існує, на неї надіслано лист для відновлення пароля.';
    }else if(action==='link'){
      if(!hasTelegram)throw new Error('Прив’язку потрібно виконати всередині Telegram.');
      const session=await window.MasajAuth.getSession();
      if(!session)throw new Error('Спочатку увійдіть у підтверджений email-акаунт.');
      await api('/auth/link',{});
      S.authPanelOpen=false;
      const [me,cat]=await Promise.all([api('/me'),api('/catalog')]);
      S.me=me;S.cat=cat;S.authMessage='';
    }else if(action==='unlink'){
      if(!hasTelegram)throw new Error('Відв’язування доступне у профілі Telegram.');
      const session=await window.MasajAuth.getSession();
      if(!session)throw new Error('Увійдіть у підключений email-акаунт, щоб підтвердити дію.');
      const accepted=await new Promise(resolve=>{if(tg?.showConfirm)tg.showConfirm('Відв’язати email від цього профілю? Вхід через пошту припиниться, але сам email-акаунт не буде видалено.',resolve);else resolve(confirm('Відв’язати email від цього профілю? Сам email-акаунт не буде видалено.'))});
      if(!accepted)return;
      await api('/auth/unlink',{});
      await window.MasajAuth.signOut();
      S.authPanelOpen=false;
      const [me,cat]=await Promise.all([api('/me'),api('/catalog')]);
      S.me=me;S.cat=cat;S.authMessage='';
    }else throw new Error('Невідома дія.');
  }catch(e){S.authMessage=e.message||'Не вдалося виконати дію.'}
  render();
}
function render(){
  if(!S.me||!S.cat){
    $('#app').innerHTML=hasTelegram?'<div class="empty">Завантаження…</div>':authScreen();
    $('#nav').innerHTML='';
    if(!hasTelegram)bindAuthUi();
    return;
  }
  const keep=document.activeElement&&document.activeElement.id;
  const hero='';
  const prog=S.tab=='book'?`<div class="prog">${[1,2,3,4].map(i=>`<i class="${i<=S.step?'on':''}"></i>`).join('')}</div>`:'';
  const pageContent=S.tab==='legal'?viewLegal():S.tab==='notifications'?notificationArea.view():S.tab==='partners'?partnerArea.view():S.tab==='training'?partnerArea.trainingView():S.tab==='moderation'?partnerArea.reviewView():hero+prog+(S.tab=='book'?[viewStep1,viewStep2,viewStep3,viewStep4][S.step-1]():S.tab=='mine'?viewMine():S.tab=='profile'?viewPatientProfile():S.tab=='admin'?viewAdmin():S.tab=='support'?viewSupport():viewCab());
  $('#app').innerHTML=S.chatId?viewChat():pageContent+(S.tab==='legal'?'':legalFooter()+authLinkPanel());
  bindAuthUi();
  if(S.tab==='partners'||S.tab==='training')partnerArea.bind();
  if(S.tab==='notifications')notificationArea.bind();
  if(S.tab!='book')$('#app').style.paddingTop='16px';else $('#app').style.paddingTop='';
  const role=S.me.user.role;
  const allNav={
    patient:[['book','Знайти майстра','Пошук','⌕'],['mine','Мої записи','Записи','▣'],['partners','Партнери','Партнери','◇'],['notifications','Сповіщення','Сповіщення','♧'],['profile','Мій профіль','Профіль','◉'],['support','Допомога','Допомога','?'],['legal','Правила та умови','Правила','§']],
    partner:[['book','Знайти майстра','Пошук','⌕'],['mine','Мої записи','Записи','▣'],['partners','Партнерський кабінет','Партнери','◇'],['notifications','Сповіщення','Сповіщення','♧'],['profile','Мій профіль','Профіль','◉'],['support','Допомога','Допомога','?'],['legal','Правила та умови','Правила','§']],
    specialist:[['cab','Кабінет спеціаліста','Кабінет','▦'],['mine','Мої записи','Записи','▣'],['book','Знайти майстра','Пошук','⌕'],['notifications','Сповіщення','Сповіщення','♧'],['partners','Партнери','Партнери','◇'],['support','Допомога','Допомога','?'],['legal','Правила та умови','Правила','§']],
    admin:[['admin','Адміністрування','Адмін','⚙'],['cab','Кабінет','Кабінет','▦'],['moderation','Модерація','Модерація','✓'],['notifications','Сповіщення','Сповіщення','♧'],['partners','Партнери','Партнери','◇'],['support','Допомога','Допомога','?'],['legal','Правила та умови','Правила','§']],
    moderator:[['moderation','Модерація','Модерація','✓'],['partners','Партнери','Партнери','◇'],['notifications','Сповіщення','Сповіщення','♧'],['support','Допомога','Допомога','?'],['legal','Правила та умови','Правила','§']]
  };
  let navItems=(allNav[role]||allNav.patient).filter(([key])=>key!=='cab'||role!=='partner'||isStaff());
  if(role==='partner'&&isStaff()&&!navItems.some(([key])=>key==='cab'))navItems.push(['cab','Кабінет спеціаліста','Кабінет','▦']);
  if((S.partnerProfiles||[]).some(x=>{const p=x.partner_profiles,profile=Array.isArray(p)?p[0]:p;return profile?.partner_type==='training_center'&&profile.status==='approved';}))navItems.push(['training','Кабінет навчального центру','Навчання','▤']);
  const primary=navItems.filter(([key])=>['book','mine','partners','notifications','cab','admin','moderation'].includes(key)).slice(0,4);
  const moreItems=navItems.filter(([key])=>!primary.some(item=>item[0]===key));
  const moreActive=moreItems.some(([key])=>S.tab===key);
  const moreMenu=S.moreMenuOpen?'<div class="nav-more-menu" role="menu" aria-label="Інші розділи">'+moreItems.map(([key,label,compact,ico])=>'<button type="button" class="nav-more-item '+(S.tab===key?'on':'')+'" role="menuitem" data-a="tab" data-v="'+key+'"><span class="nav-more-icon">'+ico+'</span><span>'+label+'</span>'+(key==='notifications'&&S.notificationUnread?'<b class="nav-more-count">'+S.notificationUnread+'</b>':'')+'</button>').join('')+'</div>':'';
  $('#nav').innerHTML=primary.map(([key,label,compact,ico])=>{const badge=key==='notifications'&&S.notificationUnread?'<span class="nav-badge">'+(S.notificationUnread>99?'99+':S.notificationUnread)+'</span>':'';return '<button type="button" class="nav-item '+(S.tab===key?'on':'')+'" data-a="tab" data-v="'+key+'" aria-label="'+label+'" aria-current="'+(S.tab===key?'page':'false')+'"><span class="nav-icon">'+ico+'</span><span class="nav-label-full">'+label+'</span><span class="nav-label-compact">'+compact+'</span>'+badge+'</button>'}).join('')+'<button type="button" class="nav-item nav-more-trigger '+(S.moreMenuOpen||moreActive?'on':'')+'" data-a="more" aria-expanded="'+!!S.moreMenuOpen+'"><span class="nav-icon">•••</span><span class="nav-label-full">Ще</span><span class="nav-label-compact">Ще</span></button>'+moreMenu;
  if(keep){const e=document.getElementById(keep);e&&e.focus()}
  if(!hasTelegram){renderBrowserAction();return}
  const mb=tg.MainButton,bk=tg.BackButton;
  if(S.tab=='book'){
    const ready=S.step===1?false:S.step===2?!!S.svc&&(!S.salonBooking||!!S.spec):S.step===3?!!(S.date&&S.slot):true;
    mb.setText(S.step===2?'До календаря':S.step===3?'До контактів':'Підтвердити запис');
    if(S.step===1)mb.hide();else{mb.show();ready?mb.enable():mb.disable()}
    mb.color=ready?'#cbd5e1':'#65748a';mb.setParams({color:ready?'#cbd5e1':'#65748a',text_color:'#142033'});
    S.step>1?bk.show():bk.hide();
  }else{mb.hide();bk.hide()}
}
function bindAuthUi(){
  const recoveryForm=$('#browser-password-recovery');
  if(recoveryForm&&!recoveryForm.dataset.bound){recoveryForm.dataset.bound='1';recoveryForm.addEventListener('submit',async e=>{e.preventDefault();try{const password=$('#recovery-password').value;if(password.length<8)throw new Error('Пароль має містити щонайменше 8 символів.');await window.MasajAuth.updatePassword(password);history.replaceState(null,'',window.location.pathname+window.location.search);S.authMessage='Пароль успішно змінено. Увійдіть у свій акаунт.';render()}catch(err){S.authMessage=err.message;render()}})}
  const onboardingForm=$('#browser-profile-onboarding');
  if(onboardingForm&&!onboardingForm.dataset.bound){onboardingForm.dataset.bound='1';onboardingForm.addEventListener('submit',async e=>{e.preventDefault();const button=onboardingForm.querySelector('button[type=submit]');button.disabled=true;try{await api('/auth/bootstrap',{full_name:$('#browser-profile-name').value.trim(),phone:$('#browser-profile-phone').value.trim()});S.browserNeedsProfile=false;S.authMessage='';await startAuthenticatedApp();}catch(error){S.authMessage=error.message||'Не вдалося створити профіль.';render();}finally{button.disabled=false;}});}
  const authForm=$('#browser-auth-form'),telegramForm=$('#telegram-auth-form');
  if(authForm&&!authForm.dataset.bound){authForm.dataset.bound='1';authForm.addEventListener('submit',async e=>{e.preventDefault();try{await window.MasajAuth.signIn($('#auth-email').value,$('#auth-password').value);S.authMessage='';await startAuthenticatedApp()}catch(err){S.authMessage=err.message;render()}})}
  if(telegramForm&&!telegramForm.dataset.bound){telegramForm.dataset.bound='1';telegramForm.addEventListener('submit',async e=>{e.preventDefault();try{await window.MasajAuth.signIn($('#tg-auth-email').value,$('#tg-auth-password').value);S.authMessage='Вхід виконано. Тепер натисніть «Прив’язати до Telegram».';render()}catch(err){S.authMessage=err.message;render()}})}
  document.querySelectorAll('[data-auth-action]').forEach(button=>{if(button.dataset.bound)return;button.dataset.bound='1';button.addEventListener('click',()=>handleAuthAction(button.dataset.authAction,button.closest('section')||button.closest('form')));});
}
function renderBrowserAction(){
  let host=$('#browser-action');
  if(!host)return;
  if(S.tab!=='book'||S.step===1){host.innerHTML='';return}
  const label=S.step===2?'До календаря':S.step===3?'До контактів':'Підтвердити запис';
  host.innerHTML='<button class="btn" id="browser-main-action">'+label+'</button>';
  $('#browser-main-action').onclick=main;
}
async function startAuthenticatedApp(){
  try{
    const [me,cat]=await Promise.all([api('/me'),api('/catalog')]);
    S.me=me;S.cat=cat;
    let savedPartnerInvite=false;try{savedPartnerInvite=!!localStorage.getItem('masaj_partner_invite_pending')}catch(error){}const hasPartnerInvite=new URLSearchParams(window.location.hash.slice(1)).has('partner_invite')||savedPartnerInvite,openParams=new URLSearchParams(window.location.search),openPartnerCabinet=openParams.get('open')==='partners'||openParams.has('invitation');if(hasPartnerInvite||openPartnerCabinet){S.tab='partners';await partnerArea.load();}else if(['partner','specialist'].includes(me.user.role)){await partnerArea.load();}else if(me.user.role==='moderator'){S.tab='moderation';await partnerArea.loadReview();}S.f.name=me.user.full_name||'';if(me.user.phone)S.f.phone=mask(me.user.phone);
    S.authMessage='';render();
    // Optional panels must not delay first paint after authentication.
    loadPublicReviews(1).then(()=>{if(S.tab==='home')render();}).catch(error=>{S.publicReviews=[];console.warn('public reviews unavailable',error)});
    const previousUnread=S.notificationUnread||0;
    notificationArea.load().then(()=>{if(S.tab==='notifications'||(S.notificationUnread||0)!==previousUnread)render();}).catch(error=>console.warn('notifications unavailable',error));
  }catch(e){
    S.me=null;S.cat=null;
    if(!hasTelegram&&String(e.message||'').includes("Обліковий запис ще не повʼязаний із профілем Masaj.pt")){S.browserNeedsProfile=true;S.authMessage='';render();return;}
    S.authMessage=e.message;render()
  }
}
const act=window.MasajActions.createActionDispatcher({S,tg,hap,$,run,say,render,discoverNearbySettlements,stopChatPolling,loadMine,loadCab,loadAdmin,isAdmin,rejectModal,loadPublicReviews,openRescheduleRequestModal,openChat,fetchStaffAppointments,spId,api,loadDays,loadPatientProfile});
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
let notificationPollBusy=false;
async function refreshVisibleNotifications(){
  if(notificationPollBusy||document.visibilityState!=='visible'||!S.me)return;
  notificationPollBusy=true;
  const previous=S.notificationUnread||0;
  const previousRows=JSON.stringify(S.notifications||[]);
  try{
    await notificationArea.load();
    if(S.tab==='notifications'||(S.notificationUnread||0)!==previous||JSON.stringify(S.notifications||[])!==previousRows)render();
  }catch(error){console.warn('notification refresh',error)}
  finally{notificationPollBusy=false;}
}
const notificationPollTimer=setInterval(refreshVisibleNotifications,8000);

document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){refreshVisibleAppointments();refreshVisibleNotifications()}});

(async function init(){
  if(window.location.hash.includes('type=recovery')){render();return}
  if(hasTelegram){
    tg.ready();tg.expand();
    tg.MainButton.onClick(main);
    tg.BackButton.onClick(()=>{if(S.step>1){S.step--;render()}});
    await startAuthenticatedApp();
    return;
  }
  try{
    const session=await window.MasajAuth.getSession();
    if(!session){render();return}
    await startAuthenticatedApp();
  }catch(e){S.authMessage=e.message;render()}
})();
