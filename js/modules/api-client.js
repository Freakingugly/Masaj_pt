(function attachMasajApi(global){
  function createClient({baseUrl,getInitData=()=>''}){
    if(!baseUrl)throw new Error('API base URL is required');
    return async function api(path,body){
      const response=await global.fetch(baseUrl+path,{
        method:body?'POST':'GET',
        headers:{'Content-Type':'application/json','X-Telegram-Init-Data':getInitData()||''},
        body:body?JSON.stringify(body):undefined
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||('Помилка '+response.status));
      return payload;
    };
  }
  global.MasajApi=Object.freeze({createClient});
})(window);
