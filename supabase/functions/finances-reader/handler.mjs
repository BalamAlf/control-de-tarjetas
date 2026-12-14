import {report,sourceMonth} from './finance.mjs';
import {allocation,categories,debitSummary,emptyFinances,financeSummary,fundMovement,fundSummary,previousFinanceMonth,spendingInsights,validMonth} from './household.mjs';
const scopes=['finances:connection:read','finances:summary:read','finances:spending:read'];
const dateFormatter=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Mexico_City'});
function mexicoDate(date){
 const parts=Object.fromEntries(dateFormatter.formatToParts(date).map(({type,value})=>[type,value]));
 return [parts.year,parts.month,parts.day].join('-');
}
async function sha256(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const error=(status,code,message,headers)=>json({error:{code,message}},status,headers);
const pending=(code,label)=>({code,label,amountCents:null});
export async function projectMonth(snapshot,month,now){
 const state=snapshot.finances??emptyFinances();
 const book=snapshot.book;
 const monthEnd=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
 const today=mexicoDate(now);
 const effectiveThrough=today<monthEnd?today:monthEnd;
 const filtered={...state,entries:state.entries.filter(e=>e.date<=effectiveThrough||e.status==='planned'||e.type==='expense'&&!fundMovement(e.category))};
 const own=p=>['personal','household'].includes(allocation(state,p).scope)&&
   (allocation(state,p).scope==='personal'||allocation(state,p).shareBps>0);
 function cardMonth(value){
  const r=book?report(book,value):{lines:[],unknown:[]};
  return {...r,lines:r.lines.filter(own),unknown:r.unknown.filter(own)};
 }
 const r=financeSummary(filtered,month,cardMonth(month));
 const previousMonth=previousFinanceMonth(month);
 const previous=previousMonth?financeSummary(filtered,previousMonth,cardMonth(previousMonth)).lines:[];
 const fundState={...state,entries:state.entries.filter(e=>e.date<=effectiveThrough)};
 const funds=fundSummary(fundState,month);
 const fundBalance=key=>fundState.entries.some(e=>!e.deleted&&e.status==='confirmed'&&fundMovement(e.category)?.fund===key)?funds[key].balance:null;
 const debit=debitSummary(state);
 const dates=debit.accounts.map(a=>a.date).sort();
 const historical=!!book&&month<book.baseline&&month!==sourceMonth(book);
 const incompleteCards=!book||historical||!state.ownerPersonId;
 const hasData=!!state.coverage[month]||r.lines.length>0||r.unknown>0||
   filtered.entries.some(e=>!e.deleted&&e.date.startsWith(month)&&(e.type==='income'||e.type==='expense'&&fundMovement(e.category)));
 const coverageStatus=!hasData?'no_data':r.complete&&!incompleteCards?'reviewed':'partial';
 const missing=[];
 if(!r.coverage.income)missing.push(pending('income_not_reviewed','Ingresos del mes sin revisar'));
 if(!r.coverage.expenses)missing.push(pending('expenses_not_reviewed','Gastos del mes sin revisar'));
 if(incompleteCards)missing.push(pending('card_history_unavailable','InformaciÃ³n de tarjetas incompleta para el mes'));
 if(r.unknown)missing.push(pending('card_month_unconfirmed','Cargos de tarjeta con mes sin confirmar'));
 if(r.lines.some(p=>p.estimate))missing.push(pending('recurring_estimated','Recurrentes estimados'));
 if(r.lines.some(p=>p.category==='uncategorized'))missing.push(pending('uncategorized_spending','Gastos por clasificar'));
 const netFundTransfersCents=funds.savings.monthNet+funds.emergency.monthNet;
 const meta={month,currency:'MXN',snapshotId:await sha256(JSON.stringify(['finances-v1',month,effectiveThrough,snapshot])),calculatedAt:now.toISOString(),effectiveThrough};
 return {
  summary:{...meta,confirmedIncomeCents:hasData?r.confirmedIncome:null,plannedIncomeCents:hasData?r.plannedIncome:null,
   ownCommitmentsCents:hasData&&!incompleteCards?r.total:null,netFundTransfersCents:hasData?netFundTransfersCents:null,
   marginCents:hasData&&!incompleteCards?r.margin-netFundTransfersCents:null,
   availableDebitCents:dates.length?debit.total:null,debitBalanceOldestAsOf:dates[0]??null,debitBalanceNewestAsOf:dates.at(-1)??null,
   savingsBalanceCents:fundBalance('savings'),emergencyBalanceCents:fundBalance('emergency'),
   coverage:{status:coverageStatus,incomeReviewed:r.coverage.income,expensesReviewed:r.coverage.expenses,pending:missing}},
  spending:{...meta,coverageStatus,categories:r.byCategory.map(({category,value})=>({code:category,label:categories[category],totalCents:value})),
   alerts:spendingInsights(r.lines,previous).map(a=>a.kind==='increase'?
    {type:'recurring_increase',category:a.line.category,totalCents:a.line.value,previousMonth,previousCents:a.prior.value,increaseCents:a.total}:
    {type:'small_purchases',category:a.category,totalCents:a.total,count:a.lines.length})}
 };
}
export function createHandler(snapshot,clock=()=>new Date()){
 return async request=>{
  const url=new URL(request.url);
  const route=url.pathname.match(/^(?:\/functions\/v1)?(?:\/finances-reader)?\/v1\/(connection|summary|spending)$/)?.[1];
  if(!route)return error(404,'not_found','Ruta desconocida.');
  if(request.method!=='GET')return error(405,'method_not_allowed','Usa GET.',{Allow:'GET'});
  const token=request.headers.get('Authorization')?.match(/^Bearer (ctf_live_[a-f0-9]{64})$/i)?.[1];
  if(!token)return error(401,'unauthorized','Acceso no autorizado.');
  try{
   const data=await snapshot(await sha256(token),route);
   if(data.status===401)return error(401,'unauthorized','Acceso no autorizado.');
   if(data.status===403)return error(403,'insufficient_scope','Permiso insuficiente.');
   if(data.status===429)return error(429,'rate_limited','Intenta despuÃ©s.',{'Retry-After':String(data.retryAfter)});
   if(data.status!==200)throw Error('Unexpected snapshot status');
   if(route==='connection')return json({status:'authorized',access:'read_only',environment:'production',version:'1',scopes});
   const months=url.searchParams.getAll('month');
   if(months.length!==1||!validMonth(months[0]))return error(400,'invalid_month','Mes invÃ¡lido.');
   return json((await projectMonth(data,months[0],clock()))[route]);
  }catch{return error(500,'internal_error','No se pudo completar la consulta.');}
 };
}


