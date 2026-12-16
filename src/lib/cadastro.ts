// ─────────────────────────────────────────────────────────────────────────────
//  Dados cadastrais de uma pessoa da casa: os campos, como cada um aparece e a
//  ficha exportada. A pessoa preenche no Perfil; o administrador lê na ficha
//  aberta pela tela de Usuários. Os dois leem daqui, para os nomes e a ordem
//  dos campos não se separarem com o tempo.
//
//  Os nomes dos campos são os mesmos que o servidor confere em
//  `CAMPOS_DO_CADASTRO` (api/_admin-handler.ts).
// ─────────────────────────────────────────────────────────────────────────────
import { mascaraCep, mascaraCnpj, mascaraCpf, mascaraTelefone } from './mascaras';
import { baixar, baixarXlsx, celulaCsv, escHtml, imprimirHtml } from './exportarTarefas';
import { nomeDoBanco } from './bancos';

// Os blocos seguem o documento "Termos LGPD do cadastro de prestadores Sheep":
// 1. empresa, 2. responsável, 3. pagamento (a pessoa preenche), 4. alocação (só
// a Sheep, guardada à parte), 5. termos (o aceite, em `lib/privacidade`) e 6 a
// 8, os opcionais, que só existem com a autorização correspondente.
//
// O que o Aviso de Privacidade não lista não se coleta: RG, nacionalidade,
// estado civil, e-mail pessoal e a data de nascimento completa saíram. O
// aniversário (dia e mês) voltou como dado opcional, sob o consentimento de
// presentes.
export const CAMPOS = [
  // 1. Empresa (o endereço é o fiscal)
  'cnpj', 'razao_social', 'nome_fantasia', 'tipo_empresa', 'regime_tributario',
  'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf',
  // 2. Responsável
  'nome_completo', 'cpf', 'celular', 'residencial_diferente',
  'res_cep', 'res_logradouro', 'res_numero', 'res_complemento', 'res_bairro', 'res_cidade', 'res_uf',
  // 3. Pagamento
  'banco', 'banco_outro', 'banco_outro_codigo', 'agencia', 'conta', 'tipo_conta', 'conta_confirmada', 'pix_tipo', 'pix_chave',
  // 6. Presentes (opcional)
  'aniversario', 'presente_preferencia', 'presente_gostos', 'camiseta', 'brinde_diferente',
  'brinde_cep', 'brinde_logradouro', 'brinde_numero', 'brinde_complemento', 'brinde_bairro', 'brinde_cidade', 'brinde_uf',
  // 7. Emergência (opcional)
  'emergencia_nome', 'emergencia_telefone', 'emergencia_parentesco',
  // 8. Imagem (opcional; a foto é arquivo)
  'cargo_divulgacao',
] as const;
export type CampoCadastro = typeof CAMPOS[number];
export type Cadastro = Record<CampoCadastro, string>;

export const VAZIO = Object.fromEntries(CAMPOS.map(c => [c, ''])) as Cadastro;

/** Vão gravados só com os dígitos; na tela, com a máscara. */
export const SO_DIGITOS: CampoCadastro[] = [
  'cpf', 'cnpj', 'cep', 'res_cep', 'brinde_cep', 'celular', 'emergencia_telefone', 'agencia', 'banco_outro_codigo',
];

export const TIPOS_EMPRESA = ['MEI', 'ME', 'EPP', 'LTDA', 'SLU', 'Outro'];
export const REGIMES_TRIBUTARIOS = ['MEI', 'Simples Nacional', 'Lucro Presumido', 'Lucro Real'];
export const TIPOS_CONTA = [{ valor: 'corrente', label: 'Corrente' }, { valor: 'pagamento', label: 'Pagamento' }];
/** Como a pessoa prefere receber presentes. */
export const PRESENTES = [
  { valor: 'sheep', label: 'Presente escolhido pela Sheep' },
  { valor: 'pix', label: 'Valor em Pix' },
];
/** Do que a pessoa gosta, para a Sheep escolher o presente. Só estas opções, e
 *  nenhum campo aberto: num texto livre alguém acabaria contando um dado de
 *  saúde ("sou diabético"), que o portal não pode guardar. O campo
 *  `presente_gostos` leva os códigos separados por vírgula. */
