// ─────────────────────────────────────────────────────────────────────────────
//  O relatório de status das entregas, em PDF, a partir da visão executiva.
//
//  Segue à risca o relatório mensal da casa ("Relatório Mensal - Grupo 3SA"):
//  a capa clara pontilhada, com a etiqueta limão, o título grifado, a tela do
//  portal inclinada e a faixa preta com cliente, quem preparou e a data; o
//  índice com o número da página de cada seção; as páginas internas com o
//  cabeçalho espaçado, o rodapé com a logo e "PÁG. X de Y", as seções com o
//  número em selo limão e as subseções em selo preto; e a contracapa escura.
//  As medidas da capa e da contracapa são as do `capa.html` que gerou aquele
//  relatório (1240 x 1754 px numa A4); as das páginas internas, as do
//  `corpo.html` e as do próprio PDF.
//
//  O PDF sai do navegador de quem exporta: a página é montada num quadro,
//  paginada aqui mesmo (cada bloco é medido na largura da folha, para o índice
//  saber a página de cada seção e o cabeçalho e o rodapé irem em todas), e a
//  caixa de impressão salva em PDF. As imagens vão embutidas, para a impressão
//  não sair antes de elas chegarem.
//
//  O conteúdo é o que está na tela: a aba, os filtros e a busca de agora.
// ─────────────────────────────────────────────────────────────────────────────
import { dia } from './datas';
import { textoEmHtml } from './marcacao';
import { marcaDoCliente } from './marcas';

type Lado = 'cliente' | 'time' | 'terceiros';

/** A entrega como a visão a tem. Só o que o relatório usa. */
export interface EntregaDoRelatorio {
  titulo: string;
  grupo: string;
  detalhe: string;
  status: string;
  prazo: string | null;
  progresso: number;
  prioridade: number | null;
  pontos_focais?: string[];
  tarefas: { total: number; feitas: number };
  pendencia?: {
    com: Lado[];
    motivos: { de: Lado; tipo: 'validacao' | 'bloqueio'; texto: string; desde: string | null }[];
  } | null;
}

export interface PedidoDoRelatorio {
  projeto: string;
  cliente: string | null;
  /** O gestor do projeto, que assina como "Preparado por". */
  gestor: string | null;
  /** A logo salva no cadastro do cliente. Sem ela, a da lista de marcas. */
  logoDoCadastro?: string | null;
  /** O que a tela recorta agora, por extenso: aba, filtros, busca. */
  recorte: string[];
  /** O nome do separador das abas (Empresa, Área...), quando a visão separa. */
  agruparPor: string | null;
  /** Como cada lado de "com quem está" se chama: o nome do cliente e Sheep. */
  lados: Record<Lado, string>;
  entregas: EntregaDoRelatorio[];
}

// ── Vocabulário e cores ──────────────────────────────────────────────────────

const LIMAO = '#e9fc00';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro',
  'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** Os status na ordem do fluxo, com o nome do relatório e a cor das barras e
 *  das linhas destacadas: o lilás da validação e o rosa do que está parado são
 *  os do relatório mensal. */
const ESTADOS = [
  { chave: 'Entregue', curto: 'Aguardando validação', cor: '#d9d2f7', fundo: '#f1eefc', sts: ['Entregue'] },
  { chave: 'Em andamento', curto: 'Em andamento', cor: '#f8ef9f', fundo: '', sts: ['Em andamento'] },
  { chave: 'Bloqueada', curto: 'Bloqueada', cor: '#f5c5cf', fundo: '#fcebef', sts: ['Bloqueada'] },
  { chave: 'Planejada', curto: 'Planejamento', cor: '#e4e4e1', fundo: '', sts: ['Planejada', 'Triagem'] },
  { chave: 'Validada', curto: 'Validada', cor: LIMAO, fundo: '', sts: ['Validada'] },
] as const;
const estadoDe = (st: string) => ESTADOS.find(e => (e.sts as readonly string[]).includes(st)) ?? ESTADOS[3];

const esc = (s: unknown) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const hojeIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Passou do prazo e ainda está na mão do time: a mesma regra da tabela. */
const atrasada = (e: EntregaDoRelatorio) => !!e.prazo && !['Entregue', 'Validada', 'Cancelada'].includes(e.status)
  && e.prazo < hojeIso();

/** "PRC-004 · Atender dúvidas" vira o código e o nome; sem código, só o nome. */
function partesDoTitulo(t: string): { codigo: string | null; nome: string } {
  const m = /^\s*([A-Z]{2,5}-\d{2,4})\s*[·:-]\s*(.+)$/.exec(t);
  return m ? { codigo: m[1], nome: m[2] } : { codigo: null, nome: t };
}

/** "A, B e C". */
const emLista = (itens: string[]) => (itens.length <= 1 ? itens.join('')
  : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);

// ── Imagens ──────────────────────────────────────────────────────────────────

/** Um arquivo do próprio portal como data URI, para ir dentro da página. */
async function comoDataUri(endereco: string): Promise<string | null> {
  try {
    const r = await fetch(endereco);
    if (!r.ok) return null;
    const blob = await r.blob();
    return await new Promise<string>((ok, falha) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.onerror = () => falha(fr.error);
      fr.readAsDataURL(blob);
    });
  } catch { return null; }
}

/** A logo do cliente para a faixa preta da capa, nas cores dela: a salva no
 *  cadastro do cliente, ou a da lista de marcas. Nada é tingido; só a tinta
 *  neutra e escura (preto e cinza, sem cor) vira branca, porque sumiria no
 *  preto da faixa. É a versão para fundo escuro que a marca já tem: o "GRUPO"
 *  em branco e o "3" no amarelo, como na capa do relatório mensal. */
async function logoParaFaixa(nome: string | null, doCadastro?: string | null): Promise<string | null> {
  const endereco = doCadastro || marcaDoCliente(nome)?.src;
  if (!endereco) return null;
  const src = await comoDataUri(endereco);
  if (!src) return null;
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const escala = Math.max(1, 600 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const c = document.createElement('canvas');
    c.width = Math.round((img.naturalWidth || 200) * escala);
    c.height = Math.round((img.naturalHeight || 100) * escala);
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const dados = g.getImageData(0, 0, c.width, c.height);
    const px = dados.data;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] === 0) continue;
      const r = px[i] / 255, gr = px[i + 1] / 255, b = px[i + 2] / 255;
      const maior = Math.max(r, gr, b), menor = Math.min(r, gr, b);
      const saturacao = maior ? (maior - menor) / maior : 0;
      const luz = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      // Tinta: escura e sem cor. O resto (o amarelo, o azul da marca) fica.
      if (saturacao < 0.2 && luz < 0.55) { px[i] = px[i + 1] = px[i + 2] = 255; }
    }
    g.putImageData(dados, 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return src;
  }
}

// ── Capa e contracapa ────────────────────────────────────────────────────────

/** O pontilhado da folha, em vetor: um círculo por casa da grade, a partir de
 *  onde a grade da referência começa. */
const pontilhado = (id: string, passo: number, raio: number, cor: string, dy = 0) =>
  `<svg class="pontos" viewBox="0 0 1240 1754" aria-hidden="true"><defs><pattern id="${id}" width="${passo}" height="${passo}" patternUnits="userSpaceOnUse" y="${dy}">`
  + `<circle cx="${passo / 2}" cy="${passo / 2}" r="${raio}" fill="${cor}"/></pattern></defs><rect width="1240" height="1754" fill="url(#${id})"/></svg>`;
//  As medidas são as do capa.html, acertadas pixel a pixel na capa do relatório mensal, em px numa folha de
//  1240 x 1754: a folha A4 do PDF a reduz por inteiro, sem refazer conta.

