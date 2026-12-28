(function(root){
  function createPatientActions(deps){
    const {S,tg,$,run,say,render,discoverNearbySettlements,stopChatPolling,loadMine,loadCab,loadAdmin,isAdmin,rejectModal,loadPublicReviews,openRescheduleRequestModal,openChat,fetchStaffAppointments,spId,api,loadDays}=deps;
    const confirmAction=(message,callback)=>{if(tg&&typeof tg.showConfirm==="function"){tg["showConfirm"](message,callback);return;}callback(typeof root.confirm==="function"?root.confirm(message):false);};
    const handled=new Set(["mine-more","mine-filter","review-submit","chat-close","chat-delete-rejected","chat-close-for-all","chat-send","cancel","reschedule-respond"]);
    function handle(a,d,el){
      if(!handled.has(a))return false;
      if (a==='mine-more') {
        if(d.v==='fetch'){
          run(async()=>{const offset=Number(S.mineNextOffset)||0;const result=await api('/appointments/mine?offset='+offset);S.mine=[...(S.mine||[]),...(result.appointments||[])];S.mineHasMore=result.has_more===true;S.mineNextOffset=Number(result.next_offset)||offset+(result.appointments||[]).length;S.minePage=(S.minePage||10)+10;});
        }else{S.minePage=(S.minePage||10)+10;render()}
        return true;
      }
      if (a==='mine-filter'&&['planned','completed','rejected','cancelled','transferred','all'].includes(d.v)) {
        {S.mineFilter=d.v;S.minePage=10;render()}
        return true;
      }
      if (a==='review-submit') {
        run(async()=>{const rating=Number($('#review-rating-'+d.id).value),comment=$('#review-comment-'+d.id).value;await api('/reviews',{appointment_id:d.id,rating,comment});S.mine=(await api('/appointments/mine')).appointments;await loadPublicReviews(1);say('Дякуємо за ваш відгук!')})
        return true;
      }
      if (a=='chat-close') {
        {const wasStaff=!S.chatData?.appointment?.is_patient;S.chatId=null;S.chatData=null;S.chatDraft='';stopChatPolling();if(wasStaff)loadCab();else loadMine()}
        return true;
      }
      if (a==='chat-delete-rejected') {
        confirmAction('Видалити всю переписку цього запису без можливості відновлення? Чат буде видалено одразу для вас і співрозмовника.',ok=>ok&&run(async()=>{await api('/chat/delete',{appointment_id:d.id});stopChatPolling();S.chatId=null;S.chatData=null;if(S.tab==='mine')S.mine=(await api('/appointments/mine')).appointments;else S.reqs=await fetchStaffAppointments();say('Переписку видалено для обох учасників')}))
        return true;
      }
      if (a==='chat-close-for-all') {
        confirmAction('Закрити чат для обох учасників? Переписка стане недоступною для надсилання повідомлень і буде автоматично видалена через 3 дні.',ok=>ok&&run(async()=>{await api('/chat/close',{appointment_id:d.id});if(S.chatId===d.id){S.chatData=await api('/chat?appointment_id='+encodeURIComponent(d.id));stopChatPolling()}await api('/staff/appointments').then(x=>{S.reqs=x.appointments});render()}))
        return true;
      }
      if (a=='chat-send') {
        run(async()=>{const message=S.chatDraft.trim();if(!message)return;const id=S.chatId;await api('/chat/send',{appointment_id:id,message});S.chatDraft='';S.chatData=await api('/chat?appointment_id='+encodeURIComponent(id));render();const box=$('#chat-messages');if(box)box.scrollTop=box.scrollHeight});
        return true;
      }
      if (a=='cancel') {
        confirmAction('Скасувати цей запис?',ok=>ok&&run(async()=>{await api('/appointments/cancel',{id:d.id});S.mine=(await api('/appointments/mine')).appointments}));
        return true;
      }
      if (a==='reschedule-respond') {
        confirmAction(d.v==='accept'?'Погодити запропонований час? Після підтвердження запис буде перенесено.':'Відхилити пропозицію? Поточний час запису залишиться без змін.',ok=>ok&&run(async()=>{await api('/appointments/reschedule-request/respond',{id:d.id,decision:d.v});if(S.tab==='mine')S.mine=(await api('/appointments/mine')).appointments;else{S.reqs=await fetchStaffAppointments();if(S.ct==='cal')S.staffCalendar=S.reqs;}render();say(d.v==='accept'?'Перенесення погоджено':'Пропозицію відхилено')}))
        return true;
      }
      return true;
    }
    return handle;
  }
  root.MasajPatientActions=Object.freeze({createPatientActions});
})(window);
