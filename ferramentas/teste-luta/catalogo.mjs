// O catálogo de combate do jogo (stats-base, tipos, golpes e alcance de cada espécie), montado DENTRO da página do pokeidle.io por um
// Edge sem janela e com perfil temporário, com os módulos do próprio jogo, como a /hunt faz. Sai em dados/catalogo.json. Sem login.
import { naPagina } from './cdp.mjs'; import fs from 'node:fs';
const codigo = `
const MOD={especiais:'shared/golpes-especiais.mjs',planilhas:'shared/golpes-planilhas.mjs',outland:'shared/outland.mjs',baseOutland:'shared/herdar-base-outland.mjs',megas:'shared/megas.mjs',evolucoes:'shared/evolucoes-cruzadas.mjs',ajustes:'shared/ajustes-especie-espelho.mjs'};
const u=(c)=>location.origin+'/'+c;
const mod={};for(const [k,v] of Object.entries(MOD)) mod[k]=await import(u(v));
const j=(c)=>fetch(u(c),{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
const [cr,novos,outlandNovos,formas,overrides]=await Promise.all(['assets/creatures.json','assets/creatures-novos.json','assets/creatures-outland-novos.json','assets/creatures-formas.json','assets/creatures-audit-overrides.json'].map(x=>j(x)));
const lista=[...(cr?.creatures??[])];for(const x of [novos,outlandNovos,formas]) if(x?.creatures?.length) lista.push(...x.creatures);
mod.outland.aplicarRemapOutlandLista(lista);
for(const o of overrides?.overrides??[]){const c=lista.find(x=>x.pokeId===o.pokeId);if(!c)continue;for(const k of ['baseHp','baseAtk','baseDef','baseSpAtk','baseSpDef','baseSpeed']) if(typeof o[k]==='number')c[k]=o[k];if(Array.isArray(o.attacks))c.attacks=o.attacks.map(a=>({...a}));}
mod.ajustes?.aplicarAjustesTipos?.((id)=>lista.filter(c=>c.pokeId===id));
mod.planilhas.aplicarGolpesDasPlanilhas((id)=>lista.filter(c=>c.pokeId===id));
mod.baseOutland.herdarBaseOutland(lista);mod.evolucoes.aplicarCadeiasTruncadas(lista);mod.evolucoes.normalizarEvolveLevel600(lista);
const esp=new Map();for(const c of lista){if(mod.outland.isEspelhoFantasmaPokeId(c.pokeId))continue;mod.especiais.injetarGolpesEspeciais(c);esp.set(c.pokeId,c);}
for(const m of mod.megas.criarEspeciesMega(lista)) esp.set(m.pokeId,m);
const mi=await import(u('shared/mistico.mjs'));const tab=await import(u('shared/pvp-tabuleiro.mjs'));const np=await import(u('shared/nota-pokemon.mjs'));const ps=await import(u('shared/pvp-passivas.mjs'));
const out=[];for(const e of esp.values()){out.push([e.pokeId,e.name,[e.type1,e.type2].filter(Boolean).map(t=>t.toLowerCase()),[e.baseHp,e.baseAtk,e.baseDef,e.baseSpAtk,e.baseSpDef,e.baseSpeed],(e.attacks||[]).map(a=>[a.name,String(a.type).toLowerCase(),a.category==='SPECIAL'?1:0,a.power,a.cooldownMs,a.learnLevel??1]),mi.ehLendarioOuMitico(e.pokeId)?1:0,tab.alcanceDaEspecie(e),ps.passivaDaEspecie(e)?.id||null,ps.ehOuTemMega(e)?999:ps.bstDaEspecie(e)]);}
const mult={};for(const pot of [1,2,3,4,5]) for(const sh of [0,1]) for(const l of [0,1]) mult[pot+'|'+sh+'|'+l]=np.multDeNascenca(pot,!!sh,!!l);
const k={};for(const x of Object.keys(np)) if(typeof np[x]==='number') k[x]=np[x];
return JSON.stringify({especies:out,EXPO_QUALIDADE:np.EXPO_QUALIDADE,mult,k});`;
const v = await naPagina(codigo); fs.mkdirSync(new URL('./dados/', import.meta.url), { recursive: true }); fs.writeFileSync(new URL('./dados/catalogo.json', import.meta.url), v); console.log('catálogo:', JSON.parse(v).especies.length, 'espécies');
