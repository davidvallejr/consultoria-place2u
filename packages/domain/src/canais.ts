/**
 * Conversa da equipe dentro do sistema (docs/comunicacao-interna.md). Aqui fica o que não depende de banco:
 * os assuntos fixos, os prazos de um pedido, quando cobrar e o que não pode ser escrito numa conversa.
 */
import { minutosUteisEntre, somarMinutosUteis } from "./atendimento.ts";

/** conversas que não são de um cliente. Poucas de propósito: o resto da conversa mora no cliente. */
export const ASSUNTOS = [
  { id: "geral", label: "Geral", dica: "Avisos e combinados da equipe" },
  { id: "vendas", label: "Análises para venda", dica: "O comercial pede análise de conta, de mercado ou um caso parecido" },
  { id: "tecnico", label: "Dúvidas técnicas", dica: "Regra de marketplace, ferramenta, erro de plataforma" },
  { id: "administrativo", label: "Contratos e financeiro", dica: "Contrato, cobrança, nota e acesso. Nada pessoal: todos da equipe leem" },
] as const;
export type Assunto = (typeof ASSUNTOS)[number]["id"];
export const ehAssunto = (c: string): c is Assunto => ASSUNTOS.some((a) => a.id === c);

/** mensagem = conversa · pedido = alguém precisa fazer (dono e prazo) · decisao = o que ficou combinado */
export const TIPOS_MSG = ["mensagem", "pedido", "decisao"] as const;
export type TipoMsg = (typeof TIPOS_MSG)[number];

const DIA_UTIL_H = 9;
export const PRAZOS = [
  { horas: 2, label: "2 horas úteis" }, { horas: DIA_UTIL_H, label: "1 dia útil" },
  { horas: 3 * DIA_UTIL_H, label: "3 dias úteis" }, { horas: 5 * DIA_UTIL_H, label: "1 semana" },
] as const;
export const vencimento = (agora: Date, horasUteis: number) => somarMinutosUteis(agora, horasUteis * 60);

/** 0 no prazo · 1 venceu (dono e quem pediu) · 2 venceu há mais de 1 dia útil (a gestão entra) */
export function nivelCobranca(prazo: Date, agora: Date): 0 | 1 | 2 {
  if (agora <= prazo) return 0;
  return minutosUteisEntre(prazo, agora) > DIA_UTIL_H * 60 ? 2 : 1;
}

