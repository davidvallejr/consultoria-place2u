/**
 * RH e departamento pessoal — rotas, montadas em /api/prestadores-pj/rh: valem as mesmas permissões do módulo
 * (consulta: diretoria, head, administrativo e financeiro; alteração: quem gere).
 */
import { Hono } from "hono";
import { z } from "zod";
import { rh as RH } from "@place2u/domain";
import { AppError, body } from "../lib/http.ts";
import { assinaturasDoRH, configAssinatura, enviarDoRH } from "./assinaturas.service.ts";
import { abrirProcesso, ajustarItem, apagarAusencia, cancelarProcesso, criarAusencia, criarPessoa, csvLote, decidirAusencia, desligarPessoa, editarPessoa, gerarLote, lote, marcarItem, moverCandidato, mudarLote, novoCandidato, pacoteFolha, painelRH, rodadaRH } from "./rh.service.ts";

const opt = <T extends z.ZodTypeAny>(s: T) => s.nullable().optional();
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const centavos = z.number().int().min(0).max(100_000_00);
const uuid = "{[0-9a-f-]{36}}";
const pessoaSchema = z.object({
  nome: z.string().trim().min(2).max(120), vinculo: z.enum(["clt", "estagio"]), cargo: opt(z.string().trim().max(80)), cpf: opt(z.string().trim().max(20)), email: opt(z.string().trim().email().max(160)),
  telefone: opt(z.string().trim().max(30)), pix_chave: opt(z.string().trim().max(120)), inicio_em: opt(data), fim_em: opt(data), instituicao: opt(z.string().trim().max(160)), salario_centavos: opt(centavos),
  vt_diaria_centavos: opt(centavos), dias_presenciais_semana: opt(z.number().int().min(0).max(5)), va_diaria_centavos: opt(centavos), vr_centavos: opt(centavos), seguro: z.boolean().optional(),
  pasta_url: opt(z.string().trim().url().max(400)), observacoes: opt(z.string().trim().max(2000)),
});
const nome = (c: any) => c.get("viewer").nome as string;

export const rhRoutes = new Hono();
rhRoutes.get("/", async (c) => c.json({ ...(await painelRH()), tipos_processo: RH.TIPOS_PROCESSO, etapas: RH.ETAPAS_CANDIDATO,
  assinaturas: await assinaturasDoRH(), autentique: !!(await configAssinatura()) }));
/** roda agora o que a rodada automática faz (lotes do mês e avisos) */
rhRoutes.post("/rodar", async (c) => c.json(await rodadaRH(new Date(), { forcar: true })));

// ── pessoas (CLT e estágio)
rhRoutes.post("/pessoas", async (c) => c.json(await criarPessoa(await body(c, pessoaSchema.extend({ ja_admitido: z.boolean().optional() })), nome(c)), 201));
rhRoutes.patch(`/pessoas/:id${uuid}`, async (c) => c.json(await editarPessoa(c.req.param("id"), await body(c, pessoaSchema.partial().extend({ ativo: z.boolean().optional() })))));
rhRoutes.post(`/pessoas/:id${uuid}/desligar`, async (c) => c.json(await desligarPessoa(c.req.param("id"), (await body(c, z.object({ ultimo_dia: data }))).ultimo_dia, nome(c)), 201));

// ── ausências (férias, recesso, atestado, afastamento, falta); `pessoa` = "rh:<id>" ou "pj:<id>"
rhRoutes.post("/ausencias", async (c) => {
  const b = await body(c, z.object({ pessoa: z.string().regex(/^(rh|pj):[0-9a-f-]{36}$/), tipo: z.enum(["ferias", "recesso", "atestado", "afastamento", "falta"]), inicio: data, fim: data, observacao: opt(z.string().trim().max(500)), aprovar: z.boolean().optional() }));
  return c.json(await criarAusencia(b, nome(c)), 201);
});
rhRoutes.post(`/ausencias/:id${uuid}/decidir`, async (c) => c.json(await decidirAusencia(c.req.param("id"), (await body(c, z.object({ aprovar: z.boolean() }))).aprovar, nome(c))));
rhRoutes.delete(`/ausencias/:id${uuid}`, async (c) => c.json(await apagarAusencia(c.req.param("id"))));

