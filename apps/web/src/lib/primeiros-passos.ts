/** O passo a passo de quem está começando. Cada passo só aparece para quem tem a tela dele (tipo de usuário e perfil). Os nomes entre aspas são os botões da tela: mudou o botão, mude aqui. */
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Me } from "./session";
import { gruposDo } from "@/components/panel/menu";

export interface Passo { id: string; titulo: string; porque: string; como: string[]; aviso?: string; /** rota do menu que a pessoa precisa ter */ tela?: string; /** precisa estar na agenda */ agenda?: boolean; to: (me: Me) => string; botao: string }
const minhaAgenda = (me: Me) => `/especialistas/${me.especialistaId}`;

const PASSOS: Passo[] = [
  { id: "trazer-agenda", titulo: "Traga sua agenda do Google para cá", agenda: true, to: minhaAgenda, botao: "Abrir minha agenda e iCal",
    porque: "Suas reuniões aparecem com o nome e ninguém marca em cima. Almoço, médico e afins ficam só como “Ocupado”.",
    como: ["No computador, abra calendar.google.com. O aplicativo do celular não mostra este link.", "Clique na engrenagem, no alto, e em “Configurações”.", "Na coluna da esquerda, em “Configurações das minhas agendas”, clique na sua agenda.", "Desça até “Integrar agenda” e copie o “Endereço secreto no formato iCal”. Ele termina em .ics.", "Aqui no painel, clique na sua foto e em “Minha agenda, Google e iCal”.", "No bloco “Agenda iCal”, em “2. Agendas de fora”, dê um nome, cole o link e clique em “Conectar”."],
    aviso: "Copie o endereço secreto, não o público: o público só funciona se a agenda for aberta a todos. Não mande esse link para ninguém." },
  { id: "levar-agenda", titulo: "Veja a agenda do painel no seu celular", agenda: true, to: minhaAgenda, botao: "Abrir minha agenda e iCal",
    porque: "As reuniões marcadas aqui aparecem no calendário que você já usa.",
    como: ["Clique na sua foto e em “Minha agenda, Google e iCal”.", "No bloco “Agenda iCal”, em “1. Link da minha agenda”, clique em “Copiar”.", "iPhone: Ajustes › Calendário (nos mais novos, Ajustes › Apps › Calendário) › Contas › Adicionar Conta › Outra › Adicionar Calendário Assinado. Cole o link.", "Google Agenda: no computador, em “Outras agendas”, clique em + e em “Do URL”. Cole o link. Depois ela aparece também no aplicativo.", "Outlook: Calendário › Adicionar calendário › Assinar da Web. Cole o link."],
    aviso: "O Google pode levar algumas horas para mostrar uma reunião nova. Na dúvida, vale o que está no painel." },
  { id: "janelas", titulo: "Diga em que horários você atende", agenda: true, to: minhaAgenda, botao: "Definir meus horários",
    porque: "Os horários livres oferecidos para marcar saem destas faixas.",
    como: ["Clique na sua foto e em “Minha agenda, Google e iCal”.", "Desça até “Janelas de disponibilidade”.", "Em cada dia, clique em “+ faixa”, ajuste o início e o fim e escolha os tipos de compromisso.", "Clique em “Salvar”, no alto da página."] },
  { id: "marcar", titulo: "Marque uma reunião ou bloqueie um horário", agenda: true, to: () => "/agenda/minha", botao: "Abrir Sua agenda",
    porque: "Tudo na agenda: o time enxerga quando você está ocupado.",
    como: ["Abra “Sua agenda” e clique em “Nova reunião”.", "Escolha o tipo, o dia, a duração e a hora, e confirme.", "Para médico, aula ou viagem, use “Bloquear horário” e escreva o motivo."] },
  { id: "registrar", titulo: "Registre a reunião que terminou", agenda: true, to: () => "/agenda/minha", botao: "Ver minhas reuniões",
    porque: "Sem registro, ela fica em vermelho como “Atrasada”. Registrada, vai para “Anteriores”.",
    como: ["Em “Sua agenda”, clique na reunião.", "Clique em “Realizado”. Se o cliente não veio, clique em “Faltou”.", "Se mudou de data, use “Remarcar (mudar dia/hora)”."] },
  { id: "pedir-ajuda", titulo: "Peça ajuda a um especialista", tela: "/escalar", to: () => "/escalar", botao: "Pedir ajuda",
    porque: "Quando o problema do cliente trava, você reserva um horário com quem resolve.",
    como: ["Abra “Pedir ajuda”.", "Escolha o especialista, o contrato do cliente e a duração.", "Escreva qual é o problema em uma frase.", "Escolha um horário livre e clique em “Marcar escalação”. Entra nas duas agendas."] },
  { id: "carteira", titulo: "Cuide da sua carteira", tela: "/carteira", to: () => "/carteira", botao: "Abrir Minha carteira",
    porque: "Quem precisa de atenção aparece primeiro: tarefa atrasada ou sem próxima reunião.",
    como: ["Abra “Minha carteira” e clique em um seller para ver a ficha.", "Na aba “Lições e tarefas”, clique em “Concluir” no que já foi feito."] },
  { id: "atendimento", titulo: "Responda a fila de atendimento", tela: "/atendimento", to: () => "/atendimento", botao: "Abrir a fila",
    porque: "Cada mensagem de cliente tem dono e prazo. O número no sino é o que está atrasado.",
    como: ["Abra “Fila de atendimento” e comece pela aba “Para responder”.", "Na aba “Falta resolver”, clique em “Resolvido” quando terminar.", "Se a mensagem não pede resposta, clique em “Não precisa”."] },
  { id: "proposta", titulo: "Monte uma proposta", tela: "/propostas", to: () => "/propostas", botao: "Abrir o gerador",
    porque: "O cliente recebe uma página com a história, os valores e o aceite.",
    como: ["Abra “Gerador de proposta” e preencha “Cliente e produto” e “Valores”.", "Em “História inicial”, escreva só o que o cliente contou.", "Gere o link e copie para mandar ao cliente."] },
  { id: "cobranca", titulo: "Gere um link de pagamento", tela: "/placepay", to: () => "/placepay", botao: "Abrir Cobranças",
    porque: "Pix, cartão e parcelas no mesmo link.",
    como: ["Abra “Cobranças” e clique em “Novo link de pagamento”.", "Preencha o cliente e o valor e mande o link."] },
  { id: "gravar", titulo: "Marque uma gravação", tela: "/gravar", to: () => "/gravar", botao: "Marcar gravação",
    porque: "Você escolhe a data e vê quem está livre nela, sem bater com reunião.",
    como: ["Abra “Gravar conteúdo” e escolha a data e a duração.", "Em “Livres neste dia”, clique na pessoa e no horário.", "Escreva o título e clique em “Marcar gravação”. A pessoa vê na agenda dela."] },
  { id: "equipe", titulo: "Acompanhe a agenda da equipe", tela: "/agenda", to: () => "/agenda", botao: "Abrir o Multicalendário",
    porque: "Cada linha é uma pessoa: dá para ver quem está ocupado e onde sobra horário.",
    como: ["Abra “Multicalendário” e use os filtros para ver um grupo.", "Clique em um compromisso para ver os detalhes.", "Clique no nome da pessoa para abrir a semana dela."] },
  { id: "datas", titulo: "Veja as datas importantes", tela: "/datas-importantes", to: () => "/datas-importantes", botao: "Ver as datas",
    porque: "Black Friday, Dia das Mães e as datas dos canais, para planejar com antecedência.",
    como: ["Elas aparecem no Hoje e na agenda, com o ícone da situação. Clique para ver os detalhes.", "Em “Nova data” você cria as suas: médico, filhos, viagem, entrega de projeto. Só você e a sua liderança veem, e o lembrete chega no sininho."] },
  { id: "aulas", titulo: "Assista às suas aulas", tela: "/aprender", to: () => "/aprender", botao: "Abrir Minhas aulas",
    porque: "O conteúdo separado para você.",
    como: ["Abra “Minhas aulas” e escolha um curso.", "A aula só conclui com 85% do vídeo assistido, sem pular."] },
];

export function passosDe(me: Me): Passo[] {
  const telas = new Set(gruposDo(me).flatMap((g) => g.abas.map((a) => (a.to === "/agenda" && a.label !== "Multicalendário" ? "sua-agenda" : a.to))));
  return PASSOS.filter((p) => (!p.agenda || !!me.especialistaId) && (!p.tela || telas.has(p.tela)));
}
export const usePrimeirosPassos = (ligado = true) => useQuery({ queryKey: ["primeiros-passos"], enabled: ligado, queryFn: () => api.get<{ feitos: string[]; falta_inicio?: boolean }>("/api/primeiros-passos") });
