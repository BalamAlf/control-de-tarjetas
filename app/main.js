import {setupBackupUI} from './backup-ui.js';
import {setupFinances} from './household-ui.js';
import {paymentImage} from './share.js';
import {CardCloud} from './cloud.js';
import {supabaseConfig} from './config.js';
import {report,validatePurchase,cents,paymentBreakdown,bankPeriod,validateMonthAdjustment,withMonthAdjustment,sourceMonth} from './finance.js';
const $=s=>document.querySelector(s), money=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(v/100);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data,added=[],mode='local',saving=false,cloudBusy=false,captureId=null,lastCloudRead=0,cloudOwner=null,monthSaving=false,editContext=null,selectedPerson='',activeView='month-view',backupUI=null;const entityKey='control-tarjetas-entities-v1';const bankKey='control-tarjetas-bank-v1';const controlKey='control-tarjetas-controls-v1';const adjustmentKey='control-tarjetas-monthly-v1';const key='control-tarjetas-new-v1';
const cloud=new CardCloud(supabaseConfig);
const financesUI=setupFinances({cloud,getContext:()=>({data,added,mode,owner:cloudOwner,month:$('#month').value}),onCards:()=>showView(activeView)});
const shortcutRequested=new URL(location.href).searchParams.get('nuevo')==='1';let shortcutOpened=false;
const currentMonthParts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit'}).formatToParts(new Date());
$('#month').value=currentMonthParts.find(p=>p.type==='year').value+'-'+currentMonthParts.find(p=>p.type==='month').value;
const isLocal=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
function cardLabel(c){const labels={'TAR-BBVAORO-BBVA-01':'BBVA Oro','TAR-JOY-BANAMEX-02':'Banamex Joy','TAR-Platino-BANREJIO-03':'Banregio Platino','TAR-Mas-BANREJIO-04':'Banregio Más','TAR-Platino-BANORTE-05':'Banorte Platino','TAR-PlatinoAMEX-AMEX-06':'AMEX Platino','TAR-MercadoLibre-MercadoPago-08':'Mercado Pago'};return c.displayName||labels[c.id]||c.name;}
function paymentButton(person,card,label,cls=''){return `<button class="payment-trigger ${cls}" data-person="${esc(person)}" data-card="${esc(card)}" aria-label="Ver detalle de ${esc(name(person,data.people))}${card?' en '+esc(name(card,data.cards)):''}">${esc(label)}</button>`;}
function renderPayment(){
 const person=$('#payment-person').value,card=$('#payment-card').value,month=$('#payment-month').value;if(!person||!month)return;
 const r=paymentBreakdown(data,month,added,person,card),historical=month<data.baseline&&!r.isSnapshot;
 $('#payment-context').textContent=name(person,data.people)+' · '+(card?name(card,data.cards):'Todas las tarjetas');
 $('#payment-total').textContent=historical?'Sin determinar':money(r.total);
 $('#payment-note').textContent=r.isSnapshot?'Recurrentes, MSI y compras confirmadas de noviembre. El mes indica el pago previsto, aunque lo realices entre el 30 y el 8. No registra pagos ni abonos.':historical?'No hay información confirmada para reconstruir este mes anterior al Excel.':r.estimated?`Incluye ${money(r.estimated)} de recurrentes de referencia por confirmar. No acredita un pago recibido.`:'Importes previstos para el mes seleccionado. No acredita un pago recibido.';
 const actions=(p,excluded=false)=>`<div class="month-line-actions"><button type="button" class="month-action secondary" data-month-action="edit" data-id="${esc(p.id)}">Ajustar</button><button type="button" class="month-action secondary" data-month-action="${excluded?'include':'skip'}" data-id="${esc(p.id)}">${excluded?'Volver a incluir':'No aplica este mes'}</button>${p.adjusted||excluded?`<button type="button" class="month-action subtle" data-month-action="reset" data-id="${esc(p.id)}">Restaurar original</button>`:''}</div>`;
 const lineHtml=(p,excluded=false)=>{const type=p.kind==='msi'?'MSI':p.kind==='recurring'?'Recurrente':'Compra o cuota';const seq=p.sequence&&p.terms>1?` · Mensualidad ${p.sequence} de ${p.terms}`:'';const original=p.adjustment?.amountCents??p.baseValue;return `<article class="payment-line ${excluded?'skipped-line':''}"><div><h3>${esc(p.description)}</h3><p>${esc(name(p.card,data.cards))} · ${type}${seq}</p><small>Compra original: ${money(cents(p.amount))}${p.estimate?' · Vigencia por confirmar':''}</small>${excluded?'<span class="adjustment-tag excluded-tag">No aplica este mes</span>':p.adjusted?'<span class="adjustment-tag">Importe ajustado solo este mes</span>':''}${actions(p,excluded)}${managementActions(p)}</div><strong>${excluded?`<s>${original===null?'Sin importe base':money(original)}</s>`:money(p.value)}</strong></article>`;};
 $('#payment-lines').innerHTML=r.lines.map(p=>lineHtml(p)).join('')||'<div class="empty-payment">'+(historical?'No hay un desglose histórico confirmado.':'No hay cargos incluidos para esta selección.')+'</div>';
 $('#payment-skipped-section').hidden=!r.skipped.length;$('#payment-skipped').innerHTML=r.skipped.map(p=>lineHtml(p,true)).join('');
 $('#payment-unassigned').textContent=!historical&&r.unknown.length?`${r.unknown.length} registros conservados de esta selección quedan fuera del plan de recurrentes y MSI; consulta «Por revisar».`:'';
}
function openPayment(person,card=''){$('#payment-feedback').textContent='';$('#payment-person').value=person;$('#payment-card').value=card;$('#payment-month').value=$('#month').value;renderPayment();$('#payment-dialog').showModal();}

