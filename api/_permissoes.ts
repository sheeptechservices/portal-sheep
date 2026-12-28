import type { Client } from '@libsql/client';
import type { UsuarioAdmin } from './_admin-handler.js';
import { papelEfetivo, type Papel } from './_papeis.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Controle de acesso por página e por ação, do papel `membro`.
//
//  Como funciona, em três frases:
//   1. O catálogo abaixo é a fonte única do que existe para marcar. A tela de
//      Configurações > Usuários pede o catálogo ao servidor e desenha os
//      checkboxes a partir dele, então não existe checkbox sem permissão real
//      nem permissão sem checkbox.
//   2. `PERMISSAO_DA_ACAO` amarra cada ação do servidor a uma chave do catálogo.
//      É essa tabela, e não a tela, que trava: esconder um botão é cortesia.
//   3. `master` e `admin` recebem `TUDO`. A matriz vale só para `membro`.
//
//  Enquanto o papel nunca foi configurado, `membro` tem tudo liberado - assim
//  ligar este módulo não tira acesso de ninguém de surpresa. A partir do
//  primeiro salvamento vale só o que está marcado, e permissão nova que apareça
//  depois nasce **desmarcada** para um papel já configurado (aparece na tela na
//  próxima vez que a aba for aberta).
// ─────────────────────────────────────────────────────────────────────────────

export interface PermAcao {
  chave: string;
  label: string;
  /** Explica o que a marcação alcança, quando o rótulo não basta. */
  nota?: string;
  /** Marca o checkbox de acesso ao local (o primeiro da lista de cada grupo). */
  acesso?: boolean;
  /** Permissão que o servidor não consegue impor: some o botão, e é só isso. */
  apenasUi?: boolean;
}

export interface PermGrupo {
  chave: string;
  label: string;
  nota?: string;
  /** Página do painel que o grupo tranca, quando existe uma. */
  page?: string;
  /**
   * Grupo que abriga este na tela, quando ele é parte de outro no painel - o
   * caso das ferramentas, que vivem dentro do hub. É só arrumação de tela: a
   * lista continua achatada aqui, e cada grupo tranca a sua página por si.
   */
  dentroDe?: string;
  acoes: PermAcao[];
}

