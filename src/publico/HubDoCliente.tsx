// ─────────────────────────────────────────────────────────────────────────────
//  O hub do cliente: a entrada por e-mail, as peças que o painel de chamados
//  usa e a lista de projetos de quem entrou (`/cliente`).
//
//  O cliente não é usuário do portal. Ele entra com o e-mail que a casa
//  cadastrou na ficha do projeto e um código de seis dígitos que chega nele, e
//  a sessão que nasce daí vale só para o hub (`x-cliente-sessao`). Quem decide
//  o que ele vê é o servidor (`api/_hub-cliente.ts`): esta tela só desenha o
//  que chegou, e o que não pode ser visto nem chega.
//
//  Como o painel de chamados, mora fora de `src/admin` e nada daqui importa de
//  lá: quem abre o hub não baixa o código do portal.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconAlert, IconChevronRight, IconSpinner } from '../components/icons';
import { marcaDoCliente } from '../lib/marcas';
import { useMarcas } from '../lib/useMarcas';

// ── A sessão ────────────────────────────────────────────────────────────────
//  Uma só para todos os projetos do mesmo e-mail, e separada da do portal de
//  dentro (`dux_admin_token`): são portas diferentes.
const CHAVE_SESSAO = 'sheep_cliente_sessao';

export function sessaoDoCliente(): string | null {
  try { return localStorage.getItem(CHAVE_SESSAO); } catch { return null; }
}
function gravarSessao(token: string) {
  try { localStorage.setItem(CHAVE_SESSAO, token); } catch { /* sem armazenamento: vale até fechar a aba */ }
}
function apagarSessao() {
  try { localStorage.removeItem(CHAVE_SESSAO); } catch { /* nada a apagar */ }
}

/** O `fetch` do cliente: com a sessão no cabeçalho, quando houver. */
export function buscarComSessao(url: string, init: RequestInit = {}): Promise<Response> {
  const sessao = sessaoDoCliente();
  return fetch(url, {
    ...init,
    headers: { ...(init.headers ?? {}), ...(sessao ? { 'x-cliente-sessao': sessao } : {}) },
  });
}

const HUB = '/api/projeto-publico?modo=hub';

export interface ProjetoDoHub { token: string; nome: string; cliente: string | null }

// ── A entrada ───────────────────────────────────────────────────────────────
/**
 * O e-mail e depois o código, no mesmo cartão. A segunda etapa troca a
 * primeira no lugar (`.troca`), sem pular de posição. O código vale dez
 * minutos; pedir outro mata o anterior.
 */