function name(id,items){const item=items.find(p=>p.id===id);return item?(items===data.cards?cardLabel(item):item.name):id;}
function table(target,headers,rows){$(target).innerHTML='<thead><tr>'+headers.map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(t=>'<td>'+esc(t)+'</td>').join('')+'</tr>').join('')+'</tbody>';}
function render(){
 if(document.querySelector('#card-movements-dialog')?.open)renderCardMovements();
 if(!data)return;
 const month=$('#month').value;if(!month)return;
 const result=report(data,month,added),historical=month<data.baseline&&!result.isSnapshot;const banks=bankPeriod(data,month,result);const bankByCard=new Map(banks.map(b=>[b.card,b]));const recurringTotal=result.lines.filter(p=>p.kind==='recurring').reduce((s,p)=>s+p.value,0);const newNormalTotal=result.lines.filter(p=>p.kind==='normal').reduce((s,p)=>s+p.value,0);
 $('#total').textContent=historical?'No determinado':money(result.total);
 $('#scheduled-total').textContent=historical?'Sin determinar':money(result.total-recurringTotal);
 $('#recurring-total').textContent=historical?'Sin determinar':money(recurringTotal);
 $('#card-totals').innerHTML=data.cards.map((card,i)=>{const total=[...result.cells].reduce((s,[k,v])=>s+(k.split('|')[1]===card.id?v:0),0);return `<article class="bank-tile" data-color="${i%4}"><div class="bank-heading"><span class="bank-symbol" aria-hidden="true">${esc(cardLabel(card).slice(0,1))}</span><span>${esc(cardLabel(card))}</span></div><strong>${historical?'Sin determinar':money(total)}</strong><span class="tile-caption ${bankByCard.get(card.id)?.status==='pending'?'bank-pending':''}">${bankByCard.get(card.id)?.status==='pending'?'Pendiente al banco':bankByCard.get(card.id)?.status==='paid'?'Pagada al banco':bankByCard.get(card.id)?.status==='review'?'Pago por confirmar':'Previsto este mes'}</span><button type="button" class="secondary" data-card-movements="${esc(card.id)}">Ver movimientos</button>${!historical&&mode==='cloud'?`<button type="button" class="secondary" data-review-cut="${esc(card.id)}">Revisar corte</button>`:''}${!historical?`<button type="button" class="secondary bank-status-button" data-bank-card="${esc(card.id)}" aria-label="${bankByCard.get(card.id)?.status==='paid'?'Dejar pendiente':'Marcar pagada al banco'} ${esc(cardLabel(card))}">${bankByCard.get(card.id)?.status==='paid'?'Dejar pendiente':'Marcar pagada al banco'}</button>`:''}</article>`;}).join('');
 const monthLabel=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 $('#total-label').textContent=(result.isSnapshot?'Cargos del mes · ':'Total previsto · ')+monthLabel; if(result.adjustmentCount)$('#notice').dataset.adjusted='true';else delete $('#notice').dataset.adjusted;
 $('#scheduled-label').textContent='Compras y MSI';
 $('#recurring-label').textContent='Recurrentes';
 $('#scheduled-hint').textContent='Cuotas de este mes';
 $('#recurring-hint').textContent=result.estimated?'Importes de referencia por confirmar':'Importes del mes seleccionado';
 $('#breakdown').textContent=historical?'No hay datos confirmados para reconstruir este mes.':`${money(result.total-recurringTotal)} en MSI${newNormalTotal?' y compras con mes confirmado':''} + ${money(recurringTotal)} en recurrentes`;
 $('#notice').classList.toggle('warning',historical||result.unknown.length>0||result.isSnapshot);
 $('#notice').textContent=result.isSnapshot?'Plan de pago de noviembre: recurrentes, MSI y compras con mes confirmado. Las demás compras originales se conservan fuera del plan. Pagar entre el 30 y el 8 no cambia por sí solo el mes del cargo.':historical?'El Excel corresponde a noviembre de 2026. Para meses anteriores falta el historial comprobado.':`Del Excel original solo se incluyen MSI pendientes y recurrentes. ${result.unknown.length} registros con cuotas sin marca MSI quedan en «Por revisar»; no se borran ni se suman automáticamente.`;
 $('#matrix-caption').textContent=result.isSnapshot?'Importes confirmados de noviembre':'Incluye recurrentes de referencia';
 if(result.adjustmentCount)$('#notice').textContent+=` Hay ${result.adjustmentCount} ajustes exclusivos de este mes; no cambian compras originales ni registran pagos.`;
 const active=data.people.filter(p=>!p.archived||[...data.purchases,...added].some(x=>x.person===p.id));
 let html='<thead><tr><th>Persona</th>'+data.cards.map(c=>'<th>'+esc(cardLabel(c))+'</th>').join('')+'<th>Total persona</th></tr></thead><tbody>';
 for(const p of active){let total=0;html+='<tr><td>'+paymentButton(p.id,'',p.name,'person-link')+'</td>';for(const c of data.cards){const v=result.cells.get(p.id+'|'+c.id)||0;const canOpen=v||result.skipped.some(x=>x.person===p.id&&x.card===c.id)||result.lines.some(x=>x.person===p.id&&x.card===c.id&&x.adjusted);total+=v;html+=`<td class="${v?'':'zero'}">${historical?'Sin determinar':canOpen?paymentButton(p.id,c.id,money(v)):money(v)}</td>`;}html+='<td><b>'+(historical?'Sin determinar':money(total))+'</b></td></tr>';}
 html+='</tbody><tfoot><tr><td>Total tarjeta</td>'+data.cards.map(c=>'<td>'+(historical?'Sin determinar':money(active.reduce((s,p)=>s+(result.cells.get(p.id+'|'+c.id)||0),0)))+'</td>').join('')+'<td>'+(historical?'Sin determinar':money(result.total))+'</td></tr></tfoot>';$('#matrix').innerHTML=html;
 $('#mobile-people').innerHTML=active.map(p=>{const entries=data.cards.map(c=>({id:c.id,name:cardLabel(c),value:result.cells.get(p.id+'|'+c.id)||0})).filter(c=>c.value||result.skipped.some(x=>x.person===p.id&&x.card===c.id)||result.lines.some(x=>x.person===p.id&&x.card===c.id&&x.adjusted));const total=entries.reduce((s,c)=>s+c.value,0);return `<details class="person-card"><summary><span class="avatar">${esc(p.name.slice(0,1))}</span><span class="person-name">${esc(p.name)}<small>${historical?'Histórico incompleto':entries.length+(entries.length===1?' tarjeta en el detalle':' tarjetas en el detalle')}</small></span><b>${historical?'Sin determinar':money(total)}</b><span class="chevron" aria-hidden="true">⌄</span></summary><div class="person-breakdown">${entries.map(c=>`<div>${paymentButton(p.id,c.id,c.name,'mobile-card-link')}<strong>${money(c.value)}</strong></div>`).join('')||'<p>Sin importe proyectado para este mes.</p>'}</div></details>`;}).join('');
 table('#details',['Persona','Tarjeta','Concepto','Tipo','Importe del mes'],result.lines.map(p=>[name(p.person,data.people),name(p.card,data.cards),p.description,p.estimate?'Recurrente por confirmar':p.kind==='msi'?'MSI':p.kind==='recurring'?'Recurrente mensual':'Compra o cuota',money(p.value)]));
 table('#purchases',['Concepto','Persona','Tarjeta','Importe original','Cuotas','Cuotas registradas'],[...data.purchases,...added].map(p=>[p.description,name(p.person,data.people),name(p.card,data.cards),money(cents(p.amount)),p.terms,p.paid??'Sin dato']));
 const purchaseRows=[...data.purchases,...added];
 $('#purchases tbody').innerHTML=purchaseRows.map(p=>{const c=data.purchaseControls?.[p.id];return '<tr>'+[p.description,name(p.person,data.people),name(p.card,data.cards),money(cents(p.amount)),p.terms,p.paid??'Sin dato'].map(v=>'<td>'+esc(v)+'</td>').join('')+'<td>'+(c?.deleted?'<span>En papelera · excluida de todos los meses</span>':c?.endMonth?'<span>Sin cargos desde '+esc(formatMonth(c.endMonth))+'</span>':'Activa')+managementActions(p,true)+'</td></tr>';}).join('');
 $('#purchases thead tr').insertAdjacentHTML('beforeend','<th>Gestionar</th>');
 const unresolved=result.unknown;
 $('#pending-count').textContent=unresolved.length?String(unresolved.length):'';
 table('#pending',['Concepto','Persona','Tarjeta','Importe original','Qué falta'],unresolved.map(p=>[p.description,name(p.person,data.people),name(p.card,data.cards),money(cents(p.amount)),p.reviewReason||'Confirmar tipo o periodo de cobro']));
 if(mode==='cloud')$('#pending thead tr').insertAdjacentHTML('beforeend','<th>Acciones</th>');
 if(mode==='cloud')$('#pending tbody').querySelectorAll('tr').forEach((row,index)=>{
  const purchase=unresolved[index];
  const cell=row.insertCell();
  cell.innerHTML=`${purchase.legacy&&!purchase.msi&&!purchase.recurring&&!purchase.start?`<button type="button" class="secondary" data-manage="assign" data-id="${esc(purchase.id)}">Asignar a un mes</button>`:''}<button type="button" class="subtle" data-manage="delete" data-id="${esc(purchase.id)}">Mover a papelera</button>`;
 });
 $('#month-display').textContent=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z')).replace(' de ',' ');
 renderInlinePeople(result,historical,active);
 financesUI.render();
}
function showView(id){
 if(!data){$('#account-open').click();return;}
 activeView=id;document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==id);
 document.querySelectorAll('[data-view]').forEach(b=>{const current=b.dataset.view===id;b.classList.toggle('selected',current);b.setAttribute('aria-pressed',String(current));});
 const labels={'month-view':['Personas','¿Cuánto le toca a cada quien?','Elige una persona y revisa su mes.'],'cards-view':['Tarjetas','Tus tarjetas, al día.','Revisa el estado de cada tarjeta este mes.'],'purchases-view':['Compras','Tus compras','Compras originales, nuevas y papelera en un solo lugar.'],'pending-view':['Por revisar','Lo que falta confirmar','Revisa estos datos antes de incluirlos en el total.']};
 const text=labels[id];$('#view-name').textContent=text[0];$('#view-heading').textContent=text[1];$('#view-description').textContent=text[2];document.title='Tarjetas y finanzas personales · '+text[0];
}
document.querySelectorAll('[data-view]').forEach(button=>{button.setAttribute('aria-pressed',String(button.classList.contains('selected')));button.onclick=()=>showView(button.dataset.view);});
$('#month').onchange=render;
$('#month').addEventListener('click',()=>{try{$('#month').showPicker?.();}catch{/* Keep the native picker fallback. */}});
for(const [id,step]of [['previous-month',-1],['next-month',1]])$('#'+id).onclick=()=>{const value=$('#month').value;if(!value)return;const [y,m]=value.split('-').map(Number);const next=new Date(Date.UTC(y,m-1+step,1));$('#month').value=next.toISOString().slice(0,7);render();};
$('#new').onclick=()=>{captureId=crypto.randomUUID();$('#error').textContent='';$('#form').elements.start.value=$('#month').value;$('#dialog').showModal();};
$('#close').onclick=()=>$('#dialog').close();
$('#form').elements.kind.onchange=()=>{const f=$('#form').elements;f.terms.value=1;f.terms.disabled=f.kind.value!=='msi';$('#terms-label').hidden=f.kind.value!=='msi';};
$('#form').elements.terms.disabled=true;
$('#terms-label').hidden=true;
$('#form').onsubmit=async e=>{
 e.preventDefault();if(saving||!data)return;const f=e.target.elements;const submit=e.target.querySelector('[type=submit]');saving=true;submit.disabled=true;submit.textContent='Guardando…';$('#error').textContent='';
 try{
  if(data.people.find(p=>p.id===f.person.value)?.archived||data.cards.find(c=>c.id===f.card.value)?.archived)throw Error('La persona o tarjeta está archivada.');
  const terms=f.kind.value==='msi'?Number(f.terms.value):1,amount=Number(f.amount.value),regular=Math.round(cents(amount)/terms);
  const p=validatePurchase({id:captureId||(captureId=crypto.randomUUID()),person:f.person.value,card:f.card.value,description:f.description.value.trim(),amount,terms,paid:0,remaining:terms,installment:regular/100,lastInstallment:(cents(amount)-regular*(terms-1))/100,msi:f.kind.value==='msi',recurring:f.kind.value==='recurring',start:f.start.value,legacy:false});
  if(mode==='cloud'){const saved=await cloud.savePurchase(p);added=[...added.filter(x=>x.id!==saved.id),saved];markCloudReady();}else{const next=[...added,p];localStorage.setItem(key,JSON.stringify(next));added=next;}$('#month').value=p.start;$('#dialog').close();e.target.reset();f.terms.disabled=true;$('#terms-label').hidden=true;render();
 }catch(error){$('#error').textContent=error.message;}finally{saving=false;submit.disabled=false;submit.textContent='Guardar compra';}
};