export const CATALOGO: PermGrupo[] = [
  {
    chave: 'oportunidades',
    label: 'Oportunidades',
    page: 'oportunidades',
    nota: 'Esteira de demandas das operações.',
    acoes: [
      { chave: 'oportunidades:ver', label: 'Ver o quadro e abrir cards', acesso: true },
      { chave: 'oportunidades:criar', label: 'Criar oportunidade' },
      { chave: 'oportunidades:editar', label: 'Editar dados da oportunidade' },
      { chave: 'oportunidades:mover', label: 'Mover de etapa' },
      { chave: 'oportunidades:comentar', label: 'Comentar' },
      { chave: 'oportunidades:anexar', label: 'Anexar arquivo ou link, renomear e categorizar' },
      { chave: 'oportunidades:anexo_excluir', label: 'Excluir anexo' },
      { chave: 'oportunidades:pendencias', label: 'Abrir e resolver pendências' },
      { chave: 'oportunidades:deps', label: 'Consultar o bureau DEPS pelo card' },
      { chave: 'oportunidades:excluir', label: 'Excluir oportunidade' },
    ],
  },
  {
    chave: 'dashboard',
    label: 'Dashboard',
    page: 'dashboard',
    nota: 'Painel de indicadores da casa. Hoje, o comercial.',
    acoes: [
      { chave: 'dashboard:ver', label: 'Ver o painel', acesso: true },
    ],
  },
  {
    chave: 'projetos',
    label: 'Projetos',
    page: 'projetos',
    nota: 'Cadastro dos projetos da casa e o acompanhamento de cada um.',
    acoes: [
      { chave: 'projetos:ver', label: 'Ver os projetos', acesso: true },
      // As duas abas da página. As duas mostram a mesma carga de projetos,
      // então escondê-las é decisão de tela e não trava do servidor: quem tem
      // a página aberta continua podendo pedir a lista. A Planning tinha porta
      // própria enquanto guardava os objetivos da semana, que saíram.
      { chave: 'projetos:geral', label: 'Abrir a aba Geral',
        nota: 'A lista de projetos. Sem esta marca a página abre direto na Planning.',
        apenasUi: true },
      { chave: 'projetos:planning', label: 'Abrir a aba Planning',
        nota: 'O quadro da semana, projeto por projeto, e a reunião do comercial.',
        apenasUi: true },
      { chave: 'projetos:planning_editar', label: 'Arrumar a Planning',
        nota: 'Mudar a ordem das divisórias dos projetos.' },
      { chave: 'projetos:criar', label: 'Cadastrar projeto' },
      { chave: 'projetos:editar', label: 'Editar projeto e andamento' },
      { chave: 'projetos:excluir', label: 'Excluir projeto' },
    ],
  },
  {
    chave: 'tarefas',
    label: 'Tarefas',
    page: 'tarefas',
    nota: 'O trabalho dos projetos. A lista respeita a mesma regra dos projetos: '
      + 'membro só enxerga tarefa de projeto em que está na equipe.',
    acoes: [
      { chave: 'tarefas:ver', label: 'Ver o quadro de tarefas', acesso: true },
      { chave: 'tarefas:editar', label: 'Criar e editar tarefa' },
      { chave: 'tarefas:excluir', label: 'Excluir tarefa' },
      // Separada de `editar` de propósito: comentar é participar da conversa, e
      // não mexer na tarefa. Quem acompanha um projeto sem tocar no quadro
      // ainda precisa poder responder.
      { chave: 'tarefas:comentar', label: 'Comentar na tarefa' },
    ],
  },
  {
    chave: 'ferramentas',
    label: 'Ferramentas (hub)',
    page: 'ferramentas',
    nota: 'A página que lista as ferramentas. Cada uma delas vem aninhada aqui.',
    acoes: [
      { chave: 'ferramentas:ver', label: 'Abrir o hub de ferramentas', acesso: true },
      { chave: 'ferramentas:cadastrar', label: 'Cadastrar, editar e excluir ferramentas por link',
        nota: 'As de fora, que o card abre numa aba nova. As da casa são páginas do portal e não passam por aqui.' },
    ],
  },
  {
    chave: 'gerador',
    dentroDe: 'ferramentas',
    label: 'Gerador de Contratos',
    page: 'gerador-documentos',
    nota: 'Contratos a partir dos modelos da casa.',
    // `gerador:gerar` saiu junto com o gerador de propostas: sem endpoint de
    // geração, ela seria um checkbox que não tranca nada. Volta quando o
    // primeiro modelo de contrato virar documento.
    acoes: [
      { chave: 'gerador:ver', label: 'Abrir o gerador', acesso: true },
    ],
  },
  {
    chave: 'propostas',
    dentroDe: 'ferramentas',
    label: 'Gerador de Propostas',
    page: 'gerador-propostas',
    nota: 'A apresentação comercial da casa, montada a partir do modelo aprovado.',
    // A montagem acontece no navegador, então não há ação de servidor para
    // trancar - só a porta da página.
    acoes: [
      { chave: 'propostas:ver', label: 'Abrir o gerador', acesso: true },
    ],
  },
  {
    chave: 'cofre',
    dentroDe: 'ferramentas',
    label: 'Cofre de Senhas',
    page: 'cofre',
    nota: 'As senhas das ferramentas, do GitHub e dos servidores. Cadastrar é '
      + 'livre para quem tem a permissão de gravar; para ver, o portal manda um '
      + 'código ao e-mail da sessão e ele vale três minutos.',
    acoes: [
      { chave: 'cofre:ver', label: 'Abrir o cofre e ver as senhas', acesso: true },
      { chave: 'cofre:editar', label: 'Cadastrar e editar segredos' },
      { chave: 'cofre:excluir', label: 'Apagar segredos' },
      { chave: 'cofre:auditar', label: 'Ver quem acessou o cofre e quando' },
    ],
  },
  {
    chave: 'talentos',
    dentroDe: 'ferramentas',
    label: 'Banco de Talentos',
    page: 'talentos',
    nota: 'Quem já é da casa e quem quer ser, com a avaliação de cada um.',
    acoes: [
      { chave: 'talentos:ver', label: 'Abrir o banco de talentos', acesso: true },
      { chave: 'talentos:avaliar', label: 'Dar nota de competência' },
      { chave: 'talentos:editar', label: 'Cadastrar, editar e excluir interessados' },
      { chave: 'talentos:analisar', label: 'Analisar vaga com IA' },
      { chave: 'talentos:vitrine', label: 'Abrir vitrine de profissionais para um cliente',
        nota: 'A página sem login que mostra os selecionados de uma vaga, sem nome e sem contato.' },
    ],
  },
  {
    chave: 'configuracoes',
    label: 'Configurações',
    page: 'configuracoes',
    nota: 'A aba Usuários é do administrador do sistema, e o master só a lê. Não entra nesta matriz.',
    acoes: [
      { chave: 'configuracoes:ver', label: 'Abrir Configurações', acesso: true },
      { chave: 'configuracoes:etapas', label: 'Criar, editar, reordenar e excluir etapas dos pipelines' },
      { chave: 'configuracoes:notificacoes', label: 'Notificações por e-mail' },
      { chave: 'configuracoes:integracoes', label: 'Integrações e cofre de credenciais', nota: 'Dá acesso às chaves de API da casa.' },
    ],
  },
];

/** Toda chave válida do catálogo, achatada. */
export const CHAVES = new Set(CATALOGO.flatMap(g => g.acoes.map(a => a.chave)));

/** Página → chave que a destranca. Usado pelo menu, pelo ⌘K e pela rota. */
export const PERMISSAO_DA_PAGINA: Record<string, string> = Object.fromEntries(
  CATALOGO.filter(g => g.page).map(g => [g.page as string, g.acoes.find(a => a.acesso)?.chave ?? g.acoes[0].chave]),
);

/** Ação que qualquer sessão pode chamar (identidade, perfil, busca). */
export const LIVRE = '@livre';
/** Ação que só o administrador do sistema chama - a trava dela é o e-mail. */
export const SO_ADMIN = '@admin';
/**
 * Leitura da tela de Usuarios, que o master tambem alcanca: ele acompanha quem
 * tem acesso e o que cada papel abrange, sem poder mexer. Escrever continua
 * sendo so do dono do painel, pelo `SO_ADMIN`.
 */
export const SO_ADMIN_LEITURA = '@admin-leitura';

/**
 * Ação do servidor → permissão exigida. Array significa "qualquer uma delas"
 * (consulta compartilhada por telas diferentes, como a lista de cedentes que
 * alimenta os seletores de meia dúzia de páginas).
 *
 * Ação que não estiver aqui é **recusada** para `membro`: é de propósito, para
 * que uma ação nova não nasça liberada por esquecimento. Ao criar uma ação nova,
 * mapeie-a aqui - o teste de fumaça `_permissoes.test.mjs` acusa a que faltar.
 */
