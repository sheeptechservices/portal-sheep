// ─────────────────────────────────────────────────────────────────────────────
//  O LinkedIn na tela de Integrações: os leads dos formulários no funil.
//
//  São três passos, e cada um só aparece quando o anterior está de pé: as
//  chaves do aplicativo, a autorização da conta (que acontece no site deles, e
//  volta para cá) e as contas de onde os leads vêm. A escolha das contas é
//  obrigatória: quem administra a página de um cliente não pode ver os leads
//  dele caírem no funil da casa.
//
//  O segredo só vai: o servidor nunca o devolve.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useState } from 'react';
import { useToast } from './AdminApp';
import { Dialogo } from '../components/Dialogo';
import { SegSwitch } from '../components/SegSwitch';
import {
  IconAlert, IconCheck, IconClipboard, IconEye, IconEyeOff, IconLink, IconRefresh, IconSpinner,
} from '../components/icons';
import { dia, tempoRelativo } from '../lib/datas';

type Api = (path: string, method?: string, body?: unknown) => Promise<any>;

interface Conta { urn: string; nome: string; tipo: 'anuncios' | 'pagina' }

/** O que a leitura do LinkedIn devolve: a tabela usa o resumo, o cartão o resto. */
export interface DadosLinkedin {
  tem_app: boolean;
  conectado: boolean;
  vencido?: boolean;
  /** Há uma autorização aberta no LinkedIn que ainda não voltou. */
  pendente?: boolean;
  client_id?: string;
  /** O endereço que precisa estar cadastrado no aplicativo do LinkedIn. */
  retorno?: string;
  expira_em?: string | null;
  renova?: boolean;
  contas: Conta[];
  /** Os avisos do LinkedIn estão de pé: o lead chega na hora. */
  na_hora?: boolean;
  erro?: string | null;
  ultima_em?: string | null;
  total: number;
  updated_at?: string | null;
}

const NOME_DO_TIPO = { anuncios: 'Conta de anúncios', pagina: 'Página da empresa' } as const;

