// PvP > Ver a luta: a arena em pixel-art, vista de cima, num canvas 2D sem biblioteca. Recebe uma luta pronta do motor (pvp-luta.js) e só
// desenha: quem chama cuida dos botões (pvp-simular.js). O relógio da luta anda em ms; o quadro é pedido só enquanto ela toca.
(function (root) {
  'use strict';
  const X0 = 11, Y0 = 8, COLS = 8, LINS = 10;   // as casas 11–18 × 8–17 do mapa do jogo
  const T = 40, MX = 14, MY = 22;               // lado de uma casa e margens, em pontos do desenho
  const LARG = COLS * T + 2 * MX, ALT = LINS * T + 2 * MY;
  const ANDAR = 230, BOTE = 170, VOO = 230, EFEITO = 520, NUMERO = 800, QUEDA = 720, PASSIVA = 900;
  const DEPOIS = 1100;   // o que a tela ainda mostra depois do último golpe: a queda e o número
  // as cores dos efeitos: mais vivas que as das etiquetas, que são escurecidas para o texto branco
  const COR = { normal: '#e8e4d0', fire: '#ff8a3c', water: '#5ab4ff', electric: '#ffe14d', grass: '#7be05a', ice: '#a5f0ff', fighting: '#ff6b57', poison: '#d07bff', ground: '#e8c06a', flying: '#b8c8ff', psychic: '#ff7ab8', bug: '#c6e04a', rock: '#d8bf7a', ghost: '#a88cff', dragon: '#8f7bff', dark: '#9a86b0', steel: '#d5dde8', fairy: '#ffb0dc' };
  const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const suave = (x) => x * x * (3 - 2 * x);
  // sorteio fixo por número: o mesmo golpe solta sempre as mesmas partículas (voltar no tempo mostra igual)
  const acaso = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  // ---------- contas da luta (sem desenho; testadas em ferramentas/testes/pvp-arena.test.mjs) ----------
  // onde está, com quanta vida e se está de pé cada um no momento t
  function estadoEm(luta, t) {
    const s = new Map(luta.unidades.map((u) => [`${u.lado}-${u.i}`, { cx: u.cx, cy: u.cy, de: null, tm: -1e9, hp: u.vida, antes: u.vida, th: -1e9, caiu: null }]));
    for (const [tp, l, i, cx, cy] of luta.passos) { if (tp > t) break; const x = s.get(`${l}-${i}`); x.de = { cx: x.cx, cy: x.cy }; x.cx = cx; x.cy = cy; x.tm = tp; }
    for (const e of luta.eventos) {
      if (e.t > t) break;
      if (e.hp != null && e.al != null) { const x = s.get(`${e.al}-${e.ai}`); if (e.hp !== x.hp) { x.antes = t - x.th < 400 ? Math.max(x.antes, x.hp) : x.hp; x.hp = e.hp; x.th = e.t; } }
      if (e.k === 'cai') s.get(`${e.l}-${e.i}`).caiu = e.t;
    }
    return s;
  }
  // a câmera lenta em volta de um Z-Move: 1 é o ritmo normal
  const ritmo = (t, zs) => (zs.some((z) => t >= z - 380 && t <= z + 300) ? 0.32 : 1);
  // eventos e passos em ordem de tempo (o motor os junta por assunto)
  const arrumar = (l) => ({ ...l, eventos: l.eventos.slice().sort((a, b) => a.t - b.t), passos: l.passos.slice().sort((a, b) => a[0] - b[0]) });

  // ---------- o chão ----------
  function pintarChao(piso, doc) {
    const c = doc.createElement('canvas'); c.width = LARG; c.height = ALT;
    const g = c.getContext('2d'), P = 4;   // cada "pixel" da arte vale 4 pontos
    const ponto = (x, y, cor, w = P, h = P) => { g.fillStyle = cor; g.fillRect(x, y, w, h); };
    // o gramado escuro em volta
    for (let y = 0; y < ALT; y += P) for (let x = 0; x < LARG; x += P) { const r = acaso(x * 3.1 + y * 7.7); ponto(x, y, r > 0.93 ? '#2c4a35' : r > 0.62 ? '#1f3828' : '#1b3224'); }
    const tem = (cx, cy) => piso.has(`${cx},${cy}`);
    for (const k of piso) {
      const [cx, cy] = k.split(',').map(Number), x = MX + (cx - X0) * T, y = MY + (cy - Y0) * T, meu = cy >= 13;
      const tons = meu ? ['#b98f5f', '#c39a69', '#af8555'] : ['#8d94ab', '#979eb5', '#838aa1'];
      ponto(x, y, tons[0], T, T);
      for (let j = 0; j < T; j += P) for (let i = 0; i < T; i += P) { const r = acaso(cx * 91 + cy * 57 + i * 1.7 + j * 9.3); if (r > 0.86) ponto(x + i, y + j, tons[1]); else if (r < 0.09) ponto(x + i, y + j, tons[2]); }
      // a junta das lajotas, para contar as casas
      ponto(x, y, 'rgba(0,0,0,.13)', T, 2); ponto(x, y, 'rgba(0,0,0,.13)', 2, T);
      // a mureta onde o piso acaba
      const borda = meu ? '#6e4d2f' : '#4d5369', luz = meu ? '#8f6841' : '#6a718a';
      if (!tem(cx, cy - 1)) { ponto(x, y - 8, luz, T, 4); ponto(x, y - 4, borda, T, 4); }
      if (!tem(cx, cy + 1)) { ponto(x, y + T, luz, T, 3); ponto(x, y + T + 3, borda, T, 7); }
      if (!tem(cx - 1, cy)) ponto(x - 4, y - 4, borda, 4, T + 8);
      if (!tem(cx + 1, cy)) ponto(x + T, y - 4, borda, 4, T + 8);
    }
    // a linha do meio e o círculo da arena, em pontos grossos
    const mx = LARG / 2, my = MY + 5 * T;
    g.fillStyle = 'rgba(255,255,255,.6)';
    for (let x = MX + 4; x < LARG - MX - 4; x += P) if (Math.abs(x + 2 - mx) > 30) g.fillRect(x, my - 2, P, P);
    for (const raio of [30, 10]) for (let a = 0; a < 360; a += raio > 20 ? 5 : 15) { const r = (a * Math.PI) / 180; g.fillRect(Math.round((mx + Math.cos(r) * raio) / P) * P - 2, Math.round((my + Math.sin(r) * raio) / P) * P - 2, P, P); }
    return c;
  }

  // ---------- o efeito de cada tipo no alvo ----------
  const ESTILO = { fire: 'sobe', water: 'gota', ice: 'estilhaco', electric: 'raio', grass: 'folha', bug: 'folha', psychic: 'anel', ghost: 'anel', dark: 'corte', fairy: 'brilho', ground: 'pedra', rock: 'pedra', steel: 'estilhaco', fighting: 'estrela', normal: 'estrela', flying: 'corte', dragon: 'sobe', poison: 'bolha' };
  function impacto(g, tipo, cor, x, y, k, semente, grande) {
    const estilo = ESTILO[tipo] || 'estrela', n = grande ? 22 : 10, f = grande ? 1.9 : 1, sai = suave(lim(k * 1.3));
    g.globalAlpha = lim(1.25 - k * 1.25);
    const q = (px, py, lado, c = cor) => { g.fillStyle = c; g.fillRect(Math.round(px - lado / 2), Math.round(py - lado / 2), Math.round(lado), Math.round(lado)); };
    if (estilo === 'anel' || estilo === 'brilho') {
      for (const at of [0, 0.25]) { const kk = lim((k - at) / 0.75); if (kk <= 0) continue; const raio = (5 + kk * 20) * f; for (let a = 0; a < 14; a++) { const r = (a / 14) * Math.PI * 2 + kk * 1.4; q(x + Math.cos(r) * raio, y + Math.sin(r) * raio, estilo === 'brilho' && a % 2 ? 5 : 3, a % 3 ? cor : '#fff'); } }
    } else if (estilo === 'raio') {
      g.lineWidth = grande ? 5 : 3;
      for (let b = 0; b < (grande ? 4 : 2); b++) {
        g.strokeStyle = b % 2 ? '#fff' : cor; g.beginPath();
        let px = x + (acaso(semente + b) - 0.5) * 26 * f; g.moveTo(px, y - 34 * f);
        for (let s = 1; s <= 5; s++) { px = x + (acaso(semente + b * 9 + s + Math.floor(k * 6)) - 0.5) * 24 * f * (1 - s / 6); g.lineTo(px, y - 34 * f + s * 8 * f); }
        g.stroke();
      }
    } else if (estilo === 'corte') {
      g.lineWidth = grande ? 6 : 3; g.lineCap = 'round';
      for (let b = -1; b <= 1; b++) { const c = lim(k * 2.4), o = b * 8 * f; g.strokeStyle = b ? cor : '#fff'; g.beginPath(); g.moveTo(x + 16 * f + o, y - 17 * f); g.lineTo(x + 16 * f + o - 30 * f * c, y - 17 * f + 34 * f * c); g.stroke(); }
    } else {
      for (let i = 0; i < n; i++) {
        const a = acaso(semente + i * 3.3) * Math.PI * 2, v = 0.45 + acaso(semente + i * 7.9) * 0.75, claro = i % 3 === 0 ? '#fff' : cor;
        const dx = Math.cos(a) * 21 * v * sai * f, dy = Math.sin(a) * 21 * v * sai * f;
        if (estilo === 'sobe') q(x + dx * 0.7, y + 9 - 34 * v * sai * f, (6 - 4 * k) * (grande ? 1.4 : 1), i % 3 ? cor : '#ffe08a');
        else if (estilo === 'bolha') q(x + dx * 0.8, y + 6 - 24 * v * sai * f, 3 + 3 * v, claro);
        else if (estilo === 'gota') q(x + dx, y + dy * 0.6 + 26 * k * k * f, 4, claro);
        else if (estilo === 'folha') q(x + dx + Math.sin(k * 9 + i) * 4, y + dy * 0.8, i % 2 ? 5 : 3);
        else if (estilo === 'pedra') q(x + dx, y - Math.abs(Math.sin(lim(k * 1.2) * Math.PI)) * 22 * v * f + 8, 4 + 3 * v, i % 3 ? cor : '#6b573d');
        else if (estilo === 'estilhaco') { q(x + dx * 1.1, y + dy * 1.1, 4, claro); q(x + dx * 0.8, y + dy * 0.8, 2, '#fff'); } else q(x + dx, y + dy, 5 - 3 * k, claro);
      }
    }
    g.globalAlpha = 1;
  }

  // o: { tela (canvas), luta, entrada, piso, sprite(id, shiny), corPassiva(id), nomePassiva(id), nomeGolpe(n), curto(n), rotulo, simples, aoTempo(t, estado), aoFim, aoTocar }
  function criar(o) {
    const doc = o.tela.ownerDocument, luta = arrumar(o.luta), g = o.tela.getContext('2d');
    const zs = o.simples ? [] : luta.eventos.filter((e) => e.k === 'golpe' && e.z).map((e) => e.t);
    const chao = pintarChao(o.piso, doc);
    const FIM = luta.ms + (o.simples ? 0 : DEPOIS);
    let t = 0, vel = 1, tocando = false, quadro = 0, ultimo = 0, morto = false, escala = 1;
    const U = luta.unidades.map((u) => {
      const e = o.entrada[u.lado][u.i], img = new root.Image();
      const x = { ...u, chave: `${u.lado}-${u.i}`, img, branco: null, passiva: e.passiva };
      img.onload = () => {
        if (morto) return;
        // a silhueta branca que pisca quando ele leva um golpe
        const b = doc.createElement('canvas'); b.width = img.naturalWidth; b.height = img.naturalHeight;
        const h = b.getContext('2d'); h.drawImage(img, 0, 0); h.globalCompositeOperation = 'source-in'; h.fillStyle = '#fff'; h.fillRect(0, 0, b.width, b.height);
        x.branco = b; if (!tocando) desenhar();
      };
      img.src = o.sprite(e.id, e.shiny);
      return x;
    });
    const px = (cx) => MX + (cx - X0) * T + T / 2, py = (cy) => MY + (cy - Y0) * T + T / 2;
    const texto = (s, x, y, cor, tam, alfa = 1) => { g.globalAlpha = lim(alfa); g.font = `700 ${tam}px "Google Sans", "Segoe UI", sans-serif`; g.textAlign = 'center'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,8,10,.9)'; g.strokeText(s, x, y); g.fillStyle = cor; g.fillText(s, x, y); g.globalAlpha = 1; };

    function medir() {
      const dpr = root.devicePixelRatio || 1, l = o.tela.clientWidth || LARG;
      escala = Math.max(1, (l * dpr) / LARG);
      const w = Math.round(LARG * escala), h = Math.round(ALT * escala);
      if (o.tela.width !== w || o.tela.height !== h) { o.tela.width = w; o.tela.height = h; }
    }

    function desenhar() {
      const s = estadoEm(luta, t);
      g.setTransform(escala, 0, 0, escala, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(chao, 0, 0);
      // o que está acontecendo agora: do bote (antes do golpe) até o número sumir
      const agora = [];
      for (const e of luta.eventos) { if (e.t > t + VOO + 200) break; if (e.t >= t - Math.max(NUMERO, PASSIVA)) agora.push(e); }
      const pos = new Map();
      for (const u of U) {
        const x = s.get(u.chave), k = x.de ? suave(lim((t - x.tm) / ANDAR)) : 1, de = x.de || x;
        const p = { x: px(de.cx + (x.cx - de.cx) * k), y: py(de.cy + (x.cy - de.cy) * k), pulo: o.simples || k >= 1 ? 0 : Math.sin(k * Math.PI) * 5, dx: 0, dy: 0, pisca: 0 };
        pos.set(u.chave, p);
      }
      const base = new Map([...pos].map(([k, p]) => [k, { x: p.x, y: p.y }]));
      let z = null;
      if (!o.simples) for (const e of agora) {
        if (e.k !== 'golpe') continue;
        const a = pos.get(`${e.l}-${e.i}`), d = pos.get(`${e.al}-${e.ai}`), dist = Math.hypot(d.x - a.x, d.y - a.y) || 1, perto = dist < T * 1.6;
        // o bote: vai até o alvo e volta; quem atira só recua um pouco
        const f = 1 - Math.abs(t - e.t) / BOTE;
        if (f > 0) { const q = suave(f) * (perto ? Math.min(20, dist * 0.45) : t < e.t ? -5 : 4); a.dx += ((d.x - a.x) / dist) * q; a.dy += ((d.y - a.y) / dist) * q; }
        const apos = t - e.t;
        if (apos >= 0 && apos < 200 && e.dano > 0) { d.pisca = Math.max(d.pisca, 1 - apos / 200); d.dx += Math.sin(apos / 14) * 3 * (1 - apos / 200) * (e.z ? 2.4 : 1); }
        if (e.z && t > e.t - 380 && t < e.t + 420) z = e;
      }
      if (z) { g.fillStyle = `rgba(6,6,16,${0.55 * lim(1 - Math.abs(t - z.t) / 420)})`; g.fillRect(0, 0, LARG, ALT); }

      // de trás para a frente, para quem está embaixo cobrir quem está em cima
      for (const u of [...U].sort((a, b) => pos.get(a.chave).y - pos.get(b.chave).y)) {
        const x = s.get(u.chave), p = pos.get(u.chave), meu = u.lado === 0;
        const q = x.caiu == null ? 0 : o.simples ? 1 : lim((t - x.caiu) / QUEDA);
        if (q >= 1) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(p.x - 10, p.y + 8, 20, 4); continue; }
        g.globalAlpha = 1 - q;
        // a base com a cor do lado
        g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(p.x, p.y + 13, 15, 6, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = meu ? '#fff3d6' : '#24306a'; g.lineWidth = 2; g.stroke();
        const img = u.img;
        if (img.complete && img.naturalWidth) {
          const m = Math.min(46 / img.naturalWidth, 46 / img.naturalHeight), w = img.naturalWidth * m, h = img.naturalHeight * m;
          const X = p.x + p.dx, Y = p.y + 17 - p.pulo + p.dy;
          g.save(); g.translate(X, Y); if (q) { g.rotate((meu ? -1 : 1) * q * 1.3); g.scale(1, 1 - q * 0.5); }
          g.drawImage(img, -w / 2, -h, w, h);
          if (p.pisca && u.branco) { g.globalAlpha = p.pisca * 0.85; g.drawImage(u.branco, -w / 2, -h, w, h); }
          g.restore();
        } else texto(u.nome.slice(0, 9), p.x, p.y + 4, '#fff', 10);
        g.globalAlpha = 1;
      }

      // os golpes: o tiro, a marca do tipo e o número
      let n = 0;
      for (const e of agora) {
        const id = Math.round(e.t) + (e.l || 0) * 13 + (e.i || 0) * 31, apos = t - e.t;
        const a = base.get(`${e.l}-${e.i}`), d = e.al != null ? base.get(`${e.al}-${e.ai}`) : a;
        if (e.k === 'golpe') {
          const cor = COR[e.tipo] || '#fff', dist = Math.hypot(d.x - a.x, d.y - a.y);
          if (o.simples) { if (apos >= 0 && apos < EFEITO) { g.globalAlpha = 1 - apos / EFEITO; g.strokeStyle = cor; g.lineWidth = e.z ? 6 : 3; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(d.x, d.y); g.stroke(); g.globalAlpha = 1; } } else {
            if (apos < 0 && apos > -VOO && dist > T * 1.6) {
              const k = 1 + apos / VOO;
              for (let r = 0; r < (e.z ? 12 : 5); r++) { const kk = lim(k - r * 0.05), l = (e.z ? 13 : 8) - r * (e.z ? 0.9 : 1.3); g.globalAlpha = 1 - r / 14; g.fillStyle = r ? cor : '#fff'; g.fillRect(a.x + (d.x - a.x) * kk - l / 2, a.y + (d.y - a.y) * kk - l / 2 - Math.sin(kk * Math.PI) * 8, l, l); }
              g.globalAlpha = 1;
            }
            if (apos >= 0 && apos < EFEITO) impacto(g, e.tipo, cor, d.x, d.y, apos / EFEITO, id, e.z);
          }
          if (apos >= 0 && apos < NUMERO) { const k = apos / NUMERO; texto(e.ef === 0 ? 'Sem efeito' : `-${o.curto(e.dano)}`, d.x + (acaso(id) - 0.5) * 18, d.y - 20 - suave(lim(k * 1.6)) * 14, e.z || e.ef >= 250 ? '#ffb454' : e.ef < 100 ? '#c5c5cd' : '#fff', e.z ? 20 : e.ef >= 250 ? 14 : 12, 1.6 - k * 1.6); }
        } else if (apos >= 0) {
          const k = apos / (e.k === 'pas' ? PASSIVA : NUMERO);
          if (k >= 1) continue;
          const sobe = d.y - 18 - k * 14, op = 1.6 - k * 1.6;
          if (e.k === 'dot') texto(`-${o.curto(e.dano)}`, d.x + 12, sobe, o.corPassiva(e.nome), 11, op);
          else if (e.k === 'cura') texto(`+${o.curto(e.cura)}`, d.x, sobe, '#4ad991', 13, op);
          else if (e.k === 'esquiva') texto('Esquivou', d.x, sobe, '#fff', 12, op);
          else if (e.k === 'falha') texto('Paralisado', a.x, sobe, '#ffe14d', 12, op);
          else if (e.k === 'confuso') texto('Confuso', a.x, sobe, '#ff7de9', 12, op);
          else if (e.k === 'pas') {
            const cor = o.corPassiva(e.nome);
            if (!o.simples) { g.globalAlpha = 1 - k; g.strokeStyle = cor; g.lineWidth = 3; g.beginPath(); g.ellipse(a.x, a.y + 10, 15 + k * 18, 7 + k * 9, 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
            // muitas passivas juntas viram um borrão: escreve só as 3 mais novas
            if (n++ < 3) texto(o.nomePassiva(e.nome), a.x, a.y - 28 - k * 8, cor, 11, op);
          }
        }
      }

      // a vida por cima de tudo: a parte clara é o que ele acabou de perder
      for (const u of U) {
        const x = s.get(u.chave), p = pos.get(u.chave);
        if (x.caiu != null) continue;
        const fr = lim(x.hp / u.vida), ant = lim(x.antes / u.vida), k = lim((t - x.th) / 400), w = 34, X = Math.round(p.x - w / 2), Y = Math.round(p.y + 18);
        g.fillStyle = 'rgba(8,8,10,.85)'; g.fillRect(X - 1, Y - 1, w + 2, 6);
        if (ant > fr && k < 1) { g.fillStyle = '#fff'; g.fillRect(X, Y, w * (fr + (ant - fr) * (1 - k)), 4); }
        g.fillStyle = fr > 0.5 ? '#4ad991' : fr > 0.25 ? '#ffb027' : '#ff5f6d'; g.fillRect(X, Y, Math.max(1, w * fr), 4);
      }
      // o nome do Z-Move embaixo, para não cobrir a linha de frente
      if (z) { const k = lim(1 - Math.abs(t - z.t) / 420); g.globalAlpha = k; g.fillStyle = COR[z.tipo] || '#ff7a1a'; g.fillRect(0, ALT - 40, LARG, 36); g.fillStyle = 'rgba(8,8,10,.6)'; g.fillRect(0, ALT - 37, LARG, 30); texto(o.nomeGolpe(z.nome), LARG / 2, ALT - 15, '#fff', 20, k * 1.6); }
      if (t >= FIM) { g.fillStyle = 'rgba(8,8,10,.72)'; g.fillRect(0, ALT / 2 - 30, LARG, 60); texto(o.rotulo, LARG / 2, ALT / 2 + 8, luta.vencedor === 0 ? '#4ad991' : luta.vencedor === 1 ? '#ffb27a' : '#fff', 24); }
      if (o.aoTempo) o.aoTempo(t, s);
    }

    function andar(agora) {
      if (morto || !tocando) return;
      if (!o.tela.isConnected || !o.tela.offsetParent) { tocar(false); return; }   // saiu da tela PvP: para de gastar
      const passou = Math.min(100, agora - ultimo); ultimo = agora;
      t = Math.min(FIM, t + passou * vel * ritmo(t, zs));
      desenhar();
      if (t >= FIM) { tocar(false); if (o.aoFim) o.aoFim(); return; }
      quadro = root.requestAnimationFrame(andar);
    }
    function tocar(sim) {
      root.cancelAnimationFrame(quadro);
      tocando = sim && !morto;
      if (o.aoTocar) o.aoTocar(tocando);
      if (!tocando) return;
      if (t >= FIM) t = 0;
      ultimo = root.performance.now(); quadro = root.requestAnimationFrame(andar);
    }
    const ro = root.ResizeObserver ? new root.ResizeObserver(() => { medir(); desenhar(); }) : null;
    medir(); desenhar(); if (ro) ro.observe(o.tela);
    return {
      tocar, tocando: () => tocando, ms: FIM, luta,
      velocidade: (v) => { vel = v; },
      irPara: (x) => { t = lim(x, 0, FIM); desenhar(); },
      parar: () => { morto = true; tocar(false); if (ro) ro.disconnect(); },
    };
  }

  const API = { criar, estadoEm, ritmo, arrumar, LARG, ALT };
  if (typeof module === 'object' && module.exports) module.exports = API;
  root.PvpArena = API;
})(typeof window !== 'undefined' ? window : globalThis);
