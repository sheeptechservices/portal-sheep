// ─────────────────────────────────────────────────────────────────────────────
//  Onde uma lista de dropdown deve nascer.
//
//  Fora das telas porque três delas usam: Projetos, o formulário de tarefa e o
//  que mais vier. Importá-la de uma página fecharia um ciclo de módulos.
// ─────────────────────────────────────────────────────────────────────────────

/** Onde a lista de um dropdown deve nascer. Ela vive num portal no `body`, e
 *  portal não é cortado por `overflow` - mas nada impede que passe da borda da
 *  janela. Na vertical: sem espaço embaixo e com espaço em cima, abre para
 *  cima. Na horizontal: gatilho estreito e encostado na direita empurraria a
 *  lista para fora, então o canto é preso dentro da janela. */
/** Onde uma caixa de tamanho conhecido deve nascer, ancorada num gatilho.
 *
 *  A `ancorar` acima serve a lista, cuja altura sai da conta de itens. Esta
 *  serve ao que tem tamanho proprio - a paleta de cores, que e uma grade fixa.
 *  A regra e a mesma nos dois: sem espaco embaixo e com espaco em cima, abre
 *  para cima; e o canto fica preso dentro da janela nos dois eixos. */
export function ancorarCaixa(el: HTMLElement, largura: number, altura: number) {
  const r = el.getBoundingClientRect();
  const MARGEM = 8;
  const VAO = 6;
  const cabeAbaixo = window.innerHeight - r.bottom - MARGEM >= altura + VAO;
  // Nao cabendo em lugar nenhum - janela baixa, caixa alta -, ela desce mesmo
  // assim e o topo e preso na margem: melhor cortada embaixo, onde o proprio
  // `max-height` do CSS a faz rolar, do que colada no topo cobrindo o gatilho.
  const top = cabeAbaixo || r.top < altura + VAO
    ? Math.min(r.bottom + VAO, window.innerHeight - MARGEM - altura)
    : r.top - altura - VAO;
  return {
    top: Math.max(MARGEM, top),
    left: Math.max(MARGEM, Math.min(r.left - VAO, window.innerWidth - largura - MARGEM)),
  };
}

/** Onde a lista nasce: `top` quando ela desce do gatilho, `bottom` quando ela
 *  sobe. Quem desenha a lista passa os dois (`top`, `bottom`, `left`, `width`):
 *  o que não vale vem como `auto`. */
export interface PosicaoDaLista {
  top: number | 'auto';
  bottom: number | 'auto';
  left: number;
  width: number;
}

/** A posição de partida, com a lista fechada. */
export const LISTA_FECHADA: PosicaoDaLista = { top: 0, bottom: 'auto', left: 0, width: 0 };

export function ancorar(el: HTMLElement, itens: number, larguraMin = 150): PosicaoDaLista {
  const r = el.getBoundingClientRect();
  const MARGEM = 8;
  // A altura é uma estimativa, pela conta de itens: serve para decidir o
  // lado, e não para posicionar. Abrindo para cima, a lista fica presa ao
  // gatilho pela borda de baixo (`bottom`): a busca que filtra, ou a opção
  // de duas linhas, muda a altura dela sem abrir um vão até o campo.
  const altura = Math.min(MARGEM + itens * 36, 320);
  const cabeAbaixo = window.innerHeight - r.bottom - MARGEM >= altura;
  // Largura fixa, e não mínima: com `minWidth` a caixa cresce com o conteúdo
  // (um email longo, por exemplo) e passa do tamanho que este cálculo reservou,
  // furando o limite abaixo. Quem usa isto precisa cortar o texto com
  // reticências.
  const width = Math.min(Math.max(r.width, larguraMin), window.innerWidth - 2 * MARGEM);
  const desce = cabeAbaixo || r.top < altura;
  return {
    top: desce ? r.bottom + 4 : 'auto',
    bottom: desce ? 'auto' : window.innerHeight - r.top + 4,
    left: Math.max(MARGEM, Math.min(r.left, window.innerWidth - width - MARGEM)),
    width,
  };
}

/** A caixa ao lado do gatilho, a direita dele: e como abrem as gavetas que
 *  nascem no menu lateral (o inbox). Alinha o topo com o gatilho e
 *  sobe o necessario para caber inteira na janela. */
export function ancorarAoLado(el: HTMLElement, largura: number, altura: number) {
  const r = el.getBoundingClientRect();
  const MARGEM = 8;
  const VAO = 12;
  return {
    top: Math.max(MARGEM, Math.min(r.top - 8, window.innerHeight - altura - MARGEM)),
    left: Math.max(MARGEM, Math.min(r.right + VAO, window.innerWidth - largura - MARGEM)),
  };
}
