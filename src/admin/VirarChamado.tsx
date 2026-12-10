import { useState } from 'react';
import { Dialogo } from '../components/Dialogo';
import { SegSwitch } from '../components/SegSwitch';
import { TIPOS_DO_RELATO } from '../lib/tiposDoRelato';

// ─────────────────────────────────────────────────────────────────────────────
//  Transformar uma tarefa em chamado, do board interno ou da ficha da tarefa.
//
//  A tarefa não muda de lugar nem nasce outra: ela ganha a cópia do cliente no
//  painel de chamados do projeto, com o número dele, e as etiquetas de todo
//  chamado. Aqui só se pergunta o que a tarefa não sabe: quem do cliente pediu
//  e se é bug ou melhoria. A urgência é a prioridade da tarefa.
// ─────────────────────────────────────────────────────────────────────────────

export interface DadosDoChamado { solicitante: string; email: string; tipo: 'bug' | 'melhoria' }

export function VirarChamado({ titulo, onFechar, onConfirmar }: {
  titulo: string;
  onFechar: () => void;
  onConfirmar: (dados: DadosDoChamado) => void;
}) {
  const [solicitante, setSolicitante] = useState('');
  const [email, setEmail] = useState('');
  const [tipo, setTipo] = useState<'bug' | 'melhoria' | ''>('');
  const emailOk = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const pronto = !!solicitante.trim() && !!tipo && emailOk;

  return (
    <Dialogo
      titulo="Transformar em chamado"
      descricao={<>A tarefa <strong>{titulo}</strong> continua a mesma, com etapa, prazo, responsáveis e histórico, e passa a aparecer no painel de chamados do cliente.</>}
      rotuloOk="Transformar"
      perigo={false}
      ocupado={!pronto}
      zIndex={10010}
      largura={480}
      onFechar={onFechar}
      onConfirmar={() => { if (pronto && tipo) onConfirmar({ solicitante: solicitante.trim(), email: email.trim(), tipo }); }}>
      <div className="virar-chamado">
        <label className="form-group">
          <span className="form-label">Quem do cliente pediu</span>
          <input className="form-input" value={solicitante} maxLength={120} autoFocus
            placeholder="Nome de quem pediu" onChange={e => setSolicitante(e.target.value)} />
        </label>
        <label className="form-group">
          <span className="form-label">E-mail de quem pediu (opcional)</span>
          <input className={`form-input${emailOk ? '' : ' error'}`} type="email" value={email} maxLength={160}
            placeholder="nome@cliente.com.br" onChange={e => setEmail(e.target.value)} />
          {!emailOk && <span className="form-error surge">Confira o e-mail.</span>}
        </label>
        <div className="form-group">
          <span className="form-label">É um</span>
          <SegSwitch<'bug' | 'melhoria' | ''> valor={tipo} onChange={setTipo} full
            opcoes={TIPOS_DO_RELATO.map(t => ({ valor: t.valor as 'bug' | 'melhoria', label: t.label }))} />
        </div>
      </div>
    </Dialogo>
  );
}
