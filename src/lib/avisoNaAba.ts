// ─────────────────────────────────────────────────────────────────────────────
//  O ícone da aba do navegador, desenhado na hora quando precisa mudar.
//
//  Duas coisas mexem nele, e podem estar juntas:
//  - a notificação por ler: a bolinha vermelha no canto. O balão do menu só
//    serve a quem já está olhando o portal; quem está em outra aba vê daqui só
//    o ícone. Sem número de propósito: ela diz que há novidade, e quantas são
//    o menu conta;
//  - a data festiva (src/lib/festas.ts): o limão do carneiro e dos feixes vira
//    a cor da data, e o enfeite que pousa no carneiro da logo pousa também no
//    do ícone.
//
//  Sem nenhuma das duas, ficam os ícones de sempre, os do `index.html`.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react';
import { CORES_DAS_ONDAS, type Festa } from './festas';
import { DESENHO_DA_LOGO } from './desenhosDaFesta';

/** A base do desenho: o PNG maior, que encolhe melhor que o de 32. */
const ICONE = '/icon-192.png';
const BASE = 192;
const LADO = 64;
/** O navegador mostra o ícone com 16 pixels: este raio dá uma bolinha de 6. */
const RAIO = 12;
/** O fio vazio em volta, que a separa do desenho. */
const FOLGA = 4;
/**
 * Onde o carneiro da logo cai no ícone: o mesmo desenho, 1,5 vez maior e
 * deslocado. Medido pelos pontos que os dois têm em comum - o centro do chifre
 * (30, 27 na logo; 65, 65 no ícone) e as duas bolinhas da cauda.
 */
const ENCAIXE = 'translate(20 24.5) scale(1.5)';

const carregar = (src: string) => new Promise<HTMLImageElement>((certo, errado) => {
  const img = new Image();
  // `onload`, e não `decode()`: este espera o próximo quadro da página, que
  // não vem com a aba escondida.
  img.onload = () => certo(img);
  img.onerror = errado;
  img.src = src;
});

const hex = (rgb: [number, number, number]) => `#${rgb.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

/** O limão do ícone na cor da data. Pinta pela quantidade de limão de cada
 *  pixel, e não por um recorte: o carneiro e os feixes têm bordas suaves, e o
 *  degradê delas continua degradê na cor nova. */
function tingir(c: CanvasRenderingContext2D, festa: Festa) {
  const [r1, g1, b1] = CORES_DAS_ONDAS[festa][0].map(v => v * 255);
  const quadro = c.getImageData(0, 0, BASE, BASE);
  const d = quadro.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const lima = Math.max(0, Math.min(r, g) - b) / 255;
    if (lima < .03) continue;
    const luz = Math.max(r, g) / 255, peso = Math.min(1, lima * 1.7);
    d[i] = r + (r1 * luz - r) * peso;
    d[i + 1] = g + (g1 * luz - g) * peso;
    d[i + 2] = b + (b1 * luz - b) * peso;
  }
  c.putImageData(quadro, 0, 0);
}

async function enfeitar(c: CanvasRenderingContext2D, festa: Festa) {
  const cor = hex(CORES_DAS_ONDAS[festa][0]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BASE} ${BASE}" width="${BASE}" height="${BASE}" color="${cor}">`
    + '<style>.claro{stroke:#F2F0EA}</style>'
    + `<g transform="${ENCAIXE}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">`
    + `${DESENHO_DA_LOGO[festa]}</g></svg>`;
  c.drawImage(await carregar(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), 0, 0, BASE, BASE);
}

const desenhos = new Map<string, Promise<string>>();

/** O ícone de um estado. Cada combinação é desenhada uma vez. */
function desenho(festa: Festa | null, aviso: boolean): Promise<string> {
  const chave = `${festa ?? ''}|${aviso}`;
  let pronto = desenhos.get(chave);
  if (pronto) return pronto;
  pronto = (async () => {
    const img = await carregar(ICONE);
    const grande = document.createElement('canvas');
    grande.width = BASE;
    grande.height = BASE;
    const g = grande.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('ícone da aba');
    g.drawImage(img, 0, 0, BASE, BASE);
    if (festa) {
      tingir(g, festa);
      // O enfeite é um SVG desenhado por cima. Um navegador que recuse ler a
      // tela depois disso fica só com a cor, e não sem ícone.
      try { await enfeitar(g, festa); grande.toDataURL(); } catch {
        g.clearRect(0, 0, BASE, BASE);
        g.drawImage(img, 0, 0, BASE, BASE);
        tingir(g, festa);
      }
    }
    const tela = document.createElement('canvas');
    tela.width = LADO;
    tela.height = LADO;
    const c = tela.getContext('2d');
    if (!c) throw new Error('ícone da aba');
    c.drawImage(grande, 0, 0, LADO, LADO);
    if (aviso) {
      const bola = (raio: number) => {
        c.beginPath();
        c.arc(LADO - RAIO, RAIO, raio, 0, Math.PI * 2);
        c.fill();
      };
      // O fio é recortado, e não pintado: a barra de abas tem a cor do tema de
      // cada um. O vermelho é o do balão do menu, lido do token.
      c.globalCompositeOperation = 'destination-out';
      bola(RAIO + FOLGA);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--red').trim();
      bola(RAIO);
    }
    return tela.toDataURL('image/png');
  })();
  desenhos.set(chave, pronto);
  // A falha não fica guardada: a próxima mudança tenta de novo.
  pronto.catch(() => desenhos.delete(chave));
  return pronto;
}

// ── Quem está no ícone agora ────────────────────────────────────────────────

const estado: { festa: Festa | null; aviso: boolean } = { festa: null, aviso: false };
let originais: HTMLLinkElement[] | null = null;
let link: HTMLLinkElement | null = null;
let vez = 0;

/** Troca o ícone pelo do estado atual, ou devolve os de sempre. A vez descarta
 *  um desenho que chegue depois de o estado já ter mudado de novo. */
function atualizar() {
  const minha = ++vez;
  if (!estado.festa && !estado.aviso) {
    if (link) { link.remove(); link = null; }
    if (originais) { document.head.append(...originais); originais = null; }
    return;
  }
  desenho(estado.festa, estado.aviso).then(href => {
    if (minha !== vez) return;
    // Os ícones da página saem enquanto o desenhado está de pé: com todos à
    // mostra, quem escolhe qual usar é o navegador.
    if (!originais) {
      originais = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
      for (const o of originais) o.remove();
    }
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      document.head.append(link);
    }
    link.href = href;
  }).catch(() => { /* fica o ícone que estava */ });
}

/** A bolinha enquanto houver aviso por ler. */
export function useAvisoNaAba(temAviso: boolean) {
  useEffect(() => {
    estado.aviso = temAviso;
    atualizar();
    return () => { estado.aviso = false; atualizar(); };
  }, [temAviso]);
}

/** A cor e o enfeite da data festiva, enquanto ela vale. */
export function useFestaNaAba(festa: Festa | null) {
  useEffect(() => {
    estado.festa = festa;
    atualizar();
    return () => { estado.festa = null; atualizar(); };
  }, [festa]);
}
