// ─────────────────────────────────────────────────────────────────────────────
//  Os termos de privacidade do cadastro do time (os prestadores PJ da Sheep).
//
//  Três textos com papéis diferentes, cada um com a sua versão:
//  - o Aviso de Privacidade informa e é de leitura obrigatória (base legal:
//    execução de contrato e obrigação legal, art. 7º, II e V da LGPD);
//  - o Termo de Consentimento autoriza só os usos opcionais (presentes e
//    contato de emergência), e pode ser recusado sem prejuízo ao contrato;
//  - o Termo de Autorização de Uso de Imagem é separado do consentimento e
//    também pode ser recusado.
//
//  O texto segue o documento "Termos LGPD do cadastro de prestadores Sheep",
//  com as variáveis já preenchidas: a casa escolheu o texto fixo no código.
//  Mudou o texto de um termo, sobe a versão SÓ dele: o portal pede o aceite de
//  novo, no próximo acesso, só daquele termo. A versão antiga fica aqui, para
//  quem aceitou ela poder ler e baixar o que aceitou.
//
//  Mora em `lib`, e não numa tela, porque o servidor lê as versões daqui para
//  saber quem está pendente (`api/_privacidade.ts`).
// ─────────────────────────────────────────────────────────────────────────────

/** Os dados da Sheep que os termos citam. */
export const VARIAVEIS = {
  razaoSocial: 'SHEEP TECHNOLOGY SERVICES',
  cnpj: '50.836.466/0001-08',
  enderecoSede: 'Rua Vereador Basílio Sautchuck, 896, Zona 01, CEP 87013-190',
  emailPrivacidade: 'assinaturas@sheeptechnology.com.br',
  encarregado: 'Thales Primavera Carneiro',
} as const;

export type Termo = 'aviso' | 'consentimento' | 'imagem';
export type Finalidade = 'ciencia' | 'presentes' | 'emergencia' | 'imagem';

/** Cada finalidade, o termo de onde ela vem, se é obrigatória e o texto da
 *  caixa de marcar, como o documento manda. */
export const FINALIDADES: {
  id: Finalidade; termo: Termo; obrigatoria: boolean; nome: string; caixa: string; resumo: string;
}[] = [
  {
    id: 'ciencia', termo: 'aviso', obrigatoria: true, nome: 'Aviso de Privacidade',
    caixa: 'Li e estou ciente do Aviso de Privacidade.',
    resumo: 'Quais dados a Sheep trata, por quê e por quanto tempo. Condição para o cadastro.',
  },
  {
    id: 'presentes', termo: 'consentimento', obrigatoria: false, nome: 'Presentes e relacionamento',
    caixa: 'Autorizo o uso dos meus dados para presentes, brindes e ações de relacionamento, conforme o item 1 do Termo de Consentimento.',
    resumo: 'Aniversário, preferência de presente, camiseta e endereço para brindes.',
  },
  {
    id: 'emergencia', termo: 'consentimento', obrigatoria: false, nome: 'Contato de emergência',
    caixa: 'Autorizo guardar meu contato de emergência, conforme o item 2 do Termo de Consentimento.',
    resumo: 'Nome e telefone de quem avisar numa emergência.',
  },
  {
    id: 'imagem', termo: 'imagem', obrigatoria: false, nome: 'Uso de nome, imagem e voz',
    caixa: 'Autorizo o uso do meu nome, imagem e voz em materiais da Sheep, conforme o Termo de Autorização de Uso de Imagem.',
    resumo: 'Foto e cargo em propostas, no site e nas redes da Sheep.',
  },
];

/** Os campos do cadastro que cada finalidade opcional libera. Sem a
 *  autorização, eles não aparecem nem são gravados; retirada a autorização,
 *  eles são apagados. */
export const CAMPOS_DA_FINALIDADE: Record<Exclude<Finalidade, 'ciencia'>, string[]> = {
  presentes: [
    'aniversario', 'presente_preferencia', 'presente_gostos', 'camiseta', 'brinde_diferente',
    'brinde_cep', 'brinde_logradouro', 'brinde_numero', 'brinde_complemento',
    'brinde_bairro', 'brinde_cidade', 'brinde_uf',
  ],
  emergencia: ['emergencia_nome', 'emergencia_telefone', 'emergencia_parentesco'],
  imagem: ['cargo_divulgacao'],
};

/** O arquivo que cada finalidade libera, além dos campos. */
export const ARQUIVO_DA_FINALIDADE: Partial<Record<Finalidade, string>> = { imagem: 'foto' };

const V = VARIAVEIS;

/** Os textos, em marcas leves (`**negrito**`, `- item`), por termo e versão. O
 *  `mudou` de uma versão nova diz, por finalidade, o que é diferente da
 *  anterior: quem já tinha decidido lê isso antes de decidir de novo. */