export const GOSTOS = [
  { valor: 'doces', label: 'Chocolates e doces' },
  { valor: 'cafe', label: 'Café' },
  { valor: 'bebidas', label: 'Vinhos e bebidas' },
  { valor: 'livros', label: 'Livros' },
  { valor: 'tecnologia', label: 'Tecnologia' },
  { valor: 'experiencias', label: 'Experiências (restaurante, cinema, passeios)' },
  { valor: 'casa', label: 'Itens para casa' },
];
export const gostosDe = (v: string) => GOSTOS.filter(g => v.split(',').includes(g.valor));
/** Liga ou desliga um gosto, na ordem da lista. */
export const alternarGosto = (v: string, gosto: string, ligar: boolean) => {
  const tem = new Set(v.split(','));
  if (ligar) tem.add(gosto); else tem.delete(gosto);
  return GOSTOS.filter(g => tem.has(g.valor)).map(g => g.valor).join(',');
};
export const CAMISETAS = ['PP', 'P', 'M', 'G', 'GG', 'XGG'];

/** A chave Pix é da empresa: sem a opção CPF. */
export const TIPOS_PIX = [
  { valor: 'cnpj', label: 'CNPJ' },
  { valor: 'email', label: 'E-mail' },
  { valor: 'celular', label: 'Telefone' },
  { valor: 'aleatoria', label: 'Chave aleatória' },
];

/** Os arquivos do cadastro, com o que cada um aceita. A foto é do bloco de
 *  imagem, e só existe com a autorização de uso de imagem. */
export const ARQUIVOS_DO_CADASTRO = {
  ccmei: { nome: 'CCMEI ou contrato social', tipos: ['application/pdf', 'image/jpeg', 'image/png'] },
  comprovante: { nome: 'Comprovante bancário', tipos: ['application/pdf', 'image/jpeg', 'image/png'] },
  foto: { nome: 'Foto', tipos: ['image/jpeg', 'image/png'] },
} as const;
export type TipoDeArquivo = keyof typeof ARQUIVOS_DO_CADASTRO;
export const LIMITE_DO_ARQUIVO_DO_CADASTRO = 10 * 1024 * 1024;

export interface ArquivoDoCadastro { tipo: TipoDeArquivo; nome: string; mime: string; tamanho: number; partes: number; criado_em: string }

/** Os blocos do cadastro, na ordem do formulário, com o rótulo de cada campo.
 *  `finalidade` marca o bloco opcional, que só aparece com a autorização. */
export const SECOES: { titulo: string; finalidade?: 'presentes' | 'emergencia' | 'imagem'; campos: [CampoCadastro, string][] }[] = [
  { titulo: 'Empresa', campos: [
    ['cnpj', 'CNPJ'], ['razao_social', 'Razão social'], ['nome_fantasia', 'Nome fantasia'],
    ['tipo_empresa', 'Tipo de empresa'], ['regime_tributario', 'Regime tributário'],
    ['cep', 'CEP fiscal'], ['logradouro', 'Logradouro'], ['numero', 'Número'], ['complemento', 'Complemento'],
    ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'Estado'],
  ] },
  { titulo: 'Responsável', campos: [
    ['nome_completo', 'Nome completo'], ['cpf', 'CPF'], ['celular', 'WhatsApp'],
    ['residencial_diferente', 'Endereço residencial diferente do fiscal'],
    ['res_cep', 'CEP residencial'], ['res_logradouro', 'Logradouro'], ['res_numero', 'Número'],
    ['res_complemento', 'Complemento'], ['res_bairro', 'Bairro'], ['res_cidade', 'Cidade'], ['res_uf', 'Estado'],
  ] },
  { titulo: 'Pagamento', campos: [
    ['banco', 'Banco'], ['banco_outro', 'Nome do banco'], ['banco_outro_codigo', 'Número do banco'],
    ['agencia', 'Agência'], ['conta', 'Conta'], ['tipo_conta', 'Tipo de conta'],
    ['conta_confirmada', 'Conta em nome do CNPJ'], ['pix_tipo', 'Tipo de chave Pix'], ['pix_chave', 'Chave Pix'],
  ] },
  { titulo: 'Presentes', finalidade: 'presentes', campos: [
    ['aniversario', 'Aniversário'], ['presente_preferencia', 'Como prefere receber presentes'],
    ['presente_gostos', 'Do que gosta'], ['camiseta', 'Camiseta'],
    ['brinde_diferente', 'Endereço para brindes diferente'], ['brinde_cep', 'CEP para brindes'],
    ['brinde_logradouro', 'Logradouro'], ['brinde_numero', 'Número'], ['brinde_complemento', 'Complemento'],
    ['brinde_bairro', 'Bairro'], ['brinde_cidade', 'Cidade'], ['brinde_uf', 'Estado'],
  ] },
  { titulo: 'Contato de emergência', finalidade: 'emergencia', campos: [
    ['emergencia_nome', 'Nome'], ['emergencia_telefone', 'Telefone'], ['emergencia_parentesco', 'Relação'],
  ] },
  { titulo: 'Imagem', finalidade: 'imagem', campos: [['cargo_divulgacao', 'Cargo ou especialidade']] },
];

