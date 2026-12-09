/**
 * Plano ao vivo — construído DURANTE a reunião, visível dos dois lados (lateral da sala).
 * Cada item é um 5W2H: o quê (what), por quê (why), onde (where), quem (who), quando (when), como (how), quanto (how much),
 * separado em PRÓXIMO PASSO (até o próximo encontro) e PRÓXIMA ETAPA (o que vem depois), e pela natureza:
 * entrega (alguém faz), dever de casa (o cliente/parceiro faz), aprovado e não aprovado (decisões da assessoria).
 * Antes de encerrar: revisão → o sistema pergunta o que falta (quem? até quando?) → os DOIS lados confirmam.
 * Qualquer mudança depois de uma confirmação desfaz as confirmações (o que foi confirmado é exatamente o que está na tela).
 * Função pura (reducer): a sala aplica as ações e espalha o plano para todos.
 */

export type Etapa = "proximo_passo" | "proxima_etapa";
export type Natureza = "entrega" | "dever" | "aprovado" | "nao_aprovado";
export type Fase = "construindo" | "revisao" | "confirmado";
export type Lado = "equipe" | "convidado";

export const ETAPA_TXT: Record<Etapa, string> = { proximo_passo: "Próximo passo", proxima_etapa: "Próxima etapa" };
export const NATUREZA_TXT: Record<Natureza, string> = { entrega: "Entrega", dever: "Dever de casa", aprovado: "Aprovado", nao_aprovado: "Não aprovado" };
/** campos do 5W2H na ordem em que aparecem */
export const CAMPOS_5W2H = [
  { k: "o_que", rotulo: "O quê", pergunta: "O que será feito?" },
  { k: "quem", rotulo: "Quem", pergunta: "Quem fará?" },
  { k: "quando", rotulo: "Quando", pergunta: "Até quando?" },
  { k: "como", rotulo: "Como", pergunta: "Como será feito?" },
  { k: "por_que", rotulo: "Por quê", pergunta: "Por que isso importa?" },
  { k: "onde", rotulo: "Onde", pergunta: "Onde (canal, loja, ferramenta)?" },
  { k: "quanto", rotulo: "Quanto", pergunta: "Quanto (meta, custo ou volume)?" },
] as const;
export type Campo5W2H = (typeof CAMPOS_5W2H)[number]["k"];

export interface ItemPlano {
  id: string;
  o_que: string; quem: string; quando: string; como: string; por_que: string; onde: string; quanto: string;
  etapa: Etapa; natureza: Natureza;
  autor: { id: string; nome: string; lado: Lado };
}
export interface Confirmacao { nome: string; em: string }
export interface PlanoVivo {
  itens: ItemPlano[];
  fase: Fase;
  confirmacoes: Partial<Record<Lado, Confirmacao>>;
  /** sobe a cada mudança (o cliente ignora plano mais velho que o que já tem) */
  versao: number;
}
export const planoVazio = (): PlanoVivo => ({ itens: [], fase: "construindo", confirmacoes: {}, versao: 0 });

/** decisões (aprovado/não aprovado) não pedem responsável nem prazo; entregas e deveres pedem */
const pedePrazo = (i: Pick<ItemPlano, "natureza">) => i.natureza === "entrega" || i.natureza === "dever";
/** o que falta num item para ele valer (as perguntas que o sistema faz antes de fechar) */
export function faltasDoItem(i: ItemPlano): Campo5W2H[] {
  const f: Campo5W2H[] = [];
  if (!i.o_que.trim()) f.push("o_que");
  if (pedePrazo(i) && !i.quem.trim()) f.push("quem");
  if (pedePrazo(i) && !/^\d{4}-\d{2}-\d{2}$/.test(i.quando)) f.push("quando");
  return f;
}
/** quantos dos 7 campos estão preenchidos (para a barrinha de "5W2H completo") */
export const preenchidos = (i: ItemPlano) => CAMPOS_5W2H.filter((c) => String(i[c.k] ?? "").trim()).length;

export function perguntasDaRevisao(p: PlanoVivo): { id: string; texto: string }[] {
  return p.itens.flatMap((i) => {
    const f = faltasDoItem(i);
    if (!f.length) return [];
    const perg = f.map((k) => CAMPOS_5W2H.find((c) => c.k === k)!.pergunta.toLowerCase().replace("?", "")).join(" e ");
    return [{ id: i.id, texto: `“${i.o_que.trim() || "item sem descrição"}”: ${perg}?` }];
  });
}

const limpa = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const ETAPAS: Etapa[] = ["proximo_passo", "proxima_etapa"];
const NATUREZAS: Natureza[] = ["entrega", "dever", "aprovado", "nao_aprovado"];
function normalizarItem(x: Record<string, unknown>, base?: ItemPlano): Omit<ItemPlano, "id" | "autor"> {
  const v = (k: Campo5W2H, n: number) => (k in x ? limpa(x[k], n) : base?.[k] ?? "");
  const quando = "quando" in x ? (/^\d{4}-\d{2}-\d{2}$/.test(String(x.quando)) ? String(x.quando) : "") : base?.quando ?? "";
  return {
    o_que: v("o_que", 300), quem: v("quem", 80), quando, como: v("como", 400), por_que: v("por_que", 300), onde: v("onde", 120), quanto: v("quanto", 120),
    etapa: ETAPAS.includes(x.etapa as Etapa) ? (x.etapa as Etapa) : base?.etapa ?? "proximo_passo",
    natureza: NATUREZAS.includes(x.natureza as Natureza) ? (x.natureza as Natureza) : base?.natureza ?? "entrega",
  };
}

