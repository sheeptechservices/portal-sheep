// ─────────────────────────────────────────────────────────────────────────────
//  As datas festivas na tela (a regra do calendário está em src/lib/festas.ts).
//
//  O que muda quando uma data está ligada:
//  - `data-festa` no <html>: o CSS troca a cor principal e os brilhos;
//  - o carneiro da logo ganha o enfeite da data (`EnfeiteDaLogo`);
//  - partículas leves e uma ilustração grande ficam atrás do conteúdo
//    (`CeuDaFesta`);
//  - o recado da data mora no pé do menu, com o fechar (`RecadoDaFesta`);
//  - no Ano Novo, a retrospectiva do ano de cada pessoa (`Retrospectiva`).
//
//  E o que vale sempre, com ou sem data: a comemoração de tarefa concluída
//  (`ComemoracaoDeConclusao`). Fora das datas ela é no amarelo da casa.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { desligarFesta, festaAtual, RECADO, TAREFA_CONCLUIDA, type Festa } from '../lib/festas';
import { SESSAO } from '../lib/sessao';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';
import { DESENHO_DA_LOGO, VINHETA } from './desenhosDaFesta';
import { IconCoelho, IconFogueira, IconGorro, IconTacas, IconTerminal, IconX } from './icons';

const reduzido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const cor = (nome: string) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim();

// ── A data que vale agora ───────────────────────────────────────────────────

let atual: Festa | null | undefined;
const ouvintes = new Set<() => void>();
export const lojaFesta = {
  assinar(o: () => void) { ouvintes.add(o); return () => { ouvintes.delete(o); }; },
  agora(): Festa | null { if (atual === undefined) atual = festaAtual(); return atual; },
  recalcular() {
    const f = festaAtual();
    if (f === atual) return;
    atual = f;
    for (const o of ouvintes) o();
  },
};

export function useFesta(): Festa | null {
  return useSyncExternalStore(lojaFesta.assinar, lojaFesta.agora, () => null);
}

/** Liga a data no documento enquanto o portal está montado, e revê o
 *  calendário de meia em meia hora: quem deixa a aba aberta na virada do dia
 *  vê a data entrar e sair sem recarregar. */
export function useFestaNoDocumento(): Festa | null {
  const festa = useFesta();
  useEffect(() => {
    const html = document.documentElement;
    if (festa) html.dataset.festa = festa; else delete html.dataset.festa;
    return () => { delete html.dataset.festa; };
  }, [festa]);
  useEffect(() => {
    const relogio = window.setInterval(() => lojaFesta.recalcular(), 30 * 60_000);
    return () => window.clearInterval(relogio);
  }, []);
  return festa;
}

const ICONE: Record<Festa, ComponentType<{ size?: number }>> = {
  natal: IconGorro, anonovo: IconTacas, pascoa: IconCoelho, junina: IconFogueira, programador: IconTerminal,
};

// ── O enfeite que pousa no carneiro ─────────────────────────────────────────

/** Mora dentro do botão da logo, ao lado das duas imagens, com as mesmas
 *  classes delas: herda o lugar, a altura e a troca entre o carneiro sozinho
 *  (menu recolhido) e a assinatura inteira (menu aberto). */
export function EnfeiteDaLogo({ festa }: { festa: Festa | null }) {
  if (!festa) return null;
  const desenho = { __html: DESENHO_DA_LOGO[festa] };
  return (
    <>
      <svg key={`a-${festa}`} className="logo-festa menu-marca-assinatura" viewBox="0 0 350 100" fill="none"
        stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        dangerouslySetInnerHTML={desenho} />
      <svg key={`s-${festa}`} className="logo-festa menu-marca-simbolo" viewBox="0 0 424 320" fill="none"
        stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g transform="translate(4 4) scale(4.556) translate(-5 -14)" dangerouslySetInnerHTML={desenho} />
      </svg>
    </>
  );
}

