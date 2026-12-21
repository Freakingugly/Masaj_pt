(function(root){
  function createPartnerArea({state,api,escapeHtml,formatDate,render,say}){
    const S=state,esc=escapeHtml,fd=formatDate;
    const types=[['specialist','Спеціаліст-партнер'],['salon_spa_studio','Салон, SPA або студія'],['brand_supplier','Бренд або постачальник'],['training_center','Навчальний центр']];
    const statuses={new:'Нова',reviewing:'На розгляді',needs_info:'Потрібна інформація',approved:'Схвалено',rejected:'Відхилено',suspended:'Призупинено'};
    const methods={telegram:'Telegram ID',email:'Email',phone:'Телефон',link:'Одноразове посилання'};
    const teams=new Map(),openTeams=new Set(),ownerInviteLinks=new Map();
    let inviteToken=new URLSearchParams(window.location.hash.slice(1)).get('partner_invite')||'';
    if(!/^[a-f0-9]{64}$/i.test(inviteToken)){try{inviteToken=localStorage.getItem('masaj_partner_invite_pending')||'';}catch(error){inviteToken='';}}
    if(/^[a-f0-9]{64}$/i.test(inviteToken)){try{localStorage.setItem('masaj_partner_invite_pending',inviteToken);}catch(error){}}
    else inviteToken='';
    async function load(){
      const names=['applications','profiles','invitations','specialistInvitations','directory'];
      const requests=await Promise.allSettled([
        api('/partner/application'),api('/partner/profiles'),api('/partner/invitations'),
        api('/partner/team/specialist-invitations'),api('/partner/directory')
      ]);
      const values=requests.map((result,index)=>{
        if(result.status==='fulfilled')return result.value;
        console.warn('Partner data load failed:',names[index],result.reason);
        return null;
      });
      S.partnerLoadErrors={};
      requests.forEach((result,index)=>{if(result.status==='rejected')S.partnerLoadErrors[names[index]]=result.reason?.message||'Не вдалося завантажити дані';});
      const [mine,profiles,invitations,specialistInvitations,directory]=values;
      S.partnerApplications=mine?.applications||[];
      S.partnerProfiles=profiles?.profiles||[];
      S.partnerInvitations=invitations||{sent:[],received:[]};
      S.partnerSpecialistInvitations=specialistInvitations?.invitations||[];
      S.partnerDirectory=directory?.profiles||[];
      const managedProfiles=S.partnerProfiles.filter(x=>['owner','manager'].includes(x.member_role)&&x.partner_profiles?.partner_type==='salon_spa_studio');
      const managedTeams=await Promise.allSettled(managedProfiles.map(x=>loadTeam(x.partner_profile_id)));
      managedTeams.forEach((result,index)=>{if(result.status==='rejected')S.partnerLoadErrors['team:'+managedProfiles[index].partner_profile_id]=result.reason?.message||'Не вдалося завантажити команду';});
      S.partnerTeamSpecialists=managedTeams.flatMap((result,index)=>(result.status==='fulfilled'?result.value.specialists||[]:[]).filter(link=>link.status==='active'&&link.specialist).map(link=>({
        id:link.specialist_id,specialist_id:link.specialist_id,partner_profile_id:managedProfiles[index].partner_profile_id,
        partner_name:managedProfiles[index].partner_profiles?.display_name||'Салон',
        display_name:link.specialist.display_name||link.specialist.user?.full_name||'Спеціаліст',
        is_active:link.specialist.is_active
      })));
      return {errors:{...S.partnerLoadErrors}};
    }
    async function loadTeam(profileId){
      try{const data=await api('/partner/team?profile_id='+encodeURIComponent(profileId));teams.set(profileId,data);return data;}
      catch(error){teams.set(profileId,{error:error?.message||'Не вдалося завантажити команду'});throw error;}
    }
    async function loadReview(){const result=await api('/admin/partner-applications');S.partnerReviewApplications=result.applications||[];}
    function teamView(entry){
      const profile=entry.partner_profiles||{},id=entry.partner_profile_id,role=entry.member_role,opened=openTeams.has(id),team=teams.get(id),teamEnabled=profile.partner_type==='salon_spa_studio';
      let html='<section class="partner-team-block"><button type="button" class="btn g" data-partner-action="toggle-team" data-profile="'+esc(id)+'">'+(opened?'Сховати':'Відкрити')+(teamEnabled?' керування командою':' реферальну програму')+'</button>';
      if(!opened)return html+'</section>';
      if(!team)return html+'<p class="muted">Команда ще не завантажена.</p></section>';
      if(team.error)return html+'<p class="muted">Не вдалося завантажити команду. Перевірте з’єднання та спробуйте ще раз.</p><button type="button" class="chip" data-partner-action="retry-team" data-profile="'+esc(id)+'">Повторити завантаження</button></section>';
      if(S.me?.user?.role==='admin'&&team.my_role==='owner'){
        const currentInvite=ownerInviteLinks.get(id);
        html+='<div class="partner-referral-card"><h4>Персональне запрошення власника</h4><p>Створіть одноразове запрошення для конкретної людини. Вона має підтвердити саме цей номер телефону в Telegram. Після прийняття право власності на профіль перейде до неї.</p><form data-owner-invite-form="'+esc(id)+'"><label>Номер телефону майбутнього власника</label><input name="phone" type="tel" maxlength="30" placeholder="+380…" required><button class="chip" type="submit">Створити персональне запрошення</button></form>'+(currentInvite?'<div class="partner-owner-invite-result"><label>Персональне посилання (одноразове)</label><input readonly id="partner-owner-invite-'+esc(id)+'" value="'+esc(currentInvite.url)+'"><button class="chip" type="button" data-partner-action="copy-owner-invite" data-profile="'+esc(id)+'">Скопіювати запрошення</button><small class="muted">Діє до '+fd(currentInvite.expires_at)+'. Після використання або створення нового запрошення це посилання перестане працювати.</small></div>':'')+'</div>';
      }
      if(!teamEnabled){
        html+='<p class="muted partner-team-requirement">Командне керування доступне лише для категорії «Салон, SPA або студія». Поточна категорія цього профілю не передбачає запрошення спеціалістів. Якщо це салон або студія, адміністратор може змінити категорію в розділі «Адміністрування → Партнери».</p>';
        if(['owner','manager'].includes(team.my_role)&&team.referral){
          html+='<div class="partner-referral-card"><h4>Реферальне посилання</h4><p>Діліться посиланням. Переходи та нові реєстрації обліковуються автоматично.</p><input readonly id="partner-referral-link-'+esc(id)+'" value="'+esc(team.referral.url)+'"><div class="row"><button class="chip" type="button" data-partner-action="copy-referral" data-profile="'+esc(id)+'">Скопіювати</button>'+(team.my_role==='owner'?'<button class="chip danger-text" type="button" data-partner-action="rotate-referral" data-profile="'+esc(id)+'">Оновити посилання</button>':'')+'</div><div class="partner-referral-stats"><span><b>'+Number(team.referral.clicks||0)+'</b><small>Переходів</small></span><span><b>'+Number(team.referral.registrations||0)+'</b><small>Реєстрацій</small></span></div></div>';
        }else html+='<p class="muted">Керування командою доступне для партнерів типу «Салон, SPA або студія».</p>';
        return html+'</section>';
      }
      html+='<div class="partner-team-list"><h4>Учасники команди</h4>';
      html+=(team.members||[]).map(member=>{
        const user=member.users||{},name=user.full_name||user.username||'Учасник',isSelf=member.user_id===S.me?.user?.id;
        const roleName=member.member_role==='owner'?'Власник':member.member_role==='manager'?'Менеджер':'Учасник';
        return '<div class="partner-member-row"><div><b>'+esc(name)+'</b><small>'+roleName+(isSelf?' · це ви':'')+'</small></div><div class="partner-member-actions">'+(team.my_role==='owner'&&member.member_role!=='owner'&&!isSelf?'<button class="chip" type="button" data-partner-action="member-role" data-profile="'+esc(id)+'" data-user="'+esc(member.user_id)+'" data-role="'+(member.member_role==='manager'?'member':'manager')+'">'+(member.member_role==='manager'?'Зробити учасником':'Зробити менеджером')+'</button>':'')+(['owner','manager'].includes(team.my_role)&&member.member_role!=='owner'&&!isSelf&&(team.my_role==='owner'||member.member_role==='member')?'<button class="chip danger" type="button" data-partner-action="remove-member" data-profile="'+esc(id)+'" data-user="'+esc(member.user_id)+'">Видалити</button>':'')+'</div></div>';
      }).join('');
      html+='<div class="partner-team-list"><h4>Спеціалісти салону</h4>';
      const linked=(team.specialists||[]).filter(x=>x.status==='active');
      const pendingSpecialists=(team.specialists||[]).filter(x=>x.status==='pending');
      html+=linked.length?linked.map(link=>{
        const sp=link.specialist||{},u=sp.user||{},name=sp.display_name||u.full_name||u.username||'Спеціаліст';
        return '<div class="partner-member-row"><div><b>'+esc(name)+'</b><small>'+esc(u.phone||u.email||'Контакти приховано')+' · '+(sp.is_active?'Активний профіль':'Неактивний профіль')+'</small></div><div class="partner-member-actions">'+(['owner','manager'].includes(team.my_role)?'<button class="chip danger" type="button" data-partner-action="remove-specialist" data-profile="'+esc(id)+'" data-specialist="'+esc(link.specialist_id)+'">Від’єднати</button>':'')+'</div></div>';
      }).join(''):'<p class="muted">Поки немає спеціалістів, які підтвердили приєднання.</p>';
      if(pendingSpecialists.length)html+='<h4>Очікують згоди спеціаліста</h4>'+pendingSpecialists.map(link=>'<div class="partner-invite-row"><span>'+esc(link.specialist?.display_name||'Спеціаліст')+'<small>Запрошення надіслано · '+fd(link.created_at)+'</small></span><span class="muted">Очікує</span></div>').join('');
      html+='</div>';
      if(['owner','manager'].includes(team.my_role)){
        html+='<h4>Запросити спеціаліста до команди</h4><form class="partner-specialist-invite-form" data-specialist-form="'+esc(id)+'"><label>Знайти існуючий профіль за</label><select name="method"><option value="telegram">Telegram ID</option><option value="email">Підтверджений email</option><option value="phone">Телефон</option></select><label>Контакт спеціаліста</label><input name="target" maxlength="254" placeholder="Telegram ID / email / +380…" required><button class="btn primary" type="submit">Надіслати запрошення спеціалісту</button><p class="muted">Можна приєднати лише вже зареєстрований профіль спеціаліста. Дубль не створюється. Профіль буде прив’язаний до салону лише після особистої згоди спеціаліста.</p></form>';
      }
      if(['owner','manager'].includes(team.my_role)){
        html+='<h4>Запросити до команди</h4><form class="partner-invite-form" data-partner-form="'+esc(id)+'"><label>Спосіб запрошення</label><select name="method"><option value="telegram">Telegram ID</option><option value="email">Email</option><option value="phone">Телефон</option><option value="link">Одноразове посилання</option></select><label>Telegram ID / email / телефон</label><input name="target" maxlength="254" placeholder="Вкажіть дані людини"><button class="btn primary" type="submit">Створити запрошення</button><p class="muted">Запрошення діє 7 днів. Посилання одноразове. Email і SMS автоматично поки не надсилаються; Telegram-повідомлення надходить, якщо людина вже відкривала чат із ботом.</p></form>';
        if(team.referral){html+='<div class="partner-referral-card"><h4>Реферальне посилання</h4><p>Діліться посиланням. Переходи та нові реєстрації обліковуються автоматично.</p><input readonly id="partner-referral-link-'+esc(id)+'" value="'+esc(team.referral.url)+'"><div class="row"><button class="chip" type="button" data-partner-action="copy-referral" data-profile="'+esc(id)+'">Скопіювати</button>'+(team.my_role==='owner'?'<button class="chip danger-text" type="button" data-partner-action="rotate-referral" data-profile="'+esc(id)+'">Оновити посилання</button>':'')+'</div><div class="partner-referral-stats"><span><b>'+Number(team.referral.clicks||0)+'</b><small>Переходів</small></span><span><b>'+Number(team.referral.registrations||0)+'</b><small>Реєстрацій</small></span></div><small class="muted">'+(team.my_role==='owner'?'Власник може оновити посилання; старе перестане приймати нові переходи.':'Менеджер може копіювати посилання та переглядати статистику.')+'</small></div>';}
        const invites=team.invitations||[];
        html+='<h4>Очікують відповіді</h4>'+(invites.length?invites.map(inv=>'<div class="partner-invite-row"><span>'+esc(methods[inv.invite_method]||inv.invite_method)+' · '+esc(inv.admin_target_email||inv.target_email_normalized||inv.target_phone_normalized||inv.target_telegram_id||'Посилання')+'<small>До '+fd(inv.expires_at)+'</small></span><button class="chip danger" type="button" data-partner-action="revoke" data-id="'+esc(inv.id)+'" data-profile="'+esc(id)+'">Відкликати</button></div>').join(''):'<p class="muted">Активних запрошень немає.</p>');
      }else html+='<p class="muted">Учасник може переглядати склад команди, але не може запрошувати чи видаляти людей.</p>';
      return html+'</div></section>';
    }
    function view(){
      const apps=S.partnerApplications||[],profiles=S.partnerProfiles||[],inv=S.partnerInvitations||{sent:[],received:[]},pendingApp=apps.find(x=>['new','reviewing','needs_info'].includes(x.status));
      let html='<section class="partner-page"><header><small>MASAJ · ПАРТНЕРСТВО</small><h2>Партнерський кабінет</h2><p>Керуйте партнерськими профілями, командами та запрошеннями.</p></header>';
      if(Object.keys(S.partnerLoadErrors||{}).length)html+='<div class="card col partner-load-warning" role="status"><b>Частину даних не вдалося завантажити</b><p class="muted">Сам вхід до кабінету не заблоковано. Перевірте інтернет-з’єднання та повторіть завантаження.</p><button class="chip" type="button" data-partner-action="reload">Оновити дані кабінету</button></div>';
      const directory=S.partnerDirectory||[];
      html+='<div class="card col partner-directory"><h3>Партнери Masaj.pt</h3><p class="muted">Партнери, які дозволили публічно показувати свій профіль.</p>'+(directory.length?directory.map(p=>{
        const typeLabel=types.find(t=>t[0]===p.partner_type)?.[1]||p.partner_type;
        return '<article class="partner-directory-card">'+(p.logo_url?'<img class="partner-directory-logo" src="'+esc(p.logo_url)+'" alt="Логотип '+esc(p.display_name)+'">':'')+'<div><b>'+esc(p.display_name)+'</b><small>'+esc(typeLabel)+(p.location?' · '+esc(p.location):'')+'</small>'+(p.description?'<p>'+esc(p.description)+'</p>':'')+'<div class="row">'+(p.phone?'<a href="tel:'+esc(p.phone)+'">'+esc(p.phone)+'</a>':'')+(p.email?'<a href="mailto:'+esc(p.email)+'">'+esc(p.email)+'</a>':'')+(p.website?'<a href="'+esc(p.website)+'" target="_blank" rel="noopener">Сайт</a>':'')+'</div></div></article>';
      }).join(''):'<p class="muted">Поки немає партнерських профілів, власники яких дали згоду на публікацію.</p>')+'</div>';
      if(['patient','specialist'].includes(S.me?.user?.role)&&!pendingApp)html+='<div class="partner-application-cta"><p>Хочете стати партнером Masaj.pt?</p><button class="btn primary" type="button" data-partner-action="open-application">Подати заявку на партнерство</button></div>';
      html+='<form class="card col" id="partner-manual-invite-form"><h3>Є запрошення або реферальне посилання?</h3><p class="muted">Вставте персональне запрошення від адміністратора, якщо автоматичний перехід не спрацював.</p><label for="partner-manual-invite-url">Посилання-запрошення</label><input id="partner-manual-invite-url" type="text" maxlength="1000" placeholder="Вставте повне посилання" autocomplete="off" required><button class="btn primary" type="submit">Перевірити запрошення</button><p class="hint">Звичайне посилання з ?ref= лише рахує переходи. Для отримання ролі власника потрібне персональне запрошення адміністратора.</p><div id="partner-manual-invite-message" aria-live="polite"></div></form>';
      if(inviteToken)html+='<div class="card col partner-incoming-invite"><h3>Вас запросили до партнерства</h3><p>Підтвердіть запрошення, щоб приєднатися до профілю або стати його власником.</p><button class="btn primary" type="button" data-partner-action="accept-link">Прийняти запрошення</button></div>';
      if((inv.received||[]).length)html+='<div class="card col"><h3>Запрошення для вас</h3>'+(inv.received||[]).map(x=>'<div class="partner-invite-row"><span><b>'+esc(x.partner_profiles?.display_name||'Партнерська команда')+'</b><small>'+esc(methods[x.invite_method]||x.invite_method)+' · до '+fd(x.expires_at)+'</small></span><button class="btn" type="button" data-partner-action="accept" data-id="'+esc(x.id)+'">Прийняти</button></div>').join('')+'</div>';
      if((S.partnerSpecialistInvitations||[]).length)html+='<div class="card col"><h3>Запрошення приєднатися до команди салону</h3><p class="muted">Ваш профіль спеціаліста не буде переданий салону без вашої згоди. Ви можете прийняти або відхилити кожне запрошення.</p>'+(S.partnerSpecialistInvitations||[]).map(x=>'<div class="partner-invite-row"><span><b>'+esc(x.partner_profiles?.display_name||'Салон / студія')+'</b><small>Запрошення від '+fd(x.created_at)+'</small></span><div class="row"><button class="btn primary" type="button" data-partner-action="accept-specialist-invite" data-id="'+esc(x.id)+'">Погодитися</button><button class="btn danger" type="button" data-partner-action="decline-specialist-invite" data-id="'+esc(x.id)+'">Відхилити</button></div></div>').join('')+'</div>';
      if(profiles.length)html+='<div class="card col"><h3>Мої партнерські профілі</h3>'+profiles.map(x=>{
        const p=x.partner_profiles||{},typeLabel=types.find(t=>t[0]===p.partner_type)?.[1]||p.partner_type||'Партнер';
        const edit=x.member_role==='owner'?'<form class="partner-profile-edit" data-partner-profile-form="'+esc(x.partner_profile_id)+'"><h4>Дані партнерського профілю</h4><label>Назва</label><input name="display_name" maxlength="160" required value="'+esc(p.display_name||'')+'"><label>Опис</label><textarea name="description" maxlength="3000" rows="3">'+esc(p.description||'')+'</textarea><label>Контактний телефон</label><input name="phone" maxlength="30" value="'+esc(p.phone||'')+'"><label>Контактний email</label><input name="email" type="email" maxlength="254" value="'+esc(p.email||'')+'"><label>Сайт</label><input name="website" type="url" maxlength="300" value="'+esc(p.website||'')+'"><label>Посилання на логотип</label><input name="logo_url" type="url" maxlength="500" value="'+esc(p.logo_url||'')+'" placeholder="https://..."><label>Місто / адреса</label><input name="location" maxlength="300" value="'+esc(p.location||'')+'"><label class="partner-public-consent"><input name="is_public" type="checkbox" value="true" '+(p.is_public?'checked':'')+'> Дозволяю публічно показувати назву, опис, логотип, контакти, сайт і місцезнаходження партнера в каталозі Masaj.pt.</label><button class="btn g" type="submit">Зберегти дані профілю</button></form>':'';
        return '<div class="partner-profile-row"><div><b>'+esc(p.display_name||'Партнер')+'</b><small>'+esc(typeLabel)+' · '+(x.member_role==='owner'?'Власник':x.member_role==='manager'?'Менеджер':'Учасник')+' · '+esc(statuses[p.status]||p.status||'')+'</small></div></div>'+edit+teamView(x);
      }).join('')+'</div>';
      if(S.partnerInviteLink)html+='<div class="card col"><h3>Посилання створено</h3><p>Це посилання показується лише зараз. Скопіюйте його та передайте запрошеній людині.</p><input readonly value="'+esc(S.partnerInviteLink)+'" id="partner-invite-link"><button class="btn g" type="button" data-partner-action="copy-link">Скопіювати посилання</button></div>';
      if(['patient','specialist'].includes(S.me?.user?.role)&&pendingApp)html+='<div class="card muted">У вас уже є заявка зі статусом «'+esc(statuses[pendingApp.status]||pendingApp.status)+'». Повторно подавати її не потрібно. Перегляньте статус нижче.'+(pendingApp.admin_note?'<p>'+esc(pendingApp.admin_note)+'</p>':'')+'</div>';
      if(['patient','specialist'].includes(S.me?.user?.role)&&!pendingApp)      html+='<form class="card col" id="partner-application-form"><h3>Заявка на партнерство</h3><label for="partner-type">Тип партнера</label><select id="partner-type" required>'+types.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select><label for="partner-name">Назва організації або проєкту</label><input id="partner-name" maxlength="160" required placeholder="Назва"><label for="partner-description">Короткий опис</label><textarea id="partner-description" maxlength="3000" rows="3" placeholder="Чим займаєтесь і що пропонуєте"></textarea><label for="partner-website">Сайт (необов’язково)</label><input id="partner-website" maxlength="300" type="url" placeholder="https://"><label for="partner-location">Місто / адреса</label><input id="partner-location" maxlength="300" placeholder="Місто"><label for="partner-phone">Контактний телефон</label><input id="partner-phone" maxlength="30" required value="'+esc(S.me?.user?.phone||'')+'"><p class="muted">Для заявки потрібен підтверджений email. Після схвалення профіль буде приватним, доки ви окремо не дозволите публікацію.</p><button class="btn primary" type="submit">Надіслати заявку</button><div id="partner-form-message" aria-live="polite"></div></form>';
      else if(!profiles.length&&!inviteToken&&!(inv.received||[]).length)html+='<div class="card muted">Партнерські команди доступні після персонального запрошення. Подати заявку на створення профілю можуть пацієнти та спеціалісти.</div>';

      html+='<div class="card col"><h3>Мої заявки</h3>'+(apps.length?apps.map(x=>'<div class="partner-application-row"><div><b>'+esc(types.find(t=>t[0]===x.partner_type)?.[1]||x.partner_type)+'</b><small>'+fd(x.created_at)+'</small></div><span class="st '+esc(x.status)+'">'+esc(statuses[x.status]||x.status)+'</span>'+(x.admin_note?'<p>'+esc(x.admin_note)+'</p>':'')+'</div>').join(''):'<p class="muted">Поки немає поданих заявок.</p>')+'</div></section>';
      return html;
    }
    function reviewView(){
      const apps=S.partnerReviewApplications||[];
      return '<section class="partner-page"><header><small>MASAJ · MODERATION</small><h2>Заявки партнерів</h2><p>Перевіряйте дані та змінюйте статус. Схвалений профіль автоматично створюється приватним.</p></header>'+
      (apps.length?apps.map(x=>'<article class="card col partner-review-card"><div class="partner-application-row"><div><b>'+esc(types.find(t=>t[0]===x.partner_type)?.[1]||x.partner_type)+'</b><small>'+fd(x.created_at)+' · '+esc(x.applicant_name)+'</small></div><span class="st '+esc(x.status)+'">'+esc(statuses[x.status]||x.status)+'</span></div><p><b>Назва:</b> '+esc(x.submitted_data?.display_name||'—')+'</p><p><b>Email:</b> '+esc(x.email||'—')+'</p><p><b>Телефон:</b> '+esc(x.phone||'—')+'</p><p><b>Місто:</b> '+esc(x.submitted_data?.location||'—')+'</p><p>'+esc(x.submitted_data?.description||'')+'</p>'+(x.submitted_data?.website&&(x.submitted_data.website.startsWith('https://')||x.submitted_data.website.startsWith('http://'))?'<p><a href="'+esc(x.submitted_data.website)+'" target="_blank" rel="noopener noreferrer">Відкрити сайт ↗</a></p>':'')+'<label for="partner-note-'+x.id+'">Коментар заявнику</label><textarea id="partner-note-'+x.id+'" rows="2" maxlength="2000" placeholder="Коментар або що потрібно уточнити">'+esc(x.admin_note||'')+'</textarea><div class="row"><button class="btn g" data-a="partner-review" data-id="'+x.id+'" data-status="reviewing">На розгляд</button><button class="btn g" data-a="partner-review" data-id="'+x.id+'" data-status="needs_info">Потрібна інформація</button><button class="btn" data-a="partner-review" data-id="'+x.id+'" data-status="approved" '+(x.status==='approved'||x.status==='rejected'?'disabled':'')+'>Схвалити</button><button class="btn r" data-a="partner-review" data-id="'+x.id+'" data-status="rejected" '+(x.status==='approved'||x.status==='rejected'?'disabled':'')+'>Відхилити</button></div></article>').join(''):'<div class="card muted">Нових заявок немає.</div>')+'</section>';
    }
    function bind(){
      const manualInviteForm=document.getElementById('partner-manual-invite-form');
      if(manualInviteForm&&!manualInviteForm.dataset.bound){
        manualInviteForm.dataset.bound='1';
        manualInviteForm.addEventListener('submit',e=>{
          e.preventDefault();
          const message=document.getElementById('partner-manual-invite-message');
          const raw=document.getElementById('partner-manual-invite-url').value.trim();
          const ownerMatch=raw.match(/partnerclaim_([a-f0-9]{48})/i)||raw.match(/^([a-f0-9]{48})$/i);
          const memberMatch=raw.match(/partner_invite=([a-f0-9]{64})/i)||raw.match(/^([a-f0-9]{64})$/i);
          if(ownerMatch){message.textContent='Відкриваємо Telegram для підтвердження номера та отримання ролі власника…';window.open('https://t.me/Massaj_reestr_bot?start=partnerclaim_'+ownerMatch[1],'_blank','noopener');return;}
          if(memberMatch){inviteToken=memberMatch[1];try{localStorage.setItem('masaj_partner_invite_pending',inviteToken);}catch(error){}message.textContent='Персональне запрошення знайдено. Натисніть кнопку «Прийняти запрошення», яка з’явиться вище.';render();return;}
          if(/[?&]ref=/i.test(raw)){message.textContent='Це звичайне реферальне посилання для обліку переходів, а не запрошення до команди. Попросіть адміністратора надіслати персональне запрошення власника.';return;}
          message.textContent='Не вдалося розпізнати посилання. Вставте повне персональне посилання із запрошення адміністратора.';
        });
      }

      const form=document.getElementById('partner-application-form');
      if(form&&!form.dataset.bound){form.dataset.bound='1';form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]'),msg=document.getElementById('partner-form-message');btn.disabled=true;msg.textContent='Надсилаємо…';try{await api('/partner/application',{partner_type:document.getElementById('partner-type').value,applicant_name:S.me.user.full_name,phone:document.getElementById('partner-phone').value,details:{display_name:document.getElementById('partner-name').value,description:document.getElementById('partner-description').value,website:document.getElementById('partner-website').value,location:document.getElementById('partner-location').value}});await load();render();say('Заявку успішно надіслано.');}catch(err){msg.textContent=err.message;}finally{btn.disabled=false;}});}
      document.querySelectorAll('[data-owner-invite-form]').forEach(form=>{if(form.dataset.bound)return;form.dataset.bound='1';form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const result=await api('/admin/partner/owner-invitations',{profile_id:form.dataset.ownerInviteForm,phone:form.querySelector('[name=phone]').value});ownerInviteLinks.set(form.dataset.ownerInviteForm,{url:result.invite_url,expires_at:result.expires_at});render();say('Персональне одноразове запрошення створено. Скопіюйте посилання та надішліть його людині.');}catch(err){say(err.message);}finally{btn.disabled=false;}});});
      document.querySelectorAll('[data-partner-profile-form]').forEach(form=>{if(form.dataset.bound)return;form.dataset.bound='1';form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const values=Object.fromEntries(new FormData(form).entries());values.is_public=!!form.querySelector('[name=is_public]')?.checked;values.public_consent=values.is_public;await api('/partner/profile/update',{profile_id:form.dataset.partnerProfileForm,...values});await load();render();say('Дані партнерського профілю збережено.');}catch(err){say(err.message);}finally{btn.disabled=false;}});});
      document.querySelectorAll('[data-specialist-form]').forEach(form=>{if(form.dataset.bound)return;form.dataset.bound='1';form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const result=await api('/partner/team/specialists/invite',{profile_id:form.dataset.specialistForm,method:form.querySelector('[name=method]').value,target:form.querySelector('[name=target]').value});await loadTeam(form.dataset.specialistForm);render();say(result.telegram_sent?'Запрошення спеціалісту створено та надіслано в Telegram. Потрібна його згода.':'Запрошення створено. Спеціаліст побачить його у партнерському кабінеті після входу.');}catch(err){say(err.message);}finally{btn.disabled=false;}});});
      document.querySelectorAll('[data-partner-form]').forEach(form=>{if(form.dataset.bound)return;form.dataset.bound='1';form.addEventListener('change',e=>{if(e.target.name==='method'){const target=form.querySelector('[name=target]');target.disabled=e.target.value==='link';target.required=e.target.value!=='link';target.placeholder=e.target.value==='telegram'?'Telegram ID':e.target.value==='email'?'name@example.com':e.target.value==='phone'?'+380…':'Для посилання поле не потрібне';}});form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const method=form.querySelector('[name=method]').value;const result=await api('/partner/invitations',{profile_id:form.dataset.partnerForm,method,target:form.querySelector('[name=target]').value});S.partnerInviteLink=result.invite_url||'';await loadTeam(form.dataset.partnerForm);render();say(result.telegram_sent?'Запрошення створено. Повідомлення надіслано в Telegram.':'Запрошення створено. Передайте людині, що вона може прийняти його у своєму партнерському кабінеті після входу.');}catch(err){say(err.message);}finally{btn.disabled=false;}});});
      document.querySelectorAll('[data-partner-action]').forEach(button=>{if(button.dataset.bound)return;button.dataset.bound='1';button.addEventListener('click',async()=>{
        const action=button.dataset.partnerAction,id=button.dataset.id,profileId=button.dataset.profile,userId=button.dataset.user;
        button.disabled=true;
        try{
          if(action==='open-application'){const form=document.getElementById('partner-application-form');if(form){form.scrollIntoView({behavior:'smooth',block:'start'});form.querySelector('input,select,textarea')?.focus({preventScroll:true});}}
          else if(action==='reload'){await load();render();}
          else if(action==='retry-team'){await loadTeam(profileId);delete S.partnerLoadErrors?.['team:'+profileId];render();}
          else if(action==='toggle-team'){if(openTeams.has(profileId))openTeams.delete(profileId);else{openTeams.add(profileId);await loadTeam(profileId);}render();}
          else if(action==='accept-specialist-invite'||action==='decline-specialist-invite'){await api('/partner/team/specialists/respond',{id,decision:action==='accept-specialist-invite'?'accept':'decline'});await load();render();say(action==='accept-specialist-invite'?'Ви підтвердили приєднання до команди салону.':'Запрошення відхилено.');}
          else if(action==='remove-specialist'){if(!confirm('Від’єднати профіль спеціаліста від цієї команди? Його особистий профіль і записи залишаться без змін.'))return;await api('/partner/team/specialists/remove',{profile_id:profileId,specialist_id:button.dataset.specialist});await loadTeam(profileId);render();say('Спеціаліста від’єднано від команди.');}
          else if(action==='accept'){const accepted=await api('/partner/invitations/accept',{id});await load();render();say(accepted.became_owner?'Ви стали власником партнерського профілю.':'Ви приєдналися до партнерської команди.');}
          else if(action==='accept-link'){const accepted=await api('/partner/invitations/accept',{token:inviteToken});inviteToken='';try{localStorage.removeItem('masaj_partner_invite_pending');}catch(error){}history.replaceState(null,'',window.location.pathname+window.location.search);await load();render();say(accepted.became_owner?'Ви стали власником партнерського профілю.':'Ви приєдналися до партнерської команди.');}
          else if(action==='revoke'){await api('/partner/invitations/revoke',{id});await loadTeam(profileId);render();say('Запрошення відкликано.');}
          else if(action==='member-role'){await api('/partner/team/role',{profile_id:profileId,user_id:userId,member_role:button.dataset.role});await loadTeam(profileId);render();say('Роль учасника змінено.');}
          else if(action==='remove-member'){await api('/partner/team/remove',{profile_id:profileId,user_id:userId});await loadTeam(profileId);render();say('Учасника видалено з команди.');}
          else if(action==='copy-link'){const input=document.getElementById('partner-invite-link');input.select();if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(input.value);else document.execCommand('copy');say('Посилання скопійовано.');}
          else if(action==='copy-owner-invite'){const input=document.getElementById('partner-owner-invite-'+profileId);if(!input)throw new Error('Персональне запрошення не знайдено');if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(input.value);else{input.select();document.execCommand('copy');}say('Персональне запрошення скопійовано.');}
          else if(action==='copy-referral'){const input=document.getElementById('partner-referral-link-'+profileId);if(!input)throw new Error('Посилання не знайдено');if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(input.value);else{input.select();document.execCommand('copy');}say('Реферальне посилання скопійовано.');}
          else if(action==='rotate-referral'){if(!confirm('Оновити реферальне посилання? Старе посилання перестане працювати для нових переходів.'))return;await api('/partner/referrals/rotate',{profile_id:profileId});await loadTeam(profileId);render();say('Реферальне посилання оновлено.');}
        }catch(err){say(err.message);}finally{button.disabled=false;}
      });});
    }
    async function review(id,status,note){await api('/admin/partner-application/review',{id,status,admin_note:note});await loadReview();render();say('Статус партнерської заявки оновлено.');}
    return {load,view,bind,loadReview,reviewView,review};
  }
  root.MasajPartnerArea=Object.freeze({createPartnerArea});
})(window);
