// Критические элементы управления подключаются первыми, чтобы ошибка в другом модуле не отключала навигацию и калькулятор.
document.addEventListener('click',e=>{
  const cashClose=e.target.closest('#closeCashCalc');if(cashClose){e.preventDefault();document.querySelector('#cashCalcDialog')?.close();return;}
  const tab=e.target.closest('.bottom-nav [data-tab]');
  if(tab){e.preventDefault();const id=tab.dataset.tab;document.querySelectorAll('.screen').forEach(el=>el.classList.toggle('active-screen',el.id===id));document.querySelectorAll('.bottom-nav [data-tab]').forEach(b=>b.classList.toggle('active',b===tab));if(id==='calendarScreen'&&typeof renderCalendar==='function')renderCalendar();if(id==='analyticsScreen'&&typeof renderAnalytics==='function')renderAnalytics();return;}
  const cash=e.target.closest('#openCashCalc');
  if(cash){e.preventDefault();const dlg=document.querySelector('#cashCalcDialog');if(dlg&&typeof dlg.showModal==='function'){if(typeof updateCashCalc==='function')updateCashCalc();if(!dlg.open)dlg.showModal();}}
},true);

const dialog=document.querySelector('#entryDialog');
const title=document.querySelector('#dialogTitle');
const eyebrow=document.querySelector('#dialogEyebrow');
const amount=document.querySelector('#amount');
const comment=document.querySelector('#comment');
const workplaceDialog=document.querySelector('#workplaceDialog');
const workplaceForm=document.querySelector('#workplaceForm');
let kind='sale', category='Смартфоны', payment='Карта';
function readStore(key,fallback){try{const value=JSON.parse(localStorage.getItem(key)||'');return value??fallback;}catch(err){console.warn('Shiftly: повреждённые данные',key,err);return fallback;}}
let entries=(Array.isArray(readStore('shiftly_entries',[]))?readStore('shiftly_entries',[]):[]).filter(x=>x&&typeof x==='object').map(x=>({...x,date:localDateKey(x.date)})).filter(x=>x.date);
let shifts=(Array.isArray(readStore('shiftly_shifts',[]))?readStore('shiftly_shifts',[]):[]).filter(x=>x&&typeof x==='object').map(x=>({...x,date:localDateKey(x.date)})).filter(x=>x.date);
let salesCategories=readStore('shiftly_categories',{});if(!salesCategories||typeof salesCategories!=='object'||Array.isArray(salesCategories))salesCategories={};
function saveCategories(){localStorage.setItem('shiftly_categories',JSON.stringify(salesCategories));window.ShiftlyCloud?.scheduleSync();}
function workplaceCategories(){const w=activeWorkplace();return salesCategories[w?.id||'']||[];}
function saveWorkplaceCategories(items){const w=activeWorkplace();if(!w)return;salesCategories[w.id]=items;saveCategories();renderSalesTiles();}
function saveShifts(){localStorage.setItem('shiftly_shifts',JSON.stringify(shifts));window.ShiftlyCloud?.scheduleSync();}
let workplaces=(Array.isArray(readStore('shiftly_workplaces',[]))?readStore('shiftly_workplaces',[]):[]).filter(w=>w&&typeof w==='object'&&w.id);
const savedWorkplaceId=localStorage.getItem('shiftly_active_workplace')||'';
const availableWorkplaces=workplaces.filter(w=>!w.archived);
let activeWorkplaceId=availableWorkplaces.some(w=>w.id===savedWorkplaceId)?savedWorkplaceId:(availableWorkplaces[0]?.id||'');
if(activeWorkplaceId) localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);
else localStorage.removeItem('shiftly_active_workplace');
// Миграция старых записей: дополняем отсутствующие поля, не теряя суммы и даты.
(function migrateStoredData(){
 const fallbackWork=workplaces.find(w=>w.id===activeWorkplaceId&&!w.archived)||workplaces.find(w=>!w.archived);
 const activeIds=new Set(workplaces.map(w=>w.id));
 const normalizeWorkId=id=>{
  if(id && activeIds.has(id)) return id;
  if(!id) return fallbackWork?.id||'';
  // Если осталась только одна работа, можно безопасно привязать старые бесхозные записи к ней.
  return workplaces.filter(w=>!w.archived).length===1 ? workplaces.find(w=>!w.archived).id : id;
 };
 entries=entries.map(x=>({...x,workplaceId:normalizeWorkId(x.workplaceId),amount:Number(x.amount)||0,accrued:Number(x.accrued)||0}));
 shifts=shifts.map(x=>{
  const start=x.start||'10:00',end=x.end||'20:00';
  const [sh,sm]=start.split(':').map(Number),[eh,em]=end.split(':').map(Number);
  let minutes=(eh*60+em)-(sh*60+sm);if(minutes<0)minutes+=1440;
  const breakMinutes=Math.max(0,Number(x.breakMinutes??x.breakMin??60)||0);
  const hours=x.hours!==undefined&&x.hours!==null&&Number.isFinite(Number(x.hours))?Number(x.hours):Math.max(0,(minutes-breakMinutes)/60);
  const rate=Number(x.rate)||Number(fallbackWork?.shiftSettings?.rate)||0;
  const payType=x.payType||fallbackWork?.shiftSettings?.payType||'fixed';
  const earnings=x.earnings!==undefined&&x.earnings!==null&&Number.isFinite(Number(x.earnings))?Number(x.earnings):(payType==='fixed'?rate:hours*rate);
  return {...x,date:localDateKey(x.date),start,end,breakMinutes,hours,rate,payType,earnings:Number(earnings)||0,workplaceId:normalizeWorkId(x.workplaceId)};
 }).filter(x=>x.date);
 // Старые записи не удаляем: при конфликте даты пользователь сможет открыть существующую смену и отредактировать её.
 try{localStorage.setItem('shiftly_entries',JSON.stringify(entries));localStorage.setItem('shiftly_shifts',JSON.stringify(shifts));}catch(err){console.warn('Shiftly: не удалось сохранить миграцию',err);}
})();
let editingWorkplaceId=null;
const money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
let pendingShiftDeleteId=null;
const shiftDeleteDialog=document.querySelector('#shiftDeleteDialog');
function requestShiftDelete(id){
 const shift=shifts.find(x=>x.id===id);if(!shift)return;
 const workplace=workplaces.find(x=>x.id===shift.workplaceId);
 const date=new Date(localDateKey(shift.date)+'T12:00:00');
 const dateText=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'}).format(date);
 document.querySelector('#shiftDeleteMessage').textContent=`${dateText}${workplace?` · ${workplace.name}`:''}`;
 pendingShiftDeleteId=id;shiftDeleteDialog.showModal();
}
function performShiftDelete(){
 if(!pendingShiftDeleteId)return;
 const id=pendingShiftDeleteId;pendingShiftDeleteId=null;
 shifts=shifts.filter(x=>x.id!==id);saveShifts();
 if(editingShiftId===id){editingShiftId=null;shiftDialog.close();}
 shiftDeleteDialog.close();renderTotals();renderCalendar();renderCalendarDay();renderAnalytics();
}
document.querySelector('#cancelShiftDelete').onclick=()=>{pendingShiftDeleteId=null;shiftDeleteDialog.close();};
document.querySelector('#confirmShiftDelete').onclick=performShiftDelete;
shiftDeleteDialog.addEventListener('click',e=>{if(e.target===shiftDeleteDialog){pendingShiftDeleteId=null;shiftDeleteDialog.close();}});

