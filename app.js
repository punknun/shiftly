const dialog=document.querySelector('#entryDialog');
const title=document.querySelector('#dialogTitle');
const eyebrow=document.querySelector('#dialogEyebrow');
const amount=document.querySelector('#amount');
const comment=document.querySelector('#comment');
const workplaceDialog=document.querySelector('#workplaceDialog');
const workplaceForm=document.querySelector('#workplaceForm');
let kind='sale', category='Смартфоны', payment='Карта';
let entries=JSON.parse(localStorage.getItem('shiftly_entries')||'[]');
let shifts=JSON.parse(localStorage.getItem('shiftly_shifts')||'[]');
let salesCategories=JSON.parse(localStorage.getItem('shiftly_categories')||'{}');
function saveCategories(){localStorage.setItem('shiftly_categories',JSON.stringify(salesCategories));scheduleCloudSync();}
function workplaceCategories(){const w=activeWorkplace();return salesCategories[w?.id||'']||[];}
function saveWorkplaceCategories(items){const w=activeWorkplace();if(!w)return;salesCategories[w.id]=items;saveCategories();renderSalesTiles();}
function saveShifts(){localStorage.setItem('shiftly_shifts',JSON.stringify(shifts));scheduleCloudSync();}
let workplaces=JSON.parse(localStorage.getItem('shiftly_workplaces')||'[]');
let activeWorkplaceId=localStorage.getItem('shiftly_active_workplace')||workplaces.find(w=>!w.archived)?.id||'';
let editingWorkplaceId=null;
const money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
function saveWorkplaces(){localStorage.setItem('shiftly_workplaces',JSON.stringify(workplaces));scheduleCloudSync();}
function saveEntries(){localStorage.setItem('shiftly_entries',JSON.stringify(entries));scheduleCloudSync();}
function activeWorkplace(){return workplaces.find(w=>w.id===activeWorkplaceId&&!w.archived)||workplaces.find(w=>!w.archived)||null;}
function renderWorkplace(){const w=activeWorkplace();const b=document.querySelector('#workplace');if(w){activeWorkplaceId=w.id;localStorage.setItem('shiftly_active_workplace',w.id);b.innerHTML=`${escapeHtml(w.name)} <span>⌄</span>`;b.style.borderLeft=`4px solid ${w.color}`;}else{activeWorkplaceId='';localStorage.removeItem('shiftly_active_workplace');b.textContent='＋ Добавить место работы';b.style.borderLeft='0';}renderTotals();renderSalesTiles();renderSalesHistory();}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderTotals(){const w=activeWorkplace();const today=new Date().toISOString().slice(0,10);const relevant=entries.filter(x=>x.workplaceId===(w?.id||'')&&String(x.date).slice(0,10)===today);const workShifts=shifts.filter(x=>x.workplaceId===(w?.id||'')&&x.date===today);const shiftSum=workShifts.reduce((s,x)=>s+x.earnings,0);const sales=relevant.filter(x=>x.kind==='sale').reduce((s,x)=>s+(Number(x.accrued)||0),0)+relevant.filter(x=>x.kind==='bonus').reduce((s,x)=>s+x.amount,0);const extra=relevant.filter(x=>x.kind==='extra').reduce((s,x)=>s+x.amount,0);const main=shiftSum+sales;document.querySelector('#mainTotal').textContent=money(main);document.querySelector('#fullTotal').textContent=money(main+extra);renderTodayShift();} 
function renderTodayShift(){const w=activeWorkplace();const today=new Date().toISOString().slice(0,10);const s=shifts.find(x=>x.workplaceId===(w?.id||'')&&x.date===today);const card=document.querySelector('#shiftCard');if(!s){card.innerHTML='<div class="empty-state">Смена ещё не добавлена</div>';return;}card.innerHTML=`<div class="shift-details"><div><strong>${s.start} — ${s.end}</strong><small>${s.hours.toLocaleString('ru-RU')} ч · перерыв ${s.breakMinutes} мин</small></div><div class="shift-amount"><strong>${money(s.earnings)}</strong><small>${s.payType==='fixed'?'За смену':'Почасовая'}</small></div></div><button class="shift-remove" id="removeTodayShift">Удалить смену</button>`;document.querySelector('#removeTodayShift').onclick=()=>{shifts=shifts.filter(x=>x.id!==s.id);saveShifts();renderTotals();};}
function totals(){renderTotals();}
function openEntry(type,cat='',catConfig=null){editingEntryId=null;kind=type;category=cat;payment='Карта';title.textContent=type==='extra'?'Дополнительный доход':cat;eyebrow.textContent=type==='extra'?'ДОПОЛНИТЕЛЬНЫЙ ДОХОД':'НОВАЯ ПРОДАЖА';amount.value='';comment.value='';window.currentCategoryConfig=catConfig;const fixed=type==='sale'&&catConfig?.mode==='fixed';document.querySelector('#normalAmountFields').hidden=fixed;document.querySelector('#fixedSaleFields').hidden=!fixed;amount.required=!fixed||type==='extra';if(fixed){const variants=catConfig.variants||[];document.querySelector('#fixedVariantSelect').innerHTML=variants.map((v,i)=>`<option value="${i}">${money(v.price)} → ${money(v.accrual)} в зарплату</option>`).join('');document.querySelector('#fixedQuantity').value=1;updateFixedPreview();}document.querySelectorAll('[data-payment]').forEach(b=>b.classList.toggle('selected',b.dataset.payment===payment));dialog.showModal();}
function updateFixedPreview(){const cfg=window.currentCategoryConfig;const v=cfg?.variants?.[Number(document.querySelector('#fixedVariantSelect').value)]||cfg?.variants?.[0];const qty=Math.max(1,Number(document.querySelector('#fixedQuantity').value)||1);const el=document.querySelector('#fixedSalePreview');if(!v){el.textContent='Сначала добавь варианты товара в настройках категории.';return;}el.innerHTML=`Сумма продажи: <b>${money(v.price*qty)}</b><br>Начисление в зарплату: <b>${money(v.accrual*qty)}</b>`;}
document.querySelector('#fixedVariantSelect').addEventListener('change',updateFixedPreview);
document.querySelector('#fixedQuantity').addEventListener('input',updateFixedPreview);
function renderSalesTiles(){const box=document.querySelector('#salesTiles');const cats=workplaceCategories();box.innerHTML=cats.length?cats.map(c=>`<button class="tile" data-category-id="${c.id}"><span class="tile-icon">％</span><span><b>${escapeHtml(c.name)}</b><small class="category-rate">${c.mode==='fixed'?'Фикс. сумма':`${Number(c.percent)||0}%`}</small></span></button>`).join(''):'<div class="empty-state">Добавь категории продаж в настройках</div>';box.querySelectorAll('[data-category-id]').forEach(b=>b.onclick=()=>{const c=cats.find(x=>x.id===b.dataset.categoryId);if(c)openEntry('sale',c.name,c);});}
renderSalesTiles();
document.querySelector('#extraIncome').addEventListener('click',()=>openEntry('extra'));
document.querySelector('#closeEntry').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
document.querySelectorAll('[data-payment]').forEach(b=>b.addEventListener('click',()=>{payment=b.dataset.payment;document.querySelectorAll('[data-payment]').forEach(x=>x.classList.toggle('selected',x===b));}));
document.querySelector('#entryForm').addEventListener('submit',e=>{if(e.submitter?.value!=='save')return;e.preventDefault();const value=Number(amount.value);if(!value||value<1)return;const cfg=kind==='sale'?(window.currentCategoryConfig||workplaceCategories().find(c=>c.name===category)):null;let gross=value,accrued=0,unitPrice=null,unitAccrual=null,quantity=1;if(kind==='sale'&&cfg?.mode==='fixed'){const v=cfg.variants?.[Number(document.querySelector('#fixedVariantSelect').value)];quantity=Math.max(1,Number(document.querySelector('#fixedQuantity').value)||1);if(!v){alert('Для этой категории сначала добавь вариант товара в настройках.');return;}unitPrice=Number(v.price);unitAccrual=Number(v.accrual);gross=unitPrice*quantity;accrued=unitAccrual*quantity;}else if(kind==='sale'){accrued=Math.round(gross*(Number(cfg?.percent)||0))/100;}const record={id:editingEntryId||crypto.randomUUID?.()||String(Date.now()),kind,category:kind==='extra'?'Дополнительный доход':category,payment,amount:gross,accrued,percent:kind==='sale'?(Number(cfg?.percent)||0):0,mode:cfg?.mode||'percent',unitPrice,unitAccrual,quantity,comment:comment.value,date:editingEntryId?(entries.find(x=>x.id===editingEntryId)?.date||new Date().toISOString()):new Date().toISOString(),workplaceId:activeWorkplaceId};if(editingEntryId){const ix=entries.findIndex(x=>x.id===editingEntryId);if(ix>=0)entries[ix]=record;}else entries.push(record);editingEntryId=null;saveEntries();dialog.close();totals();renderSalesHistory();});

