import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth, useToast, iniciais } from './AdminApp';
import {
  IconAlert, IconBuilding, IconCadeado, IconCheckCircle, IconClipboard, IconDownload, IconImage, IconMoney,
  IconSave, IconSocorro, IconSparkles, IconSpinner, IconTrash, IconUndo, IconUpload, IconUser,
} from '../components/icons';
import { SelectSistema } from '../components/SelectSistema';
import { AbasPilula } from '../components/FaixaDaPagina';
import { ESTADOS_BR, lookupCEP } from '../lib/cepApi';
import { lookupCNPJ } from '../lib/cnpjApi';
import { mascaraCep, mascaraCnpj, mascaraCpf, mascaraTelefone, telefoneValido } from '../lib/mascaras';
import {
  ARQUIVOS_DO_CADASTRO, CAMISETAS, CAMPOS, GOSTOS, LIMITE_DO_ARQUIVO_DO_CADASTRO, PRESENTES, REGIMES_TRIBUTARIOS,
  SO_DIGITOS, TIPOS_CONTA, TIPOS_EMPRESA, TIPOS_PIX, VAZIO, alternarGosto, gostosDe, mascaraPix, paraTela,
  type ArquivoDoCadastro, type Cadastro, type CampoCadastro, type TipoDeArquivo,
} from '../lib/cadastro';
import { BANCOS, OUTRO_BANCO, bancoDoCodigo } from '../lib/bancos';
import { comandoDoClaudeCode } from '../lib/conectarIa';
import { CAMPOS_DA_FINALIDADE, type Finalidade } from '../lib/privacidade';
import { BlocoDeTermos, type EstadoDePrivacidade } from './Privacidade';
import { SegSwitch } from '../components/SegSwitch';
import { baixarPartes, pesoDoArquivo, salvarArquivo, subirArquivo } from '../lib/proposta/arquivo';
import { estadoDoCadastro, type IdDoPasso } from '../lib/cadastroCompleto';
import { aoPedirBloco, avisarCadastroGravado, pegarBlocoPedido } from '../lib/avisoDoCadastro';
import { rotuloPapel } from './papeis';
import { instante as formatarData, tempoRelativo } from '../lib/datas';
import { useSubpagina } from '../lib/subpagina';
import { ContaAnimada } from '../components/ContaAnimada';
import { FaixaDaPagina } from '../components/FaixaDaPagina';

// ─────────────────────────────────────────────────────────────────────────────
//  Perfil - a conta de quem está logado, os dados cadastrais dela, o histórico
//  de acesso e o retrato do que essa pessoa já fez no sistema. Cada um só vê a
//  si mesmo: o servidor lê o usuário da sessão e ignora qualquer id da tela.
// ─────────────────────────────────────────────────────────────────────────────

interface UsuarioPerfil {
  id: string;
  email: string;
  nome: string;
  foto_url: string | null;
  papel: string;
  criado_em: string;
  ultimo_acesso: string | null;
}

interface Resumo {
  comentarios: number;
  eventos: number;
  oportunidades: number;
  pendencias: number;
  acoes: number;
}

interface Acao {
  acao: string;
  alvo: string | null;
  criado_em: string;
  /** De onde saiu: a tela, a IA pelo MCP, ou um programa com a sua sessão. */
  origem?: 'tela' | 'ia' | 'fora' | null;
}

/** Rótulo legível para o código gravado na auditoria. */
const ACAO_LABEL: Record<string, string> = {
  'login-google': 'Entrou com a conta Google',
  acesso_fora_da_tela: 'Sessão usada por um programa',
  comment: 'Comentou',
  delete_comment: 'Excluiu um comentário',
  move: 'Moveu de etapa',
  upload_file: 'Anexou arquivo',
  delete_file: 'Excluiu arquivo',
  create_submission: 'Criou oportunidade',
  update_submission: 'Editou oportunidade',
  delete_submission: 'Excluiu oportunidade',
  patch_submission: 'Ajustou campo da oportunidade',
  create_cedente: 'Criou cedente',
  update_cedente: 'Editou cedente',
  delete_cedente: 'Desativou cedente',
  create_sacado: 'Criou sacado',
  update_sacado: 'Editou sacado',
  add_pendencias: 'Registrou pendências',
  toggle_pendencia: 'Marcou pendência',
  'gerar-documento': 'Gerou documento',
  'deps-consulta': 'Consultou o bureau DEPS',
  salvar_perfil_cadastro: 'Atualizou o cadastro',
};

function rotuloAcao(acao: string): string {
  if (ACAO_LABEL[acao]) return ACAO_LABEL[acao];
  // Fallback para ação nova ainda sem rótulo: "liquidez:create" -> "liquidez create"
  const cru = acao.replace(/[:_-]+/g, ' ').trim();
  return cru.charAt(0).toUpperCase() + cru.slice(1);
}

function Linha({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="perfil-linha">
      <span className="perfil-linha-rotulo">{rotulo}</span>
      <span className="perfil-linha-valor">{valor}</span>
    </div>
  );
}

interface ConexaoMcp {
  id: number;
  cliente: string;
  criado_em: string;
  visto_em: string | null;
}

/** Tempo da saída de uma conexão da lista. Espelhado em `.mcp-conexao.saindo`. */
const SAIDA_CONEXAO_MS = 180;

/**
 * O MCP de quem o tem ligado: o endereço para colar no aplicativo de IA e os
 * aplicativos já conectados. Só é montado quando o `me` trouxe `mcp`, então
 * para quem não tem ele não existe nem como bloco vazio.
 */