// ── O céu e a ilustração, atrás do conteúdo ─────────────────────────────────

interface Particula { x: number; y: number; vx: number; vy: number; t: number; s: number; c: number; ch: string }

/** Vai dentro da janela do portal, que isola a pilha: com z-index negativo as
 *  peças ficam por cima do vidro e por baixo de tudo o que a página desenha.
 *  Aparecem nos vãos entre cards e colunas, e nunca pegam clique. */
export function CeuDaFesta({ festa }: { festa: Festa | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [parado] = useState(reduzido);

  useEffect(() => {
    const el = canvas.current;
    if (!festa || parado || !el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const qtd = { natal: 46, anonovo: 22, pascoa: 10, junina: 26, programador: 34 }[festa];
    const r = Math.random;
    const nova = (qualquer: boolean): Particula => {
      const w = el.clientWidth, h = el.clientHeight;
      const p: Particula = { x: r() * w, y: qualquer ? r() * h : -10, vx: 0, vy: 0, t: r() * 999, s: 1, c: r(), ch: r() < .5 ? '0' : '1' };
      if (festa === 'natal') Object.assign(p, { vy: .18 + r() * .3, s: .8 + r() * 1.6 });
      if (festa === 'anonovo') Object.assign(p, { s: 1.5 + r() * 2.5, y: r() * h });
      if (festa === 'junina') Object.assign(p, { vy: -.2 - r() * .35, s: .8 + r() * 1.2, y: qualquer ? r() * h : h + 6 });
      if (festa === 'pascoa') Object.assign(p, { vy: .08 + r() * .12, s: 4 + r() * 3 });
      if (festa === 'programador') Object.assign(p, { vy: .25 + r() * .35, s: 10 + r() * 3 });
      return p;
    };
    const parts = Array.from({ length: qtd }, () => nova(true));
    let raf = 0, par = false;
    const quadro = () => {
      raf = requestAnimationFrame(quadro);
      // Meio fps: são pontos lentos, e o fundo não precisa disputar a GPU.
      par = !par;
      if (par || document.hidden) return;
      const d = Math.min(window.devicePixelRatio || 1, 1.5), w = el.clientWidth, h = el.clientHeight;
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      const c1 = cor('--festa-1'), c3 = cor('--festa-3');
      const escuro = document.documentElement.dataset.theme === 'dark';
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.t += 2;
        p.x += p.vx + (festa === 'natal' || festa === 'pascoa' ? Math.sin(p.t / 70) * .36 : 0);
        p.y += p.vy * 2;
        if (p.y > h + 12 || p.y < -14) Object.assign(p, nova(false));
        ctx.save();
        ctx.translate(p.x, p.y);
        if (festa === 'natal') {
          ctx.globalAlpha = escuro ? .45 : .5; ctx.fillStyle = escuro ? '#F2F0EA' : '#A9B8C6';
          ctx.beginPath(); ctx.arc(0, 0, p.s, 0, 7); ctx.fill();
        } else if (festa === 'anonovo') {
          ctx.globalAlpha = Math.max(0, Math.sin(p.t / 40)) * .7; ctx.strokeStyle = c1; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(-p.s * 2, 0); ctx.lineTo(p.s * 2, 0); ctx.moveTo(0, -p.s * 2); ctx.lineTo(0, p.s * 2); ctx.stroke();
        } else if (festa === 'junina') {
          ctx.globalAlpha = Math.max(0, p.y / h) * .8; ctx.fillStyle = p.c < .6 ? c1 : c3;
          ctx.beginPath(); ctx.arc(0, 0, p.s, 0, 7); ctx.fill();
        } else if (festa === 'pascoa') {
          ctx.globalAlpha = .25; ctx.strokeStyle = c1; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.ellipse(0, 0, p.s * .72, p.s, Math.sin(p.t / 60) * .3, 0, 7); ctx.stroke();
        } else {
          ctx.globalAlpha = .16; ctx.fillStyle = c1; ctx.font = `${p.s}px ui-monospace, Consolas, monospace`; ctx.fillText(p.ch, 0, 0);
        }
        ctx.restore();
      }
    };
    raf = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(raf);
  }, [festa, parado]);

  if (!festa) return null;
  return (
    <>
      {!parado && <canvas ref={canvas} className="festa-ceu" aria-hidden="true" />}
      <svg key={festa} className="festa-vinheta" viewBox="0 0 200 200" fill="none" stroke="currentColor"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: VINHETA[festa] }} />
    </>
  );
}

