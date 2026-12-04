/**
 * Contrato de prestação de serviços de consultoria/assessoria de marketplace: montagem das cláusulas a partir dos dados do
 * contrato (cliente, consultor, período, cota de reuniões, entregáveis, valores) e toda a mecânica da assinatura eletrônica
 * (HTML, hash, trilha de auditoria encadeada, código de verificação, OTP pelo WhatsApp, fontes da assinatura).
 * Regras puras: nada de banco. Textos em português do Brasil. Portado do fork place2u-consultoria.
 */
export const CONTRATO_CONSULTORIA_VERSAO = "consultoria-2026.12";
export const AVISO_ADVOGADO = "Modelo para revisão do advogado.";

export interface ItemValor { descricao: string; valor: number }
export interface ClausulaPropria { titulo: string; texto: string; substitui?: string | null }
export interface DadosConsultoria {
  versao_modelo?: string;
  empresa: { nome: string; documento?: string | null; endereco?: string | null; cidade?: string | null };
  cliente: { nome: string; empresa?: string | null; documento?: string | null; telefone?: string | null; email?: string | null };
  consultor: { nome: string; codigo?: string | null; especialidade?: string | null };
  contrato: { codigo?: string | null; tipo: "consultoria" | "assessoria"; inicio: string; fim: string; reunioes_mes: number; duracao_min: number };
  entregaveis: string[];
  /** valor total do contrato e, se parcelado, as parcelas */
  valores: { total: number | null; parcelas: ItemValor[]; forma?: string | null };
  /** cláusulas próprias da empresa/do contrato; `substitui` troca uma padrão (ex.: "preco") */
  clausulas?: ClausulaPropria[];
  foro: string;
}

export interface Secao { id: string; titulo: string; texto: string }
export interface Contrato { titulo: string; versao_modelo: string; secoes: Secao[]; anexos: Secao[] }

// ─── Formatação ─────────────────────────────────────────────────────────
export const moeda = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v) || 0).replace(/ /g, " ");
export const dataBR = (iso: string) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const limpa = (s: unknown) => String(s ?? "").trim();
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const TIPO_TXT = { consultoria: "Consultoria", assessoria: "Assessoria" } as const;

