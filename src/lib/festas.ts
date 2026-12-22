// ─────────────────────────────────────────────────────────────────────────────
//  As datas festivas do portal.
//
//  Em cada uma o portal muda de roupa: a cor principal, as ondas do fundo, um
//  enfeite que pousa no carneiro da logo, uma ilustração de traço fino no canto
//  da tela e a comemoração de tarefa concluída. Fora delas, nada disso existe.
//
//  As datas entram e saem sozinhas pelo calendário. Quem preferir o portal de
//  sempre desliga pelo recado da data, e a escolha fica guardada no navegador.
//  `?festa=natal` (ou outra) na barra de endereço força uma data, para ver como
//  ela fica fora do período; `?festa=nenhuma` desliga só naquela aba.
// ─────────────────────────────────────────────────────────────────────────────

export type Festa = 'natal' | 'anonovo' | 'pascoa' | 'junina' | 'programador';
export const FESTAS: Festa[] = ['natal', 'anonovo', 'pascoa', 'junina', 'programador'];

/** O domingo de Páscoa do ano, pelo cálculo gregoriano anônimo (Meeus). */
export function pascoaDe(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

const soData = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const diaDoAno = (d: Date) => Math.round((soData(d).getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / 86400_000) + 1;

/** A data festiva de um dia, ou nula. */
export function festaDoDia(hoje = new Date()): Festa | null {
  const m = hoje.getMonth() + 1, d = hoje.getDate();
  if (m === 12 && d <= 25) return 'natal';
  if ((m === 12 && d >= 26) || (m === 1 && d === 1)) return 'anonovo';
  if (m === 6) return 'junina';
  // O Dia do Programador é o 256º do ano: 13 de setembro, ou 12 no bissexto.
  if (diaDoAno(hoje) === 256) return 'programador';
  // Da quinta-feira santa ao domingo de Páscoa.
  const pascoa = pascoaDe(hoje.getFullYear()).getTime(), dia = soData(hoje).getTime();
  if (dia >= pascoa - 3 * 86400_000 && dia <= pascoa) return 'pascoa';
  return null;
}

const CHAVE = 'sheep_festa_desligada';

/** A data desligada por quem usa: guarda qual, e não um "nunca mais", para a
 *  próxima data voltar ligada. */
export function festaDesligada(f: Festa): boolean {
  try { return localStorage.getItem(CHAVE) === `${f}:${new Date().getFullYear()}`; } catch { return false; }
}
export function desligarFesta(f: Festa) {
  try { localStorage.setItem(CHAVE, `${f}:${new Date().getFullYear()}`); } catch { /* sem armazenamento */ }
}
export function religarFesta() {
  try { localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
}

/** A data que vale agora, já com a escolha de quem usa e o forçado da URL. */
export function festaAtual(): Festa | null {
  const pedida = new URLSearchParams(window.location.search).get('festa');
  if (pedida === 'nenhuma') return null;
  if (pedida && (FESTAS as string[]).includes(pedida)) return pedida as Festa;
  const f = festaDoDia();
  return f && !festaDesligada(f) ? f : null;
}

/** As duas cores de cada data, em RGB de 0 a 1, para as ondas do fundo. As
 *  mesmas do CSS (`--festa-1` e `--festa-2`): o shader não lê variável. */
export const CORES_DAS_ONDAS: Record<Festa, [[number, number, number], [number, number, number]]> = {
  natal: [[0.84, 0.16, 0.22], [0.12, 0.54, 0.24]],
  anonovo: [[0.91, 0.71, 0.30], [0.79, 0.83, 0.87]],
  pascoa: [[0.72, 0.61, 1.00], [0.95, 0.65, 0.74]],
  junina: [[0.95, 0.55, 0.16], [0.78, 0.22, 0.18]],
  programador: [[0.17, 0.84, 0.48], [0.06, 0.56, 0.33]],
};

/** O nome e o recado de cada data, no pé do menu. */
export const RECADO: Record<Festa, { nome: string; titulo: string; texto: string }> = {
  natal: { nome: 'Natal', titulo: 'Boas festas', texto: 'Um ótimo Natal para você e para os seus.' },
  anonovo: { nome: 'Ano Novo', titulo: 'Feliz ano novo', texto: 'O seu ano no portal, em números.' },
  pascoa: { nome: 'Páscoa', titulo: 'Feliz Páscoa', texto: 'Uma boa Páscoa para você e para os seus.' },
  junina: { nome: 'Festa Junina', titulo: 'Arraiá da Sheep', texto: 'Bom São João, time.' },
  programador: { nome: 'Dia do Programador', titulo: 'Dia do Programador', texto: 'Dia 256 do ano. Obrigado, time.' },
};

/** Tarefa concluída agora mesmo, avisada por quem ouviu a resposta do
 *  servidor. A comemoração escuta isto, venha a conclusão de onde vier. */
export const TAREFA_CONCLUIDA = 'sheep:tarefa-concluida';
