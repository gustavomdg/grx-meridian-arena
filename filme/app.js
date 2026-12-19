'use strict';
/* Meridian Arena v2: filme pré-renderizado guiado pela rolagem, mapa com setores clicáveis e vista do lugar. */
(() => {
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const ZONAS = { f: 'Pista', l: 'Nível inferior', s: 'Camarotes', u: 'Nível superior' };
const ORDEM_LISTA = ['f', 'l', 's', 'u'];
const ORDEM_MAPA = ['u', 's', 'l', 'f'];
const dinheiro = v => 'R$ ' + v.toLocaleString('pt-BR');
const pad = n => String(n).padStart(2, '0');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const corpo = document.body;
const largo = matchMedia('(min-width:901px) and (orientation:landscape)');

let D = null, N = 0, A = aspecto(), modo = 'entrada', reduz = false;
let setores = [], porChave = {}, sel = null, quente = null, ponteiroTipo = matchMedia('(hover:none)').matches ? 'touch' : 'mouse';
let alvo = 0, atual = 0, desenhado = -1, chegou = false, pronto = false;

function aspecto() { return innerWidth / innerHeight >= 1 ? 'd' : 'm'; }
function avisa(t) { $('aviso').textContent = ''; setTimeout(() => { $('aviso').textContent = t; }, 30); }

/* ---------------------------------------------------------------- quadros do filme */
const cache = { d: [], m: [] };
const carregando = { d: false, m: false };
const cv = $('filme'), ctx = cv.getContext('2d', { alpha: false });

function prioridade(n) {
  const vistos = new Set([0, n - 1]), saida = [0, n - 1];
  for (const passo of [16, 8, 4, 2, 1])
    for (let i = 0; i < n; i += passo) if (!vistos.has(i)) { vistos.add(i); saida.push(i); }
  return saida;
}
function carregaFilme(a, aoPrimeiroLote) {
  if (carregando[a]) return; carregando[a] = true;
  const fila = prioridade(N), lote = Math.ceil(N / 16) + 2;
  let feitos = 0, avisou = false;
  const proximo = () => {
    const i = fila.shift();
    if (i === undefined) return;
    const im = new Image();
    im.decoding = 'async';
    im.src = `filme/${a}/${String(i + 1).padStart(3, '0')}.webp`;
    const fim = ok => {
      if (ok) cache[a][i] = im;
      feitos++;
      if (!avisou) {
        $('barra').value = Math.min(100, 10 + 90 * feitos / lote);
        if (feitos >= lote) { avisou = true; aoPrimeiroLote && aoPrimeiroLote(); }
      }
      if (a === A) desenhado = -1;
      proximo();
    };
    im.decode().then(() => fim(true), () => fim(false));
  };
  for (let k = 0; k < 6; k++) proximo();
}
function ajustaCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; desenhado = -1; }
}
function maisPerto(i) {
  const c = cache[A];
  for (let d = 0; d < N; d++) { if (c[i - d]) return i - d; if (c[i + d]) return i + d; }
  return -1;
}
function desenha(i) {
  const j = maisPerto(i);
  if (j < 0 || j === desenhado) return;
  const im = cache[A][j], W = cv.width, H = cv.height;
  const s = Math.max(W / im.naturalWidth, H / im.naturalHeight);
  const w = im.naturalWidth * s, h = im.naturalHeight * s;
  ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  desenhado = j;
}
const CHAVES = () => [0, Math.round(N * .25), Math.round(N * .5), Math.round(N * .75), N - 1];

/* ---------------------------------------------------------------- rolagem da entrada */
function progresso() {
  const max = document.documentElement.scrollHeight - innerHeight;
  return max > 0 ? clamp(scrollY / max) : 0;
}
function faixa(p, a, b, c, d) { return p < a || p > d ? 0 : p < b ? (p - a) / (b - a) : p <= c ? 1 : (d - p) / (d - c); }
function legendas(p) {
  $('titulo').style.opacity = 1 - clamp(p / .09);
  $('entrar').style.opacity = 1 - clamp(p / .04);
  $('leg1').style.opacity = faixa(p, .26, .33, .48, .56);
  $('leg2').style.opacity = faixa(p, .64, .71, .86, .93);
}
function quadro() {
  if (modo === 'entrada' && pronto) {
    const p = progresso();
    legendas(p);
    if (reduz) {
      const k = CHAVES(); atual = k[Math.min(k.length - 1, Math.floor(p * (k.length - 1) + .25))];
    } else {
      alvo = p * (N - 1);
      atual += (alvo - atual) * .16;
      if (Math.abs(alvo - atual) < .02) atual = alvo;
    }
    desenha(Math.round(atual));
    if (p > .995 && !chegou) { chegou = true; setTimeout(() => { if (modo === 'entrada' && progresso() > .99) abreMapa(); }, reduz ? 0 : 350); }
    if (p < .97) chegou = false;
  }
  requestAnimationFrame(quadro);
}

