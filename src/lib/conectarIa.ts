/** O comando que liga o Claude Code ao portal. Um só para o Perfil e para o
 *  e-mail de liberação. Com `--scope user` ele vale em qualquer pasta: sem isso,
 *  o Claude Code guarda a conexão só para o projeto em que o comando rodou. */
export const comandoDoClaudeCode = (endereco: string): string =>
  `claude mcp add --transport http --scope user portal-sheep ${endereco}`;