/** "1990-03-15" vira "15/03/1990"; o que não for data passa como veio. */
export const isoParaData = (v: string) =>
  (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : v);

/** A chave Pix com a máscara do tipo dela. E-mail e chave aleatória vão crus. */
export function mascaraPix(tipo: string, v: string): string {
  if (tipo === 'cnpj') return mascaraCnpj(v);
  if (tipo === 'celular') return mascaraTelefone(v);
  return v;
}

/** O que veio do servidor, do jeito que a tela mostra. */
export function paraTela(dados: Partial<Record<string, unknown>> | null | undefined): Cadastro {
  const c = { ...VAZIO };
  for (const k of CAMPOS) c[k] = String(dados?.[k] ?? '');
  c.cpf = mascaraCpf(c.cpf);
  c.cnpj = mascaraCnpj(c.cnpj);
  for (const k of ['cep', 'res_cep', 'brinde_cep'] as const) c[k] = mascaraCep(c[k]);
  c.celular = mascaraTelefone(c.celular);
  c.emergencia_telefone = mascaraTelefone(c.emergencia_telefone);
  c.pix_chave = mascaraPix(c.pix_tipo, c.pix_chave);
  // Quem respondeu na primeira versão do formulário escolheu uma loja ou Pix.
  if (c.presente_preferencia === 'Pix') c.presente_preferencia = 'pix';
  else if (['Cacau Show', 'Kopenhagen'].includes(c.presente_preferencia)) c.presente_preferencia = 'sheep';
  return c;
}

const SIM_NAO: Partial<Record<CampoCadastro, true>> = { residencial_diferente: true, brinde_diferente: true, conta_confirmada: true };

/** O valor para ler, já formatado: os códigos pelo nome. */
export function valorLegivel(c: Cadastro, campo: CampoCadastro): string {
  const v = c[campo];
  if (!v) return '';
  if (campo === 'pix_tipo') return TIPOS_PIX.find(t => t.valor === v)?.label ?? v;
  if (campo === 'tipo_conta') return TIPOS_CONTA.find(t => t.valor === v)?.label ?? v;
  if (campo === 'banco') return nomeDoBanco(v);
  if (campo === 'presente_preferencia') return PRESENTES.find(p => p.valor === v)?.label ?? v;
  if (campo === 'presente_gostos') return gostosDe(v).map(g => g.label).join('; ');
  if (SIM_NAO[campo]) return v === 'sim' ? 'Sim' : v === 'nao' ? 'Não' : v;
  return v;
}

// ── A ficha exportada ───────────────────────────────────────────────────────

export interface PessoaDaFicha {
  nome: string;
  email: string;
  papel: string;
}
export type FormatoFicha = 'pdf' | 'xlsx' | 'csv';

/** "ficha-cadastral-rafael-moura.pdf" */
function nomeDoArquivo(p: PessoaDaFicha, ext: string): string {
  const base = p.nome.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pessoa';
  return `ficha-cadastral-${base}.${ext}`;
}

/** Uma linha por campo: bloco, campo e valor. É o que a planilha leva. */
function linhasDaFicha(p: PessoaDaFicha, c: Cadastro): string[][] {
  const linhas: string[][] = [
    ['Conta', 'Nome no portal', p.nome],
    ['Conta', 'E-mail da conta', p.email],
    ['Conta', 'Papel', p.papel],
  ];
  for (const s of SECOES) for (const [campo, rotulo] of s.campos) linhas.push([s.titulo, rotulo, valorLegivel(c, campo)]);
  return linhas;
}

