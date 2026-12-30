import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { compress } from "hono/compress";
import { readFile, readdir, mkdir, copyFile, stat, unlink } from "node:fs/promises";
import { dirname, extname, join, relative, resolve } from "node:path";
import { errosFrontRoutes, errosFront24h } from "./modules/erros-front.routes.ts";
import { env, isProd } from "./env.ts";
import { comTenant, ehCasa, fecharPools, sql, tenantAtual } from "./db.ts";
import { migrate, migratePlataforma } from "./migrate.ts";
import { consultoriaRoutes } from "./plataforma/consultoria.routes.ts";
import { plataformaAdminRoutes, plataformaPublicRoutes } from "./plataforma/plataforma.routes.ts";
import { consultoriaDoHost, consultoriasEmUso, exigeModulo, liberada, prefixoArquivos, provisionar } from "./plataforma/consultorias.service.ts";
import { toHttpError } from "./lib/http.ts";
import { requireAuth, sameOriginWrites } from "./lib/auth.ts";
import { startScheduler } from "./jobs/scheduler.ts";
import { authRoutes } from "./modules/auth.routes.ts";
import { especialistasRoutes } from "./modules/especialistas.routes.ts";
import { agendaIcalPublicRoutes } from "./modules/agenda-ical.routes.ts";
import { gravacoesPublicRoutes } from "./modules/app-place2u.routes.ts";
import { agendaRoutes, eventosRoutes, slotsRoutes } from "./modules/agenda.routes.ts";
import { clientesRoutes, contratosRoutes } from "./modules/clientes.routes.ts";
import { clienteRoutes, publicoRoutes } from "./modules/publico.routes.ts";
import { processoRoutes } from "./modules/processo.routes.ts";
import { iaRoutes } from "./modules/ia.routes.ts";
import { integracoesRoutes, webhooksPublicRoutes } from "./modules/integracoes.routes.ts";
import { aplicarCredenciais } from "./modules/integracoes.service.ts";
import { googleOAuthPublicRoutes, googleOAuthRoutes } from "./modules/google-oauth.routes.ts";
import { planosRoutes, posReuniaoRoutes, tarefasRoutes } from "./modules/pos-reuniao.routes.ts";
import { contratoPublicRoutes, contratoRoutes } from "./modules/contrato.routes.ts";
import { climaRoutes } from "./modules/clima.routes.ts";
import { seloRoutes } from "./modules/selo.routes.ts";
import { centralRoutes } from "./modules/central.routes.ts";
import { comunicacaoRoutes } from "./modules/comunicacao.routes.ts";
import { marketingRoutes } from "./modules/marketing.routes.ts";
import { hojeRoutes } from "./modules/hoje.routes.ts";
import { merovingioRoutes } from "./modules/merovingio.routes.ts";
import { desenvolvimentoRoutes } from "./modules/desenvolvimento.routes.ts";
import { tarefasMfitRoutes } from "./modules/tarefas-mfit.routes.ts";
import { garantirTreinosPadrao, tarefaParaTreinoRoutes, treinosRoutes } from "./modules/treinos.routes.ts";
import { carteiraRoutes, diagnosticoEventoRoutes, diagnosticosContratoRoutes, fichaClientesRoutes } from "./modules/ficha.routes.ts";
import { dinamicaRoutes } from "./modules/dinamica.routes.ts";
import { entregaRoutes } from "./modules/entrega.routes.ts";
import { planoVivoRoutes } from "./modules/plano-vivo.routes.ts";
import { paginaProposta, propostasRoutes } from "./modules/propostas-link.routes.ts";
import { reunioesRoutes } from "./modules/reunioes.routes.ts";
import { distribuicaoRoutes } from "./modules/distribuicao.routes.ts";
import { termosPublicoRoutes, termosRoutes } from "./modules/termos.routes.ts";
import { whatsappRoutes } from "./modules/whatsapp.routes.ts";
import { placepayRoutes, placepayPublicRoutes } from "./modules/placepay.routes.ts";
import { integracaoRoutes } from "./modules/integracao.routes.ts";
import { minhaPjRoutes, prestadoresPjRoutes, prestadoresPjPublicRoutes } from "./modules/prestadores-pj.routes.ts";
import { acessoPJ, podeVer as podeVerPJ } from "./modules/prestadores-pj.service.ts";
import { cadastroEquipePublicRoutes, cadastroEquipeRoutes } from "./modules/cadastro-equipe.routes.ts";
import { dnaRoutes } from "./modules/dna.routes.ts";
import { renovacaoRoutes } from "./modules/renovacao.routes.ts";
import { saudeRoutes } from "./modules/saude.routes.ts";
import { comportamentoRoutes } from "./modules/comportamento.routes.ts";
import { decisoesRoutes } from "./modules/decisoes.routes.ts";
import { fluxosRoutes } from "./modules/fluxos.routes.ts";
import { crmReunioesRoutes, crmWebhookRoutes } from "./modules/crm-reunioes.routes.ts";
import { trilhaAulasRoutes } from "./modules/trilha-aulas.routes.ts";
import { experienciaRoutes } from "./modules/experiencia.routes.ts";
import { onboardingRoutes } from "./modules/onboarding.routes.ts";
import { primeirosPassosRoutes } from "./modules/primeiros-passos.routes.ts";
import { guiasRoutes } from "./modules/guias.routes.ts";
import { permissoesRoutes, verComoRoutes } from "./modules/permissoes.routes.ts";
import { planoClienteRoutes } from "./modules/plano-cliente.routes.ts";
import { cursosRoutes } from "./modules/cursos.routes.ts";
import { aprenderRoutes } from "./modules/aprender.routes.ts";
import { jogoRoutes } from "./modules/jogo.routes.ts";
import { certificadoPublicRoutes, escolaRoutes, jornadaRoutes } from "./modules/jornada.routes.ts";
import { conteudoRoutes } from "./modules/conteudo.routes.ts";
import { canaisRoutes } from "./modules/canais.routes.ts";
import { duvidasRoutes } from "./modules/duvidas.routes.ts";
import { atendimentoRoutes } from "./modules/atendimento.routes.ts";
import { exigeMensagens, mensagensLigadas, TELAS_MENSAGENS } from "./lib/mensagens.ts";
import { religarWhatsApp } from "./modules/whatsapp.service.ts";
import { salaPublicRoutes } from "./modules/sala.routes.ts";
import { rituaisRoutes } from "./modules/rituais.routes.ts";
import { automacoesRoutes, conversasRoutes } from "./modules/automacoes.routes.ts";
import { garantirPadrao } from "./modules/automacao.service.ts";
import { ligarSinalizacao, salasAtivas } from "./modules/sala-sinal.ts";
import type { Server as HttpServer } from "node:http";
import { presencaPublicRoutes, presencaRoutes } from "./modules/presenca.routes.ts";
import { avisosInternosRoutes } from "./modules/avisos-internos.routes.ts";
import { financasRoutes, proxyFinanceiro, conferirSenhaInterno, focusInterno, recebiveisInterno, lerBoletoImagemInterno, lerLancamentoInterno } from "./modules/financas.routes.ts";
import { datasImportantesRoutes, minhasDatasRoutes } from "./modules/datas-importantes.routes.ts";
import { alunoRoutes, paginaCurso, paginaVitrine, portalCursosRoutes } from "./modules/portal-cursos.routes.ts";
import { rateLimit } from "./lib/ratelimit.ts";

