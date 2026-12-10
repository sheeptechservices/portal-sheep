import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@libsql/client';
import { getAdminSession, registrarAuditoria } from './_admin-handler.js';
import { exigirFerramenta } from './_permissoes.js';
import { ajustarProposta, preencherProposta, type EventoDaProposta } from './_proposta-ia.js';
import { lerAnexosParaIa, lerFonteDaProposta, MAX_ANEXOS, type AnexoParaIa, type FonteDaProposta } from './_proposta-fonte.js';

// ─────────────────────────────────────────────────────────────────────────────
//  /api/proposta-ia
//
//  A proposta preenchida pela IA, a partir da oportunidade. Endpoint próprio,
//  e não mais uma ação do `/api/admin-data`, pelo mesmo motivo da análise de
//  vaga: esta responde em fluxo. Ler as transcrições e escrever a proposta
//  inteira leva um minuto, e um minuto sem notícia parece tela travada - numa
//  ação que custa dinheiro e que ninguém quer clicar duas vezes na dúvida.
//
//  Cada evento é uma linha `data:` com um JSON: leu o card, leu a reunião tal,
//  está escrevendo o cronograma. O último diz `pronto`, com a proposta, ou
//  `erro`. Erro antes do primeiro byte sai como JSON normal, com status.
// ─────────────────────────────────────────────────────────────────────────────

function getDb() {
  return createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const db = getDb();
  const token = String(req.headers['x-admin-session'] ?? '');
  const sessao = await getAdminSession(db, token).catch(() => null);
  if (!sessao) return res.status(401).json({ error: 'Unauthorized' });

  // A mesma porta do gerador: quem monta a proposta pode pedir o rascunho.
  const recusa = await exigirFerramenta(db, sessao.usuario, 'propostas:ver');
  if (recusa) return res.status(recusa.status).json(recusa.body);

  // O ajuste por pedido: a proposta como está na tela e o que mudar nela. Não
  // lê oportunidade nem reunião, então responde bem mais rápido.
  const ajuste = req.body?.ajuste;
  if (ajuste && typeof ajuste === 'object') {
    const texto = String(ajuste.pedido ?? '').trim().slice(0, 4000);
    const dados = ajuste.dados && typeof ajuste.dados === 'object' && !Array.isArray(ajuste.dados) ? ajuste.dados : null;
    if (!texto) return res.status(400).json({ error: 'Escreva o que mudar.' });
    if (!dados || JSON.stringify(dados).length > 3_000_000) return res.status(400).json({ error: 'Proposta inválida.' });
    await registrarAuditoria(db, sessao.usuario, 'proposta_ia_ajuste', String(dados.cliente ?? '').slice(0, 120));
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const enviar = (dado: unknown) => { res.write(`data: ${JSON.stringify(dado)}\n\n`); };
    try {
      const r = await ajustarProposta(db, { dados, texto }, e => enviar(e));
      if (r.status !== 200) enviar({ tipo: 'erro', error: r.body?.error ?? 'Não foi possível ajustar.' });
      else enviar({ tipo: 'pronto', ...r.body });
    } catch (e: any) {
      enviar({ tipo: 'erro', error: e?.message || 'Não foi possível ajustar.' });
    }
    res.end();
    return;
  }

  // A conversão de uma proposta subida de fora: o arquivo dela é a fonte, e a
  // oportunidade é a dela - não a que a tela mandar.
  const fonteId = Number(req.body?.fonte_id);
  let fonte: FonteDaProposta | undefined;
  if (Number.isFinite(fonteId) && fonteId > 0) {
    const lida = await lerFonteDaProposta(db, fonteId);
    if (!lida.ok) return res.status(lida.status).json({ error: lida.erro });
    fonte = lida.fonte;
  }
  const oportunidadeId = fonte?.oportunidadeId ?? String(req.body?.oportunidade_id ?? '').trim();
  const contexto = String(req.body?.contexto ?? '').trim().slice(0, 20000);
  // Sem oportunidade só a conversão: a proposta de fora pode não ter lead, e
  // aí o arquivo é o material inteiro.
  if (!oportunidadeId && !fonte) return res.status(400).json({ error: 'Escolha a oportunidade primeiro.' });

  // Os anexos que quem monta a proposta soltou no gerador. Já subiram em
  // partes, como o arquivo da proposta de fora: aqui chega só o envio de cada
  // um. Lidos antes do fluxo, para o que não dá para ler voltar como erro
  // normal, com o nome do arquivo.
  const crus = Array.isArray(req.body?.anexos) ? req.body.anexos.slice(0, MAX_ANEXOS + 1) : [];
  let anexos: { blocos: any[]; nomes: string[] } | undefined;
  if (crus.length) {
    const lidos = await lerAnexosParaIa(db, crus.map((a: any): AnexoParaIa => ({
      envio: String(a?.envio ?? ''), partes: Number(a?.partes), nome: String(a?.nome ?? ''), tipo: String(a?.tipo ?? ''),
    })));
    if (!lidos.ok) return res.status(lidos.status).json({ error: lidos.erro });
    anexos = { blocos: lidos.blocos, nomes: lidos.nomes };
  }

  // Fica registrado quem pediu: lê as reuniões do cliente e gasta na conta da
  // casa.
  await registrarAuditoria(db, sessao.usuario, fonte ? 'proposta_ia_conversao' : 'proposta_ia',
    fonte ? `${oportunidadeId} (proposta ${fonte.id})` : oportunidadeId);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    // `no-transform` e o `X-Accel-Buffering` impedem um proxy pelo caminho de
    // juntar tudo e entregar no fim.
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const mandar = (dado: unknown) => { res.write(`data: ${JSON.stringify(dado)}\n\n`); };

  try {
    const informado = req.body?.informado && typeof req.body.informado === 'object'
      ? req.body.informado : undefined;
    // A volta de uma pergunta traz o estado que a tela guardou e as respostas.
    // O estado tem teto: é a conversa do modelo, e não um lugar para despejar
    // qualquer coisa.
    const cru = req.body?.retomada;
    const retomada = cru && typeof cru.estado === 'string' && cru.estado.length <= 2_000_000
      && Array.isArray(cru.respostas)
      ? {
        estado: cru.estado,
        respostas: cru.respostas.slice(0, 4).map((r: any) => ({
          id: String(r?.id ?? ''),
          resposta: r?.resposta == null ? null : String(r.resposta),
        })),
      }
      : undefined;
    const r = await preencherProposta(db, { oportunidadeId, contexto, informado, retomada, fonte, anexos },
      (e: EventoDaProposta) => mandar(e));
    // Parou numa pergunta: o fluxo termina aqui, e a resposta volta num pedido
    // novo, com o estado que vai junto.
    if ('pausa' in r) mandar({ tipo: 'pergunta', ...r.pausa });
    else if (r.status !== 200) mandar({ tipo: 'erro', error: r.body?.error ?? 'Não foi possível preencher.' });
    else mandar({ tipo: 'pronto', ...r.body });
  } catch (e: any) {
    mandar({ tipo: 'erro', error: e?.message || 'Não foi possível preencher.' });
  }
  res.end();
}
