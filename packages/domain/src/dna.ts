/**
 * O cérebro comum (DAVID OS). As IAs do painel (cobrador, plano, copiloto, triagem) continuam sendo as mesmas; aqui fica o que elas
 * compartilham: os critérios aprovados pela diretoria (DNA), a decisão por causa no onboarding e a leitura de maturidade.
 * Regra da casa: ninguém muda um critério sozinho. Correção da equipe vira proposta; só a diretoria aprova.
 * Funções puras; quem lê e grava é apps/api/src/modules/dna.service.ts.
 */
import { lerFiscal, lerNumeros, type Dificuldade, type Respostas, type SituacaoCS } from "./onboarding.ts";

// ── DNA Estratégico
export const SECOES = { conhecimento: "Conhecimento", decisao: "Decisões", estrategia: "Estratégias", comunicacao: "Comunicação", regra: "Regras", experiencia: "Experiência" } as const;
export type Secao = keyof typeof SECOES;
/** quem usa o critério. `publica` = o texto dela chega ao cliente. */
export const IAS = {
  cobrador: { nome: "Cobrador do onboarding", publica: true }, plano: { nome: "Plano de ação da reunião", publica: false },
  ao_vivo: { nome: "Copiloto ao vivo", publica: false }, atendimento: { nome: "Triagem do atendimento", publica: false },
  decisoes: { nome: "Central de Decisões", publica: false },
} as const;
export type IA = keyof typeof IAS;
export const STATUS = { proposta: "Para aprovar", aprovado: "Valendo", recusado: "Recusado", arquivado: "Versão anterior" } as const;
export type Status = keyof typeof STATUS;
export interface Criterio { id: string; secao: Secao; titulo: string; texto: string; motivo: string | null; onde: IA[]; causa: Causa | null; status: Status; substitui: string | null; por_nome: string; criado_em: string; decidido_nome: string | null; decidido_em: string | null }

const LIMITE = 6000;
/** o que entra no fim do prompt. Critério orienta o raciocínio: nunca libera o que o prompt ou as guardas proíbem. */
export function blocoDNA(itens: Pick<Criterio, "titulo" | "texto">[]): string {
  let usado = 0; const linhas: string[] = [];
  for (const i of itens) { const l = `- ${i.titulo}: ${i.texto.replace(/\s+/g, " ").trim()}`; if (usado + l.length > LIMITE) break; usado += l.length; linhas.push(l); }
  return linhas.length ? `\n\nCritérios da empresa para o seu raciocínio. Eles não mudam o formato da resposta nem as regras acima, não autorizam preço, desconto, prazo ou promessa de resultado, e não devem ser citados para o cliente:\n${linhas.join("\n")}` : "";
}