/** Baixa a ficha no formato pedido. O PDF sai pela impressão do navegador. */
export function exportarFicha(formato: FormatoFicha, p: PessoaDaFicha, c: Cadastro, atualizadoEm: string | null) {
  if (formato === 'csv') {
    const corpo = [['Bloco', 'Campo', 'Valor'], ...linhasDaFicha(p, c)]
      .map(l => l.map(celulaCsv).join(';')).join('\r\n');
    baixar('﻿' + corpo, nomeDoArquivo(p, 'csv'), 'text/csv;charset=utf-8');
    return;
  }
  if (formato === 'xlsx') {
    baixarXlsx([['Bloco', 'Campo', 'Valor'], ...linhasDaFicha(p, c)], [24, 22, 48], 'Ficha cadastral', nomeDoArquivo(p, 'xlsx'));
    return;
  }
  const quando = atualizadoEm
    ? `Atualizada pela pessoa em ${new Date(atualizadoEm).toLocaleString('pt-BR')}`
    : 'Cadastro ainda não preenchido';
  const blocos = SECOES.map(s => `<section><h2>${escHtml(s.titulo)}</h2><dl>${
    s.campos.map(([campo, rotulo]) =>
      `<div><dt>${escHtml(rotulo)}</dt><dd>${escHtml(valorLegivel(c, campo)) || '<span class="vazio">-</span>'}</dd></div>`).join('')
  }</dl></section>`).join('');
  imprimirHtml(nomeDoArquivo(p, 'pdf').replace(/\.pdf$/, ''), `
@page { size: A4; margin: 18mm 16mm; }
* { box-sizing: border-box; }
body { margin:0; font-family: Calibri, 'Segoe UI', system-ui, sans-serif; color:#000; font-size:10.5pt; }
h1 { font-size:18pt; margin:0 0 1mm; }
.sub { margin:0 0 8mm; font-size:8.5pt; color:#6E6E6E; }
section { margin-bottom:6mm; break-inside:avoid; }
h2 { font-size:11pt; margin:0 0 2mm; padding-bottom:1.5mm; border-bottom:2px solid #000; }
dl { display:grid; grid-template-columns:1fr 1fr; gap:2.5mm 8mm; margin:0; }
dt { font-size:7.5pt; letter-spacing:.08em; text-transform:uppercase; color:#6E6E6E; }
dd { margin:.5mm 0 0; font-size:10.5pt; }
.vazio { color:#A8A8A8; }
`, `<h1>${escHtml(c.nome_completo || p.nome)}</h1>`
    + `<p class="sub">Ficha cadastral · ${escHtml(p.email)} · ${escHtml(p.papel)} · ${escHtml(quando)}</p>`
    + blocos);
}

// ── O cadastro de várias pessoas, numa planilha ─────────────────────────────

export type FormatoDosCadastros = 'xlsx' | 'csv';
export interface PessoaExportada {
  nome: string;
  email: string;
  papel: string;
  ativo: boolean;
  cadastro: Record<string, string>;
  atualizado_em: string | null;
}

/** As colunas, uma por campo. Na ficha o bloco diz de que "Logradouro" se fala;
 *  deitado numa linha só, o rótulo que se repete leva o complemento. */
const COLUNAS_DO_CADASTRO: [CampoCadastro, string][] = (() => {
  const todas = SECOES.flatMap(s => s.campos.map(([campo, rotulo]) => ({ campo, rotulo, finalidade: s.finalidade })));
  return todas.map(({ campo, rotulo, finalidade }) => {
    if (finalidade === 'emergencia') return [campo, `${rotulo} (emergência)`];
    if (todas.filter(x => x.rotulo === rotulo).length < 2) return [campo, rotulo];
    return [campo, `${rotulo} (${campo.startsWith('res_') ? 'residencial' : campo.startsWith('brinde_') ? 'brindes' : 'fiscal'})`];
  });
})();

/** Cabeçalho e uma linha por pessoa. */
export function tabelaDeCadastros(pessoas: PessoaExportada[], nomeDoPapel: (papel: string) => string): string[][] {
  return [
    ['Nome no portal', 'E-mail da conta', 'Papel', 'Acesso', 'Cadastro atualizado em', ...COLUNAS_DO_CADASTRO.map(c => c[1])],
    ...pessoas.map(p => {
      const c = paraTela(p.cadastro);
      return [
        p.nome, p.email, nomeDoPapel(p.papel), p.ativo ? 'Ativo' : 'Sem acesso',
        p.atualizado_em ? new Date(p.atualizado_em).toLocaleString('pt-BR') : 'Não preencheu',
        ...COLUNAS_DO_CADASTRO.map(([campo]) => valorLegivel(c, campo)),
      ];
    }),
  ];
}

export function exportarCadastros(
  formato: FormatoDosCadastros, pessoas: PessoaExportada[], nomeDoPapel: (papel: string) => string,
) {
  const tabela = tabelaDeCadastros(pessoas, nomeDoPapel);
  const hoje = new Date();
  const dia = [hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const nome = `cadastros-${dia}.${formato}`;
  if (formato === 'csv') {
    // Texto que começa com sinal de fórmula o Excel executa ao abrir o CSV, e
    // aqui quem escreveu o texto foi outra pessoa: o apóstrofo o segura como
    // texto. Na planilha não precisa, porque lá a célula já sai como texto.
    const segura = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
    baixar('\uFEFF' + tabela.map(l => l.map(v => celulaCsv(segura(v))).join(';')).join('\r\n'), nome, 'text/csv;charset=utf-8');
    return;
  }
  // A largura de cada coluna pelo que ela leva, entre um piso e um teto.
  const larguras = tabela[0].map((_, i) => Math.min(44, Math.max(12, ...tabela.map(l => (l[i] ?? '').length + 2))));
  baixarXlsx(tabela, larguras, 'Cadastros', nome);
}
