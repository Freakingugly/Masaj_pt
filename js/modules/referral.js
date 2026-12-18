(function(){
  const params=new URLSearchParams(window.location.search),code=(params.get('ref')||'').trim().toLowerCase();
  if(!/^[a-f0-9]{12,24}$/.test(code))return;
  let visitor;
  try{visitor=localStorage.getItem('masaj_referral_visitor_id')||'';if(!/^[0-9a-f-]{36}$/i.test(visitor)){visitor=crypto.randomUUID();localStorage.setItem('masaj_referral_visitor_id',visitor);}}catch(e){return;}
  fetch('https://fzhhiwyyvvzmakmhumdj.supabase.co/functions/v1/api/referral/click',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,visitor_id:visitor})})
    .then(r=>r.ok?r.json():null).then(data=>{if(data?.click_id){try{localStorage.setItem('masaj_referral_click_id',data.click_id);}catch(e){}}})
    .catch(e=>console.warn('Referral tracking unavailable',e));
  params.delete('ref');const query=params.toString();history.replaceState(null,'',window.location.pathname+(query?'?'+query:'')+window.location.hash);
})();