export const app = new Hono();

// white label: a consultoria vem do host (minha.DOMINIO → schema t_minha; qualquer outro host → Place2u, schema public).
// Tudo dali para a frente (sql, arquivos, URLs) roda no contexto dela.
app.use("*", async (c, next) => {
  const t = await consultoriaDoHost(c.req.header("x-forwarded-host") ?? c.req.header("host"));
  if (!t) return c.req.path.startsWith("/api/") ? c.json({ error: "Consultoria não encontrada. Confira o endereço." }, 404) : c.text("Consultoria não encontrada. Confira o endereço.", 404);
  // suspensa/aguardando sem teste: só o status da própria consultoria responde (o front mostra "regularize a assinatura")
  if (!liberada(t) && c.req.path.startsWith("/api/") && c.req.path !== "/api/consultoria" && c.req.path !== "/api/health" && !c.req.path.startsWith("/api/plataforma/"))
    return c.json({ error: "A assinatura desta consultoria está pendente. Regularize para voltar a usar.", code: "assinatura_pendente" }, 402);
  return comTenant(t, () => next());
});
// Minhas finanças: o site do Financeiro em /financas (proxy; ele manda os próprios cabeçalhos de segurança e compressão)
app.all("/financas", proxyFinanceiro);
app.all("/financas/*", proxyFinanceiro);
// só o domínio sai para fora (nunca o endereço com token). "no-referrer" faz o YouTube recusar os vídeos das aulas: erro 153
app.use("*", secureHeaders({ crossOriginResourcePolicy: "same-site", contentSecurityPolicy: undefined, referrerPolicy: "strict-origin-when-cross-origin" }));
app.use("*", compress());
if (!isProd) app.use("/api/*", logger());