export type AcaoPlano =
  | { a: "add"; item: Record<string, unknown> }
  | { a: "editar"; id: string; item: Record<string, unknown> }
  | { a: "remover"; id: string }
  | { a: "revisar" }
  | { a: "confirmar" }
  | { a: "reabrir" };
export interface Quem { id: string; nome: string; lado: Lado }
export type Resultado = { ok: true; plano: PlanoVivo } | { ok: false; erro: string; perguntas?: { id: string; texto: string }[] };

/**
 * Aplica uma ação. Equipe (quem conduz) constrói e edita tudo; o convidado pode propor itens e editar os que propôs.
 * Revisar só passa sem pendências (senão devolve as perguntas). Confirmar só na revisão; os dois lados → confirmado.
 */
export function aplicar(p: PlanoVivo, acao: AcaoPlano, quem: Quem, novoId: () => string, agora = new Date().toISOString()): Resultado {
  const equipe = quem.lado === "equipe";
  const mudou = (itens: ItemPlano[]): Resultado => ({ ok: true, plano: { itens, fase: p.fase === "confirmado" || p.fase === "revisao" ? "revisao" : "construindo", confirmacoes: {}, versao: p.versao + 1 } });
  switch (acao.a) {
    case "add": {
      if (p.itens.length >= 60) return { ok: false, erro: "O plano já tem 60 itens." };
      const it = normalizarItem(acao.item ?? {});
      if (!it.o_que) return { ok: false, erro: "Escreva o que será feito." };
      return mudou([...p.itens, { ...it, id: novoId(), autor: { id: quem.id, nome: quem.nome, lado: quem.lado } }]);
    }
    case "editar": {
      const atual = p.itens.find((i) => i.id === acao.id);
      if (!atual) return { ok: false, erro: "Item não encontrado." };
      if (!equipe && atual.autor.id !== quem.id) return { ok: false, erro: "Só quem conduz a reunião edita este item." };
      const it = normalizarItem(acao.item ?? {}, atual);
      if (!it.o_que) return { ok: false, erro: "O item precisa dizer o que será feito." };
      return mudou(p.itens.map((i) => (i.id === acao.id ? { ...atual, ...it } : i)));
    }
    case "remover": {
      const atual = p.itens.find((i) => i.id === acao.id);
      if (!atual) return { ok: false, erro: "Item não encontrado." };
      if (!equipe && atual.autor.id !== quem.id) return { ok: false, erro: "Só quem conduz a reunião remove este item." };
      return mudou(p.itens.filter((i) => i.id !== acao.id));
    }
    case "revisar": {
      if (!equipe) return { ok: false, erro: "Quem conduz a reunião abre a revisão." };
      if (!p.itens.length) return { ok: false, erro: "O plano ainda está vazio." };
      const perguntas = perguntasDaRevisao(p);
      if (perguntas.length) return { ok: false, erro: "Antes de fechar, falta definir:", perguntas };
      return { ok: true, plano: { ...p, fase: "revisao", confirmacoes: {}, versao: p.versao + 1 } };
    }
    case "confirmar": {
      if (p.fase !== "revisao") return { ok: false, erro: "A revisão ainda não foi aberta." };
      const confirmacoes = { ...p.confirmacoes, [quem.lado]: { nome: quem.nome, em: agora } };
      const ambos = !!confirmacoes.equipe && !!confirmacoes.convidado;
      return { ok: true, plano: { ...p, confirmacoes, fase: ambos ? "confirmado" : "revisao", versao: p.versao + 1 } };
    }
    case "reabrir": {
      if (!equipe) return { ok: false, erro: "Quem conduz a reunião reabre o plano." };
      return { ok: true, plano: { ...p, fase: "construindo", confirmacoes: {}, versao: p.versao + 1 } };
    }
  }
}

/** Lê o que veio do banco/IA sem confiar no formato. */
export function planoDe(x: unknown): PlanoVivo {
  const o = (x ?? {}) as Partial<PlanoVivo>;
  if (!Array.isArray(o.itens)) return planoVazio();
  return {
    itens: o.itens.filter((i) => i && typeof i === "object" && typeof (i as ItemPlano).id === "string").map((i) => ({ ...normalizarItem(i as never), id: (i as ItemPlano).id, autor: (i as ItemPlano).autor ?? { id: "?", nome: "?", lado: "equipe" } })),
    fase: o.fase === "revisao" || o.fase === "confirmado" ? o.fase : "construindo",
    confirmacoes: o.confirmacoes ?? {}, versao: Number(o.versao) || 0,
  };
}