function saveWorkplaces(){localStorage.setItem('shiftly_workplaces',JSON.stringify(workplaces));window.ShiftlyCloud?.scheduleSync();if(typeof refreshExportWorkplaces==='function')refreshExportWorkplaces();}
function saveEntries(){localStorage.setItem('shiftly_entries',JSON.stringify(entries));window.ShiftlyCloud?.scheduleSync();}
function activeWorkplace(){return workplaces.find(w=>w.id===activeWorkplaceId&&!w.archived)||workplaces.find(w=>!w.archived)||null;}
function renderWorkplace(){const w=activeWorkplace();const b=document.querySelector('#workplace');if(w){activeWorkplaceId=w.id;localStorage.setItem('shiftly_active_workplace',w.id);b.innerHTML=`${escapeHtml(w.name)} <span>⌄</span>`;b.style.borderLeft=`4px solid ${w.color}`;}else{activeWorkplaceId='';localStorage.removeItem('shiftly_active_workplace');b.textContent='＋ Добавить место работы';b.style.borderLeft='0';}renderTotals();renderSalesTiles();renderSalesHistory();}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderTotals(){const w=activeWorkplace();const today=localDateKey(new Date());const relevant=entries.filter(x=>x.workplaceId===(w?.id||'')&&String(x.date).slice(0,10)===today);const workShifts=shifts.filter(x=>x.workplaceId===(w?.id||'')&&localDateKey(x.date)===today);const shiftSum=workShifts.reduce((s,x)=>s+(Number(x.earnings)||0),0);const sales=relevant.filter(x=>x.kind==='sale').reduce((s,x)=>s+(Number(x.accrued)||0),0)+relevant.filter(x=>x.kind==='bonus').reduce((s,x)=>s+x.amount,0);const extra=relevant.filter(x=>x.kind==='extra').reduce((s,x)=>s+x.amount,0);const main=shiftSum+sales;document.querySelector('#mainTotal').textContent=money(main);document.querySelector('#fullTotal').textContent=money(main+extra);renderTodayShift();if(typeof updateCashCalc==='function')updateCashCalc();} 
function renderTodayShift(){const w=activeWorkplace();const today=localDateKey(new Date());const s=shifts.find(x=>x.workplaceId===(w?.id||'')&&localDateKey(x.date)===today);const card=document.querySelector('#shiftCard');if(!s){card.innerHTML='<div class="empty-state">Смена ещё не добавлена</div>';return;}const hours=Number(s.hours)||0;card.innerHTML=`<div class="shift-details"><div><strong>${s.start||'—'} — ${s.end||'—'}</strong><small>${hours.toLocaleString('ru-RU')} ч · перерыв ${Number(s.breakMinutes)||0} мин</small></div><div class="shift-amount"><strong>${money(Number(s.earnings)||0)}</strong><small>${s.payType==='fixed'?'За смену':'Почасовая'}</small></div></div><button type="button" class="shift-remove" id="removeTodayShift">Удалить смену</button>`;document.querySelector('#removeTodayShift').onclick=()=>requestShiftDelete(s.id);}
function totals(){renderTotals();}
function openEntry(type,cat='',catConfig=null,date=localDateKey(new Date())){editingEntryId=null;kind=type;category=cat;payment='Карта';title.textContent=type==='extra'?'Дополнительный доход':cat;eyebrow.textContent=type==='extra'?'ДОПОЛНИТЕЛЬНЫЙ ДОХОД':'НОВАЯ ПРОДАЖА';amount.value='';comment.value='';document.querySelector('#entryDate').value=date;window.currentCategoryConfig=catConfig;const fixed=type==='sale'&&catConfig?.mode==='fixed';document.querySelector('#normalAmountFields').hidden=fixed;document.querySelector('#fixedSaleFields').hidden=!fixed;amount.required=!fixed||type==='extra';if(fixed){const variants=catConfig.variants||[];document.querySelector('#fixedVariantSelect').innerHTML=variants.map((v,i)=>`<option value="${i}">${money(v.price)} → ${money(v.accrual)} в зарплату</option>`).join('');document.querySelector('#fixedQuantity').value=1;updateFixedPreview();}document.querySelectorAll('[data-payment]').forEach(b=>b.classList.toggle('selected',b.dataset.payment===payment));dialog.showModal();}
function updateFixedPreview(){const cfg=window.currentCategoryConfig;const v=cfg?.variants?.[Number(document.querySelector('#fixedVariantSelect').value)]||cfg?.variants?.[0];const qty=Math.max(1,Number(document.querySelector('#fixedQuantity').value)||1);const el=document.querySelector('#fixedSalePreview');if(!v){el.textContent='Сначала добавь варианты товара в настройках категории.';return;}el.innerHTML=`Сумма продажи: <b>${money(v.price*qty)}</b><br>Начисление в зарплату: <b>${money(v.accrual*qty)}</b>`;}
document.querySelector('#fixedVariantSelect').addEventListener('change',updateFixedPreview);
document.querySelector('#fixedQuantity').addEventListener('input',updateFixedPreview);
function renderSalesTiles(){const box=document.querySelector('#salesTiles');const cats=workplaceCategories();box.innerHTML=cats.length?cats.map(c=>`<button class="tile" data-category-id="${c.id}"><span class="tile-icon">％</span><span class="tile-copy"><b>${escapeHtml(c.name)}</b><small class="category-rate">${c.mode==='fixed'?'Фикс. сумма':`${Number(c.percent)||0}%`}</small></span></button>`).join(''):'<div class="empty-state">Добавь категории продаж в настройках</div>';box.querySelectorAll('[data-category-id]').forEach(b=>b.onclick=()=>{const c=cats.find(x=>x.id===b.dataset.categoryId);if(c)openEntry('sale',c.name,c);});}
document.querySelector('#extraIncome').addEventListener('click',()=>openEntry('extra'));
document.querySelector('#closeEntry').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
document.querySelectorAll('[data-payment]').forEach(b=>b.addEventListener('click',()=>{payment=b.dataset.payment;document.querySelectorAll('[data-payment]').forEach(x=>x.classList.toggle('selected',x===b));}));
document.querySelector('#saveEntry').addEventListener('click',()=>{const value=Number(amount.value);const entryDate=document.querySelector('#entryDate').value;if(!entryDate){alert('Выбери дату операции.');return;}const cfg=kind==='sale'?(window.currentCategoryConfig||workplaceCategories().find(c=>c.name===category)):null;const isFixedSale=kind==='sale'&&cfg?.mode==='fixed';if(!isFixedSale&&(!Number.isFinite(value)||value<1)){alert('Введи сумму продажи.');amount.focus();return;}let gross=value,accrued=0,unitPrice=null,unitAccrual=null,quantity=1;if(isFixedSale){const v=cfg?.variants?.[Number(document.querySelector('#fixedVariantSelect').value)];quantity=Math.max(1,Math.floor(Number(document.querySelector('#fixedQuantity').value)||1));if(!v||!Number.isFinite(Number(v.price))||!Number.isFinite(Number(v.accrual))){alert('Для этой категории не найден корректный вариант товара. Проверь настройки категории.');return;}unitPrice=Number(v.price);unitAccrual=Number(v.accrual);gross=unitPrice*quantity;accrued=unitAccrual*quantity;}else if(kind==='sale'){accrued=Math.round(gross*(Number(cfg?.percent)||0))/100;}const record={id:editingEntryId||crypto.randomUUID?.()||String(Date.now()),kind,category:kind==='extra'?'Дополнительный доход':category,payment,amount:gross,accrued,percent:kind==='sale'?(Number(cfg?.percent)||0):0,mode:cfg?.mode||'percent',unitPrice,unitAccrual,quantity,comment:comment.value,date:document.querySelector('#entryDate').value+'T12:00:00',workplaceId:activeWorkplace()?.id||''};if(editingEntryId){const ix=entries.findIndex(x=>x.id===editingEntryId);if(ix>=0)entries[ix]=record;}else entries.push(record);editingEntryId=null;saveEntries();dialog.close();totals();renderSalesHistory();renderAnalytics();renderCalendarDay();});

function renderSalesHistory(){
 const box=document.querySelector('#salesHistory');if(!box)return;
 const w=activeWorkplace(),today=localDateKey(new Date());
 const list=entries.filter(x=>x.workplaceId===(w?.id||'')&&['sale','extra'].includes(x.kind)&&String(x.date).slice(0,10)===today).sort((a,b)=>new Date(b.date)-new Date(a.date));
 box.innerHTML=list.length?list.map(x=>`<div class="history-row"><div class="history-info"><b>${escapeHtml(x.kind==='extra'?'Дополнительный доход':(x.category||'Продажа'))}</b><small>${x.payment||'—'} · ${new Date(x.date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}${x.comment?' · '+escapeHtml(x.comment):''}</small></div><strong>${money(x.amount)}</strong><div class="history-actions"><button type="button" data-entry-edit="${x.id}">Изм.</button><button type="button" data-entry-delete="${x.id}">×</button></div></div>`).join(''):'<div class="empty-state">За сегодня пока нет операций</div>';
 box.querySelectorAll('[data-entry-edit]').forEach(b=>b.onclick=()=>editEntry(b.dataset.entryEdit));
 box.querySelectorAll('[data-entry-delete]').forEach(b=>b.onclick=()=>{entries=entries.filter(x=>x.id!==b.dataset.entryDelete);saveEntries();renderSalesHistory();renderTotals();renderAnalytics();renderCalendarDay();});
}
function editEntry(id){
 const x=entries.find(e=>e.id===id);if(!x)return;
 const cfg=workplaceCategories().find(c=>c.name===x.category);editingEntryId=id;kind=x.kind;category=x.category;payment=x.payment||'Карта';
 title.textContent=x.kind==='extra'?'Дополнительный доход':x.category;eyebrow.textContent='РЕДАКТИРОВАНИЕ ОПЕРАЦИИ';comment.value=x.comment||'';document.querySelector('#entryDate').value=String(x.date).slice(0,10);window.currentCategoryConfig=cfg;
 const fixed=x.kind==='sale'&&x.mode==='fixed'&&cfg?.mode==='fixed';
 document.querySelector('#normalAmountFields').hidden=fixed;document.querySelector('#fixedSaleFields').hidden=!fixed;amount.required=!fixed;amount.value=fixed?'':x.amount;
 if(fixed){document.querySelector('#fixedVariantSelect').innerHTML=(cfg.variants||[]).map((v,i)=>`<option value="${i}">${money(v.price)} → ${money(v.accrual)}</option>`).join('');const idx=(cfg.variants||[]).findIndex(v=>Number(v.price)===Number(x.unitPrice)&&Number(v.accrual)===Number(x.unitAccrual));document.querySelector('#fixedVariantSelect').value=Math.max(0,idx);document.querySelector('#fixedQuantity').value=x.quantity||1;updateFixedPreview();}
 document.querySelectorAll('[data-payment]').forEach(b=>b.classList.toggle('selected',b.dataset.payment===payment));dialog.showModal();
}