export const PERMISSAO_DA_ACAO: Record<string, string | string[]> = {
  // O cofre. Ler a lista já é `cofre:ver`, mesmo que o conteúdo saia cifrado:
  // título e categoria estão em claro, e eles sozinhos já dizem o que a casa
  // guarda e onde.
  cofre: 'cofre:ver',
  cofre_enviar_token: 'cofre:ver',
  cofre_abrir: 'cofre:ver',
  cofre_revelar: 'cofre:ver',
  cofre_acessos: 'cofre:auditar',
  salvar_segredo: 'cofre:editar',
  // As ferramentas de fora no hub: ler é de quem abre o hub.
  ferramentas_links: 'ferramentas:ver',
  salvar_ferramenta_link: 'ferramentas:cadastrar',
  excluir_ferramenta_link: 'ferramentas:cadastrar',
  excluir_segredo: 'cofre:excluir',
  // Alimenta as duas telas: quem vê tarefas precisa da mesma carga, e ela já
  // vem cortada por equipe no servidor.
  projetos: ['projetos:ver', 'tarefas:ver'],
  create_projeto: 'projetos:criar',
  update_projeto: 'projetos:editar',
  delete_projeto: 'projetos:excluir',
  add_projeto_arquivo: 'projetos:editar',
  delete_projeto_arquivo: 'projetos:editar',
  projeto_arquivo_base64: 'projetos:ver',
  etiquetar_projeto_arquivo: 'projetos:editar',
  create_cliente: 'projetos:criar',
  // A logo do cliente é parte da ficha dele: quem edita projeto troca a logo.
  salvar_logo_cliente: 'projetos:editar',
  remover_logo_cliente: 'projetos:editar',
  // Entregas e reuniões pendem do projeto: quem edita o projeto edita o
  // que está dentro dele. Ver o conteúdo da evidência é leitura.
  // A tela de Tarefas monta as colunas com esta lista, e Configurações a edita.
  tarefa_status_configs: ['tarefas:ver', 'configuracoes:ver'],
  tarefa_status_card_count: 'configuracoes:etapas',
  create_tarefa_status: 'configuracoes:etapas',
  update_tarefa_status: 'configuracoes:etapas',
  delete_tarefa_status: 'configuracoes:etapas',
  reorder_tarefa_statuses: 'configuracoes:etapas',
  set_entrada_tarefa_status: 'configuracoes:etapas',
  set_conversao_tarefa_status: 'configuracoes:etapas',
  toggle_desconsiderada_tarefa_status: 'configuracoes:etapas',
  toggle_collapsed_tarefa_status: 'configuracoes:etapas',
  tarefa_etiquetas: ['tarefas:ver', 'configuracoes:ver'],
  tarefa_subtarefas: 'tarefas:ver',
  tarefa_motivos_bloqueio: 'tarefas:ver',
  tarefa_motivo_anexo_base64: 'tarefas:ver',
  publicar_motivo_bloqueio: 'tarefas:comentar',
  editar_motivo_bloqueio: 'tarefas:comentar',
  excluir_motivo_bloqueio: 'tarefas:comentar',
  add_tarefa_subtarefa: 'tarefas:editar',
  atualizar_tarefa_subtarefa: 'tarefas:editar',
  excluir_tarefa_subtarefa: 'tarefas:editar',
  reordenar_tarefa_subtarefas: 'tarefas:editar',
  tarefa_etiqueta_uso: 'configuracoes:etapas',
  create_tarefa_etiqueta: 'configuracoes:etapas',
  update_tarefa_etiqueta: 'configuracoes:etapas',
  delete_tarefa_etiqueta: 'configuracoes:etapas',
  reorder_tarefa_etiquetas: 'configuracoes:etapas',
  set_etiquetas_por_papel: 'configuracoes:etapas',
  toggle_bloqueio_tarefa_etiqueta: 'configuracoes:etapas',
  // Publicar é decidir o que o cliente vê: mesma permissão de editar o projeto.
  // O painel de chamados também muda o que existe fora do portal.
  ativar_chamados_projeto: 'projetos:editar',
  desativar_chamados_projeto: 'projetos:editar',
  ordenar_planning: 'projetos:planning_editar',
  // Os acessos do projeto. Ler a senha e `projetos:ver` mais a equipe do
  // projeto, que e o mesmo corte do resto da ficha - e o guarda de equipe, do
  // outro lado, e quem recusa de verdade.
  salvar_projeto_acesso: 'projetos:editar',
  excluir_projeto_acesso: 'projetos:editar',
  projeto_acesso_senha: 'projetos:ver',
  salvar_tarefa: 'tarefas:editar',
  excluir_tarefa: 'tarefas:excluir',
  // As tarefas relacionadas: ver é leitura da ficha, ligar e desligar é edição.
  tarefa_relacionadas: 'tarefas:ver',
  relacionar_tarefas: 'tarefas:editar',
  // O diário e a conversa do card: ler é leitura de tarefa, escrever é a
  // permissão própria. Apagar entra em `comentar` porque o servidor limita a
  // quem escreveu, para todo papel.
  tarefa_atividade: 'tarefas:ver',
  // Quem abriu a tarefa: registra a visita de quem está logado e lê a lista.
  // Quem vê a tarefa vê quem a viu, como vê a conversa dela.
  registrar_visualizacao_tarefa: 'tarefas:ver',
  // O chamado do cliente por trás da tarefa, e os anexos dele: leitura de tarefa.
  chamado_da_tarefa: 'tarefas:ver',
  chamado_anexo_base64: 'tarefas:ver',
  tarefas_comentarios: 'tarefas:ver',
  tarefas_subtarefas: 'tarefas:ver',
  tarefa_comentario_anexo_base64: 'tarefas:ver',
  // As leituras do MCP: a lista com filtro e o mapa de projetos e entregas.
  // Mesma porta do quadro, e o mesmo corte de equipe dentro da consulta.
  tarefas_filtradas: 'tarefas:ver',
  tarefas_projetos: 'tarefas:ver',
  // O arquivo do quadro de Tarefas (concluídas e canceladas), que desce aos
  // poucos, e a descrição que a carga do quadro deixa de fora.
  tarefas_sob_demanda: 'tarefas:ver',
  add_tarefa_comentario: 'tarefas:comentar',
  // Responder ao cliente pelo chamado da tarefa é comentar, só que para fora;
  // apagar a resposta segue a mesma porta (o servidor limita a quem escreveu).
  // Abrir chamado por dentro cria a tarefa do chamado: é criar tarefa.
  abrir_chamado_cliente: 'tarefas:editar',
  tarefa_virar_chamado: 'tarefas:editar',
  responder_chamado_cliente: 'tarefas:comentar',
  editar_resposta_chamado_cliente: 'tarefas:comentar',
  apagar_resposta_chamado_cliente: 'tarefas:comentar',
  // O anexo sobe antes do comentário, pela mesma porta de comentar.
  subir_anexo_comentario: 'tarefas:comentar',
  excluir_tarefa_comentario: 'tarefas:comentar',
  // Editar é como apagar: o servidor ainda limita a quem escreveu.
  editar_tarefa_comentario: 'tarefas:comentar',
  // O joinha e participar da conversa, como comentar.
  joinha_tarefa_comentario: 'tarefas:comentar',
  salvar_entrega: 'projetos:editar',
  excluir_entrega: 'projetos:editar',
  add_entrega_evidencia: 'projetos:editar',
  excluir_entrega_evidencia: 'projetos:editar',
  entrega_evidencia_base64: 'projetos:ver',
  add_entrega_arquivo: 'projetos:editar',
  excluir_entrega_arquivo: 'projetos:editar',
  entrega_arquivo_base64: 'projetos:ver',
  definir_gestor_projeto: 'projetos:editar',
  fireflies_reunioes: ['projetos:editar', 'oportunidades:editar'],
  fireflies_gravacao: ['projetos:ver', 'oportunidades:ver'],
  fireflies_transcricao: ['projetos:ver', 'oportunidades:ver'],
  // O resumo de uma reunião da conta, como a transcrição: só leitura.
  fireflies_reuniao: ['projetos:ver', 'oportunidades:ver'],
  reunioes_dados: ['projetos:ver', 'oportunidades:ver'],
  // A lista das reuniões para o MCP: a própria ação corta pelo que a pessoa vê
  // (a equipe do projeto, o funil).
  reunioes_lista: ['projetos:ver', 'oportunidades:ver'],
  anexar_reuniao_fireflies: 'projetos:editar',
  vincular_reuniao: 'projetos:editar',
  registrar_reuniao_projeto: 'projetos:editar',
  excluir_reuniao_projeto: 'projetos:editar',
  anexar_reuniao_fireflies_oportunidade: 'oportunidades:editar',
  registrar_reuniao_oportunidade: 'oportunidades:editar',
  excluir_reuniao_oportunidade: 'oportunidades:editar',
  // O gerador de contratos. Registrar e ver o historico sao a mesma porta de
  // abrir o gerador: quem gera contrato pela casa ve o que a casa ja gerou, e
  // registrar e consequencia de gerar, nao um segundo poder.
  // O gerador de propostas: a lista de leads e o historico sao da porta do
  // gerador. Os campos de uma proposta abrem tambem pelo chip no card do funil.
  propostas_leads: 'propostas:ver',
  propostas_geradas: 'propostas:ver',
  registrar_proposta: 'propostas:ver',
  // A voz da apresentação narrada: quem monta a proposta gera a narração dela.
  narrar_trecho: 'propostas:ver',
  garantir_voz_proposta: 'propostas:ver',
  // Publica no hub de apresentações: o mesmo alcance de compartilhar o link.
  publicar_no_hub: 'propostas:ver',
  // Tirar a marca de rascunho é parte de gerar a proposta, e mora na mesma porta.
  proposta_deixa_de_ser_rascunho: 'propostas:ver',
  // Editar uma proposta do historico e a mesma porta de gera-la.
  atualizar_proposta: 'propostas:ver',
  salvar_proposta_como_nova: 'propostas:ver',
  // Versionar e apagar uma proposta do historico moram na mesma porta de
  // edita-la: quem pode reescrever a proposta pode tirar e duplicar a dele.
  criar_versao_proposta: 'propostas:ver',
  renomear_proposta: 'propostas:ver',
  // Mandar o link é mandar a proposta: a mesma porta de baixar o PDF dela.
  compartilhar_proposta: 'propostas:ver',
  banner_proposta: 'propostas:ver',
  // Subir uma proposta feita fora, e ler o arquivo dela: a mesma porta do
  // historico, onde ela mora.
  enviar_parte_proposta: 'propostas:ver',
  criar_proposta_externa: 'propostas:ver',
  ler_proposta_externa: 'propostas:ver',
  // O arquivo abre tambem pelo chip no card do funil, como os campos.
  proposta_arquivo_parte: ['propostas:ver', 'oportunidades:ver'],
  excluir_proposta: 'propostas:ver',
  proposta_dados: ['propostas:ver', 'oportunidades:ver'],
  contratos_gerados: 'gerador:ver',
  registrar_contrato: 'gerador:ver',

  // O inbox. Livre porque o recorte de quem ve o que acontece dentro da propria
  // consulta - cada fonte ja tem a sua regra la -, e marcar como lido so mexe na
  // linha de quem clicou.
  inbox: LIVRE,
  marcar_inbox_lido: LIVRE,
  limpar_inbox: LIVRE,

  // ── Sempre liberado ────────────────────────────────────────────────────────
  me: LIVRE,
  perfil: LIVRE,
  // Os números do ano de quem pergunta, e só os dele.
  retrospectiva: LIVRE,
  // O proprio cadastro: a acao so grava o de quem esta logado.
  salvar_perfil_cadastro: LIVRE,
  // O que falta no próprio cadastro, para o balão do menu.
  cadastro_situacao: LIVRE,
  // A privacidade e os arquivos do cadastro são sempre da pessoa da sessão; a
  // leitura do arquivo de outra pessoa confere a ficha dentro do handler.
  privacidade_estado: LIVRE,
  privacidade_decidir: LIVRE,
  enviar_parte_cadastro: LIVRE,
  anexar_arquivo_cadastro: LIVRE,
  remover_arquivo_cadastro: LIVRE,
  arquivo_cadastro_parte: LIVRE,
  // As fixadas de quem esta logado: cada acao so le e grava as da sessao, e
  // fixar confere se a tarefa e de um projeto que a pessoa alcanca.
  tarefas_fixadas: LIVRE,
  fixar_tarefa: LIVRE,
  // Lista de nomes e fotos do time, que alimenta os seletores de pessoas. Não
  // expõe nada além do que já aparece na equipe de um projeto.
  usuarios_notificaveis: LIVRE,
  // O mural da equipe é de todo mundo do portal: cada um lê o que escreveu e
  // onde foi marcado, e só mexe no que é seu. Quem confere a autoria e a
  // marcação é a própria ação.
  mural_notas: LIVRE,
  salvar_mural_nota: LIVRE,
  excluir_mural_nota: LIVRE,
  ver_mural_notas: LIVRE,
  reagir_mural_nota: LIVRE,
  quick_search: LIVRE, // o resultado é filtrado por permissão dentro do handler

  // ── Gestão de usuários e acessos ──────────────────────────────────────────
  usuarios: SO_ADMIN_LEITURA,
  // A ficha cadastral de uma pessoa, na mesma tela e com a mesma trava.
  usuario_cadastro: SO_ADMIN_LEITURA,
  // O cadastro de várias pessoas num arquivo só. O master lê uma ficha de cada
  // vez; levar todas embora é só do dono do painel.
  exportar_cadastros: SO_ADMIN,
  // A alocação (bloco 4 do cadastro) só a Sheep preenche.
  salvar_alocacao: SO_ADMIN_LEITURA,
  convidar_usuario: SO_ADMIN,
  definir_senha_usuario: SO_ADMIN,
  enviar_link_senha: SO_ADMIN,
  set_papel: SO_ADMIN,
  set_usuario_ativo: SO_ADMIN,
  // Liga e desliga o acesso à IA (MCP) de cada pessoa.
  set_usuario_ia: SO_ADMIN,
  // O MCP de quem o tem ligado. Livre no porteiro porque a trava não é de
  // papel, e sim a marca da pessoa, conferida dentro da ação - que responde a
  // quem não tem como se a ação não existisse.
  mcp_pedido: LIVRE,
  mcp_autorizar: LIVRE,
  mcp_conexoes: LIVRE,
  mcp_desconectar: LIVRE,
  // O token fixo de automação: a ação confere se a pessoa tem o MCP ligado.
  mcp_token_fixo: LIVRE,
  permissoes: SO_ADMIN_LEITURA,
  set_permissoes_papel: SO_ADMIN,

  // ── Oportunidades ──────────────────────────────────────────────────────────
  // Reportar é de qualquer sessão: quem usa o portal pode contar o que achou,
  // e uma permissão aqui só serviria para calar alguém.
  // O painel comercial lê o funil, mas a permissão é a do painel: quem tem
  // acesso ao Dashboard vê os números dele, e quem não tem não os vê nem
  // sabendo o nome da ação.
  painel_comercial: 'dashboard:ver',
  reportar: LIVRE,
  // A fila e os prints também são livres de chamar, mas o que elas devolvem
  // não é o mesmo para todo mundo: cada um recebe os relatos que escreveu, e
  // só o dono do painel recebe a fila inteira. O recorte é dentro da consulta
  // (ver `action === 'reportes'`), e não aqui - permissão diz quem pode
  // perguntar, não o que a resposta contém.
  reportes: LIVRE,
  reporte_print: LIVRE,
  // Mudar o andamento é do dono do painel. Ver o próprio andamento é de quem
  // reportou: sem isso, quem escreveu não saberia se aquilo virou alguma coisa.
  set_reporte_status: SO_ADMIN,
  // Reclassificar tambem: e arrumacao da fila, e a fila e do dono do painel.
  set_reporte_tipo: SO_ADMIN,
  // Corrigir e apagar o proprio chamado e de quem o escreveu, e nao de um papel:
  // livre de chamar, e a acao confere no banco se quem pede e o autor daquele
  // `id`. Permissao aqui diria "quem pode perguntar", e a pergunta e de todos -
  // o que muda e de qual chamado.
  editar_reporte: LIVRE,
  excluir_reporte: LIVRE,
  reabrir_reporte: LIVRE,
  board: 'oportunidades:ver',
  detail: 'oportunidades:ver',
  status_card_count: 'oportunidades:ver',
  get_oportunidade_files: 'oportunidades:ver',
  get_file_base64: 'oportunidades:ver',
  get_form_file_base64: 'oportunidades:ver',
  pendencias_by_oportunidade: 'oportunidades:ver',
  reuniao_oportunidade: 'oportunidades:ver',
  deps_by_oportunidade: 'oportunidades:ver',
  status_configs: ['oportunidades:ver', 'configuracoes:ver'],
  create_submission: 'oportunidades:criar',
  update_submission: 'oportunidades:editar',
  patch_submission: 'oportunidades:editar',
  move: 'oportunidades:mover',
  comment: 'oportunidades:comentar',
  // Apagar o próprio comentário é parte de comentar: o servidor limita ao autor.
  delete_comment: 'oportunidades:comentar',
  upload_file: 'oportunidades:anexar',
  rename_file: 'oportunidades:anexar',
  rename_form_file: 'oportunidades:anexar',
  update_arquivo_categoria: 'oportunidades:anexar',
  delete_file: 'oportunidades:anexo_excluir',
  delete_form_file: 'oportunidades:anexo_excluir',
  delete_stage_file: 'oportunidades:anexo_excluir',
  add_pendencias: 'oportunidades:pendencias',
  toggle_pendencia: 'oportunidades:pendencias',
  update_pendencia: 'oportunidades:pendencias',
  delete_pendencia: 'oportunidades:pendencias',
  save_oportunidade_deps: ['oportunidades:deps'],
  delete_submission: 'oportunidades:excluir',

  // ── Aceites & Anuências ───────────────────────────────────────────────────

  // ── Banco de talentos ─────────────────────────────────────────────────────
  talentos: 'talentos:ver',
  talento_notas: 'talentos:ver',
  salvar_talento_nota: 'talentos:avaliar',
  // O retorno da entrevista: ler e da mesma porta da ficha, escrever e de quem
  // avalia - dizer como a pessoa foi na conversa e avaliacao, e nao cadastro.
  talento_feedbacks: 'talentos:ver',
  salvar_talento_feedback: 'talentos:avaliar',
  excluir_talento_feedback: 'talentos:avaliar',
  ler_curriculo: 'talentos:editar',
  criar_talento_externo: 'talentos:editar',
  update_talento_externo: 'talentos:editar',
  delete_talento_externo: 'talentos:editar',
  // Ler o historico e ler o banco de talentos por outro caminho: mesma chave.
  // Quem gasta com uma analise nova precisa de `talentos:analisar`, que e a
  // permissao que tranca o endpoint proprio da analise.
  analises_vaga: 'talentos:ver',
  // A vitrine: ver as abertas é ver o banco; abrir, revisar e fechar uma pede a
  // permissão própria - é o gesto que mostra gente nossa a quem é de fora.
  vitrines: 'talentos:ver',
  vitrine: 'talentos:ver',
  criar_vitrine: 'talentos:vitrine',
  sincronizar_vitrine: 'talentos:vitrine',
  salvar_vitrine_perfil: 'talentos:vitrine',
  remover_vitrine_perfil: 'talentos:vitrine',
  revogar_vitrine: 'talentos:vitrine',
  excluir_vitrine: 'talentos:vitrine',
  analise_vaga: 'talentos:ver',

  // ── Análise de Crédito ────────────────────────────────────────────────────
  deps_config: ['oportunidades:ver', 'configuracoes:integracoes'],

  // ── Configurações ─────────────────────────────────────────────────────────
  create_status: 'configuracoes:etapas',
  update_status: 'configuracoes:etapas',
  delete_status: 'configuracoes:etapas',
  delete_status_with_move: 'configuracoes:etapas',
  reorder_statuses: 'configuracoes:etapas',
  set_conversion_status: 'configuracoes:etapas',
  set_entrada_status: 'configuracoes:etapas',
  toggle_excluded_status: 'configuracoes:etapas',
  toggle_requires_pendencia: 'configuracoes:etapas',
  toggle_always_collapsed: 'configuracoes:etapas',
  add_notificacao: 'configuracoes:notificacoes',
  remove_notificacao: 'configuracoes:notificacoes',
  add_nova_oportunidade_notif: 'configuracoes:notificacoes',
  remove_nova_oportunidade_notif: 'configuracoes:notificacoes',
  nova_oportunidade_notifs: 'configuracoes:notificacoes',
  anthropic_config: 'configuracoes:integracoes',
  anthropic_modelos: 'configuracoes:integracoes',
  fireflies_config: 'configuracoes:integracoes',
  github_hub_config: 'configuracoes:integracoes',
  cartesia_config: 'configuracoes:integracoes',
  save_cartesia_key: 'configuracoes:integracoes',
  remove_cartesia_key: 'configuracoes:integracoes',
  linkedin_config: 'configuracoes:integracoes',
  linkedin_contas: 'configuracoes:integracoes',
  save_linkedin_app: 'configuracoes:integracoes',
  linkedin_conectar: 'configuracoes:integracoes',
  linkedin_escolher: 'configuracoes:integracoes',
  linkedin_sincronizar: 'configuracoes:integracoes',
  remove_linkedin: 'configuracoes:integracoes',
  aws_config: 'configuracoes:integracoes',
  save_aws_key: 'configuracoes:integracoes',
  remove_aws_key: 'configuracoes:integracoes',
  save_fireflies_key: 'configuracoes:integracoes',
  save_github_hub_key: 'configuracoes:integracoes',
  resend_config: 'configuracoes:integracoes',
  save_resend_key: 'configuracoes:integracoes',
  set_resend_remetente: 'configuracoes:integracoes',
  remove_resend_key: 'configuracoes:integracoes',
  enviar_email_teste: 'configuracoes:integracoes',
  emails_enviados: 'configuracoes:integracoes',
  remove_fireflies_key: 'configuracoes:integracoes',
  remove_github_hub_key: 'configuracoes:integracoes',
  // O grupo do WhatsApp de cada projeto: ver com o projeto, trocar com a
  // edição dele. A lista de grupos só serve a quem troca.
  projeto_whatsapp: 'projetos:ver',
  // O hub do cliente: ver quem entra com o projeto, mudar com a edição dele.
  // Esconder uma tarefa do quadro do cliente é editar a tarefa.
  cliente_acessos: 'projetos:ver',
  incluir_cliente_acesso: 'projetos:editar',
  remover_cliente_acesso: 'projetos:editar',
  definir_quadro_cliente: 'projetos:editar',
  definir_visao_executiva: 'projetos:editar',
  tarefa_visivel_cliente: 'tarefas:ver',
  ocultar_tarefa_do_cliente: 'tarefas:editar',
  evolution_grupos: 'projetos:editar',
  salvar_projeto_whatsapp: 'projetos:editar',
  evolution_config: 'configuracoes:integracoes',
  evolution_estado: 'configuracoes:integracoes',
  save_evolution: 'configuracoes:integracoes',
  evolution_conectar: 'configuracoes:integracoes',
  evolution_teste: 'configuracoes:integracoes',
  remove_evolution: 'configuracoes:integracoes',
  save_anthropic_key: 'configuracoes:integracoes',
  remove_anthropic_key: 'configuracoes:integracoes',
};