// ── O recado da data, no pé do menu ─────────────────────────────────────────

export function RecadoDaFesta({ festa }: { festa: Festa | null }) {
  const [retro, setRetro] = useState(false);
  if (!festa) return null;
  const r = RECADO[festa];
  const Icone = ICONE[festa];
  return (
    <>
      <div key={festa} className="festa-recado surge">
        <span className="festa-recado-icone"><Icone size={16} /></span>
        <span className="festa-recado-texto">
          <b>{r.titulo}</b>
          {festa === 'anonovo'
            ? <button type="button" className="festa-recado-link" onClick={() => setRetro(true)}>Ver a sua retrospectiva</button>
            : <span>{r.texto}</span>}
        </span>
        <button type="button" className="festa-recado-fechar"
          title={`Desligar os enfeites de ${r.nome}`} aria-label={`Desligar os enfeites de ${r.nome}`}
          onClick={() => { desligarFesta(festa); lojaFesta.recalcular(); }}>
          <IconX size={12} />
        </button>
      </div>
      {retro && <Retrospectiva onFechar={() => setRetro(false)} />}
    </>
  );
}

// ── A retrospectiva do ano ──────────────────────────────────────────────────

interface DadosDaRetrospectiva {
  ano: number; concluidas: number; por_mes: number[]; mes_mais_forte: number | null;
  dia_preferido: number | null; projetos: number; projeto_principal: string | null;
  dificeis: number; chamados: number; time: number;
}
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const milhar = (n: number) => n.toLocaleString('pt-BR');