function openWorkplaceEditor(id=null){editingWorkplaceId=id;const w=workplaces.find(x=>x.id===id);document.querySelector('#workplaceDialogTitle').textContent=w?'Настройки места работы':'Добавить место работы';document.querySelector('#workName').value=w?.name||'';document.querySelector('#workColor').value=w?.color||'#806bb0';document.querySelector('#archiveWork').style.display=w?'block':'none';document.querySelector('#deleteWork').style.display=w?'block':'none';workplaceDialog.showModal();}
const workplacePicker=document.querySelector('#workplacePicker');
function renderWorkplaceTiles(){const box=document.querySelector('#workplaceTiles');box.innerHTML=workplaces.filter(w=>!w.archived).map(w=>`<div class="workplace-card"><button class="workplace-tile ${w.id===activeWorkplaceId?'selected':''}" data-work-id="${w.id}"><span class="swatch" style="background:${w.color}"></span><b>${escapeHtml(w.name)}</b>${w.id===activeWorkplaceId?'<small>Выбрано</small>':''}</button><button type="button" class="edit-workplace" data-edit-work="${w.id}">Изменить</button></div>`).join('');box.querySelectorAll('[data-work-id]').forEach(b=>b.onclick=()=>{
  const chosen=workplaces.find(w=>w.id===b.dataset.workId&&!w.archived);if(!chosen)return;
  activeWorkplaceId=chosen.id;localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);window.ShiftlyCloud?.scheduleSync();
  workplacePicker.close();renderWorkplace();renderCalendar();renderAnalytics();
 });box.querySelectorAll('[data-edit-work]').forEach(b=>b.onclick=()=>{const id=b.dataset.editWork;workplacePicker.close();openWorkplaceEditor(id);});}
document.querySelector('#workplace').addEventListener('click',()=>{renderWorkplaceTiles();workplacePicker.showModal();});
document.querySelector('#closeWorkplacePicker').onclick=()=>workplacePicker.close();
document.querySelector('#addWorkplaceTile').onclick=()=>{workplacePicker.close();openWorkplaceEditor();};
// Кнопка manageWorkplaces удалена из интерфейса; не обращаемся к отсутствующему элементу.
workplaceForm.addEventListener('submit',e=>{if(e.submitter?.value!=='save')return;e.preventDefault();const name=document.querySelector('#workName').value.trim();if(!name)return;const color=document.querySelector('#workColor').value;if(editingWorkplaceId){const w=workplaces.find(x=>x.id===editingWorkplaceId);w.name=name;w.color=color;}else{const w={id:crypto.randomUUID?.()||String(Date.now()),name,color,archived:false};workplaces.push(w);activeWorkplaceId=w.id;localStorage.setItem('shiftly_active_workplace',w.id);}saveWorkplaces();localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);workplaceDialog.close();renderWorkplace();renderWorkplaceTiles();renderCalendar();renderAnalytics();});
document.querySelector('#archiveWork').onclick=()=>{const w=workplaces.find(x=>x.id===editingWorkplaceId);if(!w)return;if(confirm(`Архивировать «${w.name}»? История сохранится.`)){w.archived=true;if(activeWorkplaceId===w.id)activeWorkplaceId=workplaces.find(x=>!x.archived)?.id||'';saveWorkplaces();if(activeWorkplaceId)localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);else localStorage.removeItem('shiftly_active_workplace');workplaceDialog.close();renderWorkplace();renderWorkplaceTiles();renderCalendar();renderAnalytics();}};
document.querySelector('#deleteWork').onclick=()=>{const w=workplaces.find(x=>x.id===editingWorkplaceId);if(!w)return;if(confirm(`Удалить «${w.name}» вместе со всеми его сменами и операциями? Это действие нельзя отменить.`)){entries=entries.filter(x=>x.workplaceId!==w.id);shifts=shifts.filter(x=>x.workplaceId!==w.id);workplaces=workplaces.filter(x=>x.id!==w.id);if(activeWorkplaceId===w.id)activeWorkplaceId=workplaces.find(x=>!x.archived)?.id||'';saveEntries();saveShifts();saveWorkplaces();if(activeWorkplaceId)localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);else localStorage.removeItem('shiftly_active_workplace');workplaceDialog.close();renderWorkplace();renderWorkplaceTiles();renderCalendar();renderAnalytics();}};
document.querySelector('#todayDate').textContent=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'}).format(new Date());
document.querySelector('#period').textContent='Сегодня';
const shiftDialog=document.querySelector('#shiftDialog');let shiftPayType='fixed';
document.querySelector('#addShift').onclick=()=>addShiftFromDefaults(localDateKey(new Date()));
document.querySelector('#closeShift').onclick=()=>{editingShiftId=null;shiftDialog.close();};
document.querySelector('#deleteShift').onclick=()=>{if(editingShiftId)requestShiftDelete(editingShiftId);};
document.querySelectorAll('[data-shift-pay]').forEach(b=>b.onclick=()=>{shiftPayType=b.dataset.shiftPay;document.querySelectorAll('[data-shift-pay]').forEach(x=>x.classList.toggle('selected',x===b));});
document.querySelector('#shiftForm').addEventListener('submit',e=>{
 if(e.submitter?.value!=='save')return;e.preventDefault();
 const date=document.querySelector('#shiftDate').value,start=document.querySelector('#shiftStart').value,end=document.querySelector('#shiftEnd').value;
 const breakMinutes=Math.max(0,Number(document.querySelector('#shiftBreak').value)||0),rate=Number(document.querySelector('#shiftRate').value),w=activeWorkplace();
 if(!w){alert('Сначала добавь место работы в настройках.');return;}
 if(!date||!start||!end||!Number.isFinite(rate)||rate<=0){alert('Укажи дату, время и ставку или оплату за смену.');return;}
 const duplicate=shifts.find(s=>s.id!==editingShiftId&&s.workplaceId===w.id&&localDateKey(s.date)===date);
 if(duplicate){alert('На эту дату уже есть смена. Открой её в календаре, чтобы изменить.');return;}
 const [sh,sm]=start.split(':').map(Number),[eh,em]=end.split(':').map(Number);let minutes=(eh*60+em)-(sh*60+sm);if(minutes<0)minutes+=1440;
 const hours=Math.max(0,(minutes-breakMinutes)/60),earnings=shiftPayType==='fixed'?rate:Math.round(hours*rate*100)/100;
 const row={id:editingShiftId||crypto.randomUUID?.()||String(Date.now()),date,start,end,breakMinutes,hours,earnings,payType:shiftPayType,rate,workplaceId:w.id};
 if(editingShiftId){const ix=shifts.findIndex(s=>s.id===editingShiftId);if(ix>=0)shifts[ix]=row;else shifts.push(row);}else shifts.push(row);
 editingShiftId=null;selectedCalendarDate=date;calendarCursor=new Date(date+'T12:00:00');calendarCursor.setDate(1);saveShifts();shiftDialog.close();renderTotals();renderCalendar();renderCalendarDay();renderAnalytics();
});

// Первый рендер выполняется после объявления всех экранов и обработчиков.