function ConectarIa({ token }: { token: string }) {
  const { onSessionExpired } = useAuth();
  const { toast } = useToast();
  const [dados, setDados] = useState<{ endereco: string; conexoes: ConexaoMcp[] } | null>(null);
  const [saindo, setSaindo] = useState<Set<number>>(new Set());
  /** O token fixo recém-gerado: aparece uma vez só, até a tela sair. */
  const [tokenFixo, setTokenFixo] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);

  /** Gera o token fixo para automação (o bot do WhatsApp). Ele volta uma vez
   *  só, e a conexão nova entra na lista para poder ser revogada. */
  async function gerarTokenFixo() {
    setGerando(true);
    try {
      const r = await fetch('/api/admin-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
        body: JSON.stringify({ action: 'mcp_token_fixo', nome: 'Bot do WhatsApp (token fixo)' }),
      });
      if (r.status === 401) { onSessionExpired(); return; }
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.token) throw new Error(d?.error ?? 'O servidor não gerou o token.');
      setTokenFixo(d.token);
      const lista = await fetch('/api/admin-data?action=mcp_conexoes', { headers: { 'x-admin-session': token } })
        .then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (lista) setDados(lista);
    } catch (e) {
      toast('error', 'O token não foi gerado', e instanceof Error ? e.message : 'Tente de novo.');
    } finally {
      setGerando(false);
    }
  }

  useEffect(() => {
    let vivo = true;
    fetch('/api/admin-data?action=mcp_conexoes', { headers: { 'x-admin-session': token } })
      .then(r => {
        if (r.status === 401) { onSessionExpired(); throw new Error('401'); }
        return r.ok ? r.json() : null;
      })
      .then(d => { if (vivo && d) setDados(d); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [token, onSessionExpired]);

  async function copiar(valor: string, oQue: string) {
    try {
      await navigator.clipboard.writeText(valor);
      toast('success', `${oQue} copiado`, 'Está na área de transferência.');
    } catch {
      toast('error', 'O navegador não deixou copiar', 'Selecione o texto e copie à mão.');
    }
  }

  /** Some da lista no gesto; volta se o servidor recusar. */
  async function desconectar(c: ConexaoMcp) {
    const posicao = dados?.conexoes.findIndex(x => x.id === c.id) ?? -1;
    const soltar = () => setSaindo(s => { const n = new Set(s); n.delete(c.id); return n; });
    setSaindo(s => new Set(s).add(c.id));
    const relogio = setTimeout(() => {
      setDados(d => (d ? { ...d, conexoes: d.conexoes.filter(x => x.id !== c.id) } : d));
      soltar();
    }, SAIDA_CONEXAO_MS);
    // Volta ao lugar de onde saiu, e só se já tiver saído: o erro pode chegar
    // antes de a animação terminar.
    const desfazer = () => {
      clearTimeout(relogio);
      soltar();
      setDados(d => {
        if (!d || d.conexoes.some(x => x.id === c.id)) return d;
        const lista = [...d.conexoes];
        lista.splice(Math.max(posicao, 0), 0, c);
        return { ...d, conexoes: lista };
      });
    };
    try {
      const r = await fetch('/api/admin-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
        body: JSON.stringify({ action: 'mcp_desconectar', id: c.id }),
      });
      if (r.status === 401) { onSessionExpired(); return; }
      if (!r.ok) throw new Error(String(r.status));
      toast('success', 'Desconectado', `${c.cliente} não acessa mais o portal em seu nome.`);
    } catch {
      desfazer();
      toast('error', 'Não desconectou', `${c.cliente} continua conectado. Tente de novo.`);
    }
  }

  const comando = dados ? comandoDoClaudeCode(dados.endereco) : '';

  return (
    <div>
      <p className="admin-section-title">Conectar IA</p>
      {!dados ? (
        <div className="perfil-cartao"><div className="dux-spinner-row"><span className="dux-spinner sm" /></div></div>
      ) : (
        <div className="perfil-cartao troca">
          <div className="perfil-linha">
            <span className="perfil-linha-rotulo">Endereço do MCP</span>
            <span className="perfil-linha-valor mcp-valor">
              <code>{dados.endereco}</code>
              <button type="button" className="rodape-icone" aria-label="Copiar o endereço" title="Copiar"
                onClick={() => void copiar(dados.endereco, 'Endereço')}>
                <IconClipboard size={13} />
              </button>
            </span>
          </div>
          <div className="perfil-linha">
            <span className="perfil-linha-rotulo">Claude Code</span>
            <span className="perfil-linha-valor mcp-valor">
              <code>{comando}</code>
              <button type="button" className="rodape-icone" aria-label="Copiar o comando" title="Copiar"
                onClick={() => void copiar(comando, 'Comando')}>
                <IconClipboard size={13} />
              </button>
            </span>
          </div>
          <div className="perfil-linha mcp-conexoes">
            <span className="perfil-linha-rotulo">Conectados</span>
            {dados.conexoes.length === 0 ? (
              <span className="perfil-linha-valor" style={{ color: 'var(--gray2)' }}>Nenhum aplicativo ainda</span>
            ) : (
              <ul className="mcp-conexoes-lista">
                {dados.conexoes.map(c => (
                  <li key={c.id} className={`mcp-conexao${saindo.has(c.id) ? ' saindo' : ''}`}>
                    <span className="mcp-conexao-nome">
                      {c.cliente}
                      <span className="perfil-relativo">
                        {c.visto_em ? `usado ${tempoRelativo(c.visto_em)}` : `conectado ${tempoRelativo(c.criado_em)}`}
                      </span>
                    </span>
                    <button type="button" className="usuarios-btn-acesso remover"
                      disabled={saindo.has(c.id)} onClick={() => void desconectar(c)}>
                      Desconectar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {/* O token fixo, para o que roda num servidor sem navegador para o
              consentimento - o bot do WhatsApp. Aparece uma vez só. */}
          <div className="perfil-linha mcp-token-fixo">
            <span className="perfil-linha-rotulo">Token fixo</span>
            {tokenFixo ? (
              <span className="perfil-linha-valor mcp-valor surge">
                <code>{tokenFixo}</code>
                <button type="button" className="rodape-icone" aria-label="Copiar o token" title="Copiar"
                  onClick={() => void copiar(tokenFixo, 'Token')}>
                  <IconClipboard size={13} />
                </button>
              </span>
            ) : (
              <button type="button" className="usuarios-btn-acesso" disabled={gerando}
                onClick={() => void gerarTokenFixo()}>
                {gerando && <IconSpinner size={12} />} Gerar token para automação
              </button>
            )}
          </div>
          {tokenFixo && (
            <p className="perfil-nota mcp-token-aviso surge">
              Copie agora: ele não aparece de novo. Vale um ano, age com as suas permissões e pode ser
              revogado em Conectados, como qualquer aplicativo.
            </p>
          )}
        </div>
      )}
      <p className="perfil-nota">
        No claude.ai, no Claude Desktop e no Cursor, adicione um conector personalizado com o mesmo
        endereço. Na primeira vez, o aplicativo abre o portal para você confirmar a conexão. O que a IA
        fizer sai assinado por você, com as suas permissões.
      </p>
    </div>
  );
}

// ─── Dados cadastrais ────────────────────────────────────────────────────────

const digitos = (v: string) => v.replace(/\D/g, '');

/** "1503" vira "15/03": o aniversário vai sem o ano. */
const mascaraAniversario = (v: string) => {
  const d = digitos(v).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};
function aniversarioValido(v: string) {
  const m = /^(\d{2})\/(\d{2})$/.exec(v);
  if (!m) return false;
  const dia = Number(m[1]), mes = Number(m[2]);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= new Date(2024, mes, 0).getDate();
}

/** O que vai para o servidor: sem máscara e sem espaço sobrando. */
function paraGravar(c: Cadastro): Cadastro {
  const g = { ...VAZIO };
  for (const k of CAMPOS) g[k] = SO_DIGITOS.includes(k) ? digitos(c[k]) : c[k].trim();
  if (g.presente_preferencia !== 'sheep') g.presente_gostos = '';
  if (g.banco !== OUTRO_BANCO) { g.banco_outro = ''; g.banco_outro_codigo = ''; }
  return g;
}

/** O CPF com os dois dígitos verificadores certos. O servidor confere de novo. */
function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(cpf[9]) && dv(10) === Number(cpf[10]);
}

/** Cada campo preenchido no formato errado, com a frase que explica o conserto. */
function errosDo(c: Cadastro): Partial<Record<CampoCadastro, string>> {
  const e: Partial<Record<CampoCadastro, string>> = {};
  const cpf = digitos(c.cpf);
  if (cpf && !cpfValido(cpf)) e.cpf = cpf.length < 11 ? 'Faltam números no CPF.' : 'Este CPF não confere. Revise os números.';
  const cnpj = digitos(c.cnpj);
  if (cnpj && cnpj.length !== 14) e.cnpj = 'O CNPJ tem 14 números.';
  for (const k of ['cep', 'res_cep', 'brinde_cep'] as const) {
    const d = digitos(c[k]);
    if (d && d.length !== 8) e[k] = 'O CEP tem 8 números.';
  }
  for (const k of ['celular', 'emergencia_telefone'] as const) {
    const d = digitos(c[k]);
    if (d && !telefoneValido(d)) {
      e[k] = d.length < 10 ? 'Inclua o DDD e o número.' : 'O número não confere. Escreva o DDD e o número, sem o 55.';
    }
  }
  if (c.aniversario.trim() && !aniversarioValido(c.aniversario.trim())) e.aniversario = 'Use dia e mês, como 15/03.';
  if ((c.banco || c.agencia.trim() || c.conta.trim()) && c.conta_confirmada !== 'sim') {
    e.conta_confirmada = 'Confirme que a conta está em nome do CNPJ.';
  }
  const numero = digitos(c.banco_outro_codigo);
  if (c.banco === OUTRO_BANCO && numero && ((numero.length !== 3 && numero.length !== 8) || numero === OUTRO_BANCO)) {
    e.banco_outro_codigo = 'São 3 números, ou 8 quando é o ISPB.';
  }
  if (c.pix_tipo === 'cpf') e.pix_tipo = 'A chave precisa ser da empresa: escolha outro tipo.';
  const chave = c.pix_chave.trim();
  if (chave && c.pix_tipo) {
    const d = digitos(chave);
    const ok = c.pix_tipo === 'cnpj' ? d.length === 14
      : c.pix_tipo === 'celular' ? telefoneValido(d)
      : c.pix_tipo === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(chave)
      : /^[0-9a-f-]{32,36}$/i.test(chave);
    if (!ok) e.pix_chave = 'A chave não confere com o tipo escolhido.';
  }
  return e;
}

/** O endereço que o CEP preenche: o fiscal (sem prefixo), o residencial e o de
 *  brindes usam a mesma busca. */
type PrefixoDeEndereco = '' | 'res_' | 'brinde_';

/** Um campo do formulário: rótulo em cima, o controle, e embaixo o erro ou a
 *  dica. `largura` é em colunas de uma grade de 12. */
function Campo({ rotulo, largura, erro, dica, onBlur, children }: {
  rotulo: string; largura: 3 | 4 | 5 | 6 | 7 | 8 | 12;
  erro?: string; dica?: ReactNode; onBlur?: () => void; children: ReactNode;
}) {
  return (
    <label className={`form-group perfil-campo l${largura}`} onBlur={onBlur}>
      <span className="form-label">{rotulo}</span>
      {children}
      {erro
        ? <span className="form-error" role="alert">{erro}</span>
        : dica ? <span className="form-hint">{dica}</span> : null}
    </label>
  );
}

/** Um bloco do cadastro, com o desenho e uma linha dizendo para que serve. */
function Secao({ id, icone, titulo, nota, children }: {
  /** O bloco a que o balão do menu leva. */
  id?: IdDoPasso;
  icone: ReactNode; titulo: string; nota: string; children: ReactNode;
}) {
  return (
    <section className="perfil-secao" id={id && `cadastro-${id}`}>
      <header className="perfil-secao-cabeca">
        <span className="perfil-secao-icone">{icone}</span>
        <div>
          <h3 className="perfil-secao-titulo">{titulo}</h3>
          <p className="perfil-secao-nota">{nota}</p>
        </div>
      </header>
      <div className="perfil-campos">{children}</div>
    </section>
  );
}

type EstadoBusca = 'ocioso' | 'buscando' | 'achou' | 'nao_achou';

export default function PerfilPage({ token }: { token: string }) {
  const { onSessionExpired, usuario: usuarioSessao } = useAuth();
  const { toast } = useToast();
  const [dados, setDados] = useState<{
    usuario: UsuarioPerfil | null; resumo?: Resumo; ultimas_acoes?: Acao[];
    cadastro?: Record<string, string>; cadastro_atualizado_em?: string | null;
    privacidade?: EstadoDePrivacidade; arquivos?: ArquivoDoCadastro[];
  } | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [semFoto, setSemFoto] = useState(false);
  // A aba no endereço (`/perfil/acoes`), como as das outras telas.
  const [aba, setAba] = useSubpagina<'cadastro' | 'acoes'>('perfil', 'cadastro');
  // O que está nos campos e o que o servidor tem. A diferença entre os dois é
  // o que acende a barra de gravar.
  const [form, setForm] = useState<Cadastro>(VAZIO);
  const [salvo, setSalvo] = useState<Cadastro>(VAZIO);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);
  const [tocados, setTocados] = useState<Set<CampoCadastro>>(new Set());
  const [tentouGravar, setTentouGravar] = useState(false);
  const [buscaCep, setBuscaCep] = useState<Record<PrefixoDeEndereco, EstadoBusca>>({ '': 'ocioso', res_: 'ocioso', brinde_: 'ocioso' });
  const [buscaCnpj, setBuscaCnpj] = useState<EstadoBusca>('ocioso');
  const [situacaoCnpj, setSituacaoCnpj] = useState<string | null>(null);
  // Os termos aceitos e os arquivos do cadastro. Os blocos opcionais (6 a 8)
  // só existem com a autorização correspondente.
  const [privacidade, setPrivacidade] = useState<EstadoDePrivacidade | null>(null);
  const [arquivos, setArquivos] = useState<ArquivoDoCadastro[]>([]);
  const [subindo, setSubindo] = useState<Partial<Record<TipoDeArquivo, string>>>({});
  const ultimoCep = useRef<Record<PrefixoDeEndereco, string>>({ '': '', res_: '', brinde_: '' });
  const ultimoCnpj = useRef('');
  const iniciado = useRef(false);
  const pedido = useRef(0);
  const campoNumero = useRef<Record<PrefixoDeEndereco, HTMLInputElement | null>>({ '': null, res_: null, brinde_: null });
  // A foto da sessão tem precedência: é a que a última entrada gravou.
  const fotoSessao = usuarioSessao?.foto_url ?? null;

  const api = (corpo: Record<string, unknown>) => fetch('/api/admin-data', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
    body: JSON.stringify(corpo),
  }).then(r => { if (r.status === 401) onSessionExpired(); return r.json().catch(() => null); });

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    fetch('/api/admin-data?action=perfil', { headers: { 'x-admin-session': token } })
      .then(r => {
        if (r.status === 401) { onSessionExpired(); throw new Error('401'); }
        return r.json();
      })
      .then(d => {
        if (!vivo) return;
        setDados(d);
        // O formulário nasce uma vez só: uma segunda leitura (a foto que
        // chegou depois) não pode apagar o que a pessoa já está digitando.
        if (!iniciado.current && d?.usuario) {
          iniciado.current = true;
          const inicial = paraTela(d.cadastro);
          setForm(inicial);
          setSalvo(inicial);
          setSalvoEm(d.cadastro_atualizado_em ?? null);
          setPrivacidade(d.privacidade ?? null);
          setArquivos(d.arquivos ?? []);
          ultimoCep.current = { '': digitos(inicial.cep), res_: digitos(inicial.res_cep), brinde_: digitos(inicial.brinde_cep) };
          ultimoCnpj.current = digitos(inicial.cnpj);
        }
      })
      .catch(() => {})
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [token, fotoSessao, onSessionExpired]);

  // O balão do menu pediu um bloco: volta para a aba do cadastro e rola até ele.
  // Com a página ainda carregando, o pedido espera por ela.
  const pronto = !!dados?.usuario;
  useEffect(() => {
    if (!pronto) return;
    let relogio = 0;
    const ir = () => {
      const id = pegarBlocoPedido();
      if (!id) return;
      setAba('cadastro');
      // Depois da troca de aba e da entrada da página, que mudam a altura.
      relogio = window.setTimeout(() => {
        document.getElementById(`cadastro-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 260);
    };
    ir();
    const parar = aoPedirBloco(ir);
    return () => { parar(); window.clearTimeout(relogio); };
  }, [pronto, setAba]);

  const autorizado = (f: Finalidade) => !!privacidade?.finalidades[f]?.aceito;

  /** A autorização mudou no bloco de termos. A retirada já apagou os dados no
   *  servidor: o formulário e o que conta como gravado esquecem os mesmos
   *  campos, para a barra de gravar não acender com o que sumiu. */
  function mudouPrivacidade(novo: EstadoDePrivacidade) {
    setPrivacidade(novo);
    for (const [f, campos] of Object.entries(CAMPOS_DA_FINALIDADE) as [Finalidade, string[]][]) {
      if (novo.finalidades[f]?.aceito) continue;
      const limpar = (c: Cadastro) => {
        const n = { ...c };
        for (const k of campos) if (k in n) n[k as CampoCadastro] = '';
        return n;
      };
      setForm(limpar);
      setSalvo(limpar);
      if (f === 'imagem') setArquivos(a => a.filter(x => x.tipo !== 'foto'));
    }
  }

  const erros = useMemo(() => errosDo(form), [form]);
  const gravar_ = useMemo(() => paraGravar(form), [form]);
  const sujo = useMemo(() => {
    const g = paraGravar(salvo);
    return CAMPOS.some(k => g[k] !== gravar_[k]);
  }, [salvo, gravar_]);
  // A conta do que está completo é a mesma do balão do menu. Aqui ela anda com a
  // digitação, e o que está fora do formato ainda não vale.
  const { feitos: completos, total: totalExigido, percentual } = estadoDoCadastro(
    k => !!gravar_[k as CampoCadastro] && !erros[k as CampoCadastro],
    t => arquivos.some(a => a.tipo === t),
    { residencialDiferente: form.residencial_diferente === 'sim', outroBanco: form.banco === OUTRO_BANCO });

  const set = (k: CampoCadastro) => (v: string) => setForm(f => ({ ...f, [k]: v }));
  const tocar = (k: CampoCadastro) => () => setTocados(t => (t.has(k) ? t : new Set(t).add(k)));
  /** A lista inteira, com o nome oficial embaixo de quem é conhecido por outro.
   *  "Outro banco" só entra quando é o escolhido: para chegar nele, o caminho é
   *  o pé da lista, depois de procurar. */
  const opcoesDeBanco = useMemo(() => [
    ...(form.banco === OUTRO_BANCO ? [{ valor: OUTRO_BANCO, label: 'Outro banco' }] : []),
    ...BANCOS.map(b => ({
      valor: b.codigo, label: `${b.codigo} - ${b.nome}`, descricao: b.nome === b.oficial ? undefined : b.oficial,
    })),
  ], [form.banco]);
  /** O erro aparece depois que a pessoa passou pelo campo. O que já estava
   *  gravado errado aparece de saída: ninguém vai voltar a um campo preenchido. */
  const erroDe = (k: CampoCadastro) =>
    ((tocados.has(k) || tentouGravar || (!!form[k] && form[k] === salvo[k])) ? erros[k] : undefined);

  /** CEP completo e diferente do último: procura o endereço nas três bases, em
   *  cascata. O resultado só entra se o CEP ainda for o mesmo quando ele chegar. */
  async function procurarCep(prefixo: PrefixoDeEndereco, cep: string) {
    ultimoCep.current[prefixo] = cep;
    setBuscaCep(b => ({ ...b, [prefixo]: 'buscando' }));
    const r = await lookupCEP(cep);
    if (ultimoCep.current[prefixo] !== cep) return;
    if (!r) { setBuscaCep(b => ({ ...b, [prefixo]: 'nao_achou' })); return; }
    setForm(f => ({
      ...f,
      [`${prefixo}logradouro`]: r.logradouro || f[`${prefixo}logradouro` as CampoCadastro],
      [`${prefixo}bairro`]: r.bairro || f[`${prefixo}bairro` as CampoCadastro],
      [`${prefixo}cidade`]: r.cidade || f[`${prefixo}cidade` as CampoCadastro],
      [`${prefixo}uf`]: (ESTADOS_BR as readonly string[]).includes(r.estado) ? r.estado : f[`${prefixo}uf` as CampoCadastro],
    }));
    setBuscaCep(b => ({ ...b, [prefixo]: 'achou' }));
    campoNumero.current[prefixo]?.focus();
  }
  function mudarCep(prefixo: PrefixoDeEndereco, v: string) {
    const m = mascaraCep(v);
    set(`${prefixo}cep` as CampoCadastro)(m);
    const d = digitos(m);
    if (d.length === 8 && d !== ultimoCep.current[prefixo]) void procurarCep(prefixo, d);
    if (d.length < 8) { ultimoCep.current[prefixo] = ''; setBuscaCep(b => ({ ...b, [prefixo]: 'ocioso' })); }
  }

  /** O CNPJ completo puxa a razão social, o nome fantasia e o endereço do
   *  cadastro público. O que a pessoa já escreveu não é apagado. */
  async function procurarCnpj(cnpj: string) {
    ultimoCnpj.current = cnpj;
    setBuscaCnpj('buscando');
    const r = await lookupCNPJ(cnpj, token);
    if (ultimoCnpj.current !== cnpj) return;
    if (!r?.razao_social) { setBuscaCnpj('nao_achou'); setSituacaoCnpj(null); return; }
    setForm(f => ({ ...f, razao_social: r.razao_social, nome_fantasia: f.nome_fantasia || r.nome_fantasia || '' }));
    setSituacaoCnpj(r.descricao_situacao_cadastral || null);
    setBuscaCnpj('achou');
    // O endereço fiscal vem do mesmo cadastro, pelo CEP dele.
    const cepDoCnpj = digitos(String(r.cep ?? ''));
    if (cepDoCnpj.length === 8 && !digitos(form.cep)) {
      set('cep')(mascaraCep(cepDoCnpj));
      void procurarCep('', cepDoCnpj);
    }
  }
  /** O número do banco escrito à mão. Se ele é de um banco da lista, o campo
   *  Banco passa a ser esse: a pessoa só não o tinha achado pelo nome. Conferido
   *  ao sair do campo, e não a cada tecla: os três primeiros números de um ISPB
   *  também podem ser o código de outro banco. */
  function conferirNumeroDoBanco() {
    tocar('banco_outro_codigo')();
    const daLista = bancoDoCodigo(digitos(form.banco_outro_codigo));
    if (form.banco !== OUTRO_BANCO || !daLista) return;
    setForm(f => ({ ...f, banco: daLista.codigo, banco_outro: '', banco_outro_codigo: '' }));
    toast('success', 'Este banco está na lista', `${daLista.codigo} - ${daLista.nome} ficou escolhido.`);
  }

  function mudarCnpj(v: string) {
    const m = mascaraCnpj(v);
    set('cnpj')(m);
    const d = digitos(m);
    if (d.length === 14 && d !== ultimoCnpj.current) void procurarCnpj(d);
    if (d.length < 14) { ultimoCnpj.current = ''; setBuscaCnpj('ocioso'); setSituacaoCnpj(null); }
  }

  function desfazer() {
    setForm(salvo);
    setTocados(new Set());
    setTentouGravar(false);
    setBuscaCep({ '': 'ocioso', res_: 'ocioso', brinde_: 'ocioso' });
    setBuscaCnpj('ocioso');
    setSituacaoCnpj(null);
    ultimoCep.current = { '': digitos(salvo.cep), res_: digitos(salvo.res_cep), brinde_: digitos(salvo.brinde_cep) };
    ultimoCnpj.current = digitos(salvo.cnpj);
  }

  /** Pinta como gravado no gesto; volta ao que estava se o servidor recusar. */
  async function gravar() {
    if (!sujo) return;
    if (Object.keys(erros).length) {
      setTentouGravar(true);
      toast('error', 'Há campos para revisar', 'Os campos marcados em vermelho estão fora do formato.');
      return;
    }
    const meu = ++pedido.current;
    const anterior = salvo;
    const anteriorEm = salvoEm;
    setSalvo(form);
    setSalvoEm(new Date().toISOString());
    try {
      const j = await api({ action: 'salvar_perfil_cadastro', dados: gravar_ });
      if (!j?.ok) throw new Error(j?.error ?? 'O servidor não respondeu. Tente de novo.');
      if (meu === pedido.current && j?.atualizado_em) setSalvoEm(j.atualizado_em);
      avisarCadastroGravado();
    } catch (e) {
      // Só o último pedido desfaz: um anterior que falhe depois não pode
      // apagar uma gravação mais nova.
      if (meu !== pedido.current) return;
      setSalvo(anterior);
      setSalvoEm(anteriorEm);
      toast('error', 'O cadastro não foi gravado', e instanceof Error ? e.message : 'Tente de novo.');
    }
  }

  /** A foto do bloco de imagem: no mínimo 400 por 400. */
  function dimensoesDa(f: File): Promise<{ largura: number; altura: number } | null> {
    return new Promise(resolve => {
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => { resolve({ largura: img.naturalWidth, altura: img.naturalHeight }); URL.revokeObjectURL(url); };
      img.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
      img.src = url;
    });
  }

  /** Sobe um arquivo do cadastro em partes e o põe no lugar do anterior. A
   *  linha mostra o giro na hora; o que falhar volta ao que estava. */
  async function anexar(tipo: TipoDeArquivo, f: File | undefined) {
    if (!f) return;
    const aceitos = ARQUIVOS_DO_CADASTRO[tipo].tipos as readonly string[];
    if (!aceitos.includes(f.type)) {
      toast('error', 'Formato não aceito', tipo === 'foto' ? 'A foto vai em JPG ou PNG.' : 'Mande em PDF, JPG ou PNG.');
      return;
    }
    if (f.size > LIMITE_DO_ARQUIVO_DO_CADASTRO) { toast('error', 'O arquivo passa de 10 MB', 'Mande uma versão mais leve.'); return; }
    if (tipo === 'foto') {
      const d = await dimensoesDa(f);
      if (!d || d.largura < 400 || d.altura < 400) {
        toast('error', 'A foto é pequena demais', 'Ela precisa ter pelo menos 400 por 400 pixels.');
        return;
      }
    }
    setSubindo(s => ({ ...s, [tipo]: f.name }));
    const subido = await subirArquivo(corpo => api({ ...corpo, action: 'enviar_parte_cadastro' }), f);
    const r = subido.ok
      ? await api({ action: 'anexar_arquivo_cadastro', tipo, envio: subido.envio, partes: subido.partes, nome: f.name, mime: f.type, tamanho: f.size })
      : { ok: false, error: subido.erro };
    setSubindo(s => { const n = { ...s }; delete n[tipo]; return n; });
    if (!r?.ok) { toast('error', 'O arquivo não subiu', r?.error ?? 'Tente de novo.'); return; }
    setArquivos(a => [...a.filter(x => x.tipo !== tipo), r.arquivo]);
    avisarCadastroGravado();
  }

  async function removerArquivo(tipo: TipoDeArquivo) {
    const antes = arquivos;
    setArquivos(a => a.filter(x => x.tipo !== tipo));
    const r = await api({ action: 'remover_arquivo_cadastro', tipo });
    if (!r?.ok) { setArquivos(antes); toast('error', 'O arquivo não saiu', r?.error ?? 'Tente de novo.'); return; }
    avisarCadastroGravado();
  }

  async function baixarArquivo(a: ArquivoDoCadastro) {
    try {
      const base64 = await baixarPartes(ordem => fetch(
        `/api/admin-data?action=arquivo_cadastro_parte&tipo=${a.tipo}&ordem=${ordem}`,
        { headers: { 'x-admin-session': token } },
      ).then(r => r.json()), a.partes);
      salvarArquivo(base64, a.mime, a.nome);
    } catch (e) {
      toast('error', 'O arquivo não desceu', e instanceof Error ? e.message : undefined);
    }
  }

  if (carregando && !dados) {
    return (
      <div className="admin-content-wrap">
        <div className="dux-spinner-row" style={{ padding: '40px 0' }}><span className="dux-spinner sm" /></div>
      </div>
    );
  }

  // A leitura falhou: a rede caiu ou o servidor respondeu com erro. Toda sessão
  // tem dono desde que a senha compartilhada saiu, então perfil vazio é só isto.
  if (!dados?.usuario) {
    return (
      <div className="admin-content-wrap pagina-cristal pagina-perfil">
        <FaixaDaPagina secao="Conta" titulo="Perfil" />
        <div className="perfil-cartao perfil-vazio">
          <IconAlert size={18} />
          <div>
            <p className="perfil-vazio-titulo">Não deu para carregar o perfil</p>
            <p className="perfil-vazio-texto">
              O servidor não respondeu. Recarregue a página para tentar de novo.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const u = dados.usuario;
  const resumo = dados.resumo!;
  const acoes = dados.ultimas_acoes ?? [];
  const foto = fotoSessao ?? u.foto_url;

  /** A linha embaixo do campo de CEP: o que a busca está fazendo ou achou. */
  const dicaCep = (prefixo: PrefixoDeEndereco) => {
    const b = buscaCep[prefixo];
    return b === 'buscando'
      ? <span className="perfil-busca"><IconSpinner size={11} /> Procurando o endereço</span>
      : b === 'achou' ? <span className="perfil-busca ok"><IconCheckCircle size={11} /> Endereço preenchido pelo CEP</span>
      : b === 'nao_achou' ? 'Não achamos este CEP. Preencha o endereço à mão.'
      : 'O endereço se completa sozinho.';
  };
  const dicaCnpj = buscaCnpj === 'buscando'
    ? <span className="perfil-busca"><IconSpinner size={11} /> Consultando a Receita</span>
    : buscaCnpj === 'achou' ? <span className="perfil-busca ok"><IconCheckCircle size={11} /> {situacaoCnpj ? `Situação ${situacaoCnpj.toLowerCase()}` : 'Razão social preenchida'}</span>
    : buscaCnpj === 'nao_achou' ? 'Não achamos este CNPJ. Escreva a razão social à mão.'
    : 'A razão social e o endereço fiscal se completam sozinhos.';

  /** Os campos de um endereço, com a busca pelo CEP. */
  const camposDeEndereco = (prefixo: PrefixoDeEndereco, rotuloCep: string) => {
    const k = (c: string) => `${prefixo}${c}` as CampoCadastro;
    return (
      <>
        <Campo rotulo={rotuloCep} largura={4} erro={erroDe(k('cep'))} dica={dicaCep(prefixo)} onBlur={tocar(k('cep'))}>
          <span className="perfil-campo-com-giro">
            <input className={`form-input${erroDe(k('cep')) ? ' error' : ''}`} inputMode="numeric"
              value={form[k('cep')]} placeholder="00.000-000" autoComplete="postal-code"
              onChange={e => mudarCep(prefixo, e.target.value)} />
            {buscaCep[prefixo] === 'buscando' && <span className="perfil-giro surge" aria-hidden="true"><IconSpinner size={14} /></span>}
          </span>
        </Campo>
        <Campo rotulo="Logradouro" largura={8}>
          <input className="form-input" value={form[k('logradouro')]} maxLength={120} placeholder="Rua, avenida"
            onChange={e => set(k('logradouro'))(e.target.value)} />
        </Campo>
        <Campo rotulo="Número" largura={3}>
          <input ref={el => { campoNumero.current[prefixo] = el; }} className="form-input" value={form[k('numero')]}
            maxLength={20} placeholder="123" onChange={e => set(k('numero'))(e.target.value)} />
        </Campo>
        <Campo rotulo="Complemento" largura={4}>
          <input className="form-input" value={form[k('complemento')]} maxLength={60} placeholder="Sala, apto, bloco"
            onChange={e => set(k('complemento'))(e.target.value)} />
        </Campo>
        <Campo rotulo="Bairro" largura={5}>
          <input className="form-input" value={form[k('bairro')]} maxLength={80}
            onChange={e => set(k('bairro'))(e.target.value)} />
        </Campo>
        <Campo rotulo="Cidade" largura={8}>
          <input className="form-input" value={form[k('cidade')]} maxLength={80}
            onChange={e => set(k('cidade'))(e.target.value)} />
        </Campo>
        <Campo rotulo="Estado" largura={4}>
          <SelectSistema valor={form[k('uf')]} onChange={set(k('uf'))} placeholder="UF"
            opcoes={ESTADOS_BR.map(v => ({ valor: v, label: v }))} />
        </Campo>
      </>
    );
  };

  /** O campo de um arquivo do cadastro: o que já subiu, com baixar e tirar, ou
   *  o botão de escolher. */
  const campoDeArquivo = (tipo: TipoDeArquivo, dica: string) => {
    const a = arquivos.find(x => x.tipo === tipo);
    const nomeSubindo = subindo[tipo];
    const aceita = (ARQUIVOS_DO_CADASTRO[tipo].tipos as readonly string[]).join(',');
    return (
      <div className="form-group perfil-campo l12" id={`cadastro-${tipo}`}>
        <span className="form-label">{ARQUIVOS_DO_CADASTRO[tipo].nome}</span>
        <div className="perfil-arquivo troca" key={nomeSubindo ? 'subindo' : a ? 'tem' : 'vazio'}>
          {nomeSubindo ? (
            <span className="perfil-arquivo-nome"><IconSpinner size={13} /> {nomeSubindo}</span>
          ) : a ? (
            <>
              <span className="perfil-arquivo-nome" title={a.nome}><IconCheckCircle size={13} /> {a.nome}</span>
              <span className="perfil-arquivo-peso">{pesoDoArquivo(a.tamanho)}</span>
              <button type="button" className="rodape-icone" title="Baixar" aria-label={`Baixar ${a.nome}`}
                onClick={() => void baixarArquivo(a)}><IconDownload size={13} /></button>
              <button type="button" className="rodape-icone perigo" title="Tirar" aria-label={`Tirar ${a.nome}`}
                onClick={() => void removerArquivo(tipo)}><IconTrash size={13} /></button>
            </>
          ) : null}
          {!nomeSubindo && (
            <label className="btn btn-secondary btn-sm perfil-arquivo-escolher">
              <IconUpload size={13} /> {a ? 'Trocar' : 'Escolher arquivo'}
              <input type="file" hidden accept={aceita}
                onChange={e => { void anexar(tipo, e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          )}
        </div>
        <span className="form-hint">{dica}</span>
      </div>
    );
  };

  return (
    <div className="admin-content-wrap pagina-cristal pagina-perfil">
      {/* A faixa do alto, como nas outras telas: a área, o nome e os números do
          que a pessoa já fez - eram quatro cartões soltos no meio da página. */}
      <FaixaDaPagina
        secao="Conta"
        titulo="Perfil"
        itens={[
          { rotulo: 'Comentários', valor: resumo.comentarios, nota: 'escritos por você' },
          { rotulo: 'Movimentações', valor: resumo.eventos, nota: 'no histórico' },
          { rotulo: 'Oportunidades', valor: resumo.oportunidades, nota: 'criadas por você' },
          { rotulo: 'Ações', valor: resumo.acoes, nota: 'na auditoria' },
        ]}
      />

      <div className="perfil-grade">
        {/* À esquerda, quem é a pessoa e como ela entra; à direita, o cadastro
            e a trilha do que ela fez, que são as partes longas e rolam por
            dentro do painel. */}
        <div className="perfil-coluna">
          <section className="perfil-cartao perfil-identidade">
            <div className="perfil-avatar">
              {foto && !semFoto
                ? <img src={foto} alt="" referrerPolicy="no-referrer" onError={() => setSemFoto(true)} />
                : <span>{iniciais(u.nome)}</span>}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="perfil-nome">{u.nome}</h2>
              <p className="perfil-email">{u.email}</p>
              <div className="perfil-chips">
                <span className="perfil-chip">{rotuloPapel(u.papel)}</span>
                <span className="perfil-chip">Conta Google</span>
              </div>
            </div>
          </section>

          <section>
            <p className="admin-section-title">Acesso</p>
            <div className="perfil-cartao">
              <Linha rotulo="Primeiro acesso" valor={<>{formatarData(u.criado_em)} <span className="perfil-relativo">{tempoRelativo(u.criado_em)}</span></>} />
              <Linha rotulo="Último acesso" valor={<>{formatarData(u.ultimo_acesso)} <span className="perfil-relativo">{tempoRelativo(u.ultimo_acesso)}</span></>} />
              <Linha rotulo="Forma de entrada" valor="Conta Google do domínio, verificada no servidor" />
              <Linha rotulo="Duração da sessão" valor="7 dias sem uso, e no máximo 30 dias desde a entrada" />
            </div>
          </section>

          {usuarioSessao?.mcp && <ConectarIa token={token} />}
        </div>

        <section className="painel-principal perfil-painel">
          <div className="painel-principal-cabeca">
            <AbasPilula rotulo="Parte do perfil" ativa={aba} onTrocar={setAba}
              abas={[
                { id: 'cadastro', rotulo: 'Dados cadastrais' },
                { id: 'acoes', rotulo: 'Últimas ações', conta: acoes.length },
              ]} />
            {/* Quanto do essencial já está preenchido e os botões de gravar, no
                alto: o canto de baixo é dos botões flutuantes. Na trilha, que
                não tem nada a ver com eles, apagam sem sair do lugar. */}
            <div className={`perfil-ferramentas${aba === 'cadastro' ? '' : ' oculto'}`}
              aria-hidden={aba !== 'cadastro'}>
              <div className={`perfil-completo${percentual === 100 ? ' cheio' : ''}`}
                title={`${completos} de ${totalExigido} dados essenciais`}>
                <span className="perfil-completo-rotulo">Cadastro</span>
                <span className="perfil-completo-barra"><span style={{ width: `${percentual}%` }} /></span>
                <span className="perfil-completo-valor"><ContaAnimada valor={`${percentual}%`} /></span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" disabled={!sujo} tabIndex={aba === 'cadastro' ? 0 : -1} onClick={desfazer}>
                <IconUndo size={13} /> Desfazer
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={!sujo} tabIndex={aba === 'cadastro' ? 0 : -1} onClick={() => void gravar()}>
                <IconSave size={13} /> Gravar
              </button>
            </div>
          </div>

          {aba === 'cadastro' ? (
            <div key="cadastro" className="perfil-cadastro troca"
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void gravar(); }
              }}>
              <div className="painel-principal-corpo perfil-cadastro-corpo">
                <div className="perfil-cadastro-topo">
                  <p className="perfil-nota perfil-cadastro-aviso">
                    Só você edita estes dados. Além de você, só a administração do portal os vê, na
                    ficha cadastral. Eles servem para o contrato e os pagamentos, como diz o Aviso de
                    Privacidade; os usos opcionais só entram com a sua autorização.
                  </p>
                  {/* O estado da gravação troca de cara, em opacidade. */}
                  <span key={sujo ? 'sujo' : 'limpo'} className={`perfil-estado troca${sujo ? ' sujo' : ''}`}>
                    {sujo
                      ? <><span className="perfil-estado-ponto" aria-hidden="true" /> Alterações não gravadas</>
                      : <><IconCheckCircle size={13} /> {salvoEm ? `Gravado ${tempoRelativo(salvoEm)}` : 'Nada preenchido ainda'}</>}
                  </span>
                </div>

                <Secao id="empresa" icone={<IconBuilding size={15} />} titulo="Empresa" nota="A pessoa jurídica que presta o serviço.">
                  <Campo rotulo="CNPJ" largura={5} erro={erroDe('cnpj')} dica={dicaCnpj} onBlur={tocar('cnpj')}>
                    <span className="perfil-campo-com-giro">
                      <input className={`form-input${erroDe('cnpj') ? ' error' : ''}`} inputMode="numeric"
                        value={form.cnpj} placeholder="00.000.000/0000-00"
                        onChange={e => mudarCnpj(e.target.value)} />
                      {buscaCnpj === 'buscando' && <span className="perfil-giro surge" aria-hidden="true"><IconSpinner size={14} /></span>}
                    </span>
                  </Campo>
                  <Campo rotulo="Razão social" largura={7}>
                    <input className="form-input" value={form.razao_social} maxLength={150}
                      onChange={e => set('razao_social')(e.target.value)} />
                  </Campo>
                  <Campo rotulo="Nome fantasia" largura={6}>
                    <input className="form-input" value={form.nome_fantasia} maxLength={150} placeholder="Opcional"
                      onChange={e => set('nome_fantasia')(e.target.value)} />
                  </Campo>
                  <Campo rotulo="Tipo de empresa" largura={3}>
                    <SelectSistema valor={form.tipo_empresa} onChange={set('tipo_empresa')} placeholder="Escolha"
                      opcoes={TIPOS_EMPRESA.map(v => ({ valor: v, label: v }))} />
                  </Campo>
                  <Campo rotulo="Regime tributário" largura={3}>
                    <SelectSistema valor={form.regime_tributario} onChange={set('regime_tributario')} placeholder="Escolha"
                      opcoes={REGIMES_TRIBUTARIOS.map(v => ({ valor: v, label: v }))} />
                  </Campo>
                  {camposDeEndereco('', 'CEP fiscal')}
                  {campoDeArquivo('ccmei', 'PDF, JPG ou PNG, até 10 MB.')}
                </Secao>

                <Secao id="responsavel" icone={<IconUser size={15} />} titulo="Responsável" nota="Quem responde pela empresa.">
                  <Campo rotulo="Nome completo" largura={8} onBlur={tocar('nome_completo')}>
                    <input className="form-input" value={form.nome_completo} maxLength={120}
                      placeholder={u.nome} autoComplete="name"
                      onChange={e => set('nome_completo')(e.target.value)} />
                  </Campo>
                  <Campo rotulo="CPF" largura={4} erro={erroDe('cpf')} onBlur={tocar('cpf')}>
                    <input className={`form-input${erroDe('cpf') ? ' error' : ''}`} inputMode="numeric"
                      value={form.cpf} placeholder="000.000.000-00"
                      onChange={e => set('cpf')(mascaraCpf(e.target.value))} />
                  </Campo>
                  <Campo rotulo="E-mail" largura={7} dica="É o seu login no portal.">
                    <input className="form-input" value={u.email} readOnly />
                  </Campo>
                  <Campo rotulo="WhatsApp" largura={5} erro={erroDe('celular')} onBlur={tocar('celular')}>
                    <input className={`form-input${erroDe('celular') ? ' error' : ''}`} inputMode="tel" autoComplete="tel"
                      value={form.celular} placeholder="(00) 00000-0000"
                      onChange={e => set('celular')(mascaraTelefone(e.target.value))} />
                  </Campo>
                  <div className="form-group perfil-campo l12">
                    <span className="form-label">O endereço residencial é diferente do fiscal?</span>
                    <SegSwitch<'sim' | 'nao' | ''> valor={form.residencial_diferente as 'sim' | 'nao' | ''} pequeno
                      onChange={set('residencial_diferente')}
                      opcoes={[{ valor: 'nao', label: 'Não' }, { valor: 'sim', label: 'Sim' }]} />
                  </div>
                  <div className={`revelar perfil-campo l12${form.residencial_diferente === 'sim' ? ' aberto' : ''}`}>
                    <div><div className="perfil-campos">{camposDeEndereco('res_', 'CEP residencial')}</div></div>
                  </div>
                </Secao>

                <Secao id="pagamento" icone={<IconMoney size={15} />} titulo="Pagamento" nota="A conta da empresa, para os pagamentos.">
                  <div className="perfil-campo l12 perfil-abre">
                    <div className="perfil-campos">
                      <Campo rotulo="Banco" largura={6}>
                        <SelectSistema valor={form.banco} onChange={set('banco')} placeholder="Escolha o banco"
                          classeLista="lista-de-bancos" opcoes={opcoesDeBanco}
                          criar={{
                            rotulo: 'Não achei o meu banco', semNome: true, buscar: 'Nome ou número do banco',
                            onCriar: async nome => {
                              setForm(f => ({ ...f, banco: OUTRO_BANCO, banco_outro: nome || f.banco_outro }));
                              return true;
                            },
                          }} />
                      </Campo>
                      <Campo rotulo="Tipo de conta" largura={6}>
                        <SelectSistema valor={form.tipo_conta} onChange={set('tipo_conta')} placeholder="Escolha" opcoes={TIPOS_CONTA} />
                      </Campo>
                    </div>
                    {/* O banco fora da lista: o nome e o número, que é com eles que o
                        pagamento acha a conta. */}
                    <div className={`revelar${form.banco === OUTRO_BANCO ? ' aberto' : ''}`}>
                      <div><div className="perfil-campos">
                        <Campo rotulo="Nome do banco" largura={6}>
                          <input className="form-input" value={form.banco_outro} maxLength={80}
                            tabIndex={form.banco === OUTRO_BANCO ? 0 : -1} placeholder="Como aparece no app"
                            onChange={e => set('banco_outro')(e.target.value)} />
                        </Campo>
                        <Campo rotulo="Número do banco" largura={6} erro={erroDe('banco_outro_codigo')}
                          dica="Os 3 números do banco. Se ele não tiver, os 8 do ISPB, que ficam junto dos dados da conta no app."
                          onBlur={conferirNumeroDoBanco}>
                          <input className={`form-input${erroDe('banco_outro_codigo') ? ' error' : ''}`} inputMode="numeric"
                            value={form.banco_outro_codigo} maxLength={8} placeholder="3 ou 8 números"
                            tabIndex={form.banco === OUTRO_BANCO ? 0 : -1}
                            onChange={e => set('banco_outro_codigo')(digitos(e.target.value))} />
                        </Campo>
                      </div></div>
                    </div>
                  </div>
                  <Campo rotulo="Agência" largura={4}>
                    <input className="form-input" inputMode="numeric" value={form.agencia} maxLength={6} placeholder="0000"
                      onChange={e => set('agencia')(digitos(e.target.value))} />
                  </Campo>
                  <Campo rotulo="Conta com dígito" largura={8}>
                    <input className="form-input" value={form.conta} maxLength={20} placeholder="00000-0"
                      onChange={e => set('conta')(e.target.value)} />
                  </Campo>
                  <div className="form-group perfil-campo l12">
                    <label className="perfil-confirma">
                      <input type="checkbox" className="form-checkbox" checked={form.conta_confirmada === 'sim'}
                        onChange={e => set('conta_confirmada')(e.target.checked ? 'sim' : '')} />
                      Confirmo que a conta está em nome do CNPJ informado.
                    </label>
                    {erroDe('conta_confirmada') && <span className="form-error" role="alert">{erroDe('conta_confirmada')}</span>}
                  </div>
                  <Campo rotulo="Tipo de chave Pix" largura={4} erro={erroDe('pix_tipo')}>
                    <SelectSistema valor={form.pix_tipo} placeholder="Escolha" opcoes={TIPOS_PIX}
                      onChange={v => setForm(f => ({ ...f, pix_tipo: v, pix_chave: mascaraPix(v, f.pix_chave) }))} />
                  </Campo>
                  <Campo rotulo="Chave Pix" largura={8} erro={erroDe('pix_chave')} onBlur={tocar('pix_chave')}>
                    <input className={`form-input${erroDe('pix_chave') ? ' error' : ''}`} value={form.pix_chave} maxLength={140}
                      disabled={!form.pix_tipo}
                      placeholder={form.pix_tipo === 'email' ? 'financeiro@empresa.com.br' : form.pix_tipo === 'celular' ? '(00) 00000-0000' : form.pix_tipo === 'cnpj' ? '00.000.000/0000-00' : ''}
                      onChange={e => set('pix_chave')(mascaraPix(form.pix_tipo, e.target.value))} />
                  </Campo>
                  {campoDeArquivo('comprovante', 'Um extrato ou print com o nome da empresa e a conta. PDF, JPG ou PNG, até 10 MB.')}
                </Secao>

                <Secao icone={<IconCadeado size={15} />} titulo="Termos e autorizações"
                  nota="O Aviso é obrigatório. Os usos opcionais podem ser recusados sem prejuízo ao contrato.">
                  <div className="perfil-campo l12">
                    {privacidade
                      ? <BlocoDeTermos estado={privacidade} api={api} onMudou={mudouPrivacidade} toast={toast} />
                      : <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>}
                  </div>
                </Secao>

                {/* Os blocos opcionais: montados sempre, e abertos só com a
                    autorização. Retirar a autorização fecha o bloco e apaga os
                    dados dele. */}
                <div className={`revelar${autorizado('presentes') ? ' aberto' : ''}`}><div>
                  <Secao icone={<IconSparkles size={15} />} titulo="Presentes" nota="Para datas comemorativas e ações de reconhecimento.">
                    <Campo rotulo="Aniversário" largura={3} erro={erroDe('aniversario')} onBlur={tocar('aniversario')}>
                      <input className={`form-input${erroDe('aniversario') ? ' error' : ''}`} inputMode="numeric"
                        value={form.aniversario} placeholder="dd/mm"
                        onChange={e => set('aniversario')(mascaraAniversario(e.target.value))} />
                    </Campo>
                    <Campo rotulo="Como prefere receber presentes" largura={5}>
                      <SelectSistema valor={form.presente_preferencia} onChange={set('presente_preferencia')} placeholder="Escolha"
                        opcoes={PRESENTES} />
                    </Campo>
                    <Campo rotulo="Camiseta" largura={4}>
                      <SelectSistema valor={form.camiseta} onChange={set('camiseta')} placeholder="Tamanho"
                        opcoes={CAMISETAS.map(v => ({ valor: v, label: v }))} />
                    </Campo>
                    <div className={`revelar perfil-campo l12${form.presente_preferencia === 'sheep' ? ' aberto' : ''}`}>
                      <div>
                        <fieldset className="perfil-gostos" disabled={form.presente_preferencia !== 'sheep'}>
                          <legend className="form-label">Do que você gosta?</legend>
                          <div className="perfil-gostos-lista">
                            {GOSTOS.map(g => {
                              const ligado = gostosDe(form.presente_gostos).includes(g);
                              return (
                                <label key={g.valor} className={`perfil-gosto${ligado ? ' ligado' : ''}`}>
                                  <input type="checkbox" className="form-checkbox" checked={ligado}
                                    onChange={e => set('presente_gostos')(alternarGosto(form.presente_gostos, g.valor, e.target.checked))} />
                                  {g.label}
                                </label>
                              );
                            })}
                          </div>
                        </fieldset>
                      </div>
                    </div>
                    <div className="form-group perfil-campo l12">
                      <span className="form-label">O endereço para brindes é diferente?</span>
                      <SegSwitch<'sim' | 'nao' | ''> valor={form.brinde_diferente as 'sim' | 'nao' | ''} pequeno
                        onChange={set('brinde_diferente')}
                        opcoes={[{ valor: 'nao', label: 'Não' }, { valor: 'sim', label: 'Sim' }]} />
                    </div>
                    <div className={`revelar perfil-campo l12${form.brinde_diferente === 'sim' ? ' aberto' : ''}`}>
                      <div><div className="perfil-campos">{camposDeEndereco('brinde_', 'CEP para brindes')}</div></div>
                    </div>
                  </Secao>
                </div></div>

                <div className={`revelar${autorizado('emergencia') ? ' aberto' : ''}`}><div>
                  <Secao icone={<IconSocorro size={15} />} titulo="Contato de emergência" nota="Acionado apenas numa emergência.">
                    <Campo rotulo="Nome do contato" largura={5}>
                      <input className="form-input" value={form.emergencia_nome} maxLength={120}
                        onChange={e => set('emergencia_nome')(e.target.value)} />
                    </Campo>
                    <Campo rotulo="Telefone" largura={4} erro={erroDe('emergencia_telefone')} onBlur={tocar('emergencia_telefone')}>
                      <input className={`form-input${erroDe('emergencia_telefone') ? ' error' : ''}`} inputMode="tel"
                        value={form.emergencia_telefone} placeholder="(00) 00000-0000"
                        onChange={e => set('emergencia_telefone')(mascaraTelefone(e.target.value))} />
                    </Campo>
                    <Campo rotulo="Relação com você" largura={3}>
                      <input className="form-input" value={form.emergencia_parentesco} maxLength={40} placeholder="Cônjuge, pai, mãe"
                        onChange={e => set('emergencia_parentesco')(e.target.value)} />
                    </Campo>
                  </Secao>
                </div></div>

                <div className={`revelar${autorizado('imagem') ? ' aberto' : ''}`}><div>
                  <Secao icone={<IconImage size={15} />} titulo="Imagem" nota="Para propostas, o site e as redes da Sheep.">
                    {campoDeArquivo('foto', 'JPG ou PNG, com pelo menos 400 por 400 pixels.')}
                    <Campo rotulo="Cargo ou especialidade para divulgação" largura={12}>
                      <input className="form-input" value={form.cargo_divulgacao} maxLength={80}
                        placeholder="Desenvolvedor Back-end Sênior"
                        onChange={e => set('cargo_divulgacao')(e.target.value)} />
                    </Campo>
                  </Secao>
                </div></div>
              </div>
            </div>
          ) : (
            <div key="acoes" className="painel-principal-corpo perfil-trilha-corpo troca">
              {acoes.length === 0 ? (
                <p className="perfil-trilha-vazia">
                  Nada registrado ainda. Toda alteração que você fizer no painel aparece aqui.
                </p>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Ação</th>
                      <th>Alvo</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Quando</th>
                    </tr>
                  </thead>
                  <tbody>
                    {acoes.map((a, i) => (
                      <tr key={`${a.criado_em}-${i}`}>
                        <td style={{ fontWeight: 600 }}>
                          {rotuloAcao(a.acao)}{' '}
                          {a.origem === 'ia' && <span className="usuarios-tag" title="Feito por uma IA conectada em seu nome">pela IA</span>}
                          {a.origem === 'fora' && a.acao !== 'acesso_fora_da_tela' && <span className="usuarios-tag" title="Sua sessão foi usada por um programa, e não por uma tela do portal">fora da tela</span>}
                        </td>
                        <td style={{ color: 'var(--gray2)', fontSize: 12 }}>{a.alvo ?? '-'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {formatarData(a.criado_em)} <span className="perfil-relativo">{tempoRelativo(a.criado_em)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="perfil-nota">
                A auditoria registra o que é <strong>escrito</strong> no sistema. Consultar, abrir um card ou
                baixar um anexo não deixa rastro - por isso o número de ações é menor do que o seu uso real.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
