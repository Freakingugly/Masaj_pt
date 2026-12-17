(function attachMasajAuth(global){
  const SUPABASE_URL='https://fzhhiwyyvvzmakmhumdj.supabase.co';
  // Publishable key: safe for browser use; database access remains behind the API.
  const SUPABASE_PUBLISHABLE_KEY='sb_publishable_WOO7Z9Hal-Xs_i6jlzbuuw_iaO_YC0j';
  let client=null;
  function getClient(){
    if(client)return client;
    if(!global.supabase?.createClient)throw new Error('Не завантажився модуль авторизації. Оновіть сторінку.');
    client=global.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    });
    return client;
  }
  async function getSession(){
    const {data,error}=await getClient().auth.getSession();
    if(error)throw error;
    return data.session||null;
  }
  async function getAccessToken(){
    // Telegram-only mode must keep working even if the optional auth CDN is unavailable.
    if(!global.supabase?.createClient)return null;
    const session=await getSession();
    return session?.access_token||null;
  }
  async function signIn(email,password){
    const {data,error}=await getClient().auth.signInWithPassword({email:String(email||'').trim().toLowerCase(),password});
    if(error)throw error;
    return data;
  }
  async function signUp(email,password){
    const {data,error}=await getClient().auth.signUp({
      email:String(email||'').trim().toLowerCase(),
      password,
      options:{emailRedirectTo:global.location.origin+global.location.pathname}
    });
    if(error)throw error;
    return data;
  }
  async function resetPassword(email){
    const {error}=await getClient().auth.resetPasswordForEmail(String(email||'').trim().toLowerCase(),{
      redirectTo:global.location.origin+global.location.pathname
    });
    if(error)throw error;
  }
  async function updatePassword(password){
    const {data,error}=await getClient().auth.updateUser({password});
    if(error)throw error;
    return data;
  }
  async function signOut(){
    const {error}=await getClient().auth.signOut();
    if(error)throw error;
  }
  function onAuthStateChange(callback){
    const {data}=getClient().auth.onAuthStateChange(callback);
    return ()=>data.subscription.unsubscribe();
  }
  global.MasajAuth=Object.freeze({getSession,getAccessToken,signIn,signUp,resetPassword,updatePassword,signOut,onAuthStateChange});
})(window);
