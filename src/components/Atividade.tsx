// ─────────────────────────────────────────────────────────────────────────────
//  Atividade: o diário e a conversa, de qualquer coisa que tenha os dois.
//
//  Duas coisas diferentes, e por isso duas abas. O diário é escrito pelo
//  sistema, não se responde e não se apaga - é o que aconteceu. A conversa é
//  escrita por gente, tem thread, marcação e anexo. Misturar as duas numa lista
//  só faz a conversa se perder no meio de vinte "mudou o prazo".
//
//  Nasceu na gaveta de tarefa e saiu de lá quando o painel da oportunidade passou a
//  querer a mesma coisa. O que muda de um dono para o outro fica todo nas
//  quatro funções que ele recebe - ler, enviar, excluir e baixar o anexo -, e
//  nada aqui dentro sabe se está falando de uma tarefa ou de uma oportunidade.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconAlert, IconChevronRight, IconClip, IconDownload, IconEdit, IconEye, IconJoinha, IconSpinner, IconTrash, IconX,
} from './icons';
import { PreviaArquivo } from './PreviaArquivo';
import { Dialogo } from './Dialogo';
import { quando, tamanho as fmtTamanho } from '../lib/datas';
import { arquivosColados } from '../lib/colarArquivos';
import { CampoTexto } from './CampoTexto';
import { pecaDaMarcacao } from './EditorRico';
import { TextoRico } from './TextoRico';
import { Avatar, type Pessoa } from '../admin/FormularioTarefa';

/** Uma linha do diário, já em português.
 *
 *  A frase vem pronta de quem chama: "alterou a etapa" numa tarefa e "moveu o
 *  oportunidade" no funil saem de vocabulários diferentes, e traduzir os dois aqui
 *  dentro amarraria este arquivo às duas telas. */
export interface EventoAtividade {
  id: number;
  usuario_nome: string;
  /** O verbo e o complemento: "criou a tarefa", "anexou um arquivo". */
  texto: string;
  /** O antes e o depois, quando existem. Saem como "de X para Y". */
  de: string | null;
  para: string | null;
  /** O que a ação atingiu, quando não é uma passagem de um valor a outro:
   *  "anexou contrato.pdf". Sai destacado, e sem preposição na frente. */
  alvo?: string | null;
  criado_em: string;
}

export interface AnexoDoComentario {
  id: number;
  nome: string;
  tipo: string;
  tamanho: number;
}

export interface ComentarioAtividade {
  id: number;
  pai_id: number | null;
  usuario_id: string | null;
  usuario_nome: string;
  foto_url: string | null;
  texto: string;
  criado_em: string;
  editado_em: string | null;
  mencoes: { usuario_id: string; nome: string | null }[];
  anexos: AnexoDoComentario[];
  /** Quem deu joinha. Ausente onde a conversa não tem joinha - o funil. */
  joinhas?: { usuario_id: string; nome: string | null }[];
}

/** Uma etapa que pode ser marcada no texto com `#`. Só o funil tem: numa
 *  tarefa não há etapa a que chamar alguém. */
export interface EtapaMarcavel {
  id: number;
  nome: string;
  cor: string;
}

/** Anexo ainda no navegador, esperando o envio do comentário. */
export interface AnexoPendente {
  nome: string;
  tipo: string;
  tamanho: number;
  base64: string;
}

/** Por arquivo. Cada anexo sobe num pedido só dele, e o pedido da Vercel para
 *  em 4,5 MB: em base64, 3 MB chegam com folga. */
const LIMITE_ANEXO = 3 * 1024 * 1024;

const fmtDataHora = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
};

/** Rótulo de cada campo no diário. */
/** Texto com marcações, dividido em pedaços para o chip ser desenhado.
 *  O formato gravado é `@[Nome](id)`: guarda o nome do momento e o id para a
 *  ligação, sem depender de o nome continuar igual daqui a um ano. */
const MARCA = /@\[([^\]]+)\]\(([^)]+)\)/g;

function pedacos(texto: string): { tipo: 'texto' | 'marca'; valor: string; id?: string }[] {
  const saida: { tipo: 'texto' | 'marca'; valor: string; id?: string }[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(MARCA)) {
    if (m.index > ultimo) saida.push({ tipo: 'texto', valor: texto.slice(ultimo, m.index) });
    saida.push({ tipo: 'marca', valor: m[1], id: m[2] });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) saida.push({ tipo: 'texto', valor: texto.slice(ultimo) });
  return saida;
}

/** Os ids marcados dentro do texto, para o servidor gravar a ligação. */
export function idsMarcados(texto: string): string[] {
  return [...new Set([...texto.matchAll(MARCA)].map(m => m[2]))];
}

/** O que aparece dentro de um pedaço de texto puro: endereço clicável, marcação
 *  antiga (`@apelido`, escrita antes do formato com id) e etapa (`#[Nome]`).
 *
 *  As duas últimas existem porque a conversa do funil já estava escrita assim
 *  quando esta caixa virou a de lá: um comentário de seis meses atrás continua
 *  se lendo igual. */
const SOLTAS = /(https?:\/\/[^\s]+)|#\[([^\]]+)\]|@([\w.]+)/g;

function pedacosSoltos(texto: string, etapas?: EtapaMarcavel[], chave = ''): React.ReactNode[] {
  const saida: React.ReactNode[] = [];
  let ultimo = 0;
  let i = 0;
  for (const m of texto.matchAll(SOLTAS)) {
    const em = m.index ?? 0;
    if (em > ultimo) saida.push(texto.slice(ultimo, em));
    if (m[1]) {
      // Pontuação colada no fim não é do endereço: "veja o link." não abre
      // uma página terminada em ponto.
      let url = m[1];
      const cauda = /[.,;:!?)\]]+$/.exec(url)?.[0] ?? '';
      if (cauda) url = url.slice(0, -cauda.length);
      saida.push(
        <a key={`${chave}${i++}`} href={url} target="_blank" rel="noopener noreferrer"
          className="ativ-endereco" onClick={e => e.stopPropagation()}>{url}</a>,
      );
      if (cauda) saida.push(cauda);
    } else if (m[2]) {
      const etapa = etapas?.find(x => x.nome === m[2]);
      saida.push(
        <span key={`${chave}${i++}`} className="ativ-marca ativ-marca-etapa"
          style={etapa ? ({ ['--marca-cor' as string]: etapa.cor }) : undefined}>#{m[2]}</span>,
      );
    } else {
      saida.push(<span key={`${chave}${i++}`} className="ativ-marca">@{m[3]}</span>);
    }
    ultimo = em + m[0].length;
  }
  if (ultimo < texto.length) saida.push(texto.slice(ultimo));
  return saida;
}

/** O comentário lido: as marcas da casa - negrito, itálico, sublinhado, lista,
 *  link -, pela mesma regra da descrição da tarefa, e as menções e etapas como
 *  chips dentro de cada trecho. `eu` acende a marcação de quem está lendo: é o
 *  que faz a pessoa achar o próprio nome numa anotação longa. */
export function TextoDoComentario({ texto, etapas, eu, onMarcar }: {
  texto: string; etapas?: EtapaMarcavel[]; eu?: string | null;
  /** Marca e desmarca as caixas do texto; sem ele elas só mostram. */
  onMarcar?: (linha: number) => void;
}) {
  return (
    <TextoRico texto={texto} className="ativ-texto" onMarcar={onMarcar}
      trecho={(t, chave) => pedacos(t).flatMap((p, i): React.ReactNode[] => (
        p.tipo === 'marca'
          ? [<span key={`${chave}m${i}`} className={`ativ-marca${eu && p.id === eu ? ' ativ-marca-eu' : ''}`}>@{p.valor}</span>]
          : pedacosSoltos(p.valor, etapas, `${chave}s${i}-`)
      ))} />
  );
}