export function EntradaDoCliente({ projeto, token, onEntrou }: {
  /** O projeto do link, quando a pessoa veio por ele: o cartão diz onde ela
   *  está entrando. Sem ele, é a entrada geral do hub. */
  projeto?: { nome: string; cliente: string | null } | null;
  /** O token do painel, quando a pessoa veio pelo link: o código só sai para
   *  quem tem acesso àquele projeto. */
  token?: string;
  onEntrou: (r: { email: string; projetos: ProjetoDoHub[] }) => void;
}) {
  const [etapa, setEtapa] = useState<'email' | 'codigo'>('email');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const campoEmail = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (etapa === 'codigo' ? campoCodigo : campoEmail).current?.focus();
  }, [etapa]);

  async function pedirCodigo() {
    const limpo = email.trim();
    if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(limpo)) { setErro('Confira o e-mail.'); return; }
    setIndo(true);
    setErro(null);
    try {
      const r = await fetch(`${HUB}&acao=codigo`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: limpo, ...(token ? { token } : {}) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.error ?? 'Não foi possível mandar o código. Tente de novo.'); return; }
      setAviso(`Mandamos o código para ${limpo}. Ele vale ${d?.minutos ?? 10} minutos.`);
      setCodigo('');
      setEtapa('codigo');
    } catch {
      setErro('A conexão falhou. Tente de novo.');
    } finally {
      setIndo(false);
    }
  }

  async function entrar(valor = codigo) {
    const digitos = valor.replace(/\D/g, '');
    if (digitos.length !== 6) { setErro('Digite os seis dígitos do código.'); return; }
    setIndo(true);
    setErro(null);
    try {
      const r = await fetch(`${HUB}&acao=entrar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), codigo: digitos }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setErro(d?.error ?? 'Não foi possível entrar. Tente de novo.');
        if (d?.vencido) setCodigo('');
        return;
      }
      gravarSessao(String(d.sessao));
      onEntrou({ email: String(d.email), projetos: (d.projetos ?? []) as ProjetoDoHub[] });
    } catch {
      setErro('A conexão falhou. Tente de novo.');
    } finally {
      setIndo(false);
    }
  }

  return (
    <section className="hub-entrada surge" aria-label="Entrar no acompanhamento">
      <p className="hub-entrada-rotulo">Acompanhamento do projeto</p>
      <h2 className="hub-entrada-titulo">{projeto?.nome ?? 'Entre com o seu e-mail'}</h2>
      <div className="troca" key={etapa}>
        {etapa === 'email' ? (
          <form className="hub-entrada-form" onSubmit={e => { e.preventDefault(); void pedirCodigo(); }}>
            <p className="hub-entrada-texto">
              Use o e-mail que a Sheep cadastrou para você. Mandamos um código de acesso para ele, sem senha.
            </p>
            <label className="form-label" htmlFor="hub-email">Seu e-mail</label>
            <input ref={campoEmail} id="hub-email" className="form-input" type="email" autoComplete="email"
              inputMode="email" value={email} placeholder="nome@empresa.com.br"
              onChange={e => { setEmail(e.target.value); setErro(null); }} />
            <button type="submit" className="btn btn-primary hub-entrada-botao" disabled={indo || !email.trim()}>
              {indo && <IconSpinner size={13} />} Receber código
            </button>
          </form>
        ) : (
          <form className="hub-entrada-form" onSubmit={e => { e.preventDefault(); void entrar(); }}>
            {aviso && <p className="hub-entrada-texto">{aviso}</p>}
            <label className="form-label" htmlFor="hub-codigo">Código de acesso</label>
            <input ref={campoCodigo} id="hub-codigo" className="form-input hub-codigo" inputMode="numeric"
              autoComplete="one-time-code" maxLength={6} value={codigo} placeholder="000000"
              onChange={e => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCodigo(v);
                setErro(null);
                // Os seis dígitos completos já entram: colar o código do
                // e-mail é o gesto mais comum, e o botão ali seria um passo a mais.
                if (v.length === 6 && !indo) void entrar(v);
              }} />
            <button type="submit" className="btn btn-primary hub-entrada-botao" disabled={indo || codigo.length !== 6}>
              {indo && <IconSpinner size={13} />} Entrar
            </button>
            <div className="hub-entrada-links">
              <button type="button" className="admin-toolbar-limpar" disabled={indo}
                onClick={() => { setEtapa('email'); setErro(null); }}>Trocar e-mail</button>
              <button type="button" className="admin-toolbar-limpar" disabled={indo}
                onClick={() => void pedirCodigo()}>Mandar outro código</button>
            </div>
          </form>
        )}
      </div>
      {erro && <p className="hub-entrada-erro surge" role="alert"><IconAlert size={13} /> {erro}</p>}
    </section>
  );
}

// ── As caras e o quadro ─────────────────────────────────────────────────────
//  O quadro mora em `QuadroDoCliente.tsx`, que carrega sob demanda: quem só
//  tem chamados não baixa a ficha de tarefa. Aqui ficam as peças que o painel
//  de chamados também usa.

/** O resumo do quadro, para a faixa do alto. */
export interface ResumoDoQuadro { abertos: number; atrasados: number }

const iniciaisDe = (nome: string) => nome.trim().split(/\s+/).filter(Boolean)
  .map((p, i, l) => (i === 0 || i === l.length - 1 ? p[0] : '')).join('').toUpperCase().slice(0, 2) || '?';

/** O rosto de quem é da casa: a foto, ou as iniciais no amarelo da marca. */
export function Rosto({ nome, foto, tamanho = 22 }: { nome: string; foto: string | null; tamanho?: number }) {
  const [falhou, setFalhou] = useState(false);
  const medida = { width: tamanho, height: tamanho };
  if (foto && !falhou) {
    return <img className="hub-rosto" src={foto} alt="" title={nome} referrerPolicy="no-referrer" loading="lazy"
      decoding="async" style={medida} onError={() => setFalhou(true)} />;
  }
  return (
    <span className="hub-rosto hub-rosto-vazio" title={nome} aria-hidden="true"
      style={{ ...medida, fontSize: Math.round(tamanho * 0.43) }}>{iniciaisDe(nome)}</span>
  );
}

/** As caras da equipe, uma sobre a outra, como na faixa da tela de Tarefas. */
export function FileiraDeRostos({ pessoas }: { pessoas: { nome: string; foto_url: string | null }[] }) {
  const mostra = pessoas.slice(0, 4);
  const resto = pessoas.length - mostra.length;
  return (
    <span className="fileira-caras" style={{ ['--cara' as string]: '22px' }}>
      {mostra.map(p => <span key={p.nome} className="fileira-cara"><Rosto nome={p.nome} foto={p.foto_url} /></span>)}
      {resto > 0 && <span className="fileira-cara fileira-mais">+{resto}</span>}
    </span>
  );
}

// ── /cliente ────────────────────────────────────────────────────────────────
/**
 * A entrada geral do hub: o endereço que serve para qualquer projeto. Sem
 * sessão, pede o e-mail; com ela, mostra os projetos daquele e-mail, e com um
 * só vai direto para ele.
 */
export default function PortalDoCliente() {
  // Pinta de novo quando chega a logo que o cliente ganhou pelo portal.
  useMarcas();
  const [estado, setEstado] = useState<
    { fase: 'conferindo' } | { fase: 'entrada' } | { fase: 'lista'; email: string; projetos: ProjetoDoHub[] }
  >({ fase: sessaoDoCliente() ? 'conferindo' : 'entrada' });

  const abrir = (p: ProjetoDoHub) => { window.location.href = `/chamados/${p.token}`; };
  const mostrar = useCallback((email: string, projetos: ProjetoDoHub[], direto: boolean) => {
    if (direto && projetos.length === 1) { abrir(projetos[0]); return; }
    setEstado({ fase: 'lista', email, projetos });
  }, []);

  useEffect(() => {
    document.title = 'Acompanhamento | Sheep Technology';
    if (estado.fase !== 'conferindo') return;
    buscarComSessao(`${HUB}&acao=projetos`).then(async r => {
      const d = await r.json().catch(() => null);
      if (!r.ok) { apagarSessao(); setEstado({ fase: 'entrada' }); return; }
      mostrar(String(d.email), (d.projetos ?? []) as ProjetoDoHub[], true);
    }).catch(() => setEstado({ fase: 'entrada' }));
  }, [estado.fase, mostrar]);

  return (
    <div className="chm-pagina">
      <div className="chm-centro hub-centro-entrada">
        <img src="/logo-sheep.png" alt="Sheep Technology" className="brand-logo hub-logo" />
        {estado.fase === 'conferindo' && <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>}
        {estado.fase === 'entrada' && <EntradaDoCliente onEntrou={r => mostrar(r.email, r.projetos, true)} />}
        {estado.fase === 'lista' && (
          <section className="hub-entrada surge" aria-label="Seus projetos">
            <p className="hub-entrada-rotulo">Acompanhamento</p>
            <h2 className="hub-entrada-titulo">Seus projetos</h2>
            {estado.projetos.length === 0 ? (
              <p className="hub-entrada-texto">Este e-mail não tem mais acesso a nenhum projeto.</p>
            ) : (
              <ul className="hub-projetos lista-anima">
                {estado.projetos.map(p => {
                  const marca = marcaDoCliente(p.cliente);
                  return (
                    <li key={p.token}>
                      <button type="button" className="hub-projeto" onClick={() => abrir(p)}>
                        <span className="hub-projeto-textos">
                          <strong>{p.nome}</strong>
                          {p.cliente && <span>{marca?.nome ?? p.cliente}</span>}
                        </span>
                        <IconChevronRight size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
