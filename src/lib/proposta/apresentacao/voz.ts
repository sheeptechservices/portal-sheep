// ─────────────────────────────────────────────────────────────────────────────
//  A voz da apresentação narrada: qual voz, e o que vai para ela.
//
//  Mora fora das telas e do servidor porque os dois precisam da mesma conta: o
//  servidor grava cada trecho pela chave dele, e a tela pede o trecho pela
//  mesma chave. A chave sai do próprio texto (com a voz e o modelo), então um
//  trecho que não mudou nunca é gerado de novo, e um que mudou ganha áudio
//  novo sem apagar o de outra proposta que ainda o usa.
//
//  Sem React e sem nada de navegador: o servidor importa este arquivo.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * As vozes da narração. A principal é a Cartesia, voz João no Sonic 3.5, a
 * mesma da skill de apresentações: voz neural paga, em 44,1 kHz. A reserva é o
 * Kokoro, voz Alex, que roda na VPS da Sheep (`servicos/voz`) sem chave e sem
 * custo: entra quando a Cartesia não responde ou não tem chave no cofre.
 *
 * A assinatura do Kokoro não mudou ao virar reserva: os áudios dele que já
 * estavam gravados continuam valendo.
 */
export const VOZES = {
  cartesia: { provedor: 'cartesia', id: 'c8750946-6b70-4dbf-b760-8cc554e98a0c', modelo: 'sonic-3.5', idioma: 'pt' },
  kokoro: { provedor: 'kokoro', id: 'pm_alex', modelo: 'kokoro-v1.0', idioma: 'pt-br' },
} as const;

export type NomeDaVoz = keyof typeof VOZES;

/** A ordem de preferência: a primeira que tiver a apresentação inteira toca. */
export const ORDEM_DAS_VOZES: NomeDaVoz[] = ['cartesia', 'kokoro'];

/** O texto como a voz o recebe: sem as marcas do campo rico (negrito,
 *  itálico, sublinhado, lista), numa linha só. */
export function textoParaVoz(texto: string): string {
  return texto
    .replace(/\*\*|__|\*/g, '')
    .replace(/^\s*- (\[[ x]\] )?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** O que entra no hash da chave de um trecho. */
export const assinaturaDoTrecho = (texto: string, voz: NomeDaVoz = 'cartesia') =>
  `${VOZES[voz].provedor}|${VOZES[voz].id}|${VOZES[voz].modelo}|${textoParaVoz(texto)}`;

/**
 * Qual áudio cada trecho toca, numa apresentação só com uma voz.
 *
 * Duas vozes na mesma apresentação soam como duas pessoas falando, então a
 * regra é: a primeira voz da ordem que tiver todos os trechos gravados toca a
 * apresentação inteira. Só quando nenhuma está completa (a geração parou no
 * meio) cada trecho toca o que tiver, na ordem de preferência. A próxima
 * gravação completa o que faltou.
 */
export function vozDosTrechos<T extends { chaves: Record<NomeDaVoz, string> }>(
  trechos: T[], gravadas: Record<string, number>,
): (NomeDaVoz | null)[] {
  const completa = ORDEM_DAS_VOZES.find(v => trechos.length > 0 && trechos.every(t => gravadas[t.chaves[v]]));
  if (completa) return trechos.map(() => completa);
  return trechos.map(t => ORDEM_DAS_VOZES.find(v => gravadas[t.chaves[v]]) ?? null);
}

/** A chave é um SHA-256 em hexadecimal: 64 caracteres, e nada além. */
export const chaveValida = (v: unknown) => /^[0-9a-f]{64}$/.test(String(v ?? ''));

/** O endereço do áudio de um trecho. Público e guardado em cache para sempre:
 *  a chave sai do conteúdo, então o mesmo endereço nunca muda de áudio. */
export const enderecoDoAudio = (origem: string, chave: string) => `${origem}/api/admin-data?narracao=${chave}`;