app.onError((e, c) => {
  const { status, message, code } = toHttpError(e);
  if (status >= 500) console.error(e);
  return c.json(code ? { error: message, code } : { error: message }, status as 400);
});

/** a consultoria deste endereço: nome, status e o que o plano libera (a tela de login e o menu usam) */
app.get("/api/consultoria", async (c) => { const t = tenantAtual(); const [e] = liberada(t) ? await sql<{ valor: { nome?: string; logo_url?: string | null; cor?: string } }[]>`SELECT valor FROM config WHERE chave = 'escola'` : []; const [a] = liberada(t) ? await sql<{ valor: { nome?: string } }[]>`SELECT valor FROM config WHERE chave = 'assistente'` : []; return c.json({ assistente: a?.valor?.nome || (ehCasa() ? "Merovíngio" : "Assistente"), marca: { nome: e?.valor?.nome ?? t.nome, logo_url: e?.valor?.logo_url ?? null, cor: e?.valor?.cor ?? null }, slug: t.slug, nome: t.nome, status: t.status, casa: ehCasa(), segmento: t.segmento, plano: t.plano, modulos: t.modulos, usos: t.usos, limites: t.limites, liberada: liberada(t) }); });
app.get("/api/health", async (c) => {
  await sql`SELECT 1`;
  // salas_ao_vivo: não publicar versão nova com reunião acontecendo (o restart derruba a sinalização)
  return c.json({ ok: true, salas_ao_vivo: salasAtivas().filter((s) => s.pessoas > 0).length, erros_tela_24h: await errosFront24h() });
});

// ── API do painel (login obrigatório)
const panel = new Hono();
panel.use("*", requireAuth, sameOriginWrites);
// white label: o que o plano da consultoria não libera responde 403 "disponível no plano X" (a Place2u tem tudo)
for (const [rota, m] of [["/whatsapp/*", "whatsapp"], ["/automacoes/*", "whatsapp"], ["/conversas/*", "whatsapp"], ["/atendimento/*", "whatsapp"], ["/ia/*", "ia"], ["/dna/*", "ia"], ["/conteudo/*", "ia"],
  ["/eventos/:id/copiloto", "ia"], ["/eventos/:id/plano", "ia"], ["/clientes/:id/funcionarios", "funcionarios"], ["/clientes/:id/funcionarios/*", "funcionarios"],
  ["/clientes/:id/videos", "funcionarios"], ["/jornada/contrato/:id/consumo", "funcionarios"], ["/contratos/:id/assinatura", "assinatura"], ["/contratos/:id/assinatura/*", "assinatura"],
  ["/consultoria/dominio", "dominio"], ["/aprender/atribuicoes", "trilhas"], ["/aprender/atribuicoes/*", "trilhas"], ["/consultoria/dominio/*", "dominio"], ["/eventos/:id/fechamento", "fechamento"], ["/eventos/:id/crm", "fechamento"], ["/eventos/:id/crm/*", "fechamento"], ["/duvidas/*", "duvidas"]] as const) panel.use(rota, exigeModulo(m));