function renderSalesHistory(){
 const box=document.querySelector('#salesHistory');if(!box)return;
 const w=activeWorkplace(),today=new Date().toISOString().slice(0,10);
 const list=entries.filter(x=>x.workplaceId===(w?.id||'')&&x.kind==='sale'&&String(x.date).slice(0,10)===today).sort((a,b)=>new Date(b.date)-new Date(a.date));
 box.innerHTML=list.length?list.map(x=>`<div class="history-row"><div class="history-info"><b>${escapeHtml(x.category||'Продажа')}</b><small>${x.payment} · ${new Date(x.date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}${x.comment?' · '+escapeHtml(x.comment):''}</small></div><strong>${money(x.amount)}</strong><div class="history-actions"><button data-entry-edit="${x.id}">Изм.</button><button data-entry-delete="${x.id}">×</button></div></div>`).join(''):'<div class="empty-state">За сегодня продаж пока нет</div>';
 box.querySelectorAll('[data-entry-edit]').forEach(b=>b.onclick=()=>editEntry(b.dataset.entryEdit));
 box.querySelectorAll('[data-entry-delete]').forEach(b=>b.onclick=()=>{if(confirm('Удалить эту продажу?')){entries=entries.filter(x=>x.id!==b.dataset.entryDelete);saveEntries();renderSalesHistory();renderTotals();renderAnalytics();}});
}
function editEntry(id){
 const x=entries.find(e=>e.id===id);if(!x)return;
 const cfg=workplaceCategories().find(c=>c.name===x.category);editingEntryId=id;kind=x.kind;category=x.category;payment=x.payment||'Карта';
 title.textContent=x.category;eyebrow.textContent='РЕДАКТИРОВАНИЕ ОПЕРАЦИИ';comment.value=x.comment||'';window.currentCategoryConfig=cfg;
 const fixed=x.kind==='sale'&&x.mode==='fixed'&&cfg?.mode==='fixed';
 document.querySelector('#normalAmountFields').hidden=fixed;document.querySelector('#fixedSaleFields').hidden=!fixed;amount.required=!fixed;amount.value=fixed?'':x.amount;
 if(fixed){document.querySelector('#fixedVariantSelect').innerHTML=(cfg.variants||[]).map((v,i)=>`<option value="${i}">${money(v.price)} → ${money(v.accrual)}</option>`).join('');const idx=(cfg.variants||[]).findIndex(v=>Number(v.price)===Number(x.unitPrice)&&Number(v.accrual)===Number(x.unitAccrual));document.querySelector('#fixedVariantSelect').value=Math.max(0,idx);document.querySelector('#fixedQuantity').value=x.quantity||1;updateFixedPreview();}
 document.querySelectorAll('[data-payment]').forEach(b=>b.classList.toggle('selected',b.dataset.payment===payment));dialog.showModal();
}

