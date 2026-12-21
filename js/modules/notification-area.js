(function(root){
  function createNotificationArea({state,api,escapeHtml,formatDate,render,say}){
    const S=state,esc=escapeHtml,fd=formatDate;
    async function load(){
      const result=await api('/notifications');
      S.notifications=result.notifications||[];
      S.notificationUnread=Number(result.unread_count||0);
      return result;
    }
    function view(){
      const rows=S.notifications||[];
      return '<section class="notification-page"><header><small>MASAJ · ПОВІДОМЛЕННЯ</small><h2>Сповіщення</h2><p>Оновлення заявок, запрошень та дій у вашому акаунті.</p></header>'+
        (S.notificationUnread?'<div class="row notification-tools"><b>Непрочитаних: '+S.notificationUnread+'</b><button class="chip" type="button" data-notification-action="read-all">Позначити всі прочитаними</button></div>':'<p class="muted">Усі сповіщення прочитані.</p>')+
        (rows.length?rows.map(item=>{
          const data=item.data&&typeof item.data==='object'?item.data:{};
          const tokenUrl=typeof data.invite_url==='string'&&/^https:\/\/masaj-pt\.pages\.dev\/#partner_invite=[a-f0-9]{64}$/i.test(data.invite_url)?data.invite_url:'';
          const partnerLink=String(item.notification_type||'').startsWith('partner_');
          const deliveryLabels={in_app:{sent:'У кабінеті'},telegram:{queued:'Telegram: у черзі',sent:'Telegram: надіслано',failed:'Telegram: помилка',skipped:'Telegram: не підключено'},email:{queued:'Email: у черзі',sent:'Email: надіслано',failed:'Email: помилка',skipped:'Email: не налаштовано'}};
          const deliveryHtml=(item.deliveries||[]).map(delivery=>'<span class="notification-delivery '+esc(delivery.status)+'">'+esc(deliveryLabels[delivery.channel]?.[delivery.status]||delivery.channel)+'</span>').join('');
          return '<article class="card col notification-item '+(item.read_at?'read':'unread')+'"><div class="notification-item-head"><b>'+esc(item.title)+'</b><small>'+fd(item.created_at)+'</small></div>'+(item.body?'<p>'+esc(item.body)+'</p>':'')+(deliveryHtml?'<div class="notification-deliveries">'+deliveryHtml+'</div>':'')+'<div class="row notification-item-actions">'+(!item.read_at?'<button class="chip" type="button" data-notification-action="read" data-id="'+esc(item.id)+'">Позначити прочитаним</button>':'')+(tokenUrl?'<button class="btn" type="button" data-notification-action="open-invite" data-id="'+esc(item.id)+'" data-url="'+esc(tokenUrl)+'">Відкрити запрошення</button>':partnerLink?'<button class="btn g" type="button" data-notification-action="open-partners" data-id="'+esc(item.id)+'">Відкрити партнерство</button>':'')+'</div></article>';
        }).join(''):'<div class="card muted">Поки немає сповіщень.</div>')+'</section>';
    }
    function bind(){
      document.querySelectorAll('[data-notification-action]').forEach(button=>{
        if(button.dataset.bound)return;button.dataset.bound='1';
        button.addEventListener('click',async()=>{
          const action=button.dataset.notificationAction;button.disabled=true;
          try{
            if(action==='read')await api('/notifications/read',{id:button.dataset.id});
            else if(action==='read-all')await api('/notifications/read',{});
            else if(action==='open-invite'){
              const url=button.dataset.url||'';
              if(!/^https:\/\/masaj-pt\.pages\.dev\/#partner_invite=[a-f0-9]{64}$/i.test(url))throw new Error('Посилання запрошення некоректне');
              if(button.dataset.id)await api('/notifications/read',{id:button.dataset.id});
              window.location.href=url;return;
            }else if(action==='open-partners'){
              if(button.dataset.id)await api('/notifications/read',{id:button.dataset.id});
              S.tab='partners';await root.MasajPartnerAreaInstance.load();
            }
            await load();render();
          }catch(error){say(error.message||'Не вдалося оновити сповіщення');}
          finally{button.disabled=false;}
        });
      });
    }
    return {load,view,bind};
  }
  root.MasajNotificationArea=Object.freeze({createNotificationArea});
})(window);
