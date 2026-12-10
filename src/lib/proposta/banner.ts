// ─────────────────────────────────────────────────────────────────────────────
//  O banner do link da proposta: a imagem que o WhatsApp mostra quando o link
//  é colado numa conversa.
//
//  É desenhado aqui, num canvas, com a letra e a marca que o portal já tem
//  carregadas, e sobe pronto para o servidor (`banner_proposta`). Assim o
//  cartão sai com o nome do cliente sem o servidor precisar de um Chrome.
//
//  A paleta é a da apresentação narrada (`--s-dark`, `--s-lime`, `--s-grey2`
//  do motor), e não a do portal: o banner é peça do documento do cliente, e
//  tem de casar com a capa que ele vai abrir.
// ─────────────────────────────────────────────────────────────────────────────

const LARGURA = 1200;
const ALTURA = 630;
const MARGEM = 80;
const COR = { fundo: '#0D0D0C', lima: '#EAFB00', texto: '#F7F8F3', cinza: '#9A9B93', linha: '#2A2A27' };
const LETRA = 'Inter, "Helvetica Neue", Arial, sans-serif';

/** O rótulo de cima. É o título que a casa usa em toda proposta. */
export const ROTULO_DO_BANNER = 'Proposta Técnica e Comercial';

/** Muda quando o desenho muda: a tela redesenha o banner das propostas que
 *  já tinham um. */
const VERSAO_DO_DESENHO = 'v2';

/** O que define o banner: se nada disso mudou, o guardado continua valendo. */
export const assinaturaDoBanner = (cliente: string, subtitulo: string) =>
  `${VERSAO_DO_DESENHO}|${cliente.trim()}|${subtitulo.trim()}`;

function carregarImagem(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolver => {
    const img = new Image();
    img.onload = () => resolver(img);
    img.onerror = () => resolver(null);
    img.src = src;
  });
}

/** Quebra o texto em até `maxLinhas` linhas que caibam em `largura`. A última
 *  ganha reticências quando sobra texto. */
function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number, maxLinhas: number): string[] {
  const palavras = texto.split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    const tentativa = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(tentativa).width <= largura || !atual) { atual = tentativa; continue; }
    linhas.push(atual);
    atual = p;
  }
  if (atual) linhas.push(atual);
  if (linhas.length <= maxLinhas) return linhas;
  const corte = linhas.slice(0, maxLinhas);
  let ultima = corte[maxLinhas - 1];
  while (ultima && ctx.measureText(`${ultima}...`).width > largura) ultima = ultima.slice(0, -1).trimEnd();
  corte[maxLinhas - 1] = `${ultima}...`;
  return corte;
}

/**
 * O banner em JPEG, em base64 (sem o prefixo `data:`). O nome do cliente é o
 * destaque, em até duas linhas, com o tamanho da letra ajustado para caber; o
 * rótulo da casa fica acima, em lima, e o subtítulo da proposta embaixo.
 */
export async function desenharBanner(cliente: string, subtitulo: string): Promise<string | null> {
  const tela = document.createElement('canvas');
  tela.width = LARGURA;
  tela.height = ALTURA;
  const ctx = tela.getContext('2d');
  if (!ctx) return null;
  // A letra precisa estar carregada antes do desenho, senão o canvas usa a
  // reserva do sistema e o banner sai com outra cara.
  await Promise.all(['800 96px Inter', '700 24px Inter', '500 28px Inter']
    .map(f => document.fonts?.load(f).catch(() => null)));

  ctx.fillStyle = COR.fundo;
  ctx.fillRect(0, 0, LARGURA, ALTURA);
  // O brilho lima no canto, o mesmo da capa da apresentação.
  const brilho = ctx.createRadialGradient(LARGURA - 120, 60, 0, LARGURA - 120, 60, 560);
  brilho.addColorStop(0, 'rgba(234, 251, 0, 0.20)');
  brilho.addColorStop(1, 'rgba(234, 251, 0, 0)');
  ctx.fillStyle = brilho;
  ctx.fillRect(0, 0, LARGURA, ALTURA);

  // A marca em branco. O arquivo é preto sobre transparente: ela é desenhada
  // numa tela à parte e pintada de branco só onde há traço (`source-in`).
  // Não é `ctx.filter`: o Safari ignora o filtro, e a marca saía preta sobre
  // o fundo preto.
  const marca = await carregarImagem('/logo-lockup.png');
  if (marca) {
    const alt = 52;
    const larg = Math.round((marca.width / marca.height) * alt);
    const branca = document.createElement('canvas');
    // Em dobro, para o traço fino não borrar na redução.
    branca.width = larg * 2;
    branca.height = alt * 2;
    const b = branca.getContext('2d');
    if (b) {
      b.drawImage(marca, 0, 0, branca.width, branca.height);
      b.globalCompositeOperation = 'source-in';
      b.fillStyle = COR.texto;
      b.fillRect(0, 0, branca.width, branca.height);
      ctx.drawImage(branca, MARGEM, 62, larg, alt);
    }
  }

  const largura = LARGURA - MARGEM * 2;
  // O nome do cliente: começa grande e desce até caber em duas linhas.
  let tamanho = 104;
  let linhas: string[] = [];
  for (; tamanho >= 56; tamanho -= 4) {
    ctx.font = `800 ${tamanho}px ${LETRA}`;
    linhas = quebrar(ctx, cliente.trim() || 'Sheep Technology', largura, 2);
    if (linhas.every(l => ctx.measureText(l).width <= largura) && !linhas[linhas.length - 1].endsWith('...')) break;
  }
  const altLinha = Math.round(tamanho * 1.04);
  const blocoNome = linhas.length * altLinha;
  const topoRotulo = Math.round((ALTURA - blocoNome) / 2) - 24;

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COR.lima;
  ctx.font = `700 24px ${LETRA}`;
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '4px';
  ctx.fillText(ROTULO_DO_BANNER.toUpperCase(), MARGEM, topoRotulo);
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '-1px';

  ctx.fillStyle = COR.texto;
  ctx.font = `800 ${tamanho}px ${LETRA}`;
  linhas.forEach((l, i) => ctx.fillText(l, MARGEM, topoRotulo + 24 + altLinha * (i + 1) - Math.round(tamanho * 0.18)));
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';

  // O rodapé: o fio, o subtítulo e o endereço da casa.
  ctx.fillStyle = COR.linha;
  ctx.fillRect(MARGEM, ALTURA - 118, largura, 2);
  ctx.fillStyle = COR.cinza;
  ctx.font = `500 28px ${LETRA}`;
  const sub = quebrar(ctx, subtitulo.trim(), largura - 360, 1)[0] ?? '';
  ctx.fillText(sub, MARGEM, ALTURA - 66);
  ctx.font = `700 22px ${LETRA}`;
  ctx.textAlign = 'right';
  ctx.fillText('sheeptechnology.com.br', LARGURA - MARGEM, ALTURA - 68);
  ctx.textAlign = 'left';

  const url = tela.toDataURL('image/jpeg', 0.9);
  const base64 = url.slice(url.indexOf(',') + 1);
  return base64 || null;
}