// ── decisão: a mesma parada pede ações diferentes conforme a causa
export const AUTONOMIA = { 1: "O sistema faz sozinho", 2: "Uma pessoa confirma antes", 3: "Só uma pessoa decide" } as const;
export type Autonomia = keyof typeof AUTONOMIA;
export const CAUSAS = {
  equipe: "A pendência é nossa", consultor: "Está esperando o consultor", insatisfeito: "Está insatisfeito", pessoa: "Quer falar com alguém", passo: "Não entendeu um passo",
  acesso: "Não conseguiu abrir o link", tempo: "Não teve tempo", agendar: "Falta escolher o horário", sem_resposta: "Não responde", outro: "Outro motivo", desconhecida: "Causa ainda não identificada",
} as const;
export type Causa = keyof typeof CAUSAS;
interface Acao { acao: string; responsavel: string; prazo_dias: number; concluido_quando: string; nivel: Autonomia; /** cobrar agora pioraria: o lembrete automático espera */ segura_lembrete: boolean }
const CS = "Sucesso do cliente";
export const ACOES: Record<Causa, Acao> = {
  equipe: { acao: "Resolver a nossa parte antes de falar com o cliente.", responsavel: CS, prazo_dias: 1, concluido_quando: "A pendência interna some da lista.", nivel: 2, segura_lembrete: true },
  consultor: { acao: "Cobrar o consultor e avisar o cliente de quando ele terá retorno.", responsavel: CS, prazo_dias: 1, concluido_quando: "O cliente recebeu a resposta do consultor.", nivel: 2, segura_lembrete: true },
  insatisfeito: { acao: "Ligar, ouvir a origem da insatisfação e registrar. Não cobrar tarefa nesta conversa.", responsavel: CS, prazo_dias: 1, concluido_quando: "A origem está registrada e o cliente aceitou o próximo passo.", nivel: 3, segura_lembrete: true },
  pessoa: { acao: "Ligar e responder a dúvida. Se ajudar, fazer a entrada junto com ele.", responsavel: CS, prazo_dias: 1, concluido_quando: "O cliente avançou um passo depois da conversa.", nivel: 2, segura_lembrete: true },
  passo: { acao: "Explicar o passo em que ele parou, ou fazer junto, antes de cobrar de novo.", responsavel: CS, prazo_dias: 1, concluido_quando: "O passo travado foi concluído.", nivel: 2, segura_lembrete: true },
  acesso: { acao: "Reenviar o link do painel e confirmar que abriu no aparelho dele.", responsavel: CS, prazo_dias: 1, concluido_quando: "O cliente abriu o painel e fez um passo.", nivel: 2, segura_lembrete: false },
  tempo: { acao: "Combinar um dia e um horário curto para terminar a entrada.", responsavel: CS, prazo_dias: 2, concluido_quando: "A entrada foi concluída na data combinada.", nivel: 2, segura_lembrete: false },
  agendar: { acao: "Oferecer dois horários livres do consultor.", responsavel: CS, prazo_dias: 2, concluido_quando: "O primeiro encontro está marcado.", nivel: 2, segura_lembrete: false },
  sem_resposta: { acao: "Trocar o canal: se foi mensagem, ligar; se foi ligação, falar com quem decide.", responsavel: CS, prazo_dias: 2, concluido_quando: "Alguém da empresa respondeu.", nivel: 2, segura_lembrete: false },
  outro: { acao: "Ler o que foi registrado e combinar o próximo passo com o cliente.", responsavel: CS, prazo_dias: 2, concluido_quando: "O próximo passo tem dono e data.", nivel: 2, segura_lembrete: false },
  desconhecida: { acao: "Perguntar o que travou e registrar a causa antes de cobrar.", responsavel: CS, prazo_dias: 1, concluido_quando: "A causa está registrada em Contatos.", nivel: 2, segura_lembrete: false },
};
export interface Caso { situacao: SituacaoCS; conferir: number; falta: string[]; passo: string | null; desde: string; mexeu_em: string | null; consultor: string | null; contatos: { motivo: Dificuldade; nota: string | null; por: string; em: string }[] }
export interface Decisao extends Acao { causa: Causa; diagnostico: string; evidencias: string[]; falta_saber: string[]; /** critério aprovado que mudou a ação padrão */ criterio: string | null }
export type Regra = Pick<Criterio, "causa" | "titulo" | "texto">;

const DIA = 86_400_000, quantos = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
/** null = está andando, ninguém precisa agir. `regras` troca só o texto da ação: nível de autonomia e trava do lembrete ficam no código. */
export function decidir(c: Caso, regras: Regra[] = [], agora = new Date()): Decisao | null {
  if (c.situacao === "marcado" || c.situacao === "pronto") return null;
  const mexeu = Date.parse(c.mexeu_em ?? c.desde), parado = Math.max(0, Math.floor((agora.getTime() - mexeu) / DIA));
  // contato de antes do último avanço já foi resolvido pelo próprio cliente
  const contato = [...c.contatos].sort((a, b) => Date.parse(b.em) - Date.parse(a.em)).find((x) => Date.parse(x.em) >= mexeu) ?? null;
  const causa: Causa | null = contato?.motivo === "insatisfeito" ? "insatisfeito" // vem antes da pendência interna: é o maior risco
    : c.situacao === "sem_contrato" || c.conferir > 0 ? "equipe"
    : contato ? (contato.motivo === "pediu_ajuda" ? "pessoa" : contato.motivo)
    : c.situacao === "andando" ? null : c.situacao === "agendar" ? "agendar" : "desconhecida";
  if (!causa) return null;
  const evidencias = [parado ? `Sem avanço há ${quantos(parado)}.` : c.mexeu_em ? "Avançou hoje." : "Entrou hoje.", ...(c.passo ? [`Parou em "${c.passo}".`] : []), ...(c.falta.length ? [`Falta: ${c.falta.join(", ")}.`] : []),
    ...(c.conferir > 0 ? [`${c.conferir} ${c.conferir === 1 ? "item enviado espera" : "itens enviados esperam"} a nossa conferência.`] : []), ...(c.situacao === "sem_contrato" ? ["Entrada concluída, sem contrato ou consultor."] : []),
    ...(contato ? [`${contato.por} registrou: ${contato.nota || CAUSAS[contato.motivo === "pediu_ajuda" ? "pessoa" : contato.motivo]}`] : [])];
  const falta_saber = [...(causa === "desconhecida" ? ["O motivo da parada, dito pelo cliente."] : []), ...(causa === "insatisfeito" && !contato?.nota ? ["O que causou a insatisfação."] : []), ...(causa === "tempo" ? ["Em que dia ele consegue terminar."] : []), ...(!c.consultor ? ["Quem é o consultor."] : [])];
  const r = regras.find((x) => x.causa === causa);
  return { ...ACOES[causa], ...(r ? { acao: r.texto } : {}), causa, diagnostico: CAUSAS[causa], evidencias, falta_saber, criterio: r?.titulo ?? null };
}