// módulo Mensagens desligado: ninguém usa, nem a diretoria (a conexão do número em /whatsapp continua aberta para ela)
for (const rota of ["/automacoes/*", "/conversas/*", "/atendimento/*", "/canais/*"]) panel.use(rota, exigeMensagens);
panel.route("/especialistas", especialistasRoutes);
panel.route("/agenda", agendaRoutes);
panel.route("/eventos", posReuniaoRoutes); // /eventos/:id/pos, /gravacao, /plano
panel.route("/eventos", eventosRoutes);
panel.route("/planos", planosRoutes);
panel.route("/tarefas", tarefasRoutes);
panel.route("/dinamica", dinamicaRoutes);
panel.route("/entrega", entregaRoutes);
panel.route("/propostas", propostasRoutes); // link da proposta para o cliente (da reunião ou avulso)
panel.route("/reunioes", reunioesRoutes); // reuniões realizadas: ficha do negócio (perguntas do CRM), anotações, resultado
panel.route("/plano-vivo", planoVivoRoutes); // plano construído ao vivo na sala + sugestões da IA // central de entrega: prestadores, buracos na agenda e clientes (consumo × estímulo)
panel.route("/distribuicao", distribuicaoRoutes);
panel.route("/avisos-internos", avisosInternosRoutes); // sininho de avisos da pessoa
panel.route("/presenca", presencaRoutes); // diretoria: quem está online, tempo por tela, acessos com região
panel.route("/termos", termosRoutes); // termos de uso com aceite obrigatório (versões, aceites) // quem atende a consultoria (cadência por nível)
panel.route("/whatsapp", whatsappRoutes);
panel.route("/rituais", rituaisRoutes);
panel.route("/automacoes", automacoesRoutes);
panel.route("/conversas", conversasRoutes);
panel.route("/slots", slotsRoutes);
panel.route("/clientes", clientesRoutes);
panel.route("/contratos", contratosRoutes);
panel.route("/contratos", planoClienteRoutes); // plano do cliente: ler o combinado, salvar as linhas e o histórico
// MFIT: ficha do cliente, diagnóstico por canal e carteira do consultor
panel.route("/clientes", fichaClientesRoutes);
panel.route("/contratos", diagnosticosContratoRoutes);
panel.route("/contratos", contratoRoutes); // assinatura eletrônica e modelo do contrato
panel.route("/hoje", hojeRoutes);
panel.route("/marketing", marketingRoutes); // menu Marketing: tarefas com dependência, projetos, eventos, plano, processos (só Marketing e diretoria)
panel.route("/selo", seloRoutes);
panel.route("/central", centralRoutes); // central de atendimento: grupos e conversas, agenda pela conversa, contexto do cliente // casos S.E.L.O.: o atendimento abre, o consultor resolve a causa, o head vê todos
panel.route("/comunicacoes", comunicacaoRoutes); // Enviar para o cliente: prévia, envio, histórico e o que foi feito e não comunicado
panel.route("/clima", climaRoutes);
panel.route("/desenvolvimento", desenvolvimentoRoutes); // Gestão › Desenvolvimento: o painel do supervisor (pessoas, competências, 1:1, feedback)
panel.route("/merovingio", merovingioRoutes); // o assistente: leitura de cada contrato + padrões da carteira (só leitura) // pendências do dia
panel.route("/tarefas", tarefasMfitRoutes); // checklist e passo a passo em mídia (MFIT)
panel.route("/tarefas", tarefaParaTreinoRoutes);
panel.route("/treinos", treinosRoutes); // biblioteca de treinos
panel.route("/cursos", cursosRoutes); // aulas e cursos (módulos de treinos)
panel.route("/jogo", jogoRoutes); // o cliente como personagem: trilha, progresso da carteira e do time
panel.route("/jornada", jornadaRoutes); // jornada do cliente (o consultor monta o caminho) e certificado
panel.route("/escola", escolaRoutes); // escola: capa, logo, cor e modelo do certificado
panel.route("/aprender", aprenderRoutes);
panel.route("/plataforma-admin", plataformaAdminRoutes); // white label: vendas, planos e consultorias (só admins da Place2u)
panel.route("/consultoria", consultoriaRoutes); // white label: marca e primeiro acesso da consultoria // modo aluno da equipe (novatos): aulas com vídeo medido
panel.route("/atendimento", atendimentoRoutes); // fila de atendimento: dono e prazo para cada mensagem de cliente (PR-04)
panel.route("/canais", canaisRoutes); // conversa da equipe: uma por cliente + assuntos, com pedidos de dono e prazo
panel.route("/duvidas", duvidasRoutes); // dúvidas frequentes dos grupos do WhatsApp
panel.route("/conteudo", conteudoRoutes); // transcrever vídeo e gerar passo a passo
panel.route("/eventos", diagnosticoEventoRoutes);
panel.route("/especialistas", carteiraRoutes);
panel.route("/cliente", clienteRoutes); // área do cliente logado (papel cliente): só o próprio contrato
panel.route("/contratos", processoRoutes); // processo de treinamento por fase e deveres de casa
panel.route("/ia", iaRoutes);
panel.route("/comportamento", comportamentoRoutes); // leitura de comportamento do cliente (só cliente, nunca parceiro)
panel.route("/saude/renovacoes", renovacaoRoutes); // antes de /saude: lá o segundo pedaço é o cliente
panel.route("/saude", saudeRoutes); // Acompanhamento › Clientes: cor, quadro e situação marcada pela equipe
panel.route("/decisoes", decisoesRoutes); // Central de Decisões: registra e recomenda, nunca executa
panel.route("/fluxos", fluxosRoutes); // páginas animadas para apresentar (diretoria e heads)
panel.route("/dna", dnaRoutes);
panel.route("/crm-reunioes", crmReunioesRoutes); // reuniões de venda com o CRM: o que chegou e o que saiu
panel.route("/trilha-aulas", trilhaAulasRoutes); // aulas pelo perfil do cliente: marcas da IA/equipe e ajustes do consultor
panel.route("/experiencia", experienciaRoutes); // experiência do cliente: uso do painel, dificuldade, "Foi fácil?" e plano de melhorias // DNA Estratégico: os critérios que todas as IAs consultam
panel.route("/integracoes", integracoesRoutes); // painel de integrações (admin)
panel.route("/placepay", placepayRoutes); // PlacePay: vender na reunião, cobranças, config e banco de imagens
panel.route("/prestadores-pj", prestadoresPjRoutes); // Prestadores PJ: cadastro, sugestão de nota, NFS-e (XML ou gateway), aprovação e pagamento
panel.route("/onboarding", onboardingRoutes); // a entrada do cliente: passos editáveis e apresentação da equipe
panel.route("/primeiros-passos", primeirosPassosRoutes); // passo a passo de quem está começando
panel.route("/guias", guiasRoutes); // guia de cada tela: o que a pessoa já viu
panel.route("/permissoes/cadastro", cadastroEquipeRoutes); // link único de cadastro da equipe e aprovação dos pedidos
panel.route("/permissoes", permissoesRoutes); // Configurações › Permissões: usuários por perfil e logins que faltam
panel.route("/ver-como", verComoRoutes); // diretoria vendo o painel como outra pessoa (só leitura)
panel.route("/financas", financasRoutes); // Minhas finanças: entrar no Financeiro (pessoal + CNPJ, privado)
panel.route("/minha-pj", minhaPjRoutes); // a área do próprio prestador logado (mesmo portal do link)
panel.route("/google", googleOAuthRoutes); // conectar a própria agenda Google (OAuth por pessoa) // Configurações › IA: chave da Anthropic (copiloto ao vivo e plano por IA)
panel.route("/minhas-datas", minhasDatasRoutes); // datas pessoais (médico, filhos, viagem): cada um cria as suas
panel.route("/portal-cursos", portalCursosRoutes); // portal de cursos: leads, vendas e páginas (só diretoria e heads)
panel.route("/datas-importantes", datasImportantesRoutes); // Calendário de datas importantes (Black Friday, Dia das Mães, Amazon SPN…)

