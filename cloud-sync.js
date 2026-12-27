(async () => {
  const statusEl=document.getElementById('cloudSyncStatus');
  const authFields=document.getElementById('cloudAuthFields');
  const signedIn=document.getElementById('cloudSignedIn');
  const emailInput=document.getElementById('cloudEmail');
  const passwordInput=document.getElementById('cloudPassword');
  const conflictActions=document.getElementById('cloudConflictActions');
  const setStatus=(message,type='')=>{if(statusEl){statusEl.textContent=message;statusEl.classList.toggle('error',type==='error');statusEl.classList.toggle('success',type==='success');statusEl.classList.toggle('warning',type==='warning');}};
  const cfg=window.SHIFTLY_SUPABASE_CONFIG||{};
  const configured=!!(cfg.url&&cfg.anonKey&&!cfg.url.includes('ВСТАВЬ_')&&!cfg.anonKey.includes('ВСТАВЬ_'));
  if(!configured){setStatus('Не найдены настройки Supabase. Проверь загрузку supabase-config.js.','error');return;}
  let libraryResult;
  try { libraryResult = await (window.SHIFTLY_SUPABASE_READY || Promise.resolve({ok:!!window.supabase?.createClient})); }
  catch (_) { libraryResult = {ok:false,reason:'loader-error'}; }
  if(!libraryResult?.ok || typeof window.supabase?.createClient !== 'function'){
    setStatus('Не удалось загрузить библиотеку Supabase. Проверь интернет или попробуй обновить страницу.','error');
    console.error('Shiftly: Supabase client library unavailable', libraryResult);
    return;
  }
  let client;
  try {
    client=window.supabase.createClient(cfg.url,cfg.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  } catch(error) {
    setStatus('Не удалось запустить Supabase: '+(error.message||'ошибка инициализации'),'error');
    console.error('Shiftly: Supabase initialization failed',error);
    return;
  }
  let user=null,channel=null,syncTimer=null,applyingRemote=false,saving=false,queued=false,dirty=false;
  let revision=0,lastRemoteAt=0,localChangeSerial=0,conflictRemote=null;
  const snapshot=()=>window.ShiftlyData?.snapshot()||{};
  const showSession=()=>{
    authFields.hidden=!!user;signedIn.hidden=!user;
    if(user){document.getElementById('cloudAccountEmail').textContent=user.email||'Аккаунт Shiftly';setStatus('Аккаунт подключён. Проверяю синхронизацию…');}
    else{setStatus('Войди или создай аккаунт, чтобы включить синхронизацию.');setConflictVisible(false);}
  };
  function setConflictVisible(value){if(conflictActions)conflictActions.hidden=!value;}
  function parseRpcRow(data){return Array.isArray(data)?data[0]:data;}
  async function fetchRemote(){
    const {data,error}=await client.from('shiftly_user_data').select('payload,revision,updated_at').eq('user_id',user.id).maybeSingle();
    if(error){if(/revision|column/i.test(error.message||''))throw new Error('Нужно выполнить SQL-миграцию supabase-concurrency-migration.sql в Supabase → SQL Editor.');throw error;}
    return data;
  }
  function storeLocalBackup(){try{localStorage.setItem('shiftly_pre_cloud_backup',JSON.stringify(snapshot()));}catch(e){console.warn('Не удалось сохранить локальную резервную копию',e);}}
  function showConflict(row){conflictRemote=row||null;dirty=true;setConflictVisible(true);setStatus('Обнаружены изменения с другого устройства. Автоматическая перезапись остановлена — выбери, какую версию оставить.','warning');}
  async function saveSnapshot(){
    if(!user||applyingRemote||conflictRemote)return;
    if(saving){queued=true;return;}
    saving=true;const serialAtStart=localChangeSerial;const expectedRevision=revision;const payload=snapshot();
    setStatus('Сохраняю изменения и проверяю версию облачных данных…');
    try{
      const {data,error}=await client.rpc('shiftly_save_user_data',{p_payload:payload,p_expected_revision:expectedRevision});
      if(error){if(/function|shiftly_save_user_data|schema cache/i.test(error.message||''))throw new Error('Защита синхронизации ещё не установлена. Выполни SQL-файл supabase-concurrency-migration.sql в Supabase.');throw error;}
      const result=parseRpcRow(data);
      if(!result||result.saved!==true){const latest=await fetchRemote();showConflict(latest);return;}
      revision=Number(result.revision)||expectedRevision+1;lastRemoteAt=new Date(result.updated_at||Date.now()).getTime();
      if(localChangeSerial===serialAtStart){dirty=false;setStatus('Синхронизировано · '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}),'success');}
      else{dirty=true;setStatus('Есть новые изменения. Сохраняю следующую версию…');queued=true;}
    }catch(error){dirty=true;console.error('Shiftly cloud save failed:',error);setStatus(error.message||'Не удалось сохранить данные в облаке. Локальная версия сохранена.','error');}
    finally{saving=false;if(queued&&!conflictRemote){queued=false;scheduleSync(250);}}
  }
  async function pullOrInitialize(){
    setStatus('Загружаю данные аккаунта…');
    const data=await fetchRemote();
    if(data?.payload){storeLocalBackup();applyingRemote=true;try{window.ShiftlyData.apply(data.payload);}finally{applyingRemote=false;}revision=Number(data.revision)||1;lastRemoteAt=new Date(data.updated_at||0).getTime();dirty=false;setStatus('Данные аккаунта загружены и синхронизированы.','success');}
    else{revision=0;dirty=true;await saveSnapshot();if(!conflictRemote)setStatus('Локальные данные загружены в новый аккаунт.','success');}
    subscribeRealtime();
  }
  function applyRemoteRow(row){
    if(!row?.payload)return;storeLocalBackup();applyingRemote=true;
    try{window.ShiftlyData.apply(row.payload);revision=Number(row.revision)||revision;lastRemoteAt=new Date(row.updated_at||Date.now()).getTime();dirty=false;setConflictVisible(false);conflictRemote=null;setStatus('Получены и применены изменения с другого устройства.','success');}
    catch(error){setStatus('Не удалось применить облачные данные: '+error.message,'error');}
    finally{applyingRemote=false;}
  }
  function subscribeRealtime(){
    if(channel)client.removeChannel(channel);
    channel=client.channel('shiftly-data-'+user.id).on('postgres_changes',{event:'UPDATE',schema:'public',table:'shiftly_user_data',filter:'user_id=eq.'+user.id},async event=>{
      const row=event.new||{};const incomingRevision=Number(row.revision)||0;
      if(incomingRevision<=revision)return;
      // Пока собственный RPC выполняется, его результат сам определит, кто выиграл CAS.
      if(saving)return;
      if(dirty||syncTimer){showConflict(row);return;}
      applyRemoteRow(row);
    }).subscribe();
  }
  function scheduleSync(delay=1100){
    if(!user||applyingRemote||conflictRemote)return;
    dirty=true;localChangeSerial++;clearTimeout(syncTimer);syncTimer=setTimeout(()=>saveSnapshot(),delay);
  }
  window.ShiftlyCloud={scheduleSync:()=>scheduleSync(),syncNow:()=>saveSnapshot(),getRevision:()=>revision};
  async function resolveUseRemote(){
    if(!conflictRemote){setConflictVisible(false);return;}
    const latest=conflictRemote;conflictRemote=null;applyRemoteRow(latest);setConflictVisible(false);
  }
  async function resolveKeepLocal(){
    if(!conflictRemote)return;
    if(!confirm('Заменить облачную версию данными этого устройства? Перед заменой локальная версия облака останется доступной только через резервную копию на устройстве.'))return;
    revision=Number(conflictRemote.revision)||revision;conflictRemote=null;setConflictVisible(false);dirty=true;localChangeSerial++;await saveSnapshot();
  }
  document.getElementById('cloudUseRemote').onclick=resolveUseRemote;
  document.getElementById('cloudKeepLocal').onclick=resolveKeepLocal;
  const siteRedirectUrl=()=>new URL('./',window.location.href).href.split('#')[0];
  const runLogin=async()=>{
    const {data,error}=await client.auth.signInWithPassword({email:emailInput.value.trim(),password:passwordInput.value});if(error)throw error;
    user=data.user;showSession();await pullOrInitialize();
  };
  document.getElementById('cloudSignIn').onclick=async()=>{setStatus('Выполняю вход…');try{await runLogin();}catch(e){setStatus(e.message||'Ошибка входа.','error');}};
  document.getElementById('cloudSignUp').onclick=async()=>{
    const email=emailInput.value.trim();if(!email){setStatus('Введи адрес электронной почты.','error');return;}
    if(passwordInput.value.length<6){setStatus('Пароль должен содержать не менее 6 символов.','error');return;}
    setStatus('Создаю аккаунт…');const {data,error}=await client.auth.signUp({email,password:passwordInput.value,options:{emailRedirectTo:siteRedirectUrl()}});
    if(error){setStatus(error.message,'error');return;}
    if(data.session){user=data.user;showSession();try{await pullOrInitialize();}catch(e){setStatus(e.message,'error');}}
    else setStatus('Аккаунт создан. Проверь почту и подтверди адрес, затем вернись сюда и нажми «Войти».','success');
  };
  document.getElementById('cloudResendConfirmation').onclick=async()=>{
    const email=emailInput.value.trim();if(!email){setStatus('Сначала введи адрес электронной почты.','error');return;}
    setStatus('Отправляю письмо подтверждения…');const {error}=await client.auth.resend({type:'signup',email,options:{emailRedirectTo:siteRedirectUrl()}});
    if(error){setStatus('Не удалось отправить письмо: '+error.message,'error');return;}setStatus('Письмо отправлено повторно. Проверь входящие и папку «Спам».','success');
  };
  document.getElementById('cloudSignOut').onclick=async()=>{
    const {error}=await client.auth.signOut();if(error){setStatus(error.message,'error');return;}user=null;revision=0;dirty=false;conflictRemote=null;clearTimeout(syncTimer);if(channel)client.removeChannel(channel);showSession();
  };
  document.getElementById('cloudSyncNow').onclick=()=>saveSnapshot().catch(e=>setStatus(e.message,'error'));
  client.auth.getSession().then(async({data,error})=>{
    if(error){setStatus(error.message,'error');return;}user=data.session?.user||null;showSession();
    if(user)try{await pullOrInitialize();}catch(e){setStatus('Ошибка подключения к облаку: '+(e.message||'неизвестная ошибка'),'error');}
  });
  client.auth.onAuthStateChange((_event,session)=>{if(!session){user=null;revision=0;dirty=false;conflictRemote=null;clearTimeout(syncTimer);if(channel)client.removeChannel(channel);showSession();}});
})();