// ─────────────────────────────────────────────────────────────────────────────
//  Persistência
// ─────────────────────────────────────────────────────────────────────────────

/** Papéis cuja matriz é editável. `master` e `admin` fazem tudo por definição. */
export const PAPEIS_COM_MATRIZ: Papel[] = ['membro'];

export async function ensurePermissoesSchema(
  ddl: (sql: string) => Promise<void>,
): Promise<void> {
  // Uma linha por permissão CONCEDIDA. Papel sem linha nenhuma e sem registro em
  // `papel_permissoes_meta` nunca foi configurado, e aí vale tudo (ver
  // `permissoesDoPapel`).
  await ddl(`
    CREATE TABLE IF NOT EXISTS papel_permissoes (
      papel TEXT NOT NULL,
      chave TEXT NOT NULL,
      PRIMARY KEY (papel, chave)
    )
  `);
  // Marca "este papel já foi configurado", e de quebra guarda quem mexeu por
  // último. Sem ela não haveria como distinguir "nunca configurado" de
  // "configurado sem nenhuma permissão".
  await ddl(`
    CREATE TABLE IF NOT EXISTS papel_permissoes_meta (
      papel              TEXT PRIMARY KEY,
      atualizado_em      TEXT NOT NULL,
      atualizado_por_id  TEXT,
      atualizado_por_nome TEXT
    )
  `);
}

