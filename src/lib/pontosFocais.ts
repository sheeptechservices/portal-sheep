// ─────────────────────────────────────────────────────────────────────────────
//  Os pontos focais de uma entrega: quem responde por ela do lado do cliente.
//
//  São nomes, e não usuários do portal: o ponto focal quase nunca tem acesso
//  aqui, e exigir cadastro faria o campo ficar vazio. A regra de como a lista é
//  limpa mora fora da tela e do servidor porque os dois precisam da mesma: a
//  tela monta o chip, o servidor grava, e o conector entra pelo servidor.
//
//  Sem React e sem nada de navegador: o servidor importa este arquivo.
// ─────────────────────────────────────────────────────────────────────────────

import { mascaraTelefone, telefoneValido } from './mascaras.js';

export const MAX_PONTOS_FOCAIS = 10;
const MAX_NOME = 80;

/** O nome como se compara: "Natália Coutinho" e "natalia coutinho" são a mesma
 *  pessoa escrita duas vezes. */
export const chaveDoNome = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/\s+/g, ' ').trim().toLowerCase();

/** Os nomes sem espaço sobrando, sem vazio e sem repetido, com a primeira
 *  grafia valendo. */
export function nomesDistintos(v: unknown): string[] {
  const vistos = new Set<string>();
  const nomes: string[] = [];
  for (const bruto of Array.isArray(v) ? v : []) {
    if (typeof bruto !== 'string') continue;
    const nome = bruto.replace(/\s+/g, ' ').trim().slice(0, MAX_NOME).trim();
    const chave = chaveDoNome(nome);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    nomes.push(nome);
  }
  return nomes;
}

/** A lista de uma entrega, pronta para gravar: os nomes distintos, até o teto. */
export const limparPontosFocais = (v: unknown) => nomesDistintos(v).slice(0, MAX_PONTOS_FOCAIS);

/** Lê a coluna, que guarda a lista em JSON. Vazia ou torta é ninguém. */
export function lerPontosFocais(v: unknown): string[] {
  try { return limparPontosFocais(JSON.parse(String(v ?? '[]'))); } catch { return []; }
}

// ── O contato de cada ponto focal ───────────────────────────────────────────
//  Mora no projeto, e não na entrega: a mesma pessoa responde por várias
//  entregas, e o WhatsApp dela escrito em cada uma ficaria velho em todas menos
//  na última que alguém editou. A chave é o nome comparável (`chaveDoNome`),
//  que é como a entrega já se refere a ela.

export interface ContatoFocal {
  nome: string;
  whatsapp: string | null;
  email: string | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const digitosDe = (v: string) => v.replace(/\D/g, '');

/** O número como ele fica guardado: o daqui na máscara da casa, o de fora com
 *  o + e o DDI. Nulo quando vazio; `false` quando não é telefone. */
function whatsappLimpo(v: unknown): string | null | false {
  const t = String(v ?? '').trim();
  if (!t) return null;
  let d = digitosDe(t);
  if (/^55\d{10,11}$/.test(d) && !t.startsWith('(')) d = d.slice(2);
  if (telefoneValido(d)) return mascaraTelefone(d);
  if (t.startsWith('+') && d.length >= 11 && d.length <= 15) return `+${d}`;
  return false;
}

/** O contato pronto para gravar, ou o motivo de não estar. */
export function limparContatoFocal(v: unknown): { ok: true; contato: ContatoFocal } | { ok: false; erro: string } {
  const o = (v ?? {}) as Record<string, unknown>;
  const [nome] = nomesDistintos([o.nome]);
  if (!nome) return { ok: false, erro: 'Contato sem nome.' };
  const whatsapp = whatsappLimpo(o.whatsapp);
  if (whatsapp === false) return { ok: false, erro: `O WhatsApp de ${nome} não parece um telefone.` };
  const email = String(o.email ?? '').trim().toLowerCase().slice(0, 160) || null;
  if (email && !EMAIL.test(email)) return { ok: false, erro: `O e-mail de ${nome} não parece um e-mail.` };
  return { ok: true, contato: { nome, whatsapp, email } };
}

/** O endereço que abre a conversa no WhatsApp. */
export function linkDoWhatsapp(numero: string): string {
  const d = digitosDe(numero);
  return `https://wa.me/${numero.trim().startsWith('+') ? d : `55${d}`}`;
}
