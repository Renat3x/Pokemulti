const $ = id => document.getElementById(id);
const KEYS = ['hp','atk','def','spatk','spdef','spd'];
const LABEL = {hp:'HP',atk:'ATK',def:'DEF',spatk:'Sp.ATK',spdef:'Sp.DEF',spd:'SPD'};
const EXP = {hp:.95,atk:.8,def:.8,spatk:.8,spdef:.8,spd:.95};
const POT = [1,1.05,1.10,1.25,2];
const SPRITE = (id,shiny)=>`assets/sprites/${shiny?'shiny/':''}${id}.png`;

const f = (n,d=2)=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const fi = n=>Math.round(n).toLocaleString('pt-BR');
const num = s=>parseFloat(String(s).replace(/\./g,m=>/\.\d{3}(?!\d)/.test(s)&&!/,/.test(s)?'':'.').replace(',','.'));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* ---------- zoom do conteúdo (botões A− / A+, de 10 em 10%) ---------- */
(function(){
  const menos=$('zoomMenos'), mais=$('zoomMais');
  if(!menos||!mais) return;
  let z=100;
  try{ const s=+localStorage.getItem('pk_zoom'); if(s>=70&&s<=160) z=Math.round(s/10)*10; }catch(_){}
  function aplicar(novo){
    z=clamp(novo,70,160);
    document.body.style.zoom=z/100;
    menos.disabled=z<=70; mais.disabled=z>=160;
    try{ localStorage.setItem('pk_zoom',String(z)); }catch(_){}
  }
  menos.addEventListener('click',()=>aplicar(z-10));
  mais.addEventListener('click',()=>aplicar(z+10));
  aplicar(z);
})();

/* ---------- cálculo ---------- */
function calcStats(p){
  const out={};
  for(const k of KEYS){
    out[k]=Math.round((p.base[k]+p.refine[k]+2*p.iv[k]) * p.level/100 * Math.pow(p.q,EXP[k]) * POT[p.pot-1] * (p.shiny?3:1) * (p.legend?4:1));
  }
  return out;
}
const sum = o=>KEYS.reduce((a,k)=>a+o[k],0);
const s100 = p => sum(calcStats({...p,level:100}));

/* ---------- nota (0–10 dentro da espécie) ---------- */
// nota = 10 × (score − pior) ÷ (melhor − pior); pior = IV 1 + q0,8 + P1; melhor = IV 32 + q1,8 + P5 + shiny — da própria espécie (base atual com refino).
const BANDS=[['Extremamente Fraco','#9aa3b2'],['Fraco','#ff5d5d'],['Mediano','#ff9a3d'],['Razoável','#3ddc84'],['Bom','#8be36b'],['Forte','#27f27a'],['Poderoso','#c58bff'],['Mítico','#9b59ff'],['Lendário','#ffb3d9'],['Divino','#ff6ec7']];
const bandIdx = n=>clamp(Math.ceil(n-1e-9)-1,0,9);
const effBase = p=>{const b={};KEYS.forEach(k=>b[k]=p.base[k]+p.refine[k]);return b};
// o modelo da nota (calibração), o histórico e a validação ficam em calculator-acervo.js
/* ---------- probabilidades ---------- */
const QBANDS=[[.8,.9,5],[.9,1,5],[1,1.1,34],[1.1,1.2,20],[1.2,1.3,10],[1.3,1.4,10],[1.4,1.5,10],[1.5,1.6,5],[1.7,1.8,.67],[1.8,1.8,.29]];
function pQualAtLeast(q){
  let p=0;
  for(const [lo,hi,pr] of QBANDS){
    if(lo===hi){ if(lo>=q) p+=pr; }
    else if(lo>=q) p+=pr;
    else if(hi>q) p+=pr*(hi-q)/(hi-lo);
  }
  return p;
}
const IVDIST=(()=>{let d=[1];for(let i=0;i<6;i++){const n=new Array(d.length+32).fill(0);d.forEach((v,s)=>{for(let k=1;k<=32;k++)n[s+k]+=v/32});d=n}return d})();
const pIvAtLeast = s => IVDIST.reduce((a,v,i)=>i>=s?a+v:a,0)*100;
function qualTier(q){return q<1?'Fraca':q<1.1?'Comum':q<1.3?'Incomum':q<1.5?'Rara':q<1.6?'Épica':'Lendária'}

