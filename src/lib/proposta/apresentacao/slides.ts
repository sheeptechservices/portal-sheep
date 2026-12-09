// ─────────────────────────────────────────────────────────────────────────────
//  Os slides da apresentação narrada, escritos a partir dos campos da proposta.
//
//  O desenho é o das apresentações da casa (skill `sheep-apresentacoes`, kit
//  `sheep-presentations`): as mesmas classes do deck da M Perícias, num layout
//  fixo por tipo de slide. O arco é o da skill - capa, o que vimos, o modelo,
//  uma frente por entrega, cronograma, investimento e próximos passos.
//
//  Cada slide declara os trechos de narração que toca (`data-clips`). O que
//  aparece em cada trecho vai em `data-s`; listas que surgem ao longo da fala
//  vão em `data-seq="|$"`, que espalha os itens do começo ao fim do trecho.
//  Sem palavra-gatilho: o roteiro pode ser reescrito à vontade sem quebrar o
//  sincronismo.
//
//  As imagens da Sheep entram como `__SHEEP_K__` / `__SHEEP_W__` e são trocadas
//  pelo montador, junto com o resto do motor.
// ─────────────────────────────────────────────────────────────────────────────
// Imports com `.js` e nada de tela: o servidor monta a apresentação para o hub
// com este mesmo arquivo.
import {
  PASSOS_DO_FECHAMENTO, type Apresentacao, type DadosProposta, type Entrega, type Fase,
  type OpcaoInvestimento, type TelaDaFrente, NOME_DO_CENARIO, CENARIOS,
} from '../tipos.js';
import { ic } from './icones.js';

/** Escapa o que vai para dentro do HTML da apresentação. */
export const esc = (v: string) => v
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** Um slide pronto: a marcação e o texto padrão de cada trecho que ele toca. */
export interface SlideMontado {
  html: string;
  trechos: [string, string][];
}

/** O texto com os trechos entre colchetes destacados. */
export function destacar(texto: string, classe = 'hl'): string {
  return esc(texto).replace(/\[([^\]]+)\]/g, `<span class="${classe}">$1</span>`);
}

/** O texto sem as marcas de destaque: é o que a narração e o título da aba leem. */
export const semMarca = (texto: string) => texto.replace(/[[\]]/g, '');

const dois = (n: number) => String(n).padStart(2, '0');

const EXTENSO = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze'];
const porExtenso = (n: number) => EXTENSO[n] ?? String(n);

