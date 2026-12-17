(function(root){
  function createPartnerArea({state,api,escapeHtml,formatDate,render,say}){
    const S=state,esc=escapeHtml,fd=formatDate;
    const types=[['specialist','Спеціаліст-партнер'],['salon_spa_studio','Салон, SPA або студія'],['brand_supplier','Бренд або постачальник'],['training_center','Навчальний центр']];
    const statuses={new:'Нова',reviewing:'На розгляді',needs_info:'Потрібна інформація',approved:'Схвалено',rejected:'Відхилено',suspended:'Призупинено'};
    const methods={telegram:'Telegram ID',email:'Email',phone:'Телефон',link:'Одноразове посилання'};
    const teams=new Map(),openTeams=new Set();
    let inviteToken=new URLSearchParams(window.location.search).get('partner_invite')||'';
    async function load(){
      const [mine,profiles,invitations]=await Promise.all([api('/partner/application'),api('/partner/profiles'),api('/partner/invitations')]);
      S.partnerApplications=mine.applications||[];S.partnerProfiles=profiles.profiles||[];
      S.partnerInvitations=invitations||{sent:[],received:[]};
    }
    async function loadTeam(profileId){const data=await api('/partner/team?profile_id='+encodeURIComponent(profileId));teams.set(profileId,data);return data;}
    async function loadReview(){const result=await api('/admin/partner-applications');S.partnerReviewApplications=result.applications||[];}
    function teamView(entry){
      const profile=entry.partner_profiles||{},id=entry.partner_profile_id,role=entry.member_role,opened=openTeams.has(id),team=teams.get(id);
      let html='<section class="partner-team-block"><button type="button" class="btn g" data-partner-action="toggle-team" data-profile="'+esc(id)+'">'+(opened?'Сховати команду':'Керувати командою · '+(role==='owner'?'Власник':role==='manager'?'Менеджер':'Учасник'))+'</button>';
      if(!opened)return html+'</section>';
      if(!team)return html+'<p class="muted">Завантаження команди…</p></section>';
      html+='<div class="partner-team-list"><h4>Учасники команди</h4>';
      html+=(team.members||[]).map(member=>{
        const user=member.users||{},name=user.full_name||user.username||'Учасник',isSelf=member.user_id===S.me?.user?.id;
        const roleName=member.member_role==='owner'?'Власник':member.member_role==='manager'?'Менеджер':'Учасник';
        return '<div class="partner-member-row"><div><b>'+esc(name)+'</b><small>'+roleName+(isSelf?' · це ви':'')+'</small></div><div class="partner-member-actions">'+(team.my_role==='owner'&&member.member_role!=='owner'&&!isSelf?'<button class="chip" type="button" data-partner-action="member-role" data-profile="'+esc(id)+'" data-user="'+esc(member.user_id)+'" data-role="'+(member.member_role==='manager'?'member':'manager')+'">'+(member.member_role==='manager'?'Зробити учасником':'Зробити менеджером')+'</button>':'')+(['owner','manager'].includes(team.my_role)&&member.member_role!=='owner'&&!isSelf&&(team.my_role==='owner'||member.member_role==='member')?'<button class="chip danger" type="button" data-partner-action="remove-member" data-profile="'+esc(id)+'" data-user="'+esc(member.user_id)+'">Видалити</button>':'')+'</div></div>';
      }).join('');
      if(['owner','manager'].includes(team.my_role)){
        html+='<h4>Запросити до команди</h4><form class="partner-invite-form" data-partner-form="'+esc(id)+'"><label>Спосіб запрошення</label><select name="method"><option value="telegram">Telegram ID</option><option value="email">Email</option><option value="phone">Телефон</option><option value="link">Одноразове посилання</option></select><label>Telegram ID / email / телефон</label><input name="target" maxlength="254" placeholder="Вкажіть дані людини"><button class="btn primary" type="submit">Створити запрошення</button><p class="muted">Запрошення діє 7 днів. Для посилання його можна використати лише один раз.</p></form>';
        const invites=team.invitations||[];
        html+='<h4>Очікують відповіді</h4>'+(invites.length?invites.map(inv=>'<div class="partner-invite-row"><span>'+esc(methods[inv.invite_method]||inv.invite_method)+' · '+esc(inv.target_email_normalized||inv.target_phone_normalized||inv.target_telegram_id||'Посилання')+'<small>До '+fd(inv.expires_at)+'</small></span><button class="chip danger" type="button" data-partner-action="revoke" data-id="'+esc(inv.id)+'" data-profile="'+esc(id)+'">Відкликати</button></div>').join(''):'<p class="muted">Активних запрошень немає.</p>');
      }else html+='<p class="muted">Учасник може переглядати склад команди, але не може запрошувати чи видаляти людей.</p>';
      return html+'</div></section>';
    }
    function view(){
      const apps=S.partnerApplications||[],profiles=S.partnerProfiles||[],inv=S.partnerInvitations||{sent:[],received:[]};
      let html='<section class="partner-page"><header><small>MASAJ · ПАРТНЕРСТВО</small><h2>Партнерський кабінет</h2><p>Керуйте партнерськими профілями, командами та запрошеннями.</p></header>';
      if(inviteToken)html+='<div class="card col partner-incoming-invite"><h3>Вас запросили до партнерської команди</h3><p>Підтвердіть запрошення, щоб приєднатися до команди.</p><button class="btn primary" type="button" data-partner-action="accept-link">Прийняти запрошення</button></div>';
      if((inv.received||[]).length)html+='<div class="card col"><h3>Запрошення для вас</h3>'+(inv.received||[]).map(x=>'<div class="partner-invite-row"><span><b>'+esc(x.partner_profiles?.display_name||'Партнерська команда')+'</b><small>'+esc(methods[x.invite_method]||x.invite_method)+' · до '+fd(x.expires_at)+'</small></span><button class="btn" type="button" data-partner-action="accept" data-id="'+esc(x.id)+'">Прийняти</button></div>').join('')+'</div>';
      if(profiles.length)html+='<div class="card col"><h3>Мої партнерські профілі</h3>'+profiles.map(x=>'<div class="partner-profile-row"><div><b>'+esc(x.partner_profiles?.display_name||'Партнер')+'</b><small>'+(x.member_role==='owner'?'Власник':x.member_role==='manager'?'Менеджер':'Учасник')+' · '+esc(statuses[x.partner_profiles?.status]||x.partner_profiles?.status||'')+'</small></div></div>'+teamView(x)).join('')+'</div>';
      if(S.partnerInviteLink)html+='<div class="card col"><h3>Посилання створено</h3><p>Це посилання показується лише зараз. Скопіюйте його та передайте запрошеній людині.</p><input readonly value="'+esc(S.partnerInviteLink)+'" id="partner-invite-link"><button class="btn g" type="button" data-partner-action="copy-link">Скопіювати посилання</button></div>';
      html+='<form class="card col" id="partner-application-form"><h3>Заявка на партнерство</h3><label for="partner-type">Тип партнера</label><select id="partner-type" required>'+types.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select><label for="partner-name">Назва організації або проєкту</label><input id="partner-name" maxlength="160" required placeholder="Назва"><label for="partner-description">Короткий опис</label><textarea id="partner-description" maxlength="3000" rows="3" placeholder="Чим займаєтесь і що пропонуєте"></textarea><label for="partner-website">Сайт (необов’язково)</label><input id="partner-website" maxlength="300" type="url" placeholder="https://"><label for="partner-location">Місто / адреса</label><input id="partner-location" maxlength="300" placeholder="Місто"><label for="partner-phone">Контактний телефон</label><input id="partner-phone" maxlength="30" required value="'+esc(S.me?.user?.phone||'')+'"><p class="muted">Для заявки потрібен підтверджений email. Після схвалення профіль буде приватним, доки ви окремо не дозволите публікацію.</p><button class="btn primary" type="submit">Надіслати заявку</button><div id="partner-form-message" aria-live="polite"></div></form>';
      html+='<div class="card col"><h3>Мої заявки</h3>'+(apps.length?apps.map(x=>'<div class="partner-application-row"><div><b>'+esc(types.find(t=>t[0]===x.partner_type)?.[1]||x.partner_type)+'</b><small>'+fd(x.created_at)+'</small></div><span class="st '+esc(x.status)+'">'+esc(statuses[x.status]||x.status)+'</span>'+(x.admin_note?'<p>'+esc(x.admin_note)+'</p>':'')+'</div>').join(''):'<p class="muted">Поки немає поданих заявок.</p>')+'</div></section>';
      return html;
    }
    function reviewView(){
      const apps=S.partnerReviewApplications||[];
      return '<section class="partner-page"><header><small>MASAJ · MODERATION</small><h2>Заявки партнерів</h2><p>Перевіряйте дані та змінюйте статус. Схвалений профіль автоматично створюється приватним.</p></header>'+
      (apps.length?apps.map(x=>'<article class="card col partner-review-card"><div class="partner-application-row"><div><b>'+esc(types.find(t=>t[0]===x.partner_type)?.[1]||x.partner_type)+'</b><small>'+fd(x.created_at)+' · '+esc(x.applicant_name)+'</small></div><span class="st '+esc(x.status)+'">'+esc(statuses[x.status]||x.status)+'</span></div><p><b>Назва:</b> '+esc(x.submitted_data?.display_name||'—')+'</p><p><b>Email:</b> '+esc(x.email||'—')+'</p><p><b>Телефон:</b> '+esc(x.phone||'—')+'</p><p><b>Місто:</b> '+esc(x.submitted_data?.location||'—')+'</p><p>'+esc(x.submitted_data?.description||'')+'</p>'+(x.submitted_data?.website&&(x.submitted_data.website.startsWith('https://')||x.submitted_data.website.startsWith('http://'))?'<p><a href="'+esc(x.submitted_data.website)+'" target="_blank" rel="noopener noreferrer">Відкрити сайт ↗</a></p>':'')+'<label for="partner-note-'+x.id+'">Коментар заявнику</label><textarea id="partner-note-'+x.id+'" rows="2" maxlength="2000" placeholder="Коментар або що потрібно уточнити">'+esc(x.admin_note||'')+'</textarea><div class="row"><button class="btn g" data-a="partner-review" data-id="'+x.id+'" data-status="reviewing">На розгляд</button><button class="btn g" data-a="partner-review" data-id="'+x.id+'" data-status="needs_info">Потрібна інформація</button><button class="btn" data-a="partner-review" data-id="'+x.id+'" data-status="approved" '+(x.status==='approved'||x.status==='rejected'?'disabled':'')+'>Схвалити</button><button class="btn r" data-a="partner-review" data-id="'+x.id+'" data-status="rejected" '+(x.status==='approved'||x.status==='rejected'?'disabled':'')+'>Відхилити</button></div></article>').join(''):'<div class="card muted">Нових заявок немає.</div>')+'</section>';
    }
    function bind(){
      const form=document.getElementById('partner-application-form');
      if(form&&!form.dataset.bound){form.dataset.bound='1';form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]'),msg=document.getElementById('partner-form-message');btn.disabled=true;msg.textContent='Надсилаємо…';try{await api('/partner/application',{partner_type:document.getElementById('partner-type').value,applicant_name:S.me.user.full_name,phone:document.getElementById('partner-phone').value,details:{display_name:document.getElementById('partner-name').value,description:document.getElementById('partner-description').value,website:document.getElementById('partner-website').value,location:document.getElementById('partner-location').value}});await load();render();say('Заявку успішно надіслано.');}catch(err){msg.textContent=err.message;}finally{btn.disabled=false;}});}
      document.querySelectorAll('[data-partner-form]').forEach(form=>{if(form.dataset.bound)return;form.dataset.bound='1';form.addEventListener('change',e=>{if(e.target.name==='method'){const target=form.querySelector('[name=target]');target.disabled=e.target.value==='link';target.required=e.target.value!=='link';target.placeholder=e.target.value==='telegram'?'Telegram ID':e.target.value==='email'?'name@example.com':e.target.value==='phone'?'+380…':'Для посилання поле не потрібне';}});form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const method=form.querySelector('[name=method]').value;const result=await api('/partner/invitations',{profile_id:form.dataset.partnerForm,method,target:form.querySelector('[name=target]').value});S.partnerInviteLink=result.invite_url||'';await loadTeam(form.dataset.partnerForm);render();say('Запрошення створено.');}catch(err){say(err.message);}finally{btn.disabled=false;}});});
      document.querySelectorAll('[data-partner-action]').forEach(button=>{if(button.dataset.bound)return;button.dataset.bound='1';button.addEventListener('click',async()=>{
        const action=button.dataset.partnerAction,id=button.dataset.id,profileId=button.dataset.profile,userId=button.dataset.user;
        button.disabled=true;
        try{
          if(action==='toggle-team'){if(openTeams.has(profileId))openTeams.delete(profileId);else{openTeams.add(profileId);await loadTeam(profileId);}render();}
          else if(action==='accept'){await api('/partner/invitations/accept',{id});await load();render();say('Ви приєдналися до партнерської команди.');}
          else if(action==='accept-link'){await api('/partner/invitations/accept',{token:inviteToken});inviteToken='';history.replaceState(null,'',window.location.pathname+window.location.hash);await load();render();say('Ви приєдналися до партнерської команди.');}
          else if(action==='revoke'){await api('/partner/invitations/revoke',{id});await loadTeam(profileId);render();say('Запрошення відкликано.');}
          else if(action==='member-role'){await api('/partner/team/role',{profile_id:profileId,user_id:userId,member_role:button.dataset.role});await loadTeam(profileId);render();say('Роль учасника змінено.');}
          else if(action==='remove-member'){await api('/partner/team/remove',{profile_id:profileId,user_id:userId});await loadTeam(profileId);render();say('Учасника видалено з команди.');}
          else if(action==='copy-link'){const input=document.getElementById('partner-invite-link');input.select();if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(input.value);else document.execCommand('copy');say('Посилання скопійовано.');}
        }catch(err){say(err.message);}finally{button.disabled=false;}
      });});
    }
    async function review(id,status,note){await api('/admin/partner-application/review',{id,status,admin_note:note});await loadReview();render();say('Статус партнерської заявки оновлено.');}
    return {load,view,bind,loadReview,reviewView,review};
  }
  root.MasajPartnerArea=Object.freeze({createPartnerArea});
})(window);
