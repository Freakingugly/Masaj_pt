(function attachMasajApi(global){
  function createClient({baseUrl,getInitData=()=>'',getAccessToken=()=>null}){
    if(!baseUrl)throw new Error('API base URL is required');
    return async function api(path,body){
      const initData=getInitData()||'';
      const headers={'Content-Type':'application/json','X-Telegram-Init-Data':initData};
      try{const referralClick=global.localStorage.getItem('masaj_referral_click_id');if(referralClick)headers['X-Referral-Click-Id']=referralClick;}catch(e){}
      // In Telegram mode, keep normal app requests bound to Telegram identity.
      // Send the Supabase token only for the explicit dual-proof link endpoint.
      const token=(!initData||path==='/auth/link')?await getAccessToken():null;
      if(token)headers.Authorization='Bearer '+token;
      const response=await global.fetch(baseUrl+path,{
        method:body?'POST':'GET',
        headers,
        body:body?JSON.stringify(body):undefined
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||('Помилка '+response.status));
      return payload;
    };
  }
  global.MasajApi=Object.freeze({createClient});
})(window);
