(() => {
  const statusEl=document.getElementById('cloudSyncStatus');
  const authFields=document.getElementById('cloudAuthFields');
  const signedIn=document.getElementById('cloudSignedIn');
  const emailInput=document.getElementById('cloudEmail');
  const passwordInput=document.getElementById('cloudPassword');
  const setStatus=(message,isError=false)=>{if(statusEl){statusEl.textContent=message;statusEl.style.background=isError?'#fff0f0':'var(--accent-soft)';statusEl.style.color=isError?'#a52d3a':'var(--accent-deep)';}};
  const cfg=window.SHIFTLY_SUPABASE_CONFIG||{};
  const configured=cfg.url&&cfg.anonKey&&!cfg.url.includes('ВСТАВЬ_')&&!cfg.anonKey.includes('ВСТАВЬ_');
  if(!configured||!window.supabase?.createClient){setStatus('Для подключения нужен проект Supabase и его публичные URL и anon key.');return;}
  const client=window.supabase.createClient(cfg.url,cfg.anonKey);
  let user=null,channel=null,syncTimer=null,applyingRemote=false,lastRemoteAt=0;
  const snapshot=()=>window.ShiftlyData?.snapshot()||{};
  const showSession=()=>{authFields.hidden=!!user;signedIn.hidden=!user;if(user){document.getElementById('cloudAccountEmail').textContent=user.email||'Аккаунт Shiftly';setStatus('Аккаунт подключён. Данные синхронизируются между устройствами.');}else setStatus('Войди или создай аккаунт, чтобы включить синхронизацию.');};
  async function pushNow(){if(!user||applyingRemote)return;const payload=snapshot();const {error}=await client.from('shiftly_user_data').upsert({user_id:user.id,payload,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error;lastRemoteAt=Date.now();setStatus('Синхронизировано · '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));}
  async function pullOrInitialize(){
    setStatus('Загружаю данные аккаунта…');
    const {data,error}=await client.from('shiftly_user_data').select('payload,updated_at').eq('user_id',user.id).maybeSingle();
    if(error)throw error;
    if(data?.payload){localStorage.setItem('shiftly_pre_cloud_backup',JSON.stringify(snapshot()));applyingRemote=true;try{window.ShiftlyData.apply(data.payload);}finally{applyingRemote=false;}lastRemoteAt=new Date(data.updated_at||0).getTime();setStatus('Данные аккаунта загружены на это устройство.');}
    else {await pushNow();setStatus('Локальные данные загружены в новый аккаунт.');}
    subscribeRealtime();
  }
  function subscribeRealtime(){if(channel)client.removeChannel(channel);channel=client.channel('shiftly-data-'+user.id).on('postgres_changes',{event:'UPDATE',schema:'public',table:'shiftly_user_data',filter:'user_id=eq.'+user.id},async payload=>{
      const updated=new Date(payload.new.updated_at||0).getTime();if(updated<=lastRemoteAt||Date.now()-lastRemoteAt<800)return;
      localStorage.setItem('shiftly_pre_cloud_backup',JSON.stringify(snapshot()));applyingRemote=true;try{window.ShiftlyData.apply(payload.new.payload);lastRemoteAt=updated;setStatus('Получены изменения с другого устройства.');}catch(e){setStatus('Не удалось применить изменения: '+e.message,true);}finally{applyingRemote=false;}
    }).subscribe();}
  window.ShiftlyCloud={scheduleSync(){if(!user||applyingRemote)return;clearTimeout(syncTimer);syncTimer=setTimeout(()=>pushNow().catch(e=>setStatus('Ошибка синхронизации: '+e.message,true)),900);},syncNow:()=>pushNow()};
  const siteRedirectUrl=()=>new URL('./',window.location.href).href.split('#')[0];
  const runLogin=async()=>{setStatus('Выполняю вход…');const {data,error}=await client.auth.signInWithPassword({email:emailInput.value.trim(),password:passwordInput.value});if(error){setStatus(error.message,true);return;}user=data.user;showSession();try{await pullOrInitialize();}catch(e){setStatus('Не удалось загрузить данные. Проверь таблицу и политики доступа: '+e.message,true);}};
  document.getElementById('cloudSignIn').onclick=()=>runLogin().catch(e=>setStatus('Ошибка входа: '+e.message,true));
  document.getElementById('cloudSignUp').onclick=async()=>{const email=emailInput.value.trim();if(!email){setStatus('Введи адрес электронной почты.',true);return;}if(passwordInput.value.length<6){setStatus('Пароль должен содержать не менее 6 символов.',true);return;}setStatus('Создаю аккаунт…');const {data,error}=await client.auth.signUp({email,password:passwordInput.value,options:{emailRedirectTo:siteRedirectUrl()}});if(error){setStatus(error.message,true);return;}if(data.session){user=data.user;showSession();try{await pullOrInitialize();}catch(e){setStatus(e.message,true);}}else setStatus('Аккаунт создан. Проверь почту и перейди по ссылке подтверждения. После подтверждения вернись сюда и нажми «Войти».');};
  document.getElementById('cloudResendConfirmation').onclick=async()=>{const email=emailInput.value.trim();if(!email){setStatus('Сначала введи адрес электронной почты.',true);return;}setStatus('Отправляю письмо подтверждения…');const {error}=await client.auth.resend({type:'signup',email,options:{emailRedirectTo:siteRedirectUrl()}});if(error){setStatus('Не удалось отправить письмо: '+error.message,true);return;}setStatus('Письмо отправлено повторно. Проверь входящие и папку «Спам».');};
  document.getElementById('cloudSignOut').onclick=async()=>{await client.auth.signOut();user=null;if(channel)client.removeChannel(channel);showSession();};
  document.getElementById('cloudSyncNow').onclick=()=>pushNow().catch(e=>setStatus('Ошибка синхронизации: '+e.message,true));
  client.auth.getSession().then(async({data,error})=>{if(error){setStatus(error.message,true);return;}user=data.session?.user||null;showSession();if(user)try{await pullOrInitialize();}catch(e){setStatus('Ошибка подключения к облаку: '+e.message,true);}});
  client.auth.onAuthStateChange((_event,session)=>{if(!session){user=null;showSession();}});
})();