app.route("/api/plataforma", plataformaPublicRoutes); // white label: planos, cadastro, checkout e webhook da VallePay
app.route("/api/auth", authRoutes);
app.route("/api/aluno", alunoRoutes); // portal de cursos: o aluno (login próprio, fora do painel)
app.post("/api/financas-interno/recebiveis", rateLimit("fin-recebiveis", 300, 10 * 60_000), recebiveisInterno); // Financeiro → aqui: o que a empresa deve ao prestador
app.post("/api/financas-interno/ler-boleto-imagem", rateLimit("fin-boleto-img", 60, 10 * 60_000), lerBoletoImagemInterno); // Financeiro → aqui: foto do boleto (IA barata)
app.post("/api/financas-interno/ler-lancamento", rateLimit("fin-lancamento", 200, 10 * 60_000), lerLancamentoInterno); // Financeiro → aqui: mensagem do grupo de contas (IA barata)
app.post("/api/financas-interno/focus", rateLimit("fin-focus", 120, 10 * 60_000), focusInterno); // Financeiro → aqui: token da Focus NFe (Integrações)
app.post("/api/financas-interno/conferir-senha", rateLimit("fin-conferir-senha", 60, 10 * 60_000), conferirSenhaInterno); // Financeiro → aqui: "mesma senha"
app.route("/api/public", presencaPublicRoutes); // ping de presença das abas abertas
app.route("/api/public", errosFrontRoutes); // o navegador avisa quando uma tela quebra
app.route("/api/public", publicoRoutes); // link do cliente: sem login, sem CSRF (JSON simples por token)
app.route("/api/public", salaPublicRoutes);
app.route("/api/public/termos", termosPublicoRoutes); // texto completo de uma versão publicada dos termos // PlaceMeet: entrar na sala pelo link
app.route("/api/public/gravacoes", gravacoesPublicRoutes); // APP Place2u: baixa o áudio (link assinado) e confirma o arquivo no Drive
app.route("/api/public/webhooks", webhooksPublicRoutes); // Meta (Facebook/Instagram/WhatsApp Cloud), Calendly, Cal.com
app.route("/api/public/integracao", integracaoRoutes); // API do CRM/n8n (x-api-key): gerar link de cobrança e devolver o contrato
app.route("/api/public/crm", crmWebhookRoutes); // CRM → reuniões comerciais (webhook assinado)
app.route("/api/public", placepayPublicRoutes); // PlacePay: checkout pelo token, cartão e webhook do Mercado Pago
app.route("/api/public", cadastroEquipePublicRoutes); // /cadastro/<código>: a equipe cria o próprio acesso (com aprovação)
app.route("/api/public", prestadoresPjPublicRoutes); // Prestadores PJ: portal do prestador pelo link e autocadastro
app.route("/api/public", contratoPublicRoutes); // assinar e verificar o contrato
app.route("/api/public", certificadoPublicRoutes); // verificar o certificado da consultoria
app.route("/api/public/google", googleOAuthPublicRoutes); // callback do OAuth da agenda
app.route("/api/public", agendaIcalPublicRoutes); // link iCal (secreto) da agenda individual de cada profissional
app.get("/api/me", requireAuth, async (c) => { const v = c.get("viewer"), mensagens = await mensagensLigadas(); return c.json({ id: v.userId, email: v.email, nome: v.nome, papel: v.papel, especialistaId: v.especialistaId, clienteId: v.clienteId, isAdmin: v.isAdmin, setores: v.setores, coordena: v.coordena, cargo: v.cargo, lider: v.lider, agendaDeTodos: v.agendaDeTodos, tipo: v.tipo, telas: mensagens ? v.telas : { ...v.telas, ...Object.fromEntries(TELAS_MENSAGENS.map((t) => [t, "nao"])) }, mensagens, modulos: tenantAtual().modulos, usos: tenantAtual().usos, pj: await acessoPJ(v).catch(() => ({ gerir: false, ver: false, prestador: false })), verComo: v.verComo ?? null }); });
app.route("/api", panel);
app.get("/aulas", paginaVitrine); // portal de cursos: divulgação e cadastro
app.get("/aulas/:slug", paginaCurso);
app.get("/proposta/:token", paginaProposta); // página pública da proposta (link mandado ao cliente)