/** A primeira frase de um texto, sem as marcas do campo rico, até um teto. */
function primeiraFrase(texto: string, teto = 170): string {
  const limpo = texto
    .replace(/\*\*|__|\*/g, '')
    .replace(/^\s*- (\[[ x]\] )?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  const m = limpo.match(/^.+?[.!?](\s|$)/);
  const frase = (m ? m[0] : limpo).trim();
  if (frase.length <= teto) return frase;
  const corte = frase.slice(0, teto);
  return `${corte.slice(0, corte.lastIndexOf(' '))}.`;
}

/** Um texto curto para uma linha só: cortado entre palavras, sem deixar um
 *  "de" ou "e" pendurado no fim, e com reticências quando foi cortado. */
function encurtar(texto: string, teto: number): string {
  const limpo = texto.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (limpo.length <= teto) return limpo;
  const palavras = limpo.slice(0, teto).split(' ').slice(0, -1);
  while (palavras.length > 1 && /^(a|o|as|os|e|de|da|do|das|dos|em|no|na|com|para|por|um|uma)$/i.test(palavras[palavras.length - 1])) {
    palavras.pop();
  }
  return `${palavras.join(' ').replace(/[,;:]$/, '')}...`;
}

/** Junta uma lista em português: "a, b e c". */
function emLista(itens: string[]): string {
  const v = itens.filter(Boolean);
  if (v.length <= 1) return v[0] ?? '';
  return `${v.slice(0, -1).join(', ')} e ${v[v.length - 1]}`;
}

function rodape(d: DadosProposta, escuro = false): string {
  return `<div class="foot"><img src="${escuro ? '__SHEEP_W__' : '__SHEEP_K__'}" alt="Sheep Technology">`
    + `${esc(d.cliente)} · ${esc(d.subtitulo)}</div>`;
}

/** Um quadradinho de ícone na cor do cliente, onde o deck da M Perícias punha a
 *  logo dela. A proposta não tem a logo do cliente; o ícone segura o lugar. */
const selo = (icone: string, tamanho = 34) =>
  `<span style="width:${tamanho}px;height:${tamanho}px;flex:none;display:grid;place-items:center;`
  + `background:var(--m-mint);color:var(--m-teal-d)">${ic(icone, Math.round(tamanho * 0.5))}</span>`;

const ICONES_DAS_FRENTES = ['radar', 'shield', 'layers', 'chart', 'flow', 'db', 'msg', 'users', 'cal', 'spark'];
const ICONES_DAS_ETAPAS = ['target', 'handshake', 'file', 'stamp', 'mail', 'gavel', 'clock', 'check'];

// ── Capa ──────────────────────────────────────────────────────────────────

function capa(d: DadosProposta, a: Apresentacao, hoje: Date): SlideMontado {
  const mes = hoje.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const situacoes: [string, string, number][] = [
    ['go', 'Sprint atual', 72], ['go', 'Sprint atual', 45], ['q', 'Na fila', 12], ['q', 'Na fila', 6],
    ['q', 'Na fila', 0],
  ];
  // Nomes longos quebram em duas linhas: com eles, cabem quatro frentes no painel.
  const cabem = d.entregas.some(e => e.nome.length > 34) ? 4 : 5;
  const linhas = d.entregas.slice(0, cabem).map((e, i) => {
    const [classe, rotulo, largura] = situacoes[i];
    const legenda = encurtar(e.itens.find(Boolean) ?? primeiraFrase(e.resumo), 52);
    return `<div class="cvt-row cvr"><span class="ri">${ic(ICONES_DAS_FRENTES[i % ICONES_DAS_FRENTES.length])}</span>`
      + `<div><b>${esc(e.nome)}</b><small>${esc(legenda)}</small>`
      // `--w` é a largura final para a impressão, que não espera a animação.
      + `<div class="cvt-bar"><i data-w="${largura}" style="--w:${largura}%"></i></div></div><span class="cvt-st ${classe}">${rotulo}</span></div>`;
  }).join('\n      ');
  // Com poucas frentes, o painel encolhe para o tamanho delas: na altura cheia,
  // as linhas se espalhavam com um vão grande entre uma e outra.
  const poucas = Math.min(d.entregas.length, cabem) < 4;
  const pessoas = d.investimento.time.reduce((s, p) => s + (p.quantidade ?? 1), 0);
  const indicadores = [
    ['Meses de projeto', d.cronograma.meses],
    ['Frentes', d.entregas.length],
    ...(pessoas ? [['Pessoas no time', pessoas]] : []),
  ] as [string, number][];

  const html = `<section class="slide" data-title="Capa" data-clips="intro">
    <div class="cv-glow"></div>
    <div class="cv-top rise d1"><img src="__SHEEP_K__" alt="Sheep Technology"><span>${esc(mes)}</span></div>
    <div class="cv-main">
      <span class="cv-tag rise d1">${esc(a.tipo || 'Proposta')}</span>
      <h1 class="cv-title rise d2">${destacar(a.promessa || d.subtitulo, 'cv-hl')}</h1>
      <p class="cv-sub rise d3">${esc(d.subtitulo)}</p>
      <button class="cv-play rise d4" id="b-play"><span class="pi" id="b-play-ic"></span><span><b>Iniciar modo apresentação</b><small>Automático e narrado, do início ao fim</small></span></button>
    </div>
    <div class="cv-team" id="cv-team"${poucas ? ' style="height:auto"' : ''}>
      <div class="cvt-main"${poucas ? ' style="justify-content:flex-start;gap:4px"' : ''}>
      <div class="cvt-h">${selo('layers', 58)}<div><b>Fila do time Sheep</b><small>Priorizada pela ${esc(d.cliente)}</small></div></div>
      ${linhas}
      </div>
      <div class="cvt-side">
        <span class="cvt-live"><i></i>Em andamento</span>
        ${indicadores.map(([r, v]) => `<div class="cvt-kpi"><small>${esc(r)}</small><b data-count="${v}">${v}</b></div>`).join('\n        ')}
      </div>
    </div>
    <div class="cv-band"><span class="cv-bar"></span>
      <div class="cv-fields rise d4">
        <div><small>Cliente</small><b class="cv-client">${esc(d.cliente)}</b><span>${esc(d.subtitulo)}</span></div>
        <div><small>Preparado por</small><b>${esc(d.preparadoPor || 'Sheep Technology')}</b><span>Sheep Technology</span></div>
      </div>
    </div>
  </section>`;
  const promessa = semMarca(a.promessa || d.subtitulo).replace(/\.$/, '');
  return {
    html,
    trechos: [['intro', `Olá! Esta é a proposta da Sheep ${d.cliente ? `para a ${d.cliente}` : 'para vocês'}: ${promessa}. Pode relaxar, que eu vou guiando.`]],
  };
}

// ── O que vimos ───────────────────────────────────────────────────────────

function diagnostico(d: DadosProposta, a: Apresentacao, n: number): SlideMontado {
  const g = a.diagnostico!;
  const etapas = g.etapas.slice(0, 8);
  const linha = etapas.map((e, i) => `<div class="ln${e.gargalo ? ' hot' : ''}"><span class="dot">${ic(ICONES_DAS_ETAPAS[i % ICONES_DAS_ETAPAS.length])}</span>`
    + `<span class="bar"></span><b>${esc(e.nome)}</b><ul class="lnp">${e.itens.slice(0, 3).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`)
    .join('\n        ');
  const numeros = g.numeros.slice(0, 3);
  const cards = numeros.map((x, i) => `<div class="stat${x.destaque ? ' acc' : ''} rise d${4 + i}" data-s="1">`
    + `<b class="tab">${esc(x.valor)}</b><span>${esc(x.texto)}</span></div>`).join('\n        ');
  const html = `<section class="slide" data-title="O que vimos" data-clips="diag0${numeros.length ? ',diag1' : ''}">
    <div class="pad">
      <span class="tagk rise d1"><b>${dois(n)}</b> O que vimos</span>
      <h2 class="ttl rise d2">${destacar(g.titulo)}</h2>
      <div class="line rise d3" data-s="0" data-seq="|$" style="grid-template-columns:repeat(${Math.max(etapas.length, 1)},1fr)">
        ${linha}
      </div>
      ${numeros.length ? `<div class="stats" style="grid-template-columns:repeat(${numeros.length},1fr)">\n        ${cards}\n      </div>` : ''}
    </div>
    ${rodape(d)}
  </section>`;
  const gargalos = etapas.filter(e => e.gargalo).map(e => e.nome.toLowerCase());
  const trechos: [string, string][] = [[
    'diag0',
    `Nas conversas com vocês, percorremos ${d.cliente ? `a ${d.cliente}` : 'a operação'} de ponta a ponta. ${semMarca(g.titulo).replace(/\.?$/, '.')}`
      + (gargalos.length ? ` O gargalo está em ${emLista(gargalos)}.` : ''),
  ]];
  if (numeros.length) {
    trechos.push(['diag1', `${emLista(numeros.map(x => `${x.valor} ${x.texto}`))}.`]);
  }
  return { html, trechos };
}

/** Sem diagnóstico escrito, o slide conta o projeto: o texto e os ganhos. */
function projeto(d: DadosProposta, n: number): SlideMontado {
  const ganhos = d.ganhos.slice(0, 4);
  const html = `<section class="slide" data-title="O projeto" data-clips="proj0">
    <div class="pad">
      <span class="tagk rise d1"><b>${dois(n)}</b> O projeto</span>
      <h2 class="ttl rise d2">${destacar(d.subtitulo)}</h2>
      <p class="lead rise d3" style="max-width:44em">${esc(primeiraFrase(d.projeto, 420))}</p>
      <div class="bfeat" data-s="0" data-seq="|$" style="grid-template-columns:repeat(${Math.max(ganhos.length, 1)},1fr)">
        ${ganhos.map(x => `<div class="bf"><b>${esc(x)}</b></div>`).join('\n        ')}
      </div>
    </div>
    ${rodape(d)}
  </section>`;
  return { html, trechos: [['proj0', primeiraFrase(d.projeto, 200)]] };
}

// ── O modelo ──────────────────────────────────────────────────────────────

function modelo(d: DadosProposta, a: Apresentacao, n: number): SlideMontado {
  const m = a.modelo ?? {
    titulo: 'Um time [só para vocês.]',
    deles: { nome: d.cliente ? `Time ${d.cliente}` : 'Time de vocês', texto: 'conhece o negócio' },
    nosso: { nome: 'Time Sheep', texto: 'mais braço e método' },
    juntos: '1 fila',
  };
  const passos = (d.comoFunciona?.passos ?? []).slice(0, 3);
  const [juntoA, ...juntoB] = m.juntos.split(' ');
  const fluxo = passos.map((p, i) => {
    const seta = i ? `<span class="mf3a" data-s="1">${ic('arrow')}</span>` : '';
    return `${seta}<div class="mf3${i === passos.length - 1 ? ' last' : ''}" data-s="1"><em>${i + 1}</em>`
      + `<div><b>${esc(p.titulo)}</b><small>${esc(primeiraFrase(p.texto, 60).replace(/\.$/, ''))}</small></div></div>`;
  }).join('\n        ');
  const html = `<section class="slide" data-title="Modelo" data-clips="modelo0${passos.length ? ',modelo1' : ''}">
    <div class="pad">
      <span class="tagk rise d1"><b>${dois(n)}</b> O modelo</span>
      <h2 class="ttl rise d2">${destacar(m.titulo)}</h2>
      <div class="mdl">
        <div class="venn2 rise d3">
          <svg viewBox="0 0 560 360" aria-hidden="true">
            <defs><clipPath id="vclip"><circle cx="180" cy="180" r="170"/></clipPath></defs>
            <circle cx="180" cy="180" r="170" fill="var(--m-teal)"/>
            <g class="vs" data-s="0"><circle cx="380" cy="180" r="170" fill="#EAFB00"/></g>
            <g class="vo" data-s="0"><circle cx="380" cy="180" r="170" fill="#0B0B0B" clip-path="url(#vclip)"/></g>
          </svg>
          <div class="vl vl-m"><span class="vci">${ic('users')}</span><b>${esc(m.deles.nome)}</b><small>${esc(m.deles.texto)}</small></div>
          <div class="vl vl-s" data-s="0"><span class="vci">${ic('bolt')}</span><b>${esc(m.nosso.nome)}</b><small>${esc(m.nosso.texto)}</small></div>
          <div class="vl vl-o" data-s="0"><b>${esc(juntoA)}</b><small>${esc(juntoB.join(' '))}</small></div>
        </div>
        <div class="chart3 rise d4" data-s="${passos.length ? 1 : 0}">
          <div class="c3h"><b>Entregas acumuladas</b><em>Ilustrativo</em></div>
          <div class="c3w">
            <svg viewBox="0 0 640 300" class="c3svg" aria-hidden="true">
              <g stroke="#E6E7E0" stroke-width="1.5"><line x1="128" y1="0" x2="128" y2="300"/><line x1="256" y1="0" x2="256" y2="300"/><line x1="384" y1="0" x2="384" y2="300"/><line x1="512" y1="0" x2="512" y2="300"/></g>
              <line x1="0" y1="299" x2="640" y2="299" stroke="#C9CAC2" stroke-width="2"/>
              <path class="c3a" d="M128,277 C250,210 380,120 640,40 L640,190 C480,214 300,252 128,277 Z" fill="#EAFB00"/>
              <path class="c3l c3l1" pathLength="1" d="M0,298 C40,291 85,284 128,277 C300,252 480,214 640,190" fill="none" stroke="#B5B6AE" stroke-width="5" stroke-linecap="round"/>
              <path class="c3l c3l2" pathLength="1" d="M128,277 C250,210 380,120 640,40" fill="none" stroke="#0B0B0B" stroke-width="8" stroke-linecap="round"/>
              <g class="c3m"><circle cx="128" cy="277" r="11" fill="#EAFB00" stroke="#0B0B0B" stroke-width="4"/></g>
              <g class="c3b"><path d="M656,44 h12 v142 h-12" fill="none" stroke="#0B0B0B" stroke-width="3"/></g>
            </svg>
            <span class="c3t c3t-m">Time Sheep entra</span>
            <span class="c3t c3t-1">Sem o time Sheep</span>
            <span class="c3t c3t-2">Com o time Sheep</span>
            <span class="c3t c3t-b">Mais entregas<br>no mesmo período</span>
          </div>
          <div class="c3x"><span>Mês 1</span><span>Mês 2</span><span>Mês 3</span><span>Mês 4</span><span>Mês 5</span><span>Mês 6</span></div>
        </div>
      </div>
      ${passos.length ? `<div class="mflow">\n        ${fluxo}\n      </div>` : ''}
    </div>
    ${rodape(d)}
  </section>`;
  const trechos: [string, string][] = [[
    'modelo0',
    `Por isso, a proposta junta ${m.deles.nome} e ${m.nosso.nome}, em ${m.juntos}.`,
  ]];
  if (passos.length) {
    trechos.push(['modelo1', `Funciona assim: ${emLista(passos.map(p => p.titulo.toLowerCase()))}.`]);
  }
  return { html, trechos };
}

// ── Frentes ───────────────────────────────────────────────────────────────

function janela(t: TelaDaFrente, icone: string, passo: number): string {
  const colunas = t.colunas.slice(0, 5);
  const grade = colunas.map((_, i) => (i === 0 ? '1.5fr' : '1fr')).join(' ');
  const indicadores = t.indicadores.slice(0, 4);
  const linhas = t.linhas.slice(0, 5).map((l, i, todas) =>
    `<div class="mrow" style="grid-template-columns:${grade}${i === todas.length - 1 ? ';border:0' : ''}">`
    + colunas.map((_, j) => (j === 0 ? `<span><b>${esc((l[j] ?? '').trim())}</b></span>` : `<span>${esc((l[j] ?? '').trim())}</span>`)).join('')
    + '</div>').join('\n            ');
  return `<div class="mock rise d3" style="width:820px" data-s="0">
        <div class="mock-bar"><i></i><i></i><i></i><span class="mock-url">${ic('lock')}<span>${esc(t.endereco)}</span></span></div>
        <div class="mock-body">
          <div class="mh">${selo(icone)}<div><b>${esc(t.titulo)}</b><small>${esc(t.legenda)}</small></div><span class="sp"></span></div>
          ${indicadores.length ? `<div class="kp" style="grid-template-columns:repeat(${indicadores.length},1fr)">
            ${indicadores.map((k, i) => `<div class="kpi${i === 0 ? ' hero' : ''}"><small>${esc(k.rotulo.trim())}</small><b class="tab">${esc(k.valor.trim())}</b></div>`).join('\n            ')}
          </div>` : ''}
          ${colunas.length ? `<div data-s="${passo}" data-seq="|$" data-skip="1">
            <div class="mrow h" style="grid-template-columns:${grade}">${colunas.map(c => `<span>${esc(c)}</span>`).join('')}</div>
            ${linhas}
          </div>` : ''}
          ${t.aviso ? `<div class="alert ok" data-s="${passo}">${ic('check')} ${esc(t.aviso)}</div>` : ''}
          <div style="font-size:11px;color:#8AA09F">Dados ilustrativos</div>
        </div>
      </div>`;
}

/** O protótipo clicável da entrega, na mesma janela de sistema, escalado para
 *  caber na largura dela. */
function janelaDoPrototipo(e: Entrega): string {
  const p = e.prototipo!;
  const escala = 820 / Math.max(p.largura, 1);
  const altura = Math.min(Math.round(p.altura * escala), 600);
  return `<div class="mock rise d3" style="width:820px" data-s="0" data-noclk>
        <div class="mock-bar"><i></i><i></i><i></i><span class="mock-url">${ic('lock')}<span>${esc(p.titulo)}</span></span></div>
        <div style="position:relative;height:${altura}px;overflow:hidden">
          <iframe srcdoc="${esc(p.html)}" title="${esc(p.titulo)}" loading="lazy" scrolling="no" style="position:absolute;top:0;left:0;width:${p.largura}px;height:${p.altura}px;border:0;transform:scale(${escala.toFixed(4)});transform-origin:0 0"></iframe>
        </div>
      </div>`;
}

/** Sem tela nem protótipo, o lado direito é um cartão com o resumo da frente. */
function cartaoDaFrente(e: Entrega, icone: string): string {
  return `<div class="pillar rise d3" data-s="0" style="align-self:center;min-height:0">
        <span class="pi">${ic(icone)}</span>
        <h3>${esc(e.nome)}</h3>
        <p>${esc(primeiraFrase(e.resumo, 320))}</p>
      </div>`;
}

function frente(d: DadosProposta, e: Entrega, i: number, n: number): SlideMontado {
  const k = `frente${i + 1}`;
  const icone = ICONES_DAS_FRENTES[i % ICONES_DAS_FRENTES.length];
  const temSegundo = !!e.tela && (e.tela.linhas.length > 0 || !!e.tela.aviso);
  const itens = e.itens.slice(0, 4);
  const direita = e.tela ? janela(e.tela, icone, temSegundo ? 1 : 0)
    : e.prototipo ? janelaDoPrototipo(e)
      : cartaoDaFrente(e, icone);
  const titulo = /\[/.test(e.nome) ? destacar(e.nome) : `<span class="hl">${esc(e.nome)}</span>`;
  const html = `<section class="slide" data-title="${esc(`Frente ${i + 1}`)}" data-clips="${k}_0${temSegundo ? `,${k}_1` : ''}">
    <div class="split">
      <div class="txt">
        <span class="tagk rise d1"><b>${dois(n)}</b> Frente ${i + 1}</span>
        <h2 class="ttl rise d2">${titulo}</h2>
        ${itens.length
    ? `<ul class="pts rise d3" data-s="0" data-seq="|$">
          ${itens.map((x, j) => `<li><span class="n">${dois(j + 1)}</span><span>${esc(x)}</span></li>`).join('\n          ')}
        </ul>`
    : `<p class="lead rise d3">${esc(primeiraFrase(e.resumo, 300))}</p>`}
      </div>
      ${direita}
    </div>
    ${rodape(d)}
  </section>`;
  const trechos: [string, string][] = [[`${k}_0`, `Frente ${porExtenso(i + 1)}: ${e.nome}. ${primeiraFrase(e.resumo)}`]];
  if (temSegundo) {
    trechos.push([`${k}_1`, `Na prática, fica assim: ${e.tela!.titulo.toLowerCase()}, ${e.tela!.legenda.toLowerCase().replace(/\.$/, '')}.`]);
  }
  return { html, trechos };
}

// ── Cronograma ────────────────────────────────────────────────────────────

const periodo = (f: Fase) => (f.de === f.ate ? `Mês ${f.de}` : `Mês ${f.de} a ${f.ate}`);

function cronograma(d: DadosProposta, n: number): SlideMontado {
  const fases = d.cronograma.fases.filter(f => !f.transversal);
  const transversal = d.cronograma.fases.find(f => f.transversal);
  const cards = fases.map((f, i) => {
    const itens = [...f.sub, ...f.entregas].slice(0, 5);
    return `<div class="month${i === fases.length - 1 ? ' last' : ''} rise d${3 + i}" data-s="0"><span class="pn">${esc(periodo(f))}</span><h3>${esc(f.nome)}</h3>`
      + `<ul data-seq="|$">${itens.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }).join('\n        ');
  const meses = d.cronograma.meses;
  const html = `<section class="slide" data-title="Cronograma" data-clips="plano0">
    <div class="pad">
      <span class="tagk rise d1"><b>${dois(n)}</b> Cronograma</span>
      <h2 class="ttl rise d2">Do kickoff ao go-live em <span class="hl">${meses} ${meses === 1 ? 'mês' : 'meses'}.</span></h2>
      <div class="months" style="grid-template-columns:repeat(${Math.max(fases.length, 1)},1fr);min-height:0">
        ${cards}
      </div>
      ${transversal ? `<div class="legend rise d6" data-s="0"><span><i style="background:var(--s-lime)"></i>${esc(transversal.nome)}: do primeiro ao último mês</span><span>As fases se encavalam, e os testes vão até o fim.</span></div>` : ''}
    </div>
    ${rodape(d)}
  </section>`;
  return {
    html,
    trechos: [['plano0', `São ${porExtenso(meses)} ${meses === 1 ? 'mês' : 'meses'}, de ${fases[0]?.nome.toLowerCase() ?? 'planejamento'} até ${fases[fases.length - 1]?.nome.toLowerCase() ?? 'o go-live'}, com testes até o fim.`]],
  };
}

// ── Investimento ──────────────────────────────────────────────────────────

const reais = (v: string) => (v ? `R$ ${v}` : 'A definir');

function cartaoDaOpcao(o: OpcaoInvestimento, i: number, passo: number): string {
  if (o.recomendada) {
    return `<div class="tvc pk rise d${3 + i}" data-s="${passo}" data-sfx="gift">
          <div class="pkh"><small>${esc(o.rotulo)} · recomendada</small></div>
          <h3 style="margin:0;font-family:var(--s-disp);font-size:29px;font-weight:800;letter-spacing:-.035em;line-height:1.05">${esc(o.titulo)}</h3>
          ${o.bullets.length ? `<div class="brk">${o.bullets.slice(0, 3).map(b => `<div><span>${esc(b)}</span></div>`).join('')}</div>` : ''}
          <div class="pr big"><b>${esc(reais(o.valor))}</b></div>
          <div class="de">${esc(o.unidade)}</div>
          ${o.destaque ? `<div class="gf"><span>${ic('gift')}</span>${esc(o.destaque.valor)} · ${esc(o.destaque.texto)}</div>` : ''}
        </div>`;
  }
  return `<div class="tvc rise d${3 + i}" data-s="${passo}">
          <div class="tvh"><span class="pi">${ic('layers')}</span><div><small>${esc(o.rotulo)}</small><h3>${esc(o.titulo)}</h3></div></div>
          ${o.bullets.length ? `<ul class="ppl">${o.bullets.slice(0, 3).map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
          <div class="pr"><b>${esc(reais(o.valor))}</b></div>
          <p>${esc(o.unidade)}</p>
        </div>`;
}

function investimento(d: DadosProposta, n: number): SlideMontado {
  const inv = d.investimento;
  // A recomendada fecha a fileira, como o pacote da M Perícias.
  const opcoes = [...inv.opcoes.filter(o => !o.recomendada), ...inv.opcoes.filter(o => o.recomendada)].slice(0, 3);
  const time = inv.time.slice(0, 6);
  const cartaoDoTime = time.length ? `<div class="tvc rise d3" data-s="0">
          <div class="tvh"><span class="pi">${ic('users')}</span><div><small>Time alocado</small><h3>Quem toca o projeto</h3></div></div>
          <ul class="ppl" data-seq="|$">${time.map(p => `<li${p.naoCobrado ? ' class="shr"' : ''}><b>${p.quantidade ?? 1}</b>${esc(p.papel)}${p.naoCobrado ? '<em class="sh">não cobrado</em>' : ''}</li>`).join('')}</ul>
          <p>${esc(emLista(time.filter(p => p.dedicacao && !p.naoCobrado).map(p => `${p.papel.toLowerCase()} ${p.dedicacao}`)))}</p>
        </div>` : '';
  const colunas = (time.length ? 1 : 0) + opcoes.length;
  const recomendada = inv.opcoes.find(o => o.recomendada) ?? inv.opcoes[0];
  const outras = inv.opcoes.filter(o => o !== recomendada);
  const html = `<section class="slide dark" data-title="Investimento" data-clips="inv0${outras.length ? ',inv1' : ''}">
    <div class="pad">
      <span class="tagk lt rise d1"><b>${dois(n)}</b> Time e investimento</span>
      <h2 class="ttl rise d2">${esc(recomendada?.titulo || 'O investimento')}<span class="lime">.</span></h2>
      <div class="tv" style="grid-template-columns:repeat(${Math.max(colunas, 1)},1fr)">
        ${cartaoDoTime}
        ${opcoes.map((o, i) => cartaoDaOpcao(o, i + (time.length ? 1 : 0), o.recomendada ? 0 : 1)).join('\n        ')}
      </div>
      ${inv.memoria ? `<div class="inv-note rise d6">${ic('info')}<span>${esc(primeiraFrase(inv.memoria, 260))}</span></div>` : ''}
    </div>
    ${rodape(d, true)}
  </section>`;
  const trechos: [string, string][] = [[
    'inv0',
    recomendada
      ? `Para tocar tudo isso, a recomendação é ${recomendada.titulo.toLowerCase() || 'a opção A'}: ${reais(recomendada.valor)} ${recomendada.unidade}.`
      : 'Para tocar tudo isso, o investimento fica assim.',
  ]];
  if (outras.length) {
    trechos.push(['inv1', `Também há ${emLista(outras.map(o => `${o.titulo.toLowerCase() || o.rotulo}, por ${reais(o.valor)}`))}.`]);
  }
  return { html, trechos };
}

// ── Infra e manutenção ────────────────────────────────────────────────────

function infra(d: DadosProposta, n: number): SlideMontado {
  const f = d.infra!;
  const modelo = f.modelo ?? 'cenarios';
  let corpo = '';
  if (modelo === 'faixa' && f.faixa) {
    corpo = `<div class="stats" style="grid-template-columns:1fr 1fr" data-s="0">
        <div class="stat acc"><b class="tab">R$ ${esc(f.faixa.de)} a ${esc(f.faixa.ate)}</b><span>${esc(f.faixa.unidade)}</span></div>
        <div class="stat"><b>O que move o valor</b><span>${esc(f.faixa.variacao)}</span></div>
      </div>`;
  } else if (modelo === 'volume' && f.volumes) {
    corpo = `<div class="cmp" data-s="0" data-seq="|$" data-cells="3" style="grid-template-columns:1.2fr 1fr 1fr">
        <div class="h k" style="background:#fff">${esc(f.volumes.rotulo)}</div><div class="h">Infraestrutura</div><div class="h">Manutenção</div>
        ${f.volumes.faixas.map(x => `<div class="k">${esc(x.volume)}</div><div>R$ ${esc(x.infra)}</div><div>R$ ${esc(x.manutencao)}</div>`).join('\n        ')}
      </div>`;
  } else {
    corpo = `<div class="cmp" data-s="0" data-seq="|$" data-cells="4" style="grid-template-columns:1.4fr 1fr 1fr 1fr">
        <div class="h k" style="background:#fff">Serviço</div>${CENARIOS.map(c => `<div class="h${c === 'realista' ? ' rec' : ''}"><span>${NOME_DO_CENARIO[c]}<small>${esc(f.premissas[c])}</small></span></div>`).join('')}
        ${f.itens.map(x => `<div class="k">${esc(x.servico)}</div>${CENARIOS.map(c => `<div${c === 'realista' ? ' class="rec"' : ''}>R$ ${esc(x.valores[c])}</div>`).join('')}`).join('\n        ')}
      </div>`;
  }
  const html = `<section class="slide" data-title="Infra e manutenção" data-clips="infra0">
    <div class="pad">
      <span class="tagk rise d1"><b>${dois(n)}</b> Infra e manutenção</span>
      <h2 class="ttl sm rise d2">O que custa manter <span class="hl">o sistema no ar.</span></h2>
      ${corpo}
      <div class="mflow" data-s="0">
        <div class="mf3 last"><em>${ic('shield')}</em><div><b>Manutenção: R$ ${esc(f.manutencao.valor)} ${esc(f.manutencao.unidade)}</b><small>${esc(emLista(f.manutencao.inclui.slice(0, 3)))}</small></div></div>
      </div>
      ${f.nota ? `<div class="note rise d5">${ic('info')}<span>${esc(f.nota)}</span></div>` : ''}
    </div>
    ${rodape(d)}
  </section>`;
  return {
    html,
    trechos: [['infra0', `Depois do go-live, a manutenção fica em ${reais(f.manutencao.valor)} ${f.manutencao.unidade}, e a infraestrutura acompanha o uso.`]],
  };
}

// ── Próximos passos ───────────────────────────────────────────────────────

function proximos(d: DadosProposta, a: Apresentacao): SlideMontado {
  const titulo = a.fechamento?.titulo || `Vamos começar, [${d.cliente}?]`;
  const html = `<section class="slide dark" data-title="Próximos passos" data-clips="fim0">
    <div class="close-wrap">
      <div class="close-bar rise d1"></div>
      <h2 class="ttl rise d2" style="font-size:92px;max-width:1250px">${destacar(titulo, 'lime')}</h2>
      <div class="close-steps">
        ${PASSOS_DO_FECHAMENTO.map((p, i) => `<div class="cs rise d${3 + i}" data-s="0"><span class="n">${dois(i + 1)}</span><h3>${esc(p)}</h3></div>`).join('\n        ')}
      </div>
    </div>
    <div class="close-logos rise d6" data-s="0"><img class="sh" src="__SHEEP_W__" alt="Sheep Technology"></div>
  </section>`;
  return {
    html,
    trechos: [['fim0', `Para começar: você confirma o formato, agendamos o kickoff e botamos a mão na massa. ${semMarca(titulo)}`]],
  };
}

// ── O deck ────────────────────────────────────────────────────────────────

/** Todos os slides, na ordem do arco da skill. */
export function slidesDaApresentacao(d: DadosProposta, hoje = new Date()): SlideMontado[] {
  const a: Apresentacao = d.apresentacao ?? { tipo: 'Proposta', promessa: d.subtitulo };
  const slides: SlideMontado[] = [capa(d, a, hoje)];
  let n = 1;
  slides.push(a.diagnostico?.etapas.length ? diagnostico(d, a, n++) : projeto(d, n++));
  if (a.modelo || d.comoFunciona?.passos.length) slides.push(modelo(d, a, n++));
  d.entregas.forEach((e, i) => slides.push(frente(d, e, i, n++)));
  slides.push(cronograma(d, n++));
  slides.push(investimento(d, n++));
  if (d.infra) slides.push(infra(d, n++));
  slides.push(proximos(d, a));
  return slides;
}