const CSS_CAPA = `
  /* Reduzida com zoom, e não com transform: na impressão o Chrome reparte a
     folha pelo tamanho da caixa, e com transform a caixa seguia com 1754 px e
     a metade de baixo da capa sumia. */
  .lamina { position: absolute; left: 0; top: 0; width: 1240px; height: 1754px;
    font-family: 'Manrope', sans-serif; overflow: hidden; line-height: normal; }
  .lamina * { margin: 0; padding: 0; box-sizing: border-box; }

  .capa { background: #f4f4f1; }
  /* O pontilhado das duas folhas é um padrão SVG, e não um gradiente: com a
     folha reduzida para a A4, o ponto de gradiente ficava menor que um pixel e
     saía torto e apagado. O passo, o tamanho e a cor são os das referências. */
  .lamina .pontos { position: absolute; inset: 0; width: 1240px; height: 1754px; display: block; }
  .capa::after { content: ''; position: absolute; inset: 0;
    background: radial-gradient(ellipse at 85% 10%, rgba(255,255,255,.9), rgba(255,255,255,0) 55%); }
  .capa .topo { position: absolute; top: 92px; left: 100px; right: 100px; display: flex; justify-content: space-between; align-items: center; z-index: 2; }
  .capa .logo-claro { height: 49px; }
  .capa .versao { font-size: 15px; font-weight: 700; letter-spacing: .32em; color: #8a8a8a; }
  .capa .tag { position: absolute; top: 314px; left: 100px; z-index: 2; background: ${LIMAO}; color: #000; font-weight: 800;
    font-size: 17px; letter-spacing: .26em; padding: 9px 16px 8px; }
  .capa .titulo { position: absolute; top: 384px; left: 96px; z-index: 2; font-weight: 800; font-size: 96px; line-height: 95px; letter-spacing: -.035em; color: #0b0b0b; }
  .capa .marca { position: relative; display: inline-block; }
  .capa .marca::after { content: ''; position: absolute; left: -5px; right: -6px; bottom: -2px; height: 25px; background: ${LIMAO}; z-index: -1; }
  .capa .sub { position: absolute; top: 626px; left: 100px; z-index: 2; font-size: 19.5px; line-height: 1.5; color: #8a8a8a; font-weight: 500; }

  /* A posição da tela no relatório mensal: 60 px à esquerda e 23 px abaixo
     da que está no capa.html da documentação, medida na própria capa. */
  .capa .tela { position: absolute; top: 793px; left: 190px; width: 1060px; z-index: 3;
    transform: perspective(2400px) rotateY(-14deg) rotateX(6deg) rotateZ(-2.2deg); transform-origin: left center;
    border-radius: 22px; overflow: hidden; box-shadow: 0 50px 90px rgba(0,0,0,.28), 0 12px 30px rgba(0,0,0,.18); border: 8px solid #111; }

  .capa .faixa { position: absolute; left: 0; right: 0; bottom: 0; height: 413px; background: #0b0b0b; z-index: 2; }
  .capa .faixa-lima { position: absolute; left: 100px; bottom: 413px; width: 122px; height: 9px; background: ${LIMAO}; z-index: 2; }
  .capa .dados { position: absolute; left: 100px; right: 100px; bottom: 113px; display: grid; grid-template-columns: 351px 279px 1fr; gap: 40px; z-index: 4; }
  .capa .rotulo { font-size: 13px; font-weight: 700; letter-spacing: .3em; color: #8a8a8a; margin-bottom: 14px; }
  .capa .valor { white-space: nowrap; font-size: 25px; font-weight: 800; color: #fff; display: flex; align-items: center; gap: 12px; min-height: 39px; }
  .capa .valor img { max-height: 39px; max-width: 240px; display: block; }
  .capa .apoio { font-size: 17.5px; color: #a8a8a8; margin-top: 3px; font-weight: 500; }
  .capa .rodape { position: absolute; left: 100px; right: 100px; bottom: 41px; padding-top: 30px; border-top: 1px solid #2a2a2a;
    display: flex; justify-content: space-between; align-items: center; z-index: 4; }
  .capa .conf { font-size: 13px; font-weight: 700; letter-spacing: .3em; color: #6e6e6e; }
  .capa .logo-escuro { height: 34px; }

  .verso { background: radial-gradient(ellipse at 50% 44%, #181818 0%, #0d0d0d 48%, #0a0a0a 100%); }
  .verso .lima { position: absolute; left: 100px; bottom: 181px; width: 124px; height: 7px; background: ${LIMAO}; }
  .verso .logo { position: absolute; right: 100px; bottom: 156px; height: 56px; }
  .verso .linha { position: absolute; left: 100px; right: 100px; bottom: 128px; border-top: 1px solid #262626; }
  .verso .info { position: absolute; right: 100px; bottom: 72px; font-size: 11.5px; font-weight: 700; letter-spacing: .3em; color: #5f5f5f; }

  /* A tela do portal na capa: a mesma maquete do relatório mensal (a barra
     preta com a ovelha e os ícones, a área clara com o canto arredondado, os
     quatro números, o gráfico, as empresas e as colunas), com os números
     deste relatório. */
  /* Desenhada maior e reduzida de uma vez: na maquete do relatório mensal
     tudo é um quarto menor que o portal, e cabe a coluna de baixo inteira. */
  .mock { display: flex; width: 1392px; height: 933px; zoom: .75; background: #0e0e0e; color: #111; overflow: hidden; }
  .mock .mk-lado { width: 84px; flex: none; display: flex; flex-direction: column; align-items: center; padding: 30px 0 24px; gap: 30px; }
  .mock .mk-ovelha { width: 50px; height: auto; display: block; margin-bottom: 6px; color: #fff; }
  .mock .mk-ic { width: 46px; height: 46px; display: flex; align-items: center; justify-content: center; color: #8d8d8d; }
  .mock .mk-ic svg { width: 24px; height: 24px; }
  .mock .mk-ic.mk-ativo { background: ${LIMAO}; border-radius: 13px; color: #0e0e0e; }
  .mock .mk-vao { flex: 1; }
  .mock .mk-sino { position: relative; }
  .mock .mk-sino b { position: absolute; top: 6px; right: 7px; width: 15px; height: 15px; border-radius: 50%; background: #e5484d;
    color: #fff; font-size: 9px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
  .mock .mk-eu { position: relative; width: 48px; height: 48px; border-radius: 50%; background: ${LIMAO}; border: 3px solid ${LIMAO};
    box-shadow: 0 0 0 3px #0e0e0e inset; display: flex; align-items: flex-end; justify-content: center; overflow: hidden; }
  .mock .mk-eu svg { width: 34px; height: 34px; margin-bottom: -4px; color: #0e0e0e; }
  .mock .mk-eu i { position: absolute; right: -1px; bottom: 3px; width: 11px; height: 11px; border-radius: 50%; background: #3aa35a; border: 2px solid #0e0e0e; }
  .mock .mk-miolo { position: relative; flex: 1; min-width: 0; background: #f4f4f1; border-radius: 28px 0 0 0; padding: 40px 38px 30px; }
  .mock .mk-titulo h4 { font-size: 31px; font-weight: 800; letter-spacing: -.02em; line-height: 1.1; }
  .mock .mk-titulo small { display: block; margin-top: 4px; font-size: 14px; color: #a2a2a2; font-weight: 500; }
  .mock .mk-periodo { position: absolute; top: 24px; right: 30px; display: flex; gap: 2px; padding: 5px; background: #fff; border-radius: 14px;
    box-shadow: 0 2px 10px rgba(0,0,0,.06); }
  .mock .mk-periodo span { padding: 7px 16px; border-radius: 10px; font-size: 14px; font-weight: 600; color: #6e6e6e; }
  .mock .mk-periodo span.mk-on { background: #0e0e0e; color: ${LIMAO}; font-weight: 800; }
  .mock .mk-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; margin-top: 24px; }
  .mock .mk-kpi { background: #fff; border-radius: 15px; padding: 20px 22px 18px; box-shadow: 0 2px 10px rgba(0,0,0,.05); min-width: 0; }
  .mock .mk-kpi b { display: block; font-size: 11px; letter-spacing: .26em; color: #8d8d8d; font-weight: 700; }
  .mock .mk-kpi strong { display: block; margin-top: 10px; font-size: 38px; font-weight: 800; line-height: 1; color: #111; }
  .mock .mk-kpi span { display: block; margin-top: 9px; font-size: 12.5px; color: #6e6e6e; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mock .mk-kpi span.mk-verde { color: #3aa35a; font-weight: 600; }
  .mock .mk-kpi.mk-escuro { background: #0e0e0e; }
  .mock .mk-kpi.mk-escuro b { color: #a8a8a8; }
  .mock .mk-kpi.mk-escuro strong { color: ${LIMAO}; }
  .mock .mk-kpi.mk-escuro span { color: #e6e6e6; }
  .mock .mk-meio { display: grid; grid-template-columns: 1.55fr 1fr; gap: 18px; margin-top: 18px; }
  .mock .mk-cartao { position: relative; background: #fff; border-radius: 16px; padding: 22px 24px 18px; box-shadow: 0 2px 10px rgba(0,0,0,.05); min-width: 0; }
  .mock .mk-cartao h5 { font-size: 16px; font-weight: 800; color: #111; }
  .mock .mk-nota { position: absolute; font-size: 12.5px; color: #a8a8a8; font-weight: 500; }
  .mock .mk-grafico { display: block; width: 100%; height: 215px; margin-top: 14px; }
  .mock .mk-barras { margin-top: 26px; display: flex; flex-direction: column; gap: 22px; }
  .mock .mk-barras div { display: grid; grid-template-columns: 150px 1fr; align-items: center; gap: 12px; font-size: 13.5px; font-weight: 500; color: #3a3a3a; }
  .mock .mk-barras span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mock .mk-barras em { display: block; height: 10px; border-radius: 99px; background: #ededea; overflow: hidden; }
  .mock .mk-barras em i { display: block; height: 100%; border-radius: 99px; }
  .mock .mk-demandas { margin-top: 18px; }
  .mock .mk-colunas { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 14px; }
  .mock .mk-coluna { background: #f1f1ee; border-radius: 12px; padding: 12px; }
  .mock .mk-coluna p { display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; color: #222; margin-bottom: 9px; }
  .mock .mk-card { background: #fff; border-radius: 9px; padding: 11px 12px; margin-top: 8px; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
  .mock .mk-card i { display: block; height: 5px; border-radius: 9px; background: #dededa; margin-top: 7px; }
  .mock .mk-card i:first-child { margin-top: 0; width: 92%; }
  .mock .mk-card i:nth-child(2) { width: 58%; }
  .mock .mk-card i.mk-cor { width: 30%; height: 6px; margin-top: 10px; }
`;

