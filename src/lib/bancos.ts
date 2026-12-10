// ─────────────────────────────────────────────────────────────────────────────
//  Os bancos do campo de pagamento do cadastro, com o código de compensação.
//  Os que o time usa de verdade (os digitais e os grandes), e não a lista
//  inteira do Banco Central: com trezentas linhas, achar o próprio banco vira
//  trabalho. O que faltar entra aqui.
// ─────────────────────────────────────────────────────────────────────────────

export const BANCOS: { codigo: string; nome: string }[] = [
  { codigo: '001', nome: 'Banco do Brasil' },
  { codigo: '033', nome: 'Santander' },
  { codigo: '077', nome: 'Inter' },
  { codigo: '104', nome: 'Caixa Econômica Federal' },
  { codigo: '208', nome: 'BTG Pactual' },
  { codigo: '212', nome: 'Banco Original' },
  { codigo: '237', nome: 'Bradesco' },
  { codigo: '260', nome: 'Nubank' },
  { codigo: '290', nome: 'PagBank' },
  { codigo: '323', nome: 'Mercado Pago' },
  { codigo: '336', nome: 'C6 Bank' },
  { codigo: '341', nome: 'Itaú' },
  { codigo: '380', nome: 'PicPay' },
  { codigo: '403', nome: 'Cora' },
  { codigo: '422', nome: 'Safra' },
  { codigo: '536', nome: 'Neon' },
  { codigo: '623', nome: 'Pan' },
  { codigo: '633', nome: 'Rendimento' },
  { codigo: '637', nome: 'Sofisa' },
  { codigo: '655', nome: 'Votorantim (BV)' },
  { codigo: '748', nome: 'Sicredi' },
  { codigo: '756', nome: 'Sicoob' },
  { codigo: '084', nome: 'Uniprime' },
  { codigo: '085', nome: 'Ailos' },
  { codigo: '133', nome: 'Cresol' },
  { codigo: '197', nome: 'Stone' },
  { codigo: '274', nome: 'BMP Money Plus' },
  { codigo: '461', nome: 'Asaas' },
  { codigo: '000', nome: 'Outro banco' },
];

/** "260 - Nubank", para ler na ficha. */
export function nomeDoBanco(codigo: string): string {
  const b = BANCOS.find(x => x.codigo === codigo);
  return b ? (b.codigo === '000' ? b.nome : `${b.codigo} - ${b.nome}`) : codigo;
}
