/**
 * Seed MFIT (só desenvolvimento, idempotente): enriquece os 4 clientes de demonstração com nível, "onde paramos", canais,
 * temas já abordados, 6 diagnósticos por canal (evolução), planos aprovados completos nas reuniões realizadas, lição de casa
 * (parte feita, parte atrasada), tarefas para equipe/sistema e anotações na próxima reunião. Roda sozinho (`npm run seed:mfit`)
 * ou no fim do seed-demo.
 */
import { addDaysIso, todaySP, temas as T } from "@place2u/domain";
import { sql } from "./db.ts";

type Row = Record<string, any>;
const hoje = todaySP();
const DEMO: Record<string, { nivel: string; canais: string[]; onde: string; feitos: string[]; base: { vendas: number; rep: number; anuncios: number; acos: number; nota: number }; tendencia: number; anot: string }> = {
  "Acme Importados": { nivel: "intermediario", canais: ["ML"], onde: "Anúncios revisados e fotos novas no ar. Mercado Ads ligado com R$ 300/mês de teste; falta ajustar ACOS por produto e montar os kits.", feitos: ["i12", "i14", "m01", "m07"], base: { vendas: 32000, rep: 62, anuncios: 95, acos: 22, nota: 6 }, tendencia: 1, anot: "Cobrar o catálogo atualizado e mostrar a Central de Promoções (campanha de Natal)." },
  "Bella Casa Decor": { nivel: "iniciante", canais: ["SHO", "ML"], onde: "Loja na Shopee criada com 18 produtos. Ainda sem nota fiscal eletrônica; precificação feita na planilha básica.", feitos: ["i06", "i11", "i13"], base: { vendas: 6500, rep: 70, anuncios: 18, acos: 0, nota: 5 }, tendencia: 1, anot: "Ensinar frete grátis da Shopee e revisar as capas dos produtos." },
  "TechShop BR": { nivel: "avancado", canais: ["ML", "AMZ"], onde: "Full rodando para a curva A; campanhas de Ads segmentadas por margem. Próximo bloco: unit economics por SKU e preparação da Black Friday.", feitos: ["m07", "m09", "m19", "a01", "a04"], base: { vendas: 180000, rep: 88, anuncios: 420, acos: 11, nota: 8 }, tendencia: 1, anot: "Fechar as metas da Black Friday e o orçamento extra de Ads." },
  "Vida Pet": { nivel: "intermediario", canais: ["ML"], onde: "Reputação caiu para amarelo por atraso de despacho; reclamações abertas. Plano de recuperação em andamento, Ads pausado.", feitos: ["i21", "m13", "m14"], base: { vendas: 41000, rep: 80, anuncios: 140, acos: 15, nota: 7 }, tendencia: -1, anot: "Checar se os atrasos pararam e as 3 mediações foram resolvidas antes de religar o Ads." },
};
const LICAO = ["Subir fotos novas dos 10 anúncios principais", "Cadastrar o kit com 3 unidades", "Responder as perguntas pendentes em até 2 h", "Enviar a planilha de custos por produto", "Ativar o frete grátis nos produtos acima de R$ 79"];
const PASSOS = [{ titulo: "Montar a campanha de Mercado Ads por curva", responsavel: "especialista", prazo_dias: 7 }, { titulo: "Cadastrar os 20 anúncios do catálogo novo", responsavel: "equipe", prazo_dias: 10 }, { titulo: "Aplicar os preços da planilha nos anúncios", responsavel: "sistema", prazo_dias: 2 }];

