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

/** A voz da casa: o Kokoro, voz Alex em português, a mesma do bot do
 *  WhatsApp. Roda na VPS da Sheep (`servicos/voz`), sem chave e sem custo por
 *  caractere. Uma voz por apresentação, sempre a mesma: trocar de voz é gerar
 *  tudo de novo, e a chave muda junto. */
export const VOZ = {
  provedor: 'kokoro',
  id: 'pm_alex',
  modelo: 'kokoro-v1.0',
  idioma: 'pt-br',
} as const;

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
export const assinaturaDoTrecho = (texto: string) =>
  `${VOZ.provedor}|${VOZ.id}|${VOZ.modelo}|${textoParaVoz(texto)}`;

/** A chave é um SHA-256 em hexadecimal: 64 caracteres, e nada além. */
export const chaveValida = (v: unknown) => /^[0-9a-f]{64}$/.test(String(v ?? ''));

/** O endereço do áudio de um trecho. Público e guardado em cache para sempre:
 *  a chave sai do conteúdo, então o mesmo endereço nunca muda de áudio. */
export const enderecoDoAudio = (origem: string, chave: string) => `${origem}/api/admin-data?narracao=${chave}`;