/** O texto gravado de volta para a caixa: `@[Nome](id)` vira `@Nome`, que é o
 *  que se escreve, e o id fica guardado para a gravação refazer a ligação. */
function paraEscrita(gravado: string) {
  const marcados = new Map<string, string>();
  const texto = gravado.replace(MARCA, (_, nome: string, id: string) => {
    marcados.set(nome, id);
    return `@${nome}`;
  });
  return { texto, marcados };
}

/** Caixa de escrita, com marcação por `@` e anexos. Mora aqui por ser a da
 *  conversa, e sai daqui para o mural da equipe, que escreve do mesmo jeito. */
export function Escrever({ pessoas, etapas, autoFoco, rotuloEnvio, permiteAnexo, onEnviar, onCancelar,
  inicial, erroInicial, anexosExistentes, enterQuebraLinha, placeholder, rotulo, linhas = 2 }: {
  /** Texto de várias linhas, como uma anotação: Enter quebra a linha, como no
   *  campo de texto da casa, e quem grava é o botão ou o Ctrl+Enter. Sem isto,
   *  é caixa de comentário: Enter envia. */
  enterQuebraLinha?: boolean;
  /** O convite do campo vazio, quando não é o de comentário. */
  placeholder?: string;
  /** O nome do campo para o leitor de tela. */
  rotulo?: string;
  /** Quantas linhas o campo mostra vazio. */
  linhas?: number;
  /** O texto gravado de um comentário que está sendo editado. */
  inicial?: string;
  /** Os anexos que o comentário editado já tem. Aparecem na caixa com o X de
   *  tirar, ao lado dos novos: editar o comentário é editar tudo o que ele
   *  leva, e não só o texto. */
  anexosExistentes?: AnexoDoComentario[];
  /** O erro da tentativa anterior, quando a caixa reabre depois de o servidor
   *  recusar a edição. */
  erroInicial?: string;
  pessoas: Pessoa[];
  /** Quando existem, `#` abre a lista delas. Só o funil as tem. */
  etapas?: EtapaMarcavel[];
  autoFoco?: boolean;
  /** Onde não há onde guardar o arquivo, o clipe não aparece: um botão que
   *  promete o que o outro lado não faz é pior que a ausência dele. */
  permiteAnexo?: boolean;
  rotuloEnvio: string;
  /** Envia e espera. Devolve o erro do servidor, ou `null` quando gravou - e só
   *  então a caixa se esvazia. `false` é "não enviou, e está tudo bem": quem
   *  pediu confirmação e ouviu um não; o texto e os anexos ficam na caixa, sem
   *  erro. `removidos` são os ids dos anexos existentes que a pessoa tirou;
   *  fora da edição, vem sempre vazio. */
  onEnviar: (texto: string, anexos: AnexoPendente[], removidos: number[]) => Promise<string | null | false>;
  onCancelar?: () => void;
}) {
  const [partida] = useState(() => paraEscrita(inicial ?? ''));
  const [texto, setTexto] = useState(partida.texto);
  const [anexos, setAnexos] = useState<AnexoPendente[]>([]);
  /** Dos anexos que o comentário já tinha, os que continuam. */
  const [ficam, setFicam] = useState<AnexoDoComentario[]>(anexosExistentes ?? []);
  const [erro, setErro] = useState<string | null>(erroInicial ?? null);
  const [enviando, setEnviando] = useState(false);
  /** Busca aberta pelo `@`: o trecho digitado depois dele e onde ele começa. */
  /** A marcação sendo escrita. `paraCima` e `altura` são medidos na hora de
   *  abrir: a caixa de comentário fica no pé do painel, e a lista para baixo
   *  nascia atrás da borda dele. */
  const [busca, setBusca] = useState<{
    tipo: 'pessoa' | 'etapa'; termo: string; paraCima: boolean; altura: number;
    /** Onde a lista nasce na tela: ela mora num portal no `body`, fixa, para
     *  nenhum `overflow` de quem abriga a caixa a recortar. */
    esquerda: number; largura: number; topo: number; base: number;
    /** Onde o `@` está: o pedaço de texto da caixa e a posição dentro dele. */
    no: Text; inicio: number;
  } | null>(null);
  const campo = useRef<HTMLDivElement | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  /** O item destacado na lista de menções. As setas o movem, o Enter e o Tab
   *  escolhem ele, e o ponteiro passando por cima também o move - mouse e
   *  teclado mexem no mesmo destaque, sem dois "escolhidos" na tela. */
  const [realce, setRealce] = useState(0);
  const listaMencoes = useRef<HTMLUListElement>(null);

  /** Procura um `@` - ou um `#`, onde há etapas - em aberto imediatamente antes
   *  do cursor. Só vale se ele começar palavra: um e-mail digitado no meio da
   *  frase não abre a lista.
   *
   *  A caixa é o campo formatado da casa, e não um `textarea`: o cursor é lido
   *  da seleção, no pedaço de texto em que ele está. */
  function verMarcacao() {
    const sel = window.getSelection();
    const faixa = sel && sel.rangeCount && sel.isCollapsed ? sel.getRangeAt(0) : null;
    const no = faixa?.startContainer;
    if (!faixa || !no || no.nodeType !== Node.TEXT_NODE || !campo.current?.contains(no)) {
      setBusca(null);
      return;
    }
    const cursor = faixa.startOffset;
    const antes = (no.textContent ?? '').slice(0, cursor);
    const m = /(^|\s)@([^\s@]*)$/.exec(antes);
    const e = etapas?.length ? /(^|\s)#([^\s#\[\]]*)$/.exec(antes) : null;
    const achado = m ?? e;
    if (!achado) { setBusca(null); return; }
    // Abre para o lado que tem espaço, e nunca maior que ele: melhor curta e
    // inteira do que longa e cortada.
    const r = campo.current?.getBoundingClientRect();
    const abaixo = r ? window.innerHeight - r.bottom - 12 : 999;
    const acima = r ? r.top - 12 : 0;
    const paraCima = abaixo < 200 && acima > abaixo;
    setBusca({
      tipo: m ? 'pessoa' : 'etapa',
      termo: achado[2],
      no: no as Text,
      inicio: cursor - achado[2].length - 1,
      paraCima,
      altura: Math.max(120, Math.min(220, (paraCima ? acima : abaixo) - 8)),
      esquerda: r?.left ?? 0,
      largura: r?.width ?? 280,
      topo: (r?.bottom ?? 0) + 4,
      base: window.innerHeight - (r?.top ?? 0) + 4,
    });
  }

  const contem = (nome: string) => nome.toLocaleLowerCase('pt-BR')
    .includes((busca?.termo ?? '').toLocaleLowerCase('pt-BR'));
  const candidatos = busca?.tipo === 'pessoa'
    ? pessoas.filter(p => contem(p.nome)).slice(0, 6) : [];
  const candidatasEtapas = busca?.tipo === 'etapa'
    ? (etapas ?? []).filter(x => contem(x.nome)).slice(0, 6) : [];
  const totalNaLista = candidatos.length || candidatasEtapas.length;

  // A cada letra digitada a lista muda, e o destaque volta para o primeiro: o
  // item que estava destacado pode nem estar mais nela.
  useEffect(() => { setRealce(0); }, [busca?.termo, busca?.tipo]);
  // A lista é fixa na tela: rolar o que está por baixo a descolaria do campo,
  // e ela fecha. Rolar a própria lista não conta.
  const aberta = !!busca;
  useEffect(() => {
    if (!aberta) return;
    const aoRolar = (e: Event) => {
      if (listaMencoes.current && e.target instanceof Node && listaMencoes.current.contains(e.target)) return;
      setBusca(null);
    };
    window.addEventListener('scroll', aoRolar, true);
    return () => window.removeEventListener('scroll', aoRolar, true);
  }, [aberta]);
  // O destacado fica sempre à vista, mesmo quando a lista rola.
  useEffect(() => {
    listaMencoes.current?.querySelector('[data-realce="sim"]')?.scrollIntoView({ block: 'nearest' });
  }, [realce]);

  /** Quem foi marcado nesta escrita: nome que foi para o texto -> id.
   *
   *  O texto gravado continua sendo `@[Nome](id)`, que é o que segura a ligação
   *  quando alguém muda de nome. Mas o que se escreve é `@Nome`: o formato cru
   *  punha um código de 36 caracteres no meio da frase de quem está escrevendo.
   *  A conversão acontece no envio. */
  const marcados = useRef(partida.marcados);

  /**
   * Destaca o `@Nome Completo` que foi escrito à mão ou colado, e não
   * escolhido na lista: o nome de alguém do sistema, inteiro, vira a mesma
   * peça da escolha e entra nas marcações - é o que faz o recado colado do
   * WhatsApp marcar quem ele cita.
   *
   * Só depois de o nome terminar (espaço, pontuação): com o cursor colado no
   * fim dele, a pessoa ainda pode estar escrevendo um nome mais longo. Depois
   * de uma colagem, ao sair do campo e ao publicar, `tudo` não espera - não
   * há mais nada vindo. O texto não muda - a peça escreve o mesmo `@Nome` -,
   * então a caixa não precisa ser avisada de nada.
   */
  const colando = useRef(false);
  function realcarNomesEscritos(tudo = false) {
    const raiz = campo.current;
    if (!raiz) return;
    const nomes = new Map<string, string>();
    for (const p of pessoas) nomes.set(p.nome, p.id);
    for (const [nome, id] of marcados.current) nomes.set(nome, id);
    if (nomes.size === 0) return;
    const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lista = [...nomes.keys()].filter(Boolean).sort((a, b) => b.length - a.length).map(escapar);
    const procura = new RegExp(`@(${lista.join('|')})(?=$|[^\\p{L}\\p{N}_])`, 'u');

    const sel = window.getSelection();
    const cursorNo = sel && sel.rangeCount ? sel.anchorNode : null;
    const cursorEm = sel && sel.rangeCount ? sel.anchorOffset : -1;
    let novoCursor: { no: Text; em: number } | null = null;

    const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
      acceptNode: n => ((n.parentElement?.closest('.ativ-marca')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const textos: Text[] = [];
    for (let n = andar.nextNode(); n; n = andar.nextNode()) textos.push(n as Text);

    for (let no of textos) {
      for (;;) {
        const m = procura.exec(no.data);
        if (!m) break;
        const ini = m.index;
        const fim = ini + m[0].length;
        // O cursor no fim exato do nome: ainda pode vir mais nome.
        if (!tudo && no === cursorNo && cursorEm === fim) break;
        const depois = no.splitText(fim);
        const meio = no.splitText(ini);
        const peca = document.createElement('span');
        peca.className = 'ativ-marca';
        peca.contentEditable = 'false';
        peca.textContent = `@${m[1]}`;
        meio.replaceWith(peca);
        marcados.current.set(m[1], nomes.get(m[1])!);
        if (no === cursorNo && cursorEm > fim) novoCursor = { no: depois, em: cursorEm - fim };
        no = depois;
      }
    }
    if (novoCursor && sel) {
      const faixa = document.createRange();
      faixa.setStart(novoCursor.no, Math.min(novoCursor.em, novoCursor.no.length));
      faixa.collapse(true);
      sel.removeAllRanges();
      sel.addRange(faixa);
    }
  }

  /** Devolve o texto com as marcações no formato de gravação. Os nomes mais
   *  longos primeiro: "Ana" não pode comer o "@Ana Paula" de alguém. */
  function comMarcacoes(t: string) {
    let saida = t;
    for (const [nome, id] of [...marcados.current].sort((a, b) => b[0].length - a[0].length)) {
      saida = saida.split(`@${nome}`).join(`@[${nome}](${id})`);
    }
    return saida;
  }

  /** A pessoa entra no campo como a peça destacada, e não como texto solto: é
   *  o que deixa ver de relance quem foi marcado. O espaço depois dela é o
   *  lugar do cursor - colado na peça, ele não teria onde ficar. */
  function marcar(p: Pessoa) {
    marcados.current.set(p.nome, p.id);
    const nome = p.nome.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    inserir(`${pecaDaMarcacao(nome)}&nbsp;`, true);
  }

  /** A etapa entra já no formato final, `#[Nome]`: o nome dela tem espaço, e
   *  `#Confecção da proposta` não teria onde terminar. */
  function marcarEtapa(x: EtapaMarcavel) {
    inserir(`#[${x.nome}] `);
  }

  /** Troca o `@termo` digitado pela marcação. Pela seleção e pelo comando de
   *  escrever do navegador, como uma digitação: o campo avisa a mudança sozinho,
   *  o cursor fica depois do nome, e o Ctrl+Z desfaz. */
  function inserir(trecho: string, html = false) {
    const sel = window.getSelection();
    if (!busca || !sel || !sel.rangeCount || !busca.no.isConnected) { setBusca(null); return; }
    const cursor = sel.getRangeAt(0);
    const alvo = document.createRange();
    alvo.setStart(busca.no, Math.max(0, busca.inicio));
    alvo.setEnd(cursor.startContainer, cursor.startOffset);
    sel.removeAllRanges();
    sel.addRange(alvo);
    document.execCommand(html ? 'insertHTML' : 'insertText', false, trecho);
    setBusca(null);
  }

  async function escolherArquivos(lista: FileList | File[] | null) {
    setErro(null);
    const novos: AnexoPendente[] = [];
    for (const f of Array.from(lista ?? [])) {
      if (f.size > LIMITE_ANEXO) {
        setErro(`"${f.name}" tem ${fmtTamanho(f.size)} e o limite é ${fmtTamanho(LIMITE_ANEXO)}.`);
        continue;
      }
      const base64 = await new Promise<string>(resolve => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
        fr.readAsDataURL(f);
      });
      novos.push({ nome: f.name, tipo: f.type || 'application/octet-stream', tamanho: f.size, base64 });
    }
    setAnexos(a => [...a, ...novos]);
    if (arquivo.current) arquivo.current.value = '';
  }

  /**
   * O comentário só aparece na conversa depois de gravado e relido.
   *
   * Ele subia no gesto, com um id provisório, e o anexo dele não tinha de onde
   * ser aberto até a releitura trazer o id de verdade: o print aparecia, o
   * clique no olho não fazia nada, e um segundo depois abria. Enquanto vai e
   * volta, o botão gira e o texto fica na caixa - se o servidor recusar, nada
   * do que se escreveu se perde.
   */
  async function enviar() {
    // O campo editável escreve o espaço do fim como espaço que não quebra; no
    // texto guardado ele volta a ser espaço comum.
    const limpo = texto.replace(/\u00a0/g, ' ').trim();
    if ((!limpo && anexos.length === 0 && ficam.length === 0) || enviando) return;
    setEnviando(true);
    setErro(null);
    const removidos = (anexosExistentes ?? []).filter(a => !ficam.some(f => f.id === a.id)).map(a => a.id);
    // O nome escrito por último, ainda sem destaque, entra nas marcações antes
    // de o texto sair.
    realcarNomesEscritos(true);
    const falha = await onEnviar(comMarcacoes(limpo), anexos, removidos);
    setEnviando(false);
    if (falha === false) return;
    if (falha) { setErro(falha); return; }
    setTexto('');
    setAnexos([]);
  }

  return (
    <div className="ativ-escrever">
      <div className="ativ-campo-caixa">
        {/* O campo da casa: Ctrl+B, Ctrl+I e Ctrl+U formatam, "- " abre lista,
            e o texto sai guardado com as marcas leves, como a descrição da
            tarefa. */}
        <CampoTexto
          caixaRef={campo}
          marcados={[...partida.marcados.keys()]}
          className="ativ-campo"
          linhas={linhas}
          alturaMaxima={enterQuebraLinha ? 360 : 240}
          valor={texto}
          autoFocus={autoFoco}
          ariaLabel={rotulo ?? 'Comentário'}
          placeholder={placeholder ?? (etapas?.length
            ? 'Escreva um comentário. Use @ para marcar alguém e # para uma etapa.'
            : 'Escreva um comentário. Use @ para marcar alguém.')}
          onMudar={t => {
            setTexto(t);
            realcarNomesEscritos(colando.current);
            colando.current = false;
            verMarcacao();
          }}
          aoTeclar={e => {
            const lista = busca && totalNaLista > 0;
            if (e.key === 'Escape' && busca) { e.preventDefault(); setBusca(null); return; }
            // Com a lista de menções aberta, as setas andam pelo destaque (dando
            // a volta nas pontas) e Enter ou Tab escolhem o destacado.
            if (lista && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              const passo = e.key === 'ArrowDown' ? 1 : -1;
              setRealce(i => (i + passo + totalNaLista) % totalNaLista);
              return;
            }
            if (lista && (e.key === 'Enter' || e.key === 'Tab')) {
              e.preventDefault();
              const i = Math.min(realce, totalNaLista - 1);
              if (candidatos.length) marcar(candidatos[i]);
              else marcarEtapa(candidatasEtapas[i]);
              return;
            }
            // Enter envia, Shift+Enter quebra linha: é o que a mão já espera de
            // uma caixa de comentário. Dentro de uma lista, Enter abre o item
            // seguinte - e num item vazio, sai dela -, como em qualquer editor.
            // Shift+Enter abre uma linha nova como bloco próprio, que é o que o
            // Enter faz na descrição da tarefa. Deixado ao navegador, ele põe
            // uma quebra dentro do mesmo bloco, e o "- " da linha de baixo
            // transformaria as duas linhas numa lista só.
            // Na anotação, Enter é do campo, como na descrição da tarefa, e o
            // Ctrl+Enter é quem grava.
            if (enterQuebraLinha) {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void enviar(); }
              return;
            }
            if (e.key === 'Enter' && e.shiftKey) {
              e.preventDefault();
              document.execCommand('insertParagraph');
              return;
            }
            if (e.key === 'Enter') {
              if (document.queryCommandState('insertUnorderedList')) return;
              e.preventDefault();
              void enviar();
            }
          }}
          onBlur={() => { realcarNomesEscritos(true); setTimeout(() => setBusca(null), 120); }}
          // O print colado entra como anexo, igual ao que o clipe traria. Texto
          // colado segue sendo texto: o evento só é engolido quando veio arquivo.
          aoColar={e => {
            colando.current = true;
            if (!permiteAnexo) return;
            const colados = arquivosColados(e.clipboardData);
            if (!colados.length) return;
            e.preventDefault();
            void escolherArquivos(colados);
          }}
        />
        {busca && (candidatos.length > 0 || candidatasEtapas.length > 0) && (
          createPortal(
          <ul ref={listaMencoes} className={`ativ-mencoes${busca.paraCima ? ' para-cima' : ''}`}
            style={{
              maxHeight: busca.altura, left: busca.esquerda, width: busca.largura,
              ...(busca.paraCima ? { bottom: busca.base } : { top: busca.topo }),
            }} role="listbox">
            {candidatos.map((p, i) => (
              <li key={p.id} role="option" aria-selected={i === realce}>
                <button type="button" tabIndex={-1}
                  className={i === realce ? 'ativo' : undefined}
                  data-realce={i === realce ? 'sim' : undefined}
                  onMouseEnter={() => setRealce(i)}
                  onMouseDown={e => { e.preventDefault(); marcar(p); }}>
                  <Avatar nome={p.nome} foto={p.foto_url} size={20} />
                  <span>{p.nome}</span>
                </button>
              </li>
            ))}
            {candidatasEtapas.map((x, i) => (
              <li key={x.id} role="option" aria-selected={i === realce}>
                <button type="button" tabIndex={-1}
                  className={i === realce ? 'ativo' : undefined}
                  data-realce={i === realce ? 'sim' : undefined}
                  onMouseEnter={() => setRealce(i)}
                  onMouseDown={e => { e.preventDefault(); marcarEtapa(x); }}>
                  {/* O mesmo ponto da pílula de etapa: a cor é o que identifica
                      a etapa em todo o funil. */}
                  <span className="ativ-mencao-ponto" style={{ background: x.cor }} aria-hidden="true" />
                  <span>{x.nome}</span>
                </button>
              </li>
            ))}
          </ul>,
          document.body)
        )}
      </div>

      {(anexos.length > 0 || ficam.length > 0) && (
        <ul className="ativ-anexos">
          {/* Os que o comentário já tinha vêm primeiro, na ordem de antes, e saem
              pelo mesmo X dos novos. Tirar aqui só vale quando salvar: cancelar
              devolve tudo como estava. */}
          {ficam.map(a => (
            <li key={`ja-${a.id}`}>
              <IconClip size={12} />
              <span className="ativ-anexo-nome">{a.nome}</span>
              <span className="ativ-anexo-peso">{fmtTamanho(a.tamanho)}</span>
              <button type="button" aria-label={`Tirar ${a.nome}`} title="Tirar do comentário"
                onClick={() => setFicam(x => x.filter(k => k.id !== a.id))}>
                <IconX size={11} />
              </button>
            </li>
          ))}
          {anexos.map((a, i) => (
            <li key={i}>
              <IconClip size={12} />
              <span className="ativ-anexo-nome">{a.nome}</span>
              <span className="ativ-anexo-peso">{fmtTamanho(a.tamanho)}</span>
              <button type="button" aria-label={`Tirar ${a.nome}`}
                onClick={() => setAnexos(x => x.filter((_, k) => k !== i))}>
                <IconX size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {erro && <p className="ativ-erro surge"><IconAlert size={12} />{erro}</p>}

      <div className="ativ-acoes">
        {permiteAnexo && (
          <>
            <input ref={arquivo} type="file" multiple hidden
              onChange={e => void escolherArquivos(e.target.files)} />
            <button type="button" className="ativ-botao-fraco" onClick={() => arquivo.current?.click()}
              title="Anexar arquivo, ou cole um print com Ctrl+V no campo">
              <IconClip size={13} />
              Anexar
            </button>
          </>
        )}
        <span style={{ flex: 1 }} />
        {onCancelar && (
          <button type="button" className="ativ-botao-fraco" onClick={onCancelar}>Cancelar</button>
        )}
        <button type="button" className="ativ-botao"
          disabled={enviando || (!texto.trim() && !anexos.length && !ficam.length)}
          aria-busy={enviando} onClick={() => void enviar()}>
          {enviando && <IconSpinner size={13} />}
          {rotuloEnvio}
        </button>
      </div>
    </div>
  );
}

/** Quanto dura a abertura. Espelha o `--transition-spring` do `.revelar`, com
 *  uma folga para as classes só saírem depois de a animação terminar. */
const ABERTURA_MS = 260;

/** A fala que acabou de chegar entra abrindo espaço, em vez de aparecer pronta.
 *
 *  Um comentário novo empurra o campo de escrever para baixo, e o que empurra o
 *  resto da coluna anima a altura: é o `.revelar` da casa, aberto um quadro
 *  depois de montar, que é o que dá à animação de onde sair. A fala que já
 *  estava na tela quando a conversa abriu não passa por aqui - só o que chega
 *  depois.
 *
 *  Terminada a abertura, as classes saem e sobra um `div` pelado: o
 *  `overflow: hidden` do `.revelar` recortaria a sombra do cartão, e a conversa
 *  ficaria com um chip mais chato que os vizinhos para sempre. */
function Chegando({ novo, children }: { novo: boolean; children: React.ReactNode }) {
  const [fase, setFase] = useState<'fechado' | 'abrindo' | 'pronto'>(novo ? 'fechado' : 'pronto');

  useEffect(() => {
    if (fase === 'fechado') {
      const q = requestAnimationFrame(() => setFase('abrindo'));
      return () => cancelAnimationFrame(q);
    }
    if (fase === 'abrindo') {
      const t = window.setTimeout(() => setFase('pronto'), ABERTURA_MS);
      return () => window.clearTimeout(t);
    }
  }, [fase]);

  return (
    <div className={fase === 'pronto'
      ? 'ativ-item'
      : `ativ-item revelar${fase === 'abrindo' ? ' aberto' : ''}`}>
      <div>{children}</div>
    </div>
  );
}

/** O joinha do comentário: o desenho e a conta, e os nomes na dica. Quem já deu
 *  vê o botão aceso, e clicar de novo tira. */
function Joinha({ c, usuarioId, pode, onAlternar }: {
  c: ComentarioAtividade;
  usuarioId: string | undefined;
  pode: boolean;
  onAlternar: (c: ComentarioAtividade, ligar: boolean) => void;
}) {
  const lista = c.joinhas ?? [];
  const meu = !!usuarioId && lista.some(j => j.usuario_id === usuarioId);
  const nomes = lista.map(j => (j.usuario_id === usuarioId ? 'você' : j.nome ?? 'alguém'));
  const dica = lista.length
    ? `Joinha de ${nomes.join(', ')}`
    : 'Dar joinha';
  return (
    <button type="button" className={`ativ-joinha${meu ? ' meu' : ''}${lista.length ? ' com-conta' : ''}`}
      title={pode ? (meu ? `${dica}. Clique para tirar o seu.` : dica) : dica}
      aria-label={meu ? 'Tirar joinha' : 'Dar joinha'} aria-pressed={meu}
      disabled={!pode}
      onClick={() => onAlternar(c, !meu)}>
      <IconJoinha size={12} />
      {lista.length > 0 && <span className="ativ-joinha-conta troca" key={lista.length}>{lista.length}</span>}
    </button>
  );
}

function Comentario({ c, respostas, pessoas, etapas, usuarioId, podeComentar, permiteAnexo,
  respondendo, onResponder, onEnviarResposta, onExcluir, onBaixar, onVer, onJoinha,
  ehNovo, edicao, onEditar, onSalvarEdicao }: {
  /** O comentário aberto para edição, nesta conversa ou numa resposta dela. */
  edicao: { id: number; rascunho?: string; erro?: string } | null;
  /** Abre (id) ou fecha (null) a edição. Ausente onde a conversa não se edita. */
  onEditar?: (id: number | null) => void;
  onSalvarEdicao: (c: ComentarioAtividade, texto: string, novos: AnexoPendente[],
    removidos: number[]) => Promise<string | null>;
  /** Ausente onde a conversa não tem joinha. */
  onJoinha?: (c: ComentarioAtividade, ligar: boolean) => void;
  c: ComentarioAtividade;
  respostas: ComentarioAtividade[];
  etapas?: EtapaMarcavel[];
  pessoas: Pessoa[];
  usuarioId: string | undefined;
  podeComentar: boolean;
  permiteAnexo: boolean;
  respondendo: boolean;
  onResponder: (id: number | null) => void;
  onEnviarResposta: (texto: string, anexos: AnexoPendente[]) => Promise<string | null>;
  onExcluir: (c: ComentarioAtividade) => void;
  onBaixar: (a: AnexoDoComentario) => void;
  onVer: (a: AnexoDoComentario) => void;
  /** Se a fala acabou de chegar - a resposta que entra numa conversa que já
   *  está na tela abre espaço, em vez de nascer pronta. */
  ehNovo: (id: number) => boolean;
}) {
  const meu = !!usuarioId && c.usuario_id === usuarioId;
  /** Respostas à vista. Nascem fechadas. */
  const [abertas, setAbertas] = useState(false);

  const bloco = (x: ComentarioAtividade, resposta: boolean) => (
    <div key={x.id} className={`ativ-comentario${resposta ? ' resposta' : ''}`}>
      <Avatar nome={x.usuario_nome} foto={x.foto_url} size={resposta ? 22 : 26} />
      <div className="ativ-corpo">
        <p className="ativ-cabeca">
          <strong>{x.usuario_nome}</strong>
          <span title={fmtDataHora(x.criado_em)}>{quando(x.criado_em)}</span>
          {x.editado_em && (
            <span title={`Editado em ${fmtDataHora(x.editado_em)}`}>editado</span>
          )}
          {/* Só o autor edita e apaga o próprio comentário, e só quem pode
              comentar: é a mesma regra do servidor, e os botões não aparecem
              onde ele recusaria. */}
          {podeComentar && !!usuarioId && x.usuario_id === usuarioId && edicao?.id !== x.id && (
            <>
              {onEditar && (
                <button type="button" className="ativ-apagar ativ-editar" title="Editar comentário"
                  aria-label="Editar comentário" onClick={() => onEditar(x.id)}>
                  <IconEdit size={12} />
                </button>
              )}
              <button type="button" className="ativ-apagar" title="Apagar comentário"
                aria-label="Apagar comentário" onClick={() => onExcluir(x)}>
                <IconTrash size={12} />
              </button>
            </>
          )}
        </p>
        {/* Editar é a mesma área trocando de cara: o texto vira a caixa de
            escrita da conversa, já com o que estava escrito e com os anexos que
            o comentário leva - dá para tirar os que estão e anexar outros. */}
        {edicao?.id === x.id && onEditar ? (
          <div className="troca">
            <Escrever pessoas={pessoas} etapas={etapas} autoFoco rotuloEnvio="Salvar"
              inicial={edicao.rascunho ?? x.texto} erroInicial={edicao.erro}
              permiteAnexo={permiteAnexo} anexosExistentes={x.anexos}
              onEnviar={(t, novos, removidos) => onSalvarEdicao(x, t, novos, removidos)}
              onCancelar={() => onEditar(null)} />
          </div>
        ) : (
          x.texto && <TextoDoComentario texto={x.texto} etapas={etapas} />
        )}
        {/* Na edição os anexos moram dentro da caixa, com o X de tirar. */}
        {x.anexos.length > 0 && edicao?.id !== x.id && (
          <ul className="ativ-anexos">
            {x.anexos.map(a => (
              <li key={a.id}>
                <IconClip size={12} />
                <span className="ativ-anexo-nome">{a.nome}</span>
                <span className="ativ-anexo-peso">{fmtTamanho(a.tamanho)}</span>
                {/* Ver antes de baixar: quase todo anexo de conversa é um print,
                    e abrir a janela custa menos que salvar o arquivo, olhar e
                    apagar depois. */}
                <button type="button" aria-label={`Visualizar ${a.nome}`}
                  title="Visualizar" onClick={() => onVer(a)}>
                  <IconEye size={12} />
                </button>
                <button type="button" aria-label={`Baixar ${a.nome}`}
                  title="Baixar" onClick={() => onBaixar(a)}>
                  <IconDownload size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* O joinha no pé da fala, e não no cabeçalho com o nome: é a resposta
            de quem leu ao que foi dito, e mora embaixo do que foi dito. */}
        {onJoinha && (
          <div className="ativ-reacoes">
            <Joinha c={x} usuarioId={usuarioId} pode={podeComentar && !!usuarioId} onAlternar={onJoinha} />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="ativ-thread">
      {bloco(c, false)}

      {/* As respostas nascem recolhidas: uma conversa com quatro comentários e
          quinze respostas vira uma parede, e o que se procura é o comentário,
          não cada volta dele. Abre uma vez e fica aberta - é o `.revelar` da
          casa, que precisa do conteúdo montado para a altura ter de onde
          crescer. */}
      {respostas.length > 0 && (
        <>
          <button type="button" className="ativ-link ativ-abrir-respostas"
            aria-expanded={abertas} onClick={() => setAbertas(v => !v)}>
            <span className={`entrega-seta${abertas ? ' aberta' : ''}`}>
              <IconChevronRight size={11} />
            </span>
            {abertas
              ? 'Ocultar respostas'
              : `${respostas.length} resposta${respostas.length > 1 ? 's' : ''}`}
          </button>
          <div className={`revelar${abertas ? ' aberto' : ''}`}>
            <div>
              {respostas.map(r => (
                <Chegando key={r.id} novo={ehNovo(r.id)}>{bloco(r, true)}</Chegando>
              ))}
            </div>
          </div>
        </>
      )}
      {podeComentar && (
        respondendo
          ? (
            <div className="ativ-responder">
              <Escrever pessoas={pessoas} etapas={etapas} autoFoco rotuloEnvio="Responder"
                permiteAnexo={permiteAnexo}
                // A resposta gravada aparece com as respostas abertas: recolhidas,
                // ela entraria escondida e pareceria que não foi.
                onEnviar={async (t, a) => {
                  const falha = await onEnviarResposta(t, a);
                  if (!falha) setAbertas(true);
                  return falha;
                }}
                onCancelar={() => onResponder(null)} />
            </div>
          )
          : (
            <button type="button" className="ativ-link" onClick={() => onResponder(c.id)}>
              Responder
            </button>
          )
      )}
      {meu && null}
    </div>
  );
}

/** A última conversa lida de cada tarefa, guardada enquanto a aba do navegador
 *  viver.
 *
 *  Abrir a mesma tarefa duas vezes não deveria custar duas esperas: o conteúdo
 *  volta na hora e a releitura acontece por baixo. Fora do componente de
 *  propósito - dentro dele, o cache morreria junto com o painel, que é
 *  exatamente quando ele precisa sobreviver. */
/** O que já foi lido, por dono. Reabrir a mesma tarefa - ou o mesmo oportunidade -
 *  mostra a conversa que estava e se atualiza por baixo, em vez de piscar um
 *  vazio enquanto a leitura vai e volta. */
const lidas = new Map<string, { eventos: EventoAtividade[]; comentarios: ComentarioAtividade[] }>();
/** As visitas já lidas, por dono, pelo mesmo motivo da conversa. */
const vistosLidos = new Map<string, VistoAtividade[]>();

/** Quem abriu o card: uma linha por pessoa, com a primeira e a última vez. */
export interface VistoAtividade {
  usuario_id: string;
  nome: string;
  foto_url: string | null;
  primeira_em: string;
  ultima_em: string;
  vezes: number;
}

/** "18/11", no relógio de quem está olhando. */
const diaDoMes = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** O que o dono precisa saber fazer. Quatro funções, e nenhuma delas conta ao
 *  componente de que coisa se trata. */
export interface DonoDaAtividade {
  /** Identidade do dono, para o que já foi lido não ser confundido com o de
   *  outro card: `tarefa:12`, `oportunidade:abc`. */
  chave: string;
  ler: () => Promise<{ eventos: EventoAtividade[]; comentarios: ComentarioAtividade[] }>;
  enviar: (texto: string, anexos: AnexoPendente[], paiId: number | null) => Promise<{ error?: string }>;
  excluir: (id: number) => Promise<{ error?: string }>;
  /** Troca o texto de um comentário do próprio autor, e os anexos dele: tira
   *  os `remover` e junta os `novos`. Ausente onde a conversa não se edita - e
   *  aí o lápis não aparece. Com anexos mexidos, devolve a lista final. */
  editar?: (id: number, texto: string, anexos?: { remover: number[]; novos: AnexoPendente[] }) =>
    Promise<{ error?: string; editado_em?: string; anexos?: AnexoDoComentario[] } | null>;
  /** O conteúdo do anexo, na hora de ver ou baixar. Ausente onde comentário não
   *  leva anexo - e aí o clipe também não aparece na caixa de escrita. */
  anexo?: (id: number) => Promise<{ nome: string; tipo: string; base64: string } | null>;
  /** Dá (`ligar`) ou tira o joinha de quem está vendo. Ausente onde a conversa
   *  não tem joinha - e aí o botão não aparece. */
  joinha?: (id: number, ligar: boolean) => Promise<{ error?: string } | null>;
  /** Registra a visita de quem está olhando e devolve quem já abriu o card.
   *  Ausente onde não se guarda quem viu - e aí a aba Visualizações não existe. */
  vistos?: () => Promise<VistoAtividade[] | null>;
}

export function Atividade({ dono, pessoas, etapas, usuarioId, podeComentar }: {
  dono: DonoDaAtividade;
  pessoas: Pessoa[];
  /** As etapas marcáveis com `#`. Só o funil as tem; sem elas, `#` é só texto. */
  etapas?: EtapaMarcavel[];
  usuarioId: string | undefined;
  podeComentar: boolean;
}) {
  const { chave } = dono;
  const [aba, setAba] = useState<'conversa' | 'diario' | 'vistos'>('conversa');
  const [visitas, setVisitas] = useState<VistoAtividade[]>(vistosLidos.get(chave) ?? []);
  // Já lida antes: abre com o que estava e se atualiza por baixo.
  const guardada = lidas.get(chave);
  const [eventos, setEventos] = useState<EventoAtividade[]>(guardada?.eventos ?? []);
  const [comentarios, setComentarios] = useState<ComentarioAtividade[]>(guardada?.comentarios ?? []);
  const [carregando, setCarregando] = useState(!guardada);
  const [respondendo, setRespondendo] = useState<number | null>(null);

  // A função de ler muda a cada render de quem chama; a identidade do dono
  // não. É ela que decide quando reler - com a função na dependência, isto
  // giraria a cada quadro.
  const ler = useRef(dono.ler);
  ler.current = dono.ler;

  const carregar = useCallback(async () => {
    const r = await ler.current();
    const eventos = r?.eventos ?? [];
    const comentarios = r?.comentarios ?? [];
    lidas.set(chave, { eventos, comentarios });
    setEventos(eventos);
    setComentarios(comentarios);
    setCarregando(false);
  }, [chave]);

  useEffect(() => {
    // Sem esqueleto quando já há o que mostrar: a releitura é para trazer o que
    // mudou, não para esvaziar a tela e enchê-la de novo.
    setCarregando(!lidas.has(chave));
    void carregar();
  }, [carregar, chave]);

  // A visita conta uma vez por abertura do card, ao lado da leitura e sem
  // esperar por ela; reler depois de um comentário não é visita nova.
  const lerVistos = useRef(dono.vistos);
  lerVistos.current = dono.vistos;
  useEffect(() => {
    setVisitas(vistosLidos.get(chave) ?? []);
    if (!lerVistos.current) return;
    let vivo = true;
    void lerVistos.current().then(v => {
      if (!vivo || !v) return;
      vistosLidos.set(chave, v);
      setVisitas(v);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [chave]);

  // O que a tela mostra é o que fica guardado: reabrir a tarefa não pode
  // mostrar a conversa de antes do último comentário.
  useEffect(() => { lidas.set(chave, { eventos, comentarios }); }, [chave, eventos, comentarios]);

  /** Grava e relê, e só então o comentário entra na conversa - com o id, as
   *  menções conferidas e os anexos já prontos para abrir. Devolve o erro do
   *  servidor para a caixa mostrar embaixo do texto, que continua lá. */
  async function enviar(texto: string, anexos: AnexoPendente[], paiId: number | null): Promise<string | null> {
    try {
      const r = await dono.enviar(texto, anexos, paiId);
      // Sem resposta nenhuma também é falha: o pedido recusado antes do
      // servidor volta vazio, e contar isso como gravado esvaziava a caixa de
      // um comentário que nunca existiu.
      if (!r) return 'O comentário não chegou ao servidor. Tente de novo.';
      if (r.error) return String(r.error);
      await carregar();
      setRespondendo(null);
      return null;
    } catch {
      return 'A conexão caiu antes de o comentário chegar. Tente de novo.';
    }
  }

  /** O comentário aberto para edição. Volta com o rascunho e o erro quando o
   *  servidor recusa: a caixa reabre com o que a pessoa tinha escrito. */
  const [edicao, setEdicao] = useState<{ id: number; rascunho?: string; erro?: string } | null>(null);

  /** O texto novo entra na conversa no gesto e a caixa fecha; recusada a
   *  gravação, o texto antigo volta e a caixa reabre com o rascunho.
   *
   *  Com anexo novo, a caixa espera a volta do servidor, girando, como no envio
   *  de um comentário: o arquivo só abre com o id que nasce lá, e pintá-lo antes
   *  punha na conversa um anexo que não abre. Tirar anexo não espera. */
  async function salvarEdicao(
    c: ComentarioAtividade, texto: string, novos: AnexoPendente[] = [], removidos: number[] = [],
  ): Promise<string | null> {
    if (!dono.editar) return null;
    const antes = { texto: c.texto, editado_em: c.editado_em, anexos: c.anexos };
    const pintar = (dados: Partial<ComentarioAtividade>) =>
      setComentarios(cs => cs.map(x => (x.id === c.id ? { ...x, ...dados } : x)));
    const mexeuAnexos = novos.length > 0 || removidos.length > 0;
    const gravar = async (): Promise<string | null> => {
      try {
        const r = await dono.editar!(c.id, texto, mexeuAnexos ? { remover: removidos, novos } : undefined);
        if (!r) return 'A edição não chegou ao servidor. Tente de novo.';
        if (r.error) return String(r.error);
        pintar({
          ...(r.editado_em ? { editado_em: r.editado_em } : {}),
          ...(r.anexos ? { anexos: r.anexos } : {}),
        });
        return null;
      } catch {
        return 'A conexão caiu antes de a edição chegar. Tente de novo.';
      }
    };

    if (novos.length > 0) {
      const erro = await gravar();
      if (!erro) {
        pintar({ texto });
        setEdicao(null);
      }
      return erro;
    }

    pintar({
      texto, editado_em: new Date().toISOString(),
      anexos: c.anexos.filter(a => !removidos.includes(a.id)),
    });
    setEdicao(null);
    void (async () => {
      const erro = await gravar();
      if (erro) {
        pintar(antes);
        setEdicao({ id: c.id, rascunho: texto, erro });
      }
    })();
    return null;
  }

  /** O comentário à espera da confirmação de exclusão. Apagar não tem volta, e
   *  a lixeira mora ao lado do lápis: um clique errado não pode levar a fala,
   *  as respostas e os anexos de uma vez. */
  const [apagando, setApagando] = useState<ComentarioAtividade | null>(null);

  async function excluir(c: ComentarioAtividade) {
    setApagando(null);
    // Some da tela na hora: apagar a própria fala é decisão de quem escreveu, e
    // esperar a volta do servidor para ver o efeito é atrito à toa.
    setComentarios(cs => cs.filter(x => x.id !== c.id && x.pai_id !== c.id));
    const r = await dono.excluir(c.id);
    if (r?.error) await carregar();
  }

  /** Dá ou tira o joinha. O botão acende no clique e apaga de volta se o
   *  servidor recusar: concordar com alguém não pode esperar a ida e a volta. */
  async function alternarJoinha(c: ComentarioAtividade, ligar: boolean) {
    if (!dono.joinha || !usuarioId) return;
    const eu = pessoas.find(p => p.id === usuarioId);
    const pintar = (ativo: boolean) => setComentarios(cs => cs.map(x => {
      if (x.id !== c.id) return x;
      const sem = (x.joinhas ?? []).filter(j => j.usuario_id !== usuarioId);
      return { ...x, joinhas: ativo ? [...sem, { usuario_id: usuarioId, nome: eu?.nome ?? null }] : sem };
    }));
    pintar(ligar);
    const r = await dono.joinha(c.id, ligar);
    if (r?.error) pintar(!ligar);
  }

  /** Anexo aberto na janela de prévia, com os irmãos dele: os anexos do mesmo
   *  comentário são um conjunto, e a prévia passa de um para o outro sem
   *  precisar fechar e clicar no seguinte. */
  const [vendo, setVendo] = useState<{ lista: AnexoDoComentario[]; indice: number } | null>(null);
  const anexoAberto = vendo ? vendo.lista[vendo.indice] : null;

  const abrirAnexo = (a: AnexoDoComentario) => {
    const lista = comentarios.find(c => c.anexos.some(x => x.id === a.id))?.anexos ?? [a];
    setVendo({ lista, indice: Math.max(0, lista.findIndex(x => x.id === a.id)) });
  };
  /** Anda pelo conjunto, dando a volta nas pontas. */
  const passarAnexo = (passo: number) => setVendo(v => (v
    ? { ...v, indice: (v.indice + passo + v.lista.length) % v.lista.length } : v));

  async function baixar(a: AnexoDoComentario) {
    const r = await dono.anexo?.(a.id);
    if (!r?.base64) return;
    const link = document.createElement('a');
    link.href = `data:${r.tipo};base64,${r.base64}`;
    link.download = r.nome;
    link.click();
  }

  const conversas = comentarios.filter(c => c.pai_id == null);
  const respostasDe = (id: number) => comentarios.filter(c => c.pai_id === id);

  /** As falas que já estavam na tela no quadro anterior. O que não está aqui
   *  chegou agora - o comentário que se acabou de escrever, ou o de outra
   *  pessoa que veio na releitura - e entra abrindo espaço.
   *
   *  A conversa inteira da primeira leitura não conta como novidade: ela já
   *  entra junto com o painel, que tem a animação dele. Por isso o registro só
   *  começa quando o esqueleto sai. */
  const vistos = useRef<Set<number> | null>(null);
  const ehNovo = (id: number) => vistos.current !== null && !vistos.current.has(id);
  // Depois da pintura, e não durante: escrever a referência no meio do render
  // faria a segunda passada do modo estrito ver a fala nova como velha, e a
  // animação nunca tocaria em desenvolvimento.
  useEffect(() => {
    if (carregando) return;
    vistos.current = new Set(comentarios.map(c => c.id));
  }, [carregando, comentarios]);

  return (
    <div className="ativ">
      <div className="ativ-abas" role="tablist">
        <button type="button" role="tab" aria-selected={aba === 'conversa'}
          className={aba === 'conversa' ? 'ativa' : undefined}
          onClick={() => setAba('conversa')}>
          Comentários
          {comentarios.length > 0 && <span className="ativ-conta">{comentarios.length}</span>}
        </button>
        <button type="button" role="tab" aria-selected={aba === 'diario'}
          className={aba === 'diario' ? 'ativa' : undefined}
          onClick={() => setAba('diario')}>
          Atividade
          {eventos.length > 0 && <span className="ativ-conta">{eventos.length}</span>}
        </button>
        {dono.vistos && (
          <button type="button" role="tab" aria-selected={aba === 'vistos'}
            className={aba === 'vistos' ? 'ativa' : undefined}
            onClick={() => setAba('vistos')}>
            Visualizações
            {visitas.length > 0 && <span className="ativ-conta">{visitas.length}</span>}
          </button>
        )}
      </div>

      {/* A chave é a aba, e também a espera: trocá-la remonta o conteúdo, e é a
          remontagem que faz a entrada tocar. É o mesmo `.aba-painel` das abas do
          painel de projeto - trocar de aba num quadro só não é lido, é notado.
          A espera entra na chave para a conversa lida substituir o esqueleto
          entrando, e não trocando de estalo no lugar dele. */}
      <div className="aba-painel" key={`${aba}|${carregando}`}>
      {carregando ? (
        // Esqueleto no formato do que vem, e não um giro no meio do vazio: o
        // bloco já ocupa o tamanho da conversa, então nada pula quando ela
        // chega.
        <div className="ativ-esqueleto" aria-hidden="true">
          <span /><span /><span />
        </div>
      ) : aba === 'conversa' ? (
        // A conversa vem antes do campo, e o campo fecha a coluna: quem chega
        // lê o que foi dito e escreve embaixo, que é a ordem de qualquer
        // conversa. Com o campo em cima, o último comentário ficava longe de
        // onde se responde.
        <>
          {conversas.length === 0
            ? <p className="ativ-vazio">Nenhum comentário ainda.</p>
            : conversas.map(c => (
              <Chegando key={c.id} novo={ehNovo(c.id)}>
                <Comentario
                  c={c}
                  respostas={respostasDe(c.id)}
                  pessoas={pessoas}
                  etapas={etapas}
                  usuarioId={usuarioId}
                  podeComentar={podeComentar}
                  permiteAnexo={!!dono.anexo}
                  respondendo={respondendo === c.id}
                  onResponder={setRespondendo}
                  onEnviarResposta={(t, a) => enviar(t, a, c.id)}
                  onExcluir={setApagando}
                  onBaixar={a => void baixar(a)}
                  onVer={abrirAnexo}
                  edicao={edicao}
                  onEditar={dono.editar ? (id => setEdicao(id == null ? null : { id })) : undefined}
                  onSalvarEdicao={salvarEdicao}
                  onJoinha={dono.joinha ? (c2, ligar) => void alternarJoinha(c2, ligar) : undefined}
                  ehNovo={ehNovo}
                />
              </Chegando>
            ))}
          {podeComentar && (
            <div className="ativ-escrever-pe">
              <Escrever pessoas={pessoas} etapas={etapas} rotuloEnvio="Comentar"
                permiteAnexo={!!dono.anexo}
                onEnviar={(t, a) => enviar(t, a, null)} />
            </div>
          )}
        </>
      ) : aba === 'vistos' ? (
        visitas.length === 0 ? (
          <p className="ativ-vazio">Ninguém abriu ainda.</p>
        ) : (
          // Quem abriu por último vem primeiro. As visitas seguidas, a menos de
          // dez minutos uma da outra, contam como uma só.
          <ul className="ativ-diario ativ-vistos">
            {visitas.map(v => (
              <li key={v.usuario_id}>
                <Avatar nome={v.nome} foto={v.foto_url} size={20} />
                <span className="ativ-diario-texto">
                  <strong>{v.nome}</strong>
                  {v.vezes === 1 ? ' abriu uma vez' : <> abriu {v.vezes} vezes, a primeira em <em>{diaDoMes(v.primeira_em)}</em></>}
                </span>
                <span className="ativ-diario-quando" title={`Última vez: ${fmtDataHora(v.ultima_em)}`}>
                  {quando(v.ultima_em)}
                </span>
              </li>
            ))}
          </ul>
        )
      ) : eventos.length === 0 ? (
        <p className="ativ-vazio">Nada registrado ainda.</p>
      ) : (
        <ul className="ativ-diario">
          {eventos.map(e => (
            <li key={e.id}>
              <span className="ativ-ponto" aria-hidden="true" />
              <span className="ativ-diario-texto">
                <strong>{e.usuario_nome}</strong> {e.texto}
                {e.alvo && <> <em>{e.alvo}</em></>}
                {e.para && (
                  <>
                    {e.de ? <> de <em>{e.de}</em></> : null}
                    {' '}para <em>{e.para}</em>
                  </>
                )}
                {!e.para && e.de && <> (era <em>{e.de}</em>)</>}
              </span>
              <span className="ativ-diario-quando" title={fmtDataHora(e.criado_em)}>
                {quando(e.criado_em)}
              </span>
            </li>
          ))}
        </ul>
      )}
      </div>

      {apagando && (() => {
        const respostas = comentarios.filter(x => x.pai_id === apagando.id).length;
        const anexos = apagando.anexos.length;
        const junto = [
          respostas && (respostas === 1 ? 'a resposta' : `as ${respostas} respostas`),
          anexos && (anexos === 1 ? 'o anexo' : `os ${anexos} anexos`),
        ].filter(Boolean) as string[];
        return (
          <Dialogo
            titulo="Excluir comentário"
            descricao={<>
              O comentário sai da conversa
              {junto.length > 0 && <>, junto com <strong>{junto.join(' e ')}</strong></>}.
              {' '}Esta ação não pode ser desfeita.
            </>}
            rotuloOk="Excluir"
            onFechar={() => setApagando(null)}
            onConfirmar={() => void excluir(apagando)} />
        );
      })()}

      {/* A mesma janela que abre anexo de projeto e evidência de entrega: um
          arquivo é um arquivo, e duas prévias diferentes seriam duas telas
          para aprender. */}
      {vendo && anexoAberto && (
        <PreviaArquivo
          arquivo={{ nome: anexoAberto.nome, chave: anexoAberto.id }}
          onCarregar={() => dono.anexo!(anexoAberto.id)}
          onBaixar={() => void baixar(anexoAberto)}
          onFechar={() => setVendo(null)}
          navegacao={{
            posicao: vendo.indice + 1,
            total: vendo.lista.length,
            onAnterior: () => passarAnexo(-1),
            onProximo: () => passarAnexo(1),
          }}
        />
      )}
    </div>
  );
}
