// ─────────────────────────────────────────────────────────────────────────────
//  Monta a apresentação narrada: os slides dentro do motor.
//
//  O motor (`public/propostas/apresentacao/motor.html`) é o template do kit
//  `sheep-presentations` sem os slides: estilos, palco, controles, narração,
//  sons, música, transições, camada de hover e celular. Os recursos pesados
//  (logos da Sheep, sons e música, ~2,4 MB) moram num arquivo à parte, que o
//  navegador guarda em cache e só quem abre uma apresentação baixa.
//
//  O resultado é um arquivo só, como o que a skill publica: abre igual no
//  portal, no link do cliente e no hub.
// ─────────────────────────────────────────────────────────────────────────────
import type { DadosProposta } from '../tipos.js';
import { ICONES } from './icones.js';
import { esc, semMarca, slidesDaApresentacao } from './slides.js';

/** O motor e os recursos, como vêm de `public/`. */
export interface BaseDaApresentacao {
  motor: string;
  recursos: Record<'SHEEP_K' | 'SHEEP_W' | 'KEYWAV' | 'UIWAV' | 'MUSWAV', string>;
}

/** Um trecho de narração gravado: o mp3 em `data:` e a duração em segundos. */
export type Narracao = Record<string, [string, number]>;

let lida: Promise<BaseDaApresentacao | null> | null = null;

/** O motor e os recursos, lidos uma vez por aba. Falhou: a próxima chamada
 *  tenta de novo, em vez de herdar o erro. */
export function lerBaseDaApresentacao(): Promise<BaseDaApresentacao | null> {
  if (!lida) {
    lida = Promise.all([
      fetch('/propostas/apresentacao/motor.html').then(r => (r.ok ? r.text() : null)),
      fetch('/propostas/apresentacao/recursos.json').then(r => (r.ok ? r.json() : null)),
    ])
      .then(([motor, recursos]) => (motor && recursos ? { motor, recursos } : null))
      .catch(() => null)
      .then(b => { if (!b) lida = null; return b; });
  }
  return lida;
}

/** O roteiro da narração, na ordem dos slides: o que o operador escreveu, e,
 *  onde ele não escreveu, o texto padrão que sai da própria tela. */
export function roteiroDaApresentacao(d: DadosProposta): [string, string][] {
  const escrito = d.apresentacao?.narracao ?? {};
  return slidesDaApresentacao(d).flatMap(s => s.trechos)
    .map(([k, padrao]) => [k, (escrito[k] ?? '').trim() || padrao] as [string, string]);
}

/** As cores do cliente para as telas: a principal, uma mais escura para texto,
 *  uma quase preta para fundos e duas quase brancas para cartões. */
function paleta(cor: string | undefined): Record<string, string> {
  const hex = /^#?([0-9a-f]{6})$/i.exec((cor ?? '').trim())?.[1] ?? '3A9D9A';
  const rgb = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  const mistura = (alvo: number, peso: number) => `#${rgb
    .map(c => Math.round(c + (alvo - c) * peso).toString(16).padStart(2, '0')).join('')}`;
  return {
    __COR__: `#${hex}`,
    __COR_D__: mistura(0, 0.25),
    __COR_K__: mistura(0, 0.8),
    __COR_M__: mistura(255, 0.86),
    __COR_M2__: mistura(255, 0.93),
  };
}

/** JSON que vai dentro de `<script>`: um `</script>` no meio do texto fecharia
 *  o bloco antes da hora. */
const jsonNoScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/** Troca todas as ocorrências, sem os `$` do `replace` interpretarem nada. */
const trocar = (texto: string, de: string, para: string) => texto.split(de).join(para);

/** O que o PDF não usa: sem som, a apresentação cabe no limite do corpo de uma
 *  função da Vercel (4,5 MB), e a música sozinha passa de 2 MB. */
const SEM_SOM = {
  KEYWAV: 'const KEYWAV=[];let KEYBUF=[];',
  UIWAV: 'const UIWAV={};const UIBUF={};',
  MUSWAV: "const MUSWAV='data:audio/mpeg;base64,';",
};

/**
 * A apresentação inteira, em HTML. Sem narração gravada, o modo apresentação
 * anda no tempo que a fala levaria.
 *
 * Para o PDF (`leve`), sai sem som e sem os contadores animados: o PDF é
 * tirado logo depois de a página carregar, e um contador no meio da subida
 * ficaria impresso com o número errado.
 */
export function montarApresentacao(base: BaseDaApresentacao, d: DadosProposta, narr: Narracao = {},
  { leve = false } = {}): string {
  const slides = slidesDaApresentacao(d);
  const roteiro = Object.fromEntries(roteiroDaApresentacao(d));
  const gravada = leve ? {} : Object.fromEntries(Object.entries(narr).filter(([k]) => k in roteiro));
  const sons = leve ? SEM_SOM : base.recursos;

  let corpo = slides.map(s => s.html).join('\n\n  ');
  if (leve) corpo = corpo.replace(/ data-count="[^"]*"/g, '');
  let html = trocar(base.motor, '<!--SLIDES-->', corpo);
  html = trocar(html, '__SHEEP_K__', base.recursos.SHEEP_K);
  html = trocar(html, '__SHEEP_W__', base.recursos.SHEEP_W);
  const titulo = `Proposta ${d.cliente} · ${semMarca(d.subtitulo)} · Sheep Technology`;
  html = trocar(html, '__TITULO__', esc(titulo));
  for (const [k, v] of Object.entries(paleta(d.apresentacao?.cor))) html = trocar(html, k, v);
  html = trocar(html, '__ICONS_JSON__', jsonNoScript(ICONES));
  html = trocar(html, '__NARR_TEXT__', jsonNoScript(roteiro));
  html = trocar(html, '__NARR__', jsonNoScript(gravada));
  html = trocar(html, '__KEYWAV__', sons.KEYWAV);
  html = trocar(html, '__UIWAV__', sons.UIWAV);
  html = trocar(html, '__MUSWAV__', sons.MUSWAV);
  return html;
}

/** Travessão longo e médio, pelo código de cada um: o caractere escrito aqui
 *  seria o que a própria regra da casa proíbe. */
const TRAVESSOES = new RegExp(`[${String.fromCharCode(0x2014, 0x2013)}]`);

/** A conferência da apresentação, no mesmo formato da do deck antigo, para a
 *  tela tratar as duas igual: problema segura a geração, aviso só avisa. */
export function conferirApresentacao(html: string): { problemas: string[]; avisos: string[]; slides: number } {
  const problemas: string[] = [];
  const avisos: string[] = [];
  const visivel = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/data:[^"')]+/g, '');
  const sobra = visivel.match(/__[A-Z][A-Z0-9_]*__/g);
  if (sobra) problemas.push(`marcadores não preenchidos: ${[...new Set(sobra)].join(', ')}`);
  if (TRAVESSOES.test(visivel)) problemas.push('há travessão no texto da apresentação');
  if (/R\$ A definir|>A definir</.test(visivel)) avisos.push('o investimento ainda está "A definir"');
  const slides = (visivel.match(/<section class="slide/g) ?? []).length;
  return { problemas, avisos, slides };
}
