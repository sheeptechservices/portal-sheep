// ─────────────────────────────────────────────────────────────────────────────
//  A narração de uma apresentação, do lado da tela.
//
//  Os trechos são pedidos pela chave do próprio texto (`voz.ts`): a tela
//  calcula a mesma chave que o servidor gravou, pergunta quais já existem e
//  monta o mapa que o motor toca. O que ainda não tem voz anda no tempo que a
//  fala levaria, como no deck sem narração.
// ─────────────────────────────────────────────────────────────────────────────
import type { DadosProposta } from '../tipos';
import { roteiroDaApresentacao, type Narracao } from './montar';
import { assinaturaDoTrecho, enderecoDoAudio } from './voz';

/** A chave de um trecho, no navegador. A mesma conta do servidor. */
export async function chaveDoTrecho(texto: string): Promise<string> {
  const bytes = new TextEncoder().encode(assinaturaDoTrecho(texto));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Os trechos da proposta, cada um com a chave dele. */
export async function trechosComChave(d: DadosProposta): Promise<{ trecho: string; texto: string; chave: string }[]> {
  const roteiro = roteiroDaApresentacao(d);
  const chaves = await Promise.all(roteiro.map(([, texto]) => chaveDoTrecho(texto)));
  return roteiro.map(([trecho, texto], i) => ({ trecho, texto, chave: chaves[i] }));
}

/** As durações dos trechos já gravados. Público: o link do cliente pergunta
 *  o mesmo que o portal. Sem resposta, a apresentação segue sem voz. */
export async function duracoes(chaves: string[]): Promise<Record<string, number>> {
  if (!chaves.length) return {};
  try {
    const r = await fetch('/api/admin-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'narracao-duracoes', chaves }),
    });
    const d = await r.json().catch(() => null);
    return r.ok && d?.duracoes ? d.duracoes : {};
  } catch {
    return {};
  }
}

/** A narração gravada da proposta, no formato que o motor toca. */
export async function narracaoDaProposta(d: DadosProposta): Promise<Narracao> {
  const trechos = await trechosComChave(d);
  const gravadas = await duracoes([...new Set(trechos.map(t => t.chave))]);
  return Object.fromEntries(trechos
    .filter(t => gravadas[t.chave])
    .map(t => [t.trecho, [enderecoDoAudio(window.location.origin, t.chave), gravadas[t.chave]]]));
}
