// Teste do Ginásio no Montar time: quem entra no time, o lugar no pódio, a ficha dos times do pódio e o pedido ao jogo (com um servidor de
// mentira dentro da página, sem login e sem conta; abre um Edge sem janela no pokeidle.io). Uso: node --test ferramentas/testes/pvp-ginasio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { naPagina } from '../teste-luta/cdp.mjs';
const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const G = createRequire(import.meta.url)('../../pvp-ginasio.js');
const p = (uid, id, poder, ...tipos) => ({ uid, id, poder, tipos });

test('quem entra: do tipo, um por espécie e sem defender outro ginásio', () => {
  const time = [p(1, 6, 90, 'fire', 'flying')];
  assert.equal(G.motivo(p(2, 59, 80, 'fire'), 'fire', time, {}), '');
  assert.equal(G.motivo(p(2, 9, 80, 'water'), 'fire', time, {}), 'tipo');
  assert.equal(G.motivo(p(2, 6, 80, 'fire'), 'fire', time, {}), 'especie');
  assert.equal(G.motivo(p(2, 59, 80, 'fire'), 'fire', time, { 2: 'dragon' }), 'outro');
  assert.equal(G.motivo(p(2, 59, 80, 'fire'), 'fire', time, { 2: 'fire' }), '');
  assert.equal(G.motivo(p(-3, 59, 80, 'fire'), 'fire', time, {}), 'fora');
});
test('mais fortes: os 5 de mais poder que podem entrar', () => {
  const l = [p(1, 1, 10, 'fire'), p(2, 1, 99, 'fire'), p(3, 2, 98, 'fire'), p(4, 3, 97, 'water'), p(5, 4, 96, 'fire'), p(6, 5, 95, 'fire'), p(7, 6, 94, 'fire'), p(8, 7, 93, 'fire')];
  assert.deepEqual(G.maisFortes(l, 'fire', { 3: 'bug' }).map((x) => x.uid), [2, 5, 6, 7, 8]);
});
test('lugar: passar o poder do líder não toma o título', () => {
  const l = (nick, poder, eu) => ({ nick, poder, eu: !!eu });
  const painel = { lider: 'a', total: 4, meu: { poder: 1 }, ranking: [l('a', 100), l('b', 80), l('c', 60), l('eu', 10, true)] };
  assert.equal(G.lugar(painel, 500, false), 2);
  assert.equal(G.lugar(painel, 70, false), 3);
  assert.equal(G.lugar(painel, 5, false), 4);
  assert.equal(G.lugar(painel, 5, true), 1);
  assert.equal(G.lugar({ ...painel, lider: 'b' }, 70, false), 3);
  assert.equal(G.lugar({ ...painel, total: 90 }, 5, false), null);
  assert.equal(G.lugar({ lider: '', total: 0, meu: null, ranking: [] }, 5, false), 1);
});

const window = { Mercado: {} };
new Function('window', ler('wiki-regras.js'))(window);
new Function('window', 'module', ler('pvp-luta.js'))(window, undefined);
new Function('window', 'document', 'localStorage', ler('pvp-simular.js'))(window, { getElementById: () => null, querySelector: () => null }, { getItem: () => null, setItem() {} });
test('a ficha do pódio entra na simulação: a exata não varia, a estimada varia', () => {
  const ficha = { uid: 0, id: 1, nome: 'E1', nivel: 3000, shiny: false, tipos: ['fire'], stats: { hp: 5000, atk: 900, def: 800, spAtk: 900, spDef: 800, speed: 300 }, golpes: [['Fogo', 'fire', 1, 100, 4000, 1]], z: null, alc: 2, baseSpeed: 80, ivSpeed: 20, passiva: 'burn', bst: 480 };
  const monta = (est) => window.PvpSimular.montarEntrada({ meus: [{ uid: 7, id: 1, nome: 'Meu', nivel: 3000, casa: 9 }], adv: [{ id: 1, nome: 'E1', nivel: 3000, casa: 4, ficha: { ...ficha, est } }] }, { meus: [{ ...ficha, uid: 7 }], especies: [] }, 300, false);
  const exata = monta(false);
  assert.deepEqual(exata.avisos, []);
  assert.deepEqual(exata.entrada[1][0].stats, exata.entrada[0][0].stats);
  assert.equal(exata.entrada[1][0].casa, 4);
  assert.deepEqual(window.PvpLuta.variarAdversario(exata.entrada, 5)[1][0].stats, ficha.stats);
  assert.notDeepEqual(window.PvpLuta.variarAdversario(monta(true).entrada, 5)[1][0].stats, ficha.stats);
});

