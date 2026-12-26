// Teste da posição automática do PvP: quem são os adversários prováveis, o peso de cada um e o pedido ao jogo (com um servidor de mentira
// dentro da página, sem login e sem conta; abre um Edge sem janela no pokeidle.io). Uso: node --test ferramentas/testes/pvp-auto.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { naPagina } from '../teste-luta/cdp.mjs';
const req = createRequire(import.meta.url);
const carregar = (f, nome) => { const window = {}; new Function('window', 'module', 'require', fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'))(window, undefined, (x) => req(`../../${x.replace('./', '')}`)); return window[nome]; };
const PR = carregar('pvp-provaveis.js', 'PvpProvaveis'), ES = carregar('pvp-estrategia.js', 'PvpEstrategia');
const soma = (l) => l.reduce((s, x) => s + x, 0);

test('repetição: conta quem já estava entre os 10 anteriores', () => {
  assert.equal(PR.repeticao(['a', 'b']), null);
  assert.equal(PR.repeticao(Array.from({ length: 30 }, (_, i) => `n${i}`)), 0);
  assert.equal(PR.repeticao(Array.from({ length: 30 }, (_, i) => (i % 2 ? 'A' : 'b'))), 1);
});
test('vizinhos: perto no ranking, sem você nem quem já entrou', () => {
  const linhas = Array.from({ length: 200 }, (_, i) => ({ nick: `p${i + 1}`, posicao: i + 1 }));
  const v = PR.vizinhos(linhas, 100, ['p90', 'p110', 'p120'], 6, ['p100', 'P95']);
  assert.equal(new Set(v).size, 6);
  assert.ok(v.every((n) => Math.abs(Number(n.slice(1)) - 100) <= 10 && n !== 'p100' && n !== 'p95'));
  assert.deepEqual(PR.vizinhos(linhas, 0, [], 6, []), []);
});
test('escolha: os pesos somam 1 e quem se repete pesa mais', () => {
  const e = PR.escolher({ modo: 'provaveis', recentes: ['a', 'b', 'A', 'c'], doRanking: ['x', 'b', 'y'] });
  assert.deepEqual(e.map((x) => x.nick), ['a', 'b', 'c', 'x', 'y']);
  assert.ok(Math.abs(soma(e.map((x) => x.peso)) - 1) < 1e-9);
  assert.ok(e[0].peso > e[1].peso);
  assert.ok(PR.escolher({ modo: 'ultimas', recentes: ['a'], doRanking: ['x'] }).every((x) => x.origem === 'luta'));
  assert.deepEqual(PR.escolher({ modo: 'provaveis', recentes: [], doRanking: [] }), []);
});
test('cenários: casas vistas valem uma formação só; sem elas, duas, com o mesmo peso no total', () => {
  const c = PR.cenarios([{ time: ['V'], peso: 0.5, comCasas: true }, { time: ['N'], peso: 0.5 }], () => ['f1', 'f2', 'f3']);
  assert.deepEqual(c.cenarios, [['V'], 'f1', 'f2']);
  assert.deepEqual(c.pesos, [0.5, 0.25, 0.25]);
});
test('a chance segue os pesos, e a margem é a de cada cenário, não a da mistura', () => {
  const cen = [{ n: 100, v: 100, caiu: [], dano: [], alvo: [] }, { n: 100, v: 0, caiu: [], dano: [], alvo: [] }];
  assert.equal(ES.resumo(cen).chance, 0.5);
  const r = ES.resumo(cen, [0.8, 0.2]);
  assert.ok(Math.abs(r.chance - 0.8) < 1e-9);
  assert.equal(ES.resumo(cen).vr, undefined);
  assert.ok(ES.margemDif(r, r) < ES.margemDif(ES.resumo(cen), ES.resumo(cen)) / 3);   // cada cenário é sempre igual: quase não há sorteio
  // com um cenário só, dá a margem comum
  const um = [{ n: 1000, v: 400, caiu: [], dano: [], alvo: [] }];
  assert.ok(Math.abs(ES.margemDif(ES.resumo(um, [1]), ES.resumo(um, [1])) - ES.margemDif(ES.resumo(um), ES.resumo(um))) < 1e-3);
});

const fonte = fs.readFileSync(new URL('../../webview-preload.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ini = fonte.indexOf('function watchGame() {');
const watch = fonte.slice(ini, fonte.indexOf('\n}\n', ini) + 2).replace("codigo: 'tempo' }), 10000)", "codigo: 'tempo' }), 300)");
const pagina = `
const dormir=(ms)=>new Promise(r=>setTimeout(r,ms));const log=[];
window.addEventListener('message',(e)=>{const m=e.data&&e.data.__pimMercado;if(m&&m.tipo==='pvp-partida')log.push(m);});
const enviados=[];let modo='ok',time=[1,2],casas={1:2,2:9};
class Falso extends EventTarget{constructor(){super();this.readyState=1;}send(t){const m=JSON.parse(t);enviados.push(m);setTimeout(()=>{
  if(m.t==='pvp.info')dizer({t:'pvp',rank:{},time,casas,fila:{na:false}});
  if(m.t==='pvp.time.salvar'){if(modo==='mudo')return;if(modo==='recusa')return dizer({t:'pvp',recusa:{msg:'não pode'}});time=m.pokemonIds;casas=modo==='outra'?{...m.casas,1:29}:m.casas;dizer({t:'pvp',timeSalvo:time,casasSalvas:casas});}},5);}}
window.WebSocket=Falso;
(${watch})();
const s=new WebSocket('wss://'+location.hostname+'/ws');
const dizer=(o)=>s.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(o)}));
s.send('{"t":"x"}');
const pk=(id,sp,level)=>({id,speciesId:sp,nome:'pk'+id,level,xp:0,slot:null,shiny:false,ivs:{}});
dizer({t:'welcome',estado:{cheio:true,nick:'Eu',level:500,activeId:1,pokemons:[pk(1,6,2000),pk(2,9,1500),pk(3,3,900)]}});
await dormir(50);
const A=async(p)=>JSON.parse(await window.__pimPvpCasas.aplicar(p));const R={};
R.estado=JSON.parse(await window.__pimPvpCasas.estado());
R.igual=await A({time:[1,2],casas:{1:2,2:9},esperado:[1,2]});
R.antes=enviados.filter(m=>m.t==='pvp.time.salvar').length;
R.ok=await A({time:[1,2],casas:{1:3,2:17},esperado:[1,2]});R.guardou=casas;
R.mudou=await A({time:[1,2],casas:{1:4,2:17},esperado:[2,1]});
R.repetida=await A({time:[1,2],casas:{1:4,2:4}});R.semPk=await A({time:[1,99],casas:{1:4,99:5}});
dizer({t:'pvp',fila:{na:true}});R.fila=await A({time:[1,2],casas:{1:5,2:17}});
const at=(g,s,e,nv,cs)=>({s,g,e,n:'E'+e,nv,sh:0,mhp:1000,hp:1000,cs,dono:g?'Rival':'Eu'});
dizer({t:'pvp',partida:{id:7,meuLado:2,venci:true,delta:9,oponente:{nick:'Rival'},replay:{tabuleiro:1,atores:[{g:0,tr:1,n:'Rival'},at(1,1,6,2000,3),at(1,2,9,1500,17),at(0,3,150,700,8),at(0,4,151,800,23)]}}});
await dormir(30);R.partida=log[0];
const d=document.createElement('div');d.className='tbu';document.body.appendChild(d);R.aberto=await A({time:[1,2],casas:{1:5,2:17}});d.remove();
R.pedidosAntes=enviados.filter(m=>m.t==='pvp.time.salvar').length;
R.depois=await A({time:[1,2],casas:{1:5,2:17}});
modo='recusa';R.recusa=await A({time:[1,2],casas:{1:0,2:17}});
modo='mudo';R.mudo=await A({time:[1,2],casas:{1:0,2:17}});
modo='outra';R.outra=await A({time:[1,2],casas:{1:0,2:17}});
R.tipos=[...new Set(enviados.map(m=>m.t))];R.infos=enviados.filter(m=>m.t==='pvp.info').length;
return JSON.stringify(R);`;
test('o pedido ao jogo: só fora da fila, só o que mudou, e conferido', async () => {
  const R = JSON.parse(await naPagina(pagina));
  assert.deepEqual([R.estado.sabe, R.estado.naFila, R.estado.nick, R.estado.time], [true, false, 'Eu', [1, 2]]);
  assert.deepEqual(R.estado.pks.map((p) => p.id), [6, 9]);
  assert.equal(R.igual.igual, true); assert.equal(R.antes, 0);
  assert.equal(R.ok.ok, true); assert.deepEqual(R.guardou, { 1: 3, 2: 17 });
  assert.deepEqual([R.mudou.codigo, R.repetida.codigo, R.semPk.codigo, R.fila.codigo, R.aberto.codigo], ['time', 'casas', 'time', 'fila', 'aberto']);
  assert.equal(R.pedidosAntes, 1);
  assert.deepEqual([R.partida.nick, R.partida.venci, R.partida.delta, R.partida.nvReal], ['Rival', true, 9, true]);
  assert.deepEqual(R.partida.ele.map((p) => [p.id, p.casa]), [[150, 8], [151, 23]]);
  assert.deepEqual(R.partida.eu.map((p) => p.id), [6, 9]);
  assert.equal(R.depois.ok, true);
  assert.equal(R.recusa.motivo, 'não pode'); assert.equal(R.mudo.codigo, 'tempo'); assert.equal(R.outra.codigo, 'conferir');
  assert.deepEqual(R.tipos.sort(), ['pvp.info', 'pvp.time.salvar', 'x']); assert.equal(R.infos, 1);
});
