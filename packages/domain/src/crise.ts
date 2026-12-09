/**
 * Crise de plataforma (PR-06) e senha no grupo (PR-10) de docs/processos-had.md.
 * Roteiros prontos: a mensagem do cliente escolhe o roteiro, que diz os passos, o prazo e o primeiro texto ao cliente.
 * ponytail: roteiros no código; viram tabela editável quando o time quiser mexer sem deploy.
 */
export interface Roteiro { id: string; titulo: string; gatilho: RegExp; prazo: string; passos: string[]; texto: string }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const ROTEIROS: Roteiro[] = [
  {
    id: "pausa", titulo: "Sem caixa, pausa ou cancelamento (C2)",
    gatilho: /sem caixa|sem dinheiro|caixa (apertad|baix|curt)|nao (vou|vamos) conseguir pagar|(vou|vamos|quero|preciso) (dar uma )?pausa|pausar a (assessoria|consultoria)|volto em (janeiro|fevereiro|marco)|cancelar (a |o )?(assessoria|consultoria|contrato)|encerrar (o )?contrato|nao (vou|vamos) renovar/,
    prazo: "Hoje: conversar antes de qualquer cancelamento.",
    passos: [
      "Ligar ou marcar uma conversa curta: entender se é caixa, momento ou resultado.",
      "Caixa ou momento (dezembro, férias, financiamento): ofertar pausa com data de retorno ou downgrade de plano.",
      "Combinado: pausar o contrato na ficha com a data de retorno; as cobranças do período são ajustadas no PlacePay.",
      "Resultado: chamar o head e rever o plano antes de aceitar o cancelamento.",
      "Cancelamento confirmado: encerrar o contrato (as cobranças futuras param no mesmo dia).",
    ],
    texto: "Entendi, obrigado por avisar com transparência. Antes de qualquer decisão, posso te ligar 10 minutos? Dá para pausar com data de volta ou ajustar o plano para este momento, sem perder o que já construímos.",
  },
  {
    id: "suspensao", titulo: "Suspensão, bloqueio ou pontos de penalidade",
    gatilho: /suspens|bloquead|conta (bloque|restrit|pausad)|penaliza|pontos? de (penalidade|infrac)|reputacao (caiu|vermelh)|advertencia/,
    prazo: "Hoje. O prazo de recurso vem na notificação do marketplace: anote a data no item.",
    passos: [
      "Pedir ao cliente o print ou o e-mail da notificação (sem senha).",
      "Ler o motivo no painel do canal e anotar a data limite do recurso.",
      "Conta curva A: acionar o método C.A.L.M.A. com o head.",
      "Montar o recurso com as evidências (NF, rastreio, fotos) e enviar pelo canal oficial.",
      "Combinar com o cliente o que muda para não repetir e registrar na ficha.",
    ],
    texto: "Recebemos o aviso da sua conta e já estamos tratando como prioridade. O passo agora é ler o motivo no painel e preparar o recurso. Pode mandar aqui o print ou o e-mail da notificação? Não precisa mandar senha.",
  },
  {
    id: "anuncio_marca", titulo: "Anúncio inativado por marca ou originalidade",
    gatilho: /(anuncio|produto)s?.{0,30}(inativ|pausad|remov|derrubad|excluid).{0,40}(marca|original|propriedade|denuncia)|(marca|originalidade|propriedade intelectual|denuncia de marca)/,
    prazo: "Até 2 dias úteis para corrigir ou contestar; o prazo exato está na notificação.",
    passos: [
      "Identificar os anúncios atingidos e o motivo (denúncia de marca, originalidade, catálogo).",
      "Pedir ao cliente a nota de compra ou a autorização da marca.",
      "Corrigir título, fotos e ficha técnica, ou abrir a contestação com os documentos.",
      "Se não houver documento, tirar a marca do anúncio e republicar como genérico quando o canal permitir.",
    ],
    texto: "Vimos que anúncios seus foram inativados por marca ou originalidade. O passo agora é conferir o motivo e corrigir ou contestar. Você tem a nota de compra ou a autorização da marca desses produtos? Se tiver, manda aqui.",
  },
  {
    id: "full", titulo: "Full parado, coleta ou envio",
    gatilho: /\bfull\b|fulfillment|coleta|etiqueta|envio (parad|travad|atrasad)|inbound|agendamento de envio/,
    prazo: "Hoje: cada dia parado no Full é venda perdida.",
    passos: [
      "Ver no painel do Full o status do envio (agendamento, recebimento, divergência).",
      "Conferir NF, etiquetas e quantidade contra o que foi agendado.",
      "Abrir a reclamação no canal com o número do envio quando houver divergência.",
      "Combinar com o cliente o próximo envio e a data.",
    ],
    texto: "Recebemos e já estamos olhando o Full. O passo agora é conferir no painel o status do envio e a nota fiscal. Pode mandar o número do envio ou da coleta?",
  },
  {
    id: "nf_certificado", titulo: "Certificado A1 e nota fiscal",
    gatilho: /certificado|\ba1\b|sefaz|rejeic|(erro|problema|nao (sai|consigo emitir|esta emitindo)).{0,30}(nota|\bnfe?\b)|(nota|\bnfe?\b).{0,20}(nao sai|com erro|rejeitad|travad)/, // pedir a NF do pagamento é financeiro, não crise
    prazo: "Hoje: sem NF válida, venda e Full ficam parados.",
    passos: [
      "Confirmar se o certificado A1 está dentro da validade e instalado no emissor.",
      "Ler a mensagem de rejeição da SEFAZ, se houver.",
      "Se venceu, orientar a renovação com a contabilidade e reinstalar.",
      "Reemitir as notas pendentes e conferir no canal.",
    ],
    texto: "Recebemos. O passo agora é conferir o certificado digital A1 e a mensagem de erro da nota. Pode mandar o print da rejeição? Se o certificado venceu, a renovação é com a sua contabilidade e a gente ajuda a reinstalar.",
  },
  {
    id: "ferias", titulo: "Modo férias ou pausa da loja",
    gatilho: /modo ferias|ferias|pausar (a )?loja|fechar (a )?loja|recesso/,
    prazo: "Antes da data da pausa: anúncios ativos sem estoque viram atraso e reclamação.",
    passos: [
      "Combinar as datas de início e de volta.",
      "Ativar o modo férias (ou pausar os anúncios) em cada canal.",
      "Conferir pedidos em aberto antes da pausa.",
      "Marcar na agenda a reativação e conferir no dia da volta.",
    ],
    texto: "Combinado! O passo agora é acertar as datas: de quando até quando a loja fica pausada? Antes de pausar, vamos conferir os pedidos em aberto.",
  },
  {
    id: "cnpj", titulo: "Troca de CNPJ",
    gatilho: /(troca|mudanca|trocar|mudar|novo).{0,20}cnpj|cnpj novo/,
    prazo: "Planejar antes da troca: a migração pode exigir conta nova em alguns canais.",
    passos: [
      "Confirmar com o suporte de cada canal se a troca é na mesma conta ou exige conta nova.",
      "Levantar o que se perde (reputação, histórico) e combinar por escrito com o cliente.",
      "Atualizar dados fiscais, certificado A1 e emissor de NF para o CNPJ novo.",
      "Definir a data da virada e conferir os anúncios depois.",
    ],
    texto: "Recebemos. Troca de CNPJ precisa de planejamento: em alguns canais dá para trocar na mesma conta, em outros é conta nova. O passo agora é confirmar isso com cada canal. Qual é a data que você pretende fazer a troca?",
  },
  {
    id: "acesso_perdido", titulo: "Acesso de usuário secundário perdido",
    gatilho: /(perdi|perdemos|sem|nao (tenho|temos|consigo)).{0,20}(acesso|entrar|logar)|usuario secundario|subconta|colaborador.{0,20}(removid|excluid|bloquead)/,
    prazo: "Hoje: sem acesso a operação para.",
    passos: [
      "Pedir ao cliente para conferir os usuários e convites no painel do canal (ele é o dono da conta).",
      "Reenviar o convite de colaborador ou criar a subconta de novo.",
      "Cadastrar o acesso no cofre da ficha do cliente. Nunca no grupo.",
    ],
    texto: "Recebemos. O passo agora é reenviar o acesso de colaborador: no painel do canal, em usuários, confira se o nosso acesso está ativo ou mande um novo convite. Por segurança, não mande senha aqui no grupo.",
  },
];

/** Roteiro da mensagem (o primeiro que bater, na ordem de gravidade). */
export function escolherRoteiro(texto: string): Roteiro | null {
  const t = norm(texto);
  return ROTEIROS.find((r) => r.gatilho.test(t)) ?? null;
}
export const roteiro = (id: string | null | undefined) => ROTEIROS.find((r) => r.id === id) ?? null;

/** PR-10: resposta quando o cliente manda senha no grupo (nunca repete a senha). */
export const TEXTO_SENHA = "Por segurança, apague a mensagem com a senha aqui do grupo e troque essa senha agora. Para a equipe acessar, use a subconta ou o convite de colaborador. Se precisar mesmo de um login, a gente guarda no cofre do sistema, nunca na conversa.";