// Нижняя навигация между полноценными экранами
const screenIds=['homeScreen','calendarScreen','analyticsScreen','settingsScreen'];
function showScreen(id){
  screenIds.forEach(s=>{const el=document.getElementById(s);if(el)el.classList.toggle('active-screen',s===id);});
  document.querySelectorAll('.bottom-nav [data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));
  if(id==='calendarScreen')renderCalendar();
  if(id==='analyticsScreen')renderAnalytics();
}
document.querySelectorAll('.bottom-nav [data-tab]').forEach(b=>b.type='button');

// Календарь
let calendarCursor=new Date();calendarCursor.setDate(1);
let selectedCalendarDate=localDateKey(new Date());
function renderCalendar(){
  const y=calendarCursor.getFullYear(),m=calendarCursor.getMonth();
  const monthLabel=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(calendarCursor);
  document.querySelector('#calendarMonth').textContent=monthLabel.charAt(0).toUpperCase()+monthLabel.slice(1);
  const first=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();
  const grid=document.querySelector('#calendarGrid');grid.innerHTML='';
  for(let i=0;i<first;i++){const blank=document.createElement('span');blank.setAttribute('aria-hidden','true');grid.append(blank);}
  const workplaceMap=new Map(workplaces.map(w=>[w.id,w]));
  for(let d=1;d<=days;d++){
    const date=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayShifts=shifts.filter(s=>localDateKey(s.date)===date);
    const btn=document.createElement('button');btn.type='button';btn.className='calendar-day'+(date===selectedCalendarDate?' selected':'')+(date===localDateKey(new Date())?' today':'');
    btn.textContent=d;
    if(dayShifts.length){btn.classList.add('has-shift');const dots=document.createElement('span');dots.className='calendar-day-dots';dayShifts.slice(0,4).forEach(sh=>{const dot=document.createElement('i');dot.style.background=workplaceMap.get(sh.workplaceId)?.color||'var(--accent)';dots.append(dot);});btn.append(dots);btn.title=dayShifts.map(sh=>workplaceMap.get(sh.workplaceId)?.name||'Место работы').join(', ');}
    btn.onclick=()=>{selectedCalendarDate=date;renderCalendar();renderCalendarDay();};grid.append(btn);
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
  const workplaceMap=new Map(workplaces.map(w=>[w.id,w]));
  const dayShifts=shifts.filter(s=>localDateKey(s.date)===selectedCalendarDate).sort((a,b)=>(a.start||'').localeCompare(b.start||''));
  const dayEntries=entries.filter(x=>localDateKey(x.date)===selectedCalendarDate&&['sale','extra','bonus'].includes(x.kind));
  const shiftTotal=dayShifts.reduce((a,x)=>a+(Number(x.earnings)||0),0);
  const salesAccrued=dayEntries.filter(x=>x.kind==='sale').reduce((a,x)=>a+(Number(x.accrued)||0),0);
  const bonuses=dayEntries.filter(x=>x.kind==='bonus').reduce((a,x)=>a+(Number(x.amount)||0),0);
  const extra=dayEntries.filter(x=>x.kind==='extra').reduce((a,x)=>a+(Number(x.amount)||0),0);
  const main=shiftTotal+salesAccrued+bonuses,full=main+extra;
  const shiftHtml=dayShifts.length?dayShifts.map(s=>{const w=workplaceMap.get(s.workplaceId);const color=w?.color||'var(--accent)';return `<button type="button" class="shift-details shift-edit-row" data-edit-shift="${escapeHtml(s.id)}"><div><strong><i class="workplace-color-dot" style="background:${escapeHtml(color)}"></i>${escapeHtml(w?.name||'Место работы')}</strong><small>${escapeHtml(s.start||'—')} — ${escapeHtml(s.end||'—')} · ${Number(s.hours)||0} ч · перерыв ${Number(s.breakMinutes)||0} мин</small></div><div class="shift-amount"><strong>${money(Number(s.earnings)||0)}</strong><small>${s.payType==='fixed'?'За смену':'Почасовая'}</small></div></button>`;}).join('<hr style="border:0;border-top:1px solid #f0edf3;margin:12px 0">'):'<div class="empty-state">На эту дату смен нет</div>';
  const entriesHtml=dayEntries.length?`<div class="day-operations"><b>Продажи и поступления</b>${dayEntries.map(x=>{const w=workplaceMap.get(x.workplaceId);const label=x.kind==='extra'?'Дополнительный доход':x.kind==='bonus'?'Премия':(x.category||'Продажа');const detail=x.kind==='sale'?`Продажа ${money(x.amount)} · начисление ${money(x.accrued||0)}`:`${x.payment||'—'}${x.comment?' · '+escapeHtml(x.comment):''}`;const amountText=x.kind==='sale'?`+${money(x.accrued||0)} в зарплату`:money(x.amount);return `<div class="day-operation-row"><div><b>${escapeHtml(label)}</b><small>${escapeHtml(w?.name||'Место работы')} · ${detail}</small></div><strong>${amountText}</strong><div class="history-actions"><button type="button" data-day-edit-entry="${escapeHtml(x.id)}">Изм.</button><button type="button" data-day-delete-entry="${escapeHtml(x.id)}">×</button></div></div>`;}).join('')}</div>`:'<div class="empty-state">Продаж и других операций за эту дату нет</div>';
  const box=document.querySelector('#calendarDayDetail');
  const active=activeWorkplace();
  const activeShift=dayShifts.find(s=>s.workplaceId===(active?.id||''));
  const deleteButton=document.querySelector('#calendarDeleteShift');
  if(deleteButton){deleteButton.hidden=!activeShift;deleteButton.title=activeShift?`Удалить смену: ${active.name}`:'Нет смены в выбранном месте работы';}
  box.innerHTML=`<div class="day-summary"><div><small>Основной заработок · все места</small><strong>${money(main)}</strong></div><div><small>Полный доход · все места</small><strong>${money(full)}</strong></div><p>Смены: ${money(shiftTotal)} · Начисления с продаж и премии: ${money(salesAccrued+bonuses)} · Доп. доход: ${money(extra)}</p></div><div class="day-detail-section"><b>Смены по всем местам работы</b>${shiftHtml}</div>${entriesHtml}<div class="calendar-entry-actions"><b>Добавить операцию за эту дату</b><small class="muted">Новые операции будут добавлены в выбранное место: ${escapeHtml(active?.name||'не выбрано')}.</small><div class="calendar-sale-buttons">${workplaceCategories().map(c=>`<button type="button" data-day-category="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>`).join('')}<button type="button" data-day-extra>Доп. доход</button></div></div>`;
  box.querySelectorAll('[data-edit-shift]').forEach(b=>b.onclick=()=>openShiftEditor(shifts.find(s=>s.id===b.dataset.editShift)));
  box.querySelectorAll('[data-day-category]').forEach(b=>{b.onclick=()=>{const c=workplaceCategories().find(x=>x.id===b.dataset.dayCategory);if(c)openEntry('sale',c.name,c,selectedCalendarDate);};});
  box.querySelector('[data-day-extra]')?.addEventListener('click',()=>openEntry('extra','','',selectedCalendarDate));
  box.querySelectorAll('[data-day-edit-entry]').forEach(b=>b.onclick=()=>editEntry(b.dataset.dayEditEntry));
  box.querySelectorAll('[data-day-delete-entry]').forEach(b=>b.onclick=()=>{entries=entries.filter(x=>x.id!==b.dataset.dayDeleteEntry);saveEntries();renderCalendarDay();renderSalesHistory();renderTotals();renderAnalytics();});
}
document.querySelector('#calPrev').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);selectedCalendarDate=dateInputValue(new Date(calendarCursor.getFullYear(),calendarCursor.getMonth(),Math.min(new Date(selectedCalendarDate+'T12:00:00').getDate(),new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()+1,0).getDate())));renderCalendar();};
document.querySelector('#calNext').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);selectedCalendarDate=dateInputValue(new Date(calendarCursor.getFullYear(),calendarCursor.getMonth(),Math.min(new Date(selectedCalendarDate+'T12:00:00').getDate(),new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()+1,0).getDate())));renderCalendar();};
function addShiftFromDefaults(date){
  const w=activeWorkplace(),cfg=w?.shiftSettings||{};
  if(!w){alert('Сначала добавь место работы в настройках.');return;}
  if(shifts.some(s=>s.workplaceId===w.id&&localDateKey(s.date)===date)){const existing=shifts.find(s=>s.workplaceId===w.id&&localDateKey(s.date)===date);selectedCalendarDate=date;calendarCursor=new Date(date+'T12:00:00');calendarCursor.setDate(1);renderCalendar();renderCalendarDay();openShiftEditor(existing);return;}
  if(!cfg.rate||Number(cfg.rate)<=0||!cfg.start||!cfg.end){selectedCalendarDate=date;calendarCursor=new Date(date+'T12:00:00');calendarCursor.setDate(1);renderCalendar();openShiftEditor(null);return;}
  const [sh,sm]=cfg.start.split(':').map(Number),[eh,em]=cfg.end.split(':').map(Number);
  let minutes=(eh*60+em)-(sh*60+sm);if(minutes<0)minutes+=1440;
  const breakMinutes=Math.max(0,Number(cfg.breakMinutes)||0);
  const hours=Math.max(0,(minutes-breakMinutes)/60);
  const payType=cfg.payType||'fixed';
  const earnings=payType==='fixed'?Number(cfg.rate):Math.round(hours*Number(cfg.rate)*100)/100;
  shifts.push({id:crypto.randomUUID?.()||String(Date.now()),date,start:cfg.start,end:cfg.end,breakMinutes,hours,earnings,payType,rate:Number(cfg.rate),workplaceId:w.id});
  saveShifts();renderTotals();renderCalendar();renderCalendarDay();renderAnalytics();
}
document.querySelector('#calendarAdd').onclick=()=>openBulkShiftDialog();
document.querySelector('#calendarAddShift').onclick=()=>addShiftFromDefaults(selectedCalendarDate);
document.querySelector('#calendarDeleteShift').onclick=()=>{const w=activeWorkplace();if(!w)return;const row=shifts.find(x=>x.workplaceId===w.id&&localDateKey(x.date)===selectedCalendarDate);if(row)requestShiftDelete(row.id);};

