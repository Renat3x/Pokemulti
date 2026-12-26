// Aba Preços (Mercado): quanto vale um pokémon no Mercado da Comunidade, estimado pelas vendas já concluídas dos últimos 14 dias
// (a "Tabela de preços" do próprio jogo). Código próprio do Pokemulti. SÓ LEITURA: o app nunca compra, vende nem anuncia.
// - As vendas chegam pelo webview da conta (webview-preload.js, mensagem "historico") e ficam só neste computador (IndexedDB), sem nicks.
// - As consultas seguem um ritmo lento e fixo (1,5 s entre elas, no máximo 12 por minuto, uma de cada vez) e param 3 min se o jogo pedir calma.
// - O motor compara com vendas da mesma espécie, mesmo shiny e mesma moeda, pesando potência, nota, nível e idade da venda,
//   e corrige cada venda pelo ajuste da espécie (potência, nota e nível) antes de tirar a mediana, como o Precificador do Brião.
(function (raiz) {
  'use strict';
  const DIA = 24 * 3600 * 1000;
  const JANELA_MS = 14 * DIA;     // o preço compara só vendas dos últimos 14 dias, e a busca no jogo não vai mais longe que isso
  const GUARDA_MS = 14 * DIA;     // vendas com mais de 2 semanas são apagadas deste computador (na abertura e a cada 6 h)

  // ---------------- motor (puro: sem tela, sem jogo) ----------------
  // Calibrado pelo Precificador do Brião (briaoale.github.io/tools/precificador-pokemon): vizinhos com pesos gaussianos em poder,
  // nota e nível, meia-vida de 14 dias, nenhuma venda com mais de 30% do peso, preço = ajuste do mercado + mediana dos resíduos, -9%.
  // Com o poder PvE da ficha (alvo.pve), entram também vendas de outras espécies, pesadas pelo parentesco: mesma família (última
  // evolução) 1, mesmos tipos 0,2, um tipo em comum 0,05, outras 0,01. Sem o poder, só a mesma espécie, com a potência no lugar dele.
  const CFG = { pveSigma: 0.15, notaSigma: 0.3, levelSigma: 0.8, levelSigmaShiny: 1.6, meiaVidaDias: 14, minPeso: 1e-5, maxShare: 0.3, vies: Math.log(1.09), viesAmostra: 60, viesPrior: 30, viesMax: Math.log(1.5), minAjuste: 10, minPreco: 2, camadas: [1, 0.2, 0.05, 0.01], familiaK: 2, megaPeso: 0.2, parteNivel: 0.6 };
  const ehMega = (id) => (id >= 3000 && id < 4000) || (id >= 9000 && id < 10000);   // números das Megas no jogo (9000+: a segunda Mega da espécie)
  // Os selos de Z-Move e AoE que a Tabela mostra são os de agora, não os da hora da venda: só valem como certos se a venda foi lida até 2 h depois.
  const LIDA_LOGO_MS = 2 * 3600 * 1000;
  const POT_MULT = [1, 1.05, 1.1, 1.25, 2];   // multiplicador de status por potência (fórmula do jogo)
  const Motor = (() => {
    // poder PvE relativo pela potência: os status escalam com o multiplicador e o poder é ataque × HP × defesa
    const lnPoder = (pot) => 3 * Math.log(POT_MULT[Math.min(5, Math.max(1, Math.round(pot || 1))) - 1]);
    // a Mega tem a nota da forma normal + 0,1 (um passo de evolução), sem o mercado pagar por isso: compara pela da forma normal
    const notaDe = (v) => (v.nota != null && ehMega(v.especie) ? v.nota - 0.1 : v.nota);
    const lnPve = (v) => (v.pve > 0 ? Math.log(v.pve) : lnPoder(v.potencia));
    const gauss = (d, s) => Math.exp(-((d / s) ** 2) / 2);
    // 0 = mesma família, 1 = mesmos tipos, 2 = um tipo em comum, 3 = outra
    function camada(alvo, v) {
      if (v.especie === alvo.especie || (alvo.familia && v.familia === alvo.familia)) return 0;
      const a = alvo.tipos || [], b = v.tipos || [];
      if (a.length && a.length === b.length && a.every((t) => b.includes(t))) return 1;
      return a.some((t) => b.includes(t)) ? 2 : 3;
    }
    // quanto uma venda se parece com o pokémon avaliado (0 a 1)
    function semelhanca(alvo, v, agora) {
      const dPve = lnPve(v) - lnPve(alvo);
      if (Math.abs(dPve) > 5 * CFG.pveSigma) return 0;   // já ficaria abaixo de CFG.minPeso: poupa a conta no mercado todo
      let w = CFG.camadas[camada(alvo, v)] * gauss(dPve, CFG.pveSigma);
      if (alvo.nota != null && v.nota != null) w *= gauss(notaDe(v) - notaDe(alvo), CFG.notaSigma);
      if (ehMega(v.especie) !== ehMega(alvo.especie)) w *= CFG.megaPeso;
      if (alvo.level > 0 && v.level > 0) w *= gauss(Math.log(v.level / alvo.level), alvo.shiny ? CFG.levelSigmaShiny : CFG.levelSigma);
      w *= Math.pow(0.5, Math.max(0, (agora - v.em) / DIA) / CFG.meiaVidaDias);
      return w;
    }
    // quantil ponderado de pares {x, w} já ordenados por x
    function quantil(pares, q) {
      const total = pares.reduce((s, p) => s + p.w, 0);
      let acum = 0;
      for (const p of pares) { acum += p.w; if (acum >= q * total - 1e-12) return p.x; }
      return pares[pares.length - 1].x;
    }
    // curva não decrescente (pool adjacent violators) e leitura dela com interpolação entre os blocos
    function pav(pontos) {
      const blocos = [];
      for (const p of [...pontos].sort((a, b) => a.x - b.x)) {
        const u = blocos[blocos.length - 1];
        if (u && u.hi === p.x) { u.soma += p.y; u.n++; } else blocos.push({ soma: p.y, n: 1, lo: p.x, hi: p.x });
        while (blocos.length > 1) {
          const b = blocos[blocos.length - 1], a = blocos[blocos.length - 2];
          if (a.soma / a.n <= b.soma / b.n) break;
          a.soma += b.soma; a.n += b.n; a.hi = b.hi; blocos.pop();
        }
      }
      return blocos.map((b) => ({ m: (b.lo + b.hi) / 2, y: b.soma / b.n }));
    }
    function naCurva(c, x) {
      if (x <= c[0].m) return c[0].y;
      for (let i = 0; i < c.length - 1; i++) if (x <= c[i + 1].m) return c[i].y + (x - c[i].m) / (c[i + 1].m - c[i].m) * (c[i + 1].y - c[i].y);
      return c[c.length - 1].y;
    }
    // ajuste do log do preço pelas vendas da espécie: reta (só subindo) para o poder, curvas que só sobem para nota e nível.
    // Com menos de CFG.minAjuste vendas fica só a média, e o preço vem direto dos vizinhos.
    function ajustar(vendas) {
      const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
      const y = vendas.map((v) => Math.log(v.limpo || v.preco));
      const a0 = media(y);
      if (vendas.length < CFG.minAjuste) return Object.assign(() => a0, { nivel: () => 0 });
      const lv = vendas.filter((v) => v.level > 0).map((v) => Math.log(v.level)), lvMed = lv.length ? media(lv) : 0;
      const comNota = vendas.filter((v) => v.nota != null).length >= CFG.minAjuste;
      const notas = vendas.filter((v) => v.nota != null).map(notaDe), notaMed = notas.length ? media(notas) : 0;
      const ler = { pve: lnPve, nota: (v) => (v.nota != null ? notaDe(v) : notaMed), level: (v) => (v.level > 0 ? Math.log(v.level) : lvMed) };
      const chaves = comNota ? ['pve', 'nota', 'level'] : ['pve', 'level'];
      const X = Object.fromEntries(chaves.map((k) => [k, vendas.map(ler[k])]));
      const f = Object.fromEntries(chaves.map((k) => [k, () => 0]));
      const reta = (xs, ys) => {
        const mx = media(xs), my = media(ys);
        let sxy = 0, sxx = 0;
        xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
        const k = sxx > 1e-9 ? Math.max(0, sxy / sxx) : 0;
        return (x) => k * (x - mx);
      };
      const curva = (xs, ys) => { const c = pav(xs.map((x, i) => ({ x, y: ys[i] }))); return (x) => naCurva(c, x); };
      for (let passo = 0; passo < 6; passo++) for (const k of chaves) {
        const res = y.map((v, i) => v - a0 - chaves.reduce((s, j) => (j === k ? s : s + f[j](X[j][i])), 0));
        const g = (k === 'pve' ? reta : curva)(X[k], res), m = media(X[k].map(g));
        f[k] = (x) => g(x) - m;
      }
      const g = (v) => a0 + chaves.reduce((s, k) => s + f[k](ler[k](v)), 0);
      g.nivel = (v) => f.level(ler.level(v));
      return g;
    }
    // Tira o valor do Z-Move e do AoE de cada venda, para comparar só o pokémon. `custo(venda)` diz quanto valiam no dia.
    // - lida logo depois da venda: os selos são os da venda, desconta (e sai da conta se os adicionais valiam mais que o preço).
    // - lida bem depois: quem comprou pode ter posto. Fica o que combina mais com as outras vendas: com ou sem o desconto.
    const certa = (v) => v.lida > 0 && v.lida - v.em <= LIDA_LOGO_MS;
    // As pedras da Mega estão sempre na venda: saem antes de tudo (`pedra(venda)`).
    function limparAdicionais(lista, custo, pedra) {
      if (pedra && lista.some((v) => ehMega(v.especie))) {
        const semPedra = lista.filter((v) => !ehMega(v.especie) || v.preco > pedra(v)).map((v) => { const p = ehMega(v.especie) ? pedra(v) : 0; return p > 0 ? { ...v, bruto: v.preco, preco: v.preco - p } : v; });
        return limparAdicionais(semPedra, custo).map((v) => (v.bruto ? { ...v, limpo: v.limpo || v.preco, preco: v.bruto } : v));
      }
      const c = lista.map((v) => ((v.zmove || v.aoe) && custo ? custo(v) || 0 : 0));
      if (!c.some((x) => x > 0)) return lista;
      const prontas = [], duvidas = [];
      lista.forEach((v, i) => {
        if (!c[i]) prontas.push(v);
        else if (certa(v)) { if (v.preco > c[i]) prontas.push({ ...v, limpo: v.preco - c[i] }); }
        else if (v.preco <= c[i]) prontas.push(v);
        else duvidas.push({ v, limpo: v.preco - c[i] });
      });
      if (!duvidas.length) return prontas;
      if (prontas.length < 3) return prontas.concat(duvidas.map((d) => ({ ...d.v, limpo: d.limpo })));
      const esperado = ajustar(prontas);
      return prontas.concat(duvidas.map(({ v, limpo }) => {
        const e = esperado(v);
        return Math.abs(Math.log(limpo) - e) < Math.abs(Math.log(v.preco) - e) ? { ...v, limpo } : v;
      }));
    }
    // Correção do desvio, medida no próprio mercado como faz o Precificador do Brião: refaz as vendas mais novas da faixa de nota só com
    // as de antes delas e vê quanto a conta costuma passar do preço pago. Com poucas vendas, fica perto dos 9% de sempre.
    const faixaNota = (v) => (v.shiny || !(notaDe(v) >= 4) ? 0 : notaDe(v) < 4.5 ? 1 : 2);
    function medirVies(lista, res, faixa) {
      const novas = lista.map((v, i) => i).filter((i) => faixaNota(lista[i]) === faixa).sort((a, b) => lista[b].em - lista[a].em).slice(0, CFG.viesAmostra);
      const erros = [];
      for (const i of novas) {
        const t = lista[i], pares = [];
        for (let j = 0; j < lista.length; j++) {
          if (!(lista[j].em < t.em)) continue;
          const w = semelhanca(t, lista[j], t.em);
          if (w >= CFG.minPeso) pares.push({ x: res[j], w });
        }
        if (pares.length >= 5) erros.push(quantil(pares.sort((a, b) => a.x - b.x), 0.5) - res[i]);
      }
      if (!erros.length) return CFG.vies;
      erros.sort((a, b) => a - b);
      const n = erros.length, meio = (erros[(n - 1) >> 1] + erros[n >> 1]) / 2;
      return Math.max(-CFG.viesMax, Math.min(CFG.viesMax, (n * meio + CFG.viesPrior * CFG.vies) / (n + CFG.viesPrior)));
    }
    // preço inteiro, nunca abaixo do mínimo do mercado
    const arredondar = (n) => (n > 0 ? Math.max(CFG.minPreco, Math.round(n)) : 0);
    const mercadoCache = new WeakMap();   // lista de vendas -> ajuste do mercado por moeda/shiny (o "Estimar todos" reusa)
    function estimar(alvo, vendas, opcoes = {}) {
      const agora = opcoes.agora || Date.now();
      const moeda = opcoes.moeda;
      const desde = agora - JANELA_MS;
      const daEspecie = vendas.filter((v) => v.especie === alvo.especie && v.moeda === moeda && v.preco > 0 && v.em >= desde && v.em <= agora + DIA);
      // com o poder da ficha, o mercado todo (só vendas com poder calculado) e um ajuste só para ele; sem o poder, só a espécie
      let candidatas, ajuste, res, vies = CFG.vies;
      if (alvo.pve > 0) {
        let porLista = mercadoCache.get(vendas);
        if (!porLista) { porLista = new Map(); mercadoCache.set(vendas, porLista); }
        const chave = `${moeda}|${alvo.shiny ? 1 : 0}|${agora}`;
        if (!porLista.has(chave)) {
          const lista = vendas.filter((v) => v.pve > 0 && v.moeda === moeda && !!v.shiny === !!alvo.shiny && v.preco > 0 && v.em >= desde && v.em <= agora + DIA);
          if (porLista.size >= 8) porLista.clear();
          const limpas = limparAdicionais(lista, opcoes.custo, opcoes.pedra), aj = ajustar(limpas);
          porLista.set(chave, { lista: limpas, ajuste: aj, res: limpas.map((v) => Math.log(v.limpo || v.preco) - aj(v)), vies: new Map() });
        }
        const m = porLista.get(chave), faixa = faixaNota(alvo);
        if (!m.vies.has(faixa)) m.vies.set(faixa, medirVies(m.lista, m.res, faixa));
        ({ lista: candidatas, ajuste, res } = m);
        vies = m.vies.get(faixa);
      } else {
        // o poder guardado nas vendas está em outra escala: comparado com a potência do alvo, tiraria essas vendas da conta
        candidatas = limparAdicionais(daEspecie.filter((v) => !!v.shiny === !!alvo.shiny).map((v) => (v.pve > 0 ? { ...v, pve: 0 } : v)), opcoes.custo, opcoes.pedra);
        ajuste = candidatas.length ? ajustar(candidatas) : null;
        res = candidatas.map((v) => Math.log(v.limpo || v.preco) - ajuste(v));
      }
      const base = { ok: false, vendasEspecie: daEspecie.length, candidatas: candidatas.length };
      if (!candidatas.length) return { ...base, motivo: 'sem-vendas' };
      // cada venda vira um resíduo: quanto ela saiu acima ou abaixo do que o ajuste espera para a ficha dela
      // Do mercado todo, o nível sobe muito mais o preço dos baratos que o dos caros: da diferença de nível entre a venda e o alvo entra só
      // CFG.parteNivel (medido em vendas reais de 21 a 24/12/2026: P5 acima do Nv 1.000 com erro de até 25%, de 28 para 34 em cada 100).
      const corte = alvo.pve > 0 ? 1 - CFG.parteNivel : 0;
      let pesadas = candidatas.map((v, i) => ({ v, w: semelhanca(alvo, v, agora), x: res[i] - corte * (ajuste.nivel(alvo) - ajuste.nivel(v)) })).filter((p) => p.w >= CFG.minPeso);
      if (pesadas.length < 2) return { ...base, motivo: 'poucas' };
      // shiny: as outras espécies não pesam mais do que a própria família aguenta (familyK do Brião)
      if (alvo.shiny) {
        let wf = 0, wf2 = 0, wo = 0;
        for (const p of pesadas) if (camada(alvo, p.v) === 0) { wf += p.w; wf2 += p.w * p.w; } else wo += p.w;
        const s = wf > 0 && wo > 0 ? Math.min(1, CFG.familiaK * wf2 / wf / wo) : 1;
        if (s < 1) for (const p of pesadas) if (camada(alvo, p.v) !== 0) p.w *= s;
      }
      const grupos = doisGrupos(pesadas.filter((p) => camada(alvo, p.v) === 0));   // antes de tirar os extremos, que podem ser o outro grupo
      // tira preços muito fora (erro de digitação de quem vendeu, venda entre amigos): além de 3 desvios absolutos da mediana
      pesadas.sort((a, b) => a.x - b.x);
      const med = quantil(pesadas, 0.5);
      const desvios = pesadas.map((p) => ({ x: Math.abs(p.x - med), w: p.w })).sort((a, b) => a.x - b.x);
      const mad = Math.max(quantil(desvios, 0.5), 0.1);
      const limpas = pesadas.filter((p) => Math.abs(p.x - med) <= 3 * mad * 1.4826);
      if (limpas.length >= 2) pesadas = limpas;
      // nenhuma venda sozinha passa de 30% do peso
      for (let it = 0; it < 4; it++) {
        const lim = CFG.maxShare * pesadas.reduce((s, p) => s + p.w, 0);
        let mudou = false;
        for (const p of pesadas) if (p.w > lim * 1.0001) { p.w = lim; mudou = true; }
        if (!mudou) break;
      }
      // vendas efetivas só da família e dos mesmos tipos: as de longe ajudam o preço, não a confiança
      const perto = pesadas.filter((p) => camada(alvo, p.v) <= 1);
      const somaW = perto.reduce((s, p) => s + p.w, 0);
      const nEf = somaW ? (somaW * somaW) / perto.reduce((s, p) => s + p.w * p.w, 0) : 0;
      const daFamilia = pesadas.filter((p) => camada(alvo, p.v) === 0).length;
      const q50 = quantil(pesadas, 0.5);
      const centro = ajuste(alvo) + q50 - vies;
      const rapido = Math.exp(centro + quantil(pesadas, 0.25) - q50);
      const justo = Math.exp(centro);
      const esperar = Math.exp(centro + quantil(pesadas, 0.75) - q50);
      const espalhado = esperar / Math.max(rapido, 1e-9);
      const confianca = nEf >= 8 && espalhado <= 2.2 && !grupos ? 'alta' : nEf >= 3 ? 'média' : 'baixa';
      const wMax = Math.max(...pesadas.map((p) => p.w));
      const noPreco = (g) => ({ preco: arredondar(Math.exp(ajuste(alvo) + g.x - vies)), n: g.n });
      const comparaveis = pesadas.slice().sort((a, b) => b.w - a.w).slice(0, 12).map((p) => ({ ...p.v, parecido: p.w / wMax }));
      return {
        ...base, ok: true, moeda, confianca, nEf, usadas: pesadas.length, daFamilia, grupos: grupos && { barato: noPreco(grupos.barato), caro: noPreco(grupos.caro) },
        rapido: arredondar(rapido), justo: arredondar(justo), esperar: arredondar(Math.max(esperar, justo)), comparaveis,
      };
    }
    // As vendas parecidas se dividem em dois preços bem diferentes? `pontos`: [{ x: log do preço corrigido para a ficha avaliada, w }].
    // Só diz que sim com 5+ vendas e 20%+ do peso de cada lado, um grupo 1,6x mais caro que o outro e os dois bem separados (o corte
    // explica 80 a 90% da variação, mais exigente com poucas vendas; preços espalhados por igual dão 75%). Devolve { barato, caro } com o preço (log) e o número de vendas.
    function doisGrupos(pontos) {
      const ps = [...pontos].sort((a, b) => a.x - b.x);
      if (ps.length < 10) return null;
      const soma = (l, f) => l.reduce((s, p) => s + f(p), 0);
      const W = soma(ps, (p) => p.w), m = soma(ps, (p) => p.w * p.x) / W;
      const total = soma(ps, (p) => p.w * (p.x - m) ** 2);
      if (!(total > 1e-9)) return null;
      let melhor = null, wa = 0, sa = 0;
      for (let i = 1; i < ps.length; i++) {
        wa += ps[i - 1].w; sa += ps[i - 1].w * ps[i - 1].x;
        if (i < 5 || ps.length - i < 5 || wa < 0.2 * W || wa > 0.8 * W) continue;
        const ma = sa / wa, mb = (m * W - sa) / (W - wa);
        const explica = (wa * (ma - m) ** 2 + (W - wa) * (mb - m) ** 2) / total;
        if (!melhor || explica > melhor.explica) melhor = { i, explica };
      }
      if (!melhor || melhor.explica < (ps.length < 20 ? 0.9 : ps.length < 50 ? 0.85 : 0.8)) return null;
      const lado = (l) => ({ x: quantil(l, 0.5), n: l.length });
      const barato = lado(ps.slice(0, melhor.i)), caro = lado(ps.slice(melhor.i));
      return caro.x - barato.x >= Math.log(1.6) ? { barato, caro } : null;
    }
    // Veredito de uma oferta. `pct` é quanto ela está abaixo (positivo) ou acima (negativo) da referência, o preço justo.
    // - Confiança baixa não opina; EXCEPCIONAL pede confiança alta.
    // - Com dois grupos de preço o meio engana (metade sai por 4 Gemas e metade por 300): só é desconto abaixo do grupo barato, e até BOM;
    //   e só é caro acima do grupo caro.
    // - Menos de 5 Gemas de diferença não é desconto (2 contra 3 Gemas daria "33% abaixo").
    const ROTULO = { excepcional: 'EXCEPCIONAL', otimo: 'ÓTIMO', bom: 'BOM', justo: 'JUSTO', caro: 'CARO', sem: 'POUCAS REFERÊNCIAS' };
    const MIN_GEMAS = 5;
    function veredito(preco, est) {
      const vale = !!est && est.ok && est.confianca !== 'baixa' && preco > 0 && est.justo > 0;
      const ref = !vale ? 0 : est.grupos ? Math.min(est.justo, est.grupos.barato.preco) : est.justo;
      const da = (tipo, pct = null) => ({ tipo, rotulo: ROTULO[tipo], pct, ref, vendas: vale ? est.daFamilia : 0, grupos: !!(vale && est.grupos) });
      if (!vale) return da('sem');
      const teto = est.grupos ? Math.max(est.justo, est.grupos.caro.preco) : est.justo;
      if (preco >= teto * 1.3) return { ...da('caro', Math.round((1 - preco / teto) * 100)), ref: teto };
      const r = preco / ref;
      if ((est.grupos && r > 1) || (r < 1 && est.moeda === 'orb' && ref - preco < MIN_GEMAS)) return da('justo');
      const pct = Math.round((1 - r) * 100);
      if (r > 0.85) return da('justo', pct);
      if (r > 0.75 || preco > est.rapido || est.grupos) return da('bom', pct);
      return da(r <= 0.6 && est.confianca === 'alta' ? 'excepcional' : 'otimo', pct);
    }
    // Medidor de acerto: refaz a conta de uma venda já concluída só com as vendas de ANTES dela. Devolve o erro (0,2 = 20%) ou null.
    // Venda com Z-Move ou AoE que não dá para saber se já estavam na hora fica de fora da medida.
    function refazer(venda, vendas, custo, pedra) {
      let mais = (venda.zmove || venda.aoe) && custo ? custo(venda) || 0 : 0;
      if (mais && !certa(venda)) return null;
      if (pedra && ehMega(venda.especie)) mais += pedra(venda);
      const est = estimar(venda, vendas.filter((v) => v.em < venda.em && v.id !== venda.id), { moeda: venda.moeda, agora: venda.em, custo, pedra });
      return est.ok ? Math.abs((est.justo + mais) / venda.preco - 1) : null;
    }
    const PERTO = 0.25;   // "acertou" = a estimativa ficou a até 25% do preço da venda
    function resumirAcerto(erros) {
      const l = erros.filter((e) => e !== null).sort((a, b) => a - b);
      return { n: l.length, acertos: l.filter((e) => e <= PERTO).length, tipico: l.length ? l[Math.floor(l.length / 2)] : 0 };
    }
    return { estimar, veredito, doisGrupos, refazer, resumirAcerto, semelhanca, arredondar, camada, limparAdicionais, medirVies, ehMega };
  })();

  if (raiz.__PIM_TESTE__) { raiz.__PIM_MOTOR__ = Motor; return; }
  const M = raiz.Mercado;
  if (!M || typeof document === 'undefined') return;
  const { el, limpar, fmt, MOEDA } = M;
  const $ = (s) => document.querySelector(s);

  // ---------------- vendas guardadas (IndexedDB, só neste computador) ----------------
  const vendas = new Map();   // id -> venda
  const buscas = new Map();   // "busca|moeda|shiny" -> { em, maxId }: quando cada busca foi atualizada
  let db = null;
  const abrirDb = () => new Promise((ok) => {
    try {
      const pedido = indexedDB.open('pim-precos', 1);
      pedido.onupgradeneeded = () => {
        const d = pedido.result;
        if (!d.objectStoreNames.contains('vendas')) d.createObjectStore('vendas', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('buscas')) d.createObjectStore('buscas', { keyPath: 'chave' });
      };
      pedido.onsuccess = () => ok(pedido.result);
      pedido.onerror = () => ok(null);
    } catch (_) { ok(null); }
  });
  const lerTudo = (loja) => new Promise((ok) => {
    try { const r = db.transaction(loja).objectStore(loja).getAll(); r.onsuccess = () => ok(r.result || []); r.onerror = () => ok([]); } catch (_) { ok([]); }
  });
  function gravar(loja, itens, apagar = []) {
    if (!db || (!itens.length && !apagar.length)) return;
    try {
      const tx = db.transaction(loja, 'readwrite');
      const os = tx.objectStore(loja);
      for (const x of itens) os.put(x);
      for (const k of apagar) os.delete(k);
    } catch (_) { /* sem espaço: segue só em memória */ }
  }
  const pronto = (async () => {
    db = await abrirDb();
    if (!db) return;
    for (const v of await lerTudo('vendas')) vendas.set(v.id, v);
    for (const b of await lerTudo('buscas')) buscas.set(b.chave, b);
    podar();
  })();
  // apaga as vendas com mais de 2 semanas (memória e disco), para a base não acumular
  function podar() {
    const limite = Date.now() - GUARDA_MS;
    const velhas = [];
    for (const v of vendas.values()) if (!(v.em >= limite)) velhas.push(v.id);
    velhas.forEach((id) => vendas.delete(id));
    if (velhas.length) vendasMudaram();
    gravar('vendas', [], velhas);
    desenharCache();
  }
  setInterval(podar, 6 * 3600 * 1000);
  function guardarVendas(lista) {
    const limite = Date.now() - GUARDA_MS;
    const novas = [];
    for (const v of lista) {
      if (!v || !(v.em >= limite)) continue;
      if (vendas.has(v.id)) continue;   // a primeira leitura é a mais perto da venda: os selos de Z-Move e AoE dela valem mais
      v.lida = Date.now();
      novas.push(v);
      vendas.set(v.id, v);
    }
    if (novas.length) vendasMudaram();
    gravar('vendas', novas);
    return novas.length;
  }

  // ---------------- consultas ao jogo: uma por vez, em ritmo lento ----------------
  const RITMO = { entreMs: 1500, porMinuto: 12, pausaMs: 3 * 60 * 1000, esperaMs: 9000, maxPaginas: 10, refrescoMs: 30 * 60 * 1000 };
  const MAX_PAGINA = 2000;      // a maior página que o webview-preload aceita pedir
  let seq = 8000000 + Math.floor(Math.random() * 100000);   // longe dos números que o próprio jogo usa
  let pendente = null;          // { seq, ok, falha, timer }
  let ultimoEnvio = 0;
  const envios = [];
  let pausadoAte = 0;
  let falhasSeguidas = 0;
  let foraDoArAte = 0;          // depois de 3 falhas seguidas, a Tabela fica 1 h sem ser consultada
  let corrente = Promise.resolve();
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const erro = (msg, extra = {}) => Object.assign(new Error(msg), extra);

  function consultar(pedido) {
    const tarefa = corrente.then(async () => {
      if (Date.now() < pausadoAte) throw erro(`o jogo pediu para ir mais devagar; consultas pausadas por ~${Math.ceil((pausadoAte - Date.now()) / 60000)} min`);
      if (Date.now() < foraDoArAte) throw erro('a Tabela de preços do jogo não está respondendo; nova tentativa daqui a pouco (use as vendas guardadas)');
      const conta = M.contaAtiva();
      if (conta < 0 || !M.algumaJogando()) throw erro('precisa de uma conta jogando', { semConta: true });
      const espera = ultimoEnvio + RITMO.entreMs - Date.now();
      if (espera > 0) await dormir(espera);
      while (envios.length && Date.now() - envios[0] > 60000) envios.shift();
      if (envios.length >= RITMO.porMinuto) { await dormir(60000 - (Date.now() - envios[0]) + 50); envios.shift(); }
      ultimoEnvio = Date.now();
      envios.push(ultimoEnvio);
      const meu = ++seq;
      return new Promise((ok, falha) => {
        const timer = setTimeout(() => { if (pendente && pendente.seq === meu) { pendente = null; contarFalha(); falha(erro('o jogo não respondeu')); } }, RITMO.esperaMs);
        pendente = { seq: meu, ok, falha, timer };
        M.pedir(conta, { tipo: 'historico', seq: meu, ...pedido });
      });
    });
    corrente = tarefa.catch(() => {});
    return tarefa;
  }
  function contarFalha() {
    if (++falhasSeguidas >= 3) { foraDoArAte = Date.now() + 60 * 60 * 1000; falhasSeguidas = 0; }
  }
  // chegou uma página da Tabela (pedida pelo app ou aberta por você no jogo): guarda sempre; se for a resposta esperada, libera a fila
  M.ouvir('historico', (_conta, d) => {
    guardarVendas(Array.isArray(d.vendas) ? d.vendas : []);
    if (pendente && (d.seq == null || d.seq === pendente.seq)) {
      const p = pendente; pendente = null; clearTimeout(p.timer);
      falhasSeguidas = 0; foraDoArAte = 0;
      p.ok(d);
    }
    desenharCacheLogo();
  });
  M.ouvir('erro', (_conta, d) => {
    const msg = String(d.msg || '');
    const calma = /devagar|desacelera|muitas mensagens|flood|slow down|too many|rate.?limit/i.test(msg);
    if (calma) pausadoAte = Date.now() + RITMO.pausaMs;
    if (!pendente) return;
    const p = pendente; pendente = null; clearTimeout(p.timer);
    if (!calma) contarFalha();
    p.falha(erro(calma ? 'o jogo pediu para ir mais devagar; consultas pausadas por 3 min' : `o jogo recusou a consulta (${msg.slice(0, 80)})`));
  });

  // Atualiza as vendas de uma busca (nome da espécie) numa moeda: lê página por página até chegar no que já tinha, no fim
  // da lista, em vendas de mais de 14 dias ou em RITMO.maxPaginas. Uma busca atualizada há menos de 30 min não é refeita.
  // Com `fundo` (a busca do mercado todo), a busca também guarda até onde chegou nas páginas antigas (fundoPag = próxima página a
  // ler, completo = já chegou nos 14 dias ou no fim) e, depois de pôr em dia as páginas novas, continua de lá com o que sobrou das
  // maxPaginas. As vendas novas empurram as antigas para páginas mais fundas: o salto é o número delas ÷ vendas por página, menos
  // uma página de folga (a repetida não faz mal, as vendas são guardadas por id).
  const emAndamento = new Map();
  const chaveBusca = (busca, moeda, shiny) => `${busca.toLowerCase()}|${moeda}|${shiny ? 1 : 0}`;
  function sincronizar(busca, moeda, shiny, aoProgresso, maxPaginas = RITMO.maxPaginas, fundo = false) {
    const chave = chaveBusca(busca, moeda, shiny);
    if (emAndamento.has(chave)) return emAndamento.get(chave);
    const b = buscas.get(chave);
    const inteira = !!(b && b.completo && b.dias === JANELA_MS / DIA);   // completa até a janela de antes (7 dias, até a 1.2.54): volta a ler as páginas antigas
    const falta = fundo && !inteira;
    if (b && !falta && Date.now() - b.em < RITMO.refrescoMs) return Promise.resolve({ paginas: 0, novas: 0, recente: true });
    const tarefa = (async () => {
      let maxId = b ? b.maxId : 0, novas = 0, paginas = 0, porPagina = 0, novasNoTopo = 0;
      let fundoPag = b && b.fundoPag, completo = inteira, ligou = !b || !b.maxId;
      const limite = Date.now() - JANELA_MS;
      const ler = async (pagina) => {
        if (aoProgresso) aoProgresso(pagina + 1);
        const r = await consultar({ pagina, moeda, busca, soShiny: shiny });
        paginas++;
        const lista = Array.isArray(r.vendas) ? r.vendas : [];
        novas += guardarVendas(lista);
        if (r.temMais && r.n) porPagina = Math.max(porPagina, r.n);
        const ids = lista.map((v) => v.id);
        if (ids.length) maxId = Math.max(maxId, ...ids);
        const fim = !r.temMais || !r.n || lista.some((v) => v.em < limite);
        return { ids, fim };
      };
      // 1) páginas novas, até encostar no que já tinha
      let proxima = 0;   // a primeira página ainda não lida
      while (proxima < maxPaginas) {
        const { ids, fim } = await ler(proxima++);
        const jaTinha = b && b.maxId && ids.some((id) => id <= b.maxId);
        if (b && b.maxId) novasNoTopo += ids.filter((id) => id > b.maxId).length;
        if (jaTinha) ligou = true;
        if (fim) { ligou = true; if (!jaTinha) completo = true; break; }   // sem encostar e já nos 14 dias/fim: tudo coberto
        if (jaTinha) break;
      }
      if (fundo) {
        if (!ligou) {
          // ficou mais venda nova do que cabia nesta rodada: o fundo passa a ser onde parou, e o trecho antigo é relido mais adiante
          fundoPag = proxima; completo = false;
        } else if (!completo) {
          // 2) páginas antigas, de onde a última rodada parou
          let p = fundoPag == null ? proxima : Math.max(proxima, fundoPag - 1 + (porPagina ? Math.floor(novasNoTopo / porPagina) : 0));
          while (paginas < maxPaginas && p <= MAX_PAGINA) {
            const { fim } = await ler(p++);
            if (fim) { completo = true; break; }
          }
          fundoPag = p;
          if (p > MAX_PAGINA) completo = true;
        }
      }
      const nova = { chave, em: Date.now(), maxId, ...(fundo ? { fundoPag, completo, dias: JANELA_MS / DIA } : {}) };
      buscas.set(chave, nova);
      gravar('buscas', [nova]);
      return { paginas, novas };
    })();
    emAndamento.set(chave, tarefa);
    tarefa.finally(() => emAndamento.delete(chave)).catch(() => {});
    return tarefa;
  }

  // ---------------- estimativa ----------------
  let listaTudo = null;   // a mesma lista enquanto as vendas não mudam: o motor guarda a conta do mercado por lista
  const todas = () => (listaTudo = listaTudo || [...vendas.values()]);
  const agoraRedondo = () => Math.floor(Date.now() / 600000) * 600000;   // de 10 em 10 min, para reusar essa conta
  // quanto valiam os adicionais de uma venda: 10 fragmentos pelo menor preço mais perto do dia dela (até 3 dias) ou o de agora
  // `custo`: Z-Move e AoE; `pedra`: as 10 pedras de uma Mega (Mega 70014, Mega shiny 70015)
  const PEDRA = { false: 70014, true: 70015 };
  const pedraHoje = (shiny, moeda) => 10 * (M.menorPreco(PEDRA[!!shiny], moeda) || ((M.historico(PEDRA[!!shiny], moeda) || {}).atual) || 0);
  function descontos(moeda) {
    const series = {};
    const un = (id, em) => {
      const s = series[id] = series[id] || (M.historico(id, moeda) || {}).serie || [];
      let melhor = null;
      for (const p of s) if (!melhor || Math.abs(p[0] - em) < Math.abs(melhor[0] - em)) melhor = p;
      return melhor && Math.abs(melhor[0] - em) <= 3 * DIA ? melhor[1] : M.menorPreco(id, moeda) || 0;
    };
    return {
      custo: (v) => 10 * ((v.zmove ? un(ADICIONAIS.zmove.id, v.em) : 0) + (v.aoe ? un(ADICIONAIS.aoe.id, v.em) : 0)),
      pedra: (v) => 10 * un(PEDRA[!!v.shiny], v.em),
    };
  }
  // espécie pelo nome digitado: a mais vendida com aquele nome exato nas vendas guardadas
  function especiePorNome(nome) {
    const n = nome.trim().toLowerCase();
    const conta = new Map();
    for (const v of vendas.values()) if (v.nome && v.nome.toLowerCase() === n) conta.set(v.especie, (conta.get(v.especie) || 0) + 1);
    let melhor = 0, max = 0;
    for (const [e, c] of conta) if (c > max) { max = c; melhor = e; }
    return melhor;
  }
  // Poder PvE, família e tipos das fichas (webview-preload.js __pimPoderFichas, na página de uma conta aberta): é o que deixa o motor
  // usar vendas de espécies parecidas. Sem conta aberta fica sem poder e o motor usa só a mesma espécie.
  async function calcularPoder(fichas) {
    const conta = M.contaAtiva();
    if (conta < 0 || !M.refConta(conta) || !fichas.length) return null;
    try {
      const txt = await Promise.race([M.refConta(conta).wv.executeJavaScript(`window.__pimPoderFichas ? window.__pimPoderFichas(${JSON.stringify(fichas)}) : ""`), dormir(20000)]);
      const r = txt ? JSON.parse(txt) : null;
      return Array.isArray(r) && r.length === fichas.length ? r : null;
    } catch (_) { return null; }
  }
  const fichaDe = (x) => [x.especie ?? x.speciesId, x.potencia || 1, x.quality || 1, x.ivTotal || 0, !!x.shiny];
  const PVE_V = 2;   // até a 1.2.49 as espécies que não evoluem mais ficavam sem poder (pve 0): sem este número, a venda é calculada de novo
  const comPoder = (x, r) => { x.pve = r ? r[1] : 0; x.familia = r ? r[0] : 0; x.tipos = r ? r[2] : []; x.pveV = PVE_V; };
  // vendas guardadas que ainda não têm poder (pve undefined); pve 0 = não deu para calcular, não tenta de novo
  let poderCorrendo = null;
  async function calcularPoderDasVendas() {
    const todasFaltam = [...vendas.values()].filter((v) => v.pveV !== PVE_V).sort((a, b) => b.em - a.em);
    for (let i = 0; i < todasFaltam.length; i += 5000) {
      const faltam = todasFaltam.slice(i, i + 5000);
      const r = await calcularPoder(faltam.map(fichaDe));
      if (!r) return;
      faltam.forEach((v, k) => comPoder(v, r[k]));
      vendasMudaram();
      gravar('vendas', faltam);
    }
  }
  async function poderNasVendas() {
    if (!poderCorrendo) poderCorrendo = calcularPoderDasVendas().finally(() => { poderCorrendo = null; });
    return poderCorrendo;
  }
  // com uma conta jogando, já deixa o poder das vendas pronto, para a primeira ficha aberta não esperar por ele
  const adiantar = setInterval(async () => {
    if (!M.algumaJogando()) return;
    await pronto; await poderNasVendas();
    if (![...vendas.values()].some((v) => v.pveV !== PVE_V)) clearInterval(adiantar);
  }, 30000);
  async function poderNos(lista) {
    const r = await calcularPoder(lista.map(fichaDe));
    if (r) lista.forEach((p, i) => comPoder(p, r[i]));
  }
  const alvoDe = (p) => ({ especie: p.speciesId, shiny: !!p.shiny, potencia: p.potencia || 1, nota: p.nota ?? null, level: p.level || 0, pve: p.pve || 0, familia: p.familia || 0, tipos: p.tipos || [] });

  const taxa = (preco, moeda) => (moeda === 'orb' && M.formulas && M.formulas.taxaPokemonGema ? M.formulas.taxaPokemonGema(preco) : preco * 0.15);
  const liquido = (preco, moeda) => Math.floor(preco - taxa(preco, moeda));
  // " (≈ R$ 12,30)" para uma quantia em Gemas; vazio em Coins ou com "Mostrar em reais" desligado (mercado-reais.js)
  const emReais = (qtd, moeda) => { const t = moeda === 'orb' && raiz.GemasReais ? raiz.GemasReais.texto(qtd) : ''; return t ? ` (≈ ${t})` : ''; };
  // onde o pokémon está, como o jogo separa: equipe (ou em campo), Coleção ou Depot
  const LUGARES = [['equipe', 'Equipe'], ['depot', 'Depot'], ['colecao', 'Coleção']];
  // (a Coleção do jogo é a lista de pokémon travados: automation.pokemonTravado)
  const lugarDe = (p, ativo, colecao) => (p.slot != null || p.id === ativo ? 'equipe' : colecao.has(p.id) ? 'colecao' : 'depot');

  // Veredito de um anúncio, só com as vendas já guardadas (não consulta nada na hora). Sem base suficiente devolve "sem" e agenda a
  // busca daquela espécie em segundo plano (no máximo uma por minuto; a mesma espécie, só de 30 em 30 min).
  let ultimoFundo = 0;
  let porEspecie = null;            // vendas separadas por espécie, refeitas quando chega venda nova
  const avaliadas = new Map();      // "anúncio|preço|moeda" -> veredito, enquanto as vendas são as mesmas
  const vendasMudaram = () => { porEspecie = null; listaTudo = null; avaliadas.clear(); };
  function vendasDa(especie) {
    if (!porEspecie) porEspecie = vendasPorEspecie();
    return porEspecie.get(especie) || [];
  }
  // Poder das fichas que vêm da página do jogo (anúncios, ficha aberta): com ele, elas são comparadas com o mercado todo
  async function preparar(fichas) {
    await pronto;
    const faltam = fichas.filter((f) => f && f.especie > 0 && f.ivTotal > 0 && f.quality > 0 && f.pve === undefined).slice(0, 200);
    if (!faltam.length) return;
    await poderNasVendas();
    await poderNos(faltam);
  }
  const estimarFicha = (f, moeda) => Motor.estimar(
    { especie: f.especie, shiny: !!f.shiny, potencia: f.potencia || 1, nota: f.nota || null, level: f.level || 0, pve: f.pve || 0, familia: f.familia || 0, tipos: f.tipos || [] },
    f.pve > 0 ? todas() : vendasDa(f.especie), { moeda, agora: agoraRedondo(), ...descontos(moeda) });
  // adicionais de uma ficha pelo último preço que o app já viu (aqui não consulta: a resposta faria o jogo redesenhar o Mercado)
  const adicionaisDe = (f, moeda) => {
    const partes = [];
    for (const k of ['zmove', 'aoe']) if (f[k]) { const un = M.menorPreco(ADICIONAIS[k].id, moeda); if (un > 0) partes.push({ nome: ADICIONAIS[k].nome, total: un * 10 }); }
    if (Motor.ehMega(f.especie)) { const total = pedraHoje(f.shiny, moeda); if (total > 0) partes.push({ nome: 'Mega', total }); }
    return partes;
  };
  // Faixa de preço de um pokémon, para a ficha e o painel de anunciar do jogo: só com as vendas guardadas
  function sugerir(f, moeda) {
    const est = estimarFicha(f, moeda);
    if (!est.ok) return { ok: false };
    const partes = adicionaisDe(f, moeda), mais = partes.reduce((s, p) => s + p.total, 0);
    const recebe = Object.fromEntries(['rapido', 'justo', 'esperar'].map((k) => [k, liquido(est[k] + mais, moeda)]));
    const pesaram = est.comparaveis.slice(0, 6).map((v) => ({ nome: v.nome, preco: v.preco, limpo: v.limpo || 0, level: v.level, nota: v.nota, potencia: v.potencia, em: v.em, parecido: v.parecido }));
    return { ok: true, moeda, recebe, pesaram, rapido: est.rapido + mais, justo: est.justo + mais, esperar: est.esperar + mais, soPokemon: est.justo, confianca: est.confianca, usadas: est.usadas, vendas: est.daFamilia, outras: est.usadas - est.daFamilia, grupos: est.grupos, adicionais: partes };
  }
  function avaliarOferta(o) {
    if (!o || !o.especie || !(o.preco > 0)) return Motor.veredito(0, null);
    const chave = `${o.id}|${o.preco}|${o.moeda}|${o.pve > 0 ? 1 : 0}`;
    let v = avaliadas.get(chave);
    if (!v) {
      const est = estimarFicha(o, o.moeda);
      const mais = est.ok ? adicionaisDe(o, o.moeda).reduce((s, p) => s + p.total, 0) : 0;
      if (mais) {
        for (const k of ['rapido', 'justo', 'esperar']) est[k] += mais;
        if (est.grupos) for (const g of [est.grupos.barato, est.grupos.caro]) g.preco += mais;
      }
      v = Motor.veredito(o.preco, est);
      avaliadas.set(chave, v);
    }
    if (v.tipo === 'sem' && o.poke && Date.now() - ultimoFundo > 60000 && M.algumaJogando()) {
      const b = buscas.get(chaveBusca(o.poke, o.moeda, o.shiny));
      if (!b || Date.now() - b.em >= RITMO.refrescoMs) { ultimoFundo = Date.now(); sincronizar(o.poke, o.moeda, !!o.shiny).catch(() => {}); }
    }
    return v;
  }

  // ---------------- tela ----------------
  let meus = [];   // pokémon de todas as contas abertas, lidos com "Ler meus pokémon": { ...pokémon, conta, emCampo }
  const numeroBr = (s) => { const n = Number(String(s || '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const estado = (t) => { $('#pr-estado').textContent = t || ''; };
  // animação de "processando" enquanto alguma ação do usuário (estimar, ler, estimar todos) não termina
  let cargas = 0;
  const comCarga = (fn) => async (...a) => {
    cargas++; $('#pr-carga').hidden = false;
    try { return await fn(...a); } finally { $('#pr-carga').hidden = --cargas <= 0; }
  };
  const quando = (em) => { const d = (Date.now() - em) / DIA; return d < 1 / 24 ? 'agora há pouco' : d < 1 ? `há ${Math.round(d * 24)} h` : `há ${Math.round(d)} d`; };

  // Lê os pokémon de TODAS as contas abertas (até 4), cada uma pela própria página. Uma conta que ainda não entrou ou não recebeu a lista
  // do jogo fica de fora e o aviso diz qual.
  // Só entram os que têm nota 3,5 ou mais (o mínimo do Mercado no jogo) e os que chegam a 3,5 na última evolução; esses são estimados
  // como a forma evoluída (é ela que vai à venda). Só a nota decide: shiny, P5 e lendário/mítico abaixo de 3,5 também ficam de fora.
  // A nota vem da página da conta, com as fórmulas do próprio jogo (webview-preload.js, __pimMercadoVendaveis).
  function filtrarVendaveis(pokemons, v) {
    if (!v || !v.ok) return { lista: pokemons, fora: 0, evoluindo: 0, semRegra: true };
    const min = (v.min && v.min.nota) || 3.5, nivelMin = (v.min && v.min.level) || 50;
    const lista = [];
    let fora = 0, evoluindo = 0;
    for (const p of pokemons) {
      const n = v.pokemons && v.pokemons[p.id];
      if (!n) { fora++; continue; }
      if (n.nota != null && n.nota >= min - 1e-9) { lista.push({ ...p, nota: n.nota, nivelMin }); continue; }
      if (n.final && n.final.nota >= min - 1e-9) {
        evoluindo++;
        lista.push({ ...p, evolucao: p.nome, especieAntes: p.speciesId, speciesId: n.final.especie, nome: n.final.nome, nota: n.final.nota, nivelMin });
        continue;
      }
      fora++;
    }
    return { lista, fora, evoluindo, min };
  }
  const lidas = new Map();   // conta -> quantos pokémon
  async function lerMeus() {
    const abertas = [0, 1, 2, 3].filter((i) => M.refConta(i));
    if (!abertas.length) { estado('Abra uma conta no Jogo para ler os seus pokémon.'); return; }
    estado(`Lendo os pokémon de ${abertas.length === 1 ? M.nomeConta(abertas[0]) : `${abertas.length} contas`}…`);
    descartarLote();
    const novos = [], faltou = [];
    let fora = 0, evoluindo = 0, min = 3.5;
    const semRegra = [];
    lidas.clear();
    for (const conta of abertas) {
      let d = null, v = null;
      const wv = M.refConta(conta).wv;
      try { d = JSON.parse(await wv.executeJavaScript('window.__pimMercadoDados ? window.__pimMercadoDados() : ""') || 'null'); } catch (_) { d = null; }
      if (!d || !d.ok) { faltou.push(M.nomeConta(conta)); continue; }
      try { v = JSON.parse(await wv.executeJavaScript('window.__pimMercadoVendaveis ? window.__pimMercadoVendaveis() : ""') || 'null'); } catch (_) { v = null; }
      const f = filtrarVendaveis((d.pokemons || []).filter((p) => p.speciesId && p.nome), v);
      fora += f.fora; evoluindo += f.evoluindo; if (f.semRegra) semRegra.push(M.nomeConta(conta)); if (f.min) min = f.min;
      const colecao = new Set(d.travados || []);
      const daConta = f.lista.map((p) => ({ ...p, conta, emCampo: p.id === d.ativo, lugar: lugarDe(p, d.ativo, colecao) }))
        .sort((a, b) => b.emCampo - a.emCampo || (b.nota || 0) - (a.nota || 0));
      lidas.set(conta, daConta.length);
      novos.push(...daConta);
    }
    meus = novos;
    pintarContas();
    pintarMeus();
    const resumo = [...lidas].map(([c, n]) => (n ? `${fmt(n)} de ${M.nomeConta(c)}` : `nenhum de ${M.nomeConta(c)}`)).join(', ');
    const notaMin = String(min).replace('.', ',');
    const comRegra = lidas.size > semRegra.length;
    const regra = (comRegra ? ` Só os de nota ${notaMin} ou mais${evoluindo ? ` e ${fmt(evoluindo)} que ${evoluindo === 1 ? 'chega' : 'chegam'} a ${notaMin} evoluindo (estimados já evoluídos)` : ''}${fora ? `; ${fmt(fora)} de fora por nota abaixo de ${notaMin} mesmo na última evolução` : ''}.` : '')
      + (semRegra.length ? ` Em ${semRegra.join(', ')} não deu para calcular a nota pela regra do jogo (recarregue a conta): ${semRegra.length === 1 ? 'nela aparecem' : 'nelas aparecem'} todos os pokémon.` : '');
    const faltaram = faltou.length ? ` ${faltou.join(', ')} ainda não ${faltou.length === 1 ? 'recebeu' : 'receberam'} a lista do jogo (entre na conta e espere carregar).` : '';
    estado(meus.length ? `Lidos ${resumo}.${regra} Escolha um pokémon na lista para preencher os campos.${faltaram}` : `Nenhum pokémon que dê para vender.${lidas.size ? regra : ''}${faltaram}`);
  }
  // o filtro de conta: "Todas as contas" e cada conta lida, com quantos pokémon
  function pintarContas() {
    const sel = $('#pr-conta');
    const antes = sel.value;
    limpar(sel);
    sel.appendChild(new Option(`Todas as contas${lidas.size > 1 ? ` (${fmt(meus.length)})` : ''}`, 'todas'));
    for (const [c, n] of lidas) sel.appendChild(new Option(`${M.nomeConta(c)} (${fmt(n)})`, String(c)));
    sel.value = [...sel.options].some((o) => o.value === antes) ? antes : 'todas';
    sel.disabled = lidas.size < 2;
  }
  // a lista de pokémon, agrupada por conta (no filtro "Todas") ou só da conta escolhida
  function pintarMeus() {
    const sel = $('#pr-meus');
    const filtro = $('#pr-conta').value;
    const lista = filtro === 'todas' ? meus : meus.filter((p) => String(p.conta) === filtro);
    limpar(sel);
    const de = filtro === 'todas' ? (lidas.size > 1 ? `${lidas.size} contas` : M.nomeConta([...lidas.keys()][0])) : M.nomeConta(Number(filtro));
    sel.appendChild(new Option(lista.length ? `Escolha um dos ${fmt(lista.length)} pokémon de ${de}` : 'Nenhum pokémon lido', ''));
    const rotulo = (p) => `${p.shiny ? '✨ ' : ''}${nomeDe(p)} · Nv ${fmt(p.level)} · P${p.potencia}${p.nota != null ? ` · nota ${String(p.nota).replace('.', ',')}${p.evolucao ? ' evoluído' : ''}` : ''}${faltaNivel(p)}${p.emCampo ? ' (em campo)' : ''}`;
    const porConta = new Map();
    for (const p of lista) { if (!porConta.has(p.conta)) porConta.set(p.conta, []); porConta.get(p.conta).push(p); }
    for (const [conta, ps] of porConta) {
      const grupo = porConta.size > 1 || filtro === 'todas' ? document.createElement('optgroup') : sel;
      if (grupo !== sel) { grupo.label = `${M.nomeConta(conta)} (${fmt(ps.length)})`; sel.appendChild(grupo); }
      for (const p of ps.slice(0, 1500)) grupo.appendChild(new Option(rotulo(p), `${conta}:${p.id}`));
    }
  }
  const nomeDe = (p) => (p.evolucao ? `${p.evolucao} → ${p.nome}` : p.nome);
  const faltaNivel = (p) => (p.nivelMin && (p.level || 0) < p.nivelMin ? ` · vende do Nv ${p.nivelMin}` : '');
  function preencherDe(valor) {
    const [conta, id] = String(valor).split(':');
    const p = meus.find((x) => String(x.conta) === conta && String(x.id) === id);
    if (!p) return;
    $('#pr-especie').value = p.nome;
    $('#pr-especie').dataset.especie = String(p.speciesId);
    $('#pr-especie').dataset.ficha = JSON.stringify({ quality: p.quality || 1, ivTotal: p.ivTotal || 0 });   // para o poder PvE
    $('#pr-level').value = p.level || '';
    $('#pr-nota').value = p.nota != null ? String(p.nota).replace('.', ',') : '';
    $('#pr-pot').value = String(Math.min(5, Math.max(1, p.potencia || 1)));
    $('#pr-shiny').checked = !!p.shiny;
    $('#pr-zmove').checked = !!p.zmove;
    $('#pr-aoe').checked = !!p.aoe;
    if (p.shiny) $('#pr-moeda').value = 'orb';
  }

  // Texto do botão "Copiar p/ ChatGPT" da ficha do jogo (Markdown: "- Espécie: Tyranitar (#248) — ROCK / DARK", "- Nível: 1,044",
  // "- Potência: P1", "- Qualidade: 1.8", "- Nota da Calculadora: 3.575 de 10", e os IVs numa tabela "| Stat | Base | IV (1–32) |"),
  // em português ou inglês, como o Precificador do Brião lê. Devolve null sem espécie.
  function lerFicha(texto) {
    const linhas = String(texto || '').split(/\r?\n/);
    const campo = (nome) => { const re = new RegExp(`^\\s*[-*]?\\s*(?:${nome})\\s*:\\s*(.+)$`, 'i'); for (const l of linhas) { const m = l.match(re); if (m) return m[1].trim(); } return null; };
    const inteiro = (s) => { const m = String(s ?? '').match(/\d[\d.,]*/); return m ? Number(m[0].replace(/[.,]/g, '')) : null; };
    const decimal = (s) => { const m = String(s ?? '').match(/\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(',', '.')) : null; };
    const esp = campo('esp[ée]cie|species');
    const nome = esp ? esp.replace(/\s*\(#\d+\).*$/, '').replace(/\s+[—–-]\s+[A-Z /]+$/, '').replace(/✨/g, '').trim() : '';
    if (!nome) return null;
    let colIv = -1, ivTotal = 0;
    for (const l of linhas) {
      if (!l.trim().startsWith('|')) continue;
      const cel = l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (/^stat$/i.test(cel[0])) { colIv = cel.findIndex((c) => /^iv\b/i.test(c)); continue; }
      if (colIv > 0 && /^(hp|atk|def|sp\.?\s*atk|sp\.?\s*def|spd|speed|spe)$/i.test(cel[0])) ivTotal += inteiro(cel[colIv]) || 0;
    }
    return { nome, shiny: /^(sim|yes|true)\b/i.test(campo('shiny') || ''), level: inteiro(campo('n[íi]vel|level')), potencia: inteiro(campo('pot[êe]ncia|potency')),
      quality: decimal(campo('qualidade|quality')), nota: decimal(campo('nota(?: da calculadora)?|calculator score')), ivTotal };
  }
  let fichaTimer = null;
  function colarFicha() {
    const f = lerFicha($('#pr-ficha').value);
    if (!f) { if ($('#pr-ficha').value.trim()) estado('Não achei a espécie no texto: cole o texto inteiro do botão "Copiar p/ ChatGPT" da ficha.'); return; }
    const e = $('#pr-especie');
    delete e.dataset.especie;
    e.value = f.nome; e.dataset.nome = f.nome;
    e.dataset.ficha = JSON.stringify({ quality: f.quality || 1, ivTotal: f.ivTotal || 0 });   // para o poder PvE
    $('#pr-level').value = f.level || '';
    $('#pr-nota').value = f.nota != null ? String(f.nota).replace('.', ',') : '';
    $('#pr-pot').value = String(Math.min(5, Math.max(1, f.potencia || 1)));
    $('#pr-shiny').checked = f.shiny;
    if (f.shiny) $('#pr-moeda').value = 'orb';
    $('#pr-meus').value = '';
    comCarga(estimarDoFormulario)();
  }

  // ---------------- todos de uma vez ----------------
  // Estima todos os pokémon lidos: primeiro na hora, com as vendas guardadas; depois atualiza as vendas de cada espécie (as com mais
  // pokémon primeiro), na mesma fila lenta das consultas (até LOTE_PAGINAS páginas cada; o que foi atualizado há menos de 30 min
  // não é consultado de novo), e refaz os preços daquela espécie. Normais na moeda escolhida no formulário, shiny sempre em Gemas.
  const LOTE_PAGINAS = 3;
  const LOTE_LINHAS = 200;    // linhas desenhadas antes do "Mostrar todos"
  let lote = null;            // { ger, itens: [{ p, moeda, chave, est }], status: Map(chave -> fila|buscando|pronta|falhou), feitas, total, fim, motivo, atual, todos }
  let loteGer = 0;
  const vendasPorEspecie = () => { const m = new Map(); for (const v of vendas.values()) { if (!m.has(v.especie)) m.set(v.especie, []); m.get(v.especie).push(v); } return m; };
  // valor dos adicionais (10 fragmentos cada) por moeda, lido no começo do "Estimar todos": { orb: { zmove, aoe }, gold: {...} }
  let adicLote = {};
  function reestimar(itens) {
    const mapa = vendasPorEspecie(), tudo = todas(), agora = agoraRedondo();
    const desc = { orb: descontos('orb'), gold: descontos('gold') };
    for (const it of itens) {
      const p = it.p;
      it.est = Motor.estimar(alvoDe(p), p.pve > 0 ? tudo : mapa.get(p.speciesId) || [], { moeda: it.moeda, agora, ...desc[it.moeda] });
      const ad = adicLote[it.moeda] || {};
      const soma = (p.zmove ? ad.zmove || 0 : 0) + (p.aoe ? ad.aoe || 0 : 0) + (Motor.ehMega(p.speciesId) ? pedraHoje(p.shiny, it.moeda) : 0);
      if (it.est.ok && soma > 0) for (const k of ['rapido', 'justo', 'esperar']) it.est[k] += soma;
    }
  }
  function descartarLote() {
    loteGer++; lote = null;
    if ($('#pr-lote')) $('#pr-lote').hidden = true;
    pintarBotaoLote();
  }
  function pintarBotaoLote() {
    const rodando = !!(lote && !lote.fim);
    $('#pr-todos span').textContent = rodando ? 'Parar' : 'Estimar todos';
    $('#pr-todos').classList.toggle('on', rodando);
  }
  async function estimarTodos() {
    if (lote && !lote.fim) {
      lote.fim = true; lote.motivo = 'Parado. As espécies que faltaram usam só as vendas já guardadas; "Estimar todos" de novo continua de onde parou.';
      pintarLote(); return;
    }
    if (!meus.length) await lerMeus();
    if (!meus.length) return;
    await pronto;
    const moedaNormal = $('#pr-moeda').value === 'gold' ? 'gold' : 'orb';
    const ger = ++loteGer;
    const itens = meus.map((p) => {
      const moeda = p.shiny ? 'orb' : moedaNormal;
      return { p, moeda, chave: `${p.nome.toLowerCase()}|${moeda}|${p.shiny ? 1 : 0}` };
    });
    adicLote = {};
    if (meus.some((p) => p.zmove || p.aoe)) {
      for (const m of new Set(itens.filter((it) => it.p.zmove || it.p.aoe).map((it) => it.moeda))) {
        const ad = await valorAdicionais(m, true, true);
        adicLote[m] = Object.fromEntries(ad.partes.map((x) => [x.nome === 'Z-Move' ? 'zmove' : 'aoe', x.total]));
      }
      if (ger !== loteGer) return;
    }
    await poderNasVendas();
    await poderNos(meus);
    reestimar(itens);
    const grupos = new Map();
    for (const it of itens) { if (!grupos.has(it.chave)) grupos.set(it.chave, []); grupos.get(it.chave).push(it); }
    const fila = [...grupos.values()].sort((a, b) => b.length - a.length || a[0].p.nome.localeCompare(b[0].p.nome));
    lote = { ger, itens, status: new Map(fila.map((g) => [g[0].chave, 'fila'])), feitas: 0, total: fila.length, fim: false, motivo: '', atual: '', todos: false };
    $('#pr-lote').hidden = false;
    pintarLote();
    if (!M.algumaJogando()) { lote.fim = true; lote.motivo = 'Sem conta jogando: preços só com as vendas já guardadas.'; pintarLote(); return; }
    for (const grupo of fila) {
      if (ger !== loteGer || lote.fim) break;
      const { chave, moeda, p } = grupo[0];
      lote.status.set(chave, 'buscando'); lote.atual = p.nome;
      pintarLoteLogo();
      try {
        await sincronizar(p.nome, moeda, !!p.shiny, null, LOTE_PAGINAS);
      } catch (e) {
        if (ger !== loteGer) return;
        lote.status.set(chave, 'falhou');
        if (!lote.fim) {
          lote.fim = true;
          lote.motivo = `Parou em ${p.nome}: ${e.message}. As espécies que faltaram usam só as vendas já guardadas; "Estimar todos" de novo continua de onde parou.`;
        }
        break;
      }
      if (ger !== loteGer) return;
      lote.status.set(chave, 'pronta'); lote.feitas++;
      await poderNasVendas();
      reestimar(grupo);
      pintarLoteLogo();
    }
    if (ger !== loteGer) return;
    lote.fim = true; lote.atual = '';
    reestimar(lote.itens);
    pintarLote();
    desenharCache();
    buscarMercado(moedaNormal);
  }

  // Vendas de TODAS as espécies (a Tabela de preços sem busca), em segundo plano e na mesma fila lenta: é a base das espécies parecidas.
  // Cada rodada (até MERCADO_PAGINAS páginas) põe em dia as páginas novas e usa o resto para continuar das antigas, de onde a última
  // parou, até chegar nos 14 dias. Enquanto faltar página antiga, uma rodada puxa a seguinte 1 min depois; completo, volta a 1 rodada
  // a cada 30 min, só das novas.
  const MERCADO_PAGINAS = 60;
  let mercadoBusca = null;      // { moeda, pagina } enquanto busca
  let mercadoTimer = null;
  async function buscarMercado(moeda = 'orb') {
    if (mercadoBusca || !M.algumaJogando()) return;
    clearTimeout(mercadoTimer); mercadoTimer = null;
    mercadoBusca = { moeda, pagina: 0 };
    let continuar = false;
    try {
      await pronto;
      const r = await sincronizar('', moeda, false, (pag) => { mercadoBusca.pagina = pag; desenharCacheLogo(); }, MERCADO_PAGINAS, true);
      if (r.novas) {
        await poderNasVendas();
        if (lote && lote.fim) { reestimar(lote.itens); pintarLote(); }
      }
      const b = buscas.get(`|${moeda}|0`);
      continuar = !r.recente && !!b && !b.completo;
    } catch (_) { /* fica com as vendas guardadas; a próxima abertura da aba tenta de novo */ }
    mercadoBusca = null;
    if (continuar) mercadoTimer = setTimeout(() => { mercadoTimer = null; buscarMercado(moeda); }, 60000);
    desenharCache();
  }
  let loteTimer = null;
  const pintarLoteLogo = () => { if (!loteTimer) loteTimer = setTimeout(() => { loteTimer = null; pintarLote(); }, 400); };
  function pintarLote() {
    pintarBotaoLote();
    if (!lote) return;
    const filtro = $('#pr-conta').value;
    const itens = lote.itens.filter((it) => filtro === 'todas' || String(it.p.conta) === filtro);
    const com = itens.filter((it) => it.est.ok);
    // somas pelo preço justo, por moeda (e por conta quando há mais de uma)
    const soma = (lista) => {
      const s = {};
      for (const it of lista) { const m = (s[it.moeda] ||= { n: 0, justo: 0, recebe: 0 }); m.n++; m.justo += it.est.justo; m.recebe += liquido(it.est.justo, it.moeda); }
      return ['orb', 'gold'].filter((m) => s[m]).map((m) => `${fmt(s[m].justo)} ${MOEDA[m]}`).join(' + ') || '—';
    };
    const resumo = $('#pr-lote-resumo');
    limpar(resumo);
    const rodando = !lote.fim;
    const somaTot = {};
    for (const it of com) { const m = (somaTot[it.moeda] ||= { n: 0, justo: 0, recebe: 0 }); m.n++; m.justo += it.est.justo; m.recebe += liquido(it.est.justo, it.moeda); }
    const cartoes = el('div', 'mc-cartoes-grade pr-lote-somas');
    for (const m of ['orb', 'gold']) {
      if (!somaTot[m]) continue;
      const c = el('div', 'card mc-cartao pr-faixa pr-destaque');
      c.append(el('small', 'lv-muted', `Soma pelo preço justo · ${fmt(somaTot[m].n)} pokémon`), el('b', '', `${fmt(somaTot[m].justo)} ${MOEDA[m]}`),
        el('small', 'lv-muted', `você recebe ≈ ${fmt(somaTot[m].recebe)} depois da taxa${emReais(somaTot[m].recebe, m)}`));
      cartoes.appendChild(c);
    }
    if (cartoes.children.length) resumo.appendChild(cartoes);
    const porLugar = valorPorLugar(com);
    if (porLugar) resumo.appendChild(porLugar);
    const linhas = [];
    if (rodando) linhas.push(`Atualizando as vendas: espécie ${fmt(Math.min(lote.feitas + 1, lote.total))} de ${fmt(lote.total)}${lote.atual ? ` (${lote.atual})` : ''}… São no máximo 12 consultas por minuto, então pode levar alguns minutos. Os preços abaixo já usam as vendas guardadas e melhoram conforme chegam mais.`);
    else if (lote.motivo) linhas.push(lote.motivo);
    else linhas.push(`Vendas de ${fmt(lote.total)} ${lote.total === 1 ? 'espécie atualizadas' : 'espécies atualizadas'} (até ${LOTE_PAGINAS} páginas cada). Para ver todas as vendas de um pokémon, use "Detalhes".`);
    const sem = itens.length - com.length;
    if (sem) linhas.push(`${fmt(sem)} sem estimativa (poucas vendas parecidas nos últimos 14 dias${rodando ? ' ou ainda na fila' : ''}).`);
    if (filtro === 'todas' && lidas.size > 1) {
      linhas.push([...lidas.keys()].map((c) => `${M.nomeConta(c)}: ${soma(com.filter((it) => it.p.conta === c))}`).join(' · '));
    }
    for (const t of linhas) resumo.appendChild(el('div', 'lv-muted mc-estado', t));
    // a lista: maior preço justo primeiro (Gemas antes de Coins), depois os sem estimativa
    const lista = $('#pr-lote-lista');
    limpar(lista);
    const ord = itens.slice().sort((a, b) => (b.est.ok - a.est.ok) || (a.moeda === b.moeda ? 0 : a.moeda === 'orb' ? -1 : 1) || ((b.est.justo || 0) - (a.est.justo || 0)));
    const mostrar = lote.todos ? ord : ord.slice(0, LOTE_LINHAS);
    for (const it of mostrar) {
      const p = it.p, est = it.est;
      const ln = el('div', 'mc-linha pr-lote-linha');
      const img = el('img', 'mc-sprite'); img.alt = ''; img.loading = 'lazy'; img.src = window.pimSprite(p.speciesId, p.shiny);
      img.onerror = () => { img.hidden = true; };
      const info = el('div', 'mc-info');
      info.append(el('b', '', `${p.shiny ? '✨ ' : ''}${nomeDe(p)}`),
        el('small', 'lv-muted', `${M.nomeConta(p.conta)} · Nv ${fmt(p.level)} · P${p.potencia}${p.nota != null ? ` · nota ${String(p.nota).replace('.', ',')}${p.evolucao ? ' evoluído' : ''}` : ''}${faltaNivel(p)}${p.emCampo ? ' · em campo' : ''}${p.zmove ? ' · Z-Move' : ''}${p.aoe ? ' · AoE' : ''}`));
      const preco = el('div', 'pr-lote-preco');
      if (est.ok) {
        preco.append(el('b', est.confianca === 'baixa' ? 'pr-incerto' : '', `${fmt(est.justo)} ${MOEDA[it.moeda]}`),
          el('small', 'lv-muted', `rápido ${fmt(est.rapido)} · esperar ${fmt(est.esperar)} · confiança ${est.confianca}`));
      } else {
        const st = lote.status.get(it.chave);
        const txt = rodando && st === 'buscando' ? 'buscando vendas…' : rodando && st === 'fila' ? 'na fila' : est.motivo === 'poucas' ? 'poucas vendas parecidas' : 'sem vendas nos últimos 14 dias';
        preco.append(el('small', 'lv-muted', txt));
      }
      const det = el('button', 'btn', 'Detalhes'); det.type = 'button';
      det.title = 'Preencher o formulário com este pokémon e ver as vendas parecidas';
      det.addEventListener('click', () => detalhar(it));
      ln.append(img, info, preco, det);
      lista.appendChild(ln);
    }
    if (ord.length > mostrar.length) {
      const mais = el('button', 'btn pr-lote-mais', `Mostrar todos (${fmt(ord.length)})`); mais.type = 'button';
      mais.addEventListener('click', () => { lote.todos = true; pintarLote(); });
      lista.appendChild(mais);
    }
    if (!itens.length) lista.appendChild(el('div', 'lv-muted mc-estado', 'Nenhum pokémon desta conta.'));
  }
  // Quanto valem os pokémon da equipe, do Depot e da Coleção: a soma do preço justo e a faixa entre vender rápido e esperar
  function valorPorLugar(com) {
    const linhas = [];
    for (const [k, nome] of LUGARES) {
      const daqui = com.filter((it) => it.p.lugar === k);
      if (!daqui.length) continue;
      const partes = [], faixas = [];
      for (const m of ['orb', 'gold']) {
        const l = daqui.filter((it) => it.moeda === m);
        if (!l.length) continue;
        const s = (campo) => l.reduce((t, it) => t + it.est[campo], 0);
        const recebe = l.reduce((t, it) => t + liquido(it.est.justo, m), 0);
        partes.push(`${fmt(s('justo'))} ${MOEDA[m]}`);
        faixas.push(`de ${fmt(s('rapido'))} a ${fmt(s('esperar'))} ${MOEDA[m]}, você recebe ≈ ${fmt(recebe)}${emReais(recebe, m)}`);
      }
      const baixa = daqui.filter((it) => it.est.confianca === 'baixa').length;
      const verdes = daqui.filter((it) => faltaNivel(it.p)).length;
      const ln = el('div', 'mc-linha pr-lugar'), info = el('div', 'mc-info');
      info.append(el('b', '', `${nome} · ${fmt(daqui.length)} pokémon`),
        el('small', 'lv-muted', `${faixas.join(' · ')}${baixa ? ` · ${fmt(baixa)} com confiança baixa` : ''}${verdes ? ` · ${fmt(verdes)} ainda sem nível para vender` : ''}`));
      ln.append(info, el('b', 'pr-lugar-valor', partes.join(' + ')));
      linhas.push(ln);
    }
    if (!linhas.length) return null;
    const caixa = el('div', 'pr-lugares');
    caixa.append(...linhas);
    return caixa;
  }
  function detalhar(it) {
    const valor = `${it.p.conta}:${it.p.id}`;
    preencherDe(valor);
    if ([...$('#pr-meus').options].some((o) => o.value === valor)) $('#pr-meus').value = valor;
    $('#pr-especie').dataset.nome = it.p.nome;
    $('#pr-moeda').value = it.moeda;
    $('#pr-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    comCarga(estimarDoFormulario)();
  }

  let geracao = 0;
  async function estimarDoFormulario(ev) {
    if (ev) ev.preventDefault();
    const nome = $('#pr-especie').value.trim();
    if (!nome) { estado('Escreva a espécie ou escolha um dos seus pokémon.'); return; }
    const shiny = $('#pr-shiny').checked;
    let moeda = $('#pr-moeda').value === 'gold' ? 'gold' : 'orb';
    let aviso = '';
    if (shiny && moeda === 'gold') { moeda = 'orb'; $('#pr-moeda').value = 'orb'; aviso = 'Shiny só se vende em Gemas: a estimativa é em Gemas. '; }
    const alvoBase = { shiny, potencia: Number($('#pr-pot').value) || 1, nota: numeroBr($('#pr-nota').value), level: Math.round(numeroBr($('#pr-level').value) || 0) };
    const g = ++geracao;
    $('#pr-resultado').hidden = true;
    await pronto;
    if (M.algumaJogando()) {
      try {
        const r = await sincronizar(nome, moeda, shiny, (pag) => { if (g === geracao) estado(`${aviso}Buscando vendas de ${nome} na Tabela de preços do jogo… página ${pag}`); });
        if (g !== geracao) return;
        if (r.recente) aviso += 'Vendas atualizadas há menos de 30 min. ';
      } catch (e) {
        if (g !== geracao) return;
        aviso += `Não deu para atualizar agora (${e.message}); usando as vendas guardadas. `;
      }
    } else aviso += 'Sem conta jogando: usando só as vendas guardadas. ';
    const especie = (nome.toLowerCase() === ($('#pr-especie').dataset.nome || '').toLowerCase() && Number($('#pr-especie').dataset.especie)) || especiePorNome(nome);
    if (!especie) { estado(`${aviso}Nenhuma venda de "${nome}" nos últimos 14 dias. Confira o nome (como aparece no jogo).`); desenharCache(); return; }
    // com um pokémon escolhido da lista (qualidade e IVs conhecidos), entram também as vendas de espécies parecidas
    const alvo = { ...alvoBase, especie };
    let ficha = null;
    try { ficha = JSON.parse($('#pr-especie').dataset.ficha || 'null'); } catch (_) { ficha = null; }
    if (ficha && ficha.ivTotal > 0) {
      await poderNasVendas();
      await poderNos([Object.assign(alvo, { quality: ficha.quality, ivTotal: ficha.ivTotal })]);
      if (g !== geracao) return;
    }
    const est = Motor.estimar(alvo, todas(), { moeda, agora: agoraRedondo(), ...descontos(moeda) });
    if (est.ok && ($('#pr-zmove').checked || $('#pr-aoe').checked)) {
      const ad = await valorAdicionais(moeda, $('#pr-zmove').checked, $('#pr-aoe').checked);
      if (g !== geracao) return;
      for (const k of ['rapido', 'justo', 'esperar']) est[k] += ad.total;
      est.adicionais = ad;
    }
    if (est.ok && Motor.ehMega(especie)) {
      const total = pedraHoje(shiny, moeda), ad = est.adicionais || (est.adicionais = { partes: [], faltou: [] });
      if (total > 0) { for (const k of ['rapido', 'justo', 'esperar']) est[k] += total; ad.partes.push({ nome: 'Mega', un: total / 10, total }); } else ad.faltou.push('A pedra da Mega');
    }
    desenharResultado(nome, alvoBase, est, aviso);
    desenharCache();
    if (est.ok) medirAcerto(alvo, moeda, nome, () => g === geracao);
  }

  // Adicionais, como no Precificador do Brião: cada um vale 10 fragmentos (Z-Move Fragment 59194, fragmento de AoE 40530) pelo menor
  // preço de agora no catálogo do mercado. Pede o catálogo ao jogo (uma consulta) e lê o que chegar; sem preço, o adicional fica fora.
  // As vendas comparadas têm o valor dos adicionais descontado antes (descontos e Motor.limparAdicionais).
  const ADICIONAIS = { zmove: { id: 59194, nome: 'Z-Move' }, aoe: { id: 40530, nome: 'AoE' } };
  async function valorAdicionais(moeda, zmove, aoe) {
    const conta = M.contaAtiva();
    if (conta >= 0 && M.algumaJogando()) { M.pedir(conta, { tipo: 'resumo' }); await dormir(2000); }
    const partes = [], faltou = [];
    for (const [k, marcado] of [['zmove', zmove], ['aoe', aoe]]) {
      if (!marcado) continue;
      const { id, nome } = ADICIONAIS[k];
      const un = M.menorPreco(id, moeda) || ((M.historico(id, moeda) || {}).atual) || 0;
      if (un > 0) partes.push({ nome, un, total: un * 10 }); else faltou.push(nome);
    }
    return { partes, faltou, total: partes.reduce((s, p) => s + p.total, 0) };
  }

  let ultimoResultado = null;   // para redesenhar quando o valor em reais muda
  function desenharResultado(nome, alvo, est, aviso) {
    ultimoResultado = [nome, alvo, est, aviso];
    if (!est.ok) {
      const outras = est.vendasEspecie - est.candidatas;
      const dica = est.candidatas === 0 && outras > 0 ? ` Há ${outras} venda(s) ${alvo.shiny ? 'não shiny' : 'shiny'} desta espécie, mas shiny e não shiny têm preços muito diferentes.` : '';
      estado(`${aviso}${est.candidatas ? `Só ${est.candidatas} venda(s) parecida(s) de ${nome} em ${MOEDA[est.moeda || $('#pr-moeda').value]} nos últimos 14 dias: pouco para estimar.` : `Nenhuma venda ${alvo.shiny ? 'shiny ' : ''}de ${nome} em ${MOEDA[$('#pr-moeda').value]} nos últimos 14 dias.`}${dica}`);
      return;
    }
    estado(aviso.trim());
    const moeda = MOEDA[est.moeda];
    const faixas = $('#pr-faixas');
    limpar(faixas);
    const cartao = (rotulo, valor, sub, dica) => {
      const c = el('div', 'card mc-cartao pr-faixa');
      c.title = dica;
      c.append(el('small', 'lv-muted', rotulo), el('b', '', `${fmt(valor)} ${moeda}`), el('small', 'lv-muted', sub));
      return c;
    };
    faixas.append(
      cartao('Vender rápido', est.rapido, `você recebe ≈ ${fmt(liquido(est.rapido, est.moeda))}${emReais(liquido(est.rapido, est.moeda), est.moeda)}`, 'Abaixo de 3 em cada 4 vendas parecidas: deve sair logo'),
      cartao('Preço justo', est.justo, `você recebe ≈ ${fmt(liquido(est.justo, est.moeda))}${emReais(liquido(est.justo, est.moeda), est.moeda)}`, 'O meio das vendas parecidas'),
      cartao('Esperar', est.esperar, `você recebe ≈ ${fmt(liquido(est.esperar, est.moeda))}${emReais(liquido(est.esperar, est.moeda), est.moeda)}`, 'Acima de 3 em cada 4 vendas parecidas: pode demorar'),
    );
    faixas.lastChild.previousSibling.classList.add('pr-destaque');
    const outras = est.usadas - est.daFamilia;
    $('#pr-conf').textContent = `Confiança ${est.confianca} · baseada em ${est.daFamilia} venda(s) parecida(s) da mesma família${outras > 0 ? ` e ${outras} de espécies parecidas (pesam menos)` : ''}, de ${est.vendasEspecie} desta espécie em ${moeda} nos últimos 14 dias. Estimativa, não garantia.`
      + (est.adicionais ? [
        ...est.adicionais.partes.map((p) => ` Inclui ${p.nome}: 10 × ${fmt(p.un)} = ${fmt(p.total)} ${moeda}.`),
        ...est.adicionais.faltou.map((n) => ` ${n} ficou fora: sem preço no mercado agora (precisa de uma conta jogando).`),
      ].join('') : '');
    const gr = est.grupos;
    $('#pr-grupos').hidden = !gr;
    if (gr) {
      $('#pr-grupos').textContent = `Dois preços bem diferentes: ${fmt(gr.barato.n)} vendas saíram perto de ${fmt(gr.barato.preco)} ${moeda} e ${fmt(gr.caro.n)} perto de ${fmt(gr.caro.preco)}, já corrigidas para esta ficha. `
        + 'Nível, nota e potência não explicam a diferença: pode ser AoE, Z-Move, item ou negócio entre conhecidos. Perto do menor vende logo; perto do maior, só com paciência.';
    }
    const lista = $('#pr-vendas');
    limpar(lista);
    for (const v of est.comparaveis) {
      const ln = el('div', 'mc-linha');
      const img = el('img', 'mc-sprite'); img.alt = ''; img.src = window.pimSprite(v.especie, v.shiny);
      img.onerror = () => { img.hidden = true; };
      const info = el('div', 'mc-info');
      info.append(el('b', '', `${fmt(v.preco)} ${moeda}`),
        el('small', 'lv-muted', `${v.shiny ? '✨ ' : ''}${v.nome} · Nv ${fmt(v.level)} · P${v.potencia}${v.nota != null ? ` · nota ${String(v.nota).replace('.', ',')}` : ''}${v.aoe ? ' · AoE' : ''}${v.zmove ? ' · Z-Move' : ''} · vendido ${quando(v.em)}`));
      const pc = el('span', 'pr-parecido lv-muted', `${Math.round(v.parecido * 100)}% parecido`);
      pc.title = 'Quanto esta venda pesou na conta (potência, nota, nível e idade da venda)';
      ln.append(img, info, pc);
      lista.appendChild(ln);
    }
    $('#pr-resultado').hidden = false;
  }

  // Medidor: refaz a conta das últimas 20 vendas da espécie, cada uma só com as vendas de antes dela, e diz quantas a estimativa acertou
  const MEDIR_VENDAS = 20;
  async function medirAcerto(alvo, moeda, nome, vale) {
    const linha = $('#pr-acerto');
    linha.hidden = true;
    const desde = Date.now() - JANELA_MS;
    const base = alvo.pve > 0 ? todas() : todas().filter((v) => v.especie === alvo.especie).map((v) => ({ ...v, pve: 0 }));
    const testar = base.filter((v) => v.especie === alvo.especie && v.moeda === moeda && !!v.shiny === !!alvo.shiny && v.em >= desde)
      .sort((a, b) => b.em - a.em).slice(0, MEDIR_VENDAS);
    const erros = [], { custo, pedra } = descontos(moeda);
    for (const v of testar) {
      erros.push(Motor.refazer(v, base, custo, pedra));
      await dormir(0);   // solta a tela entre uma conta e outra
      if (!vale()) return;
    }
    const r = Motor.resumirAcerto(erros);
    linha.textContent = r.n < 5 ? `Acerto: ainda há poucas vendas de ${nome} para medir.`
      : `Acerto medido: em ${r.acertos} das últimas ${r.n} vendas de ${nome}, a estimativa ficou a até 25% do preço que saiu. Erro típico: ${Math.round(r.tipico * 100)}%.`;
    linha.hidden = false;
  }

  let cacheTimer = null;
  const desenharCacheLogo = () => { if (!cacheTimer) cacheTimer = setTimeout(() => { cacheTimer = null; desenharCache(); }, 1500); };
  function desenharCache() {
    const alvo = $('#pr-cache');
    if (!alvo) return;
    const especies = new Set([...vendas.values()].map((v) => v.especie)).size;
    const pausa = (Date.now() < pausadoAte ? ` · consultas pausadas a pedido do jogo por mais ~${Math.ceil((pausadoAte - Date.now()) / 60000)} min` : '')
      + (mercadoBusca ? ` · buscando as vendas de todas as espécies em ${MOEDA[mercadoBusca.moeda]}, página ${mercadoBusca.pagina || 1}` : '');
    alvo.textContent = vendas.size
      ? `${fmt(vendas.size)} ${vendas.size === 1 ? 'venda' : 'vendas'} de ${fmt(especies)} ${especies === 1 ? 'espécie guardada' : 'espécies guardadas'} neste computador (últimos 14 dias)${pausa}.`
      : `Nenhuma venda guardada ainda: elas chegam quando você estima um pokémon ou abre a Tabela de preços no jogo${pausa}.`;
  }
  async function apagarCache() {
    const antes = vendas.size;
    vendas.clear(); buscas.clear(); vendasMudaram();
    try { const tx = db.transaction(['vendas', 'buscas'], 'readwrite'); tx.objectStore('vendas').clear(); tx.objectStore('buscas').clear(); } catch (_) { /* sem banco */ }
    $('#pr-resultado').hidden = true;
    desenharCache();
    estado(antes ? `${fmt(antes)} vendas apagadas.` : '');
  }

  function iniciar() {
    if (!$('#pr-form')) return;
    $('#pr-form').addEventListener('submit', comCarga(estimarDoFormulario));
    $('#pr-ler').addEventListener('click', comCarga(lerMeus));
    $('#pr-meus').addEventListener('change', (e) => preencherDe(e.target.value));
    $('#pr-conta').addEventListener('change', () => { pintarMeus(); pintarLote(); });
    $('#pr-todos').addEventListener('click', comCarga(estimarTodos));
    // ao escolher da lista, guarda a espécie exata; se o nome for editado à mão, ela é procurada de novo pelo nome
    $('#pr-meus').addEventListener('change', () => { $('#pr-especie').dataset.nome = $('#pr-especie').value; });
    $('#pr-especie').addEventListener('input', () => { delete $('#pr-especie').dataset.especie; delete $('#pr-especie').dataset.nome; delete $('#pr-especie').dataset.ficha; });
    $('#pr-shiny').addEventListener('change', (e) => { if (e.target.checked) $('#pr-moeda').value = 'orb'; });
    $('#pr-ficha').addEventListener('input', () => { clearTimeout(fichaTimer); fichaTimer = setTimeout(colarFicha, 400); });
    $('#pr-limpar').addEventListener('click', apagarCache);
    M.aoAbrir('precos', () => { desenharCache(); if (!meus.length && M.algumaJogando()) lerMeus(); buscarMercado('orb'); });
    if (raiz.GemasReais) raiz.GemasReais.aoMudar(() => { pintarLote(); if (ultimoResultado && !$('#pr-resultado').hidden) desenharResultado(...ultimoResultado); });
    desenharCache();
  }
  iniciar();
  raiz.MercadoPrecos = { Motor, avaliarOferta, sugerir, preparar, poderNasVendas, buscarMercado, pronto, sincronizar, estimar: (alvo, moeda) => Motor.estimar(alvo, todas(), { moeda, agora: agoraRedondo(), ...descontos(moeda) }) };
})(typeof window !== 'undefined' ? window : globalThis);