// ─── Montagem das cláusulas ─────────────────────────────────────────────
export function montarContratoConsultoria(d: DadosConsultoria): Contrato {
  const s: Secao[] = [];
  const add = (id: string, titulo: string, linhas: (string | false | null | undefined)[]) => {
    const texto = linhas.filter((l): l is string => typeof l === "string" && l.trim() !== "").join("\n");
    if (texto) s.push({ id, titulo, texto });
  };
  const k = d.contrato, tipo = TIPO_TXT[k.tipo] ?? "Consultoria";
  const meses = Math.max(1, Math.round((Date.parse(`${k.fim}T00:00:00Z`) - Date.parse(`${k.inicio}T00:00:00Z`)) / (30 * 86_400_000)));

  add("partes", "Das partes", [
    `**CONTRATADA:** **${limpa(d.empresa.nome)}**${d.empresa.documento ? `, CNPJ ${limpa(d.empresa.documento)}` : ""}${d.empresa.endereco ? `, com sede em ${limpa(d.empresa.endereco)}${d.empresa.cidade ? `, ${limpa(d.empresa.cidade)}` : ""}` : ""}, representada pelo(a) consultor(a) **${limpa(d.consultor.nome)}**${d.consultor.especialidade ? ` (${limpa(d.consultor.especialidade)})` : ""}.`,
    `**CONTRATANTE:** ${limpa(d.cliente.nome)}${d.cliente.empresa ? `, pela empresa ${limpa(d.cliente.empresa)}` : ""}${d.cliente.documento ? `, documento ${limpa(d.cliente.documento)}` : ""}${d.cliente.telefone ? `, telefone ${limpa(d.cliente.telefone)}` : ""}${d.cliente.email ? `, e-mail ${limpa(d.cliente.email)}` : ""}.`,
    `As partes celebram este Contrato de Prestação de Serviços de ${tipo} em marketplaces, regido pelo Código Civil (arts. 593 a 609) e, no que couber, pelo Código de Defesa do Consumidor (Lei 8.078/90).`,
  ]);

  add("objeto", "Do objeto", [
    k.tipo === "assessoria"
      ? `A CONTRATADA prestará assessoria contínua à CONTRATANTE na operação dos seus canais de venda em marketplaces (Mercado Livre, Shopee, Amazon e similares): acompanhamento da conta, diagnóstico, plano de ação e orientação da equipe da CONTRATANTE.`
      : `A CONTRATADA prestará consultoria à CONTRATANTE para a operação dos seus canais de venda em marketplaces (Mercado Livre, Shopee, Amazon e similares): diagnóstico, plano de ação e orientação, em reuniões periódicas com o(a) consultor(a) designado(a).`,
    `O serviço não inclui a execução operacional dentro das contas da CONTRATANTE (cadastro de anúncios, atendimento, expedição), salvo o que estiver listado nos entregáveis abaixo.`,
    `A CONTRATADA não garante resultado de vendas, posição em buscas ou aprovação de anúncios pelas plataformas, que dependem de fatores fora do seu controle.`,
  ]);

  add("prazo", "Do prazo", [
    `O contrato vigora de **${dataBR(k.inicio)}** a **${dataBR(k.fim)}** (cerca de ${plural(meses, "mês", "meses")})${k.codigo ? `, código ${limpa(k.codigo)}` : ""}.`,
    `Não há renovação automática. A renovação depende de novo acordo por escrito entre as partes.`,
  ]);

  add("reunioes", "Das reuniões e dos entregáveis", [
    `A CONTRATANTE tem direito a **${plural(k.reunioes_mes, "reunião", "reuniões")} por mês** com o(a) consultor(a), de até ${k.duracao_min} minutos cada, por videoconferência (Google Meet), marcadas pelo link de agendamento da Place2u dentro dos horários disponíveis.`,
    `Reunião não marcada no mês não acumula para o mês seguinte. Reunião marcada pode ser remarcada ou cancelada com pelo menos 24 horas de antecedência; a falta sem aviso conta como reunião realizada.`,
    `As reuniões podem ser gravadas e transcritas para a geração do plano de ação; a gravação é de uso interno da CONTRATADA e fica disponível à CONTRATANTE pelo link dela.`,
    `Entregáveis previstos:`,
    ...(d.entregaveis.length ? d.entregaveis.map((e) => `- ${limpa(e)}`) : ["- Conforme o plano de ação aprovado após cada reunião."]),
    `Depois de cada reunião a CONTRATADA registra o plano de ação (decisões e próximos passos, com responsável e prazo), que a CONTRATANTE acompanha pelo link dela.`,
  ]);

  const v = d.valores;
  add("preco", "Do preço e do pagamento", [
    v.total != null ? `O valor total dos serviços é de **${moeda(v.total)}**${v.forma ? `, pago ${limpa(v.forma)}` : ""}.` : `O valor dos serviços é o combinado na proposta comercial aceita pela CONTRATANTE, que integra este contrato.`,
    ...(v.parcelas.length ? ["| Parcela | Valor |", "|---|---|", ...v.parcelas.map((p) => `| ${limpa(p.descricao)} | ${moeda(p.valor)} |`)] : []),
    `O atraso no pagamento autoriza a suspensão das reuniões e dos entregáveis até a regularização, sem prorrogação do prazo do contrato, além de multa de 2% e juros de 1% ao mês sobre o valor em atraso.`,
  ]);

  add("obrigacoes", "Das obrigações das partes", [
    `A CONTRATANTE fornece acesso às informações e, quando necessário, às contas e relatórios dos marketplaces (ou permissões de colaborador), responde às solicitações em prazo razoável e executa o que ficar a seu cargo no plano de ação.`,
    `A CONTRATADA presta o serviço com diligência e boa técnica, mantém o(a) consultor(a) designado(a) (podendo substituí-lo por profissional equivalente, com aviso) e registra as orientações dadas.`,
    `As decisões sobre preços, estoque, anúncios e investimentos são da CONTRATANTE; a CONTRATADA orienta, não decide nem responde pelos resultados dessas decisões.`,
  ]);

  add("confidencialidade", "Da confidencialidade", [
    `As partes mantêm sigilo sobre dados comerciais, financeiros, de clientes e de acesso trocados durante o contrato, por 2 anos após o seu término, exceto quando a informação for pública ou exigida por lei.`,
    `Acessos às contas da CONTRATANTE são usados exclusivamente para a prestação do serviço e devem ser revogados pela CONTRATANTE ao fim do contrato.`,
  ]);

  add("cancelamento", "Da rescisão", [
    `Qualquer das partes pode rescindir este contrato com aviso prévio de 30 dias, por escrito. Os serviços prestados até a rescisão são devidos; valores pagos adiantadamente referentes ao período não prestado são devolvidos proporcionalmente.`,
    `Até 7 dias corridos após a assinatura, e antes da primeira reunião, a CONTRATANTE pessoa física pode desistir com devolução integral (art. 49 do CDC).`,
    `O descumprimento de obrigação essencial, não corrigido em 10 dias após notificação, autoriza a rescisão imediata pela parte prejudicada, sem prejuízo das perdas e danos comprovados.`,
  ]);

  // cláusulas próprias: entram aqui; as que "substituem" uma padrão tomam o lugar dela
  for (const c of d.clausulas ?? []) {
    const titulo = limpa(c.titulo).replace(/^cl[áa]usula\s+\d+[ªa°º]?\s*[-–—:.]?\s*/i, "");
    const texto = String(c.texto ?? "").split(/\n+/).map((l) => limpa(l)).filter(Boolean).join("\n");
    if (!titulo || !texto) continue;
    const base = titulo === titulo.toUpperCase() ? titulo.toLowerCase() : titulo;
    const t = base.charAt(0).toUpperCase() + base.slice(1);
    const idx = c.substitui ? s.findIndex((x) => x.id === c.substitui) : -1;
    if (idx >= 0) s[idx] = { id: s[idx]!.id, titulo: t, texto }; else s.push({ id: `propria_${s.length}`, titulo: t, texto });
  }

  add("lgpd", "Da privacidade e dos dados pessoais (LGPD)", [
    `Os dados informados servem para executar este contrato, emitir cobranças, marcar reuniões e registrar o plano de ação. As gravações e transcrições das reuniões são guardadas pelo prazo do contrato mais 12 meses e depois apagadas, salvo pedido da CONTRATANTE.`,
    `Os registros da assinatura eletrônica são guardados por 5 anos. A CONTRATANTE pode pedir acesso, correção ou exclusão dos seus dados pelos canais da CONTRATADA.`,
  ]);

  add("assinatura", "Da assinatura eletrônica", [
    "As partes reconhecem a validade da assinatura eletrônica deste contrato, nos termos do art. 10, § 2º, da MP 2.200-2/2001 e da Lei 14.063/2020, admitindo como prova de autoria e integridade: o WhatsApp verificado do signatário, a imagem da assinatura, a data e hora, o endereço IP, o navegador e o código de integridade (SHA-256) do documento.",
    "O documento assinado recebe o selo digital da CONTRATADA (certificado digital) e pode ser conferido a qualquer momento pelo código de verificação impresso no certificado de assinaturas. Qualquer alteração posterior invalida o selo.",
  ]);

  add("foro", "Do foro", [
    `Fica eleito o foro da comarca de ${limpa(d.foro) || limpa(d.empresa.cidade) || "São Paulo/SP"}, ressalvado à CONTRATANTE consumidora o direito de propor ação no foro do seu domicílio.`,
  ]);

  const secoes = s.map((x, i) => ({ ...x, titulo: `Cláusula ${i + 1}ª — ${x.titulo}` }));
  return { titulo: `Contrato de Prestação de Serviços de ${tipo}`, versao_modelo: d.versao_modelo ?? CONTRATO_CONSULTORIA_VERSAO, secoes, anexos: [] };
}