function fillControls(){
 const oldPerson=$('#payment-person').value,oldCard=$('#payment-card').value;
 $('#source-count').textContent=data.purchases.length+' compras originales conservadas; las de papelera no se suman.';
 $('#payment-person').innerHTML=data.people.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
 $('#payment-card').innerHTML='<option value="">Todas las tarjetas</option>'+data.cards.map(c=>`<option value="${esc(c.id)}">${esc(cardLabel(c))}</option>`).join('');
 for(const [field,items]of [['person',data.people],['card',data.cards]])$('#form').elements[field].innerHTML=items.filter(p=>!p.archived).map(p=>`<option value="${esc(p.id)}">${esc(items===data.cards?cardLabel(p):p.name)}</option>`).join('');
 if(data.people.some(p=>p.id===oldPerson))$('#payment-person').value=oldPerson;if(data.cards.some(c=>c.id===oldCard))$('#payment-card').value=oldCard;
 $('#new').disabled=!data.people.some(p=>!p.archived)||!data.cards.some(c=>!c.archived);$('#export').disabled=false;$('#main-content').hidden=false;render();maybeOpenQuickCapture();
}
function readLocalAdded(book){
 const saved=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(saved))throw Error('No se pudo leer el registro local. No se ha borrado.');
 const filtered=saved.filter(p=>!book.excludedCardIds?.includes(p.card));if(filtered.length!==saved.length)localStorage.setItem(key,JSON.stringify(filtered));return filtered;
}
function accountMessage(text,error=false){$('#account-message').textContent=text;$('#account-message').classList.toggle('error',error);}
function updateAccount(){
 const session=cloud.session();$('#login-form').hidden=!!session;$('#connected-account').hidden=!session;
 $('#account-email').textContent=session?.user?.email||'';$('#account-open').textContent=session?'Mi cuenta':isLocal?'Conectar mi cuenta':'Iniciar sesión';
 $('#import-local').hidden=!session||!isLocal;
 $('#sync-description').textContent=mode==='cloud'?(isLocal?'Tus compras se guardan en tu cuenta. Podrás consultarlas desde otros dispositivos al publicar la aplicación.':'Tus compras se guardan en tu cuenta. Usa este mismo acceso en tus otros dispositivos.'):'La sesión está abierta. Falta preparar o importar las compras para activar la sincronización.';
}
function markCloudReady(){
 mode='cloud';cloudOwner=cloud.session()?.user?.id;lastCloudRead=Date.now();document.body.classList.add('cloud-mode');$('#connection-status').textContent='Cuenta sincronizada';
 $('#storage-note').textContent='Tus compras están guardadas en tu cuenta.';$('#deployment-note').textContent='El mes corresponde al pago previsto. Consultarlo no registra pagos ni transferencias.';
 $('#cloud-banner').hidden=true;updateAccount();
}
function showCloudProblem(error){
 accountMessage(error.message,true);updateAccount();$('#cloud-banner').hidden=false;
 $('#cloud-banner-text').textContent=mode==='cloud'?'No se pudo actualizar desde Supabase. Los datos visibles son la última lectura; las nuevas compras solo se confirman si se guardan en la nube.':'La nube aún no está lista. Esta vista sigue siendo local; las compras nuevas se guardan solo en este navegador.';
 $('#connection-status').textContent=mode==='cloud'?'Sincronización pendiente':'Solo en este navegador';
}
async function loadLocal(){
 if(!isLocal)throw Error('Inicia sesión para cargar tus compras.');
 const response=await fetch('/data/base.json');if(!response.ok)throw Error('No se pudieron cargar las compras locales.');
 data=await response.json();const localMonths=JSON.parse(localStorage.getItem(adjustmentKey)||'{}');if(!localMonths||typeof localMonths!=='object'||Array.isArray(localMonths))throw Error('No se pudieron leer los ajustes locales; se conserva el registro sin borrar.');data={...data,monthAdjustments:localMonths,purchaseControls:JSON.parse(localStorage.getItem(controlKey)||'{}'),bankPayments:JSON.parse(localStorage.getItem(bankKey)||'{}')};data=applyLocalEntities(data);added=readLocalAdded(data);mode='local';document.body.classList.remove('cloud-mode');$('#connection-status').textContent='Vista previa local';$('#storage-note').textContent='Las compras nuevas se guardan en este navegador.';fillControls();
}
async function loadCloud(){
 if(cloudBusy||saving||monthSaving)return false;cloudBusy=true;
 try{
  const book=await cloud.load();
  if(!book){accountMessage(isLocal?'La base está preparada. Pulsa «Subir mis compras a esta cuenta».':'Esta cuenta todavía no tiene compras. La primera importación se realiza desde la versión local en tu computadora.');$('#cloud-banner').hidden=false;$('#cloud-banner-text').textContent='Tu cuenta todavía no tiene compras. Abre Mi cuenta para importar las compras originales.';updateAccount();return false;}
  data={...book,purchases:book.purchases.filter(p=>p.legacy)};added=book.purchases.filter(p=>!p.legacy);markCloudReady();fillControls();return true;
 }finally{cloudBusy=false;}
}
$('#account-open').onclick=()=>{updateAccount();$('#account-dialog').showModal();};
$('#account-close').onclick=()=>$('#account-dialog').close();
$('#cloud-banner-action').onclick=()=>$('#account-open').click();
$('#login-form').onsubmit=async e=>{
 e.preventDefault();const button=$('#login-submit');button.disabled=true;accountMessage('Conectando…');
 try{await cloud.signIn($('#login-email').value,$('#login-password').value);$('#login-password').value='';updateAccount();if(await loadCloud()){accountMessage('Cuenta conectada y compras actualizadas.');$('#account-dialog').close();}}
 catch(error){showCloudProblem(error);}finally{button.disabled=false;}
};
$('#refresh-cloud').onclick=async()=>{const b=$('#refresh-cloud');b.disabled=true;try{if(await loadCloud())accountMessage('Compras actualizadas desde Supabase.');}catch(error){showCloudProblem(error);}finally{b.disabled=false;}};
$('#import-local').onclick=async()=>{
 const button=$('#import-local');button.disabled=true;accountMessage('Preparando tus compras originales…');
 try{
  const response=await fetch('/data/base.json');if(!response.ok)throw Error('Abre la aplicación en la computadora donde está el proyecto para importar.');
  const originalBase=await response.json();const base=applyLocalEntities(originalBase);const extras=readLocalAdded(base);await cloud.initialize(base);
  const catalog=JSON.parse(localStorage.getItem(entityKey)||'{}');if(Object.keys(catalog).length){const existing=await cloud.load();if(confirm('¿Copiar los nombres y estados locales de personas y tarjetas a tu cuenta?'))for(const kind of ['people','cards'])for(const item of Object.values(catalog[kind]||{})){const old=existing[kind].find(x=>x.id===item.id);await cloud.saveEntity({kind,...item,revision:old?(old.revision||0):null});}}
  for(let i=0;i<extras.length;i++){accountMessage(`Guardando compra local ${i+1} de ${extras.length}…`);await cloud.savePurchase(extras[i]);}
  const localMonths=JSON.parse(localStorage.getItem(adjustmentKey)||'{}');const pendingAdjustments=Object.entries(localMonths).flatMap(([month,items])=>Object.entries(items).map(([id,item])=>({id,month,amountCents:item.amountCents,skipped:item.skipped})));
  let adjustmentsCopied=true;
  if(pendingAdjustments.length){
   const existing=await cloud.load();const conflicts=pendingAdjustments.filter(c=>{const old=existing?.monthAdjustments?.[c.month]?.[c.id];return old&&(old.amountCents!==c.amountCents||old.skipped!==c.skipped);});
   adjustmentsCopied=!conflicts.length||confirm(`Hay ${conflicts.length} ajustes locales distintos de los que ya están en tu cuenta. ¿Quieres reemplazar esos ajustes de los mismos meses y compras?`);
   if(adjustmentsCopied)for(const change of pendingAdjustments){validateMonthAdjustment(change);await cloud.saveMonthAdjustment(change);}
  }
  const controls=JSON.parse(localStorage.getItem(controlKey)||'{}');
  if(Object.keys(controls).length&&confirm('¿Copiar también las finalizaciones y la papelera de este navegador a tu cuenta?')){
   for(const [id,c] of Object.entries(controls)){if(c.endMonth)await cloud.savePurchaseControl(id,'end',c.endMonth);if(c.deleted)await cloud.savePurchaseControl(id,'delete',null);}
  }
  const bankLocal=JSON.parse(localStorage.getItem(bankKey)||'{}');
  if(Object.keys(bankLocal).length&&confirm('¿Copiar también los estados bancarios de este navegador? Reemplazará los de esas tarjetas y meses en tu cuenta.')){
   for(const [month,cards] of Object.entries(bankLocal))for(const [card,status] of Object.entries(cards))await cloud.saveBankPayment(card,month,status.paid);
  }
  await loadCloud();accountMessage(adjustmentsCopied?'Compras y ajustes guardados en tu cuenta. Se conserva también la copia local.':'Compras guardadas. No se copiaron los ajustes locales; se conservan en este navegador.');
 }catch(error){showCloudProblem(error);}finally{button.disabled=false;}
};
$('#sign-out').onclick=async()=>{
 $('#cut-review-dialog')?.close();
 $('#card-movements-dialog')?.close();
 if($('#card-movements-content'))$('#card-movements-content').textContent='';
 financesUI.clear();
 try{await cloud.signOut();}catch{accountMessage('La sesión de este dispositivo se cerró.');}
 financesUI.clear();backupUI?.clear();clearInlinePeople();clearConnections();clearProposals();if($('#entity-dialog').open)$('#entity-dialog').close();if($('#directory-dialog').open)$('#directory-dialog').close();$('#directory-list').innerHTML='';if($('#bank-status-dialog').open)$('#bank-status-dialog').close();if($('#share-dialog').open)$('#share-dialog').close();clearSharedImage();mode='local';data=undefined;added=[];document.body.classList.remove('cloud-mode');
 for(const id of ['matrix','details','purchases','pending','card-totals','mobile-people','payment-lines'])$('#'+id).innerHTML='';
 $('#total').textContent='—';$('#scheduled-total').textContent='—';$('#recurring-total').textContent='—';$('#new').disabled=true;$('#export').disabled=true;$('#main-content').hidden=true;$('#connection-status').textContent='Sin sesión';
 if(isLocal)await loadLocal();updateAccount();accountMessage('Sesión cerrada en este dispositivo.');
};
window.addEventListener('storage',async event=>{
 if(event.key!==cloud.sessionKey||mode!=='cloud'||cloud.session()?.user?.id===cloudOwner)return;
 $('#cut-review-dialog')?.close();
 $('#card-movements-dialog')?.close();
 if($('#card-movements-content'))$('#card-movements-content').textContent='';
 data=undefined;added=[];mode='local';document.body.classList.remove('cloud-mode');$('#main-content').hidden=true;$('#new').disabled=true;$('#export').disabled=true;
 for(const id of ['matrix','details','purchases','pending','card-totals','mobile-people','payment-lines'])$('#'+id).innerHTML='';
 $('#total').textContent='—';$('#scheduled-total').textContent='—';$('#recurring-total').textContent='—';$('#connection-status').textContent='Acceso actualizado';
 financesUI.clear();backupUI?.clear();clearInlinePeople();clearConnections();clearProposals();if($('#entity-dialog').open)$('#entity-dialog').close();if($('#directory-dialog').open)$('#directory-dialog').close();$('#directory-list').innerHTML='';if($('#bank-status-dialog').open)$('#bank-status-dialog').close();if($('#share-dialog').open)$('#share-dialog').close();clearSharedImage();if($('#manage-dialog').open)$('#manage-dialog').close();if($('#month-adjust-dialog').open)$('#month-adjust-dialog').close();if($('#payment-dialog').open)$('#payment-dialog').close();if($('#dialog').open)$('#dialog').close();updateAccount();
 if(cloud.session()){try{await loadCloud();}catch(error){showCloudProblem(error);}}
 if(!data&&!$('#account-dialog').open)$('#account-dialog').showModal();
});
async function refreshIfNeeded(){if(mode!=='cloud'||monthSaving||financesUI.syncing()||document.hidden||Date.now()-lastCloudRead<15000||$('#dialog').open||$('#account-dialog').open||$('#payment-dialog').open||$('#month-adjust-dialog').open||$('#manage-dialog').open||$('#bank-status-dialog').open||$('#cut-review-dialog')?.open||$('#entity-dialog').open||$('#directory-dialog').open||$('#connections-dialog').open||$('#backup-dialog').open||$('#proposals-dialog').open||$('#proposal-review-dialog').open)return;try{await loadCloud();}catch(error){showCloudProblem(error);}}
window.addEventListener('focus',refreshIfNeeded);setInterval(refreshIfNeeded,60000);
try{
 $('#new').disabled=true;$('#export').disabled=true;
 if(isLocal)await loadLocal();else{$('#main-content').hidden=true;$('#connection-status').textContent='Acceso privado';}
 updateAccount();if(cloud.session()){try{await loadCloud();}catch(error){showCloudProblem(error);}}else if(!isLocal)$('#account-dialog').showModal();if(!data&&!$('#account-dialog').open)$('#account-dialog').showModal();
}catch(error){$('#notice').textContent=error.message;$('#notice').classList.add('warning');$('#new').disabled=true;accountMessage(error.message,true);}

