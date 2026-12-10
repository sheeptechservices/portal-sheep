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
import { ORDEM_DAS_VOZES, assinaturaDoTrecho, enderecoDoAudio, vozDosTrechos, type NomeDaVoz } from './voz';

/** A chave de um trecho numa voz, no navegador. A mesma conta do servidor. */
export async function chaveDoTrecho(texto: string, voz: NomeDaVoz = 'cartesia'): Promise<string> {
  const bytes = new TextEncoder().encode(assinaturaDoTrecho(texto, voz));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Os trechos da proposta, cada um com a chave dele em cada voz. `chave` é a
 *  da voz principal. */
export async function trechosComChave(d: DadosProposta)
  : Promise<{ trecho: string; texto: string; chave: string; chaves: Record<NomeDaVoz, string> }[]> {
  const roteiro = roteiroDaApresentacao(d);
  return Promise.all(roteiro.map(async ([trecho, texto]) => {
    const pares = await Promise.all(ORDEM_DAS_VOZES.map(async v => [v, await chaveDoTrecho(texto, v)] as const));
    const chaves = Object.fromEntries(pares) as Record<NomeDaVoz, string>;
    return { trecho, texto, chave: chaves[ORDEM_DAS_VOZES[0]], chaves };
  }));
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
  const gravadas = await duracoes([...new Set(trechos.flatMap(t => Object.values(t.chaves)))]);
  const vozes = vozDosTrechos(trechos, gravadas);
  return Object.fromEntries(trechos.flatMap((t, i) => {
    const v = vozes[i];
    if (!v) return [];
    const chave = t.chaves[v];
    return [[t.trecho, [enderecoDoAudio(window.location.origin, chave), gravadas[chave]]]];
  }));
}