let n = 0;
for (const [empresa, d] of Object.entries(DEMO)) {
  const [cl] = await sql<Row[]>`SELECT id FROM clientes WHERE empresa = ${empresa}`;
  if (!cl) continue;
  const feitos = Object.fromEntries(d.feitos.map((id, i) => [id, addDaysIso(hoje, -70 + i * 14)]));
  await sql`UPDATE clientes SET nivel = ${d.nivel}, onde_paramos = coalesce(onde_paramos, ${d.onde}), temas_feitos = ${sql.json(feitos)} || temas_feitos WHERE id = ${cl.id}`;
  const contratos = await sql<Row[]>`SELECT id, tipo, especialista_id FROM contratos WHERE cliente_id = ${cl.id} AND status IN ('ativo','pendente') ORDER BY criado_em`;
  for (const k of contratos) {
    await sql`UPDATE contratos SET canais = ${d.canais} WHERE id = ${k.id} AND cardinality(canais) = 0`;
    // 6 diagnósticos a cada 14 dias no canal principal: tendência de alta (ou de queda) com um pouco de ruído
    for (let i = 0; i < 6; i++) {
      const f = 1 + d.tendencia * 0.06 * i + ((i * 7) % 3 - 1) * 0.02;
      const dia = addDaysIso(hoje, -70 + i * 14);
      await sql`INSERT INTO diagnosticos (contrato_id, canal, vendas, reputacao, anuncios, acos, nota, observacao, registrado_em)
        SELECT ${k.id}, ${d.canais[0]}, ${Math.round(d.base.vendas * f)}, ${Math.max(0, Math.min(100, Math.round(d.base.rep + d.tendencia * 3 * i)))}, ${Math.round(d.base.anuncios * (1 + 0.04 * i))}, ${d.base.acos ? Number((d.base.acos * (1 - d.tendencia * 0.05 * i)).toFixed(1)) : null}, ${Math.max(0, Math.min(10, d.base.nota + Math.round(d.tendencia * i / 2)))}, ${i === 5 ? (d.tendencia > 0 ? "Melhor quinzena do período." : "Reputação em queda; priorizar o despacho.") : null}, ${dia}
        WHERE NOT EXISTS (SELECT 1 FROM diagnosticos WHERE contrato_id = ${k.id} AND canal = ${d.canais[0]} AND registrado_em = ${dia})`;
    }
    // contrato sem reunião passada: cria uma realizada há 12 dias para ter histórico
    await sql`INSERT INTO eventos (especialista_id, tipo, titulo, inicio, fim, contrato_id, cliente_id, origem, status, confirmacao)
      SELECT ${k.especialista_id}, 'reuniao_cliente', ${`Reunião · ${empresa}`}, ${addDaysIso(hoje, -12)}::date + time '10:00' AT TIME ZONE 'America/Sao_Paulo', ${addDaysIso(hoje, -12)}::date + time '11:00' AT TIME ZONE 'America/Sao_Paulo', ${k.id}, ${cl.id}, 'painel', 'realizado', 'confirmado'
      WHERE NOT EXISTS (SELECT 1 FROM eventos WHERE contrato_id = ${k.id} AND inicio < now() AND status IN ('realizado','marcado'))`;
    // reuniões realizadas sem plano: gravação pronta + plano aprovado completo + lição de casa (metade feita, uma atrasada)
    const reunioes = await sql<Row[]>`SELECT ev.id, ev.inicio FROM eventos ev LEFT JOIN planos p ON p.evento_id = ev.id WHERE ev.contrato_id = ${k.id} AND ev.status IN ('realizado','marcado') AND ev.fim < now() AND p.id IS NULL ORDER BY ev.inicio`;
    for (const [j, ev] of reunioes.entries()) {
      await sql`INSERT INTO gravacoes (evento_id, fonte, arquivo_url, transcricao, transcricao_em, status) VALUES (${ev.id}, 'upload', '/files/gravacoes/demo.mp4', ${`Transcrição de demonstração (${empresa}): revisamos os anúncios, o cliente ficou de ${LICAO[j % LICAO.length].toLowerCase()} e combinamos ${PASSOS[0].titulo.toLowerCase()}.`}, now(), 'pronta') ON CONFLICT (evento_id) DO NOTHING`;
      const licao = [LICAO[j % LICAO.length], LICAO[(j + 1) % LICAO.length]];
      const nota = d.tendencia > 0 ? 62 + j * 8 : 70 - j * 12;
      const [p] = await sql<Row[]>`INSERT INTO planos (evento_id, contrato_id, resumo, decisoes, proximos_passos, licao_de_casa, onde_paramos, pontos_positivos, pontos_atencao, temas_abordados, temas_proxima, termometro, aprovado_em, aprovado_por)
        VALUES (${ev.id}, ${k.id}, ${`• Revisamos os anúncios de pior conversão e definimos as fotos novas.\n• ${d.canais[0] === "SHO" ? "Configuramos o frete grátis da Shopee" : "Ajustamos o orçamento do Mercado Ads"}.\n• O cliente ficou de ${licao[0].toLowerCase()}.`},
          ${sql.json(["Trocar as fotos principais", "Testar campanha por curva"])}, ${sql.json(k.tipo === "assessoria" ? PASSOS : PASSOS.slice(0, 1))}, ${sql.json(licao)}, ${d.onde},
          ${sql.json(["Entregou a lição de casa anterior", "Engajado: perguntou sobre os próximos passos"])}, ${sql.json(d.tendencia > 0 ? ["Ainda não emite nota em todos os pedidos"] : ["Reputação em queda por atraso de despacho", "Adiou duas vezes o envio da planilha"])},
          ${d.feitos.slice(0, 2 + j)}, ${sql.json(d.feitos.slice(2 + j, 4 + j).map((id) => ({ id, motivo: "Evolução do que foi visto" })))},
          ${sql.json({ nota, leitura: nota >= 60 ? "vendendo" : nota >= 40 ? "neutro" : "perdendo", sinais: ["Pediu para marcar a próxima"], riscos: d.tendencia > 0 ? [] : ["Citou proposta de outra assessoria"], objecoes: [] })}, ${ev.inicio}, (SELECT id FROM usuarios WHERE papel = 'admin' LIMIT 1))
        ON CONFLICT (evento_id) DO NOTHING RETURNING id`;
      if (!p) continue;
      const base = String(ev.inicio instanceof Date ? ev.inicio.toISOString() : ev.inicio).slice(0, 10);
      await sql`INSERT INTO tarefas (contrato_id, plano_id, titulo, responsavel, prazo, status, concluida_em) VALUES
        (${k.id}, ${p.id}, ${licao[0]}, 'cliente', ${addDaysIso(base, 7)}, 'feita', ${addDaysIso(base, 5)}),
        (${k.id}, ${p.id}, ${licao[1]}, 'cliente', ${addDaysIso(base, 7)}, ${j === reunioes.length - 1 && d.tendencia < 0 ? "aberta" : "feita"}, ${j === reunioes.length - 1 && d.tendencia < 0 ? null : addDaysIso(base, 6)})`;
      for (const ps of k.tipo === "assessoria" ? PASSOS : PASSOS.slice(0, 1)) await sql`INSERT INTO tarefas (contrato_id, plano_id, titulo, responsavel, prazo) VALUES (${k.id}, ${p.id}, ${ps.titulo}, ${ps.responsavel}, ${addDaysIso(base, ps.prazo_dias)})`;
      n++;
    }
    // anotação na próxima reunião marcada
    await sql`UPDATE eventos SET anotacoes = ${d.anot} WHERE id = (SELECT id FROM eventos WHERE contrato_id = ${k.id} AND status = 'marcado' AND inicio > now() AND anotacoes IS NULL ORDER BY inicio LIMIT 1)`;
  }
}
// estilo MFIT: frente de trabalho e checklist de passos em toda tarefa dos clientes de demonstração (idempotente: só onde falta)
const PASSOS_POR_TITULO: Record<string, string[]> = {
  "Subir fotos novas dos 10 anúncios principais": ["Abrir Vendas → Anúncios e ordenar por visitas", "Baixar as fotos novas da pasta compartilhada", "Trocar a foto principal (fundo branco, sem texto)", "Conferir no celular como o anúncio ficou"],
  "Cadastrar o kit com 3 unidades": ["Criar anúncio novo a partir do produto", "Título: produto + 'kit 3 unidades'", "Preço = 3× custo + margem de kit (planilha)", "Estoque do kit = estoque ÷ 3"],
  "Responder as perguntas pendentes em até 2 h": ["Ativar a notificação de perguntas no app", "Usar as respostas prontas da Place2u", "Checar perguntas às 9h, 13h e 17h"],
  "Enviar a planilha de custos por produto": ["Baixar o modelo da planilha", "Preencher custo, frete e imposto por SKU", "Mandar pelo link do cliente ou WhatsApp"],
  "Ativar o frete grátis nos produtos acima de R$ 79": ["Central do Vendedor → Marketing → Frete grátis", "Selecionar os produtos acima de R$ 79", "Conferir a margem depois da taxa"],
  "Montar a campanha de Mercado Ads por curva": ["Separar os anúncios da curva A", "Criar campanha com orçamento diário de teste", "Definir ACOS alvo por produto", "Revisar em 7 dias"],
  "Cadastrar os 20 anúncios do catálogo novo": ["Receber planilha do cliente", "Cadastrar com ficha técnica completa", "Subir fotos no padrão", "Enviar lista de links ao cliente"],
  "Aplicar os preços da planilha nos anúncios": ["Validar a planilha", "Aplicar via integrador", "Conferir 5 anúncios por amostragem"],
  "Diagnóstico da conta": ["Reputação, métricas e reclamações", "Top 10 anúncios: visitas × conversão", "Entregar o relatório na reunião"],
  "Plano de 90 dias": ["Metas por mês", "Frentes prioritárias", "Validar com o cliente"],
  "Otimização de 10 anúncios": ["Escolher os 10 pela curva ABC", "Título, fotos, ficha técnica", "Medir conversão depois de 14 dias"],
  "Relatório mensal": ["Vendas × meta", "O que foi feito", "Próximos passos"],
};
const demoIds = (await sql<Row[]>`SELECT k.id FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE cl.empresa = ANY(${Object.keys(DEMO)})`).map((r) => r.id);
const pendentes = await sql<Row[]>`SELECT t.id, t.titulo, t.status, cl.nivel, k.canais FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id WHERE t.contrato_id = ANY(${demoIds}) AND (t.frente IS NULL OR t.passos = '[]'::jsonb)`;
for (const t of pendentes) {
  const frente = T.frenteDe(t.titulo, t.nivel, t.canais ?? []) ?? "Gestão";
  const passos = (PASSOS_POR_TITULO[t.titulo] ?? []).map((texto) => ({ texto, feito: t.status === "feita" }));
  await sql`UPDATE tarefas SET frente = coalesce(frente, ${frente}), passos = CASE WHEN passos = '[]'::jsonb THEN ${sql.json(passos)} ELSE passos END, prioridade = CASE WHEN titulo ILIKE '%fotos%' OR titulo ILIKE '%Ads%' THEN 1 ELSE prioridade END WHERE id = ${t.id}`;
}
console.log(`seed MFIT: ${n} plano(s) aprovado(s) criados; nível, onde paramos, diagnósticos e anotações nos clientes de demonstração.`);
if (import.meta.url === `file://${process.argv[1]}`) await sql.end();
