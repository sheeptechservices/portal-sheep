import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'http'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // `loadEnv` devolve um objeto, não popula `process.env` - e cada middleware
  // abaixo repassa `env` à mão para o que precisa. Só que `emailAdmin()`, em
  // `api/_papeis.ts`, lê `process.env.ADMIN_EMAIL` direto, sem receber nada:
  // sem esta linha ela cai no padrão embutido em dev e o dono do painel entra
  // como `membro`. Na Vercel o problema não existe, porque lá as variáveis já
  // nascem em `process.env`.
  if (env.ADMIN_EMAIL) process.env.ADMIN_EMAIL = env.ADMIN_EMAIL
  // Pelo mesmo motivo: `api/projeto-publico.ts` roda aqui o mesmo codigo que
  // roda na Vercel, e la ele abre a conexao lendo `process.env` direto. Sem
  // estas duas linhas ele so falharia em dev, que e o pior lugar para uma
  // diferenca entre o que se testa e o que sobe.
  if (env.TURSO_DATABASE_URL) process.env.TURSO_DATABASE_URL = env.TURSO_DATABASE_URL
  if (env.TURSO_AUTH_TOKEN) process.env.TURSO_AUTH_TOKEN = env.TURSO_AUTH_TOKEN

  // A versão desta build, para a aba aberta saber que saiu outra (ver
  // `src/lib/novaVersao.ts`). Na Vercel é o commit: refazer o deploy do mesmo
  // commit não acusa versão nova. Fora dela, o instante da build.
  const versao = (process.env.VERCEL_GIT_COMMIT_SHA || env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 12)
    || `local-${Date.now()}`

  return {
    define: {
      __VERSAO_DO_PORTAL__: JSON.stringify(versao),
    },
    plugins: [
      {
        // O mesmo número, num arquivo à parte, que a aba aberta consulta.
        name: 'versao-do-portal',
        apply: 'build',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'versao.json', source: JSON.stringify({ versao }) })
        },
      },
      react(),
      {
        name: 'local-api',
        configureServer(server) {
          // GET /api/submissions - needs to intercept before path-based mounts strip query params
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/submissions')) return next()

            if (req.method !== 'GET') {
              res.statusCode = 405
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Method not allowed' }))
              return
            }

            const sessionToken = String(req.headers['x-admin-session'] ?? '')
            const id = url.searchParams.get('id')

            ;(async () => {
              res.setHeader('Content-Type', 'application/json')
              const { createClient } = await import('@libsql/client')
              const db = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN })
              const { validateAdminSession } = await import('./api/_admin-handler')
              const valid = await validateAdminSession(db, sessionToken).catch(() => false)
              if (!valid) {
                res.statusCode = 401
                res.end(JSON.stringify({ error: 'Unauthorized' }))
                return
              }

              if (id) {
                const sub = await db.execute({ sql: 'SELECT * FROM oportunidades WHERE id = ?', args: [id] })
                if (sub.rows.length === 0) {
                  res.statusCode = 404
                  res.end(JSON.stringify({ error: 'Not found' }))
                  return
                }
                const arqs = await db.execute({
                  sql: 'SELECT id, categoria, nome, tipo, tamanho, base64 FROM oportunidade_arquivos WHERE oportunidade_id = ?',
                  args: [id],
                })
                res.end(JSON.stringify({ submission: sub.rows[0], arquivos: arqs.rows }))
              } else {
                const result = await db.execute(`
                  SELECT s.*, COUNT(a.id) AS arquivo_count
                  FROM oportunidades s
                  LEFT JOIN oportunidade_arquivos a ON a.oportunidade_id = s.id
                  GROUP BY s.id
                  ORDER BY s.created_at DESC
                `)
                res.end(JSON.stringify({ submissions: result.rows }))
              }
            })().catch(err => {
              console.error('[api/submissions]', err)
              res.statusCode = 500
              res.end(JSON.stringify({ error: 'Internal error' }))
            })
          })

          server.middlewares.use('/api/submit-file', (req: IncomingMessage, res: ServerResponse) => {
            if (req.method !== 'POST') {
              res.statusCode = 405
              res.end(JSON.stringify({ error: 'Method not allowed' }))
              return
            }

            let body = ''
            req.on('data', (chunk: Buffer) => { body += chunk.toString() })
            req.on('end', async () => {
              res.setHeader('Content-Type', 'application/json')
              try {
                const { oportunidadeId, arquivo } = JSON.parse(body)
                if (!oportunidadeId || !arquivo?.base64 || !arquivo.nome) {
                  res.statusCode = 400
                  res.end(JSON.stringify({ error: 'Dados ausentes.' }))
                  return
                }

                const { createClient } = await import('@libsql/client')
                const db = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN })

                const row = await db.execute({ sql: 'SELECT id FROM oportunidades WHERE id = ? LIMIT 1', args: [oportunidadeId] })
                if (row.rows.length === 0) {
                  res.statusCode = 404
                  res.end(JSON.stringify({ error: 'Oportunidade não encontrada.' }))
                  return
                }

                await db.execute({
                  sql: `INSERT INTO oportunidade_arquivos (oportunidade_id, categoria, nome, tipo, tamanho, base64)
                        VALUES (?, ?, ?, ?, ?, ?)`,
                  args: [oportunidadeId, arquivo.categoria ?? '', arquivo.nome, arquivo.tipo ?? '', arquivo.tamanho ?? 0, arquivo.base64],
                })

                res.end(JSON.stringify({ ok: true }))
              } catch (err) {
                console.error('[api/submit-file]', err)
                res.statusCode = 500
                res.end(JSON.stringify({ error: 'Erro ao salvar arquivo.' }))
              }
            })
          })

          // /api/cnpj-lookup - proxy to external CNPJ APIs (avoids browser CORS)
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/cnpj-lookup')) return next()
            if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
            const digits = (url.searchParams.get('cnpj') ?? '').replace(/\D/g, '')
            if (digits.length !== 14) { res.statusCode = 400; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: 'CNPJ inválido' })); return }
            ;(async () => {
              res.setHeader('Content-Type', 'application/json')
              const numBR = (v: any): number | null => { if (v == null) return null; if (typeof v === 'number') return Number.isFinite(v) ? v : null; let s = String(v).trim().replace(/R\$\s*/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return Number.isFinite(n) ? n : null }
              const providers = [
                async () => { const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) return null; const d = await r.json(); return { razao_social: d.razao_social ?? '', nome_fantasia: d.nome_fantasia ?? '', descricao_situacao_cadastral: d.descricao_situacao_cadastral ?? '', data_inicio_atividade: d.data_inicio_atividade ?? '', cnae: [d.cnae_fiscal, d.cnae_fiscal_descricao].filter(Boolean).join(' - '), capital_social: numBR(d.capital_social), porte: d.porte ?? '', socios: Array.isArray(d.qsa) ? d.qsa.map((s: any) => s.nome_socio).filter(Boolean) : [], logradouro: [d.logradouro, d.numero].filter(Boolean).join(', '), complemento: d.complemento ?? '', bairro: d.bairro ?? '', municipio: d.municipio ?? '', uf: d.uf ?? '', cep: (d.cep ?? '').replace(/\D/g, ''), natureza_juridica: d.natureza_juridica ?? '' } },
                async () => { const r = await fetch(`https://receitaws.com.br/v1/cnpj/${digits}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) return null; const d = await r.json(); if (d.status === 'ERROR') return null; const ap = Array.isArray(d.atividade_principal) ? d.atividade_principal[0] : null; return { razao_social: d.nome ?? '', nome_fantasia: d.fantasia ?? '', descricao_situacao_cadastral: d.situacao ?? '', data_inicio_atividade: d.abertura ?? '', cnae: ap ? [ap.code, ap.text].filter(Boolean).join(' - ') : '', capital_social: numBR(d.capital_social), porte: d.porte ?? '', socios: Array.isArray(d.qsa) ? d.qsa.map((s: any) => s.nome).filter(Boolean) : [], logradouro: [d.logradouro, d.numero].filter(Boolean).join(', '), complemento: d.complemento ?? '', bairro: d.bairro ?? '', municipio: d.municipio ?? '', uf: d.uf ?? '', cep: (d.cep ?? '').replace(/\D/g, ''), natureza_juridica: d.natureza_juridica ?? '' } },
                async () => { const r = await fetch(`https://publica.cnpj.ws/cnpj/${digits}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) return null; const d = await r.json(); const est = d.estabelecimento ?? {}; const nj = d.natureza_juridica; const natureza_juridica = nj?.id ?? nj?.descricao ?? ''; const ap = est.atividade_principal; return { razao_social: d.razao_social ?? '', nome_fantasia: est.nome_fantasia ?? '', descricao_situacao_cadastral: est.situacao_cadastral ?? '', data_inicio_atividade: est.data_inicio_atividade ?? '', cnae: ap ? [ap.subclasse ?? ap.id, ap.descricao].filter(Boolean).join(' - ') : '', capital_social: numBR(d.capital_social), porte: d.porte?.descricao ?? '', socios: Array.isArray(d.socios) ? d.socios.map((s: any) => s.nome).filter(Boolean) : [], logradouro: [est.logradouro, est.numero].filter(Boolean).join(', '), complemento: est.complemento ?? '', bairro: est.bairro ?? '', municipio: est.municipio ?? '', uf: est.estado?.sigla ?? '', cep: (est.cep ?? '').replace(/\D/g, ''), natureza_juridica } },
              ]
              for (const p of providers) {
                try { const result = await p(); if (result) { res.end(JSON.stringify(result)); return } } catch {}
              }
              res.statusCode = 404
              res.end(JSON.stringify({ error: 'CNPJ não encontrado' }))
            })().catch(err => {
              console.error('[api/cnpj-lookup]', err)
              res.statusCode = 500
              res.end(JSON.stringify({ error: 'Internal error' }))
            })
          })

          // /api/vitrine-publica - a vitrine de profissionais. Mesmo arranjo da
          // pagina do cliente logo abaixo: o handler de producao, com um `res`
          // de mentira, para o que se testa aqui ser o que vai para o ar.
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/vitrine-publica')) return next()
            let corpo = ''
            req.on('data', (pedaco: Buffer) => { corpo += pedaco.toString() })
            req.on('end', () => {
            ;(async () => {
              const { default: handler } = await import('./api/vitrine-publica')
              let status = 200
              const falso = {
                setHeader: (k: string, v: string) => { res.setHeader(k, v); return falso },
                status: (s: number) => { status = s; return falso },
                json: (b: unknown) => {
                  res.statusCode = status
                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify(b))
                  return falso
                },
              }
              await handler(
                {
                  method: req.method,
                  query: Object.fromEntries(url.searchParams),
                  headers: req.headers,
                  socket: req.socket,
                  body: corpo ? JSON.parse(corpo) : {},
                } as never,
                falso as never,
              )
            })().catch(err => {
              console.error('[api/vitrine-publica]', err)
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Internal error' }))
            })
            })
          })

          // /api/projeto-publico - a porta publica do cliente (chamados, board,
          // logos e o link velho de acompanhamento). Roda
          // o mesmo handler que a Vercel executa em producao, com um `res` de
          // mentira: assim o que se testa aqui e o codigo que vai para o ar.
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/projeto-publico')) return next()
            // O corpo e lido aqui porque a pagina do cliente passou a mandar
            // pedido por POST; na Vercel ele ja chega desmontado em `req.body`.
            let corpo = ''
            req.on('data', (pedaco: Buffer) => { corpo += pedaco.toString() })
            req.on('end', () => {
            ;(async () => {
              const { default: handler } = await import('./api/projeto-publico')
              let status = 200
              const falso = {
                setHeader: (k: string, v: string) => { res.setHeader(k, v); return falso },
                status: (s: number) => { status = s; return falso },
                json: (b: unknown) => {
                  res.statusCode = status
                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify(b))
                  return falso
                },
                // A logo do cliente (`modo=logo`) sai em bytes, e nao em JSON.
                end: (b?: Buffer | string) => {
                  res.statusCode = status
                  res.end(b)
                  return falso
                },
              }
              await handler(
                {
                  method: req.method,
                  query: Object.fromEntries(url.searchParams),
                  // Cabecalhos e socket vao junto: e deles que sai o IP de quem
                  // pediu, e sem eles o limite de taxa nao teria como rodar aqui
                  // - justamente o que este atalho promete evitar.
                  headers: req.headers,
                  socket: req.socket,
                  body: corpo ? JSON.parse(corpo) : {},
                } as never,
                falso as never,
              )
            })().catch(err => {
              console.error('[api/projeto-publico]', err)
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Internal error' }))
            })
            })
          })

          // /api/admin-data - o mesmo handler que a Vercel executa, com um `res` de
          // mentira. Até 12/2026 era uma cópia escrita à mão, e cada mudança de
          // entrada ou de sessão precisava ser feita duas vezes.
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/admin-data')) return next()

            const pedacos: Buffer[] = []
            req.on('data', (chunk: Buffer) => { pedacos.push(chunk) })
            req.on('end', async () => {
              try {
                // Na Vercel as variáveis já nascem em `process.env`; aqui vêm do `.env`.
                for (const [k, v] of Object.entries(env)) process.env[k] ??= v
                const { default: handler } = await import('./api/admin-data')
                const corpo = Buffer.concat(pedacos).toString('utf8')
                let status = 200
                const falso = {
                  setHeader: (k: string, v: string | string[]) => { res.setHeader(k, v); return falso },
                  status: (s: number) => { status = s; return falso },
                  json: (b: unknown) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(b))
                    return falso
                  },
                  // O áudio da narração sai em bytes.
                  send: (b: Buffer | string) => { res.statusCode = status; res.end(b); return falso },
                  end: (b?: Buffer | string) => { res.statusCode = status; res.end(b); return falso },
                }
                await handler(
                  {
                    method: req.method, headers: req.headers, socket: req.socket, url: req.url,
                    query: Object.fromEntries(url.searchParams), body: corpo ? JSON.parse(corpo) : {},
                  } as never,
                  falso as never,
                )
              } catch (err) {
                console.error('[api/admin-data]', err)
                res.statusCode = 500
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Internal error' }))
              }
            })
          })

          // /api/proposta-pdf - a proposta em PDF. A resposta e um arquivo, entao o
          // `res` falso sabe mandar bytes (`send`), alem do JSON dos erros. Aqui
          // quem converte e o Chrome da maquina: o Chromium do pacote e de Linux.
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/proposta-pdf')) return next()

            const pedacos: Buffer[] = []
            req.on('data', (chunk: Buffer) => { pedacos.push(chunk) })
            req.on('end', async () => {
              try {
                process.env.APP_ENCRYPTION_KEY = process.env.APP_ENCRYPTION_KEY ?? env.APP_ENCRYPTION_KEY
                const { default: handler } = await import('./api/proposta-pdf')
                const corpo = Buffer.concat(pedacos).toString('utf8')
                let status = 200
                const falso = {
                  setHeader: (k: string, v: string) => { res.setHeader(k, v); return falso },
                  status: (s: number) => { status = s; return falso },
                  json: (b: unknown) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(b))
                    return falso
                  },
                  send: (b: Buffer) => { res.statusCode = status; res.end(b); return falso },
                }
                await handler(
                  { method: req.method, headers: req.headers, query: Object.fromEntries(url.searchParams), body: corpo ? JSON.parse(corpo) : {} } as never,
                  falso as never,
                )
              } catch (err) {
                console.error('[api/proposta-pdf]', err)
                if (!res.headersSent) {
                  res.statusCode = 500
                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify({ error: 'Internal error' }))
                } else {
                  res.end()
                }
              }
            })
          })

          // /api/proposta-ia - a proposta preenchida pela IA. Mesmo desenho do
          // atalho da analise de vaga, logo abaixo: responde em fluxo, entao o
          // `res` que vai para o handler e o de verdade.
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/proposta-ia')) return next()

            let body = ''
            req.on('data', (chunk: Buffer) => { body += chunk.toString() })
            req.on('end', async () => {
              try {
                process.env.APP_ENCRYPTION_KEY = process.env.APP_ENCRYPTION_KEY ?? env.APP_ENCRYPTION_KEY
                process.env.ANTHROPIC_API_KEY  = process.env.ANTHROPIC_API_KEY  ?? env.ANTHROPIC_API_KEY
                const { default: handler } = await import('./api/proposta-ia')
                let status = 200
                const falso = {
                  setHeader: (k: string, v: string) => { res.setHeader(k, v); return falso },
                  status: (s: number) => { status = s; return falso },
                  json: (b: unknown) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(b))
                    return falso
                  },
                  writeHead: (s: number, h: Record<string, string>) => { res.writeHead(s, h); return falso },
                  write: (c: string) => res.write(c),
                  end: () => res.end(),
                }
                await handler(
                  { method: req.method, headers: req.headers, query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : {} } as never,
                  falso as never,
                )
              } catch (err) {
                console.error('[api/proposta-ia]', err)
                if (!res.headersSent) {
                  res.statusCode = 500
                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify({ error: 'Internal error' }))
                } else {
                  res.end()
                }
              }
            })
          })

          // /api/analise-vaga - a analise de vaga do banco de talentos.
          //
          // Ao contrario dos outros atalhos daqui, este NAO monta um `res` de
          // mentira que junta tudo e responde no fim: o endpoint responde em
          // fluxo, e um `res` que acumula devolveria em dev justamente a espera
          // muda que ele existe para acabar. Entao o que vai para o handler e o
          // `res` de verdade, com `status`/`json` por cima para o caminho de
          // erro, que acontece antes do primeiro byte.
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/analise-vaga')) return next()

            let body = ''
            req.on('data', (chunk: Buffer) => { body += chunk.toString() })
            req.on('end', async () => {
              try {
                // O cofre de credenciais so abre com a chave-mestra, e e de la
                // que sai a chave da Anthropic.
                process.env.APP_ENCRYPTION_KEY = process.env.APP_ENCRYPTION_KEY ?? env.APP_ENCRYPTION_KEY
                process.env.ANTHROPIC_API_KEY  = process.env.ANTHROPIC_API_KEY  ?? env.ANTHROPIC_API_KEY
                const { default: handler } = await import('./api/analise-vaga')
                let status = 200
                const falso = {
                  setHeader: (k: string, v: string) => { res.setHeader(k, v); return falso },
                  status: (s: number) => { status = s; return falso },
                  json: (b: unknown) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(b))
                    return falso
                  },
                  writeHead: (s: number, h: Record<string, string>) => { res.writeHead(s, h); return falso },
                  write: (c: string) => res.write(c),
                  end: () => res.end(),
                }
                await handler(
                  { method: req.method, headers: req.headers, query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : {} } as never,
                  falso as never,
                )
              } catch (err) {
                console.error('[api/analise-vaga]', err)
                if (!res.headersSent) {
                  res.statusCode = 500
                  res.setHeader('Content-Type', 'application/json')
                  res.end(JSON.stringify({ error: 'Internal error' }))
                } else {
                  res.end()
                }
              }
            })
          })

          // /api/deps-consulta - integração DEPS (login + consulta Mix)
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = new URL(req.url ?? '/', `http://localhost`)
            if (!url.pathname.startsWith('/api/deps-consulta')) return next()
            if (req.method !== 'POST') {
              res.statusCode = 405; res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Method not allowed' })); return
            }
            let body = ''
            req.on('data', (chunk: Buffer) => { body += chunk.toString() })
            req.on('end', async () => {
              res.setHeader('Content-Type', 'application/json')
              try {
                if (env.DEPS_EMAIL)        process.env.DEPS_EMAIL        = env.DEPS_EMAIL
                if (env.DEPS_SENHA)        process.env.DEPS_SENHA        = env.DEPS_SENHA
                if (env.DEPS_PRODUTO_PJ)   process.env.DEPS_PRODUTO_PJ   = env.DEPS_PRODUTO_PJ
                if (env.DEPS_PRODUTO_PF)   process.env.DEPS_PRODUTO_PF   = env.DEPS_PRODUTO_PF
                if (env.TURSO_DATABASE_URL) process.env.TURSO_DATABASE_URL = env.TURSO_DATABASE_URL
                if (env.TURSO_AUTH_TOKEN)   process.env.TURSO_AUTH_TOKEN   = env.TURSO_AUTH_TOKEN
                const { default: handler } = await import('./api/deps-consulta')
                const fakeReq = { method: 'POST', headers: req.headers, body: body ? JSON.parse(body) : {} } as any
                let statusCode = 200; let responseBody = ''
                const fakeRes = {
                  setHeader: () => {},
                  status(code: number) { statusCode = code; return this },
                  json(obj: unknown) { responseBody = JSON.stringify(obj); return this },
                  end() {},
                } as any
                await handler(fakeReq, fakeRes)
                res.statusCode = statusCode
                res.end(responseBody)
              } catch (err) {
                console.error('[api/deps-consulta dev]', err)
                res.statusCode = 500
                res.end(JSON.stringify({ success: false, error: String(err) }))
              }
            })
          })

        },
      },
    ],
  }
})
