// Teste da caça automática com um servidor de mentira e um /hunt de mentira dentro da página (sem login, sem conta): quando troca, quando fica.
// Abre um Edge sem janela no pokeidle.io (precisa de internet). Uso: node --test ferramentas/testes/caca-automatica.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { naPagina } from '../teste-luta/cdp.mjs';

const fonte = fs.readFileSync(new URL('../../webview-preload.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ini = fonte.indexOf('function watchGame() {');
let watch = fonte.slice(ini, fonte.indexOf('\n}\n', ini) + 2);
for (const [a, b] of [['const ENTRE_TROCAS = 60000;', 'const ENTRE_TROCAS = 0;'], ['setInterval(tique, 2000)', 'setInterval(tique, 50)'], ['setInterval(tiqueCurto, 200)', 'setInterval(tiqueCurto, 20)']]) {
  assert.equal(watch.split(a).length, 2, a); watch = watch.replace(a, b);
}

const pagina = `
const dormir=(ms)=>new Promise(r=>setTimeout(r,ms));
const enviados=[];let s,E,linhas=[],opcoesVistas=null,contextoVisto=null;
const ouv={};
class Falso extends EventTarget{constructor(){super();this.readyState=1;}send(t){const m=JSON.parse(t);if(m.t!=='hunt.select')return;enviados.push(m.slug);setTimeout(()=>delta({huntSlug:m.slug}),5);}}
window.WebSocket=Falso;
window.__pokeidleHunt={on:(t,f)=>{ouv[t]=f;},carregarJogo:async()=>({mod:{},especies:new Map(),precoItem:new Map()}),
  calculo:{pronto:()=>true,contexto:()=>({doPainel:true}),opcoes:()=>({ordem:'xp',soLiberadas:false,tipoDoDia:'ROCK'})},
  engine:{analisar:(pk,ctx,op)=>{opcoesVistas=op;contextoVisto=ctx;return{linhas:[...linhas].sort((a,b)=>b.xpPokemonH-a.xpPokemonH)};}}};
(${watch})();
s=new WebSocket('wss://'+location.hostname+'/ws');
const dizer=(o)=>s.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(o)}));
const delta=(d)=>{Object.assign(E,d);dizer({t:'estado',estado:d});ouv.estado&&ouv.estado(E);};
const L=(slug,xp,o={})=>({slug,nome:slug,regiao:'sinnoh',nivel:1,xpPokemonH:xp,ouroH:0,hitPct:0,mortesH:0,...o});
const P={prey:{bonus:'spawn',est:2}};
E={cheio:true,level:500,activeId:1,huntSlug:'infernape',automation:{},centroLivreEm:0,servidorAgora:Date.now(),pokemons:[{id:1,speciesId:62,level:100}]};
dizer({t:'welcome',estado:E});
const caso=async(ls,em,cfg={},estado={},ms=400)=>{window.__pimAuto.configurar({caca:{ligada:false}});await dormir(30);enviados.length=0;linhas=ls;delta({huntSlug:em,centroLivreEm:0,...estado});
  window.__pimAuto.configurar({caca:{ligada:true,ordem:'xp',regiao:'',minutos:5,...cfg}});
  await dormir(20);if(ouv.welcome){ouv.welcome({hunts:[]});ouv.estado(E);}
  await dormir(ms);return[...enviados];};
const R={};
R.prey=await caso([L('magmortar',2.6,P),L('infernape',2.4)],'infernape');
R.conta=[contextoVisto.doPainel,opcoesVistas.tipoDoDia,opcoesVistas.soLiberadas];
R.semPrey=await caso([L('magmortar',2.6),L('infernape',2.4)],'infernape');
R.margem=await caso([L('magmortar',2.7),L('infernape',2.4)],'infernape');
R.preySegunda=await caso([L('a',2.5),L('magmortar',2.45,P),L('infernape',2.4)],'infernape');
R.preyPior=await caso([L('infernape',2.4),L('magmortar',2.3,P)],'infernape');
R.ficaNoPrey=await caso([L('a',2.6),L('magmortar',2.45,P)],'magmortar');
R.preyMortal=await caso([L('magmortar',2.6,{...P,umHit:true}),L('infernape',2.4)],'infernape');
R.regiao=await caso([L('kantoPrey',2.6,{...P,regiao:'kanto'}),L('infernape',2.4)],'infernape',{regiao:'sinnoh'});
// combate quase sem folga: só 120 ms livres
R.combate=await caso([L('magmortar',2.6,P),L('infernape',2.4)],'infernape',{},{centroLivreEm:Date.now()+60000});
delta({centroLivreEm:Date.now()-10});await dormir(120);if(!enviados.length)delta({centroLivreEm:Date.now()+60000});R.brecha=[...enviados];
// Prey escolhido no meio da caça: refaz a conta sem esperar os 5 min
await caso([L('infernape',2.4),L('magmortar',2.3)],'infernape');
linhas=[L('magmortar',2.6,P),L('infernape',2.4)];delta({automation:{prey:{dia:'x',cartelas:[{pk:467}]}}});await dormir(300);R.preyNovo=[...enviados];
return JSON.stringify(R);`;

test('caça automática segue o /hunt e o Prey do dia', async () => {
  const R = JSON.parse(await naPagina(pagina));
  assert.deepEqual(R, {
    prey: ['magmortar'], conta: [true, 'ROCK', true], semPrey: [], margem: ['magmortar'], preySegunda: ['magmortar'], preyPior: [], ficaNoPrey: [],
    preyMortal: [], regiao: [], combate: [], brecha: ['magmortar'], preyNovo: ['magmortar'],
  });
});