// Массовое добавление смен за выбранный период и дни недели.
const bulkShiftDialog=document.querySelector('#bulkShiftDialog');
function dateInputValue(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function openBulkShiftDialog(){
  const start=new Date(calendarCursor.getFullYear(),calendarCursor.getMonth(),1);
  const end=new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()+1,0);
  document.querySelector('#bulkStart').value=dateInputValue(start);
  document.querySelector('#bulkEnd').value=dateInputValue(end);
  bulkShiftDialog.showModal();
}
document.querySelector('#closeBulkShift').onclick=()=>bulkShiftDialog.close();
function setBulkMonth(offset){const now=new Date();const start=new Date(now.getFullYear(),now.getMonth()+offset,1);const end=new Date(now.getFullYear(),now.getMonth()+offset+1,0);document.querySelector('#bulkStart').value=dateInputValue(start);document.querySelector('#bulkEnd').value=dateInputValue(end);}
document.querySelector('#bulkThisMonth').onclick=()=>setBulkMonth(0);
document.querySelector('#bulkNextMonth').onclick=()=>setBulkMonth(1);
document.querySelector('#bulkShiftForm').addEventListener('submit',e=>{
  if(e.submitter?.value!=='save')return;
  e.preventDefault();
  const w=activeWorkplace(),cfg=w?.shiftSettings||{};
  if(!w){alert('Сначала добавь место работы в настройках.');return;}
  if(!cfg.rate||Number(cfg.rate)<=0||!cfg.start||!cfg.end){alert('Сначала настрой время и оплату смены в настройках места работы.');return;}
  const from=document.querySelector('#bulkStart').value,to=document.querySelector('#bulkEnd').value;
  if(!from||!to||from>to){alert('Проверь даты периода.');return;}
  const weekdays=[...document.querySelectorAll('#bulkShiftForm .weekday-picks input:checked')].map(x=>Number(x.value));
  if(!weekdays.length){alert('Выбери хотя бы один день недели.');return;}
  const [sh,sm]=cfg.start.split(':').map(Number),[eh,em]=cfg.end.split(':').map(Number);
  let minutes=(eh*60+em)-(sh*60+sm);if(minutes<0)minutes+=1440;
  const breakMinutes=Math.max(0,Number(cfg.breakMinutes)||0),hours=Math.max(0,(minutes-breakMinutes)/60);
  const payType=cfg.payType||'fixed',rate=Number(cfg.rate),earnings=payType==='fixed'?rate:Math.round(hours*rate*100)/100;
  const existing=new Set(shifts.filter(s=>s.workplaceId===w.id).map(s=>localDateKey(s.date)));
  let added=0,skipped=0;
  for(let d=new Date(from+'T12:00:00');dateInputValue(d)<=to;d.setDate(d.getDate()+1)){
    const date=dateInputValue(d);if(!weekdays.includes(d.getDay()))continue;
    if(existing.has(date)){skipped++;continue;}
    shifts.push({id:crypto.randomUUID?.()||`${Date.now()}-${added}`,date,start:cfg.start,end:cfg.end,breakMinutes,hours,earnings,payType,rate,workplaceId:w.id});existing.add(date);added++;
  }
  saveShifts();bulkShiftDialog.close();calendarCursor=new Date(from+'T12:00:00');calendarCursor.setDate(1);selectedCalendarDate=from;renderTotals();renderCalendar();renderAnalytics();
  alert(`Добавлено смен: ${added}.${skipped?` Уже существовало и пропущено: ${skipped}.`:''}`);
});