document.addEventListener('click',e=>{const button=e.target.closest('.payment-trigger');if(button)openPayment(button.dataset.person,button.dataset.card);});
$('#payment-close').onclick=()=>$('#payment-dialog').close();
for(const id of ['payment-person','payment-card'])$('#'+id).onchange=renderPayment;
$('#payment-month').onchange=()=>{if(!$('#payment-month').value)return;$('#month').value=$('#payment-month').value;render();renderPayment();};


function formatMonth(month){return new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));}
function monthlyRow(id,month){const r=report(data,month,added);return [...r.lines,...r.skipped].find(p=>p.id===id);}
function openMonthEditor(id){
 const month=$('#payment-month').value,row=monthlyRow(id,month);if(!row)return;
 editContext={id,month,row};$('#month-adjust-title').textContent=row.description;$('#month-adjust-context').textContent=name(row.person,data.people)+' · '+name(row.card,data.cards);$('#month-adjust-period').textContent=formatMonth(month);
 const value=row.adjustment?.amountCents??row.baseValue;$('#month-adjust-amount').value=value===null?'':(value/100).toFixed(2);$('#month-adjust-skipped').checked=!!row.adjustment?.skipped;$('#month-adjust-amount').disabled=$('#month-adjust-skipped').checked;
 $('#month-adjust-help').textContent=(row.baseValue===null?'Sin importe programado original para este mes.':`Importe original de este mes: ${money(row.baseValue)}.`)+' Solo se ajusta este mes; los demás conservan su programación. No registra un pago.'+(row.msi?' En MSI, excluir este mes no reprograma la cuota ni modifica los meses pagados.':'');
 $('#month-adjust-error').textContent='';$('#month-adjust-dialog').showModal();
}
async function saveMonthChange(change){
 validateMonthAdjustment(change);if(monthSaving)throw Error('Espera a que termine el ajuste anterior.');monthSaving=true;
 document.querySelectorAll('.month-action,#month-adjust-save,#month-adjust-reset').forEach(b=>b.disabled=true);$('#payment-feedback').textContent='Guardando ajuste…';
 try{
  let value=change.amountCents===null&&!change.skipped?null:{amountCents:change.amountCents,skipped:change.skipped,updatedAt:new Date().toISOString()};
  if(mode==='cloud'){const saved=await cloud.saveMonthAdjustment(change);if(saved.purchaseId!==change.id||saved.month!==change.month)throw Error('La respuesta del ajuste no coincide. Actualiza antes de continuar.');value=saved.adjustment;}
  const next=withMonthAdjustment(data,change,value);if(mode!=='cloud')localStorage.setItem(adjustmentKey,JSON.stringify(next.monthAdjustments));data=next;render();renderPayment();$('#payment-feedback').textContent='Ajuste guardado solo para '+formatMonth(change.month)+'.';
 }catch(error){$('#payment-feedback').textContent=error.message;throw error;}
 finally{monthSaving=false;document.querySelectorAll('.month-action,#month-adjust-save,#month-adjust-reset').forEach(b=>b.disabled=false);}
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-month-action]');if(!button||monthSaving)return;
 const id=button.dataset.id,month=$('#payment-month').value,row=monthlyRow(id,month);if(!row)return;
 if(button.dataset.monthAction==='edit'){openMonthEditor(id);return;}
 const action=button.dataset.monthAction,change={id,month,amountCents:action==='reset'?null:row.adjustment?.amountCents??null,skipped:action==='skip'};
 try{await saveMonthChange(change);}catch{/* The dialog displays the error and the old totals remain. */}
});
$('#month-adjust-close').onclick=()=>$('#month-adjust-dialog').close();
$('#month-adjust-skipped').onchange=()=>$('#month-adjust-amount').disabled=$('#month-adjust-skipped').checked;
$('#month-adjust-form').onsubmit=async e=>{
 e.preventDefault();if(!editContext||monthSaving)return;$('#month-adjust-error').textContent='';
 try{
  const raw=$('#month-adjust-amount').value,number=Number(raw),skipped=$('#month-adjust-skipped').checked;
  if((!raw&&!skipped)||!Number.isFinite(number)||Math.abs(number*100-Math.round(number*100))>0.000001)throw Error('Escribe un importe válido con máximo dos decimales.');
  const requested=!raw&&skipped?editContext.row.adjustment?.amountCents??null:Math.round(number*100);const amountCents=requested===editContext.row.baseValue?null:requested;
  await saveMonthChange({id:editContext.id,month:editContext.month,amountCents,skipped});$('#month-adjust-dialog').close();editContext=null;
 }catch(error){$('#month-adjust-error').textContent=error.message;}
};
$('#month-adjust-reset').onclick=async()=>{if(!editContext||monthSaving)return;try{await saveMonthChange({id:editContext.id,month:editContext.month,amountCents:null,skipped:false});$('#month-adjust-dialog').close();editContext=null;}catch(error){$('#month-adjust-error').textContent=error.message;}};

