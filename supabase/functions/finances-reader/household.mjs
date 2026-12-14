// Monthly commitments, not a bank ledger. Card amounts remain owned by finance.js.

export const fundMovements=Object.freeze({

 savings_opening:{label:'Saldo inicial de ahorro',fund:'savings',sign:1,opening:true},

 savings_deposit:{label:'DepÃ³sito a ahorro',fund:'savings',sign:1},

 savings_withdrawal:{label:'Retiro de ahorro',fund:'savings',sign:-1},

 emergency_opening:{label:'Saldo inicial de emergencia',fund:'emergency',sign:1,opening:true},

 emergency_deposit:{label:'DepÃ³sito al fondo de emergencia',fund:'emergency',sign:1},

 emergency_withdrawal:{label:'Retiro del fondo de emergencia',fund:'emergency',sign:-1}

});

export const fundMovement=category=>Object.hasOwn(fundMovements,category)?fundMovements[category]:null;

export function fundSummary(state,month){

 const result={savings:{balance:0,monthNet:0},emergency:{balance:0,monthNet:0}};

 for(const entry of state.entries){

  const movement=fundMovement(entry.category);

  if(!movement||entry.deleted||entry.type!=='expense'||entry.scope!=='personal'||entry.status!=='confirmed'||entry.date.slice(0,7)>month)continue;

  const amount=entry.amountCents*movement.sign;

  result[movement.fund].balance+=amount;

  if(!movement.opening&&entry.date.startsWith(month))result[movement.fund].monthNet+=amount;

 }

 return result;

}

export const categories=Object.freeze({uncategorized:'Por clasificar',housing:'Vivienda y servicios',groceries:'Supermercado',dining:'Comida fuera',transport:'Transporte',health:'Salud',subscriptions:'Suscripciones',shopping:'Compras personales',other:'Otros'});

export const emptyFinances=()=>({version:1,ownerPersonId:'',entries:[],assignments:{},coverage:{}});

const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);

const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);

export const validMonth=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x)&&x.slice(0,4)>='1900'&&x.slice(0,4)<='2199';

const keys=(x,allowed)=>object(x)&&Object.keys(x).every(k=>allowed.includes(k));

const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&validMonth(x.slice(0,7))&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;

export function debitSummary(state){

 const accounts=state.debitAccounts??[];

 return {accounts,total:accounts.reduce((t,a)=>t+a.balanceCents,0)};

}

export function parseDebitBalance(value){

 if(typeof value!=='string'||!/^\d{1,9}(\.\d{1,2})?$/.test(value.trim()))throw Error('Escribe un saldo de cero o mÃ¡s, con hasta dos decimales.');

 return Number(value)===0?0:parseAmount(value);

}

export function validateFinances(x){

 if(!keys(x,['version','ownerPersonId','entries','assignments','coverage','debitAccounts'])||x.version!==1||!(x.ownerPersonId===''||id(x.ownerPersonId))||!Array.isArray(x.entries)||x.entries.length>5000||!object(x.assignments)||Object.keys(x.assignments).length>5000||!object(x.coverage)||Object.keys(x.coverage).length>1200)throw Error('El registro de Finanzas no es compatible.');

 if(Object.hasOwn(x,'debitAccounts')){

  if(!Array.isArray(x.debitAccounts)||x.debitAccounts.length>20)throw Error('Puedes registrar hasta 20 cuentas de dÃ©bito.');

  const accountIds=new Set();

  for(const a of x.debitAccounts){

   if(!keys(a,['id','name','balanceCents','date'])||!id(a.id)||accountIds.has(a.id)||typeof a.name!=='string'||!a.name.trim()||a.name.length>60||!Number.isSafeInteger(a.balanceCents)||a.balanceCents<0||a.balanceCents>10_000_000_000||!validDate(a.date))throw Error('Revisa el nombre, saldo o fecha de la cuenta de dÃ©bito.');

   accountIds.add(a.id);

  }

 }

 const ids=new Set();

 for(const e of x.entries){

  const date=typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&validMonth(e.date.slice(0,7))&&new Date(e.date+'T12:00:00Z').toISOString().slice(0,10)===e.date;

  if(!keys(e,['id','type','description','amountCents','date','status','scope','category','shareBps','contributor','method','deleted'])||!id(e.id)||ids.has(e.id)||!['income','expense','contribution'].includes(e.type)||typeof e.description!=='string'||!e.description.trim()||e.description.length>160||!Number.isSafeInteger(e.amountCents)||e.amountCents<=0||e.amountCents>10_000_000_000||!date||!['confirmed','planned'].includes(e.status)||!['personal','household'].includes(e.scope)||!(Object.hasOwn(categories,e.category)||fundMovement(e.category))||!Number.isInteger(e.shareBps)||e.shareBps<0||e.shareBps>10000||!['alonso','fabiola'].includes(e.contributor)||!['cash','debit','transfer'].includes(e.method)||typeof e.deleted!=='boolean'||(e.type==='income'&&(e.scope!=='personal'||e.contributor!=='alonso'))||(e.type==='contribution'&&e.scope!=='household'))throw Error('Hay un movimiento incompleto o invÃ¡lido.');

  if(fundMovement(e.category)&&(e.type!=='expense'||e.scope!=='personal'||e.contributor!=='alonso'))throw Error('El movimiento del fondo debe ser personal.');

  ids.add(e.id);

 }

 for(const [purchase,a] of Object.entries(x.assignments))if(!id(purchase)||!keys(a,['scope','category','shareBps'])||!['personal','household','third_party'].includes(a.scope)||!Object.hasOwn(categories,a.category)||!Number.isInteger(a.shareBps)||a.shareBps<0||a.shareBps>10000)throw Error('Hay una clasificaciÃ³n de tarjeta invÃ¡lida.');

 for(const [month,c] of Object.entries(x.coverage))if(!validMonth(month)||!keys(c,['income','expenses'])||typeof c.income!=='boolean'||typeof c.expenses!=='boolean')throw Error('La revisiÃ³n del mes no es vÃ¡lida.');

 return x;

}

