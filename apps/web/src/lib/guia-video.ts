/**
 * A explicação do painel em vídeo: dez cenas em que David do Valle apresenta cada parte, com a voz que ele gravou. Cada cena tem o vídeo (public/guia/video),
 * a tela que aparece ao lado dele (public/guia/telas, ou uma das duas desenhadas no próprio componente) e as falas, com o ponto
 * do vídeo em que cada uma termina, para a legenda acompanhar.
 *
 * O vídeo traz a imagem na metade de cima e a máscara na de baixo: é o que deixa ele sem fundo (ver components/guia/Apresentacao.tsx).
 * O som é a gravação dele e o vídeo foi acertado no tempo dela. Os cortes foram medidos nas pausas da gravação: gravou de novo, meça de novo.
 */
export type Foco = [x: number, y: number, larg: number, alt: number];
/** a tela ao lado dele: uma captura de 800 por 600 ou uma das duas desenhadas (o cartaz de abertura e a conversa no WhatsApp) */
export interface TelaGuia { tipo: "img" | "cartaz" | "zap"; src?: string; alt: string; /** partes da tela que uma fala pode destacar */ focos?: Record<string, Foco> }
export interface FalaGuia { t: string; /** qual tela aparece nesta fala */ tela: number; foco?: string }
export interface CenaGuia {
  id: string; titulo: string; telas: TelaGuia[]; falas: FalaGuia[];
  video: { src: string; /** segundos */ dur: number; /** fração do vídeo em que cada fala termina */ cortes: number[]; /** de que lado do palco ele fica */ lado: "esq" | "dir"; /** instante mostrado enquanto está parado */ capa: number };
}