function managementActions(p,all=false){
 const c=data.purchaseControls?.[p.id];
 return `<div class="month-line-actions">${c?.deleted?`<button type="button" class="secondary" data-manage="restore" data-id="${esc(p.id)}">Restaurar de papelera</button>`:`${p.msi&&p.terms>1&&mode==='cloud'?`<button type="button" class="secondary" data-manage="installment" data-id="${esc(p.id)}">Editar mensualidad</button><button type="button" class="secondary" data-manage="shift" data-id="${esc(p.id)}">Recorrer MSI</button>`:''}${p.recurring?`<button type="button" class="secondary" data-manage="${c?.endMonth?'resume':'end'}" data-id="${esc(p.id)}">${c?.endMonth?'Reactivar recurrente':'Finalizar recurrente'}</button>`:''}<button type="button" class="subtle" data-manage="delete" data-id="${esc(p.id)}">Eliminar compra</button>`}</div>`;
}
let manageContext=null;
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-manage]');if(!b||monthSaving)return;
 const p=[...data.purchases,...added].find(x=>x.id===b.dataset.id);if(!p)return;
 manageContext={id:p.id,action:b.dataset.manage,purchase:p};
 $('#manage-title').textContent=({assign:'Asignar a un mes',installment:'Editar mensualidad',shift:'Recorrer MSI',end:'Finalizar recurrente',resume:'Reactivar recurrente',delete:'Eliminar compra',restore:'Restaurar compra'})[b.dataset.manage];
 $('#manage-concept').textContent=p.description+' · '+name(p.person,data.people)+' · '+name(p.card,data.cards);
 $('#manage-month').min=b.dataset.manage==='assign'?(sourceMonth(data)||data.baseline):'';const installment=b.dataset.manage==='installment';$('#manage-month-label').hidden=!installment&&!['end','assign','shift'].includes(b.dataset.manage);$('#manage-month-label').firstChild.textContent=installment?'Mes de referencia':b.dataset.manage==='shift'?'Primer mes correcto de pago':b.dataset.manage==='assign'?'Mes de pago':'Primer mes en que ya no aplica';$('#manage-sequence-label').hidden=!installment;$('#manage-sequence').disabled=!installment;$('#manage-sequence').max=p.terms;$('#manage-sequence').value='';$('#manage-month').value=$('#payment-dialog').open?$('#payment-month').value:$('#month').value;
 $('#manage-note').textContent=({assign:`Se incluirán ${money(cents(p.installment))} en el mes elegido.`,installment:`Indica qué cuota de ${p.terms} corresponde al mes elegido. El calendario se ajustará a esa referencia.`,end:'No se incluirá desde el mes que elijas. Los meses anteriores conservan sus cargos.',resume:'Se quitará la fecha de finalización y volverá a aplicarse la programación original.',delete:'Se excluirá de TODOS los meses. Se guardará en la papelera de Compras para poder restaurarla. No registra ni cancela pagos al banco.',restore:'Volverá a incluirse con sus importes y ajustes guardados. Se conserva cualquier fecha de finalización previa.'})[b.dataset.manage];
 if(b.dataset.manage==='shift'&&p.start)$('#manage-month').value=p.start;$('#manage-error').textContent='';updateAssignmentPreview();$('#manage-dialog').showModal();
});
function updateAssignmentPreview(){
 if(manageContext?.action==='shift'){
  const month=$('#manage-month').value,p=manageContext.purchase;
  if(!/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month))return;
  const last=new Date(month+'-01T12:00:00Z');last.setUTCMonth(last.getUTCMonth()+p.terms-1);
  $('#manage-note').textContent='Nuevo calendario completo: '+formatMonth(month)+' a '+formatMonth(last.toISOString().slice(0,7))+'. '+p.terms+' cuotas. Cuota habitual '+money(cents(p.installment))+'; última '+money(cents(p.lastInstallment))+'. Los ajustes de esta compra se recorren junto con sus meses.';
  return;
 }
 if(manageContext?.action!=='assign')return;
 const month=$('#manage-month').value,p=manageContext.purchase;
 if(!month)return;
 const before=report(data,month,added).total;
 const candidate={...data,purchases:data.purchases.map(row=>row.id===p.id?{...row,start:month}:row)};
 const after=report(candidate,month,added).total;
 $('#manage-note').textContent=`${formatMonth(month)} · Total de ${money(before)} a ${money(after)}. Diferencia: ${money(after-before)}.`;
}
$('#manage-month').addEventListener('input',updateAssignmentPreview);
$('#manage-close').onclick=()=>$('#manage-dialog').close();
$('#manage-form').onsubmit=async e=>{
 e.preventDefault();if(!manageContext||monthSaving)return;
 const {id,action,purchase}=manageContext,month=$('#manage-month').value;
 if(['end','assign','shift'].includes(action)&&!/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month)){$('#manage-error').textContent='Selecciona un mes válido.';return;}
 monthSaving=true;$('#manage-save').disabled=true;
 try{
  if(action==='shift'){
   const saved=await cloud.request('/rest/v1/rpc/ct_shift_msi',{method:'POST',body:{p_expected:purchase,p_start:month}});
   if(saved.purchase?.id!==id||saved.purchase.start!==month)throw Error('Actualiza para comprobar el calendario guardado.');
   data={...data,purchases:data.purchases.filter(p=>p.id!==id),monthAdjustments:saved.monthAdjustments};
   added=[...added.filter(p=>p.id!==id),saved.purchase];
   $('#month').value=month;
   if($('#payment-dialog').open)$('#payment-month').value=month;
   render();if($('#payment-dialog').open)renderPayment();$('#manage-dialog').close();manageContext=null;return;
  }
  if(action==='assign'){
   const saved=await cloud.request('/rest/v1/rpc/ct_assign_review_month',{method:'POST',body:{p_expected:purchase,p_month:month}});
   if(saved.id!==id||saved.start!==month)throw Error('Actualiza la página para comprobar el mes guardado.');
   data={...data,purchases:data.purchases.map(p=>p.id===id?saved:p)};
   render();$('#manage-dialog').close();manageContext=null;return;
  }
  if(action==='installment'){
   const sequence=Number($('#manage-sequence').value);
   const saved=await cloud.request('/rest/v1/rpc/ct_set_installment_sequence',{method:'POST',body:{p_expected:purchase,p_month:month,p_sequence:sequence}});
   if(saved.id!==id)throw Error('No coincide la compra guardada.');
   if(saved.legacy)data={...data,purchases:data.purchases.map(p=>p.id===id?saved:p)};
   else added=added.map(p=>p.id===id?saved:p);
   render();if($('#payment-dialog').open)renderPayment();$('#manage-dialog').close();manageContext=null;return;
  }
  let control={...(data.purchaseControls?.[id]||{})};
  if(action==='end')control.endMonth=month;if(action==='resume')delete control.endMonth;if(action==='delete')control.deleted=true;if(action==='restore')delete control.deleted;
  if(mode==='cloud'){const saved=await cloud.savePurchaseControl(id,action,month);if(saved.purchaseId!==id)throw Error('No coincide la compra guardada.');control=saved.control;}
  const controls={...(data.purchaseControls||{}),[id]:control};if(mode!=='cloud')localStorage.setItem(controlKey,JSON.stringify(controls));
  data={...data,purchaseControls:controls};render();if($('#payment-dialog').open)renderPayment();$('#manage-dialog').close();manageContext=null;
 }catch(error){$('#manage-error').textContent=error.message;}finally{monthSaving=false;$('#manage-save').disabled=false;}
};

let sharedImage=null,sharedUrl=null;
function clearSharedImage(){if(sharedUrl)URL.revokeObjectURL(sharedUrl);sharedUrl=null;sharedImage=null;$('#share-preview').removeAttribute('src');}
$('#payment-share').onclick=async()=>{
 if(!data)return;const button=$('#payment-share');button.disabled=true;
 try{
 const person=$('#payment-person').value,month=$('#payment-month').value,card=$('#payment-card').value;
 const r=paymentBreakdown(data,month,added,person,card),historical=month<data.baseline&&!r.isSnapshot;
 const {canvas}=paymentImage({person:name(person,data.people),month:formatMonth(month),cards:data.cards.filter(c=>!card||c.id===card).map(c=>({id:c.id,name:cardLabel(c)})),lines:r.lines,skipped:r.skipped,unknownCount:r.unknown.length,historical});
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No se pudo generar la imagen.')),'image/png'));
 clearSharedImage();const safe=person.replace(/[^a-z0-9-]/gi,'-');sharedImage=new File([blob],`Resumen-${safe}-${month}.png`,{type:'image/png'});sharedUrl=URL.createObjectURL(blob);$('#share-preview').src=sharedUrl;$('#share-preview').alt='Resumen de '+name(person,data.people)+' de '+formatMonth(month);$('#share-status').textContent='Solo incluye a la persona y tarjetas seleccionadas. Revisa los importes antes de enviarlo.';$('#share-dialog').showModal();
 }catch(error){$('#payment-feedback').textContent=error.message;}finally{button.disabled=false;}
};
$('#share-close').onclick=()=>$('#share-dialog').close();
$('#share-download').onclick=()=>{if(!sharedImage)return;const a=document.createElement('a');a.href=sharedUrl;a.download=sharedImage.name;a.click();$('#share-status').textContent='Imagen descargada. Puedes enviarla a la persona.';};
$('#share-send').onclick=async()=>{if(!sharedImage)return;try{if(navigator.canShare?.({files:[sharedImage]})){await navigator.share({files:[sharedImage],title:'Resumen de tarjetas'});$('#share-status').textContent='Se cerró la ventana de compartir.';}else{$('#share-status').textContent='Descarga la imagen y adjúntala en WhatsApp o en la aplicación que prefieras.';$('#share-download').click();}}catch(error){if(error.name!=='AbortError')$('#share-status').textContent='No se pudo compartir. Usa Descargar imagen.';}};

function maybeOpenQuickCapture(){
 if(!shortcutRequested||shortcutOpened||!data||$('#account-dialog').open||$('#dialog').open)return;
 if(mode!=='cloud'&&(!isLocal||cloud.session()))return;
 shortcutOpened=true;const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 $('#month').value=parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;render();$('#new').click();
 const url=new URL(location.href);url.searchParams.delete('nuevo');history.replaceState(null,'',url.pathname+url.search+url.hash);
}
$('#account-dialog').addEventListener('close',maybeOpenQuickCapture);
maybeOpenQuickCapture();

