// ─────────────────────────────────────────────────────────────────────────────
//  O que falta para o cadastro de uma pessoa estar completo.
//
//  Três lugares respondem isso e precisam dizer a mesma coisa: a barra do
//  Perfil, o balão do menu e o servidor, que é quem conta para o balão. Por
//  isso a regra mora aqui, sem React e sem nada de navegador: o servidor
//  importa este arquivo.
//
//  Conta o que o documento de LGPD marca como obrigatório nos blocos que a
//  pessoa preenche. Presentes, contato de emergência e imagem ficam de fora de
//  propósito: são usos opcionais, e cobrar o que a pessoa tem o direito de
//  recusar tiraria o valor da autorização.
// ─────────────────────────────────────────────────────────────────────────────

/** Um passo da lista: um grupo de campos, ou um arquivo. */
interface Passo {
  id: IdDoPasso;
  titulo: string;
  campos?: readonly string[];
  arquivo?: 'ccmei' | 'comprovante';
}
export type IdDoPasso = 'empresa' | 'ccmei' | 'responsavel' | 'pagamento' | 'comprovante';

const PASSOS: readonly Passo[] = [
  { id: 'empresa', titulo: 'Dados da empresa', campos: [
    'cnpj', 'razao_social', 'tipo_empresa', 'regime_tributario',
    'cep', 'logradouro', 'numero', 'bairro', 'cidade', 'uf',
  ] },
  { id: 'ccmei', titulo: 'CCMEI ou contrato social', arquivo: 'ccmei' },
  { id: 'responsavel', titulo: 'Dados do responsável', campos: ['nome_completo', 'cpf', 'celular', 'residencial_diferente'] },
  { id: 'pagamento', titulo: 'Conta para pagamento', campos: ['banco', 'agencia', 'conta', 'tipo_conta', 'conta_confirmada'] },
  { id: 'comprovante', titulo: 'Comprovante bancário', arquivo: 'comprovante' },
];
/** O endereço residencial entra só quando é diferente do fiscal. */
const RESIDENCIAIS = ['res_cep', 'res_logradouro', 'res_numero', 'res_bairro', 'res_cidade', 'res_uf'];
/** O banco fora da lista vem com o nome e o número escritos por extenso. */
const OUTRO_BANCO = ['banco_outro', 'banco_outro_codigo'];

export interface PassoDoCadastro { id: IdDoPasso; titulo: string; faltam: number; total: number; arquivo: boolean }
export interface EstadoDoCadastro { passos: PassoDoCadastro[]; feitos: number; total: number; percentual: number; completo: boolean }

/**
 * O estado do cadastro, passo a passo.
 *
 * `temCampo` diz se o campo está preenchido e vale: na tela, o que está fora do
 * formato não conta; no servidor, o que está gravado já passou pela conferência.
 */
export function estadoDoCadastro(
  temCampo: (campo: string) => boolean, temArquivo: (tipo: string) => boolean,
  /** As respostas que pedem campos a mais. */
  quando: { residencialDiferente: boolean; outroBanco: boolean },
): EstadoDoCadastro {
  const passos = PASSOS.map(p => {
    const campos = [...(p.campos ?? []),
      ...(p.id === 'responsavel' && quando.residencialDiferente ? RESIDENCIAIS : []),
      ...(p.id === 'pagamento' && quando.outroBanco ? OUTRO_BANCO : [])];
    const total = p.arquivo ? 1 : campos.length;
    const feitos = p.arquivo ? Number(temArquivo(p.arquivo)) : campos.filter(temCampo).length;
    return { id: p.id, titulo: p.titulo, faltam: total - feitos, total, arquivo: !!p.arquivo };
  });
  const total = passos.reduce((n, p) => n + p.total, 0);
  const feitos = total - passos.reduce((n, p) => n + p.faltam, 0);
  // Para baixo: 99,6% não é 100%, e "100%" com algo faltando seria mentira.
  return { passos, feitos, total, percentual: Math.floor((feitos / total) * 100), completo: feitos === total };
}
