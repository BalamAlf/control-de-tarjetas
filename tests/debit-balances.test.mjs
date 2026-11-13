import test from 'node:test';
import assert from 'node:assert/strict';
import {debitSummary,emptyFinances,financeSummary,fundSummary,parseDebitBalance,validateFinances,financeBackup,mergeFinanceBackup} from '../app/household.js';

const bank={id:'debit-1',name:'Débito de prueba',balanceCents:125001,date:'2026-11-13'};
const state={...emptyFinances(),debitAccounts:[bank,{...bank,id:'debit-2',balanceCents:0}]};
test('El saldo disponible no se convierte en ingreso, gasto, ahorro ni emergencia',()=>{
 const report={lines:[],unknown:[]};
 assert.equal(debitSummary(validateFinances(state)).total,125001);
 assert.equal(parseDebitBalance('0.00'),0);
 assert.deepEqual(financeSummary(state,'2026-11',report),financeSummary(emptyFinances(),'2026-11',report));
 assert.deepEqual(fundSummary(state,'2026-11'),fundSummary(emptyFinances(),'2026-11'));
});
test('Los saldos fechados se validan y el respaldo no pisa un saldo actualizado',()=>{
 for(const accounts of [[bank,bank],[{...bank,date:'2026-02-31'}],[{...bank,balanceCents:-1}],[{...bank,balanceCents:1.5}]])assert.throws(()=>validateFinances({...state,debitAccounts:accounts}));
 const current={...state,debitAccounts:[{...bank,balanceCents:80}]};
 const {next,added,conflicts}=mergeFinanceBackup(current,financeBackup(state,'owner'),'owner');
 assert.equal(added,1);assert.equal(conflicts,1);assert.equal(debitSummary(next).total,80);
});
