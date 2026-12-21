// ─────────────────────────────────────────────────────────────────────────────
//  Os textos que o número da casa manda no WhatsApp.
//
//  Moram aqui, e não ao lado de quem envia, porque é o único lugar do portal
//  além das mensagens ao Slack em que emoji é permitido (ver CLAUDE.md): no
//  WhatsApp o ícone é convenção nativa e ajuda a ler a mensagem de relance
//  num grupo cheio. Fora deste arquivo, a regra continua valendo.
//
//  A formatação é a do próprio WhatsApp: *negrito*.
// ─────────────────────────────────────────────────────────────────────────────

/** O tipo do chamado, como aparece na mensagem. Sem tipo, o título vai sozinho. */
const TIPO: Record<string, string> = {
  bug: '🐞 Bug',
  melhoria: '✨ Melhoria',
};

/** O aviso de chamado concluído, para o grupo do cliente:
 *
 *    ✅ *Chamado nº 122 concluído*
 *
 *    🐞 Bug: Diferença total do pedido e total nota
 *    👤 Aberto por Vanda em 17/11/2026
 *
 *    🔗 Acompanhe no painel: https://...
 */
export function mensagemDeChamadoConcluido(c: {
  numero: number | string;
  titulo: string;
  tipo: string | null;
  solicitante: string;
  /** O dia do pedido, já em dd/mm/aaaa. */
  dia: string;
  /** O link do painel de chamados do projeto, quando houver. */
  painel: string | null;
}): string {
  const tipo = c.tipo ? TIPO[c.tipo] : undefined;
  return [
    `✅ *Chamado nº ${c.numero} concluído*`,
    '',
    tipo ? `${tipo}: ${c.titulo}` : `📝 ${c.titulo}`,
    `👤 Aberto por ${c.solicitante} em ${c.dia}`,
    ...(c.painel ? ['', `🔗 Acompanhe no painel: ${c.painel}`] : []),
  ].join('\n');
}

/** Texto que veio de cadastro ou de formulário: sem as marcas do WhatsApp e numa
 *  linha só, ele não desarruma a mensagem. */
const limpo = (t: string) => t.replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();

/** O aviso de oportunidade nova, no privado de quem acompanha o funil:
 *
 *    🎯 *Novo lead do LinkedIn*
 *
 *    🏢 Padaria Exemplo
 *    👤 Maria Souza
 *
 *    🔗 Abrir no portal: https://...
 *
 *  O telefone e o e-mail do contato ficam no portal: a conversa do WhatsApp não
 *  é lugar de guardar dado de cliente. */
export function mensagemDeOportunidadeNova(o: {
  novas: { empresa: string; contato: string | null; origem: string | null; interesse?: string | null }[];
  /** Quem cadastrou à mão. Nulo quando veio do LinkedIn. */
  autor: string | null;
  link: string;
}): string {
  const [uma] = o.novas;
  if (o.novas.length > 1) {
    const vistas = o.novas.slice(0, 10);
    const resto = o.novas.length - vistas.length;
    return [
      `🎯 *${o.novas.length} novos leads do LinkedIn*`,
      '',
      ...vistas.map(n => `🏢 ${limpo(n.empresa)}${n.contato ? ` (${limpo(n.contato)})` : ''}`),
      ...(resto ? [`e mais ${resto}`] : []),
      '',
      `🔗 Abrir o funil: ${o.link}`,
    ].join('\n');
  }
  return [
    o.autor ? '🎯 *Nova oportunidade no funil*' : '🎯 *Novo lead do LinkedIn*',
    '',
    `🏢 ${limpo(uma.empresa)}`,
    ...(uma.contato ? [`👤 ${limpo(uma.contato)}`] : []),
    ...(uma.interesse ? [`💡 Interesse: ${limpo(uma.interesse)}`] : []),
    ...(o.autor && uma.origem ? [`📍 Origem: ${limpo(uma.origem)}`] : []),
    ...(o.autor ? [`✍️ Cadastrada por ${limpo(o.autor)}`] : []),
    '',
    `🔗 Abrir no portal: ${o.link}`,
  ].join('\n');
}

/** O aviso de acesso à IA liberado, no privado da pessoa, com a configuração.
 *
 *  Mais curto que o e-mail: traz os dois caminhos mais usados e manda ao e-mail
 *  para o resto. O endereço e o comando vão em linha própria, em letra de
 *  máquina, que é o que o WhatsApp deixa copiar com um toque. E diz com quem
 *  falar, porque o agente deste número só responde a quem ele conhece: uma
 *  dúvida mandada aqui ficaria sem resposta. */
export function mensagemDeIaLiberada(a: {
  nome: string;
  quemLiberou: string | null;
  /** O endereço do MCP. */
  endereco: string;
  comando: string;
  perfil: string;
}): string {
  const primeiro = limpo(a.nome).split(/\s+/)[0];
  const quem = a.quemLiberou ? limpo(a.quemLiberou) : '';
  return [
    '🤖 *Sua IA já pode acessar o Portal Sheep*',
    '',
    `Olá${primeiro ? `, ${primeiro}` : ''}! ${quem ? `${quem} liberou` : 'Foi liberado'} o seu acesso. Agora o seu aplicativo de IA consulta e atualiza projetos e tarefas do portal, com as mesmas permissões que você já tem.`,
    '',
    '🔗 *Endereço para conectar*',
    '```' + a.endereco + '```',
    '',
    '💻 *Claude, no site ou no computador*',
    '1. Abra claude.ai/customize/connectors',
    '2. Clique em *+ Add* e em *Add custom connector*',
    '3. Cole o endereço, clique em *Continue* e em *Add*',
    '4. Clique em *Connect*, entre no portal e confirme em *Conectar*',
    '_Em conta Team ou Enterprise, só o dono da organização adiciona. Se o conector já estiver na lista, basta o Connect._',
    '',
    '⌨️ *Claude Code*',
    '1. Rode no terminal:',
    '```' + a.comando + '```',
    '2. Abra o Claude Code, digite */mcp*, escolha *portal-sheep* e entre',
    '',
    `✅ Para testar, pergunte: "Quais são as minhas tarefas no Portal Sheep?"`,
    '',
    `📧 O passo a passo completo, com o Cursor, está no seu e-mail. O endereço também fica no seu Perfil: ${a.perfil}`,
    '',
    `Dúvidas? Fale com ${quem || 'quem cuida do portal'}. Esta mensagem é automática.`,
  ].join('\n');
}