/* ---------- espécies (PokeAPI) ---------- */
const TYPECOL={normal:'#8a8a6e',fire:'#e8622a',water:'#3d8ee8',electric:'#c9a015',grass:'#4aa84a',ice:'#5bbcc4',fighting:'#b03a30',poison:'#8e3f9e',ground:'#b8964a',flying:'#7f8fe0',psychic:'#e0507f',bug:'#8a9a1a',rock:'#9a8a36',ghost:'#65508f',dragon:'#5a3fe0',dark:'#5a4a40',steel:'#7f8fa0',fairy:'#e07fb0'};
let SPECIES=[]; const pokeCache=new Map();
let cur={id:null,name:'',types:[],base:null};
const pretty=n=>n.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
// Dados 100% locais (data/species.js e assets/sprites): nenhuma requisição sai do app.
const POKE_ROWS=(typeof window!=='undefined'&&window.POKE_DATA)||[];
const POKE_BY_ID=new Map(POKE_ROWS.map(r=>[r[0],r])), POKE_BY_NAME=new Map(POKE_ROWS.map(r=>[r[1],r]));
async function loadList(){
  SPECIES=POKE_ROWS.map(r=>({id:r[0],name:r[1]}));
  if(!SPECIES.length) $('species').placeholder='dados de espécies não encontrados — preencha os stats-base manualmente';
}
async function buscarEspecie(idOrName){
  if(pokeCache.has(idOrName)) return pokeCache.get(idOrName);
  const r=typeof idOrName==='number'||/^\d+$/.test(String(idOrName))?POKE_BY_ID.get(+idOrName):POKE_BY_NAME.get(String(idOrName));
  if(!r) throw new Error('404');
  const base={}; KEYS.forEach((k,i)=>base[k]=r[2][i]);
  const o={id:r[0],name:r[1],types:r[3],base};
  pokeCache.set(idOrName,o); pokeCache.set(o.id,o); pokeCache.set(o.name,o); return o;
}async function pickSpecies(idOrName){
  try{
    const p=await buscarEspecie(idOrName);
    cur={...p};
    $('species').value=pretty(p.name);
    KEYS.forEach(k=>$('b_'+k).value=p.base[k]);
    // estágio automático: tem evolução pela frente? (dados embutidos em data/evolution.js)
    try{ const ev=(window.POKE_EVO||[]).some(r=>r[1]===p.id); $('stage').value=ev?'mid':'final'; }catch(e){}
    updateSprite(); refreshRefTotal(); return true;
  }catch(e){ return false; }
}
function updateSprite(){
  const img=$('spimg');
  if(cur.id){ img.hidden=false; img.src=SPRITE(cur.id,$('shiny').checked); } else img.hidden=true;
  $('spmeta').innerHTML=(cur.types||[]).map(t=>`<span class="tag" style="background:${TYPECOL[t]||'#556'}">${t}</span>`).join('');
}
/* autocomplete */
let ddSel=-1;
function showDD(){
  const q=$('species').value.trim().toLowerCase().replace(/\s+/g,'-'); const dd=$('dd');
  if(!q||!SPECIES.length){dd.style.display='none';return}
  const a=SPECIES.filter(s=>s.name.startsWith(q)), b=SPECIES.filter(s=>!s.name.startsWith(q)&&s.name.includes(q));
  const list=[...a,...b].slice(0,8); ddSel=list.length?0:-1;
  dd.innerHTML=list.map((s,i)=>`<div data-id="${s.id}" class="${i===0?'sel':''}"><img loading="lazy" src="${SPRITE(s.id)}" alt=""><span>${pretty(s.name)}</span><span class="muted">#${s.id}</span></div>`).join('');
  dd.style.display=list.length?'block':'none';
}
$('species').addEventListener('input',showDD);
$('species').addEventListener('keydown',e=>{
  const items=[...$('dd').children]; if(!items.length||$('dd').style.display==='none') return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();ddSel=(ddSel+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items.forEach((x,i)=>x.classList.toggle('sel',i===ddSel))}
  else if(e.key==='Enter'){e.preventDefault();const it=items[ddSel];if(it){$('dd').style.display='none';pickSpecies(+it.dataset.id)}}
  else if(e.key==='Escape') $('dd').style.display='none';
});
$('dd').addEventListener('mousedown',e=>{const d=e.target.closest('[data-id]');if(d){$('dd').style.display='none';pickSpecies(+d.dataset.id)}});
document.addEventListener('click',e=>{if(!e.target.closest('.sp')) $('dd').style.display='none'});

/* ---------- leitura da UI ---------- */
function refreshRefTotal(){ $('refTotal').value=['hp','atk','def','spatk','spdef'].reduce((a,k)=>a+(+$('r_'+k).value||0),0); }
function readParams(){
  const p={base:{},refine:{},iv:{}};
  KEYS.forEach(k=>{
    p.base[k]=+$('b_'+k).value||0;
    p.refine[k]=k==='spd'?0:(+$('r_'+k).value||0);
    p.iv[k]=clamp(+$('iv_'+k).value||1,1,32);
  });
  p.level=Math.max(1,+$('level').value||1);
  p.q=clamp(parseFloat(String($('qual').value).replace(',','.'))||1,0.8,1.8);
  p.pot=+$('pot').value; p.shiny=$('shiny').checked; p.legend=$('legend').checked;
  return p;
}
function roleOf(p,sel){
  if(sel===undefined) sel=$('role').value;
  if(sel!=='auto') return {role:sel,auto:false,ambiguous:false};
  const a=p.base.atk+p.refine.atk, s=p.base.spatk+p.refine.spatk;
  return {role:a>=s?'fisico':'elemental',auto:true,ambiguous:Math.abs(a-s)<=10};
}