export function LinkedinIntegrationCard({ api, dados, onDados }: {
  api: Api;
  dados: DadosLinkedin | null;
  onDados: (d: DadosLinkedin) => void;
}) {
  const { toast } = useToast();
  const [clientId, setClientId] = useState(dados?.client_id ?? '');
  const [segredo, setSegredo] = useState('');
  const [verSegredo, setVerSegredo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [conectando, setConectando] = useState(false);
  /** A autorização foi aberta na outra aba e ainda não voltou. */
  const [esperando, setEsperando] = useState(false);
  const [removendo, setRemovendo] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [erroContas, setErroContas] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set((dados?.contas ?? []).map(c => c.urn)));
  const [desde, setDesde] = useState<'novos' | '30' | 'tudo'>('novos');
  const [gravando, setGravando] = useState(false);
  const [buscando, setBuscando] = useState(false);

  const temApp = !!dados?.tem_app;
  const conectado = !!dados?.conectado;

  // A leitura da tabela pode chegar depois de a linha abrir.
  useEffect(() => {
    if (dados?.client_id) setClientId(v => v || dados.client_id!);
  }, [dados?.client_id]);
  const escolhidas = (dados?.contas ?? []).map(c => c.urn).join(',');
  useEffect(() => { setMarcadas(new Set(escolhidas ? escolhidas.split(',') : [])); }, [escolhidas]);

  const lerContas = useCallback(async () => {
    setErroContas(null);
    const r = await api('?action=linkedin_contas').catch(() => null);
    if (!r || r.error) { setErroContas(r?.error ?? 'A conexão caiu. Tente de novo.'); return; }
    setContas(r.contas ?? []);
    setErroContas(r.aviso ?? null);
  }, [api]);
  useEffect(() => { if (conectado) void lerContas(); }, [conectado, lerContas]);

  // As chaves mudaram em relação ao que está gravado: conectar com as antigas
  // seria autorizar outro aplicativo.
  const chavesMudaram = !!segredo.trim() || clientId.trim() !== (dados?.client_id ?? '');
  const podeSalvar = !!clientId.trim() && chavesMudaram
    && (!!segredo.trim() || clientId.trim() === dados?.client_id);

  async function salvar() {
    if (!podeSalvar || salvando) return;
    setSalvando(true);
    const r = await api('', 'POST', {
      action: 'save_linkedin_app', client_id: clientId.trim(), client_secret: segredo.trim() || undefined,
    }).catch(() => null);
    setSalvando(false);
    if (!r || r.error) {
      toast('error', 'Não foi possível salvar', r?.error ?? 'A conexão caiu. Tente de novo.');
      return;
    }
    setSegredo('');
    onDados(r);
    toast('success', 'Chaves salvas', 'Agora conecte a sua conta do LinkedIn.');
  }

  /** A autorização acontece no site do LinkedIn, em outra aba, que volta para o
   *  portal quando termina. */
  async function conectar() {
    // A aba nasce no clique, ainda vazia: aberta só depois da resposta, o
    // navegador a trataria como janela que ninguém pediu e a bloquearia.
    const aba = window.open('', '_blank');
    // O site deles não precisa alcançar esta página.
    if (aba) aba.opener = null;
    setConectando(true);
    const r = await api('', 'POST', { action: 'linkedin_conectar' }).catch(() => null);
    setConectando(false);
    if (!r?.url) {
      aba?.close();
      toast('error', 'Não foi possível conectar', r?.error ?? 'A conexão caiu. Tente de novo.');
      return;
    }
    setEsperando(true);
    // Bloqueada mesmo assim, ou fechada antes da hora: vai nesta aba.
    if (aba && !aba.closed) aba.location.href = r.url;
    else window.location.assign(r.url);
  }

  // Quem autorizou na outra aba e volta a esta encontra o cartão em dia, sem
  // recarregar. A leitura só roda enquanto há uma autorização pendente.
  useEffect(() => {
    if (!esperando) return;
    let vivo = true;
    const conferir = async () => {
      if (document.visibilityState !== 'visible') return;
      const d = await api('?action=linkedin_config').catch(() => null);
      if (!vivo || !Array.isArray(d?.contas)) return;
      onDados(d);
      if (d.pendente) return;
      setEsperando(false);
      if (d.conectado && !d.erro) toast('success', 'LinkedIn conectado', 'Agora escolha de quais contas vêm os leads.');
    };
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('focus', conferir);
    return () => {
      vivo = false;
      document.removeEventListener('visibilitychange', conferir);
      window.removeEventListener('focus', conferir);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esperando, api]);

  async function copiarRetorno() {
    try {
      await navigator.clipboard.writeText(dados?.retorno ?? '');
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast('error', 'Não foi possível copiar', 'Selecione o endereço e copie à mão.');
    }
  }

  const contarNovos = (n: number) => (n === 0 ? 'Nenhum lead novo por enquanto.'
    : `${n} ${n === 1 ? 'lead entrou' : 'leads entraram'} no funil.`);

  async function escolher() {
    setGravando(true);
    const r = await api('', 'POST', { action: 'linkedin_escolher', contas: [...marcadas], desde }).catch(() => null);
    setGravando(false);
    if (!r || r.error) {
      toast('error', 'Não foi possível gravar', r?.error ?? 'A conexão caiu. Tente de novo.');
      return;
    }
    onDados(r);
    toast('success', 'Contas gravadas', r.contas.length ? contarNovos(r.novos ?? 0) : 'Nenhuma conta acompanhada.');
  }

  async function buscar() {
    setBuscando(true);
    const r = await api('', 'POST', { action: 'linkedin_sincronizar' }).catch(() => null);
    setBuscando(false);
    if (!r || r.error) {
      toast('error', 'Não foi possível buscar', r?.error ?? 'A conexão caiu. Tente de novo.');
      return;
    }
    onDados(r);
    if (r.erro) toast('error', 'O LinkedIn não respondeu como esperado', r.erro);
    else toast('success', 'Leitura feita', contarNovos(r.novos ?? 0));
  }

  // Tirar a integração muda a tela na hora e volta atrás se o servidor recusar.
  async function remover() {
    const antes = dados;
    onDados({ tem_app: false, conectado: false, contas: [], total: 0, retorno: dados?.retorno });
    setClientId('');
    const r = await api('', 'POST', { action: 'remove_linkedin' }).catch(() => null);
    if (!r?.ok) {
      if (antes) { onDados(antes); setClientId(antes.client_id ?? ''); }
      toast('error', 'Não foi possível remover', r?.error ?? 'A conexão caiu. Tente de novo.');
    }
  }

  const alternar = (urn: string) => setMarcadas(m => {
    const n = new Set(m);
    if (!n.delete(urn)) n.add(urn);
    return n;
  });
  // A conta já escolhida que o LinkedIn não listou continua à vista: sumir com
  // ela daqui a tiraria do funil sem ninguém pedir.
  const lista = contas && [...contas, ...(dados?.contas ?? []).filter(c => !contas.some(x => x.urn === c.urn))];
  const novas = [...marcadas].filter(u => !dados?.contas.some(c => c.urn === u));
  const mudouEscolha = novas.length > 0 || (dados?.contas ?? []).some(c => !marcadas.has(c.urn));

  return (
    <div className="integration-card expanded">
      <div className="integration-form">
        <div className="integration-form-group">
          <label className="integration-label" htmlFor="li-id">Client ID</label>
          <div className="integration-input-wrap">
            <input id="li-id" className="integration-input" autoComplete="off" spellCheck={false}
              placeholder="Na aba Auth do aplicativo, em Authentication keys"
              value={clientId} onChange={e => setClientId(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && salvar()} />
          </div>
        </div>
        <div className="integration-form-group">
          <label className="integration-label" htmlFor="li-segredo">Primary Client Secret</label>
          <div className="integration-input-wrap">
            <input id="li-segredo" className="integration-input" autoComplete="off" spellCheck={false}
              type={verSegredo ? 'text' : 'password'}
              placeholder={temApp ? '•••••••••••••••• (chave salva)' : 'Cole o Client Secret'}
              value={segredo} onChange={e => setSegredo(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && salvar()} />
            <button className="integration-eye" type="button" onClick={() => setVerSegredo(v => !v)}
              aria-label={verSegredo ? 'Ocultar a chave' : 'Mostrar a chave'}>
              {verSegredo ? <IconEyeOff size={14} /> : <IconEye size={14} />}
            </button>
          </div>
          <p className="integration-hint">Fica criptografado no banco, como as demais chaves.</p>
        </div>
        {dados?.retorno && (
          <div className="integration-form-group">
            <span className="integration-label">Endereço de retorno</span>
            <div className="aws-politica li-retorno">
              <pre>{dados.retorno}</pre>
              <button type="button" className="aws-politica-copiar" onClick={() => void copiarRetorno()}
                title={copiado ? 'Copiado' : 'Copiar'} aria-label="Copiar o endereço de retorno">
                {copiado ? <IconCheck size={14} /> : <IconClipboard size={14} />}
              </button>
            </div>
            <p className="integration-hint">
              Antes de conectar, cadastre este endereço no LinkedIn Developers, na aba <strong>Auth</strong> do
              aplicativo, em <strong>Authorized redirect URLs</strong>. O aplicativo também precisa ter
              o <strong>Lead Sync API</strong> liberado, na aba <strong>Products</strong>.
            </p>
          </div>
        )}

        {temApp && (
          <div key={conectado ? 'conectado' : 'desconectado'} className="integration-form-group troca">
            <span className="integration-label">Conta do LinkedIn</span>
            {conectado ? (
              <p className="evo-situacao">
                <span className="live-dot" />
                Conectada
                {dados?.expira_em && !dados.renova && (
                  <span className="evo-perfil">vale até {dia(dados.expira_em)}</span>
                )}
              </p>
            ) : (
              <p className="evo-situacao desligado">
                {dados?.vencido ? 'O acesso venceu, e os leads pararam de entrar. Conecte de novo.'
                  : 'Autorize com a conta que administra a página ou os anúncios. O LinkedIn abre em outra aba.'}
              </p>
            )}
            {esperando && (
              <p className="integration-hint surge">
                Termine a autorização na aba do LinkedIn. Ao voltar para cá, esta tela se atualiza sozinha.
              </p>
            )}
            {dados?.erro && !esperando && (
              <p className="integration-hint aws-erro surge"><IconAlert size={12} /> {dados.erro}</p>
            )}
            <button type="button" className="btn btn-secondary btn-sm evo-conectar"
              disabled={conectando || chavesMudaram}
              title={chavesMudaram ? 'Salve as chaves primeiro' : undefined}
              onClick={() => void conectar()}>
              {conectando ? <IconSpinner size={13} /> : <IconLink size={13} />}
              {conectado ? 'Conectar de novo' : 'Conectar ao LinkedIn'}
            </button>
            {/* O LinkedIn não pergunta a conta: usa a que está aberta no navegador,
                e a que já autorizou passa direto. A troca é feita lá. */}
            {conectado && !esperando && (
              <p className="integration-hint li-troca surge">
                Para trocar de conta, saia do LinkedIn neste navegador, entre
                em <a href="https://www.linkedin.com" target="_blank" rel="noopener noreferrer">linkedin.com</a> com
                a conta certa e só então conecte de novo. Ele sempre usa a conta que está aberta.
              </p>
            )}
          </div>
        )}

        {conectado && (
          <div className="integration-form-group surge">
            <span className="integration-label">De onde vêm os leads</span>
            {!lista && !erroContas && <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>}
            {lista && lista.length === 0 && (
              <p className="integration-hint">
                Esta conta não administra nenhuma página nem conta de anúncios. Troque para a de quem administra, como explicado acima.
              </p>
            )}
            {lista && lista.length > 0 && (
              <div className="li-contas surge">
                {lista.map(c => (
                  <label key={c.urn} className="li-conta">
                    <input type="checkbox" className="form-checkbox" checked={marcadas.has(c.urn)}
                      onChange={() => alternar(c.urn)} />
                    <span className="li-conta-nome">{c.nome}</span>
                    <span className="li-conta-tipo">{NOME_DO_TIPO[c.tipo]}</span>
                  </label>
                ))}
              </div>
            )}
            {erroContas && (
              <p className="integration-hint aws-erro surge"><IconAlert size={12} /> {erroContas}</p>
            )}
            {/* Vale só para a conta que está entrando: a que já é acompanhada
                continua de onde estava. */}
            <div className={`revelar${novas.length ? ' aberto' : ''}`}>
              <div>
                <div className="li-desde">
                  <span className="integration-hint">Trazer ao funil</span>
                  <SegSwitch valor={desde} onChange={setDesde}
                    opcoes={[
                      { valor: 'novos', label: 'Só os novos' },
                      { valor: '30', label: 'Últimos 30 dias' },
                      { valor: 'tudo', label: 'Todos' },
                    ]} />
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm evo-conectar"
              disabled={gravando || !mudouEscolha} onClick={() => void escolher()}>
              {gravando ? <IconSpinner size={13} /> : <IconCheck size={13} />} Salvar contas
            </button>
          </div>
        )}

        {conectado && !!dados?.contas.length && (
          <div className="integration-form-group surge">
            <span className="integration-label">Leads</span>
            <p className="evo-situacao desligado">
              {dados.total === 0 ? 'Nenhum lead entrou ainda. '
                : `${dados.total} ${dados.total === 1 ? 'lead já entrou' : 'leads já entraram'} no funil. `}
              {dados.na_hora ? 'O LinkedIn avisa o portal a cada formulário respondido.'
                : 'O portal confere o LinkedIn de hora em hora, enquanto alguém o usa.'}
              {dados.ultima_em && ` Última leitura ${tempoRelativo(dados.ultima_em)}.`}
            </p>
            <button type="button" className="btn btn-secondary btn-sm evo-conectar" disabled={buscando}
              onClick={() => void buscar()}>
              {buscando ? <IconSpinner size={13} /> : <IconRefresh size={13} />} Buscar agora
            </button>
          </div>
        )}

        <div className="integration-form-actions">
          <button className="integration-save-btn aws-salvar" onClick={() => void salvar()} disabled={salvando || !podeSalvar}>
            {salvando && <IconSpinner size={13} />}
            {salvando ? 'Salvando' : temApp ? 'Trocar as chaves' : 'Salvar chaves'}
          </button>
          {temApp && (
            <button className="integration-remove-btn" onClick={() => setRemovendo(true)}>
              Remover integração
            </button>
          )}
        </div>
      </div>

      {removendo && (
        <Dialogo
          titulo="Remover a integração com o LinkedIn?"
          descricao="As chaves e o acesso saem do cofre, e os leads deixam de entrar no funil. As oportunidades que já entraram continuam."
          rotuloOk="Remover"
          onFechar={() => setRemovendo(false)}
          onConfirmar={() => { setRemovendo(false); void remover(); }} />
      )}
    </div>
  );
}