/** "senha: abc123", "senha é abc123" ou um texto solto com cara de senha (Loja2026@). Links e e-mails não contam. */
export function temSenha(texto: string): boolean {
  if (/\b(senha|password)(\s*[:=]\s*|\s+(é|eh)\s+)\S{4,}/i.test(texto)) return true;
  return texto.split(/\s+/).some((p) => !/^https?:\/\//i.test(p) && !/^\S+@[\w-]+\.[\w.-]+$/.test(p)
    && /^[\w@#$!%&*.-]{8,40}$/.test(p) && /[a-z]/i.test(p) && /\d/.test(p) && /\w[@#$!%&*]/.test(p));
}

/** Onde falar o quê (docs/estrutura-comunicacao-interna.md). Aparece na tela Conversa da equipe. */
export const GUIA: { quando: string; onde: string }[] = [
  { quando: "Assunto de um cliente", onde: "Conversa do cliente, aqui ou na aba Equipe da ficha" },
  { quando: "Alguém precisa fazer algo", onde: "Pedido, com uma pessoa e um prazo" },
  { quando: "Ficou combinado", onde: "Decisão, que fica no topo da conversa" },
  { quando: "Resposta para o cliente", onde: "WhatsApp, pela fila de atendimento" },
  { quando: "Resumo de reunião", onde: "Registro do encontro, na ficha do cliente" },
  { quando: "Senha ou acesso", onde: "Cofre, na aba Acesso da ficha do cliente" },
  { quando: "Conta suspensa, reputação caindo ou cliente querendo sair", onde: "Ligue para o head e abra um Pedido de 2 horas na conversa do cliente" },
  { quando: "Assunto pessoal ou contrato de um parceiro", onde: "Direto com a gestão, nunca aqui" },
];

/** Passagens prontas: preenchem o pedido. `quem` é a função que costuma fazer; a pessoa é sempre escolhida por quem pede. */
export const PASSAGENS: { id: string; canal: "cliente" | Assunto; label: string; quem: string; horas: (typeof PRAZOS)[number]["horas"]; texto: string }[] = [
  { id: "contrato", canal: "cliente", label: "1. Conferir o contrato", quem: "administrativo", horas: 2, texto: "Conferir o contrato: assinado, valor, duração e marketplace iguais ao que foi vendido.\nO que foi prometido na venda: " },
  { id: "consultor", canal: "cliente", label: "2. Definir o consultor", quem: "head", horas: 9, texto: "Contrato assinado e conferido. Definir o consultor e o reserva.\nCanal e momento da conta: " },
  { id: "boas_vindas", canal: "cliente", label: "3. Abrir o grupo e dar boas-vindas", quem: "CS", horas: 9, texto: "Abrir o grupo do WhatsApp, ligar ao cliente no sistema e apresentar o consultor e o reserva.\nConsultor: " },
  { id: "acessos", canal: "cliente", label: "4. Testar os acessos", quem: "consultor", horas: 9, texto: "Acessos no cofre. Entrar em cada um e dizer o que falta." },
  { id: "primeira_reuniao", canal: "cliente", label: "5. Marcar a 1ª reunião", quem: "consultor", horas: 9, texto: "Marcar a 1ª reunião e confirmar com o cliente no grupo.\nObjetivo do cliente: \nO que mais preocupa: \nJá vende? Quanto por mês: " },
  { id: "risco", canal: "cliente", label: "Cliente em risco", quem: "head", horas: 2, texto: "Cliente em risco.\nO que aconteceu: \nO que o cliente disse: \nO que já foi feito: " },
  { id: "sem_resposta", canal: "cliente", label: "Cliente sem responder", quem: "CS", horas: 9, texto: "Cliente sem responder há 7 dias ou mais. Ligar e registrar aqui o que ele disse.\nÚltimo contato: " },
  { id: "cobranca", canal: "cliente", label: "Conferir uma cobrança", quem: "financeiro", horas: 9, texto: "Conferir a cobrança e responder aqui antes de falar com o cliente.\nO que o cliente questiona: " },
  { id: "troca", canal: "cliente", label: "Trocar o consultor", quem: "consultor novo", horas: 9, texto: "Assumir a conta: ler as decisões desta conversa e falar com o cliente.\nMotivo da troca: \nO que está em andamento: \nPróxima reunião: " },
  { id: "renovacao", canal: "cliente", label: "Renovar ou encerrar", quem: "CS", horas: 27, texto: "Contrato perto do fim. Conversar com o cliente e registrar a decisão: renova ou encerra.\nO que já foi entregue: " },
  { id: "encerrar", canal: "cliente", label: "Encerrar o contrato", quem: "administrativo", horas: 9, texto: "Encerrar no sistema, parar as cobranças e pedir ao cliente que retire os nossos acessos.\nData final combinada: " },
  { id: "analise", canal: "vendas", label: "Análise de conta ou mercado", quem: "consultor", horas: 9, texto: "Análise para uma reunião de venda.\nProduto: \nMarketplaces: \nJá vende? Quanto por mês: \nDia da reunião: \nO que preciso saber: " },
  { id: "caso", canal: "vendas", label: "Caso parecido", quem: "consultor", horas: 9, texto: "Preciso de um caso parecido. Procure antes nesta conversa.\nSegmento: \nMarketplace: \nDia da reunião: " },
  { id: "duvida", canal: "tecnico", label: "Dúvida técnica", quem: "head", horas: 2, texto: "Marketplace ou ferramenta: \nO que acontece: \nO que já tentei: " },
];
export const passagensDe = (canal: string) => PASSAGENS.filter((p) => p.canal === (ehAssunto(canal) ? canal : "cliente"));
