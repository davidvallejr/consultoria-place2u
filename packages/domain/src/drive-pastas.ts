/**
 * Onde cada reunião gravada mora no Drive da empresa (e os atalhos que apontam para ela). Um arquivo só, vários caminhos:
 *   Reuniões / <Consultorias|Assessorias|Comercial|Internas|Capacitações> / <AAAA> / <MM - Mês> / <Empresa · id> / <AAAA-MM-DD HHhMM · Pessoa · Título>
 *   Prestadores / <Nome> / <AAAA> / <MM - Mês> / (atalho)      ← a pasta de cada prestador de serviço
 *   Clientes / <Empresa · id> / Reuniões / (atalho)             ← a pasta do cliente
 * Sem cliente (reunião interna, capacitação): a pasta da empresa vira "Equipe".
 */
import { diaSP, hhmmSP } from "./slots.ts";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const limparNome = (s: string) => s.replace(/[\\/'"<>:|?*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export function categoriaDrive(tipo: string): string {
  switch (tipo) {
    case "encontro_consultoria": return "Consultorias";
    case "assessoria": case "reuniao_cliente": return "Assessorias";
    case "fechamento": case "comercial": return "Comercial";
    case "growth": return "Growth";
    case "treinamento": return "Capacitações";
    default: return "Internas";
  }
}

export interface ReuniaoDrive { id: string; tipo: string; inicio: string; titulo: string; pessoa: string; participantes?: string[]; cliente?: { id: string; nome: string; empresa?: string | null } | null }
export interface PlanoDrive { arquivo: string; principal: string[]; atalhos: string[][] }

export function caminhosDrive(r: ReuniaoDrive): PlanoDrive {
  const dia = diaSP(r.inicio), [ano, mes] = dia.split("-");
  const mesPasta = `${mes} - ${MESES[Number(mes) - 1]}`;
  const empresa = r.cliente ? `${limparNome(r.cliente.empresa || r.cliente.nome)} · ${r.cliente.id.slice(0, 8)}` : "Equipe";
  const titulo = limparNome(r.titulo.replace(/^\[Place2u\]\s*/, ""));
  const arquivo = `${dia} ${hhmmSP(r.inicio).replace(":", "h")} · ${limparNome(r.pessoa)} · ${titulo}`.slice(0, 150);
  const pessoas = [...new Set([r.pessoa, ...(r.participantes ?? [])].map(limparNome).filter(Boolean))];
  return {
    arquivo,
    principal: ["Reuniões", categoriaDrive(r.tipo), ano, mesPasta, empresa],
    atalhos: [
      ...pessoas.map((p) => ["Prestadores", p, ano, mesPasta]),
      ...(r.cliente ? [["Clientes", empresa, "Reuniões"]] : []),
    ],
  };
}