/* ---------------------------------------------------------------- mapa */
function montaMapa() {
  const svg = $('mapa'), [W, H] = A === 'd' ? [1600, 900] : [900, 1600];
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.textContent = '';
  const im = document.createElementNS(NS, 'image');
  im.setAttribute('href', `mapa/${A}.webp`); im.setAttribute('width', W); im.setAttribute('height', H);
  svg.append(im);
  for (const z of ORDEM_MAPA) for (const s of setores) {
    if (s.zona !== z) continue;
    const pts = D.mapa[A] && D.mapa[A][s.key]; if (!pts) continue;
    const p = document.createElementNS(NS, 'polygon');
    p.setAttribute('points', pts.map(([x, y]) => (x * W).toFixed(1) + ',' + (y * H).toFixed(1)).join(' '));
    p.setAttribute('class', 'setor ' + s.zona + (sel === s ? ' escolhido' : ''));
    p.setAttribute('tabindex', '0'); p.setAttribute('role', 'button');
    p.setAttribute('aria-label', `${s.nome}, ${ZONAS[s.zona]}, a partir de ${dinheiro(s.preco)}`);
    p.dataset.k = s.key; s.poli = p; svg.append(p);
  }
  enquadra();
}
/* encaixa a arena inteira no espaço livre (fora do painel e da doca), em qualquer proporção de tela */
function enquadra() {
  if (!D || !D.mapa[A]) return;
  const [W, H] = A === 'd' ? [1600, 900] : [900, 1600];
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const k in D.mapa[A]) for (const [x, y] of D.mapa[A][k]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const mx = (x1 - x0) * .06, my = (y1 - y0) * .1;
  const bx = (x0 - mx) * W, by = (y0 - my) * H, bw = (x1 - x0 + 2 * mx) * W, bh = (y1 - y0 + 2 * my) * H;
  const vw = innerWidth, vh = innerHeight, lado = largo.matches;
  const rx = lado ? 0 : 8, ry = lado ? 64 : 92;
  const rw = (lado ? vw - Math.min(330, vw * .3) - 60 : vw) - rx * 2;
  const rh = vh - ry - (lado ? 96 : 150);
  const s = Math.min(rw / bw, rh / bh);
  const vx = bx - (rx + (rw - bw * s) / 2) / s, vy = by - (ry + (rh - bh * s) / 2) / s;
  const svg = $('mapa');
  svg.setAttribute('viewBox', `${vx.toFixed(1)} ${vy.toFixed(1)} ${(vw / s).toFixed(1)} ${(vh / s).toFixed(1)}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
}
function montaLista() {
  const box = $('lista'); box.textContent = '';
  for (const z of ORDEM_LISTA) {
    const h = document.createElement('h3'); h.textContent = ZONAS[z]; box.append(h);
    for (const s of setores) if (s.zona === z) {
      const b = document.createElement('button');
      b.dataset.k = s.key; b.innerHTML = `<span></span><small></small>`;
      b.firstChild.textContent = s.nome; b.lastChild.textContent = dinheiro(s.preco);
      s.item = b; box.append(b);
    }
  }
}
function marcaQuente(s) {
  if (quente === s) return;
  if (quente) { quente.poli && quente.poli.classList.remove('quente'); quente.item.classList.remove('quente'); }
  quente = s;
  if (s) { s.poli && s.poli.classList.add('quente'); s.item.classList.add('quente'); }
}
function balao(s, x, y) {
  const b = $('balao');
  if (!s || ponteiroTipo !== 'mouse') { b.hidden = true; return; }
  $('balaoNome').textContent = s.nome; $('balaoInfo').textContent = ZONAS[s.zona] + ' · ' + dinheiro(s.preco);
  b.style.left = x + 'px'; b.style.top = y + 'px'; b.hidden = false;
}
function escolhe(s, anunciar = true) {
  if (sel) { sel.poli && sel.poli.classList.remove('escolhido'); sel.item.classList.remove('escolhido'); }
  sel = s;
  if (s) {
    s.poli && s.poli.classList.add('escolhido'); s.item.classList.add('escolhido');
    s.item.scrollIntoView({ block: 'nearest' });
    preCarregaVista(s);
    if (anunciar) avisa(`${s.nome} escolhido, a partir de ${dinheiro(s.preco)}`);
  }
  doca();
}
function abreMapa() {
  modo = 'mapa'; corpo.dataset.modo = 'mapa';
  $('mapa').removeAttribute('hidden'); requestAnimationFrame(() => $('mapa').classList.add('on'));
  $('vista').hidden = true; $('vistaImg').classList.remove('on');
  $('abertura').hidden = true; $('painel').hidden = false; $('painel').classList.remove('aberto');
  if (!abreMapa.viu) {
    abreMapa.viu = true; $('mapa').classList.add('dicas');
    dica(ponteiroTipo === 'mouse' ? 'Passe o mouse e clique num setor' : 'Toque num setor do mapa');
    setTimeout(() => $('mapa').classList.remove('dicas'), 2600);
  }
  doca(); avisa('Mapa da arena. Escolha um setor.');
}
let dicaT = 0;
function dica(t) { const d = $('dica'); d.textContent = t; d.hidden = false; clearTimeout(dicaT); dicaT = setTimeout(() => { d.hidden = true; }, 4200); }
function voltaEntrada() {
  fechaTudo(); modo = 'entrada'; corpo.dataset.modo = 'entrada';
  $('mapa').classList.remove('on'); $('mapa').setAttribute('hidden', ''); $('vista').hidden = true; $('painel').hidden = true; $('doca').hidden = true;
  $('abertura').hidden = false; chegou = false;
  scrollTo(0, 0); atual = alvo = 0; desenhado = -1;
}

/* ---------------------------------------------------------------- vista do lugar */
const vistaUrl = s => `vista/${A}/${s.key}.webp`;
function preCarregaVista(s) { const im = new Image(); im.src = vistaUrl(s); }
function abreVista(s) {
  if (!s) return;
  escolhe(s, false);
  modo = 'vista'; corpo.dataset.modo = 'vista';
  $('painel').hidden = true; $('balao').hidden = true; $('dica').hidden = true;
  const v = $('vista'), im = $('vistaImg');
  v.hidden = false; im.classList.remove('on');
  im.alt = `Vista do palco a partir do setor ${s.nome}`;
  im.src = vistaUrl(s);
  const mostra = () => { if (sel === s && modo === 'vista') { im.classList.add('on'); setTimeout(() => { if (modo === 'vista') $('mapa').classList.remove('on'); }, 500); } };
  im.decode().then(mostra, mostra);
  const i = setores.indexOf(s);
  preCarregaVista(setores[(i + 1) % setores.length]); preCarregaVista(setores[(i - 1 + setores.length) % setores.length]);
  pan.x = pan.y = 0; aplicaPan();
  doca(); avisa(`Vista do setor ${s.nome}. Fila ${s.lugar.fila}, lugar ${s.lugar.numero}.`);
}
function fechaVista() {
  $('mapa').classList.add('on'); $('mapa').removeAttribute('hidden');
  modo = 'mapa'; corpo.dataset.modo = 'mapa';
  $('vistaImg').classList.remove('on');
  setTimeout(() => { if (modo === 'mapa') $('vista').hidden = true; }, reduz ? 0 : 450);
  $('painel').hidden = false; doca(); avisa('De volta ao mapa.');
}
const pan = { x: 0, y: 0, arrasto: null };
function aplicaPan() { $('vistaImg').style.transform = reduz ? '' : `translate(${pan.x.toFixed(2)}%,${pan.y.toFixed(2)}%)`; }

/* ---------------------------------------------------------------- doca */
function doca() {
  const d = $('doca'); d.hidden = modo === 'entrada';
  if (modo === 'entrada') return;
  const s = sel;
  if (modo === 'mapa') {
    $('rotulo').textContent = s ? s.nome : 'Escolha um setor';
    $('detalhe').innerHTML = s ? `${ZONAS[s.zona]} · a partir de <b>${dinheiro(s.preco)}</b>` : `${setores.length} setores · de <b>${dinheiro(Math.min(...setores.map(x => x.preco)))}</b> a <b>${dinheiro(Math.max(...setores.map(x => x.preco)))}</b>`;
    $('voltarTxt').textContent = 'Lista';
    $('voltar').hidden = largo.matches;
    $('seguirTxt').textContent = 'Ver do meu lugar';
    $('seguir').disabled = !s; $('seguir').style.opacity = s ? 1 : .45;
  } else {
    $('rotulo').textContent = s.nome;
    $('detalhe').innerHTML = `Fila ${pad(s.lugar.fila)} · Lugar ${pad(s.lugar.numero)} · <b>${dinheiro(s.preco)}</b>`;
    $('voltarTxt').textContent = 'Mapa'; $('voltar').hidden = false;
    $('seguirTxt').textContent = 'Garantir lugar'; $('seguir').disabled = false; $('seguir').style.opacity = 1;
  }
  d.classList.toggle('so1', $('voltar').hidden);
}
function passo(dir) {
  const i = sel ? setores.indexOf(sel) : (dir > 0 ? -1 : 0);
  const s = setores[(i + dir + setores.length) % setores.length];
  if (modo === 'vista') abreVista(s); else escolhe(s);
}

/* ---------------------------------------------------------------- ingresso */
let ticket = null;
function emite() {
  if (!sel || $('passe').open) return;
  const s = sel; ticket = s;
  const codigo = 'MDN-' + s.key.toUpperCase() + '-' + pad(s.lugar.fila) + '-' + pad(s.lugar.numero);
  $('tSetor').textContent = s.nome; $('tFila').textContent = pad(s.lugar.fila); $('tLugar').textContent = pad(s.lugar.numero);
  $('tPreco').textContent = dinheiro(s.preco); $('serie').textContent = codigo;
  $('arte').style.backgroundImage = `url("${vistaUrl(s)}")`;
  if (window.qrcode) {
    const qr = qrcode(0, 'M'); qr.addData('Meridian Arena / ORYA / ' + codigo + ' / DEMO SEM VALOR DE ENTRADA'); qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 5, margin: 20, scalable: true });
  }
  $('passe').showModal(); $('concluir').focus();
}
async function salva() {
  const s = ticket; if (!s) return;
  let arte = '';
  try {
    const blob = await (await fetch(vistaUrl(s))).blob();
    arte = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
  } catch (e) { arte = ''; }
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const qrSvg = $('qr').querySelector('svg');
  const qr = qrSvg ? qrSvg.outerHTML.replace('<svg ', '<svg x="413" y="549" width="145" height="145" ') : '';
  const serie = $('serie').textContent;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="735" viewBox="0 0 600 735">
<defs><clipPath id="c"><rect width="600" height="735" rx="29"/></clipPath></defs><g clip-path="url(#c)">
<rect width="600" height="735" fill="#f4ede3"/>${arte ? `<image href="${arte}" width="600" height="265" preserveAspectRatio="xMidYMid slice"/>` : ''}
<g fill="#1b1821" font-family="Arial,sans-serif"><text x="40" y="334" font-size="39" font-weight="900">MERIDIAN ARENA</text>
<text x="41" y="372" font-size="23">ORYA · Golden Hour World Tour · 19h</text>
<text x="40" y="448" font-weight="bold" font-size="24">${esc(s.nome)} · Fila ${pad(s.lugar.fila)} · Lugar ${pad(s.lugar.numero)}</text>
<text x="41" y="486" font-size="21">${dinheiro(s.preco)}</text><path d="M0 525H600" stroke="#6b5946" stroke-dasharray="5 8"/>
<text x="41" y="588" font-size="24" font-weight="700">Ingresso demonstrativo</text>
<text x="41" y="628" font-size="21">Sem valor de entrada</text><text x="41" y="675" font-size="17">${esc(serie)}</text></g>${qr}</g></svg>`;
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  a.href = url; a.download = 'Meridian-' + serie + '.svg'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  avisa('Ingresso salvo.');
}

/* ---------------------------------------------------------------- demonstração */
let demo = null;
function paraDemo() {
  if (!demo) return;
  demo.parar = true; demo.timers.forEach(clearTimeout); cancelAnimationFrame(demo.raf);
  demo = null; corpo.classList.remove('auto'); $('demoBarra').hidden = true;
}
function iniciaDemo() {
  paraDemo(); fechaTudo();
  const d = demo = { timers: [], parar: false, raf: 0 };
  corpo.classList.add('auto'); $('demoBarra').hidden = false;
  const total = 16000, t0 = performance.now();
  const barra = () => { if (d.parar) return; $('progresso').style.width = clamp((performance.now() - t0) / total) * 100 + '%'; d.raf = requestAnimationFrame(barra); };
  barra();
  const depois = (ms, f) => d.timers.push(setTimeout(() => { if (!d.parar) f(); }, ms));
  if (modo !== 'entrada') voltaEntrada();
  const max = () => document.documentElement.scrollHeight - innerHeight;
  if (reduz) {
    CHAVES().forEach((_, k) => depois(k * 1400, () => scrollTo(0, max() * k / 4)));
  } else {
    const dur = 8000, ini = performance.now();
    const rola = () => {
      if (d.parar) return;
      const t = clamp((performance.now() - ini) / dur), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      scrollTo(0, max() * e);
      if (t < 1) requestAnimationFrame(rola);
    };
    requestAnimationFrame(rola);
  }
  depois(9200, () => { if (modo === 'entrada') abreMapa(); });
  depois(10600, () => escolhe(porChave.l104 || setores[0]));
  depois(12400, () => abreVista(sel));
  depois(total, paraDemo);
}

/* ---------------------------------------------------------------- opções */
function fechaTudo() {
  $('opcoes').hidden = true; $('menu').setAttribute('aria-expanded', 'false');
  $('painel').classList.remove('aberto');
}
function defineReduz(v, lembrar = true) {
  reduz = v; corpo.classList.toggle('reduz', v); $('reduzir').setAttribute('aria-pressed', String(v));
  if (lembrar) try { localStorage.setItem('meridian.reduzir', v ? '1' : '0'); } catch (e) { }
  aplicaPan(); desenhado = -1;
}

/* ---------------------------------------------------------------- eventos */
function liga() {
  addEventListener('pointerdown', e => { ponteiroTipo = e.pointerType || 'mouse'; if (demo && !e.target.closest('#parar')) paraDemo(); }, true);
  addEventListener('wheel', () => demo && paraDemo(), { passive: true });
  addEventListener('touchmove', () => demo && paraDemo(), { passive: true });
  $('parar').onclick = paraDemo;

  $('entrar').onclick = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    scrollTo({ top: Math.max(scrollY + innerHeight * 1.2, max * .2), behavior: reduz ? 'auto' : 'smooth' });
  };
  $('pular').onclick = () => { scrollTo(0, document.documentElement.scrollHeight); chegou = true; abreMapa(); };
  $('marca').onclick = voltaEntrada; $('inicio').onclick = voltaEntrada;
  $('menu').onclick = e => { e.stopPropagation(); const o = $('opcoes'); o.hidden = !o.hidden; $('menu').setAttribute('aria-expanded', String(!o.hidden)); };
  document.addEventListener('click', e => { if (!e.target.closest('#opcoes,#menu')) { $('opcoes').hidden = true; $('menu').setAttribute('aria-expanded', 'false'); } });
  $('demo').onclick = iniciaDemo;
  $('reduzir').onclick = () => defineReduz(!reduz);
  $('tela').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : (document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => { })); };

  const svg = $('mapa');
  svg.addEventListener('pointermove', e => { const s = porChave[e.target.dataset && e.target.dataset.k]; marcaQuente(s || null); balao(s, e.clientX, e.clientY); svg.style.cursor = s ? 'pointer' : 'default'; });
  svg.addEventListener('pointerleave', () => { marcaQuente(null); balao(null); });
  svg.addEventListener('click', e => { const s = porChave[e.target.dataset && e.target.dataset.k]; if (s) { escolhe(s); $('balao').hidden = true; } });
  svg.addEventListener('keydown', e => { const s = porChave[e.target.dataset && e.target.dataset.k]; if (s && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); escolhe(s); } });
  svg.addEventListener('focusin', e => { const s = porChave[e.target.dataset && e.target.dataset.k]; marcaQuente(s || null); });

  const lista = $('lista');
  lista.addEventListener('pointerover', e => { const b = e.target.closest('button'); marcaQuente(b ? porChave[b.dataset.k] : null); });
  lista.addEventListener('pointerleave', () => marcaQuente(null));
  lista.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; escolhe(porChave[b.dataset.k]); if (!largo.matches) $('painel').classList.remove('aberto'); });
  $('fecharPainel').onclick = () => $('painel').classList.remove('aberto');

  $('ant').onclick = () => passo(-1); $('prox').onclick = () => passo(1);
  $('voltar').onclick = () => { if (modo === 'vista') fechaVista(); else $('painel').classList.toggle('aberto'); };
  $('seguir').onclick = () => { if (modo === 'mapa') abreVista(sel); else emite(); };
  $('concluir').onclick = () => { $('passe').close(); avisa('Pronto. Ingresso demonstrativo emitido.'); };
  $('salvar').onclick = salva;
  $('passe').addEventListener('click', e => { if (e.target === $('passe')) $('passe').close(); });

  addEventListener('keydown', e => {
    if ($('passe').open) return;
    if (e.key === 'Escape') { if (!$('opcoes').hidden || $('painel').classList.contains('aberto')) fechaTudo(); else if (modo === 'vista') fechaVista(); return; }
    if (modo !== 'entrada' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.target.closest('#lista')) { e.preventDefault(); passo(e.key === 'ArrowRight' ? 1 : -1); }
  });

  // vista: o mouse inclina de leve, o dedo arrasta
  const vista = $('vista');
  addEventListener('pointermove', e => {
    if (modo !== 'vista' || reduz) return;
    if (pan.arrasto) {
      pan.x = clamp(pan.arrasto.x + (e.clientX - pan.arrasto.cx) / innerWidth * 9, -3.6, 3.6);
      pan.y = clamp(pan.arrasto.y + (e.clientY - pan.arrasto.cy) / innerHeight * 9, -3.6, 3.6);
    } else if (e.pointerType === 'mouse') {
      pan.x = -(e.clientX / innerWidth - .5) * 5; pan.y = -(e.clientY / innerHeight - .5) * 4;
    } else return;
    aplicaPan();
  });
  vista.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') pan.arrasto = { x: pan.x, y: pan.y, cx: e.clientX, cy: e.clientY }; });
  addEventListener('pointerup', () => { pan.arrasto = null; });
  addEventListener('pointercancel', () => { pan.arrasto = null; });

  let espera = 0;
  addEventListener('resize', () => {
    ajustaCanvas();
    clearTimeout(espera);
    espera = setTimeout(() => {
      const a = aspecto();
      if (a !== A) {
        A = a; desenhado = -1; carregaFilme(A); montaMapa();
        if (modo === 'vista' && sel) $('vistaImg').src = vistaUrl(sel);
      }
      doca(); enquadra();
    }, 150);
  });
  largo.addEventListener && largo.addEventListener('change', () => { doca(); enquadra(); });
}

/* ---------------------------------------------------------------- início */
async function inicia() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scrollTo(0, 0);
  let guardado = null;
  try { guardado = localStorage.getItem('meridian.reduzir'); } catch (e) { }
  defineReduz(guardado === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : guardado === '1', false);
  try {
    D = await (await fetch('dados.json')).json();
  } catch (e) {
    $('carregando').innerHTML = '<p style="padding:24px;text-align:center">Não foi possível carregar a arena. Atualize a página.</p>'; return;
  }
  N = D.quadros;
  setores = D.secoes.map(s => ({ ...s }));
  setores.forEach(s => { porChave[s.key] = s; });
  montaLista(); montaMapa(); liga(); ajustaCanvas();
  carregaFilme(A, () => {
    pronto = true; desenhado = -1;
    const c = $('carregando'); c.style.opacity = 0; setTimeout(() => { c.hidden = true; }, 460);
    const im = new Image(); im.src = `mapa/${A}.webp`;
  });
  requestAnimationFrame(quadro);
}
inicia();
})();
