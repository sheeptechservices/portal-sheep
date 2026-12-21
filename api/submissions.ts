import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@libsql/client';
import { sessaoDoPedido } from './_sessao.js';
import { getQuery } from './_query.js';
import { ensureAdminSchema } from './_admin-handler.js';
import { portaDoLinkedin } from './_linkedin.js';

function getDb() {
  return createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // As portas do LinkedIn moram aqui, por rewrite (`/api/linkedin/:etapa`): é por
  // elas que oportunidade entra sozinha, e o plano da Vercel tem teto de funções.
  // Respondem sem sessão de propósito, cada uma com a sua prova: ver `_linkedin.ts`.
  const linkedin = getQuery(req).get('linkedin');
  if (linkedin) {
    try {
      const db = getDb();
      await ensureAdminSchema(db);
      return await portaDoLinkedin(db, linkedin, getQuery(req), req, res);
    } catch (err) {
      console.error('[linkedin]', err);
      return res.status(500).json({ error: 'Internal error' });
    }
  }

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const db = getDb();
  if (!await sessaoDoPedido(db, req).catch(() => null)) return res.status(401).json({ error: 'Unauthorized' });

  const id = getQuery(req).get('id') ?? undefined;

  try {
    if (id) {
      const sub = await db.execute({ sql: 'SELECT * FROM oportunidades WHERE id = ?', args: [id] });
      if (sub.rows.length === 0) return res.status(404).json({ error: 'Not found' });

      const arqs = await db.execute({
        sql: 'SELECT id, categoria, nome, tipo, tamanho, base64 FROM oportunidade_arquivos WHERE oportunidade_id = ?',
        args: [id],
      });

      return res.status(200).json({ submission: sub.rows[0], arquivos: arqs.rows });
    }

    const result = await db.execute(`
      SELECT s.*, COUNT(a.id) AS arquivo_count
      FROM oportunidades s
      LEFT JOIN oportunidade_arquivos a ON a.oportunidade_id = s.id
      GROUP BY s.id
      ORDER BY s.created_at DESC
    `);

    return res.status(200).json({ submissions: result.rows });
  } catch (err) {
    console.error('[submissions]', err);
    return res.status(500).json({ error: 'Internal error' });
  }
}
