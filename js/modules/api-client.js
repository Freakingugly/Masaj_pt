(function attachMasajApi(global){
  function createClient({baseUrl,getInitData=()=>'',getAccessToken=()=>null}){
    if(!baseUrl)throw new Error('API base URL is required');
    return async function api(path,body){
      const headers={'Content-Type':'application/json','X-Telegram-Init-Data':getInitData()||''};
      const token=await getAccessToken();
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
