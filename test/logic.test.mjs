import { test } from 'node:test';
import assert from 'node:assert/strict';
import { giftGiver, madridDate, selectMissions } from '../src/logic.mjs';
test('24 días reparten doce regalos a cada persona, empiece quien empiece',()=>{for(const first of [0,1]){const days=Array.from({length:24},(_,i)=>giftGiver(i+1,first));assert.equal(days.filter(n=>n===0).length,12);assert.equal(days.filter(n=>n===1).length,12);assert.equal(days[0],first);}});
test('el cambio de día usa Madrid, no la zona horaria del servidor',()=>{assert.equal(madridDate(new Date('2026-11-30T23:05:00Z')),'2026-12-01');assert.equal(madridDate(new Date('2026-11-30T22:59:00Z')),'2026-11-30');});
test('selección sin duplicados e incluyendo las categorías disponibles',()=>{const settings={count:3,categories:['Cariño','Risas','Movimiento'],missions:Array.from({length:12},(_,i)=>({id:String(i),category:['Cariño','Risas','Movimiento'][i%3]}))};for(let n=0;n<100;n++){const chosen=selectMissions(settings);assert.equal(chosen.length,3);assert.equal(new Set(chosen.map(m=>m.id)).size,3);assert.equal(new Set(chosen.map(m=>m.category)).size,3);}});