const fonte = ler('webview-preload.js');
const ini = fonte.indexOf('function watchGame() {');
const watch = fonte.slice(ini, fonte.indexOf('\n}\n', ini) + 2).replace(/codigo: 'tempo' }\), 10000\)/g, "codigo: 'tempo' }), 300)");
const pagina = `
const dormir=(ms)=>new Promise(r=>setTimeout(r,ms));const log=[];
window.addEventListener('message',(e)=>{const m=e.data&&e.data.__pimMercado;if(m&&m.tipo==='gin-desafio')log.push(m);});
const gin=await import(location.origin+'/shared/ginasios.mjs');
const esp=(id,name,t1,t2)=>({pokeId:id,name,type1:t1,type2:t2,baseHp:80,baseAtk:100,baseDef:80,baseSpAtk:110,baseSpDef:80,baseSpeed:90,attacks:[{name:'Fogo',type:'FIRE',category:'SPECIAL',power:90,cooldownMs:4000,learnLevel:1}]});
const especies=new Map([[6,esp(6,'Seis','FIRE','FLYING')],[59,esp(59,'Cinco','FIRE',null)],[9,esp(9,'Nove','WATER',null)]]);
window.__pokeidleHunt={carregarJogo:async()=>({especies})};
const ivs={hp:20,atk:21,def:22,spAtk:23,spDef:24,speed:25};
const inteiro={id:70,speciesId:6,nome:'Seis',level:3000,shiny:false,ivs,quality:1.2,potencia:1};
const semIvs={id:71,speciesId:59,nome:'Cinco',level:2000,shiny:false};
const poder=(k)=>gin.poderNoGinasio(k,especies.get(k.speciesId));
const enviados=[];let modo='ok',dono={3:'WATER'},pode=true;
const painel=(tipo)=>({tipo,total:2,desafioCooldownMs:7200000,ranking:[{pos:1,nick:'Lider',poder:900,pokemons:[{...inteiro,poder:poder(inteiro)},{...semIvs,poder:4*poder({...semIvs,ivs:{hp:28,atk:28,def:28,spAtk:28,spDef:28,speed:28},quality:1})}]},{pos:2,nick:'Eu',poder:10,pokemons:[]}],meuTime:{poder:10,pokemons:[{id:1}],casas:{1:7}}});
class Falso extends EventTarget{constructor(){super();this.readyState=1;}send(t){const m=JSON.parse(t);enviados.push(m);setTimeout(()=>{
  if(m.t==='ginasio.info')dizer({t:'ginasio',info:{podeRegistrar:pode,nivelMin:150,timeMax:5,pokemonEmGinasio:dono,ginasios:[{tipo:'FIRE',lider:{playerId:5,nick:'Lider',poder:900},souLider:false,meuLugar:2,meuTime:{poder:10,pokemonIds:[1],casas:{1:7}}}]}});
  if(m.t==='ginasio.painel')dizer({t:'ginasio',painel:painel(m.tipo)});
  if(m.t==='ginasio.salvar'){if(modo==='mudo')return;if(modo==='recusa')return dizer({t:'ginasio',recusado:true});dizer({t:'ginasio',salvo:{tipo:m.tipo,pokemonIds:m.pokemonIds,casas:modo==='outra'?{...m.casas,1:29}:m.casas}});}},5);}}
window.WebSocket=Falso;
(${watch})();
const s=new WebSocket('wss://'+location.hostname+'/ws');
const dizer=(o)=>s.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(o)}));
s.send('{"t":"x"}');
const pk=(id,sp)=>({id,speciesId:sp,nome:'pk'+id,level:900,xp:0,slot:null,shiny:false,ivs});
dizer({t:'welcome',estado:{cheio:true,nick:'Eu',level:500,activeId:1,pokemons:[pk(1,6),pk(2,59),pk(3,59),pk(4,6)]}});
await dormir(50);
const A=async(p)=>JSON.parse(await window.__pimGinasio.aplicar({tipo:'fire',...p}));const R={};
const salvos=()=>enviados.filter(m=>m.t==='ginasio.salvar').length;
R.info=JSON.parse(await window.__pimGinasio.info(false));
R.painel=JSON.parse(await window.__pimGinasio.painel('fire',false));
R.certo=gin.statsNoGinasio(inteiro,especies.get(6));
R.antes=salvos();
R.outro=await A({time:[1,3],casas:{1:2,3:9}});R.especie=await A({time:[1,4],casas:{1:2,4:9}});R.vazio=await A({time:[],casas:{}});R.casas=await A({time:[1,2],casas:{1:2,2:2}});R.sumiu=await A({time:[1,99],casas:{1:2,99:3}});
pode=false;await dormir(3100);R.nivel=await A({time:[1,2],casas:{1:2,2:9}});pode=true;await dormir(3100);
R.semPedido=salvos();
const d=document.createElement('div');d.className='tbu';document.body.appendChild(d);R.aberto=await A({time:[1,2],casas:{1:2,2:9}});d.remove();
R.ok=await A({time:[1,2],casas:{1:2,2:9}});R.pedido=enviados.filter(m=>m.t==='ginasio.salvar').pop();
modo='recusa';R.recusa=await A({time:[1,2],casas:{1:2,2:9}});modo='mudo';R.mudo=await A({time:[1,2],casas:{1:2,2:9}});modo='outra';R.outra=await A({time:[1,2],casas:{1:2,2:9}});
dizer({t:'ginasio',desafio:{tipo:'FIRE',venci:true,tomouLideranca:true,lider:{nick:'Lider'},replay:{tabuleiro:1,atores:[{g:1,tr:1,n:'Lider'},{g:0,e:6,n:'S',nv:900,hp:1,mhp:1,cs:3},{g:1,e:59,n:'C',nv:2000,sh:1,hp:5,mhp:9,cs:12}]}}});
await dormir(30);R.desafio=log[0];
R.tipos=[...new Set(enviados.map(m=>m.t))];
return JSON.stringify(R);`;
test('a conta: lê os ginásios e o pódio, e só salva o que o jogo aceita', async () => {
  const R = JSON.parse(await naPagina(pagina, { url: 'https://pokeidle.io/' }));
  assert.deepEqual([R.info.ok, R.info.podeRegistrar, R.info.emGinasio, R.info.ginasios], [true, true, { 3: 'water' }, [{ tipo: 'fire', lider: { nick: 'Lider', poder: 900 }, souLider: false, meuLugar: 2, meuPoder: 10 }]]);
  assert.equal(R.painel.ok, true, R.painel.motivo);
  assert.deepEqual(R.painel.meu, { time: [1], casas: { 1: 7 }, poder: 10 });
  assert.deepEqual(R.painel.ranking.map((l) => l.eu), [false, true]);
  const [a, b] = R.painel.ranking[0].pks;
  assert.deepEqual(a.stats, R.certo); assert.equal(a.est, false); assert.equal(a.casa, null);
  assert.equal(b.est, true); assert.ok(b.stats.hp > 0);
  assert.equal(R.antes, 0); assert.equal(R.semPedido, 0);
  assert.deepEqual([R.outro.codigo, R.especie.codigo, R.vazio.codigo, R.casas.codigo, R.sumiu.codigo, R.nivel.codigo, R.aberto.codigo], ['outro', 'especie', 'time', 'casas', 'time', 'nivel', 'aberto']);
  assert.equal(R.ok.ok, true, R.ok.motivo);
  assert.deepEqual(R.pedido, { t: 'ginasio.salvar', tipo: 'FIRE', pokemonIds: [1, 2], casas: { 1: 2, 2: 9 } });
  assert.deepEqual([R.recusa.ok, R.mudo.codigo, R.outra.codigo], [false, 'tempo', 'conferir']);
  assert.deepEqual([R.desafio.ginasio, R.desafio.nick, R.desafio.ele.map((x) => [x.id, x.casa, x.shiny])], ['fire', 'Lider', [[59, 12, true]]]);
  assert.ok(!R.tipos.includes('ginasio.desafiar'));
});