/* ---------- avaliação ---------- */
function analisar(p,opt){
  const stats=calcStats(p), total=sum(stats), s=s100(p), m=model();
  const ivSum=KEYS.reduce((a,k)=>a+p.iv[k],0);
  const R=roleOf(p,opt.role), keyStats=R.role==='elemental'?['spatk','spd']:['atk','spd'];
  const wasted=R.role==='elemental'?'atk':'spatk';
  const final=opt.final, target=final?3.5:2.9;

  const estCur=estNota(p,m); let nota=clamp(estCur+(opt.offset||0),0,10), notaOfficial=false;
  if(opt.official!=null){ nota=opt.official; notaOfficial=true; }
  const notaAt=pp=>clamp(estNota(pp,m)+(nota-estCur),0,10);

  const checks=[]; const tips=[];
  // 1 nota
  if(p.legend) checks.push({s:'ok',t:'① Nota',d:'Lendário/Mítico não tem nota (×4 em todos os stats passa do topo da régua) — sempre vale guardar.'});
  else {
  const nTxt=f(nota,2)+(notaOfficial?' (oficial)':' (≈ estimada)');
  if(nota>=target) checks.push({s:'ok',t:'① Nota',d:`${nTxt} — atinge a referência de ${f(target,1)}+ para ${final?'forma final':'1ª/2ª evo'}.`});
  else if(nota>=2.9&&final) checks.push({s:'warn',t:'① Nota',d:`${nTxt} — abaixo de 3,5. Pra forma final é limítrofe; só serve se você aceitar um pokémon mediano.`});
  else if(nota>=2.9) checks.push({s:'warn',t:'① Nota',d:`${nTxt} — passa de 2,9, mas confira se ele chega na forma final.`});
  else checks.push({s:'bad',t:'① Nota',d:`${nTxt} — abaixo do mínimo de 2,9.`});
  }
  // 2 qualidade
  const pq=pQualAtLeast(p.q);
  const qInfo=`${f(p.q,3)} (${qualTier(p.q)}; só ${f(pq,pq<1?2:1)}% nascem com isso ou mais).`;
  const ivGreat=ivSum>=150&&keyStats.every(k=>p.iv[k]>=24);
  let qStatus;
  if(p.q>=1.6){ qStatus='ok'; checks.push({s:'ok',t:'② Qualidade',d:'Qualidade '+qInfo}); }
  else if(p.shiny){ qStatus='ok'; checks.push({s:'ok',t:'② Qualidade',d:`Qualidade ${qInfo} Abaixo de 1,6, mas o shiny (×3) salva.`}); }
  else if(p.pot>=4&&ivGreat){ qStatus='warn'; checks.push({s:'warn',t:'② Qualidade',d:`Qualidade ${qInfo} Abaixo de 1,6, salvo por P${p.pot} + IVs muito bons.`}); }
  else{ qStatus='bad'; checks.push({s:'bad',t:'② Qualidade',d:`Qualidade ${qInfo} Abaixo de 1,6 só é usável com P4+ e IVs muito bons (soma ≥150 e IV-chave ≥24) ou shiny.`}); }
  // 3 IVs
  const pIv=pIvAtLeast(ivSum);
  const kmin=Math.min(...keyStats.map(k=>p.iv[k]));
  const ivTxt=`Soma ${ivSum}/192 (top ${f(pIv,pIv<1?2:1)}%). `;
  let ivS='ok',ivD;
  if(ivSum<120){ivS='bad';ivD=ivTxt+'Soma baixa (<120).'}
  else if(ivSum<140){ivS='warn';ivD=ivTxt+'Soma mediana (120–139).'}
  else ivD=ivTxt+'Soma boa (140+).';
  if(kmin<16){ivS='bad';ivD+=` Mas IV-chave baixo: ${keyStats.map(k=>LABEL[k]+' '+p.iv[k]).join(' / ')}.`}
  else if(kmin<24){if(ivS==='ok')ivS='warn';ivD+=` Distribuição: ${keyStats.map(k=>LABEL[k]+' '+p.iv[k]).join(' / ')} — ideal ≥24 nos dois.`}
  else ivD+=` Distribuição ótima: ${keyStats.map(k=>LABEL[k]+' '+p.iv[k]).join(' / ')}.`;
  checks.push({s:ivS,t:'③ IVs',d:ivD});
  // 4 potência
  const pp=[0,74.5,20,5,.5,.005][p.pot];
  const potMult=POT[p.pot-1];
  if(p.pot>=4) checks.push({s:'ok',t:'④ Potência',d:`P${p.pot} (×${f(potMult,2)}, ${f(pp,3)}% dos nascimentos) — muito valiosa.`});
  else if(p.pot===3) checks.push({s:'ok',t:'④ Potência',d:`P3 (×1,10, 5% dos nascimentos) — ajuda.`});
  else checks.push({s:'info',t:'④ Potência',d:`P${p.pot} (×${f(potMult,2)}) — bônus pequeno/nenhum; não decide sozinha.`});
  // 5 shiny
  checks.push(p.shiny?{s:'ok',t:'⑤ Shiny',d:'Shiny: ×3 em todos os stats — sempre valioso.'}:{s:'info',t:'⑤ Shiny',d:'Não é shiny (sem bônus).'});
  // papel
  const roleName=R.role==='elemental'?'elemental':'físico';
  const roleIs=`Papel ${R.auto?'detectado pelos stats-base':'escolhido'}: <b>${roleName}</b> (precisa de ${keyStats.map(k=>LABEL[k]).join(' + ')}).`+(R.ambiguous?' ⚠️ ATK e Sp.ATK base são parecidos — confira o papel real pelos golpes.':'');
  let roleS='ok', roleD;
  if(kmin<16){roleS='bad';roleD=roleIs+` Os IVs não caíram nos stats certos (${keyStats.map(k=>LABEL[k]+' '+p.iv[k]).join(' / ')}).`}
  else if(kmin<24){roleS='warn';roleD=roleIs+` IVs-chave ok, mas não ótimos (${keyStats.map(k=>LABEL[k]+' '+p.iv[k]).join(' / ')}).`}
  else roleD=roleIs+` IVs-chave bons (${keyStats.map(k=>LABEL[k]+' '+p.iv[k]).join(' / ')}).`;
  if(p.iv[wasted]>=28&&kmin<24) roleD+=` Repare: ${LABEL[wasted]} tem IV ${p.iv[wasted]}, mas esse stat não é usado.`;
  checks.push({s:roleS,t:'⚔️ Regra de combate',d:roleD,html:true});

  // veredito
  const bad=checks.filter(c=>c.s==='bad'), warn=checks.filter(c=>c.s==='warn');
  let v;
  if(p.shiny||p.pot===5||p.legend) v='green';
  else if(bad.length>=2) v='red';
  else if(bad.length===1) v=(bad[0].t.includes('Nota')||bad[0].t.includes('Qualidade'))?'red':'yellow';
  else v=warn.length<=1?'green':'yellow';
  const VT={green:['🟢 Que achado!','Esse veio pronto pra batalha. Pode escalar ele!'],yellow:['🟡 Dá pro gasto','Segura o tranco, mas tem um porém. Olha aí embaixo.'],red:['🔴 Melhor trocar','Esse não compensa treinar. Bom pra negociar ou se desfazer.']};
  if(p.shiny&&v==='green') VT.green[1]='Brilhou! Shiny vale ×3, nunca solte.';
  if(p.pot===5&&!p.shiny&&v==='green') VT.green[1]='P5 na mão: ×2 e 1 em 20 mil. Tesouro!';

  // dicas
  if(!final&&!p.legend) tips.push('Evoluir sempre sobe a nota (piso: +0,1 por evolução), então a nota de uma forma intermediária é só o mínimo.');
  if(!p.legend&&nota<target){
    const need=bisectQ(p,target,notaAt);
    if(need===null) tips.push(`Nota ${f(nota,2)} < ${f(target,1)}: nem com qualidade 1,8 chegaria (com esses IVs/potência). Só um reroll completo resolve.`);
    else if(need>p.q+0.001) tips.push(`Nota ${f(nota,2)} < ${f(target,1)}: precisaria de qualidade ≈ <b>${f(need,2)}</b> (com os mesmos IVs e potência) — reroll de qualidade.`);
  }
  if(qStatus==='bad'){
    const faltam=[]; if(p.pot<4) faltam.push('potência P4+'); if(ivSum<150) faltam.push('soma de IV ≥150'); if(kmin<24) faltam.push(`IV ≥24 em ${keyStats.map(k=>LABEL[k]).join(' e ')}`);
    tips.push(`Qualidade ${f(p.q,3)} < 1,6: só se salvaria com shiny, ou ${faltam.length?faltam.join(' + '):'reroll de qualidade'}${faltam.length?'':''}. Senão, o caminho é reroll de qualidade (≥1,6).`);
  }
  if(kmin<24){
    keyStats.filter(k=>p.iv[k]<24).forEach(k=>tips.push(`IV de ${LABEL[k]} é ${p.iv[k]} — pra ${roleName} o ideal é ≥24 (cada ponto vale +2 de base no stat).`));
  }
  if(ivSum<140) tips.push(`Soma de IV ${ivSum}: abaixo de 140 (piso do starter). Procure uma versão com mais IV.`);
  if(p.pot<4&&!p.shiny&&v!=='green') tips.push(`Potência P${p.pot}: um P4 daria ×1,25 e um P5 ×2 em tudo — mas é questão de sorte na captura.`);
  if(!p.shiny&&v==='green'&&tips.length===0) tips.push('Sem pendências nos critérios. Se for investir, refine os stats-chave (+1 custa 500 pedras; cresce em cubo).');
  if(!tips.length) tips.push('Nada crítico faltando — avalie se o time precisa dele.');

  return {p,stats,total,s,nota,notaOfficial,v,VT,checks,tips,R,keyStats,ivSum,m,estCur,final};
}