$('#shortcut-help').onclick=()=>{const url=new URL('/',location.origin);url.searchParams.set('nuevo','1');$('#shortcut-link').value=isLocal?'':url.href;$('#shortcut-copy').disabled=isLocal;$('#shortcut-status').textContent=isLocal?'Abre esta opción desde tu página publicada en Netlify para copiar el enlace que funcionará en el iPhone.':'';$('#shortcut-dialog').showModal();};
$('#shortcut-close').onclick=()=>$('#shortcut-dialog').close();
$('#shortcut-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('#shortcut-link').value);$('#shortcut-status').textContent='Enlace copiado. Pégalo en la acción URL de Atajos.';}catch{$('#shortcut-link').select();$('#shortcut-status').textContent='Selecciona y copia el enlace manualmente.';}};

let cutContext=null;
const cutDialog=document.createElement('dialog');
cutDialog.id='cut-review-dialog';
cutDialog.setAttribute('aria-labelledby','cut-title');
cutDialog.innerHTML=`<form id="cut-form"><div class="dialog-head"><h2 id="cut-title">Revisar corte</h2><button id="cut-close" class="secondary" type="button">Cerrar</button></div><p id="cut-context"></p><label>Pago para no generar intereses ($)<input id="cut-amount" type="number" min="0" max="100000000" step="0.01" inputmode="decimal" required></label><p id="cut-comparison" role="status"></p><label>Nota (opcional)<input id="cut-note" maxlength="240" placeholder="Abono, devolución o cargo sin asignar"></label><p id="cut-error" role="alert"></p><button id="cut-save" type="submit">Guardar corte</button></form>`;
document.body.append(cutDialog);

function renderCutComparison(){
 if(!cutContext)return;
 const amount=$('#cut-amount').value;
 const difference=amount===''?'Captura el importe del banco para comparar.':`Diferencia (banco menos app): ${money(cents(amount)-cutContext.total)}.`;
 $('#cut-comparison').textContent=`Registrado en la app: ${money(cutContext.total)}. ${difference}`;
}

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-review-cut]');
 if(!button||!data||monthSaving)return;
 const card=button.dataset.reviewCut,month=$('#month').value;
 const bank=bankPeriod(data,month,report(data,month,added)).find(row=>row.card===card);
 if(!bank)return;
 const saved=data.bankPayments?.[month]?.[card];
 cutContext={card,month,owner:cloudOwner,total:bank.total,expected:saved?.statementCents??null,expectedNote:saved?.statementNote??''};
 $('#cut-context').textContent=name(card,data.cards)+' · '+formatMonth(month);
 $('#cut-amount').value=saved?.statementCents==null?'':(saved.statementCents/100).toFixed(2);
 $('#cut-note').value=cutContext.expectedNote;$('#cut-error').textContent='';renderCutComparison();cutDialog.showModal();
});
$('#cut-amount').addEventListener('input',renderCutComparison);
$('#cut-close').onclick=()=>{if(!monthSaving)cutDialog.close();};
cutDialog.addEventListener('cancel',event=>{if(monthSaving)event.preventDefault();});
$('#cut-form').onsubmit=async event=>{
 event.preventDefault();if(!cutContext||monthSaving||cutContext.owner!==cloud.session()?.user?.id)return;
 const {card,month,expected,expectedNote}=cutContext;
 const amount=cents($('#cut-amount').value);
 monthSaving=true;$('#cut-save').disabled=true;$('#cut-error').textContent='';
 try{
  const status=await cloud.request('/rest/v1/rpc/ct_save_statement_review',{method:'POST',body:{p_card_id:card,p_month:month,p_amount_cents:amount,p_note:$('#cut-note').value.trim(),p_expected_cents:expected,p_expected_note:expectedNote}});
  if(status.statementCents!==amount)throw Error('Actualiza para comprobar el importe guardado.');
  data={...data,bankPayments:{...data.bankPayments,[month]:{...data.bankPayments?.[month],[card]:status}}};
  cutDialog.close();cutContext=null;render();
 }catch(error){$('#cut-error').textContent=error.message;}
 finally{monthSaving=false;$('#cut-save').disabled=false;}
};

let bankContext=null;
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-bank-card]');if(!button||!data||monthSaving)return;
 const card=button.dataset.bankCard,month=$('#month').value,status=bankPeriod(data,month,report(data,month,added)).find(c=>c.card===card);if(!status)return;
 bankContext={card,month,paid:status.status!=='paid'};
 $('#bank-status-title').textContent=bankContext.paid?'Marcar pagada al banco':'Dejar pendiente al banco';
 $('#bank-status-context').textContent=name(card,data.cards)+' · '+formatMonth(month);
 $('#bank-status-note').textContent=bankContext.paid?'Confirma que esta tarjeta ya está pagada al banco para este mes. Los cargos se conservan en el desglose.':'La tarjeta volverá a aparecer pendiente al banco solo en este mes.';
 $('#bank-status-save').textContent=bankContext.paid?'Confirmar pagada':'Confirmar pendiente';$('#bank-status-error').textContent='';$('#bank-status-dialog').showModal();
});
$('#bank-status-close').onclick=()=>$('#bank-status-dialog').close();
$('#bank-status-dialog').addEventListener('cancel',e=>{if(monthSaving)e.preventDefault();});
$('#bank-status-form').onsubmit=async e=>{
 e.preventDefault();if(!bankContext||monthSaving||!data)return;const {card,month,paid}=bankContext;monthSaving=true;
 $('#bank-status-save').disabled=true;$('#bank-status-close').disabled=true;$('#bank-status-error').textContent='';
 try{
 let status={paid,updatedAt:new Date().toISOString()};
 if(mode==='cloud'){const result=await cloud.saveBankPayment(card,month,paid);if(result.cardId!==card||result.month!==month||result.status?.paid!==paid)throw Error('No coincide la confirmación. Actualiza antes de continuar.');status=result.status;}
 const bankPayments={...(data.bankPayments||{}),[month]:{...(data.bankPayments?.[month]||{}),[card]:status}};
 if(mode!=='cloud')localStorage.setItem(bankKey,JSON.stringify(bankPayments));data={...data,bankPayments};render();if($('#directory-dialog').open)renderDirectory();$('#bank-status-dialog').close();bankContext=null;
 }catch(error){$('#bank-status-error').textContent=error.message;}finally{monthSaving=false;$('#bank-status-save').disabled=false;$('#bank-status-close').disabled=false;}
};

let directoryKind='people',entityContext=null;
function applyLocalEntities(book){const saved=JSON.parse(localStorage.getItem(entityKey)||'{}');const next={...book};for(const kind of ['people','cards']){next[kind]=book[kind].map(x=>({...x,...saved[kind]?.[x.id]}));for(const item of Object.values(saved[kind]||{}))if(!next[kind].some(x=>x.id===item.id))next[kind].push(item);}return next;}
function renderDirectory(){
 if(!data)return;const kind=directoryKind,query=$('#directory-search').value.trim().toLocaleLowerCase(),month=$('#month').value,r=report(data,month,added),banks=bankPeriod(data,month,r);
 $('#directory-title').textContent=kind==='people'?'Personas':'Tarjetas y pagos al banco';$('#directory-add').textContent=kind==='people'?'Agregar persona':'Agregar tarjeta';$('#directory-month').textContent=formatMonth(month);
 $('#directory-list').innerHTML=data[kind].filter(x=>(kind==='cards'?cardLabel(x):x.name).toLocaleLowerCase().includes(query)).map(x=>{const amount=r.lines.filter(p=>kind==='people'?p.person===x.id:p.card===x.id).reduce((s,p)=>s+p.value,0),status=banks.find(b=>b.card===x.id)?.status;return `<article class="directory-item"><div><h3>${esc(kind==='cards'?cardLabel(x):x.name)}</h3><p>${month<data.baseline&&!r.isSnapshot?'Histórico sin determinar':money(amount)+' en cargos del mes'}${x.archived?' · Archivada para nuevas compras':''}</p>${kind==='cards'?`<p>${status==='paid'?'Pagada al banco':status==='pending'?'Pendiente al banco':'Previsto este mes'}</p>`:''}</div><div class="directory-actions"><button type="button" class="secondary" data-entity-edit="${esc(x.id)}">Editar</button>${kind==='people'?paymentButton(x.id,'','Ver detalle','secondary'):status?`<button type="button" data-bank-card="${esc(x.id)}">${status==='paid'?'Dejar pendiente':'Marcar pagada al banco'}</button>`:''}</div></article>`;}).join('')||'<p>No se encontraron registros.</p>';
}
function openDirectory(kind){directoryKind=kind;$('#directory-search').value='';renderDirectory();$('#directory-dialog').showModal();}
function openEntity(id=null){const item=id?data[directoryKind].find(x=>x.id===id):null;entityContext={kind:directoryKind,id:item?.id||crypto.randomUUID(),revision:item?(item.revision||0):null};$('#entity-title').textContent=(item?'Editar ':'Agregar ')+(directoryKind==='people'?'persona':'tarjeta');$('#entity-name').value=item?(directoryKind==='cards'?cardLabel(item):item.name):'';$('#entity-bank').value=item?.bank||'';$('#entity-bank-label').hidden=directoryKind!=='cards';$('#entity-archived').checked=!!item?.archived;$('#entity-archive-label').hidden=!item;$('#entity-error').textContent='';$('#entity-dialog').showModal();}
$('#people-manage').onclick=()=>openDirectory('people');$('#cards-manage').onclick=()=>openDirectory('cards');$('#directory-close').onclick=()=>$('#directory-dialog').close();$('#directory-search').oninput=renderDirectory;$('#directory-add').onclick=()=>openEntity();$('#directory-list').addEventListener('click',e=>{const b=e.target.closest('[data-entity-edit]');if(b)openEntity(b.dataset.entityEdit);});$('#entity-close').onclick=()=>$('#entity-dialog').close();$('#entity-dialog').addEventListener('cancel',e=>{if(monthSaving)e.preventDefault();});
$('#entity-form').onsubmit=async e=>{
 e.preventDefault();if(!entityContext||monthSaving)return;const change={...entityContext,name:$('#entity-name').value.trim(),bank:$('#entity-bank').value.trim(),archived:$('#entity-archived').checked};if(!change.name){$('#entity-error').textContent='Escribe un nombre.';return;}
 monthSaving=true;$('#entity-save').disabled=true;$('#entity-close').disabled=true;$('#entity-error').textContent='';
 try{let entity={id:change.id,name:change.name,archived:change.archived,revision:(change.revision||0)+1,...(change.kind==='cards'?{bank:change.bank,displayName:change.name}:{})};if(mode==='cloud')entity=await cloud.saveEntity(change);if(entity.id!==change.id)throw Error('No coincide el registro guardado.');
 const list=data[change.kind].map(x=>x.id===entity.id?{...x,...entity}:x);if(!list.some(x=>x.id===entity.id))list.push(entity);
 if(mode!=='cloud'){const saved=JSON.parse(localStorage.getItem(entityKey)||'{}');saved[change.kind]={...(saved[change.kind]||{}),[entity.id]:entity};localStorage.setItem(entityKey,JSON.stringify(saved));}
 data={...data,[change.kind]:list};fillControls();if($('#payment-dialog').open)renderPayment();renderDirectory();$('#entity-dialog').close();entityContext=null;
 }catch(error){$('#entity-error').textContent=error.message;}finally{monthSaving=false;$('#entity-save').disabled=false;$('#entity-close').disabled=false;}
};