function openWorkplaceEditor(id=null){editingWorkplaceId=id;const w=workplaces.find(x=>x.id===id);document.querySelector('#workplaceDialogTitle').textContent=w?'Настройки места работы':'Добавить место работы';document.querySelector('#workName').value=w?.name||'';document.querySelector('#workColor').value=w?.color||'#806bb0';document.querySelector('#archiveWork').style.display=w?'block':'none';document.querySelector('#deleteWork').style.display=w?'block':'none';workplaceDialog.showModal();}
const workplacePicker=document.querySelector('#workplacePicker');
function renderWorkplaceTiles(){const box=document.querySelector('#workplaceTiles');box.innerHTML=workplaces.filter(w=>!w.archived).map(w=>`<div class="workplace-card"><button class="workplace-tile ${w.id===activeWorkplaceId?'selected':''}" data-work-id="${w.id}"><span class="swatch" style="background:${w.color}"></span><b>${escapeHtml(w.name)}</b>${w.id===activeWorkplaceId?'<small>Выбрано</small>':''}</button><button type="button" class="edit-workplace" data-edit-work="${w.id}">Изменить</button></div>`).join('');box.querySelectorAll('[data-work-id]').forEach(b=>b.onclick=()=>{activeWorkplaceId=b.dataset.workId;localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);scheduleCloudSync();workplacePicker.close();renderWorkplace();renderSalesTiles();renderSalesHistory();});box.querySelectorAll('[data-edit-work]').forEach(b=>b.onclick=()=>{const id=b.dataset.editWork;workplacePicker.close();openWorkplaceEditor(id);});}
document.querySelector('#workplace').addEventListener('click',()=>{renderWorkplaceTiles();workplacePicker.showModal();});
document.querySelector('#closeWorkplacePicker').onclick=()=>workplacePicker.close();
document.querySelector('#addWorkplaceTile').onclick=()=>{workplacePicker.close();openWorkplaceEditor();};
// Кнопка manageWorkplaces удалена из интерфейса; не обращаемся к отсутствующему элементу.
workplaceForm.addEventListener('submit',e=>{if(e.submitter?.value!=='save')return;e.preventDefault();const name=document.querySelector('#workName').value.trim();if(!name)return;const color=document.querySelector('#workColor').value;if(editingWorkplaceId){const w=workplaces.find(x=>x.id===editingWorkplaceId);w.name=name;w.color=color;}else{const w={id:crypto.randomUUID?.()||String(Date.now()),name,color,archived:false};workplaces.push(w);activeWorkplaceId=w.id;localStorage.setItem('shiftly_active_workplace',w.id);}saveWorkplaces();workplaceDialog.close();renderWorkplace();renderWorkplaceTiles();});
document.querySelector('#archiveWork').onclick=()=>{const w=workplaces.find(x=>x.id===editingWorkplaceId);if(!w)return;if(confirm(`Архивировать «${w.name}»? История сохранится.`)){w.archived=true;if(activeWorkplaceId===w.id)activeWorkplaceId=workplaces.find(x=>!x.archived)?.id||'';saveWorkplaces();workplaceDialog.close();renderWorkplace();}};
document.querySelector('#deleteWork').onclick=()=>{const w=workplaces.find(x=>x.id===editingWorkplaceId);if(!w)return;if(confirm(`Удалить «${w.name}» вместе со всеми его сменами и операциями? Это действие нельзя отменить.`)){entries=entries.filter(x=>x.workplaceId!==w.id);workplaces=workplaces.filter(x=>x.id!==w.id);if(activeWorkplaceId===w.id)activeWorkplaceId=workplaces.find(x=>!x.archived)?.id||'';saveEntries();saveWorkplaces();workplaceDialog.close();renderWorkplace();renderWorkplaceTiles();}};
document.querySelector('#todayDate').textContent=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'}).format(new Date());
let shown=new Date();function updatePeriod(){let t=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(shown);document.querySelector('#period').textContent=t[0].toUpperCase()+t.slice(1);}
document.querySelector('#prev').onclick=()=>{shown.setMonth(shown.getMonth()-1);updatePeriod()};document.querySelector('#next').onclick=()=>{shown.setMonth(shown.getMonth()+1);updatePeriod()};
const shiftDialog=document.querySelector('#shiftDialog');let shiftPayType='fixed';
document.querySelector('#addShift').onclick=()=>addShiftFromDefaults(new Date().toISOString().slice(0,10));
document.querySelector('#closeShift').onclick=()=>{editingShiftId=null;shiftDialog.close();};
document.querySelector('#deleteShift').onclick=()=>{if(!editingShiftId)return;if(confirm('Удалить смену?')){shifts=shifts.filter(s=>s.id!==editingShiftId);editingShiftId=null;saveShifts();shiftDialog.close();renderTotals();renderCalendar();renderAnalytics();}};
document.querySelectorAll('[data-shift-pay]').forEach(b=>b.onclick=()=>{shiftPayType=b.dataset.shiftPay;document.querySelectorAll('[data-shift-pay]').forEach(x=>x.classList.toggle('selected',x===b));});
document.querySelector('#shiftForm').addEventListener('submit',e=>{if(e.submitter?.value!=='save')return;e.preventDefault();const date=document.querySelector('#shiftDate').value,start=document.querySelector('#shiftStart').value,end=document.querySelector('#shiftEnd').value,breakMinutes=Math.max(0,Number(document.querySelector('#shiftBreak').value)||0),rate=Number(document.querySelector('#shiftRate').value);if(!date||!start||!end||rate<=0)return;const [sh,sm]=start.split(':').map(Number),[eh,em]=end.split(':').map(Number);let minutes=(eh*60+em)-(sh*60+sm);if(minutes<0)minutes+=1440;const hours=Math.max(0,(minutes-breakMinutes)/60);const earnings=shiftPayType==='fixed'?rate:Math.round(hours*rate*100)/100;const row={id:editingShiftId||crypto.randomUUID?.()||String(Date.now()),date,start,end,breakMinutes,hours,earnings,payType:shiftPayType,rate,workplaceId:activeWorkplaceId};if(editingShiftId){const ix=shifts.findIndex(s=>s.id===editingShiftId);if(ix>=0)shifts[ix]=row;}else shifts.push(row);editingShiftId=null;saveShifts();shiftDialog.close();renderTotals();renderCalendar();renderCalendarDay();renderAnalytics();});