/** Sentinela de "pode tudo", para master, admin e papel não configurado. */
export const TUDO = Symbol('permissoes:tudo');
export type Permissoes = Set<string> | typeof TUDO;

export interface MatrizPapel {
  configurado: boolean;
  chaves: string[];
  atualizado_em: string | null;
  atualizado_por_nome: string | null;
}

/** Cache curto: a matriz muda por ação humana, não por requisição. */
const CACHE_MS = 30_000;
const cache = new Map<string, { valor: MatrizPapel; expira: number }>();

export function invalidarCachePermissoes(papel?: string): void {
  if (papel) cache.delete(papel);
  else cache.clear();
}

export async function matrizDoPapel(db: Client, papel: string): Promise<MatrizPapel> {
  const agora = Date.now();
  const guardado = cache.get(papel);
  if (guardado && guardado.expira > agora) return guardado.valor;

  const [linhas, meta] = await Promise.all([
    db.execute({ sql: 'SELECT chave FROM papel_permissoes WHERE papel = ?', args: [papel] }),
    db.execute({ sql: 'SELECT atualizado_em, atualizado_por_nome FROM papel_permissoes_meta WHERE papel = ?', args: [papel] }),
  ]);
  const m = meta.rows[0] as Record<string, any> | undefined;
  const valor: MatrizPapel = {
    configurado: !!m,
    // Chave que saiu do catálogo (permissão renomeada) é descartada na leitura,
    // para não virar lixo permanente numa matriz salva anos atrás.
    chaves: linhas.rows.map(r => String(r.chave)).filter(c => CHAVES.has(c)),
    atualizado_em: m?.atualizado_em != null ? String(m.atualizado_em) : null,
    atualizado_por_nome: m?.atualizado_por_nome != null ? String(m.atualizado_por_nome) : null,
  };
  cache.set(papel, { valor, expira: agora + CACHE_MS });
  return valor;
}