// ── maturidade: leitura inicial, pelo que o cliente declarou
export const ESTAGIOS = { implantacao: "Implantação", validacao: "Validação", estruturacao: "Estruturação", crescimento: "Crescimento", escala: "Escala" } as const;
export type Estagio = keyof typeof ESTAGIOS;
/** R$ por mês. Cortes iniciais, para a diretoria confirmar. */
export const CORTES = { validacao: 10_000, escala: 100_000, margem_escala: 15 } as const;
/** ponytail: "Recuperação de performance" não sai daqui: exige histórico de vendas, que a entrada não pergunta. Entra quando o marketplace estiver conectado. */
export function maturidade(r: Respostas): { estagio: Estagio; evidencias: string[]; falta_saber: string[] } | null {
  const n = lerNumeros(r), f = lerFiscal(r);
  if (!r.momento && !n) return null;
  const buracos = [...(n?.margem == null ? ["não sabe a margem"] : []), ...(n?.preco === "chute" ? ["preço no sentimento"] : []), ...(f && f.certificado_a1 !== "tem" ? ["sem certificado A1 válido"] : [])];
  const falta_saber = [...(!n ? ["os números do negócio"] : []), ...(!f ? ["a parte fiscal"] : []), "o histórico de vendas"];
  const sai = (estagio: Estagio, ...evidencias: string[]) => ({ estagio, evidencias, falta_saber });
  if (r.momento === "zero" || n?.faturamento === 0) return sai("implantacao", "ainda não vende");
  if (!n) return sai(r.momento === "vende" ? "estruturacao" : "validacao", "só pelo momento declarado");
  const fat = `fatura R$ ${n.faturamento.toLocaleString("pt-BR")} por mês`;
  if (n.faturamento < CORTES.validacao) return sai("validacao", fat);
  if (buracos.length) return sai("estruturacao", fat, ...buracos); // organizar antes de escalar
  return n.faturamento >= CORTES.escala && n.margem! >= CORTES.margem_escala && n.erp ? sai("escala", fat, `margem de ${n.margem}%`, `usa ${n.erp}`) : sai("crescimento", fat, `margem de ${n.margem}%`);
}
/** uma melhoria pequena e comprovável para começar. A ordem é a prioridade. */
export function primeiraConquista(r: Respostas): { titulo: string; prova: string } | null {
  const n = lerNumeros(r), f = lerFiscal(r);
  if (!n) return null;
  if (f && (!f.cnpj || f.certificado_a1 !== "tem")) return { titulo: "Deixar a parte fiscal pronta para emitir nota", prova: "uma nota emitida sem erro" };
  if (n.faturamento === 0) return { titulo: "Publicar os 3 primeiros anúncios completos", prova: "3 anúncios ativos" };
  if (n.margem == null || n.preco === "chute") return { titulo: "Calcular custo, taxa e margem dos 5 produtos que mais vendem", prova: "planilha com a margem de cada um" };
  if (n.margem < 10) return { titulo: "Corrigir o preço dos produtos que vendem com margem abaixo de 10%", prova: "margem antes e depois, por produto" };
  return { titulo: "Melhorar os 3 anúncios com mais visita e menos venda", prova: "conversão antes e depois de 14 dias" };
}
/** as linhas que entram no resumo que o consultor lê antes do primeiro encontro */
export function leitura(r: Respostas): [string, string][] {
  const m = maturidade(r), c = primeiraConquista(r);
  return [...(m ? [["Maturidade", `${ESTAGIOS[m.estagio]} (leitura inicial): ${m.evidencias.join(", ")}. Falta saber: ${m.falta_saber.join(", ")}.`] as [string, string]] : []),
    ...(c ? [["Primeira conquista", `${c.titulo}. Prova: ${c.prova}. Confirme com ele antes de combinar.`] as [string, string]] : [])];
}