/** A ovelha da marca, vetorizada da logo branca: dentro da tela inclinada da
 *  capa o Chrome reduz imagem ao tamanho de tela, e a ovelha em PNG saía
 *  serrilhada. Em caminho ela sai nítida em qualquer tamanho. */
const OVELHA = '<svg class="mk-ovelha" viewBox="0 0 374 280" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M121,204 L123,206 L241,206 L242,205 L242,204 L238,200 L235,199 L230,195 L128,195 L123,200Z M213,159 L214,165 L223,177 L236,191 L251,202 L255,203 L263,207 L266,207 L271,209 L275,209 L279,213 L279,215 L278,216 L278,268 L280,271 L287,271 L289,269 L289,201 L287,199 L276,199 L275,198 L264,196 L254,191 L247,186 L232,171 L222,156 L218,156Z M137,155 L135,155 L132,157 L130,161 L127,164 L126,167 L113,184 L112,187 L109,190 L107,194 L101,201 L100,204 L97,207 L95,211 L95,269 L97,271 L103,271 L105,270 L106,268 L106,214 L115,200 L118,197 L120,193 L126,186 L127,183 L142,163 L142,159Z M365,175 L364,166 L360,158 L356,154 L356,153 L347,147 L343,147 L342,146 L332,146 L331,147 L327,147 L323,150 L320,151 L313,159 L312,163 L307,168 L288,168 L287,167 L278,166 L273,163 L269,159 L261,163 L261,167 L268,173 L274,176 L282,177 L283,178 L289,178 L290,179 L307,179 L311,182 L313,188 L318,193 L318,194 L326,199 L328,199 L329,200 L335,200 L336,201 L338,200 L348,199 L350,197 L353,196 L360,189 L364,181 L364,176Z M329,158 L331,158 L332,157 L341,157 L342,158 L344,158 L351,164 L353,168 L353,170 L354,171 L354,176 L353,177 L353,179 L352,181 L343,189 L340,189 L339,190 L334,190 L333,189 L331,189 L326,186 L320,178 L320,169 L323,165 L324,162Z M13,64 L13,67 L16,70 L16,79 L17,80 L17,82 L23,90 L28,93 L31,93 L32,94 L49,93 L50,94 L55,95 L57,97 L57,100 L52,107 L52,109 L48,116 L47,124 L46,125 L46,129 L45,130 L45,143 L46,144 L47,149 L45,151 L43,151 L39,153 L36,153 L32,156 L32,211 L34,214 L35,214 L47,225 L50,225 L54,221 L55,217 L52,215 L43,206 L42,204 L42,199 L43,198 L42,196 L42,175 L43,174 L42,167 L43,166 L43,164 L46,161 L50,161 L55,167 L56,170 L64,179 L64,180 L74,190 L74,191 L84,200 L87,200 L92,194 L92,192 L88,189 L68,168 L66,164 L63,161 L58,151 L58,148 L56,143 L56,130 L57,129 L57,125 L58,124 L59,118 L62,113 L63,109 L66,106 L66,104 L77,92 L76,87 L72,84 L68,86 L60,86 L59,85 L51,83 L46,80 L44,80 L36,84 L35,83 L32,83 L27,77 L27,72 L26,70 L28,65 L51,44 L53,43 L65,43 L68,40 L72,33 L76,29 L88,22 L90,22 L91,21 L106,21 L107,22 L110,22 L123,30 L124,32 L127,34 L131,40 L131,42 L134,48 L134,55 L133,56 L133,59 L132,60 L131,65 L127,71 L120,78 L116,80 L106,82 L105,81 L102,81 L99,79 L97,79 L89,71 L86,65 L86,55 L92,47 L99,44 L102,44 L109,47 L112,50 L114,54 L114,56 L111,60 L108,60 L105,62 L104,64 L104,69 L105,71 L107,71 L108,72 L109,71 L114,71 L122,65 L123,60 L124,59 L124,50 L123,49 L123,47 L115,38 L107,34 L95,34 L85,39 L79,45 L76,51 L76,53 L75,54 L75,65 L79,76 L88,86 L95,90 L108,93 L111,96 L112,100 L115,103 L116,106 L119,110 L128,119 L131,120 L133,122 L140,124 L146,127 L157,128 L158,129 L162,129 L163,130 L236,130 L240,133 L241,137 L247,145 L253,149 L261,152 L271,152 L279,149 L285,145 L285,144 L289,140 L293,132 L293,127 L294,126 L293,116 L290,112 L289,109 L282,102 L279,101 L275,98 L271,98 L270,97 L258,98 L250,102 L246,106 L245,106 L244,109 L241,112 L240,117 L237,119 L163,119 L158,117 L147,116 L144,114 L137,112 L127,103 L126,100 L123,97 L120,91 L129,85 L137,76 L139,71 L141,69 L142,63 L144,60 L144,54 L145,53 L144,45 L143,44 L141,36 L135,27 L127,19 L124,18 L121,15 L111,11 L107,11 L106,10 L92,10 L91,11 L87,11 L79,15 L77,15 L74,18 L71,19 L60,31 L58,32 L50,32 L49,33 L47,33 L42,38 L41,38 L39,41 L38,41 L31,48 L30,48 L15,63Z M259,109 L261,109 L262,108 L271,108 L277,112 L282,118 L282,120 L283,121 L283,128 L282,129 L282,131 L281,133 L273,140 L271,140 L270,141 L262,141 L261,140 L259,140 L252,134 L250,130 L249,124 L250,123 L251,117 L252,115Z"/></svg>';