// Аналитика: показатели ограничены выбранным периодом.
let analyticsPeriod='month';
let analyticsMonthCursor=new Date();analyticsMonthCursor.setDate(1);
function localDateKey(value){
  if(typeof value==='string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0,10);
  const d=new Date(value); if(Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function renderAnalytics(){
  document.querySelectorAll('[data-analytics-period]').forEach(b=>b.classList.toggle('selected',b.dataset.analyticsPeriod===analyticsPeriod));
  const now=new Date();
  const todayKey=localDateKey(now);
  let start=new Date(analyticsMonthCursor.getFullYear(),analyticsMonthCursor.getMonth(),1),end=new Date(analyticsMonthCursor.getFullYear(),analyticsMonthCursor.getMonth()+1,1);
  const monthNav=document.querySelector('#analyticsMonthNav');
  if(monthNav)monthNav.hidden=analyticsPeriod!=='month';
  const monthLabel=document.querySelector('#analyticsMonthLabel');
  if(monthLabel)monthLabel.textContent=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(analyticsMonthCursor);
  if(analyticsPeriod==='year'){start=new Date(now.getFullYear(),0,1);end=new Date(now.getFullYear()+1,0,1);}
  if(analyticsPeriod==='all'){start=new Date(2000,0,1);end=new Date(now.getFullYear()+100,0,1);}
  const startKey=localDateKey(start),endKey=localDateKey(end);
  const inPeriod=date=>{const key=localDateKey(date);return key>=startKey&&key<endKey;};
  const es=entries.filter(x=>inPeriod(x.date));
  const ss=shifts.filter(x=>inPeriod(x.date));
  const pastEntries=es.filter(x=>localDateKey(x.date)<=todayKey);
  const pastShifts=ss.filter(x=>localDateKey(x.date)<=todayKey);
  const futureShifts=ss.filter(x=>localDateKey(x.date)>todayKey);
  const sum=(arr,fn)=>arr.reduce((total,x)=>total+(Number(fn(x))||0),0);
  const salesEntries=pastEntries.filter(x=>x.kind==='sale');
  const sales=sum(salesEntries,x=>x.amount);
  const salesAccrued=sum(salesEntries,x=>x.accrued);
  const shiftSum=sum(pastShifts,x=>x.earnings);
  const bonus=sum(pastEntries.filter(x=>x.kind==='bonus'),x=>x.amount);
  const extra=sum(pastEntries.filter(x=>x.kind==='extra'),x=>x.amount);
  const mainEarned=shiftSum+salesAccrued+bonus;
  const future=sum(futureShifts,x=>x.earnings);
  const salaryForecast=mainEarned+future;
  const totalForecast=salaryForecast+extra;
  const overview=document.querySelector('#analyticsOverview');
  if(overview){
    overview.innerHTML=`
      <article class="analytics-feature-card">
        <div class="eyebrow">ОСНОВНОЙ ЗАРАБОТОК НА ДАННЫЙ МОМЕНТ</div>
        <strong>${money(mainEarned)}</strong>
        <small>Только прошедшие смены, начисления с продаж и премии. Без плюсов и будущих смен.</small>
      </article>
      <div class="analytics-metric-grid">
        <article class="analytics-metric-card"><div class="eyebrow">ПЛЮСЫ УЖЕ ПОЛУЧЕНЫ</div><strong>${money(extra)}</strong><small>Уже на руках или карте</small></article>
        <article class="analytics-metric-card"><div class="eyebrow">БУДУЩИЕ СМЕНЫ</div><strong>${money(future)}</strong><small>${futureShifts.length} запланир. ${futureShifts.length===1?'смена':(futureShifts.length>=2&&futureShifts.length<=4?'смены':'смен')}</small></article>
      </div>
      <article class="analytics-forecast-card">
        <div class="eyebrow">ОЖИДАЕТСЯ ПО ЗАРПЛАТЕ · БЕЗ ПЛЮСОВ</div>
        <strong>${money(salaryForecast)}</strong>
        <small>Основной заработок на данный момент + будущие смены</small>
      </article>
      <article class="analytics-total-forecast-card">
        <div class="eyebrow">ОБЩИЙ ЗАРАБОТОК С УЧЁТОМ ПЛЮСОВ</div>
        <strong>${money(totalForecast)}</strong>
        <small>Основной заработок + уже полученные плюсы + будущие смены</small>
      </article>`;
  }
  document.querySelector('#analyticsShifts').textContent=ss.length;
  document.querySelector('#analyticsSales').textContent=money(sales);
  const cats={};salesEntries.forEach(x=>cats[x.category]=(cats[x.category]||0)+(Number(x.amount)||0));
  const catBox=document.querySelector('#analyticsCategories');
  catBox.innerHTML=Object.keys(cats).length?Object.entries(cats).map(([k,v])=>`<div style="display:flex;justify-content:space-between"><span>${escapeHtml(k)}</span><b>${money(v)}</b></div>`).join(''):'Пока нет операций';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-analytics-period]');if(!b)return;e.preventDefault();analyticsPeriod=b.dataset.analyticsPeriod;renderAnalytics();});
document.querySelector('#analyticsPrevMonth').onclick=()=>{analyticsMonthCursor.setMonth(analyticsMonthCursor.getMonth()-1);renderAnalytics();};
document.querySelector('#analyticsNextMonth').onclick=()=>{analyticsMonthCursor.setMonth(analyticsMonthCursor.getMonth()+1);renderAnalytics();};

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
function setCategoryMode(mode){categoryMode=mode;document.querySelectorAll('[data-category-mode]').forEach(b=>b.classList.toggle('selected',b.dataset.categoryMode===mode));document.querySelector('#percentFields').hidden=mode!=='percent';document.querySelector('#fixedFields').hidden=mode!=='fixed';document.querySelector('#categoryPercent').required=mode==='percent';document.querySelectorAll('#fixedVariants .variant-price, #fixedVariants .variant-accrual').forEach(input=>input.required=mode==='fixed');}
function renderVariantRows(variants=[]){const box=document.querySelector('#fixedVariants');box.innerHTML='';(variants.length?variants:[{price:'',accrual:''}]).forEach(v=>addVariantRow(v));}
function addVariantRow(v={price:'',accrual:''}){const box=document.querySelector('#fixedVariants');const row=document.createElement('div');row.className='variant-row';row.innerHTML=`<div><label>Цена товара, ₽</label><input class="variant-price" type="number" min="1" step="1" placeholder="500" value="${v.price??''}" ${categoryMode==='fixed'?'required':''}></div><div><label>В зарплату, ₽</label><input class="variant-accrual" type="number" min="0" step="1" placeholder="250" value="${v.accrual??''}" ${categoryMode==='fixed'?'required':''}></div><button type="button" class="variant-remove" aria-label="Удалить вариант">×</button>`;row.querySelector('.variant-remove').onclick=()=>row.remove();box.append(row);}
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
// Bright Russian color themes. Keys are kept stable so existing saved preferences remain valid.
const themes={
  lavender:{bg:'#F8F2FF',accent:'#8B35F5',soft:'#EAD8FF',deep:'#6421C3',border:'#D8BFFF'},
  ocean:{bg:'#EFF8FF',accent:'#087FE8',soft:'#D3EBFF',deep:'#0759B8',border:'#B6DCFF'},
  sage:{bg:'#EDFFF6',accent:'#00A86B',soft:'#C9F6DE',deep:'#007D50',border:'#A7EBCB'},
  sand:{bg:'#FFF9E8',accent:'#F0A000',soft:'#FFE9A8',deep:'#A96500',border:'#F5D681'},
  graphite:{bg:'#F2F4FA',accent:'#5965D8',soft:'#DFE4FF',deep:'#3945A8',border:'#C6CEFF'}
};
function applyTheme(themeKey, persist=true){
  const theme=themes[themeKey]||themes.lavender;
  const root=document.documentElement;
  root.style.setProperty('--app-bg',theme.bg);
  root.style.setProperty('--accent',theme.accent);
  root.style.setProperty('--accent-soft',theme.soft);
  root.style.setProperty('--accent-deep',theme.deep);
  root.style.setProperty('--accent-border',theme.border);
  document.body.style.background=theme.bg;
  const metaTheme=document.querySelector('meta[name="theme-color"]');
  if(metaTheme)metaTheme.setAttribute('content',theme.bg);
  if(persist){
    try{localStorage.setItem('shiftly_theme',themeKey);window.ShiftlyCloud?.scheduleSync();}catch(error){console.warn('Не удалось сохранить цветовую тему',error);}
  }
}
const themeSelect=document.querySelector('#themeSelect');
themeSelect.addEventListener('change',()=>applyTheme(themeSelect.value));
let savedTheme='lavender';
try{savedTheme=localStorage.getItem('shiftly_theme')||'lavender';}catch(error){console.warn('Не удалось прочитать цветовую тему',error);}
if(!themes[savedTheme])savedTheme='lavender';
themeSelect.value=savedTheme;
applyTheme(savedTheme,false);
document.querySelector('#backupExport').onclick=()=>{const data={version:2,createdAt:new Date().toISOString(),entries,shifts,workplaces,activeWorkplaceId,salesCategories};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Shiftly-backup.json';a.click();URL.revokeObjectURL(url);};
document.querySelector('#backupImport').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text());if(!Array.isArray(data.entries)||!Array.isArray(data.shifts)||!Array.isArray(data.workplaces))throw new Error('Файл не похож на резервную копию Shiftly');entries=data.entries;shifts=data.shifts;workplaces=data.workplaces;activeWorkplaceId=workplaces.some(w=>w.id===data.activeWorkplaceId&&!w.archived)?data.activeWorkplaceId:(workplaces.find(w=>!w.archived)?.id||'');salesCategories=data.salesCategories||{};saveCategories();saveEntries();saveShifts();saveWorkplaces();if(activeWorkplaceId)localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);else localStorage.removeItem('shiftly_active_workplace');renderWorkplace();renderWorkplaceTiles();renderCalendar();renderAnalytics();alert('Резервная копия восстановлена.');}catch(err){alert('Не удалось восстановить копию: '+err.message);}e.target.value='';};

if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js'));

const profileDialog=document.querySelector('#profileDialog');
function refreshProfileCard(){const profile=readStore('shiftly_profile',{});const name=profile.name?.trim()||'Мой профиль';document.querySelector('#profileDisplayName').textContent=name;document.querySelector('#profileDisplayInfo').textContent='Личный профиль';document.querySelector('#profileAvatar').textContent=name==='Мой профиль'?'S':name.charAt(0).toUpperCase();}
document.querySelector('#openProfile').onclick=()=>profileDialog.showModal();
document.querySelector('#closeProfile').onclick=()=>profileDialog.close();
document.querySelector('#saveProfile').onclick=()=>{savePreferences();refreshProfileCard();profileDialog.close();};
function loadPreferences(){
 const profile=readStore('shiftly_profile',{});document.querySelector('#profileName').value=profile.name||'';

}
function savePreferences(){
 localStorage.setItem('shiftly_profile',JSON.stringify({name:document.querySelector('#profileName').value}));window.ShiftlyCloud?.scheduleSync();

}
['profileName'].forEach(id=>{const el=document.getElementById(id);if(el)el.addEventListener('change',savePreferences);});
loadPreferences();refreshProfileCard();

