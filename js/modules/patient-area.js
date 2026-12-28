(function(global){
  function createPatientArea({state,api,run,render,say,escapeHtml,formatDate,statusLabels,fetchStaffAppointments}){
    const S=state,esc=escapeHtml,fd=formatDate,ST=statusLabels,$=selector=>document.querySelector(selector);
    let chatPollTimer=null;
    function chatMessagesHtml(){
      if(!S.chatData)return '<div class="empty">Завантаження чату…</div>';
      if(!S.chatData.messages.length)return '<div class="chat-empty">Почніть розмову. Можна уточнити деталі запису ще до його підтвердження.</div>';
      return S.chatData.messages.map(m=>'<div class="chat-line '+(m.mine?'mine':'theirs')+'"><div class="chat-bubble">'+esc(m.body)+'</div><small>'+esc(m.mine?'Ви':m.sender_name)+' · '+new Date(m.created_at).toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'})+'</small></div>').join('');
    }
    function viewChat(){
      if(!S.chatData)return '<div class="chat-head"><button class="chip" data-a="chat-close">← Назад</button><b>Чат запису</b></div><div class="empty">Завантаження чату…</div>';
      const a=S.chatData.appointment;
      return '<section class="chat-shell"><header class="chat-head"><button class="chip" data-a="chat-close">← Назад</button><div><b>'+(a.is_patient?'Чат зі спеціалістом':'Чат із пацієнтом')+'</b><small>'+esc(a.is_patient?a.specialist_name:a.patient_name)+'</small></div><span class="st '+a.status+'">'+(ST[a.status]||a.status)+'</span></header>'+(a.status==='rejected'&&!a.chat_closed_at?'<button class="btn r chat-delete-top" data-a="chat-delete-rejected" data-id="'+a.id+'">🗑 Видалити чат зараз</button>':'')+'<div class="chat-context"><b>'+esc(a.service_title||'Запис на масаж')+'</b><small>'+fd(a.date)+' · '+a.start_time+'</small>'+(a.chat_closed_at?'<div class="chat-closed-notice">🔒 Чат закрито. Історія буде автоматично видалена через 3 дні після закриття.</div>':'<small>Можна листуватися ще до підтвердження заявки.</small>')+'</div><div class="chat-messages" id="chat-messages">'+chatMessagesHtml()+'</div>'+(a.chat_closed_at?'<small class="chat-footnote">Чат доступний лише для перегляду до автоматичного видалення повідомлень.</small>':'<form class="chat-compose" id="chat-form"><textarea id="chat-input" rows="1" maxlength="2000" placeholder="Напишіть повідомлення…">'+esc(S.chatDraft)+'</textarea><button class="chat-send" type="submit" aria-label="Надіслати">➤</button></form><small class="chat-footnote">Повідомлення зберігаються в історії цього запису.</small>')+(a.can_close&&a.status==='completed'&&a.has_review&&!a.chat_closed_at?'<button class="btn r" data-a="chat-close-for-all" data-id="'+a.id+'">🔒 Завершити чат і запланувати видалення через 3 дні</button>':'')+'</section>';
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
    
    function loadMine(){return run(async()=>{const result=await api('/appointments/mine?offset=0');S.mine=result.appointments||[];S.mineHasMore=result.has_more===true;S.mineNextOffset=Number(result.next_offset)||S.mine.length;S.minePage=10})}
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
    async function loadPatientProfile(){S.patientProfile=(await api('/patient/profile')).profile;return S.patientProfile}
    function viewPatientProfile(){
      if(!S.patientProfile)return '<div class="empty">Завантаження профілю…</div>';
      const p=S.patientProfile,avg=p.rating_average,stars=avg===null?'☆☆☆☆☆':'★'.repeat(Math.round(avg))+'☆'.repeat(5-Math.round(avg));
      const registered=p.registered_at?new Date(p.registered_at).toLocaleDateString('uk-UA',{day:'numeric',month:'long',year:'numeric'}):'—';
      const phoneAction=p.phone_verified_at?'':S.me?.user?.telegram_id?'<div class="row profile-contact-actions"><a class="btn g" href="https://t.me/Massaj_reestr_bot?start=verifyphone" target="_blank" rel="noopener noreferrer">Підтвердити номер телефону</a></div>':'<p class="hint">Для підтвердження номера потрібен Telegram, прив’язаний до цього профілю.</p>';
      return '<section class="patient-own-profile"><div class="patient-own-profile-head"><div class="patient-avatar">👤</div><div><h2>'+esc(p.full_name||'Профіль пацієнта')+'</h2><small>Ваш особистий профіль</small></div></div><div class="patient-profile-stats"><div class="patient-profile-stat"><small>У сервісі з</small><b>'+registered+'</b></div><div class="patient-profile-stat"><small>Отримано послуг</small><b>'+Number(p.completed_services||0)+'</b></div><div class="patient-profile-stat"><small>Рейтинг</small><b>'+(avg===null?'Ще немає оцінок':Number(avg).toFixed(1)+'/5')+'</b><span class="patient-profile-stars">'+stars+'</span><small>'+Number(p.rating_count||0)+' оцінок</small></div></div><div class="patient-profile-contacts">'+(p.phone?'<div><small>Телефон</small><b>'+esc(p.phone)+'</b><small>'+(p.phone_verified_at?'Підтверджено':'Не підтверджено')+'</small></div>':'<div><small>Телефон</small><b>Не додано</b></div>')+(p.email?'<div><small>Email</small><b>'+esc(p.email)+'</b></div>':'')+'</div>'+phoneAction+'<p class="hint">'+(S.me?.user?.telegram_id?'Натисніть кнопку, щоб Telegram надіслав саме ваш номер телефону та зберіг його у профілі. ':'')+'Рейтинг формується за оцінками спеціалістів після наданих послуг. Його бачать спеціалісти під час розгляду ваших заявок.</p></section>';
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
      return '<h3>Мої записи</h3>'+tools+'<small class="hint">Показано '+visible.length+' із '+filtered.length+'</small>'+(cards||'<div class="empty">Записів у цій категорії немає.</div>')+(visible.length<filtered.length?'<button class="btn g" data-a="mine-more" data-v="visible">Показати ще</button>':(S.mineHasMore?'<button class="btn g" data-a="mine-more" data-v="fetch">Завантажити наступні записи</button>':''));
    }
    return Object.freeze({chatMessagesHtml,viewChat,openChat,stopChatPolling,startChatPolling,loadMine,loadPatientProfile,viewPatientProfile,rescheduleControls,openRescheduleRequestModal,viewMine});
  }
  global.MasajPatientArea=Object.freeze({createPatientArea});
})(window);