/** Os ícones de linha da barra da maquete, no traço da casa. */
const svg = (corpo: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${corpo}</svg>`;
const ICONES_DA_BARRA = {
  grade: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>'),
  quadro: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.2 4.5v15M14.8 4.5v15"/>'),
  conversa: svg('<path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5z"/>'),
  pessoas: svg('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 6"/><path d="M17.5 14.4a5.5 5.5 0 0 1 3 5.1"/>'),
  engrenagem: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  sino: svg('<path d="M18 9a6 6 0 0 0-12 0c0 6.5-2.5 8-2.5 8h17S18 15.5 18 9z"/><path d="M10.3 20.5a2 2 0 0 0 3.4 0"/>'),
  sol: svg('<circle cx="12" cy="12" r="3.6"/><path d="M12 3v1.8M12 19.2V21M4.2 4.2l1.3 1.3M18.5 18.5l1.3 1.3M3 12h1.8M19.2 12H21M4.2 19.8l1.3-1.3M18.5 5.5l1.3-1.3"/>'),
  pessoa: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8.5" r="4.2"/><path d="M3.5 23a8.5 8.5 0 0 1 17 0z"/></svg>',
};

/** A miniatura da visão para a tela da capa, no desenho da maquete do
 *  relatório mensal. */
function telaDaCapa(p: PedidoDoRelatorio): string {
  const { entregas } = p;
  const conta = (sts: readonly string[]) => entregas.filter(e => sts.includes(e.status)).length;
  const nomeGrupo = (e: EntregaDoRelatorio) => e.grupo || 'Outras entregas';
  const grupos = [...new Set(entregas.map(nomeGrupo))];
  const gruposDe = (sts: readonly string[]) => emLista([...new Set(entregas.filter(e => sts.includes(e.status)).map(nomeGrupo))]);
  const porGrupo = grupos.map(g => ({ g, n: entregas.filter(e => nomeGrupo(e) === g).length }))
    .sort((a, b) => b.n - a.n).slice(0, 4);
  const maior = Math.max(1, ...porGrupo.map(x => x.n));
  const priorizadas = entregas.filter(e => e.prioridade != null).length;

  // A previsão acumulada: quantas entregas chegam até o fim de cada mês, do
  // mês de hoje ao da última data prevista (no máximo nove pontos).
  const hoje = new Date();
  const datas = entregas.map(e => e.prazo).filter((d): d is string => !!d).sort();
  const fim = datas.length ? new Date(`${datas[datas.length - 1]}T00:00:00`) : hoje;
  const meses = Math.min(9, Math.max(2, (fim.getFullYear() - hoje.getFullYear()) * 12 + fim.getMonth() - hoje.getMonth() + 1));
  const pontos: { rotulo: string; n: number }[] = [];
  for (let i = 0; i < meses; i++) {
    const m = new Date(hoje.getFullYear(), hoje.getMonth() + i + 1, 0);
    const limite = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(m.getDate()).padStart(2, '0')}`;
    pontos.push({ rotulo: MESES_CURTOS[m.getMonth()], n: datas.filter(d => d <= limite).length });
  }
  const L = 620, A = 215, topo = Math.max(1, ...pontos.map(x => x.n));
  const xy = pontos.map((pt, i) => [8 + (i * (L - 40)) / Math.max(1, pontos.length - 1), A - 14 - (pt.n / topo) * (A - 40)]);
  const linha = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${linha} L${xy[xy.length - 1][0].toFixed(1)},${A} L${xy[0][0].toFixed(1)},${A} Z`;
  const ultimo = xy[xy.length - 1];
  const grafico = `<svg class="mk-grafico" viewBox="0 0 ${L} ${A}" preserveAspectRatio="none">
    <defs><linearGradient id="mk-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${LIMAO}"/><stop offset="1" stop-color="${LIMAO}" stop-opacity=".08"/></linearGradient></defs>
    ${[0.18, 0.43, 0.68].map(f => `<line x1="0" x2="${L}" y1="${(A * f).toFixed(0)}" y2="${(A * f).toFixed(0)}" stroke="#ececea" stroke-width="1.2"/>`).join('')}
    <path d="${area}" fill="url(#mk-g)"/>
    <path d="${linha}" fill="none" stroke="#111" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
    ${xy.slice(1, -1).map(([x, y], i) => (i % 2 ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#111"/>`)).join('')}
    <circle cx="${ultimo[0].toFixed(1)}" cy="${ultimo[1].toFixed(1)}" r="9.5" fill="${LIMAO}" stroke="#111" stroke-width="3.5"/>
  </svg>`;

  const coluna = (rotulo: string, n: number, cor: string) => `<div class="mk-coluna"><p><span>${esc(rotulo)}</span><span>${n}</span></p>
    <div class="mk-card"><i></i><i></i><i class="mk-cor" style="background:${cor}"></i></div>
    <div class="mk-card"><i></i><i></i></div></div>`;
  const corDaBarra = ['#111', LIMAO, '#8f8f8f', '#c7c7c3'];

  return `<div class="mock">
    <div class="mk-lado">
      ${OVELHA}
      <span class="mk-ic mk-ativo">${ICONES_DA_BARRA.grade}</span>
      <span class="mk-ic">${ICONES_DA_BARRA.quadro}</span>
      <span class="mk-ic">${ICONES_DA_BARRA.conversa}</span>
      <span class="mk-ic">${ICONES_DA_BARRA.pessoas}</span>
      <span class="mk-ic">${ICONES_DA_BARRA.engrenagem}</span>
      <span class="mk-vao"></span>
      <span class="mk-ic mk-sino">${ICONES_DA_BARRA.sino}<b>3</b></span>
      <span class="mk-ic">${ICONES_DA_BARRA.sol}</span>
      <span class="mk-eu">${ICONES_DA_BARRA.pessoa}<i></i></span>
    </div>
    <div class="mk-miolo">
      <div class="mk-periodo"><span>7 dias</span><span class="mk-on">30 dias</span><span>90 dias</span></div>
      <div class="mk-titulo"><h4>Visão geral</h4><small>${esc([p.projeto, p.cliente].filter(Boolean).join(' · '))}</small></div>
      <div class="mk-kpis">
        <div class="mk-kpi mk-escuro"><b>ENTREGAS</b><strong>${entregas.length}</strong><span>mapeadas em ${grupos.length} ${grupos.length === 1 ? 'frente' : 'empresas'}</span></div>
        <div class="mk-kpi"><b>EM VALIDAÇÃO</b><strong>${conta(['Entregue'])}</strong><span class="mk-verde">${esc(gruposDe(['Entregue']) || 'Nenhuma agora')}</span></div>
        <div class="mk-kpi"><b>EM ANDAMENTO</b><strong>${conta(['Em andamento'])}</strong><span>${esc(gruposDe(['Em andamento']) || 'Nenhuma agora')}</span></div>
        <div class="mk-kpi"><b>PRIORIZADAS</b><strong>${priorizadas}</strong><span>pela ${esc(p.cliente ?? 'empresa')} na planilha</span></div>
      </div>
      <div class="mk-meio">
        <div class="mk-cartao"><h5>Previsão acumulada das entregas</h5>
          <span class="mk-nota" style="top:22px;right:24px">${esc(pontos[0]?.rotulo ?? '')} a ${esc(pontos[pontos.length - 1]?.rotulo ?? '')}</span>${grafico}</div>
        <div class="mk-cartao"><h5>Entregas por empresa</h5>
          <span class="mk-nota" style="top:-24px;right:4px">${entregas.length} entregas</span>
          <div class="mk-barras">${porGrupo.map((x, i) => `<div><span>${esc(x.g)}</span><em><i style="width:${(x.n / maior) * 100}%;background:${corDaBarra[i]}"></i></em></div>`).join('')}</div>
          <span class="mk-nota" style="bottom:16px;right:24px">${priorizadas} priorizadas</span>
        </div>
      </div>
      <div class="mk-cartao mk-demandas"><h5>Entregas</h5>
        <div class="mk-colunas">
          ${coluna('Na fila', conta(['Planejada', 'Triagem']), LIMAO)}
          ${coluna('Em andamento', conta(['Em andamento']), '#111')}
          ${coluna('Em validação', conta(['Entregue']), LIMAO)}
          ${coluna('Sem prioridade', entregas.length - priorizadas, LIMAO)}
        </div>
      </div>
    </div>
  </div>`;
}

// ── Páginas internas ─────────────────────────────────────────────────────────
//  Os estilos do corpo.html do relatório, com o cabeçalho e o rodapé medidos no
//  próprio PDF (em mm, a partir dos pontos dele).

const CSS_MIOLO = `
  .folha .cab { position: absolute; top: 10.6mm; left: 17mm; right: 17mm; padding-bottom: 2.6mm;
    border-bottom: .6pt solid #dcdcdc; display: flex; justify-content: space-between; align-items: baseline;
    font-size: 6.4pt; letter-spacing: .32em; white-space: nowrap; }
  .folha .cab b { color: #333; font-weight: 700; }
  .folha .cab span { color: #adadad; }
  .folha .rod { position: absolute; top: 279.3mm; left: 17mm; right: 17mm; padding-top: 2.6mm;
    border-top: .8pt solid #3a3a3a; display: flex; justify-content: space-between; align-items: center; }
  .folha .rod img { height: 6.3mm; display: block; }
  .folha .rod .pag { font-size: 9.5pt; color: #1a1a1a; }
  .folha .rod .pag b { font-size: 7pt; font-weight: 700; letter-spacing: .04em; }
  .folha .corpo { position: absolute; top: 23mm; left: 17mm; right: 17mm; }

  .titulo-pagina { font-size: 19pt; font-weight: 700; color: #1a1a1a; margin: 0 0 4pt; letter-spacing: -0.2pt; }
  .sub { font-size: 8.6pt; color: #8e8e8e; margin: 0 0 12pt; }
  h1 { font-size: 14.5pt; font-weight: 700; color: #1a1a1a; margin: 22pt 0 3pt; display: flex; align-items: center; gap: 7pt; }
  h1 .n { background: ${LIMAO}; font-weight: 400; font-size: 14.5pt; padding: 0 3pt; line-height: 1.25; }
  h1 + .sub { margin-bottom: 12pt; }
  .bl:first-child h1 { margin-top: 0; }
  h2 { font-size: 10pt; font-weight: 700; color: #1a1a1a; margin: 16pt 0 6pt; display: flex; align-items: center; gap: 6pt; text-transform: uppercase; }
  h2 .n { background: #000; color: #fff; font-weight: 400; font-size: 8.5pt; letter-spacing: .16em; padding: 1pt 2pt 1pt 4pt; line-height: 1.2; }
  .bl:first-child h2 { margin-top: 0; }
  p { margin: 0 0 7pt; }
  .texto { font-size: 9.7pt; color: #1a1a1a; line-height: 1.55; }
  .texto p { margin: 0 0 7pt; }

  table.t { width: 100%; border-collapse: collapse; margin: 4pt 0 10pt; border-top: 1.6pt solid #000; border-bottom: 1.6pt solid #000;
    font-size: 8.6pt; table-layout: fixed; }
  table.t th { text-align: left; font-size: 6.6pt; font-weight: 700; letter-spacing: .2em; color: #1a1a1a; padding: 6pt 6pt;
    border-bottom: .8pt solid #000; text-transform: uppercase; }
  table.t td { padding: 7pt 6pt; border-top: .5pt solid #d6d6d6; vertical-align: top; color: #1a1a1a; line-height: 1.45; overflow-wrap: anywhere; }
  table.t tbody tr:first-child td { border-top: none; }
  table.t td.chave { font-weight: 700; }
  table.t td.centro, table.t th.centro { text-align: center; }
  table.t td.fraco { color: #8e8e8e; }
  table.t tr.total td { font-weight: 700; border-top: .8pt solid #000; }
  table.t td small { display: block; margin-top: 1pt; font-size: 7.4pt; color: #8e8e8e; font-weight: 400; }
  table.t td.atraso { color: #c0392b; font-weight: 700; }
  table.t td.data { white-space: nowrap; }
  table.t .desde { display: block; margin-top: 2pt; font-size: 7.4pt; color: #8e8e8e; }
  table.t .motivo p { margin: 0; }

  .legenda { display: flex; flex-wrap: wrap; gap: 6pt 14pt; padding: 5pt 0 6pt; border-bottom: .8pt solid #000; border-top: 1.6pt solid #000; margin-top: 2pt;
    font-size: 6.4pt; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: #1a1a1a; }
  .legenda span { display: inline-flex; align-items: center; gap: 5pt; }
  .legenda i { width: 9pt; height: 9pt; display: inline-block; }
  .linha-barra { display: grid; grid-template-columns: 30mm 1fr; align-items: center; gap: 4mm; padding: 5pt 0; border-bottom: .5pt solid #e2e2e2; }
  .linha-barra.total { background: #f4f4f1; border-top: .8pt solid #000; border-bottom: 1.6pt solid #000; padding: 6pt 0; }
  .linha-barra b { display: block; font-size: 8.8pt; }
  .linha-barra small { display: block; font-size: 7pt; color: #8e8e8e; }
  .barra { display: flex; height: 11pt; }
  .barra span { display: flex; align-items: center; justify-content: center; font-size: 6.6pt; color: #4a4a4a; min-width: 9pt;
    border-right: 1.2pt solid #fff; }

  .aviso { display: flex; gap: 12pt; background: #fffbe0; border-left: 3.5pt solid ${LIMAO}; padding: 13pt 16pt 9pt; margin: 8pt 0 0; }
  .aviso svg { flex: none; width: 22pt; height: 22pt; color: #1a1a1a; margin-top: 2pt; }
  .aviso .cx-t { font-size: 6.8pt; font-weight: 700; letter-spacing: .24em; color: #1a1a1a; margin-bottom: 7pt; }
  .aviso p { font-size: 8.6pt; color: #4a4a4a; line-height: 1.5; margin: 0 0 6pt; }

  .indice { margin-top: 4pt; }
  .indice .i1, .indice .i2 { display: flex; align-items: baseline; }
  .indice .i1 { margin: 10pt 0 3pt; font-size: 10.2pt; font-weight: 700; color: #1a1a1a; }
  .indice .i1 .n { background: ${LIMAO}; font-weight: 400; padding: 0 2pt; margin-right: 6pt; }
  .indice .i2 { margin: 0 0 3pt 11pt; font-size: 8.8pt; color: #222; }
  .indice .i2 .n { color: #8e8e8e; letter-spacing: .1em; margin-right: 7pt; }
  .indice .tx { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; }
  .indice .tx::after { content: '....................................................................................................................................................................................................................................................................................................'; color: #c4c4c4; font-weight: 400; letter-spacing: 0; }
  .indice .pg { padding-left: 1pt; }
  .indice .i2 .pg { color: #8e8e8e; }
`;

/** Um bloco do miolo. A tabela se reparte entre folhas, linha a linha, com o
 *  cabeçalho repetido; o resto vai inteiro. Título fica preso ao que vem depois. */
type Bloco =
  | { tipo: 'html'; html: string; prende?: boolean; secao?: { id: string; n: string; titulo: string; nivel: 1 | 2 } }
  | { tipo: 'tabela'; abre: string; cabeca: string; linhas: string[] };

const tabela = (colunas: { rotulo: string; largura: string; classe?: string }[], linhas: string[]): Bloco => ({
  tipo: 'tabela',
  abre: `<table class="t"><colgroup>${colunas.map(c => `<col style="width:${c.largura}">`).join('')}</colgroup>`,
  cabeca: `<thead><tr>${colunas.map(c => `<th${c.classe ? ` class="${c.classe}"` : ''}>${esc(c.rotulo)}</th>`).join('')}</tr></thead>`,
  linhas,
});

function blocosDoMiolo(p: PedidoDoRelatorio): Bloco[] {
  const { entregas, lados } = p;
  const blocos: Bloco[] = [];
  const nomeGrupo = (e: EntregaDoRelatorio) => e.grupo || 'Outras entregas';
  const grupos = [...new Set(entregas.map(nomeGrupo))];
  const titulo1 = (id: string, n: string, t: string, sub: string) => blocos.push({
    tipo: 'html', prende: true, secao: { id, n, titulo: t, nivel: 1 },
    html: `<h1><span class="n">${n}</span>${esc(t)}</h1><p class="sub">${esc(sub)}</p>`,
  });
  const titulo2 = (id: string, n: string, t: string) => blocos.push({
    tipo: 'html', prende: true, secao: { id, n, titulo: t, nivel: 2 },
    html: `<h2><span class="n">${n}</span>${esc(t)}</h2>`,
  });
  const d = new Date();
  const dataCheia = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const n = (x: number, um: string, varios: string) => `${x} ${x === 1 ? um : varios}`;

  // ── 01 Status geral ──
  titulo1('s1', '01', 'STATUS GERAL', `Fotografia das entregas do projeto em ${dataCheia}${p.recorte.length ? `, no recorte: ${p.recorte.join(' | ')}` : ''}.`);
  const de = (chave: string) => entregas.filter(e => estadoDe(e.status).chave === chave);
  const validar = de('Entregue'), fazendo = de('Em andamento'), paradas = de('Bloqueada'), fila = de('Planejada'), validadas = de('Validada');
  const listaCurta = (lista: EntregaDoRelatorio[]) => {
    // Até quatro, uma por uma, pelo nome e o código; mais que isso, por frente.
    if (lista.length <= 4) {
      return [...new Set(lista.map(nomeGrupo))].map(g => {
        const itens = lista.filter(e => nomeGrupo(e) === g).map(e => {
          const t = partesDoTitulo(e.titulo);
          return `${t.nome}${t.codigo ? ` (${t.codigo})` : ''}`;
        });
        return grupos.length > 1 ? `${g}: ${emLista(itens)}` : emLista(itens);
      }).join('. ');
    }
    return emLista([...new Set(lista.map(nomeGrupo))].map(g => `${g} (${lista.filter(e => nomeGrupo(e) === g).length})`));
  };
  const resumo: string[] = [];
  resumo.push(`O projeto tem <b>${n(entregas.length, 'entrega', 'entregas')}</b>${grupos.length > 1 ? ` em ${n(grupos.length, 'frente', 'frentes')}` : ''}. `
    + (validadas.length ? `${n(validadas.length, 'já foi validada', 'já foram validadas')} por ${esc(lados.cliente)}, ` : '')
    + `<b>${n(validar.length, 'está entregue e aguarda', 'estão entregues e aguardam')} a validação</b>, `
    + `<b>${n(fazendo.length, 'está em andamento', 'estão em andamento')}</b> e `
    + `${n(fila.length, 'está no planejamento', 'estão no planejamento')}, na ordem da priorização.`);
  if (paradas.length) {
    const doCliente = paradas.filter(e => e.pendencia?.com.includes('cliente')).length;
    resumo.push(`<b>${n(paradas.length, 'entrega está bloqueada', 'entregas estão bloqueadas')}</b>`
      + (doCliente ? `, ${doCliente === paradas.length ? (paradas.length === 1 ? 'esperando' : 'todas esperando') : `${doCliente} delas esperando`} ${esc(lados.cliente)}` : '')
      + '. O motivo de cada uma está nos pontos de atenção.');
  }
  blocos.push({ tipo: 'html', html: `<div class="texto">${resumo.map(r => `<p>${r}</p>`).join('')}</div>` });
  const linhaStatus = (rotulo: string, lista: EntregaDoRelatorio[], fundo: string) =>
    `<tr${fundo ? ` style="background:${fundo}"` : ''}><td class="chave">${esc(rotulo)}</td>`
    + `<td class="centro">${lista.length}</td><td>${esc(lista.length ? listaCurta(lista) : '-')}</td></tr>`;
  blocos.push(tabela(
    [{ rotulo: 'Status', largura: '30%' }, { rotulo: 'Entregas', largura: '13%', classe: 'centro' }, { rotulo: 'Leitura', largura: '57%' }],
    [
      linhaStatus('Entregue, aguardando validação', validar, ESTADOS[0].fundo),
      linhaStatus('Em andamento', fazendo, ''),
      linhaStatus('Bloqueada', paradas, ESTADOS[2].fundo),
      linhaStatus('Planejamento', fila, ''),
      linhaStatus('Validada', validadas, ''),
      `<tr class="total"><td class="chave">Total</td><td class="centro">${entregas.length}</td><td>${esc(n(entregas.length, 'entrega no recorte', 'entregas no recorte'))}</td></tr>`,
    ],
  ));

  if (grupos.length > 1) {
    titulo2('s1-1', '01.1', `Entregas por ${(p.agruparPor ?? 'frente').toLocaleLowerCase('pt-BR')}`);
    const ordem = ESTADOS.map(e => e.chave);
    const legenda = `<div class="legenda">${ESTADOS.map(e => `<span><i style="background:${e.cor}"></i>${esc(e.curto)}</span>`).join('')}</div>`;
    const maior = Math.max(1, ...grupos.map(g => entregas.filter(e => nomeGrupo(e) === g).length));
    const barra = (lista: EntregaDoRelatorio[], escala: number) => `<div class="barra">${ordem.map(ch => {
      const q = lista.filter(e => estadoDe(e.status).chave === ch).length;
      const est = ESTADOS.find(x => x.chave === ch)!;
      return q ? `<span style="width:${(q / escala) * 100}%;background:${est.cor}">${q}</span>` : '';
    }).join('')}</div>`;
    const linhas = grupos.map(g => {
      const lista = entregas.filter(e => nomeGrupo(e) === g);
      return `<div class="linha-barra"><div><b>${esc(g)}</b><small>${n(lista.length, 'entrega', 'entregas')}</small></div>${barra(lista, maior)}</div>`;
    });
    blocos.push({ tipo: 'html', html: `${legenda}${linhas.join('')}<div class="linha-barra total"><div><b>Total</b><small>${n(entregas.length, 'entrega', 'entregas')}</small></div>${barra(entregas, entregas.length)}</div>` });
  }

  // ── 02 Pontos de atenção ──
  titulo1('s2', '02', 'PONTOS DE ATENÇÃO', `O que está parado, o que espera ${lados.cliente} e o que passou da data prevista.`);
  const atencao = entregas.filter(e => e.status === 'Bloqueada' || atrasada(e) || (e.pendencia?.com ?? []).includes('cliente'));
  if (!atencao.length) {
    blocos.push({ tipo: 'html', html: '<div class="texto"><p>Nada parado, nada esperando e nada atrasado no recorte deste relatório.</p></div>' });
  } else {
    blocos.push(tabela(
      [{ rotulo: 'Ponto', largura: '33%' }, { rotulo: 'Depende de', largura: '20%' }, { rotulo: 'Situação e efeito', largura: '47%' }],
      atencao.map(e => {
        const t = partesDoTitulo(e.titulo);
        const focais = (e.pontos_focais ?? []).join(', ');
        const depende = (e.pendencia?.com ?? []).map(l => lados[l]).join(' e ') || lados.time;
        const situacao: string[] = [];
        for (const m of e.pendencia?.motivos ?? []) {
          if (m.tipo === 'validacao') {
            situacao.push(`Entregue e disponível para teste. <b>Fica em ${e.progresso}% até a validação de ${esc(lados.cliente)}</b>, e só então chega a 100%.`);
          } else {
            situacao.push(`<div class="motivo">${m.texto ? textoEmHtml(m.texto) : 'Bloqueada, sem o motivo registrado.'}</div>`
              + `${m.desde ? `<span class="desde">Desde ${esc(dia(m.desde))}</span>` : ''}`);
          }
        }
        if (e.status === 'Bloqueada' && !(e.pendencia?.motivos ?? []).some(m => m.tipo === 'bloqueio')) situacao.push('Bloqueada, sem o motivo registrado.');
        if (e.status === 'Bloqueada') situacao.push('<b>Enquanto não destravar, a entrega não avança.</b>');
        if (atrasada(e)) situacao.push(`<b>Prevista para ${esc(dia(e.prazo))}, já passou da data.</b>`);
        const fundo = e.status === 'Bloqueada' ? ESTADOS[2].fundo : e.status === 'Entregue' ? ESTADOS[0].fundo : '';
        return `<tr${fundo ? ` style="background:${fundo}"` : ''}>`
          + `<td class="chave">${esc(t.codigo ? `${t.codigo} · ${t.nome}` : t.nome)}<small>${esc([nomeGrupo(e), e.detalhe].filter(Boolean).join(' · '))}</small></td>`
          + `<td>${esc(depende)}${focais && (e.pendencia?.com ?? []).includes('cliente') ? `<small>${esc(focais)}</small>` : ''}</td>`
          + `<td>${situacao.join(' ')}</td></tr>`;
      }),
    ));
  }

  // ── 03 Entregas por frente ──
  titulo1('s3', '03', grupos.length > 1 ? `ENTREGAS POR ${(p.agruparPor ?? 'frente').toLocaleUpperCase('pt-BR')}` : 'ENTREGAS',
    'Situação, data prevista e com quem está cada entrega, na ordem da priorização.');
  const colunasDeEntregas = [
    { rotulo: 'Prioridade', largura: '11%', classe: 'centro' }, { rotulo: 'Código', largura: '9%' },
    { rotulo: 'Entrega', largura: '29%' }, { rotulo: 'Área', largura: '13%' }, { rotulo: 'Status', largura: '13%' },
    { rotulo: 'Prevista', largura: '12%' }, { rotulo: 'Com quem', largura: '13%' },
  ];
  const linhaDeEntrega = (e: EntregaDoRelatorio) => {
    const t = partesDoTitulo(e.titulo);
    const est = estadoDe(e.status);
    return `<tr${est.fundo ? ` style="background:${est.fundo}"` : ''}>`
      + `<td class="centro chave">${e.prioridade ?? '-'}</td><td>${esc(t.codigo ?? '-')}</td>`
      + `<td>${esc(t.nome)}</td><td>${esc(e.detalhe || '-')}</td><td>${esc(est.curto)}${e.status !== 'Validada' ? `<small>${e.progresso}%</small>` : ''}</td>`
      + `<td class="data${atrasada(e) ? ' atraso' : ''}">${esc(e.prazo ? dia(e.prazo) : '-')}</td>`
      + `<td>${esc((e.pendencia?.com ?? []).map(l => lados[l]).join(', ') || '-')}</td></tr>`;
  };
  if (grupos.length > 1) {
    grupos.forEach((g, i) => {
      titulo2(`s3-${i + 1}`, `03.${i + 1}`, g);
      blocos.push(tabela(colunasDeEntregas, entregas.filter(e => nomeGrupo(e) === g).map(linhaDeEntrega)));
    });
  } else {
    blocos.push(tabela(colunasDeEntregas, entregas.map(linhaDeEntrega)));
  }

  // O aviso do pé, como o do cronograma no relatório mensal.
  blocos.push({ tipo: 'html', html: `<div class="aviso">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
    <div><div class="cx-t">ATENÇÃO: AS DATAS SÃO UMA PREVISÃO</div>
    <p>As datas previstas acompanham a priorização e têm margem de segurança, mas podem mudar ao longo do projeto. Elas dependem de <b>informações, acessos e validações</b> por parte de ${esc(lados.cliente)}, de <b>sistemas e fornecedores de terceiros</b> e de <b>mudanças na priorização</b>.</p>
    <p>A entrega só chega a 100% quando ${esc(lados.cliente)} a valida. Enquanto isso, ela aparece como entregue e aguardando validação.</p></div>
  </div>` });
  return blocos;
}

// ── Montagem e impressão ─────────────────────────────────────────────────────

/** Monta o relatório num quadro, pagina e devolve o quadro pronto para
 *  imprimir. Separado da impressão para a prévia poder ver o mesmo resultado. */
export async function montarRelatorioDaVisao(p: PedidoDoRelatorio): Promise<HTMLIFrameElement> {
  const origem = window.location.origin;
  const [logoPreto, logoBranco, logoCliente] = await Promise.all([
    comoDataUri(`${origem}/marca/logo-sheep-preto.png`),
    comoDataUri(`${origem}/marca/logo-sheep-branco.png`),
    logoParaFaixa(p.cliente, p.logoDoCadastro),
  ]);
  const agora = new Date();
  const mesAno = `${MESES[agora.getMonth()]} de ${agora.getFullYear()}`.toLocaleUpperCase('pt-BR');
  const dataExtenso = `${agora.getDate()} de ${MESES[agora.getMonth()]} de ${agora.getFullYear()}`;
  const dataCurta = `${String(agora.getDate()).padStart(2, '0')}/${String(agora.getMonth() + 1).padStart(2, '0')}/${String(agora.getFullYear()).slice(2)}`;
  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const cliente = p.cliente || p.projeto;
  const titulo = `${cliente} - Status das entregas (${hojeIso()})`;

  const capa = (escala: number) => `<div class="lamina capa" style="zoom:${escala}">
    ${pontilhado('pontos-capa', 26.2, 1.6, 'rgba(0,0,0,.11)', -6.9)}
    <div class="topo">${logoPreto ? `<img class="logo-claro" src="${logoPreto}" alt="">` : '<span></span>'}<span class="versao">STATUS · ${esc(mesAno)}</span></div>
    <div class="tag">VISÃO EXECUTIVA</div>
    <div class="titulo">Status das<br><span class="marca">Entregas</span></div>
    <div class="sub">Situação das entregas, pontos de atenção<br>e previsão de cada uma</div>
    <div class="tela">${telaDaCapa(p)}</div>
    <div class="faixa-lima"></div>
    <div class="faixa"></div>
    <div class="dados">
      <div><div class="rotulo">CLIENTE</div>
        <div class="valor">${logoCliente ? `<img src="${logoCliente}" alt="${esc(cliente)}">` : esc(cliente)}</div>
        <div class="apoio">${esc(p.projeto)}</div></div>
      <div><div class="rotulo">PREPARADO POR</div>
        <div class="valor">${esc(p.gestor ?? 'Sheep Technology')}</div>
        <div class="apoio">${p.gestor ? 'Gestor de Projetos' : 'Gestão de projetos'}</div></div>
      <div><div class="rotulo">DATA</div>
        <div class="valor">${esc(dataExtenso)}</div>
        <div class="apoio">Posição das ${esc(hora)}</div></div>
    </div>
    <div class="rodape"><span class="conf">DOCUMENTO CONFIDENCIAL · USO RESTRITO AO ${esc(cliente.toLocaleUpperCase('pt-BR'))} E À SHEEP TECHNOLOGY</span>
      ${logoBranco ? `<img class="logo-escuro" src="${logoBranco}" alt="">` : ''}</div>
  </div>`;
  const verso = (escala: number) => `<div class="lamina verso" style="zoom:${escala}">${pontilhado('pontos-verso', 29.2, 1.6, 'rgba(255,255,255,.11)')}<div class="lima"></div>
    ${logoBranco ? `<img class="logo" src="${logoBranco}" alt="">` : ''}
    <div class="linha"></div><div class="info">STATUS · ${esc(dataExtenso.toLocaleUpperCase('pt-BR'))}</div></div>`;

  const estilo = `
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Carlito, Calibri, 'Segoe UI', sans-serif; font-size: 10pt; color: #1a1a1a; line-height: 1.45; }
    .folha { position: relative; width: 210mm; height: 297mm; overflow: hidden; break-after: page; page-break-after: always; background: #fff; }
    .folha:last-child { break-after: auto; page-break-after: auto; }
    .medida { position: absolute; left: 0; top: 0; width: 176mm; visibility: hidden; }
    .bl { display: flow-root; }
    ${CSS_CAPA}
    ${CSS_MIOLO}
  `;

  // O quadro da impressão, fora da tela mas com tamanho de verdade: é nele que
  // os blocos são medidos, com a letra que vai no PDF.
  const quadro = document.createElement('iframe');
  quadro.style.cssText = 'position:fixed;left:-10000px;top:0;width:820px;height:1200px;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(quadro);
  const doc = quadro.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Carlito:wght@400;700&family=Manrope:wght@500;600;700;800&display=swap">
<style>${estilo}</style></head><body><div class="medida"></div></body></html>`);
  doc.close();
  // As duas famílias de fato carregadas, e não só declaradas: a medida dos
  // blocos depende da letra. Com teto, para uma rede lenta não travar.
  await Promise.race([
    (async () => {
      const folha = doc.querySelector('link[rel="stylesheet"]') as HTMLLinkElement | null;
      if (folha && !folha.sheet) await new Promise(ok => { folha.addEventListener('load', ok, { once: true }); folha.addEventListener('error', ok, { once: true }); });
      await Promise.all(['400 10pt Carlito', '700 10pt Carlito', '800 20px Manrope', '700 20px Manrope', '600 20px Manrope', '500 20px Manrope']
        .map(f => doc.fonts.load(f).catch(() => undefined)));
      await doc.fonts.ready;
    })(),
    new Promise(ok => setTimeout(ok, 6000)),
  ]);

  // ── Paginação ──
  const medida = doc.querySelector('.medida') as HTMLDivElement;
  const mm = (() => { medida.innerHTML = '<div style="height:100mm"></div>'; return medida.getBoundingClientRect().height / 100; })();
  /** A altura útil da folha: do topo do corpo (23 mm) até 11 mm antes do fio do rodapé. */
  const ALTURA = (268 - 23) * mm;
  const alturaDe = (html: string) => {
    medida.innerHTML = `<div class="bl">${html}</div>`;
    return (medida.firstElementChild as HTMLElement).getBoundingClientRect().height;
  };

  const blocos = blocosDoMiolo(p);
  /** Quanto o bloco precisa no mínimo na mesma folha: a tabela, o cabeçalho e
   *  uma linha; o resto, inteiro. */
  const minimoDe = (b: Bloco | undefined): number => {
    if (!b) return 0;
    if (b.tipo === 'tabela') return alturaDe(`${b.abre}${b.cabeca}<tbody>${b.linhas[0] ?? ''}</tbody></table>`);
    return alturaDe(b.html);
  };
  const folhas: string[][] = [[]];
  let usado = 0;
  const paginaDe = new Map<string, number>();
  const nova = () => { folhas.push([]); usado = 0; };
  blocos.forEach((b, i) => {
    if (b.tipo === 'html') {
      const h = alturaDe(b.html);
      // O título não fica sozinho no pé da folha: vai com o começo do que vem
      // depois (e com o título seguinte, quando dois vêm em fila).
      let precisa = h;
      if (b.prende) {
        const seguinte = blocos[i + 1];
        precisa += minimoDe(seguinte);
        if (seguinte?.tipo === 'html' && seguinte.prende) precisa += minimoDe(blocos[i + 2]);
      }
      if (usado + precisa > ALTURA && folhas[folhas.length - 1].length) nova();
      folhas[folhas.length - 1].push(`<div class="bl">${b.html}</div>`);
      usado += h;
      if (b.secao) paginaDe.set(b.secao.id, folhas.length);
      return;
    }
    // A tabela: mede a inteira uma vez, e reparte as linhas pelas folhas.
    medida.innerHTML = `<div class="bl">${b.abre}${b.cabeca}<tbody>${b.linhas.join('')}</tbody></table></div>`;
    const caixa = medida.firstElementChild as HTMLElement;
    const inteira = caixa.getBoundingClientRect().height;
    const cabeca = (caixa.querySelector('thead') as HTMLElement).getBoundingClientRect().height;
    const linhas = Array.from(caixa.querySelectorAll('tbody > tr')).map(tr => (tr as HTMLElement).getBoundingClientRect().height);
    const moldura = inteira - cabeca - linhas.reduce((s, x) => s + x, 0);
    let ini = 0;
    while (ini < b.linhas.length) {
      let acc = moldura + cabeca, cabe = 0;
      while (ini + cabe < b.linhas.length && usado + acc + linhas[ini + cabe] <= ALTURA) { acc += linhas[ini + cabe]; cabe++; }
      if (cabe === 0) {
        if (folhas[folhas.length - 1].length) { nova(); continue; }
        cabe = 1; acc += linhas[ini];
      }
      folhas[folhas.length - 1].push(`<div class="bl">${b.abre}${b.cabeca}<tbody>${b.linhas.slice(ini, ini + cabe).join('')}</tbody></table></div>`);
      usado += acc;
      ini += cabe;
      if (ini < b.linhas.length) nova();
    }
  });

  // A capa é a folha 1, o índice a 2, o miolo começa na 3, e a contracapa fecha.
  const total = folhas.length + 3;
  const numeroDe = (id: string) => (paginaDe.get(id) ?? 1) + 2;
  const secoes = blocos.flatMap(b => (b.tipo === 'html' && b.secao ? [b.secao] : []));
  const indice = `<h1 class="titulo-pagina">Índice</h1><p class="sub">Seções do documento e página de cada uma.</p><div class="indice">${secoes.map(s => (s.nivel === 1
    ? `<div class="i1"><span class="n">${s.n}</span><span class="tx">${esc(s.titulo)}</span><span class="pg">${numeroDe(s.id)}</span></div>`
    : `<div class="i2"><span class="n">${s.n}</span><span class="tx">${esc(s.titulo)}</span><span class="pg">${numeroDe(s.id)}</span></div>`)).join('')}</div>`;

  const cabecalho = `<div class="cab"><b>${esc(cliente.toLocaleUpperCase('pt-BR'))}  ·  VISÃO EXECUTIVA DAS ENTREGAS</b><span>STATUS  ·  ${esc(dataCurta)}</span></div>`;
  const rodape = (pg: number) => `<div class="rod">${logoPreto ? `<img src="${logoPreto}" alt="">` : '<span></span>'}<span class="pag"><b>PÁG.</b> ${pg} <b>de</b> ${total}</span></div>`;
  const folhaInterna = (pg: number, corpo: string) => `<div class="folha">${cabecalho}<div class="corpo">${corpo}</div>${rodape(pg)}</div>`;
  const escala = (210 * mm) / 1240;

  doc.body.innerHTML = [
    `<div class="folha">${capa(escala)}</div>`,
    folhaInterna(2, indice),
    ...folhas.map((f, i) => folhaInterna(i + 3, f.join(''))),
    `<div class="folha">${verso(escala)}</div>`,
  ].join('');

  // As imagens embutidas decodificadas antes de a caixa de impressão medir.
  await Promise.race([
    Promise.all(Array.from(doc.images).map(img => img.decode().catch(() => undefined))),
    new Promise(ok => setTimeout(ok, 4000)),
  ]);
  return quadro;
}

/** Monta o relatório e abre a caixa de impressão, que salva o PDF. */
export async function exportarRelatorioDaVisao(p: PedidoDoRelatorio): Promise<void> {
  const quadro = await montarRelatorioDaVisao(p);
  const janela = quadro.contentWindow!;
  janela.focus();
  janela.print();
  setTimeout(() => quadro.remove(), 60_000);
}
