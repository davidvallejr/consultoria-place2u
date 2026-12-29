/**
 * Prestadores PJ — entregas com evidência, declaração de autonomia, sinais de risco e dossiê (regras puras).
 * A ideia veio da faxina do Litoral Reservas: o pagamento só sai com a prova da entrega conferida.
 * Aqui a prova é do RESULTADO (o que foi entregue no mês), nunca de horário, presença ou localização:
 * controlar jornada de um prestador é justamente o que caracteriza subordinação.
 * O sistema registra fatos e aponta onde a prática foge do contrato. Não fabrica prova nem garante ausência de vínculo:
 * se a relação real tem subordinação, pessoalidade e habitualidade, o que resolve é mudar a prática, não o registro.
 */
import { soDigitos } from "./prestadores.ts";

export interface Evidencia { tipo: "link" | "texto"; valor: string; rotulo?: string | null }
export type StatusEntrega = "enviada" | "conferida" | "ajuste";
export const STATUS_ENTREGA: Record<StatusEntrega, string> = { enviada: "aguardando conferência", conferida: "conferida", ajuste: "ajuste pedido" };
export interface Entrega { id: string; prestador_id: string; competencia: string; descricao: string; evidencias: Evidencia[]; status: StatusEntrega; enviada_em: string; conferida_em: string | null }

export interface ConfigProvas {
  /** a nota do mês só é aprovada e paga com a entrega do mês conferida */
  exige_entrega: boolean;
  /** quantas evidências (link ou relato) a entrega precisa ter */
  minimo_evidencias: number;
  /** dias antes do prazo da nota para lembrar o prestador de registrar a entrega */
  lembrar_antes: number;
  /** dias com entrega parada sem conferência para avisar a gestão */
  conferir_em: number;
}
export const PROVAS_PADRAO: ConfigProvas = { exige_entrega: false, minimo_evidencias: 1, lembrar_antes: 3, conferir_em: 2 };

const urlOk = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:"; } catch { return false; } };
/** o que falta para a entrega poder ser enviada (vazio = pode) */
export function faltaNaEntrega(e: { descricao: string; evidencias: Evidencia[] }, cfg: Pick<ConfigProvas, "minimo_evidencias">): string[] {
  const f: string[] = [];
  if (e.descricao.trim().length < 20) f.push("descreva o que foi entregue (pelo menos uma frase completa)");
  const validas = e.evidencias.filter((x) => (x.tipo === "link" ? urlOk(x.valor) : x.valor.trim().length >= 20));
  if (validas.length < e.evidencias.length) f.push("há evidência com link inválido ou relato curto demais");
  if (validas.length < cfg.minimo_evidencias) f.push(`inclua pelo menos ${cfg.minimo_evidencias} evidência(s): link do relatório, da pasta, do anúncio, do vídeo, ou um relato`);
  return f;
}

/** a trava do pagamento: com a regra ligada, só passa com entrega conferida na mesma competência */
export function travaDoPagamento(cfg: Pick<ConfigProvas, "exige_entrega">, competencia: string, entregas: Pick<Entrega, "competencia" | "status">[]): string | null {
  if (!cfg.exige_entrega) return null;
  const doMes = entregas.filter((e) => e.competencia.slice(0, 7) === competencia.slice(0, 7));
  if (doMes.some((e) => e.status === "conferida")) return null;
  if (doMes.some((e) => e.status === "enviada")) return "A entrega do mês foi enviada e ainda não foi conferida. Confira antes de aprovar ou pagar.";
  if (doMes.some((e) => e.status === "ajuste")) return "A entrega do mês voltou para ajuste e o prestador ainda não reenviou.";
  return "O prestador ainda não registrou a entrega deste mês. Sem entrega conferida a nota não é aprovada nem paga.";
}

/* ───────── declaração de autonomia (o próprio prestador responde no portal) ───────── */