let proposalRows=[],reviewProposal=null,proposalBusy=false;
const proposalStatus=p=>p.status==='pending_approval'&&Date.parse(p.expiresAt)<=Date.now()?'expired':p.status;
const proposalLabels={pending_approval:'Por confirmar',committed:'Registrada',cancelled:'Cancelada',expired:'Expirada',stale:'Necesita nueva revisión'};
function clearProposals(){proposalRows=[];reviewProposal=null;$('#proposals-list').innerHTML='';$('#proposal-review-detail').innerHTML='';for(const id of ['proposals-dialog','proposal-review-dialog'])if($('#'+id).open)$('#'+id).close();}
function renderProposals(){
 const visible=proposalRows.filter(p=>$('#proposals-history').checked||proposalStatus(p)==='pending_approval');
 $('#proposals-list').innerHTML=visible.map(p=>{const n=p.purchase,status=proposalStatus(p);return `<article class="directory-item"><div><h3>${esc(n.description)}</h3><p>${esc(n.review.personName)} · ${esc(n.review.cardName)}</p><p>${money(n.totalAmountCents)} en total · ${esc(formatMonth(n.firstPaymentMonth))}</p><p>${esc(proposalLabels[status]||status)}</p></div>${status==='pending_approval'?`<button type="button" data-review-proposal="${esc(p.id)}">Revisar</button>`:''}</article>`;}).join('')||'<p>No hay propuestas por confirmar. Puedes actualizar la lista.</p>';
}
async function fetchProposals(){if(proposalBusy)return;proposalBusy=true;$('#proposals-refresh').disabled=true;$('#proposals-message').textContent='Consultando…';try{if(mode!=='cloud')throw Error('Inicia sesión en tu cuenta para revisar propuestas.');proposalRows=await cloud.proposals();renderProposals();$('#proposals-message').textContent='Abre una propuesta para ver hasta cuándo puedes aprobarla.';}catch(error){$('#proposals-message').textContent=error.message;}finally{proposalBusy=false;$('#proposals-refresh').disabled=false;}}
$('#proposals-open').onclick=()=>{$('#proposals-dialog').showModal();fetchProposals();};$('#proposals-close').onclick=()=>$('#proposals-dialog').close();$('#proposals-refresh').onclick=fetchProposals;$('#proposals-history').onchange=renderProposals;
$('#proposals-list').addEventListener('click',e=>{const b=e.target.closest('[data-review-proposal]');if(!b||monthSaving)return;reviewProposal=proposalRows.find(p=>p.id===b.dataset.reviewProposal);if(!reviewProposal)return;const n=reviewProposal.purchase,regular=Math.round(n.totalAmountCents/n.terms),last=n.totalAmountCents-regular*(n.terms-1);$('#proposal-review-detail').innerHTML=`<dl><dt>Concepto</dt><dd>${esc(n.description)}</dd><dt>Persona</dt><dd>${esc(n.review.personName)}</dd><dt>Tarjeta</dt><dd>${esc(n.review.cardName)}</dd><dt>Importe total</dt><dd>${money(n.totalAmountCents)} MXN</dd><dt>Tipo</dt><dd>${n.kind==='msi'?'Meses sin intereses':'Compra normal'}</dd><dt>Cuotas</dt><dd>${n.terms}${n.kind==='msi'?' · '+money(regular)+' por cuota; última '+money(last):''}</dd><dt>Primer mes de pago</dt><dd>${esc(formatMonth(n.firstPaymentMonth))}</dd><dt>Vigente hasta</dt><dd>${esc(new Date(reviewProposal.expiresAt).toLocaleString('es-MX'))}</dd></dl>`;$('#proposal-review-message').textContent='';$('#proposal-review-dialog').showModal();});
$('#proposal-review-close').onclick=()=>$('#proposal-review-dialog').close();$('#proposal-review-dialog').addEventListener('cancel',e=>{if(monthSaving)e.preventDefault();});
async function decideProposal(decision){if(!reviewProposal||monthSaving)return;const p=reviewProposal;if(proposalStatus(p)!=='pending_approval'){$('#proposal-review-message').textContent='La propuesta expiró. Actualiza y pide una nueva.';return;}monthSaving=true;for(const id of ['proposal-approve','proposal-cancel','proposal-review-close'])$('#'+id).disabled=true;$('#proposal-review-message').textContent='Guardando decisión…';
 try{const saved=await cloud.decideProposal(p,decision);if(saved.id!==p.id)throw Error('No coincide la propuesta. Actualiza antes de continuar.');proposalRows=proposalRows.map(x=>x.id===saved.id?saved:x);renderProposals();if(saved.status==='committed'||saved.status==='cancelled'){$('#proposal-review-dialog').close();$('#proposals-message').textContent=saved.status==='committed'?'Compra registrada una sola vez.':'Propuesta cancelada; no se registró la compra.';reviewProposal=null;}else{$('#proposal-review-message').textContent='No se registró: '+(proposalLabels[saved.status]||saved.status)+'. Pide una nueva propuesta.';}
 }catch(error){$('#proposal-review-message').textContent=error.message+' Si se cortó la conexión, vuelve a consultar la propuesta antes de repetir.';}finally{monthSaving=false;for(const id of ['proposal-approve','proposal-cancel','proposal-review-close'])$('#'+id).disabled=false;}
 try{await loadCloud();}catch{ $('#proposals-message').textContent+=' No se pudo refrescar el resumen; pulsa actualizar en Mi cuenta.';}
}
$('#proposal-approve').onclick=()=>decideProposal('approve');$('#proposal-cancel').onclick=()=>decideProposal('cancel');

let connectionBusy=false;
function clearConnections(){if($('#connections-dialog').open)$('#connections-dialog').close();$('#connection-token').value='';$('#connection-secret').hidden=true;$('#connections-list').innerHTML='';}
function hideConnectionToken(){$('#connection-token').value='';$('#connection-secret').hidden=true;}
async function loadConnections(){if(mode!=='cloud'){$('#connections-status').textContent='Inicia sesión para administrar los accesos de tu cuenta.';return;}
 try{const list=await cloud.connections();$('#connections-list').innerHTML=list.map(c=>`<article class="directory-item"><div><h3>${esc(c.label)}</h3><p>${c.revoked?'Revocado':c.expiresAt?'Caduca: '+esc(new Date(c.expiresAt).toLocaleString('es-MX')):'Sin caducidad'}</p><small>Identificador: ${esc(c.id.slice(-8))}</small></div>${!c.revoked?`<button type="button" class="secondary" data-disconnect="${esc(c.id)}">Revocar acceso</button>`:''}</article>`).join('')||'<p>No hay accesos.</p>';}catch(error){$('#connections-status').textContent=error.code==='PGRST202'?'Falta activar la administración de accesos en Supabase.':error.message;}}
$('#connections-open').onclick=()=>{$('#connections-status').textContent='';hideConnectionToken();$('#connections-dialog').showModal();loadConnections();};$('#connections-close').onclick=()=>{hideConnectionToken();$('#connections-dialog').close();};$('#connections-dialog').addEventListener('close',hideConnectionToken);$('#connections-dialog').addEventListener('cancel',e=>{if(connectionBusy)e.preventDefault();});$('#connection-hide').onclick=hideConnectionToken;$('#connections-refresh').onclick=loadConnections;
$('#connection-create').onclick=async()=>{if(connectionBusy)return;if(mode!=='cloud'){$('#connections-status').textContent='Inicia sesión para generar un acceso.';return;}if(!$('#connection-secret').hidden){$('#connections-status').textContent='Guarda u oculta el token que acabas de generar antes de crear otro.';return;}
 connectionBusy=true;$('#connection-create').disabled=true;$('#connections-close').disabled=true;$('#connections-status').textContent='Generando…';
 try{const r=await cloud.createConnection($('#connection-profile').value);if(!/^ctr_[a-f0-9]{64}$/.test(r.token)||r.expiresAt!==null)throw Error('Respuesta inesperada: actualiza la lista antes de repetir.');$('#connection-token').value=r.token;$('#connection-secret').hidden=false;$('#connections-status').textContent='Acceso creado, sin caducidad automática. Su identificador termina en '+r.credentialId.slice(-8)+'.';await loadConnections();}catch(error){$('#connections-status').textContent=error.message+' Si no recibiste el token, actualiza la lista y revoca ese acceso antes de generar otro.';}finally{connectionBusy=false;$('#connection-create').disabled=false;$('#connections-close').disabled=false;}};
