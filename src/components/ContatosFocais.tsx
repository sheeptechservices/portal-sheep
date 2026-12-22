// ─────────────────────────────────────────────────────────────────────────────
//  O contato dos pontos focais: os campos, no formulário da entrega, e os
//  atalhos, onde o nome aparece.
//
//  O contato é do projeto, e não da entrega (ver src/lib/pontosFocais.ts): o
//  que se escreve aqui vale em todas as entregas em que a pessoa é ponto focal.
// ─────────────────────────────────────────────────────────────────────────────
import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconBalao, IconDuplicar, IconEnvelope, IconExternal, IconUser } from './icons';
import { mascaraTelefone } from '../lib/mascaras';
import { chaveDoNome, linkDoWhatsapp, type ContatoFocal } from '../lib/pontosFocais';
import { ancorar, LISTA_FECHADA, type PosicaoDaLista } from '../lib/ancorar';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';
import { useToast } from '../lib/toast';

export type RascunhoDeContato = { whatsapp: string; email: string };

/** O contato de cada nome, pela chave do nome. */
export function contatosPorNome(contatos: ContatoFocal[]): Map<string, ContatoFocal> {
  return new Map(contatos.map(c => [chaveDoNome(c.nome), c]));
}

/** Número daqui ganha a máscara enquanto se digita; o de fora, com +, fica como
 *  a pessoa escreve. */
const mascaraDoWhatsapp = (v: string) => (v.trim().startsWith('+') ? v.replace(/[^\d+ ()-]/g, '') : mascaraTelefone(v));

/** Uma linha por ponto focal da entrega: o nome, o WhatsApp e o e-mail. */
export function CamposDeContatoFocal({ nomes, valor, onChange }: {
  nomes: string[];
  valor: Record<string, RascunhoDeContato>;
  onChange: (v: Record<string, RascunhoDeContato>) => void;
}) {
  if (!nomes.length) return null;
  const mudar = (chave: string, campo: keyof RascunhoDeContato, texto: string) => {
    const atual = valor[chave] ?? { whatsapp: '', email: '' };
    onChange({ ...valor, [chave]: { ...atual, [campo]: texto } });
  };
  return (
    <div className="focais-contatos">
      {nomes.map(nome => {
        const chave = chaveDoNome(nome);
        const c = valor[chave] ?? { whatsapp: '', email: '' };
        return (
          <div key={chave} className="focal-contato surge">
            <span className="focal-contato-nome" title={nome}>{nome}</span>
            <input className="form-input" value={c.whatsapp} inputMode="tel" autoComplete="off"
              aria-label={`WhatsApp de ${nome}`} placeholder="WhatsApp"
              onChange={e => mudar(chave, 'whatsapp', mascaraDoWhatsapp(e.target.value))} />
            <input className="form-input" value={c.email} type="email" autoComplete="off"
              aria-label={`E-mail de ${nome}`} placeholder="E-mail"
              onChange={e => mudar(chave, 'email', e.target.value)} />
          </div>
        );
      })}
    </div>
  );
}

/** "Pontos focais: Ana, Bruno", com o atalho de conversa ao lado de quem tem
 *  contato guardado. */
export function PontosFocaisComContato({ nomes, contatos, rotulo = true, estilo }: {
  nomes: string[];
  contatos: Map<string, ContatoFocal>;
  /** Na ficha da entrega a seção já tem título, e o rótulo seria repetido. */
  rotulo?: boolean;
  estilo?: CSSProperties;
}) {
  if (!nomes.length) return null;
  return (
    <p className="entrega-focais" style={estilo}>
      <IconUser size={12} />
      <span>
        {rotulo && `${nomes.length === 1 ? 'Ponto focal' : 'Pontos focais'}: `}
        {nomes.map((nome, i) => {
          const c = contatos.get(chaveDoNome(nome));
          return (
            <Fragment key={nome}>
              {i > 0 && ', '}
              <b>{nome}</b>
              {c?.whatsapp && (
                <AtalhoDeContato nome={nome} valor={c.whatsapp} icone={<IconBalao size={12} />}
                  rotulo="WhatsApp" abrir="Abrir a conversa" copiar="Copiar o número" copiado="Número copiado"
                  href={linkDoWhatsapp(c.whatsapp)} novaAba />
              )}
              {c?.email && (
                <AtalhoDeContato nome={nome} valor={c.email} icone={<IconEnvelope size={12} />}
                  rotulo="E-mail" abrir="Escrever um e-mail" copiar="Copiar o e-mail" copiado="E-mail copiado"
                  href={`mailto:${c.email}`} />
              )}
            </Fragment>
          );
        })}
      </span>
    </p>
  );
}

/** O ícone ao lado do nome. O clique abre um menu com as duas saídas: ir direto
 *  à conversa ou levar o contato para outro lugar. Direto, o clique só servia a
 *  quem ia falar agora; quem ia repassar o número tinha de caçá-lo no
 *  formulário da entrega. */
function AtalhoDeContato({ nome, valor, icone, rotulo, abrir, copiar, copiado, href, novaAba = false }: {
  nome: string; valor: string; icone: ReactNode; rotulo: string;
  abrir: string; copiar: string; copiado: string; href: string; novaAba?: boolean;
}) {
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const gatilho = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  useDropdownDismiss(aberto, [gatilho, lista], () => setAberto(false));

  async function copiarValor() {
    setAberto(false);
    try {
      await navigator.clipboard.writeText(valor);
      toast('success', copiado, valor);
    } catch {
      toast('error', 'Não deu para copiar', 'O navegador recusou a área de transferência.');
    }
  }

  return (
    <>
      <button ref={gatilho} type="button" className={`focal-atalho${aberto ? ' aberto' : ''}`}
        title={`${rotulo} de ${nome}: ${valor}`} aria-label={`${rotulo} de ${nome}`}
        aria-haspopup="menu" aria-expanded={aberto}
        onClick={e => {
          e.stopPropagation();
          if (!aberto && gatilho.current) setPos(ancorar(gatilho.current, 3, 220));
          setAberto(a => !a);
        }}>
        {icone}
      </button>
      {aberto && createPortal(
        // O portal ainda é filho do card no React: sem parar o clique aqui, ele
        // subiria e abriria ou fecharia a entrega por baixo do menu.
        <div ref={lista} className="status-select-dropdown focal-menu" role="menu"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width }}
          onClick={e => e.stopPropagation()}>
          <p className="focal-menu-valor" title={valor}>{valor}</p>
          <a className="status-select-option" role="menuitem" href={href}
            {...(novaAba ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            onClick={() => setAberto(false)}>
            <IconExternal size={13} /> <span>{abrir}</span>
          </a>
          <button type="button" className="status-select-option" role="menuitem" onClick={() => void copiarValor()}>
            <IconDuplicar size={13} /> <span>{copiar}</span>
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