function Retrospectiva({ onFechar }: { onFechar: () => void }) {
  const { saindo, fechar } = useSaidaSuave(onFechar);
  const fundo = useFecharNoFundo(fechar);
  const [dados, setDados] = useState<DadosDaRetrospectiva | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch('/api/admin-data?action=retrospectiva', { headers: { 'x-admin-session': SESSAO } })
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => { if (vivo) setDados(d); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [fechar]);

  const pico = dados ? Math.max(1, ...dados.por_mes) : 1;
  return createPortal(
    <div className={`admin-modal-overlay${saindo ? ' saindo' : ''}`} {...fundo}>
      <div className="modal-central festa-retro" role="dialog" aria-label="Retrospectiva do ano" onClick={e => e.stopPropagation()}>
        <div className="festa-retro-topo">
          <small>RETROSPECTIVA {dados?.ano ?? ''}</small>
          <h2>Seu ano no portal</h2>
          <p>O que passou pelas suas mãos de janeiro a dezembro, contado pelas tarefas que você concluiu.</p>
        </div>
        {!dados && !erro && <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>}
        {erro && <p className="festa-retro-erro">Não deu para montar a retrospectiva agora. Tente de novo em instantes.</p>}
        {dados && (
          <div className="troca">
            <div className="festa-retro-numeros">
              <div><strong>{milhar(dados.concluidas)}</strong><span>tarefas concluídas</span></div>
              <div><strong>{milhar(dados.projetos)}</strong><span>projetos tocados</span></div>
              <div><strong>{milhar(dados.dificeis)}</strong><span>tarefas difíceis</span></div>
              <div><strong>{milhar(dados.chamados)}</strong><span>chamados de cliente</span></div>
            </div>
            <div className="festa-retro-corpo">
              <div>
                <h4>TAREFAS CONCLUÍDAS POR MÊS</h4>
                <div className="festa-retro-barras">
                  {dados.por_mes.map((v, i) => (
                    <i key={i} className={i === dados.mes_mais_forte && v > 0 ? 'pico' : ''}
                      style={{ height: `${Math.max(3, (v / pico) * 100)}%` }} title={`${MESES[i]}: ${v}`} />
                  ))}
                </div>
                <div className="festa-retro-meses">{MESES.map(m => <span key={m}>{m[0].toUpperCase()}</span>)}</div>
              </div>
              <ul className="festa-retro-fatos">
                <li><span>Mês mais forte</span>
                  <b>{dados.mes_mais_forte == null ? '-' : `${MESES[dados.mes_mais_forte][0].toUpperCase()}${MESES[dados.mes_mais_forte].slice(1)}, ${dados.por_mes[dados.mes_mais_forte]}`}</b></li>
                <li><span>Projeto em que mais entregou</span><b>{dados.projeto_principal ?? '-'}</b></li>
                <li><span>Dia da semana preferido</span><b>{dados.dia_preferido == null ? '-' : DIAS[dados.dia_preferido]}</b></li>
                <li><span>O time inteiro</span><b>{milhar(dados.time)} tarefas</b></li>
              </ul>
            </div>
          </div>
        )}
        <div className="festa-retro-pe">
          <button type="button" className="modal-acao" onClick={fechar}>Fechar</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── A comemoração de tarefa concluída ───────────────────────────────────────

let escutando = false;
/**
 * Ouve as respostas do `salvar_tarefa`, venham de onde vierem.
 *
 * Mudar a etapa de uma tarefa passa por muitas telas (o quadro, a lista, a
 * gaveta, o diário, a ficha do projeto), e todas gravam pela mesma ação. O
 * servidor responde `concluiu: true` só quando a tarefa acabou de entrar numa
 * etapa de conclusão; ouvir a resposta aqui, num ponto só, poupa cada tela de
 * ter de lembrar de comemorar. A resposta é lida de uma cópia: quem pediu
 * recebe a original intacta.
 */
function escutarConclusoes() {
  if (escutando) return;
  escutando = true;
  const original = window.fetch.bind(window);
  window.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const resposta = await original(entrada, init);
    try {
      const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
      if (resposta.ok && init?.method === 'POST' && url.includes('/api/admin-data')
        && typeof init.body === 'string' && init.body.includes('"salvar_tarefa"')) {
        void resposta.clone().json().then((d: { concluiu?: boolean; id?: number | string }) => {
          if (d?.concluiu) window.dispatchEvent(new CustomEvent(TAREFA_CONCLUIDA, { detail: { id: Number(d.id) } }));
        }).catch(() => {});
      }
    } catch { /* a comemoração nunca atrapalha a gravação */ }
    return resposta;
  };
}

interface Peca {
  tipo: 'anel' | 'brilho' | 'neve' | 'ovo' | 'faisca' | 'bit' | 'texto';
  x: number; y: number; c: string; t: number; dur: number;
  raio?: number; n?: number; vx?: number; vy?: number; s?: number; gira?: number; ch?: string;
}

/** O estouro em traço fino, o visto que se desenha no canto do card e o pulo
 *  do carneiro. Sem data, a cor é o amarelo da casa; com movimento reduzido,
 *  fica só o visto, já desenhado. */
export function ComemoracaoDeConclusao() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    escutarConclusoes();
    let pecas: Peca[] = [];
    let raf = 0;

    const anel = (x: number, y: number, c: string, raio = 34, n = 12, atraso = 0) =>
      pecas.push({ tipo: 'anel', x, y, c, raio, n, t: -atraso, dur: 46 });

    const desenhar = () => {
      const el = canvas.current, ctx = el?.getContext('2d');
      if (!el || !ctx) return;
      const d = window.devicePixelRatio || 1;
      if (el.width !== Math.round(innerWidth * d)) { el.width = Math.round(innerWidth * d); el.height = Math.round(innerHeight * d); }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      pecas = pecas.filter(p => p.t < p.dur);
      for (const p of pecas) {
        p.t++;
        if (p.t < 0) continue;
        const k = p.t / p.dur, sai = 1 - k;
        ctx.save();
        ctx.strokeStyle = ctx.fillStyle = p.c; ctx.lineCap = 'round'; ctx.lineWidth = 1.4;
        if (p.tipo === 'anel') {
          const e = 1 - Math.pow(1 - k, 3), r1 = 6 + e * p.raio! * .55, r2 = 8 + e * p.raio!;
          ctx.globalAlpha = sai; ctx.beginPath();
          for (let i = 0; i < p.n!; i++) {
            const a = i * 2 * Math.PI / p.n!;
            ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1); ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
          }
          ctx.stroke();
          if (p.n! > 12) for (let i = 0; i < p.n!; i++) {
            const a = i * 2 * Math.PI / p.n!;
            ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * (r2 + 4), p.y + Math.sin(a) * (r2 + 4), 1.3, 0, 7); ctx.fill();
          }
        } else if (p.tipo === 'brilho') {
          ctx.globalAlpha = sai; const r = 4 + k * 6;
          ctx.beginPath(); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x + r, p.y); ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x, p.y + r); ctx.stroke();
        } else if (p.tipo === 'neve') {
          p.x += p.vx! + Math.sin(p.t / 9) * .3; p.y += p.vy!;
          ctx.globalAlpha = Math.min(1, sai * 1.6) * .85;
          ctx.fillStyle = document.documentElement.dataset.theme === 'dark' ? '#F2F0EA' : '#9FB3C8';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.s!, 0, 7); ctx.fill();
        } else if (p.tipo === 'ovo') {
          p.y += p.vy!; p.vy! += .03;
          ctx.globalAlpha = sai; ctx.translate(p.x, p.y); ctx.rotate(p.t * p.gira!);
          ctx.beginPath(); ctx.ellipse(0, 0, p.s! * .74, p.s!, 0, 0, 7); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-p.s! * .6, 0);
          for (let i = 1; i <= 4; i++) ctx.lineTo(-p.s! * .6 + i * p.s! * .3, i % 2 ? -p.s! * .22 : 0);
          ctx.stroke();
        } else if (p.tipo === 'faisca') {
          p.x += p.vx!; p.y += p.vy!; p.vy! *= .985;
          ctx.globalAlpha = sai; ctx.beginPath(); ctx.arc(p.x, p.y, p.s!, 0, 7); ctx.fill();
        } else if (p.tipo === 'bit') {
          p.y += p.vy!; ctx.globalAlpha = sai * .9; ctx.font = '12px ui-monospace, Consolas, monospace'; ctx.fillText(p.ch!, p.x, p.y);
        } else {
          ctx.globalAlpha = Math.min(1, (1 - k) * 2.2); ctx.font = '600 11px ui-monospace, Consolas, monospace';
          ctx.fillText(p.ch!, p.x, p.y - k * 10);
        }
        ctx.restore();
      }
      if (pecas.length) raf = requestAnimationFrame(desenhar);
      else { raf = 0; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    };

    const visto = (r: DOMRect) => {
      const v = document.createElement('div');
      v.className = 'festa-visto';
      v.style.left = `${r.right - 32}px`;
      v.style.top = `${r.top + 8}px`;
      v.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" transform="rotate(-90 12 12)"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
      document.body.appendChild(v);
      window.setTimeout(() => v.remove(), 2900);
    };

    const comemorar = (id: number) => {
      const festa = document.documentElement.dataset.festa as Festa | undefined;
      const card = [...document.querySelectorAll<HTMLElement>(`[data-flip="${id}"]`)]
        .map(el => el.getBoundingClientRect()).find(r => r.width > 0 && r.bottom > 0 && r.top < innerHeight);
      if (card) visto(card);
      const logo = document.querySelector<HTMLElement>('.menu-marca-logos');
      if (logo) { logo.classList.remove('reage'); void logo.offsetWidth; logo.classList.add('reage'); window.setTimeout(() => logo.classList.remove('reage'), 700); }
      if (reduzido()) return;
      // Sem o card à vista (a lista, a gaveta, outra tela), a festa acontece
      // em volta da logo.
      const r = card ?? logo?.getBoundingClientRect();
      if (!r) return;
      const x = r.left + r.width / 2, y = r.top + r.height / 2, R = Math.random;
      const c1 = festa ? cor('--festa-1') : cor('--yellow-tinta') || cor('--yellow');
      const c2 = festa ? cor('--festa-2') : c1, c3 = festa ? cor('--festa-3') : c1;
      anel(card ? r.right - 21 : x, card ? r.top + 21 : y, c1, 26, 10);
      if (festa === 'natal') {
        for (let i = 0; i < 26; i++) pecas.push({ tipo: 'neve', x: r.left + R() * r.width, y: r.top - 4, vx: (R() - .5) * .6, vy: .6 + R() * 1.2, s: 1 + R() * 1.8, c: c1, t: -R() * 14, dur: 80 });
      } else if (festa === 'anonovo') {
        ([[x - 40, r.top - 30, 0], [x + 46, r.top - 46, 10], [x, r.top - 70, 20]] as const).forEach(([fx, fy, a], i) => {
          anel(fx, fy, i % 2 ? c2 : c1, 30 + i * 4, 14, a);
          pecas.push({ tipo: 'brilho', x: fx, y: fy, c: c3, t: -a - 8, dur: 40 });
        });
      } else if (festa === 'pascoa') {
        for (let i = 0; i < 6; i++) pecas.push({ tipo: 'ovo', x: x + (i - 2.5) * 26, y: r.top + 6, vy: -1.4 - R() * .8, gira: (R() - .5) * .06, c: i % 2 ? c2 : c1, s: 6 + R() * 3, t: -i * 3, dur: 60 });
      } else if (festa === 'junina') {
        for (let i = 0; i < 26; i++) pecas.push({ tipo: 'faisca', x: r.left + R() * r.width, y: r.bottom - 6, vx: (R() - .5) * 1.2, vy: -1.2 - R() * 2.2, s: .9 + R() * 1.4, c: R() < .6 ? c1 : c3, t: -R() * 10, dur: 60 });
      } else if (festa === 'programador') {
        for (let i = 0; i < 18; i++) pecas.push({ tipo: 'bit', x: x + (R() - .5) * r.width * .8, y: r.top + 10, vy: -.8 - R() * 1.4, ch: R() < .5 ? '0' : '1', c: c1, t: -R() * 10, dur: 55 });
        pecas.push({ tipo: 'texto', x: r.left + 12, y: r.top - 10, ch: '$ build passed', c: c1, t: 0, dur: 90 });
      }
      if (!raf) raf = requestAnimationFrame(desenhar);
    };

    // Dois quadros de espera: a tela já moveu o card na hora do gesto, e a
    // resposta pode chegar no meio da animação da coluna.
    const ouvir = (e: Event) => {
      const id = Number((e as CustomEvent<{ id: number }>).detail?.id);
      if (id) requestAnimationFrame(() => requestAnimationFrame(() => comemorar(id)));
    };
    window.addEventListener(TAREFA_CONCLUIDA, ouvir);
    return () => { window.removeEventListener(TAREFA_CONCLUIDA, ouvir); cancelAnimationFrame(raf); };
  }, []);

  return createPortal(<canvas ref={canvas} className="festa-estouro" aria-hidden="true" />, document.body);
}