/** O que o cliente faz no quadro do projeto dele (`api/_hub-cliente.ts`). O
 *  excluir vale só para a tarefa que ele criou: a regra mora na ação. */
export const PERMISSOES_DO_CLIENTE = ['tarefas:ver', 'tarefas:editar', 'tarefas:comentar', 'tarefas:excluir'];

/**
 * O que este usuário pode. `TUDO` para master, admin e para o papel que nunca
 * foi configurado.
 */
export async function permissoesDoUsuario(db: Client, usuario: UsuarioAdmin | null | undefined): Promise<Permissoes> {
  if (!usuario) return new Set();
  // O cliente no quadro dele: ver, mexer e conversar nas tarefas, e nada mais.
  // Fixo no código, e não na matriz do membro: o que a casa dá ao time não
  // pode, por tabela, virar acesso de quem é de fora.
  if (usuario.cliente) return new Set(PERMISSOES_DO_CLIENTE);
  // Pelo papel efetivo, e não pelo que veio no objeto: `rowToUsuario` já
  // normaliza, mas assim um `UsuarioAdmin` montado em qualquer outro ponto não
  // vira "pode tudo" só por trazer o papel escrito de outro jeito.
  if (papelEfetivo(usuario.email, usuario.papel) !== 'membro') return TUDO;
  const matriz = await matrizDoPapel(db, 'membro');
  if (!matriz.configurado) return TUDO;
  return new Set(matriz.chaves);
}