updatePeriod();renderWorkplace();renderSalesTiles();renderSalesHistory();

// Нижняя навигация между полноценными экранами
const screenIds=['homeScreen','calendarScreen','analyticsScreen','settingsScreen'];
function showScreen(id){
  screenIds.forEach(s=>{const el=document.getElementById(s);if(el)el.classList.toggle('active-screen',s===id);});
  document.querySelectorAll('.bottom-nav [data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));
  if(id==='calendarScreen')renderCalendar();
  if(id==='analyticsScreen')renderAnalytics();
}
document.querySelectorAll('.bottom-nav [data-tab]').forEach(b=>{
  b.type='button';
  b.addEventListener('click',e=>{e.preventDefault();showScreen(b.dataset.tab);});
});

// Календарь
let calendarCursor=new Date();calendarCursor.setDate(1);
let selectedCalendarDate=new Date().toISOString().slice(0,10);
function renderCalendar(){
  const y=calendarCursor.getFullYear(),m=calendarCursor.getMonth();
  const monthLabel=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(calendarCursor);
  document.querySelector('#calendarMonth').textContent=monthLabel.charAt(0).toUpperCase()+monthLabel.slice(1);
  const first=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();
  const w=activeWorkplace();const grid=document.querySelector('#calendarGrid');grid.innerHTML='';
  for(let i=0;i<first;i++){const blank=document.createElement('span');grid.append(blank);}
  for(let d=1;d<=days;d++){
    const date=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const btn=document.createElement('button');btn.className='calendar-day'+(date===selectedCalendarDate?' selected':'')+(date===new Date().toISOString().slice(0,10)?' today':'');
    if(shifts.some(s=>s.date===date&&s.workplaceId===(w?.id||'')))btn.classList.add('has-shift');
    btn.textContent=d;btn.onclick=()=>{selectedCalendarDate=date;renderCalendar();renderCalendarDay();};grid.append(btn);
  }
  renderCalendarDay();
}

let editingShiftId=null;
function openShiftEditor(s){
 editingShiftId=s?.id||null;document.querySelector('#shiftDialogTitle').textContent=s?'Редактировать смену':'Добавить смену';
 document.querySelector('#shiftDate').value=s?.date||selectedCalendarDate;document.querySelector('#shiftStart').value=s?.start||'10:00';document.querySelector('#shiftEnd').value=s?.end||'20:00';
 document.querySelector('#shiftBreak').value=s?.breakMinutes??60;shiftPayType=s?.payType||'fixed';document.querySelector('#shiftRate').value=s?.rate??'';
 document.querySelectorAll('[data-shift-pay]').forEach(b=>b.classList.toggle('selected',b.dataset.shiftPay===shiftPayType));document.querySelector('#deleteShift').hidden=!s;shiftDialog.showModal();
}
function renderCalendarDay(){
  const label=document.querySelector('#selectedDateLabel');
  const dateObj=new Date(selectedCalendarDate+'T12:00:00');
  label.textContent=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'}).format(dateObj);
  const w=activeWorkplace(),dayShifts=shifts.filter(s=>s.date===selectedCalendarDate&&s.workplaceId===(w?.id||''));
  const box=document.querySelector('#calendarDayDetail');
  if(!dayShifts.length){box.innerHTML='<div class="empty-state">На эту дату смен нет</div>';return;}
  box.innerHTML=dayShifts.map(s=>`<button type="button" class="shift-details shift-edit-row" data-edit-shift="${s.id}"><div><strong>${s.start} — ${s.end}</strong><small>${s.hours} ч · перерыв ${s.breakMinutes} мин</small></div><div class="shift-amount"><strong>${money(s.earnings)}</strong><small>${s.payType==='fixed'?'За смену':'Почасовая'}</small></div></button>`).join('<hr style="border:0;border-top:1px solid #f0edf3;margin:12px 0">');
  box.querySelectorAll('[data-edit-shift]').forEach(b=>b.onclick=()=>openShiftEditor(shifts.find(s=>s.id===b.dataset.editShift)));
}
document.querySelector('#calPrev').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);renderCalendar();};
document.querySelector('#calNext').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);renderCalendar();};
function addShiftFromDefaults(date){
  const w=activeWorkplace(),cfg=w?.shiftSettings||{};
  if(!w){alert('Сначала добавь место работы в настройках.');return;}
  if(!cfg.rate||Number(cfg.rate)<=0){alert('Сначала укажи оплату за смену или ставку за час в настройках места работы.');return;}
  if(!cfg.start||!cfg.end){alert('Сначала укажи время работы в настройках места работы.');return;}
  if(shifts.some(s=>s.workplaceId===w.id&&s.date===date)){alert('На эту дату смена уже добавлена.');return;}
  const [sh,sm]=cfg.start.split(':').map(Number),[eh,em]=cfg.end.split(':').map(Number);
  let minutes=(eh*60+em)-(sh*60+sm);if(minutes<0)minutes+=1440;
  const breakMinutes=Math.max(0,Number(cfg.breakMinutes)||0);
  const hours=Math.max(0,(minutes-breakMinutes)/60);
  const payType=cfg.payType||'fixed';
  const earnings=payType==='fixed'?Number(cfg.rate):Math.round(hours*Number(cfg.rate)*100)/100;
  shifts.push({id:crypto.randomUUID?.()||String(Date.now()),date,start:cfg.start,end:cfg.end,breakMinutes,hours,earnings,payType,rate:Number(cfg.rate),workplaceId:w.id});
  saveShifts();renderTotals();renderCalendar();renderCalendarDay();
}
document.querySelector('#calendarAdd').onclick=()=>addShiftFromDefaults(selectedCalendarDate);
document.querySelector('#calendarAddShift').onclick=()=>addShiftFromDefaults(selectedCalendarDate);