export const CENAS_GUIA: CenaGuia[] = [
  { id: "abertura", titulo: "Boas-vindas",
    video: { src: "/guia/video/c01.mp4", dur: 13.0, cortes: [0.2, 0.51, 0.9846], lado: "esq", capa: 12.16 },
    telas: [{ tipo: "cartaz", alt: "Cartaz com as quatro partes do painel: entrada, conta pronta, encontros e trilha", focos: { partes: [48, 178, 704, 318] } }],
    falas: [
      { t: "Eu sou o David do Valle.", tela: 0 },
      { t: "Vou te mostrar, passo a passo, como este painel funciona.", tela: 0, foco: "partes" },
      { t: "São dois minutos, e no fim você sabe exatamente o que fazer.", tela: 0 },
    ] },
  { id: "perfil", titulo: "Quem representa você",
    video: { src: "/guia/video/c02.mp4", dur: 15.0, cortes: [0.2493, 0.4193, 0.9867], lado: "dir", capa: 14.16 },
    telas: [{ tipo: "img", src: "/guia/telas/perfis.jpg", alt: "Tela de escolha do personagem, com oito perfis", focos: { grade: [150, 122, 500, 402], escolhido: [156, 127, 120, 198] } }],
    falas: [
      { t: "Primeiro, escolha quem representa você.", tela: 0, foco: "grade" },
      { t: "O personagem leva o seu nome.", tela: 0, foco: "escolhido" },
      { t: "E ele evolui junto: de vendedor a analista, consultor do próprio negócio, gestor e empresário.", tela: 0, foco: "grade" },
    ] },
  { id: "cenario", titulo: "Onde o negócio funciona",
    video: { src: "/guia/video/c03.mp4", dur: 18.0, cortes: [0.4833, 0.6667, 0.9889], lado: "esq", capa: 17.85 },
    telas: [{ tipo: "img", src: "/guia/telas/cenarios.jpg", alt: "Tela com quatro cenários: casa, loja física, distribuidora e fábrica", focos: { cartoes: [50, 160, 612, 436] } }, { tipo: "img", src: "/guia/telas/cenario-depois.jpg", alt: "Tela mostrando o negócio organizado, com equipe e equipamentos", focos: { destino: [52, 310, 609, 288] } }],
    falas: [
      { t: "Depois, diga onde o seu negócio funciona hoje: em casa, na loja, na distribuidora ou na fábrica.", tela: 0, foco: "cartoes" },
      { t: "Esse vira o seu cenário.", tela: 0, foco: "cartoes" },
      { t: "Ele começa bagunçado e se organiza a cada fase que você conclui.", tela: 1, foco: "destino" },
    ] },
  { id: "numeros", titulo: "Os números do negócio",
    video: { src: "/guia/video/c04.mp4", dur: 18.0, cortes: [0.415, 0.5, 0.9889], lado: "dir", capa: 17.59 },
    telas: [{ tipo: "img", src: "/guia/telas/numeros.jpg", alt: "Formulário com faturamento, meta, margem, preço, estoque, anúncios e sistema de gestão", focos: { campos: [48, 80, 616, 330] } }],
    falas: [
      { t: "Agora, os números: quanto você fatura, a sua margem, o seu estoque e aonde quer chegar.", tela: 0, foco: "campos" },
      { t: "Pode ser um valor aproximado.", tela: 0, foco: "campos" },
      { t: "O seu consultor recebe um resumo e chega ao primeiro encontro sabendo por onde começar.", tela: 0 },
    ] },
  { id: "conta", titulo: "Conta pronta",
    video: { src: "/guia/video/c05.mp4", dur: 15.0, cortes: [0.286, 0.588, 0.76, 0.9867], lado: "esq", capa: 14.85 },
    telas: [{ tipo: "img", src: "/guia/telas/conta-pronta.jpg", alt: "Lista do que falta para a agenda abrir, com o item de acesso da equipe à conta", focos: { lista: [18, 82, 764, 420], acesso: [18, 216, 764, 96] } }, { tipo: "img", src: "/guia/telas/agenda-abriu.jpg", alt: "Aviso verde no topo: tudo pronto, a agenda abriu", focos: { aviso: [256, 16, 288, 48] } }],
    falas: [
      { t: "Com a entrada concluída, deixe a conta pronta.", tela: 0, foco: "lista" },
      { t: "Convide a nossa equipe como colaboradora da sua conta.", tela: 0, foco: "acesso" },
      { t: "Nunca mande senha por mensagem.", tela: 0, foco: "acesso" },
      { t: "Feito isso, a agenda abre na hora.", tela: 1, foco: "aviso" },
    ] },
  { id: "encontros", titulo: "Seus encontros",
    video: { src: "/guia/video/c06.mp4", dur: 15.0, cortes: [0.2967, 0.7993, 0.9867], lado: "dir", capa: 14.31 },
    telas: [{ tipo: "img", src: "/guia/telas/agenda.jpg", alt: "Agenda com os horários livres do consultor para marcar a reunião", focos: { grade: [20, 180, 760, 388], titulo: [20, 84, 600, 56] } }],
    falas: [
      { t: "Com a agenda aberta, você mesmo escolhe o horário.", tela: 0, foco: "grade" },
      { t: "São pelo menos dois encontros de uma hora por mês, direto com o seu consultor.", tela: 0, foco: "titulo" },
      { t: "Ninguém precisa marcar por você.", tela: 0 },
    ] },
  { id: "trilha", titulo: "Sua trilha",
    video: { src: "/guia/video/c07.mp4", dur: 19.0, cortes: [0.1174, 0.2411, 0.5789, 0.8826, 0.9895], lado: "esq", capa: 18.24 },
    telas: [{ tipo: "img", src: "/guia/telas/trilha.jpg", alt: "Trilha em forma de rua, com caixas de tarefas e o problema da fase", focos: { mapa: [25, 52, 750, 186], caixas: [476, 86, 200, 52], problema: [40, 252, 720, 80], barra: [116, 284, 642, 18] } }],
    falas: [
      { t: "Esta é a sua trilha.", tela: 0, foco: "mapa" },
      { t: "Cada caixa é uma tarefa.", tela: 0, foco: "caixas" },
      { t: "Cada fase tem um problema de dono para resolver, como a bagunça do dia a dia.", tela: 0, foco: "problema" },
      { t: "A barra diminui a cada tarefa concluída.", tela: 0, foco: "barra" },
      { t: "Zerou, a próxima fase abre.", tela: 0 },
    ] },
  { id: "negocio", titulo: "O seu negócio na tela",
    video: { src: "/guia/video/c08.mp4", dur: 12.0, cortes: [0.3633, 0.6892, 0.9833], lado: "dir", capa: 11.85 },
    telas: [{ tipo: "img", src: "/guia/telas/negocio.jpg", alt: "Cenário do negócio com os equipamentos de cada pilar logo abaixo", focos: { equipamentos: [20, 476, 760, 112], preco: [528, 478, 250, 108], cenario: [25, 75, 750, 394] } }],
    falas: [
      { t: "Cada tarefa concluída melhora um equipamento do seu negócio.", tela: 0, foco: "equipamentos" },
      { t: "A calculadora vira tabela de margem e, depois, painel de lucro.", tela: 0, foco: "preco" },
      { t: "Você vê a sua empresa se organizar na tela.", tela: 0, foco: "cenario" },
    ] },
  { id: "lembrete", titulo: "Se você parar",
    video: { src: "/guia/video/c09.mp4", dur: 15.0, cortes: [0.3047, 0.7353, 0.9867], lado: "esq", capa: 14.1 },
    telas: [{ tipo: "zap", alt: "Exemplo de conversa no WhatsApp: o sistema lembra do que falta e responde uma dúvida", focos: { lembrete: [22, 82, 560, 170], duvida: [428, 260, 350, 76], resposta: [22, 340, 560, 144] } }],
    falas: [
      { t: "Se você parar, o sistema te lembra, pelo Whats, do que falta.", tela: 0, foco: "lembrete" },
      { t: "Travou em algum passo? Responda a mensagem ou toque em Peça ajuda.", tela: 0, foco: "resposta" },
      { t: "Uma pessoa da equipe entra quando for preciso.", tela: 0 },
    ] },
  { id: "fim", titulo: "Comece agora",
    video: { src: "/guia/video/c10.mp4", dur: 11.0, cortes: [0.1927, 0.6782, 0.9818], lado: "dir", capa: 10.2 },
    telas: [{ tipo: "img", src: "/guia/telas/fim.jpg", alt: "Tela final da entrada: sua operação começa agora", focos: { titulo: [52, 247, 500, 50], botao: [52, 407, 140, 46] } }],
    falas: [
      { t: "É isso.", tela: 0 },
      { t: "O caminho está na tela, e o próximo passo é sempre um só.", tela: 0, foco: "titulo" },
      { t: "Sua operação começa agora.", tela: 0, foco: "botao" },
    ] },
];

/** a explicação inteira, em segundos */
export const DURACAO_GUIA = CENAS_GUIA.reduce((a, c) => a + c.video.dur, 0);