/** Linhas do quadro "resumo" mostrado na tela de assinatura. */
export function resumoContrato(d: DadosConsultoria): string[] {
  return [
    `${TIPO_TXT[d.contrato.tipo]} de ${dataBR(d.contrato.inicio)} a ${dataBR(d.contrato.fim)} com ${limpa(d.consultor.nome)}.`,
    `${plural(d.contrato.reunioes_mes, "reunião", "reuniões")} por mês, de até ${d.contrato.duracao_min} min, marcadas pelo seu link.`,
    d.valores.total != null ? `Valor total: ${moeda(d.valores.total)}.` : "Valor conforme a proposta aceita.",
    "Rescisão com aviso de 30 dias; desistência em 7 dias após a assinatura (pessoa física) com devolução integral.",
  ];
}
export const ARREPENDIMENTO_CONTRATO_DIAS = 7;
/** Fim do prazo de arrependimento (art. 49 do CDC): assinatura + 7 dias, nunca depois do início do contrato. */
export function fimArrependimento(assinadoEm: string | Date, o: { inicio?: string | null } = {}): string | null {
  const assin = new Date(assinadoEm);
  const fim = new Date(assin.getTime() + ARREPENDIMENTO_CONTRATO_DIAS * 86_400_000).toISOString();
  if (!o.inicio) return fim;
  const diaAssin = assin.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  if (o.inicio <= diaAssin) return null;
  const inicio = new Date(`${o.inicio}T09:00:00-03:00`).toISOString();
  return inicio < fim ? inicio : fim;
}