// opções da avaliação atual (lê estágio, papel e nota oficial da tela)
function currentOptions(p){
  const official=(window.__officialNota!=null && window.__officialFor===JSON.stringify([p.level,p.q,p.pot,p.iv]))?window.__officialNota:null;
  return {final:$('stage').value==='final', role:$('role').value, official};
}
let ULTIMO=null;
function evaluate(registrar){
  const p=readParams();
  if(!KEYS.every(k=>p.base[k]>0)){
    mostrarAviso('Escolha a espécie: digite o nome e clique na lista (ou preencha os stats-base em "Stats-base e refino").'); return;
  }
  const opt=currentOptions(p);
  const o=analisar(p,opt);
  ULTIMO={o,opt};
  render(o);
  if(registrar===true && typeof addHistory==='function') addHistory(o,opt);
}
function bisectQ(p,target,notaAt){
  if(notaAt({...p,q:1.8})<target) return null;
  let lo=0.8,hi=1.8; for(let i=0;i<30;i++){const mid=(lo+hi)/2; if(notaAt({...p,q:mid})>=target) hi=mid; else lo=mid}
  return hi;
}

/* ---------- render ---------- */
function render(o){
  const {p,stats,total,s,nota,notaOfficial,v,VT,checks,tips,R,keyStats,ivSum,m}=o;
  $('result').style.display='block'; $('empty').style.display='none';
  $('verdict').className='verdict '+v;
  $('verdict').innerHTML=`${cur.id?`<img src="${SPRITE(cur.id,p.shiny)}" alt="">`:''}
    <div><div class="vt">${VT[v][0]}</div><div class="vs"><b>${cur.name?pretty(cur.name):'Pokémon'}</b>${cur.types.length?' · '+cur.types.map(t=>t.toUpperCase()).join('/'):''} · Nv ${p.level} · P${p.pot}${p.shiny?' · ✨ Shiny':''}<br>${VT[v][1]}</div></div>
    <div class="notaBox">${p.legend?`<b style="color:#ff6ec7">INESTIMÁVEL</b><small>Lendário/Mítico: ×4 passa do topo da régua</small>`:(()=>{const bi=bandIdx(nota),[bn,bc]=BANDS[bi];return `<b style="color:${bc}">${notaOfficial?'':'≈ '}${f(nota,notaOfficial?3:2)}</b><small>nota / 10 ${notaOfficial?'(oficial)':'(estimada)'}<br><span style="color:${bc}">${bn}</span>${bi<9?` · faltam ${f(bi+1-nota,2)} p/ ${BANDS[bi+1][0]}`:''}</small>`})()}</div>`;
  const ST={ok:'OK',warn:'ALERTA',bad:'RUIM',info:'INFO'};
  $('checks').innerHTML=checks.map(c=>`<li class="${c.s}"><span class="tag tg">${c.t}</span><span class="d">${c.html?c.d:esc(c.d)}</span><span class="st">${ST[c.s]}</span></li>`).join('');
  const max=Math.max(...KEYS.map(k=>stats[k]));
  $('stats').innerHTML=KEYS.map(k=>{
    const iv=p.iv[k], cls=iv>=28?'iv-hi':iv>=22?'iv-ok':iv<16?'iv-lo':'iv-mid';
    const key=keyStats.includes(k);
    return `<div class="tile ${key?'key':''}"><div class="l">${key?'★ ':''}${LABEL[k].toUpperCase()}</div><div class="v">${fi(stats[k])}</div><div class="iv ${cls}">IV ${iv}</div><div class="tr"><div class="fill" style="width:${stats[k]/max*100}%"></div></div></div>`;
  }).join('');
  $('stats').insertAdjacentHTML('beforeend',`<div class="note" style="grid-column:1/-1;margin:2px 0 0">★ = stats-chave do papel (${R.role==='elemental'?'elemental':'físico'}). IV: dourado ≥28 · verde ≥22 · vermelho &lt;16.</div>`);
  $('chips').innerHTML=[
    ['Soma dos stats (Nv '+p.level+')',fi(total)],['Soma no Nv 100',fi(s)],['HP de combate',fi(Math.max(24,Math.round(stats.hp*12)))],
    ['Multiplicador',`×${f(POT[p.pot-1]*(p.shiny?3:1)*(p.legend?4:1),2)}`],['Refino',`+${+$('refTotal').value}`+(+$('refTotal').value?` (${fi(KEYS.reduce((a,k)=>a+500*Math.pow(p.refine[k],3),0))} pedras)`:'')]
  ].map(([a,b])=>`<span class="chip">${a}: <b>${b}</b></span>`).join('');
  $('tips').innerHTML=tips.map(t=>`<li>${t}</li>`).join('');
  if(typeof extrasAfterRender==='function') extrasAfterRender(o);
  if(innerWidth<=980) $('result').scrollIntoView({behavior:'smooth',block:'start'});
}
const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