// Аналитика — базовые итоги по выбранному месту работы и периоду
let analyticsPeriod='all';
function renderAnalytics(){
  const w=activeWorkplace(),now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),1),end=new Date(now.getFullYear(),now.getMonth()+1,1);
  if(analyticsPeriod==='year'){start.setMonth(0);end.setFullYear(now.getFullYear()+1);end.setMonth(0);}
  if(analyticsPeriod==='all'){start.setFullYear(2000);end.setFullYear(now.getFullYear()+1);}
  const inPeriod=date=>{const d=new Date(date);return d>=start&&d<end;};
  const es=entries.filter(x=>x.workplaceId===(w?.id||''));
  const ss=shifts.filter(x=>x.workplaceId===(w?.id||''));
  const shiftSum=ss.reduce((a,x)=>a+x.earnings,0),sales=es.filter(x=>x.kind==='sale').reduce((a,x)=>a+x.amount,0),salesAccrued=es.filter(x=>x.kind==='sale').reduce((a,x)=>a+(Number(x.accrued)||0),0),bonus=es.filter(x=>x.kind==='bonus').reduce((a,x)=>a+x.amount,0),extra=es.filter(x=>x.kind==='extra').reduce((a,x)=>a+x.amount,0);
  const main=shiftSum+salesAccrued+bonus;
  const todayKey=new Date().toISOString().slice(0,10);
  const actualShifts=shifts.filter(x=>x.workplaceId===(w?.id||'')&&x.date===todayKey).reduce((a,x)=>a+x.earnings,0);
  const actualEntries=es.filter(x=>String(x.date).slice(0,10)<=todayKey);
  const actual=actualShifts+actualEntries.filter(x=>x.kind==='sale').reduce((a,x)=>a+(Number(x.accrued)||0),0)+actualEntries.filter(x=>x.kind==='bonus').reduce((a,x)=>a+x.amount,0)+actualEntries.filter(x=>x.kind==='extra').reduce((a,x)=>a+x.amount,0);
  const future=shifts.filter(x=>x.workplaceId===(w?.id||'')&&x.date>todayKey).reduce((a,x)=>a+x.earnings,0);
  let split=document.querySelector('#analyticsSplit');if(!split){split=document.createElement('div');split.id='analyticsSplit';split.className='analytics-split';document.querySelector('#analyticsScreen').insertBefore(split,document.querySelector('#analyticsScreen').children[1]);}
  split.innerHTML=`<article class="card stat-card"><div class="eyebrow">ФАКТИЧЕСКИ ЗАРАБОТАНО</div><strong>${money(actual)}</strong><small>На сегодня, включая внесённые операции</small></article><article class="card stat-card"><div class="eyebrow">БУДУЩИЕ СМЕНЫ</div><strong>${money(future)}</strong><small>Плановый доход по добавленным сменам</small></article>`;
  document.querySelector('#analyticsMain').textContent=money(main);
  document.querySelector('#analyticsFull').textContent=money(main+extra);
  document.querySelector('#analyticsShifts').textContent=ss.length;
  document.querySelector('#analyticsSales').textContent=money(sales);
  document.querySelector('#analyticsExtra').textContent=money(extra);
  const cats={};es.filter(x=>x.kind==='sale').forEach(x=>cats[x.category]=(cats[x.category]||0)+x.amount);
  const catBox=document.querySelector('#analyticsCategories');
  catBox.innerHTML=Object.keys(cats).length?Object.entries(cats).map(([k,v])=>`<div style="display:flex;justify-content:space-between"><span>${escapeHtml(k)}</span><b>${money(v)}</b></div>`).join(''):'Пока нет операций';
}
document.querySelectorAll('[data-analytics-period]').forEach(b=>b.onclick=()=>{analyticsPeriod=b.dataset.analyticsPeriod;document.querySelectorAll('[data-analytics-period]').forEach(x=>x.classList.toggle('selected',x===b));renderAnalytics();});

