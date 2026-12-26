// Os dados do Guia > Pokédex: cada espécie do jogo com tipos, stats-base, golpes, alcance, passiva, evoluções (destino e nível), valor de venda e
// Mega. Montado DENTRO da página do pokeidle.io (sem login) com os módulos do próprio jogo, na ordem do cliente dele. Sai em data/pokedex.js.
// Rodar de novo quando o jogo mudar golpes, stats ou espécies: node ferramentas/teste-luta/pokedex.mjs
import { naPagina } from './cdp.mjs'; import fs from 'node:fs';
const codigo = `
const imp=(c)=>import(location.origin+'/shared/'+c+'.mjs');
const j=(c)=>fetch(location.origin+'/assets/'+c+'.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
const [especiais,planilhas,outl,baseOut,megas,cruz,ramif,ajustes,mist,tab,pas,venda]=await Promise.all(['golpes-especiais','golpes-planilhas','outland','herdar-base-outland','megas','evolucoes-cruzadas','evolucoes-ramificadas','ajustes-especie-espelho','mistico','pvp-tabuleiro','pvp-passivas','sell-value'].map(imp));
const [cr,novos,outNovos,formas,ovr]=await Promise.all(['creatures','creatures-novos','creatures-outland-novos','creatures-formas','creatures-audit-overrides'].map(j));
if(!cr?.creatures?.length||!novos?.creatures?.length||!outNovos?.creatures?.length||!formas?.creatures?.length||!ovr) throw new Error('faltou uma parte do catálogo do jogo');
const l=[...cr.creatures,...novos.creatures,...outNovos.creatures,...formas.creatures];
outl.aplicarRemapOutlandLista(l);
for(const o of ovr.overrides??[]){const c=l.find(x=>x.pokeId===o.pokeId);if(!c)continue;for(const k of ['baseHp','baseAtk','baseDef','baseSpAtk','baseSpDef','baseSpeed']) if(typeof o[k]==='number')c[k]=o[k];if(Array.isArray(o.attacks))c.attacks=o.attacks.map(a=>({...a}));}
ajustes.aplicarAjustesTipos?.((id)=>l.filter(c=>c.pokeId===id));
planilhas.aplicarGolpesDasPlanilhas((id)=>l.filter(c=>c.pokeId===id));
baseOut.herdarBaseOutland(l);cruz.aplicarCadeiasTruncadas(l);cruz.normalizarEvolveLevel600(l);
const esp=new Map();
for(const c of l){if(outl.isEspelhoFantasmaPokeId(c.pokeId))continue;if(outl.isOutlandPokeId(c.pokeId)){c.evolvesToId=0;c.evolveLevel=0;}especiais.injetarGolpesEspeciais(c);esp.set(c.pokeId,c);}
cruz.aplicarEvolucoesEntreGeracoes(l);ramif.alinharNivelPadraoRamificado(l);cruz.corrigirNiveisDeEvolucao(l);
const mg=megas.criarEspeciesMega(l);for(const m of mg)esp.set(m.pokeId,m);
const pedra=new Map(megas.TODAS_AS_MEGAS.map(m=>[m.nome,m.pedra]));
const get=(id)=>esp.get(id);
const out=[...esp.values()].map(e=>{
  const ds=megas.isMegaPokeId(e.pokeId)?[]:(ramif.destinosDeEvolucao(e,get)||[]);
  return {id:e.pokeId,n:e.name,t:[e.type1,e.type2].filter(Boolean).map(t=>t.toLowerCase()),s:[e.baseHp,e.baseAtk,e.baseDef,e.baseSpAtk,e.baseSpDef,e.baseSpeed],
   g:(e.attacks||[]).map(a=>[a.name,String(a.type).toLowerCase(),a.category==='SPECIAL'?1:0,a.power,a.cooldownMs]),l:mist.ehMitico(e.pokeId)?2:mist.ehLendarioOuMitico(e.pokeId)?1:0,
   a:tab.alcanceDaEspecie(e),p:pas.passivaDaEspecie(e)?.id||'',ev:ds.map(d=>[d.pokeId,d.nivel]),v:(venda.normalizarSellValue(e),venda.sellValueBaseDe(e)),m:megas.isMegaPokeId(e.pokeId)?[megas.dexDaMega(e.pokeId)||e.megaDeDex||0,pedra.get(e.name)||'']:0};});
return JSON.stringify(out);`;
const out = JSON.parse(await naPagina(codigo));
// catálogo pela metade não substitui o bom
const ids = new Set(out.map((e) => e.id));
if (out.length < 1200 || out.some((e) => !e.n || !e.t.length || !e.g.length || e.s.some((x) => !(x > 0)) || e.ev.some(([p]) => !ids.has(p)))) throw new Error(`catálogo estranho (${out.length} espécies): data/pokedex.js não foi trocado`);
// cada golpe aparece uma vez só; a espécie guarda a posição dele
const golpes = [], pos = new Map();
const golpe = (g) => { const k = g.join('|'); if (!pos.has(k)) { pos.set(k, golpes.length); golpes.push(g); } return pos.get(k); };
const esp = out.sort((a, b) => a.id - b.id).map((e) => [e.id, e.n, e.t, e.s, e.g.map(golpe), e.l, e.a, e.p, e.ev, e.v, e.m]);
const em = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
fs.writeFileSync(new URL('../../data/pokedex.js', import.meta.url), `// Pokédex do PokeIdle (dados do próprio jogo em ${em}), gerada por ferramentas/teste-luta/pokedex.mjs. Usada em Guia > Pokédex (mercado-pokedex.js).
// golpes: [nome, tipo, 1 = especial, poder, recarga em ms]. especies: [número, nome, tipos, [HP, ATK, DEF, SP.ATK, SP.DEF, VEL], golpes (posição na lista),
// 1 = lendário · 2 = mítico, alcance no PvP, passiva do PvP, evolui para [[número, nível]], valor-base de venda no NPC, Mega: [número da espécie, pedra] ou 0]
window.PIM_DEX={em:${JSON.stringify(em)},golpes:${JSON.stringify(golpes)},especies:${JSON.stringify(esp)}};
`);
console.log(`data/pokedex.js: ${esp.length} espécies, ${golpes.length} golpes`);