/* ---------- importar ficha ---------- */
function parseSheet(raw){
  let t=raw.replace(/\r/g,'').replace(/\u00a0/g,' ').replace(/SP\.?\s*ATK/gi,'SPATK').replace(/SP\.?\s*DEF/gi,'SPDEF');
  const flat=t.replace(/\s+/g,' '), out={iv:{},cur:{},base:{},refine:{}}; let m;
  if(m=flat.match(/Nv\.?\s*([\d.]+)/i)) out.level=+m[1].replace(/\./g,'');
  if(m=flat.match(/POT[ÊE]NCIA\s*P\s?([1-5])/i)) out.pot=+m[1]; else if(m=flat.match(/\bP([1-5])\b/)) out.pot=+m[1];
  if(m=flat.match(/QUALIDADE\s*(\d[.,]\d+)/i)) out.q=parseFloat(m[1].replace(',','.'));
  const re=/\b(HP|ATK|DEF|SPATK|SPDEF|SPD)\s+([\d.]+)\s*[^\w\s]{0,3}\s*IV\s*(\d+)/gi;
  while(m=re.exec(flat)){const k=m[1].toLowerCase(); if(!(k in out.iv)){out.iv[k]=+m[3];out.cur[k]=+m[2].replace(/\./g,'')}}
  // stats-base já vêm COM o refino somado; "+N" colado ao stat = refino; "·" seguido de "+1" = botão de refinar (refino 0)
  const bi=flat.search(/STATS-BASE/i);
  if(bi>=0){const sub=flat.slice(bi),re2=/\b(HP|ATK|DEF|SPATK|SPDEF|SPD)\s+(\d+)\s*(?:·\s*(?:\+\d+)?|\+(\d+))?/gi;
    while(m=re2.exec(sub)){const k=m[1].toLowerCase(); if(!(k in out.base)){out.base[k]=+m[2]; out.refine[k]=k==='spd'?0:(m[3]?+m[3]:0)}}}
  if(m=flat.match(/ESP[ÉE]CIE\s*#\s*([\d.]+)/i)) out.dex=+m[1].replace(/\./g,'');
  if(m=flat.match(/IDENTIDADE\s*#\s*(\d[\d.]*)/i)) out.ident=m[1].replace(/\./g,'');
  // SEMPRE a espécie, nunca o nome do pokémon: em alguns mapas (ex.: Outland) o pokémon tem outro nome,
  // como "Magma Magcargo" (espécie: Magcargo). A linha "Espécie: ..." manda; o título da ficha é só o apelido.
  const limparNome=s=>String(s).replace(/\s+[A-Z]{3,}\b.*$/,'').replace(/[·•|].*$/,'').trim();
  const names=[]; out.nLinha=0;
  for(const l of t.split('\n')){ const mm=l.trim().match(/^Esp[ée]cie:\s*(.+)$/i); if(mm){ names.push(limparNome(mm[1])); out.nLinha=1; break; } }
  if(!names.length && (m=flat.match(/Esp[ée]cie:\s*(.+?)\s+(?:[A-Z]{3,}\b)/))){ names.push(limparNome(m[1])); out.nLinha=1; }
  if(m=flat.match(/ESP[ÉE]CIE\s*#\s*[\d.]+\s+([A-Za-zÀ-ÿ'. -]+?)(?:\s+[A-Z]{3,}\b|$)/)) names.push(limparNome(m[1]));
  // sem "Espécie:" na ficha o pokémon não tem apelido: a 1ª linha é a espécie.
  if(!names.length){ const l1=t.split('\n').map(x=>x.trim()).filter(Boolean)[0]; if(l1) names.push(l1.split('·')[0].trim()); }
  out.names=names;
  if(m=flat.match(/(\d[.,]\d{3})\s*\/\s*10[.,]0/)) out.nota=parseFloat(m[1].replace(',','.'));
  out.shinyText=/\bshiny\b/i.test(flat);
  return out;
}
// "Mr. Mime" -> mr-mime, "Farfetch'd" -> farfetchd, "Nidoran♀" -> nidoran-f
const slug=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/♀/g,'-f').replace(/♂/g,'-m').replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
// resolve um nome (espécie) para a espécie do banco. Tolera palavras a mais, como o nome de mapa
// ("magma-magcargo" -> "magcargo", "magcargo-outland" -> "magcargo").
async function porNome(nm){
  {
    const key=slug(nm);
    if(!key) return false;
    if(!key.startsWith('mega-')){
      const tk=key.split('-'), tent=[key];
      for(let i=1;i<tk.length;i++) tent.push(tk.slice(i).join('-'));
      for(let i=tk.length-1;i>=1;i--) tent.push(tk.slice(0,i).join('-'));
      if(key==='nidoran') tent.push('nidoran-f');
      for(const k of tent){ const hit=POKE_BY_NAME.get(k); if(hit&&await pickSpecies(hit[0])) return true; }
      return false;
    }
    if(key.startsWith('mega-')){
      const rest=key.slice(5);
      const xy=rest.match(/^(.+)-([xy])$/); if(xy){ try{ const p=await buscarEspecie(xy[1]+'-mega-'+xy[2]); cur={...p,name:key}; $('species').value=pretty(key); updateSprite(); return true;}catch(e){} }
      try{ const p=await buscarEspecie(rest+'-mega'); cur={...p,name:key}; $('species').value=pretty(key); updateSprite(); return true;}catch(e){}
      const b=SPECIES.find(s=>s.name===rest);
      if(b){ try{const p=await buscarEspecie(b.id); cur={id:null,name:key,types:p.types,base:null}; $('species').value=pretty(key); updateSprite(); return true}catch(e){} }
      cur={id:null,name:key,types:[],base:null}; $('species').value=pretty(key); updateSprite(); return true;
    }
  }
  return false;
}
// ordem: linha "Espécie:" da ficha > número da Pokédex > demais nomes (nunca o título/apelido)
async function findSpecies(d){
  const n=d.nLinha||0;
  for(const nm of d.names.slice(0,n)) if(await porNome(nm)) return true;
  if(d.dex&&d.dex<=1025&&await pickSpecies(d.dex)) return true;
  for(const nm of d.names.slice(n)) if(await porNome(nm)) return true;
  return false;
}
async function importSheet(){
  const st=$('pasteStatus'); st.className=''; const raw=$('paste').value.trim();
  if(!raw){st.textContent='Cole a ficha primeiro.';return}
  const d=parseSheet(raw); const got=[];
  window.__ident=d.ident||'';
  if(!SPECIES.length) await loadList();
  const ok=await findSpecies(d);
  if(ok) got.push('espécie '+pretty(cur.name)); else got.push('⚠ espécie não reconhecida (escolha manualmente)');
  if(d.level){$('level').value=d.level;got.push('nível '+fi(d.level))}
  if(d.pot){$('pot').value=d.pot;got.push('P'+d.pot)}
  if(d.q){setQual(d.q);got.push('qualidade '+f(d.q,3))}
  const ivKeys=Object.keys(d.iv); ivKeys.forEach(k=>$('iv_'+k).value=d.iv[k]);
  if(ivKeys.length===6) got.push('6 IVs'); else got.push(`⚠ só ${ivKeys.length}/6 IVs lidos — copie a ficha inteira, do nome do pokémon até a palavra "fixo"`);
  // base (com refino somado) / refino
  if(Object.keys(d.base).length>=6){
    KEYS.forEach(k=>{ $('r_'+k).value=d.refine[k]||0; $('b_'+k).value=d.base[k]-(d.refine[k]||0); });
    refreshRefTotal(); got.push('refino +'+$('refTotal').value);
  } else if(!ok||!cur.base){ got.push('⚠ stats-base não encontrados — copie a ficha do nome do pokémon até a palavra "fixo"'); }
  // shiny: confere pelo HP da ficha
  let shiny=d.shinyText;
  const p=readParams();
  if(d.cur.hp&&KEYS.every(k=>p.base[k]>0)){
    const a=calcStats({...p,shiny:false}).hp, b=calcStats({...p,shiny:true}).hp;
    shiny=Math.abs(b-d.cur.hp)<Math.abs(a-d.cur.hp);
  }
  $('shiny').checked=shiny; updateSprite(); if(shiny) got.push('✨ shiny');
  // confere cálculo
  let warn='';
  if(Object.keys(d.cur).length===6&&KEYS.every(k=>p.base[k]>0)){
    const calc=calcStats(readParams()); const bad=KEYS.filter(k=>Math.abs(calc[k]-d.cur[k])>Math.max(2,d.cur[k]*0.005));
    warn=bad.length?` ⚠ stats calculados diferem da ficha em ${bad.map(k=>LABEL[k]).join(', ')} — revise refino/shiny.`:' ✔ cálculo bate com os stats da ficha.';
  }
  // nota oficial → calibra
  window.__officialNota=null;
  if(d.nota!=null){
    const pr=readParams();
    window.__officialNota=d.nota; window.__officialFor=JSON.stringify([pr.level,pr.q,pr.pot,pr.iv]);
    got.push('nota oficial '+f(d.nota,3)+' (entra no histórico e na calibração)');
  }
  st.className=got.some(g=>g.startsWith('⚠'))?'err':'good';
  st.textContent='Importado: '+got.join(' · ')+'.'+warn;
  evaluate(true);
}
function setQual(q){ $('qual').value=q; $('qualR').value=q; }

/* ---------- eventos ---------- */
// aviso dentro da página (sem alert, que atrapalha dentro do app)
function mostrarAviso(msg){
  const st=$('pasteStatus'); st.className='err'; st.textContent=msg;
  $('species').focus(); $('species').scrollIntoView({block:'center'});
}
// se o nome foi digitado e não escolhido na lista, tenta achar a espécie pelo texto
async function resolverTexto(){
  const txt=$('species').value.trim();
  if(!txt) return;
  if(cur.name && slug(txt)===slug(pretty(cur.name))) return;
  await porNome(txt);
}
$('species').addEventListener('change',()=>{ resolverTexto(); });
$('species').addEventListener('keydown',e=>{
  if(e.key==='Enter' && ($('dd').style.display==='none'||!$('dd').children.length)){ e.preventDefault(); resolverTexto(); }
});
// zera tudo: campos, espécie, resultado, simulador e avisos
function zerarCalculadora(){
  cur={id:null,name:'',types:[],base:null};
  $('species').value=''; $('spimg').hidden=true; $('spmeta').innerHTML=''; $('dd').style.display='none';
  $('level').value=100; setQual(1.18); $('pot').value=1; $('shiny').checked=false; $('legend').checked=false;
  KEYS.forEach(k=>{ $('iv_'+k).value=16; $('b_'+k).value=''; $('r_'+k).value=0; });
  $('stage').value='final'; $('role').value='auto'; refreshRefTotal();
  $('paste').value=''; const st=$('pasteStatus'); st.className=''; st.textContent='';
  window.__officialNota=null; window.__officialFor=null; window.__acct=''; window.__ident=''; ULTIMO=null;
  $('result').style.display='none'; $('empty').style.display='';
  $('whatif').innerHTML=''; $('evo').innerHTML='';
  switchTab('eval'); window.scrollTo({top:0}); $('species').focus();
}
document.querySelectorAll('.zerar').forEach(b=>b.addEventListener('click',zerarCalculadora));
$('evalBtn').onclick=async()=>{ window.__officialNota=null; await resolverTexto(); evaluate(true); };
$('importBtn').onclick=()=>{ window.__acct=''; importSheet(); };
$('paste').addEventListener('paste',()=>{ window.__acct=''; setTimeout(importSheet,50); });
$('qual').addEventListener('input',()=>{$('qualR').value=$('qual').value});
$('qualR').addEventListener('input',()=>{$('qual').value=$('qualR').value});
$('shiny').addEventListener('change',updateSprite);
document.querySelectorAll('.rf').forEach(e=>e.addEventListener('input',refreshRefTotal));
// reavalia sozinho depois da 1ª avaliação
document.querySelectorAll('input:not(#species):not(#refTotal):not(#paste),select').forEach(e=>e.addEventListener('change',()=>{
  window.__ident='';   // editou à mão: já não é o mesmo pokémon da ficha
  if($('result').style.display==='block'&&!e.closest('#spwrap')) evaluate();
}));
$('exBtn').onclick=async()=>{
  try{
    zerarCalculadora();   // o exemplo sempre parte do zero: não "gruda" no que estava antes
    const ok=await pickSpecies(9);
    if(!ok||!cur.base) KEYS.forEach(k=>$('b_'+k).value={hp:79,atk:83,def:100,spatk:85,spdef:105,spd:78}[k]);
    $('level').value=383; setQual(1.435); $('pot').value=2; $('shiny').checked=false;
    Object.entries({hp:27,atk:31,def:28,spatk:23,spdef:16,spd:23}).forEach(([k,v])=>$('iv_'+k).value=v);
    KEYS.forEach(k=>$('r_'+k).value=0); refreshRefTotal(); updateSprite();
    window.__officialNota=null; evaluate(false);
    const st=$('pasteStatus'); st.className='good';
    st.textContent='Exemplo carregado (Blastoise). Para outro pokémon, digite a espécie no campo acima ou use "Zerar calculadora".';
  }catch(err){ mostrarAviso('Não consegui carregar o exemplo: '+(err&&err.message||err)); }
};
function switchTab(nome){
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('on',x.dataset.tab===nome));
  document.querySelectorAll('.tabpane').forEach(el=>{ el.style.display=el.id==='tab-'+nome?(nome==='eval'?'':'block'):'none'; });
  window.scrollTo({top:0});
}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
loadList();

/* ---------- integração com o PokeIdle Multi: recebe a ficha extraída de uma conta ---------- */
window.addEventListener('message',async e=>{
  if(e.source!==window.parent) return;
  const d=e.data;
  if(d&&d.type==='pokeidle-tema'){ if(d.tema==='pixel'||d.tema==='moderno'){ document.documentElement.dataset.tema=d.tema; try{ localStorage.setItem('pk_tema',d.tema) }catch(_){} } return; }
  if(!d||d.type!=='pokeidle-sheet'||typeof d.text!=='string') return;
  switchTab('eval');
  window.__acct=d.account?String(d.account).slice(0,40):'';
  $('paste').value=d.text.slice(0,20000);
  await importSheet();
  if(d.account) $('pasteStatus').textContent='['+String(d.account).slice(0,40)+'] '+$('pasteStatus').textContent;
});

/* botão que volta ao topo da calculadora depois do resultado */
document.querySelectorAll('.totop').forEach(b=>b.addEventListener('click',()=>{ window.scrollTo({top:0,behavior:'smooth'}); const f=$('paste'); if(f) setTimeout(()=>f.focus({preventScroll:true}),400); }));

document.addEventListener('error',e=>{ if(e.target&&e.target.tagName==='IMG') e.target.style.visibility='hidden'; },true);

$('wipeBtn').addEventListener('click',()=>{ if(!confirm('Apagar o histórico de fichas e a calibração da nota deste app?')) return; acvApagarTudo(); window.__ident=''; $('wipeBtn').textContent='✔ Histórico e calibração apagados'; });

// tema (Moderno / Pixel art): lembra a última escolha enquanto o app não manda a atual
try{ const t=localStorage.getItem('pk_tema'); if(t==='pixel') document.documentElement.dataset.tema='pixel'; }catch(e){}
