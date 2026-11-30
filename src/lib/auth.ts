// ─────────────────────────────────────────────────────────────────────────────
//  Quem está logado no portal de dentro: o contrato e o gancho.
//
//  Mora aqui, e não no `AdminApp`, pelo mesmo motivo do `lib/toast`: a ficha de
//  tarefa também abre no quadro do cliente, fora do portal, e uma peça dela que
//  pedisse o gancho ao `AdminApp` levaria o portal inteiro junto. Fora da casca
//  o contexto responde o padrão (ninguém logado), e a peça segue funcionando.
//
//  O `AdminApp` continua sendo quem monta o provedor.
// ─────────────────────────────────────────────────────────────────────────────
import { createContext, useContext } from 'react';
import { criarPode, type Pode } from '../admin/papeis';

/** Quem está logado. Nulo só até a ação `me` responder: toda sessão tem dono. */
export interface UsuarioSessao {
  id: string;
  email: string;
  nome: string;
  foto_url: string | null;
  papel: string;
  /** Só vem, e só como `true`, para quem tem o MCP ligado. */
  mcp?: true;
}

interface AuthCtx {
  onSessionExpired: () => void;
  usuario: UsuarioSessao | null;
  /** Teste de permissão da sessão. Ver `criarPode` - responde `true` enquanto o
   *  `me` não voltou, para o menu não piscar cheio e esvaziar. */
  pode: Pode;
}

/** Exportado pelo mesmo motivo do `ToastContext`: página montada fora da casca
 *  - numa bancada, num teste - precisa de quem responda pelo `pode`, e sem o
 *  contexto à mão a única saída seria montar o portal inteiro com sessão. */
export const AuthContext = createContext<AuthCtx>({
  onSessionExpired: () => {},
  usuario: null,
  pode: criarPode(null),
});

export function useAuth() { return useContext(AuthContext); }
