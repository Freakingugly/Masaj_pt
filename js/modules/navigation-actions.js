(function(root){
  function createNavigationActions(deps){
    const {S,tg,$,run,say,render,discoverNearbySettlements,stopChatPolling,loadMine,loadCab,loadAdmin,isAdmin,rejectModal,loadPublicReviews,openRescheduleRequestModal,openChat,fetchStaffAppointments,spId,api,loadDays,loadPatientProfile}=deps;
    const handled=new Set(["legal-open","legal-back","tab","more","admin-menu-open","admin-menu-close","atab","reviews-page","partner-review","mode","spec","svc","back-spec","back-service","salon","salon-back","salon-service","salon-spec","training-course","training-back","training-session","training-apply","month","spec-scroll","date","slot","chat-open","ct"]);
    function handle(a,d,el){
      if(!handled.has(a))return false;
      if (a==='legal-open') {
        {if(S.chatId){S.chatId=null;S.chatData=null;stopChatPolling()}S.legalReturn=S.tab;S.tab='legal';render()}
        return true;
      }
      if (a==='legal-back') {
        {S.tab=S.legalReturn&&S.legalReturn!=='legal'?S.legalReturn:'book';render()}
        return true;
      }
      if (a==='more') { S.moreMenuOpen=!S.moreMenuOpen;render();return true; }
      if (a=='tab' && d.v==='training') {
        S.moreMenuOpen=false;
        run(async()=>{await root.MasajPartnerAreaInstance.load();const allowed=(S.partnerProfiles||[]).some(x=>{const p=x.partner_profiles,profile=Array.isArray(p)?p[0]:p;return profile?.partner_type==='training_center'&&profile.status==='approved';});if(!allowed){say('Для цього акаунта немає активного доступу до навчального центру.');S.tab='partners';}else S.tab='training';render();});
        return true;
      }
      if (a=='tab') {
        S.moreMenuOpen=false;
        const allowed={training:['patient','specialist','admin','moderator','partner'],notifications:['patient','specialist','admin','moderator','partner'],book:['patient','partner','specialist','admin'],mine:['patient','partner','specialist','admin'],profile:['patient','partner'],partners:['patient','specialist','admin','moderator','partner'],moderation:['admin','moderator'],cab:['specialist','admin','partner'],support:['patient','specialist','admin','moderator','partner'],legal:['patient','specialist','admin','moderator','partner'],admin:['admin']};if(!allowed[d.v]||!allowed[d.v].includes(S.me?.user?.role)||(d.v==='cab'&&S.me?.user?.role==='partner'&&!(S.partnerTeamSpecialists||[]).length&&!S.me?.specialist_id)){say('Ця вкладка недоступна для вашої ролі або у вас ще немає приєднаних спеціалістів.');return true;}
        {if(S.chatId){S.chatId=null;S.chatData=null;stopChatPolling()}S.tab=d.v;if(S.tab==='notifications')run(async()=>{await root.MasajNotificationAreaInstance.load();render()});else if(S.tab=='mine')loadMine();else if(S.tab==='profile')run(async()=>{S.patientProfile=null;await loadPatientProfile()});else if(S.tab==='partners')run(async()=>{await root.MasajPartnerAreaInstance.load();render()});else if(S.tab==='moderation')run(async()=>{await root.MasajPartnerAreaInstance.loadReview();render()});else if(S.tab=='cab')loadCab();else if(S.tab=='support'){if(S.me.user.role==='moderator'){run(async()=>{S.adminSupport=(await api('/admin/support'+(S.supportFilter!=='all'?'?status='+S.supportFilter:''))).tickets;render()})}else{S.supportTickets=null;run(async()=>{S.supportTickets=(await api('/support/tickets')).tickets})}}else if(S.tab=='admin'){S.at='overview';S.editSpec=undefined;S.editSvc=undefined;loadAdmin()}else render()}
        return true;
      }
      if (a==='admin-menu-open') {
        if(!['admin','moderator'].includes(S.me?.user?.role)){say('Недостатньо прав.');return true;}
        {S.adminMenuOpen=true;render()}
        return true;
      }
      if (a==='admin-menu-close') {
        {S.adminMenuOpen=false;render()}
        return true;
      }
      if (a=='atab') {
        if(S.me?.user?.role!=='admin'){say('Цей розділ доступний лише адміністратору.');return true;}
        {S.adminMenuOpen=false;S.at=d.v;S.editSpec=undefined;S.editSvc=undefined;S.adminServiceRows=null;S.adminApps=null;loadAdmin()}
        return true;
      }
      if (a==='partner-review') {if(!['admin','moderator'].includes(S.me?.user?.role)){say('Недостатньо прав для розгляду заявок.');return true;}run(async()=>{const note=$('#partner-note-'+d.id)?.value||'';await root.MasajPartnerAreaInstance.review(d.id,d.status,note)});return true;}
      if (a==='reviews-page') {
        run(async()=>{const next=Math.max(1,Math.min(S.reviewPages,S.reviewPage+Number(d.v)));if(next!==S.reviewPage){await loadPublicReviews(next);render();$('#app').scrollIntoView({behavior:'smooth',block:'end'})}})
        return true;
      }
      if (a==='ct') {const role=S.me?.user?.role,allowed=role==='specialist'?['req','cal','sch','services','profile','stats']:role==='admin'?['req','cal','sch','services']:role==='partner'&&(S.partnerTeamSpecialists||[]).length?['req','cal','sch','services',...(S.me?.specialist_id?['profile','stats']:[])]:S.me?.specialist_id?['req','cal','sch','services','profile','stats']:[];if(!allowed.length){say('Кабінет спеціаліста недоступний для вашої ролі.');return true;}if(!allowed.includes(d.v)){say('Цей розділ кабінету недоступний для вашої ролі.');return true;}}
      if (a=='mode') {
        {S.mode=d.v;render()}
        return true;
      }
      if (a==='training-course') {
        const course=(S.cat?.trainingCenters||[]).flatMap(center=>center.courses||[]).find(item=>item.id===d.id);
        if(!course)return true;
        S.trainingSelected=course;S.trainingSessionSelected=null;S.salonSelected=null;S.salonBooking=false;S.spec=null;S.svc=null;S.step=1;render();return true;
      }
      if (a==='training-back') { S.trainingSelected=null;S.trainingSessionSelected=null;S.step=1;render();return true; }
      if (a==='training-session') { S.trainingSessionSelected=d.id;render();return true; }
      if (a==='training-apply') {
        if(!S.trainingSelected||!S.trainingSessionSelected){say('Оберіть групу, щоб подати заявку.');return true;}
        if(!S.me?.user?.phone){say('Спочатку додайте та підтвердіть номер телефону у своєму профілі.');return true;}
        run(async()=>{await api('/training/enroll',{course_id:S.trainingSelected.id,session_id:S.trainingSessionSelected});S.trainingSelected=null;S.trainingSessionSelected=null;say('Заявку на навчання надіслано. Очікуйте підтвердження від навчального центру.');});
        return true;
      }
      if (a==='salon') { S.salonSelected=(S.cat.salons||[]).find(x=>x.id===d.id)||null;S.salonBooking=false;S.spec=null;S.svc=null;S.step=1;render();return true; }
      if (a==='salon-back') { S.salonSelected=null;S.salonBooking=false;S.spec=null;S.svc=null;S.step=1;render();return true; }
      if (a==='salon-service') { const service=S.salonSelected?.service_options?.find(x=>x.id===d.id);if(!service)return;S.svc={id:service.id,title:service.title,description:service.description,price:service.price,duration_minutes:service.duration_minutes,equipment_fee:0,equipment_fee_title:service.equipment_fee_title,...(service.salon_profile_id?{salon_profile_id:service.salon_profile_id}:{})};S.spec=null;S.salonBooking=true;S.step=2;render();return true; }
      if (a==='salon-spec') { const service=S.salonSelected?.service_options?.find(x=>x.id===S.svc?.id),person=service?.specialists?.find(x=>x.id===d.id),specialist=S.cat.specialists.find(x=>x.id===d.id);if(!person||!specialist)return;S.spec=specialist;S.svc=service?.salon_profile_id?{...service,price:person.price,duration_minutes:person.duration_minutes,equipment_fee:0,equipment_fee_title:'Індивідуальний інвентар'}:specialist.service_options.find(x=>x.id===service.id);render();return true; }
      if (a=='spec') {
        {const p=S.cat.specialists.find(x=>x.id==d.id);if(!p)return;S.spec=p;S.svc=null;S.step=2;render()}
        return true;
      }
      if (a=='svc') {
        {const s=S.spec?.service_options?.find(x=>x.id===d.id);if(!s)return;S.svc=s;S.date=null;S.slot=null;S.slots=[];render()}
        return true;
      }
      if (a=='back-spec') { if(S.salonBooking){S.spec=null;S.svc=null;S.salonBooking=false;S.step=1;render()}else{S.step=1;S.svc=null;render()} return true; }
      if (a=='back-service') {
        {S.step=2;S.date=null;S.slot=null;S.slots=[];render()}
        return true;
      }
      if (a=='month') {
        {S.off=Math.max(0,Math.min(2,S.off+Number(d.v)));S.date=null;S.slot=null;S.slots=[];run(loadDays)}
        return true;
      }
      if (a=='spec-scroll') {
        {const track=$('#specialist-carousel');if(track)track.scrollBy({left:track.clientWidth*.86*Number(d.v),behavior:'smooth'})}
        return true;
      }
      if (a=='date') {
        const todayParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),todayMap=Object.fromEntries(todayParts.map(x=>[x.type,x.value])),todayKey=todayMap.year+'-'+todayMap.month+'-'+todayMap.day;
        if(d.v<todayKey){say('Минулі дати недоступні для запису. Оберіть сьогоднішній або майбутній день.');return true;}
        run(async()=>{S.date=d.v;S.slot=null;const salonQuery=S.svc.salon_profile_id?`&salon_profile_id=${encodeURIComponent(S.svc.salon_profile_id)}`:'';S.slots=(await api(`/slots?specialist_id=${S.spec.id}&service_id=${S.svc.id}&date=${d.v}${salonQuery}`)).slots});
        return true;
      }
      if (a=='slot') {
        {S.slot=d.v;render()}
        return true;
      }
      if (a=='chat-open') {
        run(async()=>{await openChat(d.id)});
        return true;
      }
      if (a=='ct') {
        {S.ct=d.v;S.reqs=null;S.sch=null;S.staffServices=null;S.staffCalendar=null;S.staffStats=null;S.profile=null;S.serviceForm=false;loadCab()}
        return true;
      }
      return true;
    }
    return handle;
  }
  root.MasajNavigationActions=Object.freeze({createNavigationActions});
})(window);