// Самостоятельный калькулятор кассы: дневные суммы подставляются из операций,
// но каждое поле можно редактировать независимо. Ручные корректировки сохраняются.
const cashCalcDialog=document.querySelector('#cashCalcDialog');
const cashOpeningInput=document.querySelector('#cashOpening');
const cashCardOutput=document.querySelector('#cashCard');
const cashPaidOutput=document.querySelector('#cashPaid');
const cashExtraOutput=document.querySelector('#cashExtra');
let cashActiveKey='';
let cashManualOverrides={};
function cashDaySummary(){
 const w=activeWorkplace();const today=localDateKey(new Date());
 const dayEntries=entries.filter(x=>x&&x.workplaceId===(w?.id||'')&&localDateKey(x.date)===today);
 const sales=dayEntries.filter(x=>x.kind==='sale');
 const paymentKey=x=>String(x.payment||'').trim().toLocaleLowerCase('ru-RU');
 const card=sales.filter(x=>['карта','картой','card'].includes(paymentKey(x))).reduce((sum,x)=>sum+(Number(x.amount)||0),0);
 const paid=sales.filter(x=>['наличные','наличными','cash'].includes(paymentKey(x))).reduce((sum,x)=>sum+(Number(x.amount)||0),0);
 const extra=dayEntries.filter(x=>x.kind==='extra').reduce((sum,x)=>sum+(Number(x.amount)||0),0);
 return {card,paid,extra,today,workplaceName:w?.name||'Место работы не выбрано',workplaceId:w?.id||'none'};
}
function readCashOverrides(key){try{return JSON.parse(localStorage.getItem(key)||'{}')||{};}catch(_){return {};}}
function updateCashResults(){
 const opening=Math.max(0,Number(cashOpeningInput?.value)||0);
 const card=Math.max(0,Number(cashCardOutput?.value)||0);
 const paid=Math.max(0,Number(cashPaidOutput?.value)||0);
 const extra=Math.max(0,Number(cashExtraOutput?.value)||0);
 const toGive=extra-paid;
 const remaining=opening+paid-toGive;
 document.querySelector('#cashToGive').textContent=money(toGive);
 document.querySelector('#cashRemaining').textContent=money(remaining);
}
function updateCashCalc(forceActual=false){
 const summary=cashDaySummary();
 const openingStorageKey=`shiftly_cash_opening:${summary.workplaceId}:${summary.today}`;
 const overrideStorageKey=`shiftly_cash_fields:${summary.workplaceId}:${summary.today}`;
 if(cashActiveKey!==overrideStorageKey){cashActiveKey=overrideStorageKey;cashManualOverrides=readCashOverrides(overrideStorageKey);cashOpeningInput.dataset.cashStorageKey=openingStorageKey;cashOpeningInput.value=localStorage.getItem(openingStorageKey)??'';}
 if(forceActual){cashManualOverrides={};localStorage.removeItem(overrideStorageKey);}
 cashCardOutput.value=Object.prototype.hasOwnProperty.call(cashManualOverrides,'card')?cashManualOverrides.card:summary.card;
 cashPaidOutput.value=Object.prototype.hasOwnProperty.call(cashManualOverrides,'paid')?cashManualOverrides.paid:summary.paid;
 cashExtraOutput.value=Object.prototype.hasOwnProperty.call(cashManualOverrides,'extra')?cashManualOverrides.extra:summary.extra;
 const context=document.querySelector('#cashCalcContext');
 if(context)context.textContent=`${summary.workplaceName} · ${new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'}).format(new Date(summary.today+'T12:00:00'))}. Значения подставлены из операций и доступны для ручной правки.`;
 updateCashResults();
}
if(cashOpeningInput)cashOpeningInput.addEventListener('input',()=>{
 const key=cashOpeningInput.dataset.cashStorageKey;
 if(key){localStorage.setItem(key,String(Math.max(0,Number(cashOpeningInput.value)||0)));window.ShiftlyCloud?.scheduleSync();}
 updateCashResults();
});
[[cashCardOutput,'card'],[cashPaidOutput,'paid'],[cashExtraOutput,'extra']].forEach(([input,key])=>input?.addEventListener('input',()=>{
 cashManualOverrides[key]=Math.max(0,Number(input.value)||0);
 if(cashActiveKey){localStorage.setItem(cashActiveKey,JSON.stringify(cashManualOverrides));window.ShiftlyCloud?.scheduleSync();}
 updateCashResults();
}));
document.querySelector('#cashResetAmounts').addEventListener('click',()=>{updateCashCalc(true);window.ShiftlyCloud?.scheduleSync();});