export function parseAmount(value){

 if(typeof value!=='string'||!/^\d{1,9}(\.\d{1,2})?$/.test(value.trim()))throw Error('Escribe un importe positivo con hasta dos decimales.');

 const [whole,fraction='']=value.trim().split('.'),amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));

 if(amount<=0||amount>10_000_000_000)throw Error('Revisa el importe.');return amount;

}

export function allocation(state,line){return state.assignments[line.id]||{scope:line.person===state.ownerPersonId&&state.ownerPersonId?'personal':'unassigned',category:'uncategorized',shareBps:5000};}

const personalPart=(amount,a)=>a.scope==='personal'?amount:a.scope==='household'?Math.round(amount*a.shareBps/10000):0;

export function financeSummary(state,month,cardReport,view='personal'){

 validateFinances(state);if(!validMonth(month)||!['personal','household','combined'].includes(view))throw Error('Periodo o vista invÃ¡lidos.');

 const included=a=>a.scope==='personal'?view!=='household':a.scope==='household';

 const amountFor=(amount,a)=>view==='personal'?personalPart(amount,a):amount;

 const lines=[],unassigned=[];let confirmedIncome=0,plannedIncome=0,contributionAlonso=0,contributionFabiola=0;

 for(const p of cardReport.lines){const a=allocation(state,p);if(a.scope==='unassigned'){unassigned.push(p);continue;}if(!included(a))continue;const value=amountFor(p.value,a);if(!value)continue;lines.push({id:p.id,source:'card',description:p.description,value,fullValue:p.value,category:a.category,scope:a.scope,status:'planned',estimate:!!p.estimate,kind:p.kind,verifiedAmount:!p.estimate&&!!(p.snapshot||p.adjusted),singlePurchase:p.terms===1&&!!p.start,card:p.card,shareBps:a.shareBps});}

 for(const e of state.entries.filter(e=>!e.deleted&&e.date.startsWith(month))){

  if(fundMovement(e.category))continue;

  if(e.type==='expense'){if(included(e)){const value=amountFor(e.amountCents,e);if(value)lines.push({...e,source:'entry',value,fullValue:e.amountCents});}continue;}

  if(e.type==='contribution'&&e.status==='confirmed'){if(e.contributor==='alonso')contributionAlonso+=e.amountCents;else contributionFabiola+=e.amountCents;}

  // Own contributions are internal: count only in the household funding view.

  const counts=e.type==='income'?view!=='household':view==='household'||(view==='combined'&&e.contributor==='fabiola');

  if(counts){if(e.status==='confirmed')confirmedIncome+=e.amountCents;else plannedIncome+=e.amountCents;}

 }

 const total=lines.reduce((s,p)=>s+p.value,0),confirmedExpense=lines.filter(p=>p.status==='confirmed').reduce((s,p)=>s+p.value,0),byCategory=Object.keys(categories).map(category=>({category,value:lines.filter(p=>p.category===category).reduce((s,p)=>s+p.value,0)})).filter(p=>p.value).sort((a,b)=>b.value-a.value);

 const coverage=state.coverage[month]||{income:false,expenses:false};

 return {lines,unassigned,total,confirmedExpense,plannedExpense:total-confirmedExpense,confirmedIncome,plannedIncome,margin:confirmedIncome-total,contributionAlonso,contributionFabiola,byCategory,coverage,complete:coverage.income&&coverage.expenses&&!!state.ownerPersonId&&!unassigned.length&&!cardReport.unknown.length&&!lines.some(p=>p.estimate||p.category==='uncategorized'),unknown:cardReport.unknown.length};

}