export function pode(perm: Permissoes, chave: string | string[]): boolean {
  if (perm === TUDO) return true;
  const lista = Array.isArray(chave) ? chave : [chave];
  return lista.some(c => perm.has(c));
}

/**
 * A ação pode rodar? `SO_ADMIN` é resolvido por quem chama (a trava dele é o
 * e-mail, não a matriz). Ação fora do mapa é recusada de propósito.
 */
export function podeAcao(perm: Permissoes, acao: string): boolean {
  if (perm === TUDO) return true;
  const exigida = PERMISSAO_DA_ACAO[acao];
  if (exigida === LIVRE) return true;
  if (exigida === undefined || exigida === SO_ADMIN || exigida === SO_ADMIN_LEITURA) return false;
  return pode(perm, exigida);
}

export async function salvarMatrizPapel(
  db: Client,
  papel: string,
  chaves: string[],
  usuario: UsuarioAdmin | null | undefined,
): Promise<MatrizPapel> {
  const validas = [...new Set(chaves.filter(c => CHAVES.has(c)))];
  const agora = new Date().toISOString();

  await db.execute({ sql: 'DELETE FROM papel_permissoes WHERE papel = ?', args: [papel] });
  // Um INSERT por chave seria uma ida ao banco por checkbox. Um só, com os
  // valores em lote, é uma ida - importa porque o Turso é remoto.
  if (validas.length) {
    await db.execute({
      sql: `INSERT INTO papel_permissoes (papel, chave) VALUES ${validas.map(() => '(?, ?)').join(', ')}`,
      args: validas.flatMap(c => [papel, c]),
    });
  }
  await db.execute({
    sql: `INSERT INTO papel_permissoes_meta (papel, atualizado_em, atualizado_por_id, atualizado_por_nome)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(papel) DO UPDATE SET
            atualizado_em = excluded.atualizado_em,
            atualizado_por_id = excluded.atualizado_por_id,
            atualizado_por_nome = excluded.atualizado_por_nome`,
    args: [papel, agora, usuario?.id ?? null, usuario?.nome ?? null],
  });

  invalidarCachePermissoes(papel);
  return {
    configurado: true,
    chaves: validas,
    atualizado_em: agora,
    atualizado_por_nome: usuario?.nome ?? null,
  };
}