$('#connection-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('#connection-token').value);$('#connections-status').textContent='Token copiado. Pégalo en la página segura de Polilla.';}catch{$('#connection-token').select();$('#connections-status').textContent='Selecciona y copia el token manualmente.';}};
$('#connections-list').addEventListener('click',async e=>{const b=e.target.closest('[data-disconnect]');if(!b||connectionBusy)return;if(!confirm('¿Revocar este acceso? Polilla dejará de poder usarlo. No borra compras ni cancela propuestas ya creadas.'))return;connectionBusy=true;b.disabled=true;try{await cloud.disconnect(b.dataset.disconnect);hideConnectionToken();$('#connections-status').textContent='Acceso revocado.';await loadConnections();}catch(error){$('#connections-status').textContent=error.message;}finally{connectionBusy=false;b.disabled=false;}});

function clearInlinePeople(){selectedPerson='';$('#person-list').innerHTML='';$('#inline-person-name').textContent='Elige una persona';$('#inline-person-total').textContent='—';$('#inline-person-cards').innerHTML='';$('#inline-person-note').textContent='';if($('#organize-dialog').open)$('#organize-dialog').close();}
function renderInlinePeople(result,historical,people){
 if(!people.some(p=>p.id===selectedPerson))selectedPerson=people.find(p=>result.lines.some(x=>x.person===p.id))?.id||people[0]?.id||'';
 $('#person-list').innerHTML=people.map(p=>{const total=result.lines.filter(x=>x.person===p.id).reduce((n,x)=>n+x.value,0),count=new Set([...result.lines,...result.skipped,...result.unknown].filter(x=>x.person===p.id).map(x=>x.card)).size;return `<button type="button" class="person-choice ${p.id===selectedPerson?'selected':''}" data-select-person="${esc(p.id)}" aria-pressed="${p.id===selectedPerson}"><span class="avatar" aria-hidden="true">${esc(p.name.slice(0,1))}</span><span class="choice-name"><b>${esc(p.name)}</b><small>${p.archived?'Archivada':count+' '+(count===1?'tarjeta':'tarjetas')}</small></span><strong>${historical?'Sin determinar':money(total)}</strong></button>`;}).join('')||'<p class="section-help">Agrega una persona desde Editar para empezar.</p>';
 const person=people.find(p=>p.id===selectedPerson);$('#inline-share').disabled=!person;$('#inline-details').disabled=!person;if(!person){$('#inline-person-name').textContent='Sin personas';$('#inline-person-total').textContent='—';$('#inline-person-cards').innerHTML='';$('#inline-person-note').textContent='';return;}
 const r=paymentBreakdown(data,$('#month').value,added,person.id),banks=bankPeriod(data,$('#month').value,result);
 $('#inline-person-name').textContent=person.name;$('#inline-person-total').textContent=historical?'Sin determinar':money(r.total);
 $('#inline-person-cards').innerHTML=data.cards.filter(c=>[...r.lines,...r.skipped,...r.unknown].some(x=>x.card===c.id)).map(c=>{const amount=r.lines.filter(x=>x.card===c.id).reduce((n,x)=>n+x.value,0),unknown=r.unknown.filter(x=>x.card===c.id).length,status=banks.find(x=>x.card===c.id)?.status;return `<button type="button" class="inline-card" data-inline-card="${esc(c.id)}"><span class="card-symbol" aria-hidden="true">${esc(cardLabel(c).slice(0,1))}</span><span><b>${esc(cardLabel(c))}</b><small>${unknown?unknown+' por confirmar':status==='paid'?'Tarjeta pagada al banco':status==='pending'?'Tarjeta pendiente al banco':'Cargos de este mes'}</small></span><strong>${historical?'Sin determinar':money(amount)}</strong><span aria-hidden="true">›</span></button>`;}).join('')||'<p class="empty-payment">'+(historical?'No hay historial confirmado para este mes.':'Sin cargos incluidos este mes.')+'</p>';
 $('#inline-person-note').textContent=historical?'Falta información para reconstruir este periodo.':r.unknown.length?r.unknown.length+' registros fuera del total o por confirmar. Revisa el detalle antes de compartir.':r.estimated?'Incluye recurrentes de referencia: confirma su importe y vigencia.':'Incluye sus cargos previstos del mes. No acredita pagos recibidos.';
}
$('#person-list').addEventListener('click',e=>{const b=e.target.closest('[data-select-person]');if(!b||!data)return;selectedPerson=b.dataset.selectPerson;render();});
$('#inline-person-cards').addEventListener('click',e=>{const b=e.target.closest('[data-inline-card]');if(b&&selectedPerson)openPayment(selectedPerson,b.dataset.inlineCard);});
$('#inline-details').onclick=()=>{if(selectedPerson)openPayment(selectedPerson);};
$('#inline-share').onclick=()=>{if(!selectedPerson||!data)return;$('#payment-person').value=selectedPerson;$('#payment-card').value='';$('#payment-month').value=$('#month').value;renderPayment();$('#payment-share').click();};
$('#inline-manage-people').onclick=()=>$('#people-manage').click();$('#inline-manage-cards').onclick=()=>$('#cards-manage').click();
$('#organize-open').onclick=()=>{if(!data){$('#account-open').click();return;}$('#organize-dialog').showModal();};$('#organize-close').onclick=()=>$('#organize-dialog').close();
$('#organize-dialog').addEventListener('click',e=>{if(e.target.closest('[data-close-menu]'))$('#organize-dialog').close();},true);

backupUI=setupBackupUI({cloud,getLocal:()=>({data,added,owner:cloudOwner}),onRestored:async()=>{if(!await loadCloud())throw Error('Actualiza Mi cuenta para cargar los datos restaurados.');}});

const movementsDialog=document.createElement('dialog');
movementsDialog.id='card-movements-dialog';
movementsDialog.setAttribute('aria-labelledby','card-movements-title');
movementsDialog.innerHTML='<div class="dialog-head"><h2 id="card-movements-title">Movimientos de tarjeta</h2><button type="button" class="secondary" id="card-movements-close">Cerrar</button></div><div id="card-movements-content"></div>';
document.body.append(movementsDialog);
let movementsCard=null;

function renderCardMovements(){
 const card=data?.cards.find(item=>item.id===movementsCard);
 if(!card){movementsDialog.close();return;}
 const month=$('#month').value;
 const result=report(data,month,added);
 const included=result.lines.filter(item=>item.card===card.id);
 const omitted=result.skipped.filter(item=>item.card===card.id);
 const unknown=result.unknown.filter(item=>item.card===card.id);
 const historical=month<data.baseline&&!result.isSnapshot;
 const label=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 $('#card-movements-title').textContent=cardLabel(card)+' · '+label;
 const row=item=>{
  const kind=item.kind==='msi'?'MSI':item.kind==='recurring'?'Recurrente':'Compra o cuota';
  return '<article class="payment-line"><div><h3>'+esc(item.description)+'</h3><p>'+kind+'</p>'+(item.estimate?'<small>Importe de referencia por confirmar</small>':'')+'</div><strong>'+money(item.value)+'</strong></article>';
 };
 const totals=new Map();
 for(const item of included)totals.set(item.person,(totals.get(item.person)||0)+item.value);
 const byPerson=[...totals].sort((a,b)=>name(a[0],data.people).localeCompare(name(b[0],data.people),'es'));
 let html='<p class="section-help">'+included.length+' cargos incluidos</p><p class="card-movements-total">'+(historical?'Sin determinar':money(included.reduce((sum,item)=>sum+item.value,0)))+'</p>';
 if(historical)html+='<p>Falta historial confirmado para reconstruir este mes.</p>';
 html+=byPerson.map(([person,total])=>'<section><div class="section-line"><h3>'+esc(name(person,data.people))+'</h3><strong>'+money(total)+'</strong></div>'+included.filter(item=>item.person===person).map(row).join('')+'</section>').join('');
 if(!included.length&&!historical)html+='<p>No hay cargos incluidos en este mes.</p>';
 if(omitted.length)html+='<details><summary>No aplican este mes ('+omitted.length+')</summary>'+omitted.map(item=>'<p>'+esc(item.description)+' · '+esc(name(item.person,data.people))+'</p>').join('')+'</details>';
 if(unknown.length)html+='<details><summary>Por revisar ('+unknown.length+')</summary>'+unknown.map(item=>'<p>'+esc(item.description)+' · '+esc(name(item.person,data.people))+'</p>').join('')+'</details>';
 $('#card-movements-content').innerHTML=html;
}
$('#card-movements-close').onclick=()=>movementsDialog.close();
$('#card-totals').addEventListener('click',event=>{
 const button=event.target.closest('[data-card-movements]');
 if(!button)return;
 movementsCard=button.dataset.cardMovements;
 renderCardMovements();
 movementsDialog.showModal();
});