// ─── Helpers que vieram de autorizacao.ts / aprovacoes.ts (apagados com a hospedagem) ───
const ALFA_COD = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I
/** Código determinístico a partir de uma semente (id do contrato): "P2-XXXXXX". */
export function codigoCurto(semente: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const ch of String(semente)) {
    h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0;
    h2 = Math.imul(h2 ^ ch.charCodeAt(0), 2246822519) >>> 0;
  }
  let n = (BigInt(h1) << 32n) | BigInt(h2);
  let out = "";
  for (let i = 0; i < 6; i++) { out += ALFA_COD[Number(n % 32n)]; n /= 32n; }
  return `P2-${out}`;
}
/** Telefone brasileiro com DDD → 55DDDNNNNNNNN(N). Nulo se inválido. */
export function normalizarFoneBR(s: string | null | undefined): string | null {
  let d = String(s ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length !== 10 && d.length !== 11) return null;
  if (!/^[1-9][1-9]/.test(d)) return null;
  if (d.length === 11 && d[2] !== "9") return null;
  return `55${d}`;
}
export const linkWhatsapp = (numero: string, texto: string) => `https://wa.me/${String(numero).replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`;
/** Texto que o cliente manda (wa.me) para confirmar a assinatura. */
export const textoAssinarWhatsapp = (codigo: string) => `ASSINAR ${codigo}`;
/** "ACEITO" (ou "li e aceito"): assinatura do contrato pela resposta no WhatsApp. */
export function lerAceito(texto: string | null | undefined): boolean {
  const t = String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return /^(sim[\s,.!]*)?(eu\s+)?(li e\s+)?aceito\b[\s\S]{0,60}$/.test(t) && !/\bnao\b/.test(t);
}
/** "ASSINAR P2-XXXXXX" → o código do contrato. */
export function lerAssinar(texto: string | null | undefined): string | null {
  const m = String(texto ?? "").toUpperCase().match(/\bASSINAR\b[^A-Z0-9]{0,6}P2[-\s]?([A-HJ-NP-Z2-9]{6})\b/);
  return m ? `P2-${m[1]}` : null;
}
/** CONFIRMO / sim / aceito — e não "não confirmo". Devolve os dígitos que vieram junto (desafio do CPF). */
export function lerConfirmo(texto: string | null | undefined): { ok: boolean; digitos: string } {
  const t = String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const ok = /^(confirmo|sim|confirmado|isso|sou eu|e eu|aceito|li e aceito|concordo|assino|confirmo que sou)\b/.test(t) && !/\bnao\b/.test(t);
  return { ok, digitos: t.replace(/\D/g, "") };
}
/** Documento mascarado para a frase de confirmação: CPF 529.•••.•••-25; outros, só os 3 últimos. */
export function docParaConfirmar(doc: string | null | undefined): string | null {
  const d = String(doc ?? "").replace(/\D/g, "");
  if (d.length === 11) return `CPF ${d.slice(0, 3)}.•••.•••-${d.slice(9)}`;
  if (d.length >= 5) return `documento final ${d.slice(-3)}`;
  return null;
}

export function contratoMarkdown(c: Contrato): string {
  return [`# ${c.titulo}`, `_${AVISO_ADVOGADO} Versão do modelo: ${c.versao_modelo}._`,
    ...c.secoes.map((x) => `## ${x.titulo}\n${x.texto}`), ...c.anexos.map((x) => `## ${x.titulo}\n${x.texto}`)].join("\n\n");
}

const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** **negrito** e _itálico_ (depois de escapar). */
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|\s)_(.+?)_(?=\s|$|[.,;:])/g, "$1<em>$2</em>");