export const PERGUNTAS_AUTONOMIA = [
  { k: "outros_clientes", pergunta: "A sua empresa atende ou pode atender outros clientes além desta contratante?" },
  { k: "define_horario", pergunta: "É você quem define os seus horários e a forma de executar o serviço?" },
  { k: "meios_proprios", pergunta: "Você usa equipamentos e ferramentas próprios (computador, internet, programas)?" },
  { k: "pode_substituir", pergunta: "A sua empresa pode indicar outra pessoa ou subcontratar para executar o serviço?" },
] as const;
export type ChaveAutonomia = (typeof PERGUNTAS_AUTONOMIA)[number]["k"];
export type Autonomia = Record<ChaveAutonomia, boolean> & { em: string; nome: string };

/* ───────── sinais de risco de vínculo ───────── */

export interface FatosPrestador {
  status: string; cnpj: string | null; regime: string | null; pix_tipo: string | null; valor_mensal_centavos: number | null;
  vt_diaria_centavos: number | null; dias_presenciais_semana: number | null; meses_de_contrato: number;
  contrato_aceito: boolean; notas_12m: number; pagamentos_sem_nota_12m: number; entregas_conferidas_12m: number;
  autonomia: Partial<Record<ChaveAutonomia, boolean>> | null; ferias_ou_falta_lancadas: number;
}
export interface Sinal { k: string; grau: "alto" | "medio"; texto: string; corrigir: string }
/** teto anual de faturamento do MEI */
export const LIMITE_MEI_ANO_CENTAVOS = 81_000_00;

/**
 * Onde a prática foge de um contrato entre empresas. Cada sinal é um fato do cadastro ou do histórico, com o que fazer.
 * Não é parecer jurídico: é a lista do que um advogado ou um fiscal olharia primeiro.
 */
export function sinaisDeRisco(f: FatosPrestador): Sinal[] {
  const s: Sinal[] = [];
  if (soDigitos(f.cnpj).length !== 14) s.push({ k: "sem_cnpj", grau: "alto", texto: "Sem CNPJ no cadastro.", corrigir: "Prestador sem empresa não é PJ: regularize o CNPJ antes de qualquer pagamento." });
  if (!f.contrato_aceito) s.push({ k: "sem_contrato", grau: "alto", texto: "Sem contrato de prestação de serviços aceito no sistema.", corrigir: "Gere o contrato na ficha e peça o aceite." });
  if (f.pix_tipo === "cpf") s.push({ k: "pix_cpf", grau: "alto", texto: "O pagamento vai para uma chave Pix de CPF (pessoa física).", corrigir: "Pague na conta da empresa do prestador (chave CNPJ)." });
  if (f.pagamentos_sem_nota_12m > 0) s.push({ k: "pago_sem_nota", grau: "alto", texto: `${f.pagamentos_sem_nota_12m} pagamento(s) nos últimos 12 meses sem nota fiscal.`, corrigir: "Só pague contra nota emitida pelo CNPJ do prestador." });
  else if (f.meses_de_contrato >= 2 && f.notas_12m === 0) s.push({ k: "sem_nota", grau: "alto", texto: "Mais de 2 meses de contrato e nenhuma nota fiscal recebida.", corrigir: "Peça as notas do período pelo portal." });
  if ((f.vt_diaria_centavos ?? 0) > 0) s.push({ k: "auxilio_transporte", grau: "alto", texto: `Recebe auxílio-transporte${f.dias_presenciais_semana ? ` com ${f.dias_presenciais_semana} dia(s) fixo(s) por semana no escritório` : ""}.`, corrigir: "Benefício e presença fixa são típicos de empregado. Inclua o custo de deslocamento no valor do contrato e combine as idas por entrega, não por escala." });
  if (f.ferias_ou_falta_lancadas > 0) s.push({ k: "ferias_falta", grau: "alto", texto: "Há férias, falta ou atestado lançados para este prestador.", corrigir: "Prestador combina recesso entre empresas; não tem férias nem falta." });
  if (f.autonomia) for (const [k, txt, como] of [
    ["outros_clientes", "O prestador declarou que não pode atender outros clientes (exclusividade).", "Tire a exclusividade do contrato e da prática."],
    ["define_horario", "O prestador declarou que não define os próprios horários.", "Combine prazos e entregas, não jornada. Não use ponto nem escala para prestador."],
    ["meios_proprios", "O prestador declarou que não usa meios próprios.", "Equipamento da contratante pede termo de comodato e reforça dependência: prefira que use os dele."],
    ["pode_substituir", "O prestador declarou que não pode se fazer substituir (pessoalidade).", "O contrato deve permitir que a empresa dele indique outra pessoa."],
  ] as const) { if (f.autonomia[k] === false) s.push({ k: `declarou_${k}`, grau: "alto", texto: txt, corrigir: como }); }
  else s.push({ k: "sem_declaracao", grau: "medio", texto: "O prestador ainda não respondeu a declaração de autonomia.", corrigir: "Envie o link do portal: são quatro perguntas." });
  if (f.notas_12m >= 2 && f.entregas_conferidas_12m === 0) s.push({ k: "sem_entrega", grau: "medio", texto: "Notas pagas sem nenhuma entrega registrada e conferida.", corrigir: "Ligue a exigência de entrega: o valor passa a ser pago pelo que foi entregue, não pelo mês decorrido." });
  if (f.regime === "mei" && (f.valor_mensal_centavos ?? 0) * 12 > LIMITE_MEI_ANO_CENTAVOS) s.push({ k: "mei_limite", grau: "medio", texto: "É MEI e o valor mensal, em 12 meses, passa do limite de faturamento do MEI.", corrigir: "O prestador precisa migrar para ME; avise antes que seja desenquadrado." });
  return s;
}
export const grauGeral = (s: Sinal[]): "alto" | "medio" | "ok" => (s.some((x) => x.grau === "alto") ? "alto" : s.length ? "medio" : "ok");