// ── lotes do mês (transporte e alimentação)
rhRoutes.post("/lotes", async (c) => {
  const b = await body(c, z.object({ tipo: z.enum(["vt", "va"]), competencia: z.string().regex(/^\d{4}-\d{2}(-01)?$/) }));
  return c.json(await gerarLote(b.tipo, b.competencia.length === 7 ? `${b.competencia}-01` : b.competencia, nome(c)), 201);
});
rhRoutes.get(`/lotes/:id${uuid}`, async (c) => c.json(await lote(c.req.param("id"))));
rhRoutes.put(`/lotes/:id${uuid}/item`, async (c) => {
  const b = await body(c, z.object({ pessoa: z.string().regex(/^(rh|pj):[0-9a-f-]{36}$/), dias: z.number().int().min(0).max(31).optional(), credito_dias: z.number().int().min(0).max(31).optional() })
    .refine((x) => x.dias != null || x.credito_dias != null, "Informe os dias ou o crédito de dias."));
  return c.json(await ajustarItem(c.req.param("id"), b.pessoa, { dias: b.dias, credito_dias: b.credito_dias }));
});
rhRoutes.post(`/lotes/:id${uuid}/:acao{aprovar|reabrir|pagar}`, async (c) => c.json(await mudarLote(c.req.param("id"), c.req.param("acao") as "aprovar", nome(c))));
rhRoutes.get(`/lotes/:id${uuid}/planilha.csv`, async (c) => {
  const { nome: arquivo, csv } = await csvLote(c.req.param("id"));
  return c.body(`\uFEFF${csv}`, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${arquivo}"` });
});

/** o pacote do mês para a contabilidade (admissões, saídas, faltas, atestados, férias, descontos) */
rhRoutes.get("/folha/pacote", async (c) => c.json(await pacoteFolha(z.string().regex(/^\d{4}-\d{2}$/).parse(c.req.query("competencia")))));

// ── assinatura pela Autentique do PDF que veio pronto (contrato de trabalho, termo de estágio, aviso de férias)
rhRoutes.post(`/pessoas/:id${uuid}/assinaturas`, async (c) => {
  const form = await c.req.formData().catch(() => null), f = form?.get("arquivo");
  if (!(f instanceof File) || !f.size) throw new AppError(422, "Anexe o PDF do documento.");
  if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) throw new AppError(422, "O documento precisa estar em PDF.");
  if (f.size > 15 * 1024 * 1024) throw new AppError(422, "O PDF passa de 15 MB.");
  const b = z.object({ titulo: z.string().trim().min(3).max(120), outros: z.string().max(600).default("") }).parse({ titulo: form!.get("titulo"), outros: form!.get("outros") ?? "" });
  // outros signatários: um e-mail por linha ou separados por vírgula (ex.: o coordenador do curso, no termo de estágio)
  const outros = [...new Set(b.outros.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))].map((email) => ({ nome: email, email }));
  if (outros.length > 5) throw new AppError(422, "No máximo 5 outros signatários.");
  return c.json(await enviarDoRH(c.req.param("id"), { titulo: b.titulo, arquivo: { nome: f.name.slice(-80), tipo: "application/pdf", conteudo: Buffer.from(await f.arrayBuffer()) }, outros }, nome(c)), 201);
});

// ── processos com lista (admissão e desligamento abrem sozinhos; vaga se abre aqui)
rhRoutes.post("/processos", async (c) => {
  const b = await body(c, z.object({ cargo: z.string().trim().min(2).max(80), abertura: data.optional(), requisitos: opt(z.string().trim().max(2000)), modalidade: z.enum(["pj", "clt", "estagio"]).optional() }));
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  return c.json(await abrirProcesso({ tipo: "vaga", titulo: `Vaga — ${b.cargo}`, base: b.abertura ?? hoje, dados: { cargo: b.cargo, requisitos: b.requisitos ?? null, modalidade: b.modalidade ?? "pj" } }, nome(c)), 201);
});
rhRoutes.put(`/processos/:id${uuid}/item`, async (c) => {
  const b = await body(c, z.object({ k: z.string().regex(/^[a-z_]{2,30}$/), feito: z.boolean(), evidencia: opt(z.string().trim().max(500)) }));
  return c.json(await marcarItem(c.req.param("id"), b.k, b.feito, nome(c), b.evidencia));
});
rhRoutes.post(`/processos/:id${uuid}/cancelar`, async (c) => c.json(await cancelarProcesso(c.req.param("id"))));
rhRoutes.post(`/processos/:id${uuid}/candidatos`, async (c) => {
  const b = await body(c, z.object({ nome: z.string().trim().min(2).max(120), email: opt(z.string().trim().email().max(160)), telefone: opt(z.string().trim().max(30)), observacao: opt(z.string().trim().max(1000)) }));
  return c.json(await novoCandidato(c.req.param("id"), b), 201);
});
rhRoutes.patch(`/candidatos/:id${uuid}`, async (c) => {
  const b = await body(c, z.object({ etapa: z.enum(["triagem", "video", "entrevista", "teste", "aprovado", "reprovado", "desistiu"]), observacao: opt(z.string().trim().max(1000)) }));
  return c.json(await moverCandidato(c.req.param("id"), b.etapa, b.observacao));
});
