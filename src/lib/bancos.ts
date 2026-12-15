// ─────────────────────────────────────────────────────────────────────────────
//  Os bancos do campo de pagamento do cadastro.
//
//  A lista é a do Banco Central, inteira (`bancosDoBancoCentral.ts`, refeita por
//  `npm run bancos`). Aqui fica só o que a fonte não tem: o nome pelo qual cada
//  banco é conhecido. Ninguém procura "Nu Pagamentos S.A. - Instituição de
//  Pagamento", procura Nubank - e quem tem nome conhecido vem primeiro.
// ─────────────────────────────────────────────────────────────────────────────
import { BANCOS_DO_BANCO_CENTRAL } from './bancosDoBancoCentral.js';

const CONHECIDOS: Record<string, string> = {
  '001': 'Banco do Brasil', '003': 'Banco da Amazônia', '004': 'Banco do Nordeste', '021': 'Banestes',
  '023': 'Conta Simples', '033': 'Santander', '037': 'Banpará', '041': 'Banrisul', '047': 'Banese',
  '069': 'Crefisa', '070': 'BRB', '077': 'Inter', '079': 'PicPay Bank', '082': 'Topázio', '084': 'Sisprime',
  '085': 'Ailos', '099': 'Uniprime', '102': 'XP Investimentos', '104': 'Caixa Econômica Federal', '121': 'Agibank',
  '125': 'Genial', '133': 'Cresol', '136': 'Unicred', '174': 'Pefisa (Pernambucanas)', '197': 'Stone',
  '208': 'BTG Pactual', '212': 'Banco Original', '218': 'BS2', '237': 'Bradesco', '246': 'ABC Brasil',
  '260': 'Nubank', '290': 'PagBank (PagSeguro)', '301': 'Dock', '318': 'BMG', '323': 'Mercado Pago',
  '329': 'QI Tech', '335': 'Digio', '336': 'C6 Bank', '341': 'Itaú', '348': 'Banco XP', '364': 'Efí (Gerencianet)',
  '380': 'PicPay', '383': 'Ebanx', '389': 'Mercantil', '396': 'MagaluPay', '401': 'Iugu', '403': 'Cora',
  '404': 'SumUp', '413': 'Banco BV', '422': 'Safra', '450': 'FitBank', '461': 'Asaas', '509': 'Celcoin',
  '536': 'Neon', '542': 'InfinitePay (CloudWalk)', '595': 'iFood Pago', '620': 'Revolut', '623': 'Pan',
  '633': 'Rendimento', '634': 'Tribanco (Triângulo)', '637': 'Sofisa', '655': 'Votorantim', '665': 'Stark Bank',
  '707': 'Daycoval', '748': 'Sicredi', '756': 'Sicoob', '769': '99Pay',
};

/** O valor do campo quando o banco não está na lista: aí a pessoa escreve o
 *  nome e o número dele (`banco_outro` e `banco_outro_codigo`). */
export const OUTRO_BANCO = '000';

export interface Banco { codigo: string; nome: string; oficial: string }

/** Os conhecidos primeiro, e cada grupo em ordem alfabética. */
export const BANCOS: readonly Banco[] = BANCOS_DO_BANCO_CENTRAL
  .map(([codigo, oficial]) => ({ codigo, oficial, nome: CONHECIDOS[codigo] ?? oficial }))
  .sort((a, b) => Number(!CONHECIDOS[a.codigo]) - Number(!CONHECIDOS[b.codigo]) || a.nome.localeCompare(b.nome, 'pt-BR'));

const POR_CODIGO = new Map(BANCOS.map(b => [b.codigo, b]));
export const bancoDoCodigo = (codigo: string): Banco | undefined => POR_CODIGO.get(codigo);

/** "260 - Nubank", para ler na ficha. */
export function nomeDoBanco(codigo: string): string {
  if (codigo === OUTRO_BANCO) return 'Outro banco';
  const b = POR_CODIGO.get(codigo);
  return b ? `${b.codigo} - ${b.nome}` : codigo;
}