/* ───────── lembretes do dia ───────── */

const dias = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T12:00:00Z`) - Date.parse(`${a.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
/**
 * - sugestão do mês liberada e sem entrega: lembra o prestador N dias antes do prazo da nota
 * - entrega parada sem conferência: avisa a gestão
 */
export function planejarProvas(hoje: string, cfg: ConfigProvas, dados: {
  sugestoes: { id: string; prestador_id: string; competencia: string; prazo: string }[];
  entregas: Pick<Entrega, "id" | "prestador_id" | "competencia" | "status" | "enviada_em">[];
  nomes: Record<string, string>;
}): { chave: string; para: "prestador" | "gestao"; prestadorId: string; texto: string }[] {
  const out: { chave: string; para: "prestador" | "gestao"; prestadorId: string; texto: string }[] = [];
  if (cfg.exige_entrega) for (const s of dados.sugestoes) {
    const tem = dados.entregas.some((e) => e.prestador_id === s.prestador_id && e.competencia.slice(0, 7) === s.competencia.slice(0, 7) && e.status !== "ajuste");
    if (!tem && dias(hoje, s.prazo) === cfg.lembrar_antes) out.push({ chave: `entrega-lembrete:${s.id}`, para: "prestador", prestadorId: s.prestador_id, texto: `Oi, ${(dados.nomes[s.prestador_id] ?? "").split(" ")[0]}! Antes de enviar a nota deste mês, registre no portal o que foi entregue (com os links). Sem a entrega conferida a nota não é paga.` });
  }
  for (const e of dados.entregas) if (e.status === "enviada" && dias(e.enviada_em, hoje) >= cfg.conferir_em)
    out.push({ chave: `entrega-conferir:${e.id}`, para: "gestao", prestadorId: e.prestador_id, texto: `📦 ${dados.nomes[e.prestador_id] ?? "Prestador"}: entrega de ${e.competencia.slice(5, 7)}/${e.competencia.slice(0, 4)} aguarda conferência há ${dias(e.enviada_em, hoje)} dia(s).` });
  return out;
}
