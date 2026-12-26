// Teste da casa automática com as espécies, notas e pedras do próprio jogo e um servidor de mentira dentro da página (sem login, sem conta).
// Abre um Edge sem janela no pokeidle.io (precisa de internet). Uso: node --test ferramentas/testes/casa-automatica.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { naPagina } from '../teste-luta/cdp.mjs';

const fonte = fs.readFileSync(new URL('../../webview-preload.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ini = fonte.indexOf('function watchGame() {');
let watch = fonte.slice(ini, fonte.indexOf('\n}\n', ini) + 2);
// só os tempos encurtam; a lógica é a do app
for (const [a, b] of [['ENTRE = 3000, SEM_RESPOSTA = 10000', 'ENTRE = 40, SEM_RESPOSTA = 300'], ['FILA_VAZIA = 60000', 'FILA_VAZIA = 100'],
  ['relogio = config.ligada ? setInterval(tique, 1000) : null;\n        if (!config.ligada) pend = null;', 'relogio = config.ligada ? setInterval(tique, 15) : null;\n        if (!config.ligada) pend = null;']]) {
  assert.equal(watch.split(a).length, 2, a); watch = watch.replace(a, b);
}

const pagina = `
const dormir=(ms)=>new Promise(r=>setTimeout(r,ms));
const log=[];window.addEventListener('message',(e)=>{const m=e.data&&e.data.__pimMercado;if(m&&m.tipo==='casa')log.push(m.texto.replace(/^\\S+ /,''));});
let srv=null,recusar=null;const enviados=[];
class Falso extends EventTarget{constructor(){super();this.readyState=1;}send(t){const m=JSON.parse(t);enviados.push(m);setTimeout(()=>srv(m,this),5);}}
window.WebSocket=Falso;
(${watch})();
const s=new WebSocket('wss://'+location.hostname+'/ws');
const dizer=(o)=>s.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(o)}));
let E;const copia=(x)=>JSON.parse(JSON.stringify(x));
const delta=(d)=>dizer({t:'estado',estado:copia(d)});
srv=(m)=>{
  const pk=E.pokemons.find(p=>p.id===m.pokemonId),trav=E.automation.pokemonTravado;
  if(recusar&&recusar(m)){dizer({t:'erro',msg:'recusado no teste'});return;}
  if(m.t==='colecao.mover'){if(m.para==='colecao')trav.push(pk.id);else trav.splice(trav.indexOf(pk.id),1);delta({automation:E.automation});}
  else if(m.t==='xpshare.escolher'){if(pk.slot==null&&!trav.includes(pk.id))throw new Error('do Depot direto para a casa');
    if(E.casa.lista.some(c=>c.postos.includes(pk.id)))throw new Error('dois postos');
    E.casa.lista.find(c=>c.id===m.casaId).postos[m.slot]=pk.id;delta({casa:E.casa});}
  else if(m.t==='pokemon.evoluir'){pk.speciesId=m.alvoId;for(const k in E.items)if(E.items[k]>0){E.items[k]--;break;}delta({pkMud:[pk],items:E.items});}
  else if(m.t==='shop.sellPokemon'){if(trav.includes(pk.id))throw new Error('vendeu da Coleção');E.pokemons=E.pokemons.filter(p=>p!==pk);delta({pkFora:[pk.id]});}
};
const P=(id,speciesId,level,forte,extra)=>({id,speciesId,nome:'pk'+id,level,xp:0,slot:null,shiny:false,potencia:1,quality:forte?1.8:1,iv:forte?186:0,ivs:{hp:forte?31:0,atk:forte?31:0,def:forte?31:0,spAtk:forte?31:0,spDef:forte?31:0,speed:forte?31:0},...extra});
const comecar=(pokemons,o={})=>{log.length=0;enviados.length=0;recusar=null;
  E={cheio:true,level:500,gold:1,activeId:1,items:o.items||{},vitrine:o.vitrine||[],automation:{pokemonTravado:o.colecao||[]},
    casa:{lista:o.casas||[{id:7,rar:'mitica',postos:[null],emUso:true},{id:8,rar:'rara',postos:[null],emUso:true}]},pokemons:[P(1,6,100,true,{slot:0}),...pokemons]};
  dizer({t:'welcome',estado:copia(E),pedrasEvolucao:{NORMAL:{itemId:900,nome:'Sun Stone'},BUG:{itemId:901,nome:'Cocoon Stone'},FIRE:{itemId:902,nome:'Fire Stone'}},shinyStone:{pedras:[]},shinyLooks:{}});};
const subir=(id,level)=>{const k=E.pokemons.find(p=>p.id===id);k.level=level;delta({pkMud:[k]});};
const ate=async(f,ms=6000)=>{const t=Date.now();while(Date.now()-t<ms){if(f())return true;await dormir(10);}return false;};
const cfg=(c)=>window.__pimCasa.configurar({ligada:true,casas:[7],modo:'evolucao',nivel:50,soNota:false,vender:false,...c});
const postos=()=>E.casa.lista.map(c=>c.postos);
const R={};
// 1. fila, fixa, Depot -> Coleção, evolução com e sem pedra, troca ao terminar
comecar([P(10,4,1,true),P(11,13,1,true)],{items:{902:1}});
cfg();
R.entrou=await ate(()=>postos()[0][0]!=null);R.primeiro=postos()[0][0];
R.fixa=postos()[1][0];
const resumo=JSON.parse(window.__pimCasa.resumo());R.alvo=resumo.casas[0].postos[0].alvo;
const outro=R.primeiro===10?11:10;
E.items={901:1};delta({items:E.items});
subir(R.primeiro,R.alvo);
R.trocou=await ate(()=>postos()[0][0]===outro);R.especies=E.pokemons.filter(p=>p.id>=10).map(p=>[p.id,p.speciesId]);
R.semVenda=!enviados.some(m=>m.t==='shop.sellPokemon');R.log1=[...log];
// 2. só nota 3,5+: o fraco não entra
comecar([P(20,13,5,false),P(21,13,1,true)]);cfg({soNota:true});await ate(()=>postos()[0][0]!=null);R.nota=postos()[0][0];
// 3. vender ao terminar: só o fraco que o app tirou do Depot; o que já era da Coleção e o shiny ficam
comecar([P(30,13,3,false),P(31,13,2,false),P(32,13,1,false,{shiny:true})],{colecao:[31]});cfg({vender:true,modo:'fixo',nivel:5});
for(const id of [30,31,32]){await ate(()=>postos()[0][0]===id);subir(id,5);if(id===30)await ate(()=>false,400);}
E.pokemons.push(P(33,13,1,true));delta({pkMud:[E.pokemons.at(-1)]});await ate(()=>postos()[0][0]===33);await dormir(500);
R.vendidos=enviados.filter(m=>m.t==='shop.sellPokemon').map(m=>m.pokemonId);R.log3=[...log];
// 4. mais de um caminho: sobe até o primeiro nível e não evolui
comecar([P(40,133,1,true)],{items:{900:5,901:5,902:5}});cfg();await ate(()=>postos()[0][0]===40);
R.eevee=JSON.parse(window.__pimCasa.resumo()).casas[0].postos[0].alvo;subir(40,R.eevee);await dormir(400);R.eeveeEvoluiu=enviados.some(m=>m.t==='pokemon.evoluir');
// 5. equipe, Exp. Share e o pokémon de batalha nunca entram
comecar([P(50,13,1,true,{slot:1}),P(51,13,1,true,{heldItemId:70050})]);cfg();await dormir(400);R.ninguem=[postos()[0][0],enviados.length];
// 6. três recusas: pausa
comecar([P(60,13,3,true),P(61,13,2,true),P(62,13,1,true)]);recusar=()=>true;cfg();R.pausou=await ate(()=>log.some(x=>x.includes('pausa de 10 min')));R.pedidos=enviados.length;R.log6=[...log];
// 7. 2FA no descarte: para de vender
comecar([P(70,13,3,false),P(71,13,1,false)]);const antes=srv;srv=(m)=>{if(m.t==='shop.sellPokemon')dizer({t:'batalha',ev:[{k:'tfaPedir',acao:'descarte'}]});else antes(m);};
cfg({vender:true,modo:'fixo',nivel:5});await ate(()=>postos()[0][0]===70);subir(70,5);R.tfa=await ate(()=>JSON.parse(window.__pimCasa.resumo()).vendaParada!=='');await dormir(300);R.tfaPedidos=enviados.filter(m=>m.t==='shop.sellPokemon').length;srv=antes;
// 8. sem casa escolhida não liga; desligada não manda nada
comecar([P(80,13,1,true)]);cfg({casas:[]});await dormir(200);cfg({ligada:false});await dormir(200);R.desligada=enviados.length;
return JSON.stringify(R);`;

test('casa automática contra o servidor de mentira', { timeout: 120000 }, async () => {
  const R = JSON.parse(await naPagina(pagina, { limiteMs: 90000 }));
  if (process.env.VER) console.log(R);
  assert.ok(R.entrou); assert.equal(R.fixa, null, 'a casa fixa não muda');
  assert.ok(R.trocou, 'terminou e trocou'); assert.ok(R.semVenda, 'sem venda ligada não vende');
  assert.equal(R.nota, 21);
  assert.deepEqual(R.vendidos, [30]);
  assert.ok(R.eevee > 0); assert.equal(R.eeveeEvoluiu, false);
  assert.deepEqual(R.ninguem, [null, 0]);
  assert.ok(R.pausou); assert.equal(R.pedidos, 3);
  assert.ok(R.tfa); assert.equal(R.tfaPedidos, 1);
  assert.equal(R.desligada, 0);
  assert.ok(R.log1.some((x) => x.includes('evoluiu')), 'evoluiu com a pedra');
});