const TEXTOS: Record<Termo, Record<string, {
  titulo: string; vigencia: string; texto: string; mudou?: Partial<Record<Finalidade, string>>;
}>> = {
  aviso: {
    '1.0': {
      titulo: 'Aviso de Privacidade para Prestadores de Serviço',
      vigencia: '10/12/2026',
      texto: `**1. Quem somos**
A ${V.razaoSocial}, inscrita no CNPJ ${V.cnpj}, com sede em ${V.enderecoSede}, Maringá/PR ("Sheep"), é a controladora dos dados pessoais tratados neste cadastro.

**2. Quais dados coletamos**
- **Dados da empresa prestadora:** razão social, CNPJ, tipo e regime tributário, endereço fiscal e documentos societários (CCMEI ou contrato social).
- **Dados do responsável pela empresa:** nome completo, CPF, e-mail, telefone e endereço.
- **Dados de pagamento:** banco, agência, conta e chave Pix da pessoa jurídica.
- **Dados da prestação de serviço:** cliente ou projeto, datas de início e término, valores contratados e histórico de pagamentos.
- **Dados opcionais:** data de aniversário, preferências de presente, endereço para brindes, tamanho de camiseta, imagem e contato de emergência, somente quando autorizados no Termo de Consentimento ou no Termo de Autorização de Uso de Imagem.

**3. Para que usamos os dados**
- Formalizar, executar e gerenciar o contrato de prestação de serviços.
- Processar pagamentos, emitir e conferir notas fiscais e cumprir obrigações fiscais e contábeis.
- Alocar o prestador em projetos e informar aos clientes da Sheep os dados necessários para acesso e identificação.
- Comunicar assuntos do contrato e da operação.
- Com o seu consentimento, enviar presentes, fazer ações de relacionamento e divulgar nome e imagem em materiais da Sheep.

**4. Base legal**
Os dados necessários ao contrato são tratados com base na execução de contrato e no cumprimento de obrigação legal ou regulatória (art. 7º, incisos V e II, da Lei 13.709/2018). Os dados opcionais são tratados com base no consentimento (art. 7º, inciso I), que pode ser retirado a qualquer momento.

**5. Com quem compartilhamos**
- Escritório de contabilidade e instituições financeiras, para pagamentos e obrigações fiscais.
- Clientes onde o prestador atua, limitado ao necessário para acesso e identificação no projeto.
- Fornecedores de presentes e entregas, apenas para quem autorizou esse uso.
- Provedores de tecnologia que hospedam o portal, sob dever de confidencialidade.
- Autoridades públicas, quando exigido por lei ou ordem judicial.

A Sheep não vende dados pessoais.

**6. Por quanto tempo guardamos**
- Dados do contrato e de pagamento: durante a vigência do contrato e por até 5 anos após o término, para cumprir prazos fiscais e legais.
- Dados opcionais: até o término do contrato ou até a retirada do consentimento, o que ocorrer primeiro.

**7. Segurança**
O acesso aos dados é restrito às pessoas da Sheep que precisam deles para as finalidades acima. O portal usa controle de acesso por usuário e registra as alterações feitas no cadastro.

**8. Seus direitos**
Você pode pedir a qualquer momento: confirmação e acesso aos seus dados, correção de dados incompletos ou desatualizados, exclusão de dados tratados com consentimento, informação sobre compartilhamentos e retirada do consentimento. Dados exigidos por lei podem ser mantidos pelo prazo legal mesmo após um pedido de exclusão.

**9. Contato**
Pedidos e dúvidas sobre privacidade: ${V.emailPrivacidade}. Responsável: ${V.encarregado}.

**10. Atualizações**
Este aviso pode ser atualizado. Mudanças relevantes serão comunicadas pelo portal ou por e-mail, e a versão vigente fica sempre disponível no cadastro.`,
    },
  },
  consentimento: {
    '1.0': {
      titulo: 'Termo de Consentimento para Usos Opcionais',
      vigencia: '10/12/2026',
      texto: `Eu, titular dos dados informados neste cadastro, autorizo a ${V.razaoSocial}, CNPJ ${V.cnpj} ("Sheep"), a tratar meus dados pessoais nas finalidades que eu marcar abaixo, conforme o art. 7º, inciso I, e o art. 8º da Lei 13.709/2018.

**Finalidades que posso autorizar**
- **1. Presentes e relacionamento:** usar minha data de aniversário, preferências de presente, endereço para brindes e tamanho de camiseta para enviar presentes, vales e brindes em datas comemorativas. Esses dados podem ser compartilhados com a loja ou transportadora responsável pelo envio.
- **2. Contato de emergência:** guardar o nome e o telefone de uma pessoa indicada por mim, para ser acionada apenas em situação de emergência. Declaro que essa pessoa sabe que seus dados foram informados.

O uso de nome e imagem não faz parte deste termo. Ele tem um termo próprio, que pode ser aceito ou recusado de forma independente.

**Condições**
- Cada finalidade é autorizada separadamente. Não autorizar nenhuma delas não afeta meu contrato, meus pagamentos ou minha alocação em projetos.
- Posso retirar o consentimento a qualquer momento, pelo próprio portal ou pelo e-mail ${V.emailPrivacidade}. A retirada vale a partir do pedido e não invalida o que já foi feito antes dela.
- Após a retirada, ou ao término do contrato, os dados opcionais serão excluídos em até 30 dias.
- Os demais pontos sobre o tratamento dos meus dados estão no Aviso de Privacidade.`,
    },
    '1.1': {
      titulo: 'Termo de Consentimento para Usos Opcionais',
      vigencia: '11/12/2026',
      mudou: {
        presentes: 'O que mudou: o presente pode vir também como valor em Pix, e em ações de reconhecimento.',
        emergencia: 'Este item não mudou. A confirmação é pedida porque o termo inteiro ganhou uma versão nova.',
      },
      texto: `Eu, titular dos dados informados neste cadastro, autorizo a ${V.razaoSocial}, CNPJ ${V.cnpj} ("Sheep"), a tratar meus dados pessoais nas finalidades que eu marcar abaixo, conforme o art. 7º, inciso I, e o art. 8º da Lei 13.709/2018.

**Finalidades que posso autorizar**
- **1. Presentes e relacionamento:** usar minha data de aniversário, preferências de presente, endereço para brindes e tamanho de camiseta para enviar presentes, vales, brindes ou valores em Pix em datas comemorativas e ações de reconhecimento. Esses dados podem ser compartilhados com a loja ou transportadora responsável pelo envio.
- **2. Contato de emergência:** guardar o nome e o telefone de uma pessoa indicada por mim, para ser acionada apenas em situação de emergência. Declaro que essa pessoa sabe que seus dados foram informados.

O uso de nome e imagem não faz parte deste termo. Ele tem um termo próprio, que pode ser aceito ou recusado de forma independente.

**Condições**
- Cada finalidade é autorizada separadamente. Não autorizar nenhuma delas não afeta meu contrato, meus pagamentos ou minha alocação em projetos.
- Posso retirar o consentimento a qualquer momento, pelo próprio portal ou pelo e-mail ${V.emailPrivacidade}. A retirada vale a partir do pedido e não invalida o que já foi feito antes dela.
- Após a retirada, ou ao término do contrato, os dados opcionais serão excluídos em até 30 dias.
- Os demais pontos sobre o tratamento dos meus dados estão no Aviso de Privacidade.`,
    },
  },
  imagem: {
    '1.0': {
      titulo: 'Termo de Autorização de Uso de Imagem',
      vigencia: '10/12/2026',
      texto: `Este termo é separado do Termo de Consentimento. Recusá-lo não afeta nenhuma outra autorização, nem o contrato, os pagamentos ou a alocação em projetos.

Eu, titular dos dados informados neste cadastro, autorizo a ${V.razaoSocial}, CNPJ ${V.cnpj} ("Sheep"), a usar meu nome, imagem e voz, e meu cargo ou especialidade, nas condições abaixo, conforme o art. 20 do Código Civil e o art. 7º, inciso I, da Lei 13.709/2018.

**Onde a Sheep pode usar**
- Propostas comerciais e apresentações institucionais.
- Site da Sheep.
- Redes sociais da Sheep, como LinkedIn e Instagram.
- Vídeos e materiais de divulgação de cases e da equipe.

**Condições**
- A autorização é gratuita e não gera remuneração adicional.
- A Sheep não pode usar minha imagem de forma que ofenda minha honra ou reputação, nem ceder minha imagem a terceiros para fins próprios deles.
- A autorização vale enquanto durar meu contrato com a Sheep, salvo retirada antes disso.
- Posso retirar a autorização a qualquer momento, pelo portal ou pelo e-mail ${V.emailPrivacidade}. Em até 30 dias, a Sheep retira das suas páginas e redes os materiais com meu nome ou imagem e para de usá-los em novos materiais.
- Materiais já impressos, enviados a clientes ou publicados por terceiros antes da retirada podem não ser recolhidos.`,
    },
  },
};

/** A versão que vale hoje, de cada termo. */
export const VERSAO_ATUAL: Record<Termo, string> = { aviso: '1.0', consentimento: '1.1', imagem: '1.0' };

/** O texto de um termo numa versão (a atual, sem versão pedida). */
export function textoDoTermo(termo: Termo, versao = VERSAO_ATUAL[termo]) {
  const t = TEXTOS[termo][versao] ?? TEXTOS[termo][VERSAO_ATUAL[termo]];
  return { ...t, versao: TEXTOS[termo][versao] ? versao : VERSAO_ATUAL[termo] };
}

export const NOME_DO_TERMO: Record<Termo, string> = {
  aviso: 'Aviso de Privacidade',
  consentimento: 'Termo de Consentimento',
  imagem: 'Termo de Uso de Imagem',
};