// Настройки и локальная резервная копия
document.querySelector('#settingsWorkplaces').onclick=()=>{renderWorkplaceTiles();workplacePicker.showModal();};
let defaultPayType='fixed';
const shiftSettingsDialog=document.querySelector('#shiftSettingsDialog');
function loadShiftSettings(){const w=activeWorkplace();const cfg=w?.shiftSettings||{};defaultPayType=cfg.payType||'fixed';document.querySelector('#defaultRate').value=cfg.rate??'';document.querySelector('#defaultStart').value=cfg.start||'10:00';document.querySelector('#defaultEnd').value=cfg.end||'20:00';document.querySelector('#defaultBreak').value=cfg.breakMinutes??60;document.querySelectorAll('[data-default-pay]').forEach(b=>b.classList.toggle('selected',b.dataset.defaultPay===defaultPayType));document.querySelector('#defaultRateLabel').textContent=defaultPayType==='fixed'?'Сумма за смену, ₽':'Ставка за час, ₽';}
document.querySelector('#settingsShift').onclick=()=>{loadShiftSettings();shiftSettingsDialog.showModal();};
document.querySelector('#closeShiftSettings').onclick=()=>shiftSettingsDialog.close();
document.querySelectorAll('[data-default-pay]').forEach(b=>b.onclick=()=>{defaultPayType=b.dataset.defaultPay;document.querySelectorAll('[data-default-pay]').forEach(x=>x.classList.toggle('selected',x===b));document.querySelector('#defaultRateLabel').textContent=defaultPayType==='fixed'?'Сумма за смену, ₽':'Ставка за час, ₽';});
document.querySelector('#shiftSettingsForm').addEventListener('submit',e=>{if(e.submitter?.value!=='save')return;e.preventDefault();const w=activeWorkplace();if(!w)return;const rate=Number(document.querySelector('#defaultRate').value);if(rate<=0)return;w.shiftSettings={payType:defaultPayType,rate,start:document.querySelector('#defaultStart').value,end:document.querySelector('#defaultEnd').value,breakMinutes:Number(document.querySelector('#defaultBreak').value)||0};saveWorkplaces();shiftSettingsDialog.close();});
let editingCategoryId=null;
const categoryDialog=document.querySelector('#categoryDialog');
function renderCategorySettings(){const w=activeWorkplace();const items=workplaceCategories();const box=document.querySelector('#categorySettingsList');if(!box)return;box.innerHTML=items.length?items.map(c=>`<button class="category-setting-tile" data-edit-category="${c.id}"><span class="tile-icon">${c.mode==='fixed'?'₽':'％'}</span><div><b>${escapeHtml(c.name)}</b><small>${c.mode==='fixed'?'Фиксированные начисления':'Процент от суммы продажи'}</small></div><strong>${c.mode==='fixed'?(c.variants||[]).length+' вариантов':Number(c.percent)+'%'}</strong></button>`).join(''):'<div class="empty-state">Категорий пока нет</div>';box.querySelectorAll('[data-edit-category]').forEach(b=>b.onclick=()=>openCategoryEditor(b.dataset.editCategory));}
let categoryMode='percent';
function setCategoryMode(mode){categoryMode=mode;document.querySelectorAll('[data-category-mode]').forEach(b=>b.classList.toggle('selected',b.dataset.categoryMode===mode));document.querySelector('#percentFields').hidden=mode!=='percent';document.querySelector('#fixedFields').hidden=mode!=='fixed';document.querySelector('#categoryPercent').required=mode==='percent';}
function renderVariantRows(variants=[]){const box=document.querySelector('#fixedVariants');box.innerHTML='';(variants.length?variants:[{price:'',accrual:''}]).forEach(v=>addVariantRow(v));}
function addVariantRow(v={price:'',accrual:''}){const box=document.querySelector('#fixedVariants');const row=document.createElement('div');row.className='variant-row';row.innerHTML=`<div><label>Цена товара, ₽</label><input class="variant-price" type="number" min="1" step="1" placeholder="500" value="${v.price??''}" required></div><div><label>В зарплату, ₽</label><input class="variant-accrual" type="number" min="0" step="1" placeholder="250" value="${v.accrual??''}" required></div><button type="button" class="variant-remove" aria-label="Удалить вариант">×</button>`;row.querySelector('.variant-remove').onclick=()=>row.remove();box.append(row);}
function openCategoryEditor(id=null){editingCategoryId=id;const c=workplaceCategories().find(x=>x.id===id);document.querySelector('#categoryDialogTitle').textContent=c?'Изменить категорию':'Новая категория';document.querySelector('#categoryName').value=c?.name||'';document.querySelector('#categoryPercent').value=c?.percent??'';setCategoryMode(c?.mode||'percent');renderVariantRows(c?.variants||[]);document.querySelector('#deleteCategory').style.display=c?'block':'none';categoryDialog.showModal();}
const categorySettingsDialog=document.querySelector('#categorySettingsDialog');
document.querySelector('#settingsCategories').onclick=()=>{renderCategorySettings();categorySettingsDialog.showModal();};
document.querySelector('#closeCategorySettings').onclick=()=>categorySettingsDialog.close();
document.querySelector('#addCategory').onclick=()=>openCategoryEditor();
document.querySelector('#closeCategory').onclick=()=>categoryDialog.close();
document.querySelectorAll('[data-category-mode]').forEach(b=>b.onclick=()=>setCategoryMode(b.dataset.categoryMode));
document.querySelector('#addVariant').onclick=()=>addVariantRow();
document.querySelector('#categoryForm').addEventListener('submit',e=>{if(e.submitter?.value!=='save')return;e.preventDefault();const name=document.querySelector('#categoryName').value.trim(),percent=Number(document.querySelector('#categoryPercent').value);if(!name)return;let variants=[];if(categoryMode==='fixed'){variants=[...document.querySelectorAll('.variant-row')].map(r=>({price:Number(r.querySelector('.variant-price').value),accrual:Number(r.querySelector('.variant-accrual').value)})).filter(v=>v.price>0&&v.accrual>=0);if(!variants.length){alert('Добавь хотя бы один вариант с ценой и начислением в зарплату.');return;}}else if(percent<0||percent>100)return;const items=workplaceCategories();const payload={name,mode:categoryMode,percent:categoryMode==='percent'?percent:0,variants};if(editingCategoryId){const c=items.find(x=>x.id===editingCategoryId);if(c)Object.assign(c,payload);}else items.push({id:crypto.randomUUID?.()||String(Date.now()),...payload});saveWorkplaceCategories(items);categoryDialog.close();renderCategorySettings();});
document.querySelector('#deleteCategory').onclick=()=>{if(!editingCategoryId)return;const items=workplaceCategories().filter(c=>c.id!==editingCategoryId);saveWorkplaceCategories(items);categoryDialog.close();renderCategorySettings();};
const themes={lavender:['#f7f5fb','#806bb0','#eee9f8'],ocean:['#f3f8fb','#4c91b8','#e5f1f7'],sage:['#f4f8f5','#659477','#e7f0e9'],sand:['#faf7f2','#bd9564','#f3ece1'],graphite:['#f4f4f5','#62616b','#e9e9eb']};
document.querySelector('#themeSelect').onchange=e=>{const [bg,accent,soft]=themes[e.target.value];document.documentElement.style.setProperty('--app-bg',bg);document.documentElement.style.setProperty('--accent',accent);document.documentElement.style.setProperty('--accent-soft',soft);document.body.style.background=bg;document.querySelectorAll('.primary,.tile-icon,.bottom-nav .add-tab').forEach(el=>{if(el.classList.contains('primary'))el.style.background=soft;if(el.classList.contains('tile-icon')){el.style.background=soft;el.style.color=accent;}if(el.classList.contains('add-tab'))el.style.background=accent;});localStorage.setItem('shiftly_theme',e.target.value);scheduleCloudSync();};
const savedTheme=localStorage.getItem('shiftly_theme');if(savedTheme){document.querySelector('#themeSelect').value=savedTheme;document.querySelector('#themeSelect').dispatchEvent(new Event('change'));}
document.querySelector('#backupExport').onclick=()=>{const data={version:2,createdAt:new Date().toISOString(),entries,shifts,workplaces,activeWorkplaceId,salesCategories};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Shiftly-backup.json';a.click();URL.revokeObjectURL(url);};
document.querySelector('#backupImport').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text());if(!Array.isArray(data.entries)||!Array.isArray(data.shifts)||!Array.isArray(data.workplaces))throw new Error('Файл не похож на резервную копию Shiftly');entries=data.entries;shifts=data.shifts;workplaces=data.workplaces;activeWorkplaceId=data.activeWorkplaceId||workplaces[0]?.id;salesCategories=data.salesCategories||{};saveCategories();saveEntries();saveShifts();saveWorkplaces();renderWorkplace();renderAnalytics();renderCalendar();alert('Резервная копия восстановлена.');}catch(err){alert('Не удалось восстановить копию: '+err.message);}e.target.value='';};

