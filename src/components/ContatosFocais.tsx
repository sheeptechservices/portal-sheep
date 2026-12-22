// ─────────────────────────────────────────────────────────────────────────────
//  O contato dos pontos focais: os campos, no formulário da entrega, e os
//  atalhos, onde o nome aparece.
//
//  O contato é do projeto, e não da entrega (ver src/lib/pontosFocais.ts): o
//  que se escreve aqui vale em todas as entregas em que a pessoa é ponto focal.
// ─────────────────────────────────────────────────────────────────────────────
import { Fragment, type CSSProperties } from 'react';
import { IconBalao, IconEnvelope, IconUser } from './icons';
import { mascaraTelefone } from '../lib/mascaras';
import { chaveDoNome, linkDoWhatsapp, type ContatoFocal } from '../lib/pontosFocais';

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
                <a className="focal-atalho" href={linkDoWhatsapp(c.whatsapp)} target="_blank" rel="noopener noreferrer"
                  title={`WhatsApp de ${nome}: ${c.whatsapp}`} aria-label={`Abrir conversa no WhatsApp com ${nome}`}
                  onClick={e => e.stopPropagation()}>
                  <IconBalao size={12} />
                </a>
              )}
              {c?.email && (
                <a className="focal-atalho" href={`mailto:${c.email}`}
                  title={`E-mail de ${nome}: ${c.email}`} aria-label={`Escrever para ${nome}`}
                  onClick={e => e.stopPropagation()}>
                  <IconEnvelope size={12} />
                </a>
              )}
            </Fragment>
          );
        })}
      </span>
    </p>
  );
}