export function previousFinanceMonth(month){

 if(!validMonth(month)||month==='1900-01')return null;

 const [year,number]=month.split('-').map(Number);

 return number===1?(year-1)+'-12':year+'-'+String(number-1).padStart(2,'0');

}



export function spendingInsights(current,previous){

 const eligibleRecurring=line=>line.source==='card'&&line.kind==='recurring'&&line.verifiedAmount;

 const priorRecurring=new Map(previous.filter(eligibleRecurring).map(line=>[line.id,line]));

 const increases=[];

 const groups=new Map();

 for(const line of current){

  if(eligibleRecurring(line)){

   const prior=priorRecurring.get(line.id);

   if(prior&&line.fullValue>prior.fullValue&&line.value>prior.value){

    increases.push({kind:'increase',line,prior,total:line.value-prior.value});

   }

  }

  const isPurchase=line.source==='card'?line.kind==='normal'&&line.singlePurchase:line.status==='confirmed';

  if(!isPurchase||line.estimate||line.fullValue>30000||!['dining','shopping','other'].includes(line.category))continue;

  if(!groups.has(line.category))groups.set(line.category,[]);

  groups.get(line.category).push(line);

 }

 const groupsToReview=[];

 for(const [category,lines] of groups){

  const total=lines.reduce((sum,line)=>sum+line.value,0);

  if(lines.length>=3&&total>=30000)groupsToReview.push({kind:'small',category,lines,total});

 }

 increases.sort((a,b)=>b.total-a.total);

 groupsToReview.sort((a,b)=>b.total-a.total);

 // Show both patterns when present, then keep the list short.

 return [increases[0],groupsToReview[0],...[...increases.slice(1),...groupsToReview.slice(1)].sort((a,b)=>b.total-a.total)].filter(Boolean).slice(0,3);

}



export function financeBackup(state,ownerId){validateFinances(state);if(!ownerId)throw Error('Inicia sesiÃ³n para respaldar Finanzas.');return {format:'ct-finances',version:1,ownerId,exportedAt:new Date().toISOString(),finances:state};}

export function mergeFinanceBackup(state,backup,ownerId){

 validateFinances(state);if(!ownerId||!keys(backup,['format','version','ownerId','exportedAt','finances'])||backup.format!=='ct-finances'||backup.version!==1||backup.ownerId!==ownerId)throw Error('Elige un respaldo de Finanzas de esta misma cuenta.');validateFinances(backup.finances);

 const source=backup.finances,next=structuredClone(state),known=new Set(state.entries.map(e=>e.id));let added=0,conflicts=0;

 for(const e of source.entries){if(!known.has(e.id)){next.entries.push(structuredClone(e));added++;}else if(JSON.stringify(state.entries.find(x=>x.id===e.id))!==JSON.stringify(e))conflicts++;}

 for(const [k,v] of Object.entries(source.assignments)){if(!Object.hasOwn(next.assignments,k)){next.assignments[k]=structuredClone(v);added++;}else if(JSON.stringify(next.assignments[k])!==JSON.stringify(v))conflicts++;}

 for(const [k,v] of Object.entries(source.coverage)){if(!Object.hasOwn(next.coverage,k)){next.coverage[k]=structuredClone(v);added++;}}

 if(source.debitAccounts?.length){

  const accounts=next.debitAccounts??=[];

  for(const a of source.debitAccounts){

   const existing=accounts.find(x=>x.id===a.id);

   if(!existing){accounts.push(structuredClone(a));added++;}

   else if(['name','balanceCents','date'].some(k=>existing[k]!==a[k]))conflicts++;

  }

  next.debitAccounts=accounts;

 }

 if(!next.ownerPersonId&&source.ownerPersonId){next.ownerPersonId=source.ownerPersonId;added++;}

 validateFinances(next);return {next,added,conflicts};

}