// Export reports: one consistent filter for PDF and Excel exports.
function exportRange(){
 const mode=document.querySelector('#exportPeriod').value,now=new Date();
 let start=new Date(2000,0,1),end=new Date(now.getFullYear()+100,0,1),label='Всё время';
 if(mode==='month'){start=new Date(now.getFullYear(),now.getMonth(),1);end=new Date(now.getFullYear(),now.getMonth()+1,1);label=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(now);}
 if(mode==='year'){start=new Date(now.getFullYear(),0,1);end=new Date(now.getFullYear()+1,0,1);label=String(now.getFullYear());}
 const a=localDateKey(start),b=localDateKey(end);const workplaceId=document.querySelector('#exportWorkplace').value;
 const workplaceFilter=x=>workplaceId==='all'||x.workplaceId===workplaceId;
 const es=entries.filter(x=>localDateKey(x.date)>=a&&localDateKey(x.date)<b&&workplaceFilter(x));
 const ss=shifts.filter(x=>localDateKey(x.date)>=a&&localDateKey(x.date)<b&&workplaceFilter(x));
 const sales=es.filter(x=>x.kind==='sale');
 const shiftsSum=ss.reduce((a,x)=>a+(Number(x.earnings)||0),0);
 const accrued=sales.reduce((a,x)=>a+(Number(x.accrued)||0),0);
 const bonuses=es.filter(x=>x.kind==='bonus').reduce((a,x)=>a+(Number(x.amount)||0),0);
 const extra=es.filter(x=>x.kind==='extra').reduce((a,x)=>a+(Number(x.amount)||0),0);
 const placeName=workplaceId==='all'?'Все места работы':(workplaces.find(w=>w.id===workplaceId)?.name||'Выбранное место работы');
 return {mode,label,placeName,ss,es,sales,shiftsSum,accrued,bonuses,extra,main:shiftsSum+accrued+bonuses,full:shiftsSum+accrued+bonuses+extra};
}
function refreshExportWorkplaces(){
 const select=document.querySelector('#exportWorkplace');if(!select)return;const current=select.value||'all';
 select.innerHTML='<option value="all">Все места работы</option>'+workplaces.map(w=>`<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)}${w.archived?' · архив':''}</option>`).join('');
 select.value=[...select.options].some(o=>o.value===current)?current:'all';
}
function exportRows(report){
 const workName=id=>workplaces.find(w=>w.id===id)?.name||'Место работы';
 const shiftsRows=report.ss.slice().sort((a,b)=>localDateKey(a.date).localeCompare(localDateKey(b.date))).map(x=>[localDateKey(x.date),workName(x.workplaceId),x.start||'',x.end||'',Number(x.breakMinutes)||0,Number(x.hours)||0,x.payType==='fixed'?'За смену':'Почасовая',Number(x.rate)||0,Number(x.earnings)||0]);
 const entryRows=report.es.slice().sort((a,b)=>localDateKey(a.date).localeCompare(localDateKey(b.date))).map(x=>[localDateKey(x.date),workName(x.workplaceId),x.kind==='sale'?'Продажа':x.kind==='extra'?'Дополнительный доход':x.kind==='bonus'?'Премия':x.kind,x.category||'',x.payment||'',Number(x.amount)||0,Number(x.accrued)||0,x.comment||'']);
 return {shiftsRows,entryRows};
}
function makeReportHtml(r){
 const {shiftsRows,entryRows}=exportRows(r);
 const esc=v=>escapeHtml(String(v??''));
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт Shiftly</title><style>body{font:14px Arial,sans-serif;color:#222;padding:28px}h1{margin:0 0 6px}p{color:#555}h2{margin-top:28px;font-size:17px}table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12px}th,td{border:1px solid #ddd;padding:7px;text-align:left}th{background:#f2eff9}.summary{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:20px 0}.box{border:1px solid #ddd;padding:12px;border-radius:10px}.box b{display:block;font-size:20px;margin-top:5px}.actions{margin:18px 0}.actions button{padding:10px 18px;font-size:14px}@media print{.actions{display:none}body{padding:0}}</style></head><body><div class="actions"><button onclick="window.print()">Печать / Сохранить как PDF</button></div><h1>Shiftly — отчёт</h1><p>${esc(r.label)} · ${esc(r.placeName)} · сформирован ${esc(new Date().toLocaleString('ru-RU'))}</p><div class="summary"><div class="box">Основной заработок<b>${money(r.main)}</b></div><div class="box">Полный доход<b>${money(r.full)}</b></div><div class="box">Продажи (сумма)<b>${money(r.sales.reduce((a,x)=>a+(Number(x.amount)||0),0))}</b></div><div class="box">Дополнительный доход<b>${money(r.extra)}</b></div></div><h2>Смены</h2><table><thead><tr><th>Дата</th><th>Место работы</th><th>Начало</th><th>Конец</th><th>Перерыв, мин</th><th>Часы</th><th>Оплата</th><th>Ставка</th><th>Заработок</th></tr></thead><tbody>${shiftsRows.map(row=>'<tr>'+row.map(v=>`<td>${esc(v)}</td>`).join('')+'</tr>').join('')||'<tr><td colspan="9">Нет смен за выбранный период</td></tr>'}</tbody></table><h2>Продажи и другие операции</h2><table><thead><tr><th>Дата</th><th>Место работы</th><th>Тип</th><th>Категория</th><th>Оплата</th><th>Сумма</th><th>Начисление</th><th>Комментарий</th></tr></thead><tbody>${entryRows.map(row=>'<tr>'+row.map(v=>`<td>${esc(v)}</td>`).join('')+'</tr>').join('')||'<tr><td colspan="8">Нет операций за выбранный период</td></tr>'}</tbody></table></body></html>`;
}
document.querySelector('#exportPdf').addEventListener('click',()=>{
 const w=window.open('','_blank');if(!w){document.querySelector('#exportStatus').textContent='Разреши всплывающие окна для скачивания PDF.';return;}
 const report=exportRange();w.document.open();w.document.write(makeReportHtml(report));w.document.close();document.querySelector('#exportStatus').textContent='В новом окне нажми «Печать / Сохранить как PDF». Укажи «Сохранить как PDF» в списке принтеров.';
});
document.querySelector('#exportExcel').addEventListener('click',()=>{
 const r=exportRange(),{shiftsRows,entryRows}=exportRows(r);
 const summary=[['Показатель','Значение'],['Период',r.label],['Места работы',r.placeName],['Основной заработок',r.main],['Полный доход',r.full],['Заработок за смены',r.shiftsSum],['Начисления с продаж',r.accrued],['Премии',r.bonuses],['Дополнительный доход',r.extra],['Количество смен',r.ss.length]];
 if(window.XLSX?.utils){const wb=XLSX.utils.book_new();const ws1=XLSX.utils.aoa_to_sheet(summary);const ws2=XLSX.utils.aoa_to_sheet([['Дата','Место работы','Начало','Окончание','Перерыв, мин','Часы','Тип оплаты','Ставка, ₽','Заработок, ₽'],...shiftsRows]);const ws3=XLSX.utils.aoa_to_sheet([['Дата','Место работы','Тип','Категория','Оплата','Сумма, ₽','Начисление, ₽','Комментарий'],...entryRows]);XLSX.utils.book_append_sheet(wb,ws1,'Итоги');XLSX.utils.book_append_sheet(wb,ws2,'Смены');XLSX.utils.book_append_sheet(wb,ws3,'Операции');XLSX.writeFile(wb,`Shiftly-${r.mode}-${localDateKey(new Date())}.xlsx`);document.querySelector('#exportStatus').textContent='Excel-файл подготовлен.';}
 else {const csv=[['Дата','Место работы','Тип','Категория','Оплата','Сумма, ₽','Начисление, ₽','Комментарий'],...entryRows].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`Shiftly-${r.mode}-${localDateKey(new Date())}.csv`;a.click();URL.revokeObjectURL(url);document.querySelector('#exportStatus').textContent='Библиотека Excel недоступна — скачан CSV, который открывается в Excel.';}
});
refreshExportWorkplaces();

// Version/update checker. version.json is fetched without cache; SW cache is versioned per release.
const SHIFTLY_APP_VERSION=31;
async function checkForAppUpdate(){
 const status=document.querySelector('#updateStatus'),button=document.querySelector('#applyUpdate');
 try{const response=await fetch('./version.json?check='+Date.now(),{cache:'no-store'});if(!response.ok)throw new Error('Файл версии пока недоступен');const remote=await response.json();const latest=Number(remote.version)||SHIFTLY_APP_VERSION;
  if(latest>SHIFTLY_APP_VERSION){status.textContent=`Доступна новая версия ${remote.label||'v'+latest}.`;button.hidden=false;}
  else{status.textContent=`Установлена актуальная версия v${SHIFTLY_APP_VERSION}.`;button.hidden=true;}
 }catch(error){status.textContent=`Текущая версия v${SHIFTLY_APP_VERSION}. Проверка обновлений пока недоступна.`;}
}
document.querySelector('#checkForUpdates').addEventListener('click',checkForAppUpdate);
document.querySelector('#applyUpdate').addEventListener('click',async()=>{
 const status=document.querySelector('#updateStatus');status.textContent='Загружаю обновление…';
 try{const reg=await navigator.serviceWorker?.getRegistration();if(reg){const changed=new Promise(resolve=>{let done=false;const finish=()=>{if(!done){done=true;resolve();}};navigator.serviceWorker.addEventListener('controllerchange',finish,{once:true});setTimeout(finish,6000);});await reg.update();await changed;}window.location.reload();}
 catch(error){status.textContent='Не удалось обновить приложение. Обнови страницу сочетанием Ctrl + Shift + R.';}
});
window.addEventListener('load',checkForAppUpdate);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkForAppUpdate();});

// Initial paint: month grid and selected-day totals are available on first visit.
// Единственная точка первоначальной отрисовки — после подключения всех обработчиков.
try {
 renderWorkplace();
 renderCalendar();
 renderAnalytics();
 renderTotals();
 refreshExportWorkplaces();
} catch(err) {
 console.error('Shiftly startup render failed:',err);
 const status=document.createElement('div');status.className='empty-state';status.textContent='Не удалось обновить экран. Данные сохранены; перезагрузи приложение.';document.querySelector('#homeScreen')?.prepend(status);
}


// Public data bridge used by optional cloud synchronization. Never exposes credentials.
window.ShiftlyData = {
  snapshot(){
    const keys=['shiftly_workplaces','shiftly_entries','shiftly_shifts','shiftly_categories','shiftly_active_workplace','shiftly_profile','shiftly_theme'];
    const data={};keys.forEach(k=>{try{const raw=localStorage.getItem(k);data[k]=raw===null?null:JSON.parse(raw);}catch(_){data[k]=localStorage.getItem(k);}});
    const cash={},cashFields={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('shiftly_cash_opening:'))cash[k]=localStorage.getItem(k);if(k&&k.startsWith('shiftly_cash_fields:'))cashFields[k]=localStorage.getItem(k);}data.shiftly_cash_openings=cash;data.shiftly_cash_fields=cashFields;return data;
  },
  apply(payload){
    if(!payload||typeof payload!=='object')throw new Error('Облачные данные имеют неверный формат');
    const keys=['shiftly_workplaces','shiftly_entries','shiftly_shifts','shiftly_categories','shiftly_active_workplace','shiftly_profile','shiftly_theme'];
    cashActiveKey='';
    keys.forEach(k=>{if(payload[k]===null||payload[k]===undefined)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(payload[k]));});
    for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith('shiftly_cash_opening:'))localStorage.removeItem(k);}
    Object.entries(payload.shiftly_cash_openings||{}).forEach(([k,v])=>localStorage.setItem(k,String(v)));
    for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith('shiftly_cash_fields:'))localStorage.removeItem(k);}
    Object.entries(payload.shiftly_cash_fields||{}).forEach(([k,v])=>localStorage.setItem(k,String(v)));
    workplaces=Array.isArray(payload.shiftly_workplaces)?payload.shiftly_workplaces:[];
    entries=Array.isArray(payload.shiftly_entries)?payload.shiftly_entries:[];
    shifts=Array.isArray(payload.shiftly_shifts)?payload.shiftly_shifts:[];
    salesCategories=payload.shiftly_categories&&typeof payload.shiftly_categories==='object'?payload.shiftly_categories:{};
    activeWorkplaceId=workplaces.some(w=>w.id===payload.shiftly_active_workplace&&!w.archived)?payload.shiftly_active_workplace:(workplaces.find(w=>!w.archived)?.id||'');
    if(activeWorkplaceId)localStorage.setItem('shiftly_active_workplace',activeWorkplaceId);else localStorage.removeItem('shiftly_active_workplace');
    renderWorkplace();renderWorkplaceTiles();renderCalendar();renderCalendarDay();renderAnalytics();loadPreferences();refreshProfileCard();if(typeof updateCashCalc==='function')updateCashCalc();if(typeof refreshExportWorkplaces==='function')refreshExportWorkplaces();
    const t=payload.shiftly_theme||'lavender';if(themes[t]){themeSelect.value=t;applyTheme(t,false);}
  }
};
