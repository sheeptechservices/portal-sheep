// Refaz a lista de bancos do cadastro a partir da fonte oficial.
//
//   npm run bancos
//
// A fonte é a relação de participantes do STR que o Banco Central publica, com o
// código de compensação de cada instituição. O resultado vai para o repositório,
// e não é buscado na hora: o cadastro não pode depender de um site de fora estar
// no ar, e uma mudança na lista passa por revisão como qualquer outra.
//
// Ficam de fora quem não tem código e quem está em liquidação extrajudicial.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const FONTE = 'https://www.bcb.gov.br/content/estabilidadefinanceira/str1/ParticipantesSTR.csv';
const DESTINO = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'bancosDoBancoCentral.ts');
/** Abaixo disto a fonte mudou de formato ou veio pela metade. */
const MINIMO = 300;

/** Uma linha de CSV, com campo entre aspas. */
function campos(linha) {
  const saida = [];
  let atual = '', aspas = false;
  for (const c of linha) {
    if (c === '"') aspas = !aspas;
    else if (c === ',' && !aspas) { saida.push(atual); atual = ''; } else atual += c;
  }
  return [...saida, atual].map(x => x.trim());
}

const MIUDAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'à', 'ao', 'em', 'entre', 'para', 'com', 'por']);
/** As palavras que a fonte escreve sem acento, e só onde não há dúvida. */
const ACENTOS = {
  instituicao: 'instituição', credito: 'crédito', creditos: 'créditos', economica: 'econômica', economico: 'econômico', titulos: 'títulos',
  mobiliarios: 'mobiliários', cambio: 'câmbio', amazonia: 'amazônia', brasilia: 'brasília', espirito: 'espírito',
  agencia: 'agência', servicos: 'serviços', multiplo: 'múltiplo', credit: 'credit', emprestimo: 'empréstimo',
  emprestimos: 'empréstimos', solucoes: 'soluções', aplicacao: 'aplicação', poupanca: 'poupança', goias: 'goiás',
  parana: 'paraná', alemao: 'alemão', mutuo: 'mútuo', regiao: 'região', associacao: 'associação', publicos: 'públicos',
  servidores: 'servidores', confederacao: 'confederação', comercio: 'comércio', industria: 'indústria', triangulo: 'triângulo',
};
const SIGLAS = /^(S\.?\/?A\.?|[A-Z]\.([A-Z]\.?)+|[^AEIOUÁÉÍÓÚÂÊÔÃÕ]{2,}|IP|SCD|SCFI|CFI|DTVM|CCTVM|CTVM|XP|QI|UY3|BNP|ABC|BMG|UBS|BRB|BV|BS2|C6|DM|ID|JP|KEB|ING|ICBC|CSF|BTG|HSBC|MUFG)[,.]?$/;

/** "CORA SOCIEDADE DE CREDITO" vira "Cora Sociedade de Crédito". O nome que já
 *  vem em caixa mista fica como a instituição o escreve. */
function legivel(nome) {
  const letras = nome.replace(/[^\p{L}]/gu, '');
  const altas = letras.replace(/[^\p{Lu}]/gu, '').length;
  const limpo = nome.replace(/\s+/g, ' ').replace(/,(?=\S)/g, ', ').trim();
  if (altas / letras.length < 0.7) return limpo;
  return limpo.split(' ').map((p, i) => {
    if (SIGLAS.test(p)) return p;
    const [, antes, miolo, depois] = /^([^\p{L}\d]*)(.*?)([^\p{L}\d]*)$/u.exec(p);
    let m = miolo.toLocaleLowerCase('pt-BR');
    m = ACENTOS[m] ?? m;
    if (i > 0 && MIUDAS.has(m)) return antes + m + depois;
    return antes + m.replace(/(^|[-(])(\p{L})/gu, (_, s, l) => s + l.toLocaleUpperCase('pt-BR')) + depois;
  }).join(' ').replace(/\bLtda\b\.?/g, 'Ltda.');
}

const arquivo = process.argv[2];
const texto = arquivo ? readFileSync(arquivo, 'utf8') : await fetch(FONTE).then(r => {
  if (!r.ok) throw new Error(`O Banco Central respondeu ${r.status}.`);
  return r.text();
});
const [cabeca, ...linhas] = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(campos);
const iCodigo = cabeca.indexOf('Número_Código'), iNome = cabeca.indexOf('Nome_Extenso'), iCurto = cabeca.indexOf('Nome_Reduzido');
if (iCodigo < 0 || iNome < 0) throw new Error(`A fonte mudou de colunas: ${cabeca.join(', ')}`);

const bancos = linhas
  .filter(l => /^\d{3}$/.test(l[iCodigo]) && !/liquida/i.test(`${l[iNome]} ${l[iCurto] ?? ''}`))
  .map(l => [l[iCodigo], legivel(l[iNome])])
  .sort((a, b) => a[0].localeCompare(b[0]));
if (bancos.length < MINIMO) throw new Error(`Só ${bancos.length} bancos: a fonte parece incompleta. Nada foi gravado.`);

writeFileSync(DESTINO, `// Gerado por scripts/atualizar-bancos.mjs (npm run bancos). Não edite à mão.
// Fonte: Banco Central do Brasil, participantes do STR, em ${new Date().toISOString().slice(0, 10)}.
// O nome pelo qual cada banco é conhecido mora em \`bancos.ts\`.

/** Código de compensação e nome oficial. */
export const BANCOS_DO_BANCO_CENTRAL: readonly (readonly [string, string])[] = [
${bancos.map(([c, n]) => `  ['${c}', '${n.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'],`).join('\n')}
];
`);
console.log(`${bancos.length} bancos gravados em src/lib/bancosDoBancoCentral.ts`);