// arquivos enviados: a mesma URL (/files/...) para todas as consultorias; o disco é UPLOAD_DIR (Place2u) ou UPLOAD_DIR/t/<slug>
const arquivos = serveStatic({ root: relative(process.cwd(), env.UPLOAD_DIR) || ".", rewriteRequestPath: (p) => p.replace(/^\/files/, prefixoArquivos()) });
// o serveStatic não conhece estes tipos (sairiam como octet-stream): áudio e planilha/documento dos blocos
const MIME_EXTRA: Record<string, string> = { ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
for (const pasta of ["treinos", "escola", "cursos", "tarefas", "placepay", "equipe"]) app.use(`/files/${pasta}/*`, async (c, next) => { await next(); const t = MIME_EXTRA[extname(c.req.path).toLowerCase()]; if (t && c.res.status < 300) c.res.headers.set("Content-Type", t); }, arquivos); // abrem sem login (nome aleatório)
app.use("/files/onboarding/*", requireAuth, async (c, next) => { if (c.get("viewer").papel === "cliente") return c.json({ error: "Sem permissão." }, 403); await next(); }, arquivos); // fotos e planilha que o cliente enviou: só a equipe
app.use("/files/gravacoes/*", requireAuth, arquivos); // gravações: só quem está logado
app.use("/files/pj-notas/*", requireAuth, async (c, next) => { if (!(await podeVerPJ(c.get("viewer")))) return c.json({ error: "Sem permissão." }, 403); await next(); }, arquivos); // XML/PDF das notas dos prestadores: só a gestão

// ── Front (produção): arquivos estáticos + fallback do SPA
if (env.WEB_DIST) {
  const root = relative(process.cwd(), env.WEB_DIST) || ".";
  const imutavel = (_p: string, c: Context) => { c.header("Cache-Control", "public, max-age=31536000, immutable"); };
  // Arquivo das versões anteriores (volume persistente): quem ficou com a aba aberta durante uma
  // atualização ainda pede os pedaços antigos do site — sem isso a tela abria em branco.
  const antigos = join(dirname(resolve(env.UPLOAD_DIR)), "assets-antigos");
  await guardarAssets(join(env.WEB_DIST, "assets"), antigos).catch((e) => console.error("[assets] não arquivou:", (e as Error).message));
  app.use("/assets/*", serveStatic({ root, onFound: imutavel }));
  app.use("/assets/*", serveStatic({ root: relative(process.cwd(), antigos) || ".", rewriteRequestPath: (p) => p.replace(/^\/assets/, ""), onFound: imutavel }));
  // pedaço do site que não existe: 404 de verdade e sem cache (antes voltava a página HTML com 200 e a
  // Cloudflare guardava por 4 h — o navegador tentava rodar HTML como script e a tela ficava branca)
  app.get("/assets/*", (c) => { c.header("Cache-Control", "no-store"); return c.text("Arquivo não encontrado.", 404); });
  const semCache = (c: Context) => { c.header("Cache-Control", "no-cache, no-store, must-revalidate"); c.header("CDN-Cache-Control", "no-store"); };
  app.use("*", serveStatic({ root, onFound: (p, c) => { if (p.endsWith(".html")) semCache(c); } }));
  const index = await readFile(join(env.WEB_DIST, "index.html"), "utf8");
  app.get("*", (c) => {
    if (c.req.path.startsWith("/api/")) return c.json({ error: "Rota não encontrada." }, 404);
    if (/\.[a-z0-9]{2,5}$/i.test(c.req.path)) { c.header("Cache-Control", "no-store"); return c.text("Arquivo não encontrado.", 404); } // arquivo (.js, .png…) que não existe ≠ página
    semCache(c); // a página sempre nova: aponta para os pedaços da versão atual
    return c.html(index);
  });
}

app.notFound((c) => c.json({ error: "Rota não encontrada." }, 404));

if (process.env.VITEST !== "true") {
  await migratePlataforma(); // extensões num schema comum + tabelas da plataforma (consultorias, planos, eventos)
  await migrate(); // Place2u (schema public)
  await aplicarCredenciais().catch((e) => console.error("[integrações] credenciais do painel:", (e as Error).message)); // chaves salvas no painel valem por cima do ambiente
  await garantirPadrao(); // fluxos de automação padrão (editáveis em /automacoes)
  await garantirTreinosPadrao(); // biblioteca de treinos padrão da Place2u (editável em /treinos) — as outras consultorias nascem em branco
  for (const t of (await consultoriasEmUso()).slice(1)) await provisionar(t.slug).catch((e) => console.error(`[plataforma] ${t.slug}:`, (e as Error).message));
  const servidor = serve({ fetch: app.fetch, port: env.PORT, hostname: env.HOST ?? (isProd ? "0.0.0.0" : "127.0.0.1") }, (i) => console.log(`API Agenda Place2u em http://${i.address}:${i.port}`));
  ligarSinalizacao(servidor as unknown as HttpServer); // PlaceMeet nativo (WebRTC ponto a ponto) quando não há LiveKit
  if (env.JOBS_ENABLED === "true") { startScheduler(); religarWhatsApp(); }
  const stop = async () => { await fecharPools(); process.exit(0); };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
}

/** Copia os pedaços do site desta versão para o arquivo persistente e apaga os com mais de 60 dias. */
async function guardarAssets(origem: string, destino: string) {
  await mkdir(destino, { recursive: true });
  const atuais = new Set(await readdir(origem));
  for (const f of atuais) await copyFile(join(origem, f), join(destino, f)).catch(() => {});
  const limite = Date.now() - 60 * 86_400_000;
  for (const f of await readdir(destino)) {
    if (atuais.has(f)) continue;
    const st = await stat(join(destino, f)).catch(() => null);
    if (st && st.mtimeMs < limite) await unlink(join(destino, f)).catch(() => {});
  }
}
