import { randomInt } from 'node:crypto';
export function madridDate(date = new Date()) { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', year:'numeric', month:'2-digit', day:'2-digit' }).format(date); }
export function giftGiver(day, first) { return (first + day - 1) % 2; }
export function selectMissions(settings) {
  const pool = [...settings.missions];
  for (let i=pool.length-1;i>0;i--) { const j=randomInt(i+1); [pool[i],pool[j]]=[pool[j],pool[i]]; }
  const chosen = [];
  for (const category of settings.categories) { const m = pool.find(m=>m.category===category); if (m && chosen.length<settings.count) chosen.push(m); }
  for (const m of pool) if (chosen.length<settings.count && !chosen.includes(m)) chosen.push(m);
  return chosen;
}
