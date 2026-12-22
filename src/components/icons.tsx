import { useId } from 'react';
import type { ReactNode } from 'react';

// Ícones padrão do sistema (contorno, herdam a cor via currentColor).

export function IconEye({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

// Olho cortado - alterna com o IconEye no botão de mostrar/ocultar senha.
export function IconEyeOff({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.6 5.2A10.9 10.9 0 0112 5c7 0 11 7 11 7a20.5 20.5 0 01-3.4 4.3" />
      <path d="M6.5 6.6A20.3 20.3 0 001 12s4 7 11 7a10.8 10.8 0 005.5-1.4" />
      <path d="M9.9 9.9a3 3 0 004.2 4.2" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}

// Salvar - o disquete, que continua sendo o desenho que todo mundo le como
// "guardar", mesmo quem nunca viu um. Usado no rascunho da proposta.
export function IconSalvar({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M5 4.5h10.5L19.5 8.5V18a1.5 1.5 0 01-1.5 1.5H6A1.5 1.5 0 014.5 18V6A1.5 1.5 0 016 4.5z" />
      <path d="M8.5 4.5v4h6v-4" />
      <path d="M8 19.5v-5h8v5" />
    </Ico>
  );
}
export function IconDownload({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

export function IconTrash({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

// Base comum dos ícones de arquivo/tipo (traço, herda currentColor, alinha inline).
const baseIcoStyle = { display: 'inline-block', verticalAlign: '-0.15em', flexShrink: 0 } as const;
function Ico({ size = 14, traco = 1.8, children }: { size?: number; traco?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth={traco} strokeLinecap="round" strokeLinejoin="round"
      style={baseIcoStyle}>
      {children}
    </svg>
  );
}

// Anexo (clipe de papel).
export function IconClip({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66L9.64 17.2a2 2 0 01-2.83-2.83l8.49-8.48" /></Ico>;
}
// Documento / PDF.
export function IconDoc({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h6" /></Ico>;
}
// Imagem.
export function IconImage({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.6" /><path d="M21 15l-5-5L5 21" /></Ico>;
}
// Imagem que nao existe: a moldura da `IconImage` riscada de canto a canto.
// Serve de "sem print" numa coluna que as vezes tem imagem - um traco ali dizia
// tanto "nao tem" quanto "nao carregou", e a moldura riscada so diz a primeira.
// O risco desce da esquerda para a direita, contra a encosta do morro: na outra
// diagonal ele se confundia com o proprio desenho da imagem. A moldura abre so
// nos dois cantos por onde ele passa, e sol e morro ficam um de cada lado.
export function IconImagemSem({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M2.5 2.5l19 19" />
      <path d="M7 3h12a2 2 0 012 2v12" />
      <path d="M17 21H5a2 2 0 01-2-2V7" />
      <circle cx="15.5" cy="8.5" r="1.5" />
      <path d="M3 16l4-4 4 4" />
    </Ico>
  );
}
// A escala de temperatura da oportunidade. Tres desenhos que se leem de longe
// pela silhueta - chama, termometro e floco -, e nao tres variacoes do mesmo
// simbolo: numa lista de tres linhas, o que separa e a forma, nao o detalhe.
export function IconChama({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M12 3s5.2 4.1 5.2 8.6A5.2 5.2 0 0 1 12 17a5.2 5.2 0 0 1-5.2-5.4C6.8 7.1 12 3 12 3z" />
      <path d="M12 20.5c2 0 3.4-1.2 3.4-2.9 0-2-2.2-2.8-3.4-4.6-1.2 1.8-3.4 2.6-3.4 4.6 0 1.7 1.4 2.9 3.4 2.9z" />
    </Ico>
  );
}
export function IconTermometro({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M12.5 14.2V5.2a2.2 2.2 0 0 0-4.4 0v9a4 4 0 1 0 4.4 0z" />
      <path d="M10.3 16.4v-4.6" />
      <path d="M15.5 7h4M15.5 10.5h2.5" />
    </Ico>
  );
}
export function IconFloco({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M12 2.5v19M3.7 7.2l16.6 9.6M20.3 7.2L3.7 16.8" />
      <path d="M9.4 4.6L12 7.2l2.6-2.6M9.4 19.4L12 16.8l2.6 2.6" />
    </Ico>
  );
}
// O projeto que se repete todo mes, e o que tem fim combinado. Um ciclo fechado
// e uma bandeira de chegada: a diferenca entre eles e ter ou nao ter linha final.
export function IconCiclo({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M4.2 12a7.8 7.8 0 0 1 13.1-5.7L20 8.6" />
      <path d="M20 4.2v4.4h-4.4" />
      <path d="M19.8 12a7.8 7.8 0 0 1-13.1 5.7L4 15.4" />
      <path d="M4 19.8v-4.4h4.4" />
    </Ico>
  );
}
export function IconBandeiraFinal({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M6 21V3.5" />
      <path d="M6 4.4h12.5l-2.6 4.3 2.6 4.3H6" />
    </Ico>
  );
}
// Link externo.
export function IconLink({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" /></Ico>;
}
// Pasta.
export function IconFolder({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" /></Ico>;
}
// Gráfico / relatório financeiro.
export function IconChart({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M3 3v18h18" /><rect x="7" y="11" width="3" height="6" /><rect x="12.5" y="7" width="3" height="10" /><rect x="18" y="13" width="0.01" height="4" /><path d="M18 13v4" /></Ico>;
}
// Prancheta / lista.
export function IconClipboard({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="8" y="3" width="8" height="4" rx="1" /><path d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2V7a2 2 0 00-2-2h-2" /><path d="M9 12h6M9 16h4" /></Ico>;
}
// Código: a fase de desenvolvimento da visão executiva do cliente.
export function IconCodigo({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" /></Ico>;
}
// Arquivo compactado (zip).
export function IconZip({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6" /><path d="M11 5h1M11 8h1M11 11h1M10.6 13.5h1.8v2.2a.9.9 0 01-.9.9.9.9 0 01-.9-.9z" /></Ico>;
}

/* ─────────────────────────────────────────────────────────────────────────
   Conjunto que substituiu os emojis da interface. Mesma linguagem visual dos
   ícones acima: contorno 24x24, currentColor, traço 1.8, pontas arredondadas.
   Regra do sistema: nenhum emoji na UI - ver CLAUDE.md.
   ───────────────────────────────────────────────────────────────────────── */

// Confirmação simples - checklists, campos preenchidos, etapa concluída.
export function IconCheck({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M4.5 12.5l5 5 10-11" /></Ico>;
}
// Marca parcial - o item vale para parte da seleção, e não para toda (a pessoa
// que é responsável por algumas das tarefas marcadas).
export function IconMenos({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M6 12h12" /></Ico>;
}
// Voz e narração - microfone de cápsula com o arco e o pé.
export function IconMicrofone({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6" /></Ico>;
}
// Aprovado / salvo com sucesso.
export function IconCheckCircle({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="9" /><path d="M8 12.3l2.7 2.7L16.2 9.4" /></Ico>;
}
// Publicar para fora - globo com meridiano e paralelo.
export function IconGlobo({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18" />
    </Ico>
  );
}
// Duplicar - dois retângulos deslocados, um por cima do outro.
export function IconDuplicar({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </Ico>
  );
}
// Fechar / remover - botões de modal, chips, itens de lista.
export function IconX({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M6 6l12 12M18 6L6 18" /></Ico>;
}
// Reprovado / falhou.
export function IconXCircle({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="9" /><path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6" /></Ico>;
}
// Atenção / condicionantes.
export function IconAlert({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M10.3 3.9L2.5 17.4a2 2 0 001.7 3h15.6a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></Ico>;
}
// Alerta crítico.
export function IconAlertOctagon({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M8.4 2.5h7.2l5.9 5.9v7.2l-5.9 5.9H8.4l-5.9-5.9V8.4z" /><path d="M12 7.8v5M12 16.4h.01" /></Ico>;
}
// Dúvida / pedido de esclarecimento.
export function IconHelp({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="9" /><path d="M9.3 9.4a2.8 2.8 0 015.4 1c0 1.9-2.7 2.8-2.7 2.8" /><path d="M12 17.2h.01" /></Ico>;
}
// Editar / redigir.
export function IconEdit({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M12.5 20.5H21" /><path d="M16.4 3.6a2.1 2.1 0 013 3L7.9 18.1l-4.1 1.1 1.1-4.1z" /></Ico>;
}
// Carregando. Gira via .dux-icon-spin, que respeita prefers-reduced-motion.
export function IconSpinner({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className="dux-icon-spin" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      style={baseIcoStyle}>
      <circle cx="12" cy="12" r="9" opacity="0.25" />
      <path d="M21 12a9 9 0 00-9-9" />
    </svg>
  );
}
// Refazer do zero.
export function IconRefresh({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M20.5 4v5h-5" /><path d="M3.5 20v-5h5" /><path d="M4.7 9a8 8 0 0113.2-3l2.6 2.4" /><path d="M19.3 15a8 8 0 01-13.2 3L3.5 15.6" /></Ico>;
}
// Responder dentro da mesma conversa.
export function IconReply({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M8 5v6.5a3 3 0 003 3h8" /><path d="M15.5 11l4 3.5-4 3.5" /></Ico>;
}
// Funil: as oportunidades comerciais, o mesmo desenho do item do menu.
export function IconFunil({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" /></Ico>;
}
// Joinha: concordar com um comentario sem escrever outro.
export function IconJoinha({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M7 10v11" />
      <path d="M15 5.9L14 10h5.8a2 2 0 011.9 2.6l-2.3 8a2 2 0 01-1.9 1.4H4a2 2 0 01-2-2v-8a2 2 0 012-2h2.8a2 2 0 001.8-1.1L12 2a3.1 3.1 0 013 3.9z" />
    </Ico>
  );
}
// Enviar o que se acabou de escrever - o botao do campo de comentario.
export function IconEnviar({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M21.5 2.5L10.8 13.2" /><path d="M21.5 2.5l-6.8 19-3.9-8.3-8.3-3.9 19-6.8z" /></Ico>;
}
// Megafone - contar alguma coisa ao time.
export function IconMegafone({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" />
      <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
      <path d="M19 7a7 7 0 0 1 0 10" />
    </Ico>
  );
}
// Buscar / conferir.
export function IconSearch({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4.1-4.1" /></Ico>;
}
// Balança - cruzamento de risco entre as partes.
export function IconScale({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M12 3.5v17M7 20.5h10M12 6l-7.5 2M12 6l7.5 2" /><path d="M1.5 13.5l3-5.5 3 5.5a3.2 3.2 0 01-6 0z" /><path d="M16.5 13.5l3-5.5 3 5.5a3.2 3.2 0 01-6 0z" /></Ico>;
}
// Cálculo de risco, taxa e limite.
export function IconCalculator({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="4" y="2.5" width="16" height="19" rx="2" /><rect x="7.5" y="5.8" width="9" height="3.4" rx="0.8" /><path d="M8.2 13h.01M12 13h.01M15.8 13h.01M8.2 17h.01M12 17h.01M15.8 17h.01" /></Ico>;
}
// Enviar arquivos.
export function IconUpload({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 8 12 3 17 8" /><line x1="12" y1="3" x2="12" y2="16" /></Ico>;
}
// Nota fiscal / comprovante.
export function IconReceipt({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M6 2.5h12v19l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z" /><path d="M9 7.5h6M9 11.5h6M9 15.5h4" /></Ico>;
}
// Cruzamento de duas leituras.
export function IconShuffle({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M16 3.5h4.5V8" /><path d="M20.5 3.5L3.5 20.5" /><path d="M16 20.5h4.5V16" /><path d="M14.5 14.5l6 6" /><path d="M3.5 3.5l5 5" /></Ico>;
}
// Salvar.
export function IconSave({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><path d="M17 21v-8H7v8" /><path d="M7 3v5h7" /></Ico>;
}
// Chamado que é defeito: alguma coisa que já existe parou de funcionar.
export function IconBug({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M8.5 8.5h7a3 3 0 013 3v2a6.5 6.5 0 01-13 0v-2a3 3 0 013-3z" /><path d="M9.2 8.5L7.6 5.6M14.8 8.5l1.6-2.9" /><path d="M5.5 11.5H2.8M21.2 11.5h-2.7M5.5 16H2.8M21.2 16h-2.7" /><path d="M12 11.5v7" /></Ico>;
}
// Ação de IA - gerar, interpretar, sugerir.
export function IconSparkles({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M11 3l1.7 4.4 4.4 1.7-4.4 1.7L11 15.2 9.3 10.8 4.9 9.1l4.4-1.7z" /><path d="M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" /></Ico>;
}
// Cadeado - o que é só de uma pessoa, como o segredo pessoal do cofre.
export function IconCadeado({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 018 0v3" /><path d="M12 14.6v2.4" /></Ico>;
}
// Nuvem / infraestrutura hospedada - a integração com a AWS e o custo de infra.
export function IconNuvem({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M7 18.5h10.5a4 4 0 00.6-7.96A6 6 0 006.3 9.2 4.7 4.7 0 007 18.5z" /></Ico>;
}
// Empresa / cedente.
export function IconBuilding({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="4" y="2.5" width="16" height="19" rx="2" /><path d="M9.5 21.5v-4.2h5v4.2" /><path d="M8.3 6.5h.01M12 6.5h.01M15.7 6.5h.01M8.3 10.3h.01M12 10.3h.01M15.7 10.3h.01M8.3 14.1h.01M15.7 14.1h.01" /></Ico>;
}
// Indústria / sacado.
export function IconFactory({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M2.5 20a2 2 0 002 2h15a2 2 0 002-2V8.5l-6.5 4.5v-4.5l-6.5 4.5V4a2 2 0 00-2-2h-2a2 2 0 00-2 2z" /><path d="M7 18h.01M12 18h.01M17 18h.01" /></Ico>;
}
// Parecer gerado por IA.
export function IconBot({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3.5" y="8" width="17" height="12.5" rx="3" /><path d="M12 8V5" /><circle cx="12" cy="3.6" r="1.4" /><path d="M8.5 13.3h.01M15.5 13.3h.01" /><path d="M9.6 16.9h4.8" /><path d="M1.5 12.6v3.3M22.5 12.6v3.3" /></Ico>;
}
// Imprimir / gerar PDF.
export function IconPrinter({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M6.5 9.5V3.5h11v6" /><path d="M6.5 18.5H5a2 2 0 01-2-2v-4.5a2 2 0 012-2h14a2 2 0 012 2V16.5a2 2 0 01-2 2h-1.5" /><rect x="6.5" y="14.5" width="11" height="6" rx="1" /></Ico>;
}
// Diretrizes / acervo de regras.
export function IconBook({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M4 4.8A2.8 2.8 0 016.8 2H20v16.4H6.8A2.8 2.8 0 004 21.2z" /><path d="M4 18.4A2.8 2.8 0 016.8 15.6H20" /></Ico>;
}
// Condições comerciais / valores.
export function IconMoney({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6 12h.01M18 12h.01" /></Ico>;
}
// Anotação / justificativa escrita.
export function IconNote({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M19 13.2V19a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h5.6" /><path d="M16.4 3.6a2.1 2.1 0 013 3l-8.7 8.7-3.9 1 1-3.9z" /></Ico>;
}
// Fixar: o alfinete de quadro de avisos, para prender uma tarefa no menu.
export function IconAlfinete({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M9 3.5h6l-1 6 3.2 3.2v1.8H6.8v-1.8L10 9.5z" /><path d="M12 14.5v6" /></Ico>;
}
// Endereço: o pino do mapa, na seção de endereço do cadastro.
export function IconPino({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></Ico>;
}
// Contato de emergência: a cruz de socorro dentro do escudo arredondado.
export function IconSocorro({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="M12 8v8M8 12h8" /></Ico>;
}
// Pessoa / formalização.
export function IconUser({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="8" r="4" /><path d="M4.5 21c0-4.1 3.4-6.6 7.5-6.6s7.5 2.5 7.5 6.6" /></Ico>;
}
// Tendência de um número: a linha sobe ou cai. Só o desenho muda entre as
// duas; a cor vem de fora, pelo currentColor.
export function IconTrendUp({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M3 17l5.5-5.5 3.5 3.5L21 6" /><path d="M15 6h6v6" /></Ico>;
}
export function IconTrendDown({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M3 7l5.5 5.5 3.5-3.5L21 18" /><path d="M15 18h6v-6" /></Ico>;
}
// Prioridade, em barras que crescem com o nível: uma, duas ou três acesas. A
// barra apagada continua desenhada para o conjunto ter sempre a mesma silhueta,
// e a diferença entre os níveis se ler pela altura e não só pela quantidade.
function Barras({ size, acesas }: { size: number; acesas: 1 | 2 | 3 }) {
  return (
    <Ico size={size} traco={2}>
      <path d="M5.5 20v-4.5" opacity={acesas >= 1 ? 1 : 0.3} />
      <path d="M12 20v-9" opacity={acesas >= 2 ? 1 : 0.3} />
      <path d="M18.5 20v-13.5" opacity={acesas >= 3 ? 1 : 0.3} />
    </Ico>
  );
}
export function IconPrioridadeBaixa({ size = 14 }: { size?: number }) {
  return <Barras size={size} acesas={1} />;
}
export function IconPrioridadeMedia({ size = 14 }: { size?: number }) {
  return <Barras size={size} acesas={2} />;
}
export function IconPrioridadeAlta({ size = 14 }: { size?: number }) {
  return <Barras size={size} acesas={3} />;
}
// O topo da escala foge das barras de propósito: quatro alturas parecidas se
// confundem de relance, e o que urge tem que saltar.
export function IconPrioridadeMaxima({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size} traco={2}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <path d="M12 8v4.8" />
      <path d="M12 16.3v.1" />
    </Ico>
  );
}
// Contato por e-mail: o envelope, com a aba de cima fechando no meio.
export function IconEnvelope({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <rect x="3" y="5.5" width="18" height="13" rx="2.2" />
      <path d="M3.8 7l8.2 6 8.2-6" />
    </Ico>
  );
}
// Contato por telefone: o fone deitado, como em qualquer lista de contato.
export function IconTelefone({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M8.4 3.8 10 7.2l-1.9 1.6a11 11 0 0 0 5.1 5.1L14.8 12l3.4 1.6v3.3c0 .9-.8 1.6-1.7 1.5C8.9 17.9 6.1 15.1 5.2 6.5c-.1-.9.6-1.7 1.5-1.7h1.7Z" />
    </Ico>
  );
}
// Complexidade, em degraus: quanto se tem de subir para chegar do lado esquerdo
// ao direito. O caminho é sempre o mesmo traço, e o que muda é quantas vezes ele
// sobe - reto é direto ao ponto, três degraus é muita parte a resolver.
//
// Degraus, e não mais barras: a prioridade já são barras, e dois conjuntos de
// barras lado a lado no mesmo card se confundem de relance.
function Degraus({ size, degraus }: { size: number; degraus: 0 | 1 | 3 }) {
  const caminho = degraus === 0
    ? 'M3.5 17h17'
    : degraus === 1
      ? 'M3.5 17.5h6.5v-5.5h10.5'
      : 'M3 19.5h4.5V15H12v-4.5h4.5V6H21';
  return <Ico size={size} traco={2}><path d={caminho} /></Ico>;
}
// Direto ao ponto: o caminho não sobe.
export function IconComplexidadeSimples({ size = 14 }: { size?: number }) {
  return <Degraus size={size} degraus={0} />;
}
// Um degrau: o caminho é conhecido, com uma coisa a resolver no meio.
export function IconComplexidadeModerada({ size = 14 }: { size?: number }) {
  return <Degraus size={size} degraus={1} />;
}
// Três degraus: muita parte, e cada uma pede a anterior de pé.
export function IconComplexidadeDificil({ size = 14 }: { size?: number }) {
  return <Degraus size={size} degraus={3} />;
}
// Marcos de entrega. Todos partem do mesmo círculo e mudam só por dentro: no
// tamanho em que aparecem na lista, silhuetas diferentes viram borrão, e o que
// distingue os estados precisa caber no miolo.
export function IconMarcoPlanejado({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /></Ico>;
}
// Em andamento: ponteiros de relógio, o tempo correndo.
export function IconMarcoAndamento({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M12 7.8V12l3 1.8" /></Ico>;
}
// Triagem: o funil, que e como separar o que entra do que espera se desenha em
// toda parte. Dentro do mesmo circulo dos outros marcos, para a familia se ler
// junta.
export function IconMarcoTriagem({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M8.8 9.3h6.4l-2.5 3v3.4l-1.4-1v-2.4z" /></Ico>;
}
// Bloqueada: o corte.
export function IconMarcoBloqueado({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M9.1 14.9l5.8-5.8" /></Ico>;
}
// Concluída: o certo.
export function IconMarcoConcluido({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M8.4 12.2l2.5 2.5 4.7-5.1" /></Ico>;
}
// Validada: o segundo certo, como no mensageiro - um diz que saiu, dois dizem
// que chegou e foi aceito.
export function IconMarcoValidado({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M6.6 12.2l2.3 2.3 3.5-3.9M11.2 14.6l.8.8 4.4-4.8" /></Ico>;
}
// Cancelada: o descarte.
export function IconMarcoCancelado({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M9.4 9.4l5.2 5.2M14.6 9.4l-5.2 5.2" /></Ico>;
}
// Ordenação de uma lista: barras de comprimentos diferentes, da maior para a
// menor, que é como o critério de ordem é desenhado em toda parte.
export function IconOrdenar({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M4 7h16M4 12h10M4 17h5" /></Ico>;
}
// Agrupar uma lista: dois blocos empilhados. Os pontinhos da versão anterior
// viravam sujeira no tamanho em que o ícone aparece.
export function IconAgrupar({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <rect x="3.2" y="4" width="17.6" height="6.6" rx="2.2" />
      <rect x="3.2" y="13.4" width="17.6" height="6.6" rx="2.2" />
    </Ico>
  );
}
// As tres visoes de uma mesma lista, no seletor da barra de ferramentas.
// Quadro: colunas de alturas diferentes, que e o que um kanban parece de longe.
export function IconVisaoQuadro({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <rect x="3.2" y="3.2" width="7" height="17.6" rx="2.2" />
      <rect x="13.8" y="3.2" width="7" height="11" rx="2.2" />
    </Ico>
  );
}
// Lista: marcador e linha, repetidos.
export function IconVisaoLista({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M8 6h13M8 12h13M8 18h13M3.4 6h.01M3.4 12h.01M3.4 18h.01" /></Ico>;
}
// Tabela: a moldura com cabecalho e a primeira coluna destacada.
export function IconVisaoTabela({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <rect x="3.2" y="4" width="17.6" height="16" rx="2.2" />
      <path d="M3.2 9.6h17.6M9.8 9.6V20" />
    </Ico>
  );
}
// Etapa de conversao: a que fecha o fluxo. Preenchida quando esta marcada, para
// ler acesa de relance no meio da linha.
export function IconEstrela({ size = 14, preenchida }: { size?: number; preenchida?: boolean }) {
  return (
    <Ico size={size}>
      <path d="M12 3.2l2.78 5.63 6.22.9-4.5 4.38 1.06 6.19L12 17.38l-5.56 2.92 1.06-6.19-4.5-4.38 6.22-.9z"
        fill={preenchida ? 'currentColor' : 'none'} />
    </Ico>
  );
}
// Etapa desconsiderada: fica de fora da conta.
export function IconProibido({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="8.6" /><path d="M6 6l12 12" /></Ico>;
}
// Tela cheia: os quatro cantos apontando para fora (ampliar) ou para dentro
// (voltar ao tamanho normal). O mesmo par de cantos, só virado.
export function IconTelaCheia({ size = 14, cheia }: { size?: number; cheia?: boolean }) {
  return cheia
    ? <Ico size={size}><path d="M9 4v3.5A1.5 1.5 0 017.5 9H4M15 4v3.5A1.5 1.5 0 0016.5 9H20M20 15h-3.5a1.5 1.5 0 00-1.5 1.5V20M4 15h3.5A1.5 1.5 0 019 16.5V20" /></Ico>
    : <Ico size={size}><path d="M4 9V5.5A1.5 1.5 0 015.5 4H9M15 4h3.5A1.5 1.5 0 0120 5.5V9M20 15v3.5a1.5 1.5 0 01-1.5 1.5H15M9 20H5.5A1.5 1.5 0 014 18.5V15" /></Ico>;
}
// Coluna recolhida ou aberta: as setas apontam para dentro quando ela vai fechar.
export function IconRecolher({ size = 14, aberta }: { size?: number; aberta?: boolean }) {
  return aberta
    ? <Ico size={size}><path d="M20 17l-5-5 5-5M4 7l5 5-5 5" /></Ico>
    : <Ico size={size}><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></Ico>;
}
// Triangulo do bloco recolhivel, no desenho de editor de texto: preenchido,
// pequeno, apontando para a direita fechado e para baixo aberto (o giro fica no
// CSS). Preenchido de proposito - o contorno some no tamanho em que ele aparece.
export function IconTriangulo({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill="currentColor" stroke="none">
      <path d="M8 4.5l10 7.5-10 7.5z" />
    </svg>
  );
}
// Punho de arrastar: seis pontos, o mesmo desenho ja usado nas etapas do funil.
// Os circulos vao preenchidos de proposito - o ponto vazado some no tamanho em
// que o punho aparece.
export function IconArrastar({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none" />
    </Ico>
  );
}
// Etapa de entrada de um quadro: a bandeja que recebe o que chega.
export function IconEntrada({ size = 14 }: { size?: number }) {
  return (
    <Ico size={size}>
      <path d="M3.2 13.4h4.4l1.4 2.4h6l1.4-2.4h4.4" />
      <path d="M3.2 13.4v4.4a2.2 2.2 0 002.2 2.2h13.2a2.2 2.2 0 002.2-2.2v-4.4" />
      <path d="M12 3.4v6.8M9.2 7.6L12 10.4l2.8-2.8" />
    </Ico>
  );
}
// O mural da equipe: o bilhete com a ponta dobrada e as linhas do recado.
export function IconMural({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M6.2 4h11.6A2.2 2.2 0 0120 6.2V14l-6 6H6.2A2.2 2.2 0 014 17.8V6.2A2.2 2.2 0 016.2 4z" /><path d="M14 20v-3.8a2.2 2.2 0 012.2-2.2H20" /><path d="M8 9h8M8 12.6h4.6" /></Ico>;
}
// O diário: o caderno com a lombada e uma tarefa riscada de feita.
export function IconDiario({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="4.8" y="3" width="14.4" height="18" rx="2.4" /><path d="M9 3v18" /><path d="M11.8 10.2l1.7 1.7 3.1-3.3" /><path d="M12 15.6h4.2" /></Ico>;
}
// Data-alvo numa linha de tabela.
export function IconCalendario({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3.2" y="4.8" width="17.6" height="16" rx="2.4" /><path d="M3.2 9.6h17.6M8 3.2v3M16 3.2v3" /></Ico>;
}
// Os símbolos das datas festivas (src/lib/festas.ts), no recado do pé do menu.
// O gorro de Papai Noel: a faixa embaixo, a ponta caída e o pompom.
export function IconGorro({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3" y="16" width="14.5" height="4" rx="2" /><path d="M5 16c.8-5.6 4.6-10 9.6-9.8 2.4.1 4 1.7 4.4 3.9" /><path d="M15.6 16c.1-2.4.4-4.6 1-6.4" /><circle cx="19.2" cy="12.4" r="1.9" /></Ico>;
}
// Duas taças brindando: o Ano Novo.
export function IconTacas({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M6.5 3.5h5l-.4 5.2a2.1 2.1 0 01-4.2 0z" /><path d="M9 11v7.5M6.5 18.5h5" /><path d="M14.5 6.5h4.5l-.3 4a1.95 1.95 0 01-3.9 0z" transform="rotate(14 16.75 9)" /><path d="M16.2 13.3l-.9 6.2M13.4 19.3l4.1.6" /><path d="M12.6 2.4l.6-1M14.6 3.3l1-.6" /></Ico>;
}
// A cabeça do coelho: a Páscoa.
export function IconCoelho({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="15.2" r="5.2" /><path d="M10 10.4C8.7 7.5 8.5 4.2 9.5 2.7c1.6.7 2.1 4 1.8 7.4M14 10.4c1.3-2.9 1.5-6.2.5-7.7-1.6.7-2.1 4-1.8 7.4" /><path d="M10.2 14.6v.1M13.8 14.6v.1M11.2 17.2c.5.4 1.1.4 1.6 0" /></Ico>;
}
// A fogueira: a lenha cruzada e a chama. A Festa Junina.
export function IconFogueira({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M4.5 20.5l15-3.5M4.5 17l15 3.5" /><path d="M12 15.5c-2.6-1.6-3.2-4.4 0-9.6.6 2.6 3.2 3.6 3.2 6.2 0 1.9-1.4 3.4-3.2 3.4z" /><path d="M12 15.5c-.9-.6-1.2-1.6 0-3.4.5 1.1 1.2 1.6 1.2 2.4" /></Ico>;
}
// A janela do terminal com o cursor: o Dia do Programador.
export function IconTerminal({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M7 10l3 2.5-3 2.5M12.5 15.5H17" /></Ico>;
}
// Quando uma coisa aconteceu - a data e a hora de um registro guardado.
export function IconRelogio({ size = 14 }: { size?: number }) {
  return <Ico size={size}><circle cx="12" cy="12" r="9" /><path d="M12 7.2V12l3.2 1.9" /></Ico>;
}
/** O ingresso picotado: o painel de chamados do cliente, no topo do projeto. */
export function IconChamado({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" />
      <path d="M14 6v2M14 11v2M14 16v2" />
    </svg>
  );
}

// Falar com alguem - o balao de conversa.
export function IconBalao({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M21 11.5a8.4 8.4 0 01-9 8.4 9.5 9.5 0 01-2.9-.4L3 21l1.6-4.6A8.2 8.2 0 013.2 12 8.4 8.4 0 0112 3.5a8.4 8.4 0 019 8z" /></Ico>;
}
// Estado vazio - nada por aqui.
export function IconInbox({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M21.5 12.5h-5.4l-1.8 3H9.7l-1.8-3H2.5" /><path d="M5.9 5.1L2.5 12.5V18a2 2 0 002 2h15a2 2 0 002-2v-5.5l-3.4-7.4A2 2 0 0016.3 4H7.7a2 2 0 00-1.8 1.1z" /></Ico>;
}
// Adicionar.
export function IconPlus({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M12 5v14M5 12h14" /></Ico>;
}
// Capturar pela câmera.
export function IconCamera({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V8.5a2 2 0 012-2h3.2l1.7-2.8h6.2l1.7 2.8H20a2 2 0 012 2z" /><circle cx="12" cy="13" r="3.8" /></Ico>;
}
// Navegação entre etapas - substitui as setas de texto ← e →.
export function IconArrowLeft({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></Ico>;
}
export function IconArrowRight({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></Ico>;
}
// Seta de recolher/expandir (acordeão, seletores).
// Seta de expandir uma linha: aponta para a direita fechada e gira ao abrir.
export function IconChevronRight({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M9 6l6 6-6 6" /></Ico>;
}
// Voltar um passo numa navegação curta, como o mês anterior de um calendário.
export function IconChevronLeft({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M15 6l-6 6 6 6" /></Ico>;
}
export function IconChevronDown({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M5.5 9l6.5 6.5L18.5 9" /></Ico>;
}
// Ordenação da tabela: crescente, decrescente e coluna sem ordenação.
export function IconChevronUp({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M5.5 15l6.5-6.5L18.5 15" /></Ico>;
}
export function IconChevronUpDown({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M7.5 10L12 5.5 16.5 10" /><path d="M7.5 14l4.5 4.5 4.5-4.5" /></Ico>;
}
// Abre em outra aba / serviço externo.
export function IconExternal({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M14 3.5h6.5V10" /><path d="M20.5 3.5L12 12" /><path d="M18 14v5.5a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h5.5" /></Ico>;
}
// Devolução / recompra - o valor volta para a carteira.
export function IconUndo({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M3.5 8.5h11a5.5 5.5 0 010 11H8" /><path d="M7.5 4L3.5 8.5 7.5 13" /></Ico>;
}

// Gestão de usuários e acessos - pessoa dentro do escudo de permissão.
export function IconAcessos({ size = 14 }: { size?: number }) {
  return <Ico size={size}><path d="M12 2.8l7.2 2.7v6c0 4.3-3 8.1-7.2 9.2-4.2-1.1-7.2-4.9-7.2-9.2v-6L12 2.8z" /><circle cx="12" cy="10.4" r="2.2" /><path d="M8.5 17c.5-1.9 1.9-2.9 3.5-2.9s3 1 3.5 2.9" /></Ico>;
}

// Painel / visão geral - grade de blocos de indicadores.
export function IconDashboard({ size = 14 }: { size?: number }) {
  return <Ico size={size}><rect x="3" y="3" width="7.5" height="7.5" rx="1.6" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6" /></Ico>;
}

// Regra de fluxo: a linha que desce e vira, com a ponta indicando o destino. É
// o que uma etiqueta com regra faz - manda a tarefa para outro lugar.
export function IconFluxo({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4v8a3 3 0 0 0 3 3h8" />
      <path d="M14 12l3 3-3 3" />
    </svg>
  );
}

// Conversa: o balão do comentário.
export function IconComentario({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 13.5a3 3 0 0 1-3 3H9l-4.5 3.5v-3.5H4a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3h13a3 3 0 0 1 3 3Z" />
    </svg>
  );
}

// Assistir: o triângulo do play, em traço como o resto.
export function IconPlay({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 4.8v14.4L19.5 12 7 4.8Z" />
    </svg>
  );
}

// Marca do Google, para o botão de entrada. É a única exceção à regra de traço
// com currentColor deste arquivo: logotipo de terceiro tem cor própria fixada
// pelas diretrizes de marca deles, não pode herdar o tema nem virar contorno.
// Fica aqui mesmo assim, para nenhum SVG nascer solto dentro de uma página.
export function IconGoogle({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.6 7l7.7 6c4.5-4.2 7-10.3 7-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

// Marca do GitHub, no chip do repositório do projeto. Silhueta de uma cor só,
// então esta herda `currentColor` em vez de fixar preto: é o que as diretrizes
// deles permitem, e é o que a faz existir no tema escuro sem uma segunda
// versão do arquivo.
export function IconGitHub({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"
      style={baseIcoStyle}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

// Marca do Google Drive, no chip da pasta do projeto. Colorida e fixa, pelo
// mesmo motivo do logotipo do Google acima: logotipo de terceiro tem cor
// própria de diretriz, não herda tema.
export function IconDrive({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 87.3 78" aria-hidden="true" style={baseIcoStyle}>
      <path fill="#0066da" d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5z" />
      <path fill="#00ac47" d="M43.65 25 29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44A9.06 9.06 0 0 0 0 53h27.5z" />
      <path fill="#ea4335" d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75L86.1 57.4c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z" />
      <path fill="#00832d" d="M43.65 25 57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z" />
      <path fill="#2684fc" d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" />
      <path fill="#ffba00" d="M73.4 26.5 60.7 4.5c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25l16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" />
    </svg>
  );
}

// Medalha do mês campeão, em cristal. É a segunda exceção deste arquivo à regra
// de traço com currentColor - e por outro motivo que o logotipo do Google: uma
// medalha só se lê como medalha se tiver metal, e metal é luz e sombra na mesma
// peça, coisa que um contorno de uma cor não desenha. As cores saem de token
// (`--medalha-*`), então continuam num lugar só e continuam mudando com o tema.
// O gradiente recebe sufixo do `useId` porque dois gráficos na mesma página
// dariam ids repetidos, e o navegador fica com o primeiro que achar.
export function IconMedalha({ lugar, size = 14 }: { lugar: 1 | 2 | 3; size?: number }) {
  const metal = lugar === 1 ? 'ouro' : lugar === 2 ? 'prata' : 'bronze';
  const uid = useId().replace(/:/g, '');
  const aro = `medalha-aro-${uid}`;
  const face = `medalha-face-${uid}`;
  const tom = (t: string) => `var(--medalha-${metal}-${t})`;
  // A face é um octógono: os oito gomos que saem do centro é que dão o corte de
  // cristal, cada um pegando a luz de um jeito. O vértice `k` está no ângulo
  // 22,5 + 45k, num raio de 7,2.
  const face8 = 'M18.65,9.25 L14.76,5.35 L9.24,5.35 L5.35,9.25 L5.35,14.75'
    + ' L9.24,18.65 L14.76,18.65 L18.65,14.75 Z';
  // Os gomos, do topo em sentido horário. Positivo é brilho, negativo é sombra:
  // a luz vem de cima e da esquerda, como em todo o resto do sistema.
  const gomos: [string, number][] = [
    ['14.76,5.35 9.24,5.35', 0.52],
    ['18.65,9.25 14.76,5.35', 0.2],
    ['18.65,14.75 18.65,9.25', -0.07],
    ['14.76,18.65 18.65,14.75', -0.18],
    ['9.24,18.65 14.76,18.65', -0.22],
    ['5.35,14.75 9.24,18.65', -0.1],
    ['5.35,9.25 5.35,14.75', 0.18],
    ['9.24,5.35 5.35,9.25', 0.4],
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={aro} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: tom('claro') }} />
          <stop offset="0.55" style={{ stopColor: tom('base') }} />
          <stop offset="1" style={{ stopColor: tom('escuro') }} />
        </linearGradient>
        <linearGradient id={face} x1="6" y1="5" x2="18" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: tom('claro') }} />
          <stop offset="1" style={{ stopColor: tom('base') }} />
        </linearGradient>
      </defs>
      {/* O aro, e a linha escura por fora dele: sem essa linha a medalha some
          contra o branco do painel. */}
      <circle cx="12" cy="12" r="9.6" fill={`url(#${aro})`} />
      <circle cx="12" cy="12" r="9.6" fill="none" stroke={tom('escuro')} strokeOpacity="0.45" strokeWidth="0.9" />
      <path d={face8} fill={`url(#${face})`} />
      {gomos.map(([resto, luz]) => (
        <path key={resto} d={`M12,12 L${resto} Z`}
          fill={luz > 0 ? '#fff' : '#000'} fillOpacity={Math.abs(luz)} />
      ))}
      {/* O brilho: a lasca de luz que atravessa o canto de cima, e é ela que faz
          a peça parecer vidro em vez de moeda chapada. */}
      <path d="M8.1,5.9 L12.5,5.9 L7.4,12.6 L5.6,9.9 Z" fill="#fff" fillOpacity="0.42" />
      <path d={face8} fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="0.7" />
    </svg>
  );
}

/** A ovelha da marca, em traço: a nuvem de lã sobre duas patas. Vai no selo
 *  redondo do alto do menu, ao lado do nome SHEEP. */
export function IconOvelha({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 15a3 3 0 0 1 .3-6 3.6 3.6 0 0 1 6.7-1.4A3.2 3.2 0 0 1 18 10a2.6 2.6 0 0 1-.6 5z" />
      <path d="M8.5 15v3.5M15.5 15v3.5" />
    </svg>
  );
}

/** Sair da conta: a porta com a seta para fora. Fica no cartão de quem está
 *  usando, no pé do menu. */
/** Sol: o modo claro, no botão de tema do menu. */
export function IconSol({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
    </svg>
  );
}

/** Lua: o modo escuro, no botão de tema do menu. */
export function IconLua({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
    </svg>
  );
}

export function IconSair({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M15 16l4-4-4-4M19 12H9" />
    </svg>
  );
}

/** Filtros: três linhas que encurtam, o funil deitado das listas. Abre a
 *  fileira de filtros que fica recolhida no cabeçalho do quadro. */
export function IconFiltros({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M7 12h10M10 17h4" />
    </svg>
  );
}

/** Recentes: o relógio com a seta de volta. Ordena pelo que entrou por último. */
export function IconRecentes({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2" />
    </svg>
  );
}

/** Ajustes: dois trilhos com os cursores. Abre todos os filtros de uma tela. */
export function IconAjustes({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

/** Nova tarefa: a folha com o canto dobrado e o sinal de mais. */
export function IconNovaTarefa({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4" />
      <path d="M14 3l5 5v3M17 15v6M14 18h6" />
    </svg>
  );
}