/**
 * Porteiro dos endpoints próprios (liquidez, relatórios, DEPS, IA, gerador,
 * D4Sign). Devolve `null` quando pode passar, ou o corpo do 403.
 *
 * O `/api/admin-data` tem o porteiro no despacho, que cobre as 115 ações de uma
 * vez; estes endpoints são handlers separados, então cada um chama aqui. Sem
 * isso a matriz seria contornável indo direto na rota - e as rotas caras (DEPS,
 * IA) são justamente as que mais importa trancar.
 */
/** Exige a permissão da ferramenta **e** a do hub que a contém. Uma ferramenta
 *  vive dentro de Ferramentas: quem não abre o hub não deveria alcançar o que
 *  está nele, e desmarcar "Ferramentas" bastar é a leitura natural da tela. */
export async function exigirFerramenta(
  db: Client,
  usuario: UsuarioAdmin | null | undefined,
  chave: string,
): Promise<{ status: number; body: any } | null> {
  const perm = await permissoesDoUsuario(db, usuario);
  if (!pode(perm, 'ferramentas:ver')) return negado('ferramentas:ver');
  return pode(perm, chave) ? null : negado(chave);
}

export async function exigir(
  db: Client,
  usuario: UsuarioAdmin | null | undefined,
  chave: string | string[],
): Promise<{ status: number; body: any } | null> {
  const perm = await permissoesDoUsuario(db, usuario);
  return pode(perm, chave) ? null : negado(chave);
}

/** Recusa padrão de permissão. Diz o que faltou, sem inventar detalhe interno. */
export function negado(chave?: string | string[]) {
  const qual = Array.isArray(chave) ? chave[0] : chave;
  return {
    status: 403,
    body: {
      error: 'Seu perfil não tem acesso a esta ação. Fale com quem administra o painel.',
      permissao: qual ?? null,
    },
  };
}