if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js'));

const featureDefaults={extra:true,cash:false,overtime:false,bonus:true};
function loadPreferences(){
 const prefs=JSON.parse(localStorage.getItem('shiftly_preferences')||'{}');
 ['Extra','Cash','Overtime','Bonus'].forEach(k=>{const el=document.querySelector('#feature'+k);if(el)el.checked=prefs[k.toLowerCase()]??featureDefaults[k.toLowerCase()];});
 const profile=JSON.parse(localStorage.getItem('shiftly_profile')||'{}');document.querySelector('#profileName').value=profile.name||'';document.querySelector('#profileEmail').value=profile.email||'';
 const rem=JSON.parse(localStorage.getItem('shiftly_reminders')||'{}');document.querySelector('#remindersEnabled').checked=!!rem.enabled;document.querySelector('#reminderOpen').value=rem.open||'09:45';document.querySelector('#reminderClose').value=rem.close||'20:15';document.querySelector('#reminderSales').value=rem.sales||'20:30';
}
function savePreferences(){
 const prefs={};['Extra','Cash','Overtime','Bonus'].forEach(k=>{const el=document.querySelector('#feature'+k);if(el)prefs[k.toLowerCase()]=el.checked;});localStorage.setItem('shiftly_preferences',JSON.stringify(prefs));
 localStorage.setItem('shiftly_profile',JSON.stringify({name:document.querySelector('#profileName').value,email:document.querySelector('#profileEmail').value}));
 localStorage.setItem('shiftly_reminders',JSON.stringify({enabled:document.querySelector('#remindersEnabled').checked,open:document.querySelector('#reminderOpen').value,close:document.querySelector('#reminderClose').value,sales:document.querySelector('#reminderSales').value}));scheduleCloudSync();
}
['featureExtra','featureCash','featureOvertime','featureBonus','profileName','profileEmail','remindersEnabled','reminderOpen','reminderClose','reminderSales'].forEach(id=>{const el=document.getElementById(id);if(el)el.addEventListener('change',savePreferences);});
loadPreferences();

// Supabase: авторизация и синхронизация личных данных.
const SUPABASE_URL = 'https://fgkogwokugrvqhaplinz.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_C6veTl4OGbtx0199HJir2Q_8NAFjo3F';
let supabaseClient = null;
let cloudUser = null;
let cloudSyncTimer = null;
let cloudSyncBusy = false;
let cloudSyncAgain = false;