/** Texto de uma seção (parágrafos, listas "- " e tabelas "| a | b |") → HTML seguro. */
export function secaoHtml(texto: string): string {
  const out: string[] = [];
  let lista = false, tabela: string[][] | null = null;
  const fecha = () => {
    if (lista) { out.push("</ul>"); lista = false; }
    if (tabela) {
      const [cab, ...linhas] = tabela;
      out.push(`<table><thead><tr>${cab.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      tabela = null;
    }
  };
  for (const raw of texto.split("\n")) {
    const l = raw.trim();
    if (l.startsWith("|")) {
      if (lista) { out.push("</ul>"); lista = false; }
      const cels = l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (cels.every((c) => /^-+$/.test(c))) continue;
      (tabela ??= []).push(cels);
      continue;
    }
    if (tabela) fecha();
    const item = l.match(/^-\s+(.*)/);
    if (item) { if (!lista) { out.push("<ul>"); lista = true; } out.push(`<li>${inline(item[1])}</li>`); continue; }
    if (lista) fecha();
    if (l) out.push(`<p>${inline(l)}</p>`);
  }
  fecha();
  return out.join("");
}

/** Corpo HTML do contrato (sem assinaturas): o mesmo que o hóspede lê e o que vira o PDF canônico. */
export function contratoCorpoHtml(c: Contrato, meta: { codigo: string; versao: number }): string {
  return `<header class="ct-cab"><h1>${esc(c.titulo)}</h1><p class="ct-meta">Contrato ${esc(meta.codigo)} · versão ${meta.versao} · modelo ${esc(c.versao_modelo)}</p><p class="ct-aviso">${esc(AVISO_ADVOGADO)}</p></header>
${c.secoes.map((x) => `<section id="${esc(x.id)}"><h2>${esc(x.titulo)}</h2>${secaoHtml(x.texto)}</section>`).join("\n")}
${c.anexos.map((x) => `<section id="${esc(x.id)}" class="ct-anexo"><h2>${esc(x.titulo)}</h2>${secaoHtml(x.texto)}</section>`).join("\n")}`;
}

export const CONTRATO_CSS = `body{font-family:"Helvetica Neue",Arial,sans-serif;color:#1f2937;font-size:11.5px;line-height:1.5;margin:0}
.ct-cab h1{font-size:20px;margin:0 0 4px}.ct-meta{color:#6b7280;margin:0}.ct-aviso{display:inline-block;margin:6px 0 4px;padding:2px 8px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:10px;font-weight:700}
h2{font-size:13px;margin:16px 0 6px;break-after:avoid}section{break-inside:auto}p{margin:4px 0}ul{margin:4px 0;padding-left:18px}
table{border-collapse:collapse;width:100%;margin:6px 0;break-inside:avoid}th,td{border:1px solid #d1d5db;padding:4px 6px;text-align:left}th{background:#f3f4f6}
.ct-anexo{break-before:page}`;

/** Documento HTML completo para virar o PDF canônico. */
export function contratoDocumentoHtml(c: Contrato, meta: { codigo: string; versao: number }, extra = ""): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(c.titulo)} ${esc(meta.codigo)}</title><style>${CONTRATO_CSS}</style></head><body>${contratoCorpoHtml(c, meta)}${extra}</body></html>`;
}

// ─── Versões ────────────────────────────────────────────────────────────
/** O que, se mudar, exige nova versão (e nova assinatura): datas, horários, ocupantes, preço, adicionais, pagamento, regras. */
export function chaveContrato(d: DadosConsultoria): string {
  const n = (x: unknown) => Math.round(Number(x ?? 0) * 100);
  return JSON.stringify({
    p: [d.contrato.inicio, d.contrato.fim, d.contrato.tipo, d.contrato.reunioes_mes, d.contrato.duracao_min],
    c: [limpa(d.cliente.nome).toLowerCase(), limpa(d.cliente.documento).replace(/\W/g, "").toUpperCase(), limpa(d.cliente.empresa).toLowerCase()],
    k: limpa(d.consultor.nome).toLowerCase(),
    v: [n(d.valores.total), d.valores.parcelas.map((p) => [p.descricao, n(p.valor)])],
    e: d.entregaveis.map(limpa), m: d.versao_modelo ?? CONTRATO_CONSULTORIA_VERSAO,
    ...(d.clausulas?.length ? { cl: d.clausulas.map((c) => [limpa(c.titulo), limpa(c.texto).length]) } : {}),
  });
}
export function precisaNovaVersaoContrato(anterior: string | null | undefined, novo: DadosConsultoria): boolean {
  return !anterior || anterior !== chaveContrato(novo);
}

export type StatusContrato = "rascunho" | "aguardando_assinatura" | "assinado" | "desatualizado" | "revogado";
export const STATUS_CONTRATO: Record<StatusContrato, string> = {
  rascunho: "Rascunho", aguardando_assinatura: "Aguardando assinatura", assinado: "Assinado", desatualizado: "Desatualizado", revogado: "Revogado",
};

// ─── Trilha de auditoria encadeada ──────────────────────────────────────
export type TipoEvento = "criado" | "aceite_whatsapp" | "aceite_externo" | "confirmacao_pedida" | "confirmacao_whatsapp" | "confirmacao_falhou" | "visualizado" | "otp_enviado" | "otp_falhou" | "otp_verificado" | "assinado" | "selado" | "carimbo_tempo" | "carimbo_falhou"
  | "enviado" | "desatualizado" | "nova_versao" | "revogado" | "verificado" | "dono_convidado" | "dono_visualizou" | "dono_assinou" | "assinatura_mantida";
export interface EventoAuditoria { seq: number; tipo: TipoEvento | string; em: string; dados: Record<string, unknown>; hash_anterior: string; hash: string }

/** JSON canônico (chaves ordenadas): o mesmo objeto sempre dá o mesmo texto. */
export function jsonCanonico(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(jsonCanonico).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonCanonico(o[k])}`).join(",")}}`;
}
export const HASH_GENESIS = "0".repeat(64);
/** Novo elo da corrente: hash = sha256(seq | tipo | em | dados canônicos | hash anterior). */
export function encadearEvento(anterior: EventoAuditoria | null, ev: { tipo: string; em: string; dados?: Record<string, unknown> }): EventoAuditoria {
  const seq = anterior ? anterior.seq + 1 : 1;
  const hash_anterior = anterior ? anterior.hash : HASH_GENESIS;
  const dados = ev.dados ?? {};
  const hash = sha256Hex(`${seq}|${ev.tipo}|${ev.em}|${jsonCanonico(dados)}|${hash_anterior}`);
  return { seq, tipo: ev.tipo, em: ev.em, dados, hash_anterior, hash };
}
/** Confere a corrente inteira. Devolve o primeiro elo quebrado (ou null se íntegra). */
export function conferirCorrente(eventos: EventoAuditoria[]): { ok: boolean; quebra: number | null } {
  let ant: EventoAuditoria | null = null;
  for (const e of [...eventos].sort((a, b) => a.seq - b.seq)) {
    const esperado = encadearEvento(ant, { tipo: e.tipo, em: e.em, dados: e.dados });
    if (esperado.hash !== e.hash || esperado.hash_anterior !== e.hash_anterior || esperado.seq !== e.seq) return { ok: false, quebra: e.seq };
    ant = e;
  }
  return { ok: true, quebra: null };
}

// ─── Código por WhatsApp (OTP) ──────────────────────────────────────────
export const OTP = { digitos: 6, validadeMin: 10, maxTentativas: 5, reenvioSeg: 60, maxEnviosHora: 5 } as const;
export interface EstadoOtp { codigo_hash: string; enviado_em: string; expira_em: string; tentativas: number; verificado_em?: string | null }
export type ResultadoOtp = { ok: true } | { ok: false; motivo: "expirado" | "tentativas" | "invalido" | "sem_codigo" | "ja_usado"; restantes?: number };

export function expiraOtp(enviadoEm: Date): string { return new Date(enviadoEm.getTime() + OTP.validadeMin * 60_000).toISOString(); }
/** Confere o código digitado (já em hash). Não altera o estado: quem chama soma a tentativa. */
export function avaliarOtp(e: EstadoOtp | null | undefined, hashDigitado: string, agora: Date): ResultadoOtp {
  if (!e?.codigo_hash) return { ok: false, motivo: "sem_codigo" };
  if (e.verificado_em) return { ok: false, motivo: "ja_usado" };
  if (e.tentativas >= OTP.maxTentativas) return { ok: false, motivo: "tentativas", restantes: 0 };
  if (Date.parse(e.expira_em) < agora.getTime()) return { ok: false, motivo: "expirado" };
  if (!igualTempoConstante(e.codigo_hash, hashDigitado)) return { ok: false, motivo: "invalido", restantes: OTP.maxTentativas - e.tentativas - 1 };
  return { ok: true };
}
/** Pode mandar outro código? Limite de 1 por minuto e 5 por hora. */
export function podeEnviarOtp(enviosAnteriores: string[], agora: Date): { ok: boolean; esperarSeg: number } {
  const t = agora.getTime();
  const recentes = enviosAnteriores.map((x) => Date.parse(x)).filter((x) => t - x < 3600_000).sort((a, b) => b - a);
  if (recentes.length >= OTP.maxEnviosHora) return { ok: false, esperarSeg: Math.ceil((recentes[recentes.length - 1] + 3600_000 - t) / 1000) };
  if (recentes[0] && t - recentes[0] < OTP.reenvioSeg * 1000) return { ok: false, esperarSeg: Math.ceil((recentes[0] + OTP.reenvioSeg * 1000 - t) / 1000) };
  return { ok: true, esperarSeg: 0 };
}
export const MENSAGEM_OTP: Record<Exclude<ResultadoOtp, { ok: true }>["motivo"], string> = {
  expirado: "O código expirou. Peça um novo.",
  tentativas: "Muitas tentativas erradas. Peça um novo código.",
  invalido: "Código incorreto.",
  sem_codigo: "Peça o código pelo WhatsApp primeiro.",
  ja_usado: "Este código já foi usado. Peça um novo.",
};
function igualTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
export const textoOtp = (codigo: string, empresa: string) =>
  `${codigo} é o seu código para assinar o contrato de locação com ${empresa}. Vale por ${OTP.validadeMin} minutos. Não compartilhe este código com ninguém.`;

// ─── Assinatura digitada e rubrica ──────────────────────────────────────
export interface FonteAssinatura { id: string; familia: string; arquivo: string; tamanho: number; rotulo: string }
export const FONTES_ASSINATURA: FonteAssinatura[] = [
  { id: "dancing", familia: "Dancing Script", arquivo: "DancingScript.ttf", tamanho: 56, rotulo: "Clássica" },
  { id: "greatvibes", familia: "Great Vibes", arquivo: "GreatVibes.ttf", tamanho: 60, rotulo: "Elegante" },
  { id: "allura", familia: "Allura", arquivo: "Allura.ttf", tamanho: 62, rotulo: "Caligrafia" },
  { id: "sacramento", familia: "Sacramento", arquivo: "Sacramento.ttf", tamanho: 62, rotulo: "Fina" },
  { id: "caveat", familia: "Caveat", arquivo: "Caveat.ttf", tamanho: 54, rotulo: "Manuscrita" },
];
export const fonteAssinatura = (id?: string | null) => FONTES_ASSINATURA.find((f) => f.id === id) ?? FONTES_ASSINATURA[0];

/** Nome normalizado para assinar (sem espaços duplos, até 80 caracteres, sem símbolos de marcação). */
export function nomeParaAssinatura(nome: string): string {
  return String(nome ?? "").replace(/[<>&"{}\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
}
/** Rubrica: iniciais do primeiro e do último nome ("Maria da Silva" → "M.S."). */
export function rubrica(nome: string): string {
  const partes = nomeParaAssinatura(nome).split(" ").filter((p) => p && !/^(d[aeo]s?|e)$/i.test(p));
  if (!partes.length) return "";
  const ini = (p: string) => p[0].toLocaleUpperCase("pt-BR");
  return partes.length === 1 ? `${ini(partes[0])}.` : `${ini(partes[0])}.${ini(partes[partes.length - 1])}.`;
}
/** SVG da assinatura digitada (fundo transparente). Largura estimada pelo nº de letras; o servidor recorta pela caixa real. */
export function svgAssinaturaDigitada(texto: string, fonteId?: string | null, opts: { cor?: string; tamanho?: number } = {}): string {
  const f = fonteAssinatura(fonteId);
  const t = nomeParaAssinatura(texto);
  const tam = opts.tamanho ?? f.tamanho;
  const largura = Math.max(120, Math.ceil(t.length * tam * 0.62) + 40);
  const altura = Math.ceil(tam * 1.6);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}"><text x="20" y="${Math.round(tam * 1.1)}" font-family="${esc(f.familia)}" font-size="${tam}" fill="${esc(opts.cor ?? "#1e3a8a")}">${esc(t)}</text></svg>`;
}

// ─── Máscaras para a página pública de verificação ──────────────────────
export function mascararFone(fone?: string | null): string {
  const d = String(fone ?? "").replace(/\D/g, "");
  if (d.length < 8) return d ? "••••" : "";
  const n = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  return `+55 (${n.slice(0, 2)}) •••••-${n.slice(-4)}`;
}
export function mascararDocumento(doc?: string | null): string {
  const d = String(doc ?? "").replace(/\W/g, "");
  if (!d) return "";
  if (/^\d{11}$/.test(d)) return `•••.${d.slice(3, 6)}.${d.slice(6, 9)}-••`;
  return `${"•".repeat(Math.max(0, d.length - 3))}${d.slice(-3)}`;
}
export function mascararEmail(e?: string | null): string {
  const m = String(e ?? "").trim().match(/^([^@]+)@(.+)$/);
  return m ? `${m[1][0]}${"•".repeat(Math.max(1, Math.min(6, m[1].length - 1)))}@${m[2]}` : "";
}
export function mascararNome(nome?: string | null): string {
  const p = String(nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "";
  return [p[0], ...p.slice(1).map((x) => (/^(d[aeo]s?|e)$/i.test(x) ? x : `${x[0]}.`))].join(" ");
}

/** Código de verificação público, legível ao telefone: "P2U-XXXX-XXXX-XXXX" (sem 0/O/1/I). */
const ALFA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function codigoVerificacao(bytesAleatorios: Uint8Array): string {
  const c = Array.from(bytesAleatorios.slice(0, 12), (b) => ALFA[b % 32]).join("");
  return `P2U-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`;
}
export const codigoVerificacaoValido = (s: string) => /^P2U-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(String(s ?? "").toUpperCase());

// ─── SHA-256 puro (para a corrente de auditoria; funciona no navegador e no servidor) ───
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
export function sha256Hex(texto: string | Uint8Array): string {
  const msg = typeof texto === "string" ? new TextEncoder().encode(texto) : texto;
  const len = msg.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(len / 0x20000000)); dv.setUint32(total - 4, (len << 3) >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rot(W[i - 15], 7) ^ rot(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rot(W[i - 2], 17) ^ rot(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, "0")).join("");
}

// ─── Cláusulas coladas ──────────────────────────────────────────────────
/** Cláusulas padrão que uma cláusula própria pode substituir (as demais — preço, cancelamento, LGPD, assinatura, foro — são fixas). */
export const SUBSTITUIVEIS: Record<string, string> = { objeto: "Do objeto", reunioes: "Das reuniões e dos entregáveis", preco: "Do preço e do pagamento", cancelamento: "Da rescisão", confidencialidade: "Da confidencialidade", lgpd: "Da privacidade e dos dados (LGPD)" };
const SUGESTAO_SUBSTITUI: [RegExp, string][] = [[/objeto|escopo/i, "objeto"], [/reuni|entreg/i, "reunioes"], [/pre[çc]o|pagamento|valor/i, "preco"], [/rescis|cancel/i, "cancelamento"], [/confidenc|sigilo/i, "confidencialidade"], [/lgpd|dados/i, "lgpd"]];
/**
 * Texto colado → cláusulas. Títulos: "CLÁUSULA 7ª – CHAVES E COFRE", linhas curtas em CAIXA ALTA ou terminadas em ":".
 * Linhas em branco só separam parágrafos. Sugere qual cláusula padrão cada uma substitui (pelo assunto).
 */
export function lerClausulas(texto: string): ClausulaPropria[] {
  const out: ClausulaPropria[] = [];
  let atual: { titulo: string; linhas: string[] } | null = null;
  const fechar = () => { if (atual && atual.linhas.length) { const sub = SUGESTAO_SUBSTITUI.find(([re]) => re.test(atual!.titulo))?.[1] ?? null; out.push({ titulo: atual.titulo, texto: atual.linhas.join("\n"), substitui: sub }); } };
  for (const bruta of String(texto ?? "").split(/\r?\n/)) {
    const l = bruta.replace(/ /g, " ").trim();
    if (!l || /^_{5,}$/.test(l)) continue;
    const m = l.match(/^cl[áa]usula\s+\d+\s*[ªa°º]?\s*[-–—:.]?\s*(.*)$/i);
    const caixaAlta = l.length <= 60 && /[A-ZÀ-Ú]/.test(l) && l === l.toUpperCase() && !/\d{3}/.test(l);
    const doisPontos = l.length <= 50 && /:$/.test(l) && !/\s{2}/.test(l);
    if (m || caixaAlta || doisPontos) {
      fechar();
      atual = { titulo: (m ? m[1]! : l).replace(/[:\s]+$/, "").trim() || "Cláusula", linhas: [] };
      continue;
    }
    (atual ??= { titulo: "Disposições combinadas", linhas: [] }).linhas.push(l);
  }
  fechar();
  return out;
}