function setSyncStatus(message,type=''){
  const el=document.querySelector('#syncStatus'); if(!el)return;
  el.textContent=message;
  el.classList.toggle('error',type==='error');
  el.classList.toggle('success',type==='success');
}
function collectShiftlyData(){
  return {version:1,entries,shifts,workplaces,activeWorkplaceId,salesCategories,
    theme:localStorage.getItem('shiftly_theme')||'lavender',
    preferences:JSON.parse(localStorage.getItem('shiftly_preferences')||'{}'),
    profile:JSON.parse(localStorage.getItem('shiftly_profile')||'{}'),
    reminders:JSON.parse(localStorage.getItem('shiftly_reminders')||'{}')};
}
function applyShiftlyData(data){
  if(!data||typeof data!=='object')return;
  entries=Array.isArray(data.entries)?data.entries:[];
  shifts=Array.isArray(data.shifts)?data.shifts:[];
  workplaces=Array.isArray(data.workplaces)?data.workplaces:[];
  activeWorkplaceId=data.activeWorkplaceId||workplaces.find(w=>!w.archived)?.id||'';
  salesCategories=data.salesCategories&&typeof data.salesCategories==='object'?data.salesCategories:{};
  localStorage.setItem('shiftly_entries',JSON.stringify(entries));
  localStorage.setItem('shiftly_shifts',JSON.stringify(shifts));
  localStorage.setItem('shiftly_workplaces',JSON.stringify(workplaces));
  localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);
  localStorage.setItem('shiftly_categories',JSON.stringify(salesCategories));
  localStorage.setItem('shiftly_preferences',JSON.stringify(data.preferences||{}));
  localStorage.setItem('shiftly_profile',JSON.stringify(data.profile||{}));
  localStorage.setItem('shiftly_reminders',JSON.stringify(data.reminders||{}));
  localStorage.setItem('shiftly_theme',data.theme||'lavender');
  loadPreferences();
  const theme=document.querySelector('#themeSelect');
  if(theme){theme.value=data.theme||'lavender';theme.dispatchEvent(new Event('change'));}
  renderWorkplace(); renderWorkplaceTiles(); renderCalendar(); renderAnalytics();
}
function scheduleCloudSync(){
  if(!cloudUser||!supabaseClient)return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer=setTimeout(()=>syncToCloud(),900);
}
async function syncToCloud(){
  if(!cloudUser||!supabaseClient)return;
  if(cloudSyncBusy){cloudSyncAgain=true;return;}
  cloudSyncBusy=true; setSyncStatus('Сохраняем изменения…');
  try{
    const {error}=await supabaseClient.from('shiftly_user_data').upsert({
      user_id:cloudUser.id,payload:collectShiftlyData(),updated_at:new Date().toISOString()
    },{onConflict:'user_id'});
    if(error)throw error;
    setSyncStatus('Синхронизация включена · данные сохранены','success');
  }catch(error){
    console.error('Shiftly cloud sync error:',error);
    setSyncStatus('Не удалось синхронизировать: '+(error.message||'ошибка доступа к базе'),'error');
  }finally{
    cloudSyncBusy=false;
    if(cloudSyncAgain){cloudSyncAgain=false;scheduleCloudSync();}
  }
}
async function loadCloudData(){
  setSyncStatus('Загружаем данные аккаунта…');
  const {data,error}=await supabaseClient.from('shiftly_user_data').select('payload')
    .eq('user_id',cloudUser.id).maybeSingle();
  if(error)throw error;
  if(data&&data.payload&&typeof data.payload==='object'){
    applyShiftlyData(data.payload);
    setSyncStatus('Данные аккаунта загружены и синхронизированы','success');
  }else await syncToCloud();
}
function setAccountControls(loggedIn,email=''){
  document.querySelector('#accountEmail').value=email||'';
  document.querySelector('#accountEmail').disabled=loggedIn;
  document.querySelector('#accountPassword').hidden=loggedIn;
  document.querySelector('#accountSignIn').hidden=loggedIn;
  document.querySelector('#accountSignUp').hidden=loggedIn;
  document.querySelector('#accountSignOut').hidden=!loggedIn;
  document.querySelector('#accountHint').textContent=loggedIn
    ?'Аккаунт подключён. Изменения автоматически сохраняются и доступны на других устройствах после входа в этот аккаунт.'
    :'После подключения один аккаунт будет работать на ноутбуке и нескольких телефонах. Данные разных аккаунтов изолированы.';
}
async function handleAccountAction(action){
  const email=document.querySelector('#accountEmail').value.trim();
  const password=document.querySelector('#accountPassword').value;
  if(!email||!password){setSyncStatus('Введи электронную почту и пароль.','error');return;}
  if(password.length<6){setSyncStatus('Пароль должен содержать не менее 6 символов.','error');return;}
  const buttons=['accountSignIn','accountSignUp','accountSignOut'].map(id=>document.getElementById(id));
  buttons.forEach(b=>b.disabled=true);
  try{
    if(action==='signup'){
      const {data,error}=await supabaseClient.auth.signUp({email,password});
      if(error)throw error;
      if(data.session&&data.user){
        cloudUser=data.user; setAccountControls(true,email); await loadCloudData();
      }else setSyncStatus('Аккаунт создан. Проверь почту и подтверди адрес, затем вернись сюда и нажми «Войти».','success');
    }else{
      const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
      if(error)throw error;
      cloudUser=data.user; setAccountControls(true,email); await loadCloudData();
    }
  }catch(error){
    console.error('Shiftly account error:',error);
    setSyncStatus(error.message||'Не удалось выполнить действие. Проверь подключение и настройки Supabase.','error');
  }finally{buttons.forEach(b=>b.disabled=false);}
}
async function initSupabaseAccount(){
  if(!window.supabase?.createClient){setSyncStatus('Не удалось загрузить библиотеку Supabase. Проверь интернет.','error');return;}
  supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
  document.querySelector('#accountSignIn').addEventListener('click',()=>handleAccountAction('signin'));
  document.querySelector('#accountSignUp').addEventListener('click',()=>handleAccountAction('signup'));
  document.querySelector('#accountSignOut').addEventListener('click',async()=>{
    try{
      const {error}=await supabaseClient.auth.signOut(); if(error)throw error;
      cloudUser=null;setAccountControls(false,'');
      setSyncStatus('Вы вышли из аккаунта. Локальные данные на этом устройстве сохранены.');
    }catch(error){setSyncStatus(error.message||'Не удалось выйти из аккаунта.','error');}
  });
  const {data,error}=await supabaseClient.auth.getSession();
  if(error){setSyncStatus(error.message,'error');return;}
  if(data.session?.user){
    cloudUser=data.session.user;setAccountControls(true,cloudUser.email);
    try{await loadCloudData();}catch(err){setSyncStatus(err.message||'Не удалось загрузить данные аккаунта.','error');}
  }else{setAccountControls(false,'');setSyncStatus('Синхронизация пока не настроена');}
  supabaseClient.auth.onAuthStateChange((_event,session)=>{
    if(session?.user&&(!cloudUser||cloudUser.id!==session.user.id)){
      cloudUser=session.user;setAccountControls(true,cloudUser.email);
      loadCloudData().catch(err=>setSyncStatus(err.message||'Не удалось загрузить данные.','error'));
    }else if(!session){cloudUser=null;setAccountControls(false,'');}
  });
}
initSupabaseAccount();

