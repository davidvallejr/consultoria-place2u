// Testa a API de verdade, com Postgres descartável e dados fictícios: permissão de clientes, conflito de agenda, falha do
// Google, limite de login e aviso de gravação. Rodar: npm run test:rotas (não toca em banco nem serviço de fora).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { WebSocket } from "ws";

const porta = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const dir = mkdtempSync(join(tmpdir(), "p2u-rotas-")), pgPorta = await porta();
const pg = new EmbeddedPostgres({ databaseDir: join(dir, "pg"), user: "place2u", password: "place2u", port: pgPorta, persistent: false, onLog: () => {}, onError: () => {} });
const filhos = [];
// só o necessário no ambiente: nenhuma chave real da máquina entra no teste
const base = { PATH: process.env.PATH, HOME: dir, DATABASE_URL: `postgres://place2u:place2u@127.0.0.1:${pgPorta}/teste`, JOBS_ENABLED: "false" };
const rodar = (arq, env) => { const p = spawn(process.execPath, ["--import", "tsx", `src/${arq}`], { cwd: "apps/api", env: { ...base, ...env } }); p.log = ""; for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { p.log += d; }); filhos.push(p); return p; };
async function subir(env = {}) {
  const PORT = String(await porta()), B = `http://127.0.0.1:${PORT}`, p = rodar("server.ts", { PORT, PUBLIC_URL: B, ...env });
  for (let i = 0; i < 120; i++) { if (await fetch(`${B}/api/health`).then((r) => r.ok, () => false)) return { B, p }; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`a API não subiu:\n${p.log.slice(-3000)}`);
}
const H = { "content-type": "application/json", "x-requested-with": "place2u" };
// cada cliente entra da internet dele: o limite do link público é por IP, e aqui todos sairiam do mesmo
const deQuem = (caminho) => { const t = /\/public\/c\/([0-9a-f]{6})/.exec(caminho)?.[1]; return t ? { "cf-connecting-ip": t.match(/../g).map((h) => parseInt(h, 16)).join(".").replace(/^/, "9.") } : {}; };
const chamar = async (B, cookie, caminho, metodo = "GET", corpo, extra = {}) => { const r = await fetch(B + caminho, { method: metodo, headers: { ...H, ...deQuem(caminho), ...extra, ...(cookie ? { cookie } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined }); return { s: r.status, j: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] }; };
const entrar = async (B, email) => { const r = await chamar(B, null, "/api/auth/login", "POST", { email, senha: "place2u2026" }); assert.equal(r.s, 200, `login ${email}`); return r.cookie; };
let n = 0; const ok = (t) => { n++; console.log(`✓ ${t}`); };

try {
  await pg.initialise(); await pg.start(); await pg.createDatabase("teste");
  const seed = rodar("seed-demo.ts", {});
  assert.equal(await new Promise((r) => seed.on("close", r)), 0, seed.log);
  const { B } = await subir();
  const c = (...a) => chamar(B, ...a);
  const adm = await entrar(B, "david@place2u.com.br"), con = await entrar(B, "ricardo@place2u.com.br"), mkt = await entrar(B, "marketing@place2u.com.br");

  // ── clientes
  const todos = (await c(adm, "/api/clientes")).j.items, meus = (await c(con, "/api/clientes")).j.items, ks = (await c(adm, "/api/contratos")).j.items;
  const carteira = new Set(ks.filter((k) => k.especialista_nome === "Ricardo").map((k) => k.cliente_id));
  assert.ok(carteira.size && carteira.size < todos.length);
  assert.deepEqual(new Set(meus.map((x) => x.id)), carteira); assert.ok(meus.every((x) => x.link && x.telefone));
  ok("consultor recebe só a própria carteira");
  const sit = await c(adm, "/api/especialistas/agendas/situacao"); assert.equal(sit.s, 200); assert.ok(sit.j.pessoas.length && sit.j.pessoas.every((x) => x.situacao === "nenhuma" && !("url_cifrada" in x)));
  assert.equal((await c(con, "/api/especialistas/agendas/situacao")).s, 403); assert.equal((await c(mkt, "/api/especialistas/agendas/situacao")).s, 403);
  ok("situação das agendas do time é só da gestão");
  const semContato = (xs) => xs.every((x) => Object.keys(x).sort().join() === "empresa,id,nome");
  assert.deepEqual((await c(mkt, "/api/clientes")).j.items, []); assert.deepEqual((await c(mkt, "/api/contratos")).j.items, []);
  ok("Marketing não recebe clientes nem contratos");
  { const F = "/api/fluxos", html = "<!doctype html><title>Teste</title><p>fluxo de teste</p>";
    assert.equal((await c(con, F)).s, 403); assert.equal((await c(mkt, F, "POST", { titulo: "Teste", html })).s, 403); assert.equal((await c(null, F)).s, 401);
    const f = await c(adm, F, "POST", { titulo: "Teste", html }); assert.equal(f.s, 201, JSON.stringify(f.j)); assert.equal((await c(con, `${F}/${f.j.id}`)).s, 403);
    assert.equal((await c(adm, `${F}/${f.j.id}`)).j.html, html); assert.equal((await c(adm, F, "POST", { titulo: "Teste", html: "" })).s, 422); assert.equal((await c(adm, `${F}/nada`)).s, 404);
    assert.ok(!("html" in (await c(adm, F)).j.itens[0])); assert.equal((await c(adm, `${F}/${f.j.id}`, "DELETE")).s, 200); assert.equal((await c(adm, `${F}/${f.j.id}`)).s, 404);
    ok("fluxos visuais: só diretoria e heads guardam, abrem e apagam"); }
  const ricardo = (await c(adm, "/api/permissoes")).j.usuarios.find((u) => u.email === "ricardo@place2u.com.br"), tipo = async (t) => assert.equal((await c(adm, `/api/permissoes/usuarios/${ricardo.id}`, "PATCH", { tipo_uso: t })).s, 200);
  await tipo("closer");
  const visto = (await c(con, "/api/clientes")).j.items, fora = visto.filter((x) => !carteira.has(x.id));
  assert.equal(visto.length, todos.length); assert.ok(fora.length && semContato(fora));
  ok("vendedor escolhe qualquer cliente, mas fora da carteira só vê o nome");
  const db = pg.getPgClient("teste"); await db.connect();
  await db.query("INSERT INTO pp_pedidos (codigo, token, nome, produto, total_centavos, forma, cliente_id) VALUES ('T1', 'teste1', 'Cliente de fora', 'Teste', 10000, 'personalizado', $1)", [fora[0].id]); await db.end();
  const link = async (quem) => (await c(quem, "/api/placepay/clientes")).j.itens.find((i) => i.cliente_id === fora[0].id);
  // foto dos losangos: quem paga não tem login, então o arquivo abre só com o endereço
  { const fd = new FormData(); fd.append("arquivo", new File([Buffer.from("iVBORw0KGgo=", "base64")], "foto.png", { type: "image/png" })); fd.append("categoria", "casa");
    const r = await fetch(`${B}/api/placepay/imagens`, { method: "POST", headers: { "x-requested-with": "place2u", cookie: adm }, body: fd }), j = await r.json(); assert.equal(r.status, 200, JSON.stringify(j));
    const f = await fetch(B + j.arquivo); assert.equal(f.status, 200); assert.equal(f.headers.get("content-type"), "image/png"); ok("cobranças: a foto enviada para os losangos abre no checkout sem login"); }
  assert.ok((await link(adm)).link_painel); assert.equal((await link(con)).link_painel, null); await tipo(null);
  ok("Cobranças não entrega ao vendedor o link do painel de cliente dos outros");
  const alvo = todos[0], velho = alvo.token_publico;
  assert.equal((await c(con, `/api/clientes/${alvo.id}/novo-link`, "POST", {})).s, 403);
  const novo = (await c(adm, `/api/clientes/${alvo.id}/novo-link`, "POST", {})).j.link.split("/c/")[1];
  assert.equal((await c(null, `/api/public/c/${velho}`)).s, 404); assert.equal((await c(null, `/api/public/c/${novo}`)).s, 200);
  ok("link trocado: o antigo para de abrir, o novo abre, e só quem gerencia clientes troca");

  // ── agenda
  const hoje = new Date().toISOString().slice(0, 10), k = (await c(adm, "/api/contratos")).j.items.find((x) => x.especialista_nome === "Ricardo");
  const gente = (await c(adm, `/api/agenda?de=${hoje}&dias=31`)).j.especialistas, outro = gente.find((e) => e.id !== k.especialista_id);
  const de = new Date(Date.now() + 18 * 864e5).toISOString().slice(0, 10), pub = `/api/public/c/${k.token_publico}`;
  const PERFIL = { avatar: { avatar: "aurora" }, base: { base: "casa" }, momento: { momento: "comecando" }, canais: { canais: ["ML"] }, modelo: { modelo: "revenda" }, estrutura: { estrutura: "sozinho" }, estilo: { estilo: "passo" }, negocio: { uf: "SP", nicho: "Casa" }, objetivo: { objetivo: "Vender todo dia com lucro" },
    numeros: { numeros: { faturamento: 10000, margem: null, preco: "chute", estoque: "proprio", ads: 0, erp: "", meta: 50000, indicador: "faturamento" } }, fiscal: { fiscal: { cnpj: "11.222.333/0001-81", inscricao_estadual: "", certificado_a1: "tem", regime: "simples", decisor: "Ana", quem_paga: "Ana" } } };
  /** responde a entrada inteira, um passo por vez, como o cliente faz */
  const completar = async (P, q = "") => { let e = (await c(null, `${P}/onboarding${q}`)).j; for (let i = 0; e.etapa === "perfil" && i < 40; i++) { const x = e.passos.find((y) => !y.feito), r = await c(null, `${P}/onboarding/${x.id}${q}`, "PUT", { valor: PERFIL[x.tipo] ?? { resposta: x.conferir?.certa } }); assert.equal(r.s, 200, `${x.id}: ${JSON.stringify(r.j)}`); e = r.j; } return e; };
  {
    const q = `?contrato=${k.id}`, O = `${pub}/onboarding`, put = (id, valor) => c(null, `${O}/${id}${q}`, "PUT", { valor }), X = `/api/onboarding/cliente/${k.cliente_id}`;
    await c(adm, `${X}/recomecar`, "POST"); // do zero, mesmo que o cliente de teste já tenha tido encontro
    const e = (await c(null, O + q)).j; assert.equal(e.etapa, "perfil"); assert.equal(e.passos[0].tipo, "avatar"); assert.ok(e.passos.some((x) => x.id === "consultoria") !== e.passos.some((x) => x.id === "assessoria"));
    for (const rota of ["slots", "cursos", "relatorio"]) assert.equal((await c(null, `${pub}/${rota}${q}`)).s, 403, rota);
    assert.equal((await c(null, `${pub}/marcar${q}`, "POST", { inicio: new Date(Date.now() + 18 * 864e5).toISOString() })).s, 403);
    assert.equal((await c(null, pub + q)).j.tarefas.length, 0); assert.equal((await c(adm, `${X}/slots`)).s, 409);
    assert.equal((await put("momento", PERFIL.momento)).s, 409); assert.equal((await put("avatar", { avatar: "ninguem" })).s, 422); assert.equal((await put("nao-existe", {})).s, 409);
    assert.equal((await put("avatar", PERFIL.avatar)).j.passos.filter((x) => x.feito).length, 1);
    ok("onboarding: sem terminar, o cliente não marca, não vê plano nem aula, e não pula passo");
    assert.equal((await c(null, `${O}/ajuda${q}`, "POST", { texto: "Não entendi a pergunta" })).s, 201);
    const naLista = async (quem) => (await c(quem, "/api/onboarding/clientes")).j.items, dele = (await naLista(adm)).find((x) => x.cliente_id === k.cliente_id);
    assert.equal(dele.situacao, "andando"); assert.equal(dele.feitos, 1); assert.equal(dele.contatos[0].motivo, "pediu_ajuda"); assert.match(dele.contatos[0].nota, /Não entendi/);
    assert.equal((await c(mkt, "/api/onboarding/clientes")).s, 403); assert.deepEqual(new Set((await naLista(con)).map((x) => x.cliente_id)), carteira);
    assert.equal((await c(con, `${X}/contato`, "POST", { motivo: "outro" })).s, 422); assert.equal((await c(con, `${X}/contato`, "POST", { motivo: "tempo" })).s, 201);
    assert.equal((await c(con, `/api/onboarding/cliente/${fora[0].id}/contato`, "POST", { motivo: "tempo" })).s, 403);
    ok("painel do CS: mostra onde cada um parou e o pedido de ajuda; o consultor só mexe na carteira dele");
    let ult; for (let i = 0; i < 40; i++) { const a = (await c(null, O + q)).j; if (a.etapa !== "perfil") break; ult = a.passos.find((y) => !y.feito); if (ult.conferir) assert.equal((await put(ult.id, { resposta: (ult.conferir.certa + 1) % ult.conferir.opcoes.length })).s, 422); assert.equal((await put(ult.id, PERFIL[ult.tipo] ?? { resposta: ult.conferir?.certa })).s, 200, ult.id); }
    const fim = (await c(null, O + q)).j; assert.notEqual(fim.etapa, "perfil"); const jg = (await c(null, `${pub}/jogo${q}`)).j; assert.equal(jg.avatar, "aurora"); assert.ok(jg.total > 0); assert.ok(jg.medalhas.find((m) => m.id === "entrada").ganha);
    assert.equal((await c(null, `${pub}/slots${q}`)).s, 200); assert.equal((await c(con, `${X}/slots`)).s, 200);
    { // reunião só com o cliente (veio do Google) e cliente de antes do onboarding: os dois contam como já atendidos
      const d = pg.getPgClient("teste"); await d.connect(); await d.query("SET search_path TO public, extensoes"); const v = ks.find((x) => x.status === "ativo" && ![k.cliente_id, alvo.id].includes(x.cliente_id)), Pv = `/api/public/c/${v.token_publico}/onboarding?contrato=${v.id}`;
      await d.query("DELETE FROM onboarding_clientes WHERE cliente_id = $1", [v.cliente_id]); await d.query("INSERT INTO onboarding_clientes (cliente_id, veterano) VALUES ($1, true)", [v.cliente_id]); assert.equal((await c(null, Pv)).j.passos.length, 8);
      await d.query("DELETE FROM onboarding_clientes WHERE cliente_id = $1", [v.cliente_id]); await d.query("INSERT INTO eventos (especialista_id, tipo, titulo, inicio, fim, cliente_id, status) VALUES ($1, 'reuniao_cliente', 'Do Google', now() - interval '9 days', now() - interval '9 days' + interval '1 hour', $2, 'realizado')", [v.especialista_id, v.cliente_id]);
      assert.equal((await c(null, Pv)).j.passos.length, 8); await d.end(); }
    assert.equal((await naLista(adm)).find((x) => x.cliente_id === k.cliente_id).objetivo, "Vender todo dia com lucro");
    { // concluiu antes de existir a pergunta do cenário e o contrato só saiu depois: a trilha nasce do mesmo jeito
      const d = pg.getPgClient("teste"); await d.connect(); await d.query("SET search_path TO public, extensoes"); await d.query("UPDATE onboarding_clientes SET respostas = respostas - 'base' WHERE cliente_id = $1", [k.cliente_id]); await d.query("DELETE FROM jogos WHERE contrato_id = $1", [k.id]); await d.end();
      assert.notEqual((await c(null, O + q)).j.etapa, "perfil"); assert.equal((await c(null, `${pub}/jogo${q}`)).j.personagem.base, "casa"); }
    ok("onboarding concluído: a trilha nasce das respostas e a agenda do consultor abre para o cliente e para a equipe");
    const cfg = (await c(adm, "/api/onboarding")).j, passos = cfg.passos.map((x) => (x.id === "parceria" ? { ...x, titulo: "Nossa parceria", icone: "Trophy" } : x));
    assert.equal((await c(con, "/api/onboarding", "PUT", { passos, versao: cfg.versao })).s, 403);
    assert.equal((await c(adm, "/api/onboarding", "PUT", { passos: [{ ...passos[0], video: "javascript:alert(1)" }], versao: cfg.versao })).s, 422);
    const g1 = await c(adm, "/api/onboarding", "PUT", { passos, versao: cfg.versao }); assert.equal(g1.s, 200); assert.equal(g1.j.passos.find((x) => x.id === "parceria").icone, "Trophy");
    assert.equal((await c(adm, "/api/onboarding", "PUT", { passos, versao: cfg.versao })).s, 409);
    const meuId = k.especialista_id, deOutro = (await c(adm, "/api/especialistas")).j.items.find((x) => x.id !== meuId).id;
    assert.equal((await c(con, `/api/onboarding/pessoa/${meuId}`, "PUT", { apresentacao: "Oi, eu sou o Ricardo." })).s, 200); assert.equal((await c(con, `/api/onboarding/pessoa/${deOutro}`, "PUT", { apresentacao: "x" })).s, 403);
    { const d = pg.getPgClient("teste"); await d.connect(); assert.equal((await d.query("SELECT personagem FROM jogos WHERE contrato_id = $1", [k.id])).rows[0].personagem.objetivo, undefined); await d.query("DELETE FROM jogos WHERE contrato_id = $1", [k.id]); await d.end(); } // o teste da trilha, adiante, começa do zero
    ok("editor do onboarding: salva por versão, recusa link perigoso, e cada um só escreve a própria apresentação");
  }
  {
    // venda ganha → cliente novo → entrada → contrato → CS marca → abre depois do encontro
    const chave = (await c(adm, "/api/placepay/config/integracao", "POST", {})).j.chave, v = { nome: "Nina Nova", empresa: "Loja Nina", telefone: "11999990001", email: "nina@exemplo.test", cnpj: "11.222.333/0001-81" };
    const ganhar = (k) => chamar(B, null, "/api/public/integracao/venda-ganha", "POST", v, { "x-api-key": k });
    assert.equal((await ganhar("errada")).s, 401); const g1 = await ganhar(chave), g2 = await ganhar(chave); assert.equal(g1.s, 201, JSON.stringify(g1.j)); assert.equal(g2.s, 200); assert.equal(g1.j.cliente_id, g2.j.cliente_id);
    { const d = pg.getPgClient("teste"); await d.connect(); const fila = (await d.query("SELECT automacao_id, destino FROM fila WHERE chave LIKE $1", [`%onb:${g1.j.cliente_id}:%`])).rows;
      assert.deepEqual(fila, [{ automacao_id: "onboarding_convite_cliente", destino: "5511999990001" }]); await d.end(); }
    ok("venda ganha cria o cliente uma vez só, mesmo se o CRM repetir; sai uma apresentação só, e o link espera a resposta dele");
    const cid = g1.j.cliente_id, P = `/api/public/c/${g1.j.link.split("/c/")[1]}`, X = `/api/onboarding/cliente/${cid}`, ini = new Date().toISOString().slice(0, 10), fim = new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10);
    const ct = await c(adm, "/api/contratos", "POST", { cliente_id: cid, especialista_id: k.especialista_id, tipo: "consultoria", inicio: ini, fim, duracao_min: 60 }); assert.equal(ct.s, 201, JSON.stringify(ct.j)); assert.equal(ct.j.espera_onboarding, true); assert.equal(ct.j.pre_agenda, null);
    assert.equal((await c(adm, `${X}/liberar`, "POST")).s, 409); assert.equal((await completar(P)).etapa, "encontro");
    assert.equal((await c(null, `${P}/cursos`)).s, 403); assert.equal((await c(null, `${P}/jornada`)).j, null);
    const linha = async () => (await c(adm, "/api/onboarding/clientes")).j.items.find((x) => x.cliente_id === cid); assert.equal((await linha()).situacao, "liberar");
    { // a conta pronta: só abre com o obrigatório conferido pela equipe, para o cliente e para o CS
      const KL = `/api/contratos/${ct.j.id}/implantacao`, itens = async () => (await c(null, `${P}/onboarding`)).j.agenda, conf = (quem, chave, corpo) => c(quem, `${KL}/liberacao/${chave}`, "PATCH", corpo), amanha = { inicio: new Date(Date.now() + 5 * 864e5).toISOString() };
      const fechada = async (marcar = false) => { for (const r of [await c(null, `${P}/slots`), ...(marcar ? [await c(null, `${P}/marcar`, "POST", amanha)] : []), await c(adm, `${X}/slots`), await c(adm, `${X}/agendar`, "POST", amanha), await c(adm, `${X}/agendar-todos`, "POST", {})]) { assert.equal(r.s, 403, JSON.stringify(r.j)); assert.match(r.j.error, /Falta:/); } };
      await fechada(true); assert.deepEqual((await itens()).itens.filter((i) => i.bloqueia).map((i) => i.chave), ["contrato", "acesso"]); assert.ok(!("por" in (await itens()).itens[0]));
      assert.equal((await c(null, `${P}/liberacao/contrato`, "PUT", {})).s, 404); assert.equal((await c(null, `${P}/liberacao/grant`, "PUT", {})).s, 404);
      { const ac = (await c(null, `${P}/liberacao/acesso`, "PUT", {})).j.agenda.itens; assert.deepEqual(["acesso", "cnpj", "fiscal"].map((x) => ac.find((i) => i.chave === x).estado), ["aprovado", "aprovado", "aprovado"]); } await fechada(); assert.equal((await linha()).conferir, 0); // consultoria: vale a palavra do cliente, e CNPJ e fiscal saem do que ele informou
      assert.equal((await conf(con, "acesso", { estado: "devolvido" })).s, 422); assert.equal((await conf(con, "acesso", { estado: "devolvido", nota: "O convite expirou" })).s, 200);
      assert.equal((await itens()).itens.find((i) => i.chave === "acesso").nota, "O convite expirou"); assert.equal((await conf(con, "acesso", { estado: "aprovado" })).s, 200); await fechada();
      assert.equal((await conf(con, "contrato", { estado: "aprovado", nota: "No Drive" })).s, 403); assert.equal((await conf(adm, "contrato", { estado: "aprovado" })).s, 422); assert.equal((await c(con, `${KL}/excecao`, "POST", { motivo: "Conta no CPF" })).s, 403);
      const r = await conf(adm, "contrato", { estado: "aprovado", nota: "No Drive" }); assert.equal(r.s, 200); assert.equal(r.j.liberacao.aberta, true); assert.equal(r.j.passos.find((x) => x.chave === "acessos").feito, true); assert.equal((await itens()).aberta, true);
      assert.equal((await conf(adm, "acesso", { estado: "pendente" })).j.liberacao.aberta, false); await fechada();
      assert.ok((await c(adm, `${KL}/excecao`, "POST", { motivo: "x" })).s >= 400); assert.equal((await c(adm, `${KL}/excecao`, "POST", { motivo: "Conta no CPF por enquanto" })).j.liberacao.aberta, true);
      assert.equal((await linha()).situacao, "agendar"); ok("agenda só abre com contrato e acesso conferidos, ou por exceção com motivo da gestão");
    }
    const hs = (await c(con, `${X}/slots?de=${new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)}`)).j.slots; assert.ok(hs.length); assert.equal((await c(con, `${X}/agendar`, "POST", { inicio: hs[0].inicio })).s, 201);
    assert.equal((await linha()).situacao, "marcado"); assert.equal((await c(con, `${X}/agendar-todos`, "POST", {})).s, 409);
    const d = pg.getPgClient("teste"); await d.connect(); await d.query("UPDATE eventos SET status = 'realizado' WHERE cliente_id = $1", [cid]); await d.end();
    assert.equal((await c(null, `${P}/onboarding`)).j.etapa, "livre"); assert.equal((await c(null, `${P}/cursos`)).s, 200); assert.equal((await linha()).situacao, "pronto");
    const d2 = pg.getPgClient("teste"); await d2.connect(); await d2.query("SET search_path TO public, extensoes"); await d2.query("DELETE FROM contratos WHERE cliente_id = $1", [cid]).catch(() => d2.query("UPDATE contratos SET status = 'cancelado' WHERE cliente_id = $1", [cid])); await d2.end();
    ok("cliente novo: contrato não marca antes da hora, o CS agenda quando ele conclui, e aulas e plano abrem depois do encontro");
    { // pagou e assinou: contrato e consultor saem sozinhos, uma vez só, e o cliente marca os dois encontros sem ninguém
      const d = pg.getPgClient("teste"); await d.connect(); await d.query("SET search_path TO public, extensoes"); const q = async (t, v) => (await d.query(t, v)).rows;
      const venda = async (nome, produto, encontros) => { const [cl] = await q("INSERT INTO public.clientes (nome, empresa, telefone) VALUES ($1, $1, '11988887777') RETURNING id, token_publico", [nome]); const [p] = await q("INSERT INTO public.pp_pedidos (codigo, token, nome, produto, total_centavos, forma, cliente_id, status, encontros) VALUES ($1, $1, $1, $2, 10000, 'personalizado', $3, 'parcial', $4) RETURNING id", [nome, produto, cl.id, encontros]); return { ...cl, pedido: p.id }; };
      const assinar = (v) => c(adm, `/api/placepay/pedidos/${v.pedido}/assinado`, "POST", {}), ks2 = (v) => q("SELECT * FROM public.contratos WHERE cliente_id = $1", [v.id]);
      await q("UPDATE public.especialistas SET cargo = 'Sucesso do cliente' WHERE id = (SELECT id FROM public.especialistas WHERE ativo AND id <> $1 LIMIT 1)", [k.especialista_id]); await q("UPDATE public.especialistas SET nivel_fila = 'consultoria', capacidade_consultoria = NULL WHERE id = $1", [k.especialista_id]);
      const a1 = await venda("Auto", "Place Prime", 6); await Promise.all([assinar(a1), assinar(a1)]); const [kk, ...mais] = await ks2(a1);
      assert.equal(mais.length, 0); assert.equal(kk.especialista_id, k.especialista_id); assert.deepEqual([kk.tipo, kk.status, kk.reunioes_por_mes, kk.duracao_min, kk.reunioes_total], ["consultoria", "ativo", 2, 60, 6]);
      for (const v of [await venda("Sem numero", "Place Prime", null), await venda("Asse", "Assessoria Performance", 4)]) { await assinar(v); assert.equal((await ks2(v)).length, 0); assert.ok((await q("SELECT 1 FROM public.notificacoes WHERE titulo = $1", [`Crie o contrato de ${v.id && (await q("SELECT nome FROM public.clientes WHERE id = $1", [v.id]))[0].nome}`])).length); }
      const PA = `/api/public/c/${a1.token_publico}`; await completar(PA); assert.equal((await c(null, `${PA}/slots`)).s, 403); assert.equal((await c(null, `${PA}/liberacao/acesso`, "PUT", {})).j.agenda.aberta, true); // ninguém da equipe aprovou nada
      const fila = (await q("SELECT automacao_id FROM public.fila WHERE chave LIKE $1", [`%onb:${a1.id}:%`])).map((x) => x.automacao_id); assert.ok(fila.includes("onboarding_liberado_cliente"), fila.join()); 
      const rs = (await c(adm, `/api/onboarding/cliente/${a1.id}`)).j.resumo.map(([t]) => t); assert.deepEqual(rs.slice(0, 5), ["Sucesso para ele", "Negócio", "Números", "Empresa", "Atenção"]);
      assert.match((await q("SELECT texto FROM public.notificacoes WHERE especialista_id = $1 AND titulo LIKE 'Auto já pode marcar%'", [kk.especialista_id]))[0].texto, /Números: Fatura R\$ 10\.000/);
      assert.equal((await c(adm, `/api/contratos/${kk.id}/implantacao`)).j.passos.filter((x) => ["prerequisitos", "acessos", "contexto"].includes(x.chave)).every((x) => x.feito), true);
      const mes = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 8) + "01", hs2 = (await c(null, `${PA}/slots?de=${mes}`)).j.slots; assert.ok(hs2.length > 1);
      assert.equal((await c(null, `${PA}/marcar`, "POST", { inicio: hs2[0].inicio })).s, 201); assert.equal((await c(null, `${PA}/marcar`, "POST", { inicio: hs2.at(-1).inicio })).s, 201); assert.equal((await c(null, `${PA}/marcar`, "POST", { inicio: hs2[3].inicio })).s, 409);
      await q("DELETE FROM public.eventos WHERE contrato_id = $1", [kk.id]); await q("DELETE FROM public.contratos WHERE id = $1", [kk.id]); await q("DELETE FROM public.pp_pedidos WHERE nome IN ('Auto','Sem numero','Asse')", []); await q("DELETE FROM public.clientes WHERE nome IN ('Auto','Sem numero','Asse')", []); await d.end();
      ok("venda paga e assinada: contrato e consultor automáticos, e o cliente marca os 2 encontros do mês sozinho");
    }
  }
  { // dados do contrato: o cliente preenche, a equipe vê, e o canal Aquisição recebe (Discord de mentira, na própria máquina)
    const recebidos = []; let status = 204; const ds = createHttp((req, res) => { let t = ""; req.on("data", (x) => { t += x; }); req.on("end", () => { recebidos.push(JSON.parse(t)); res.writeHead(status).end(); }); }); await new Promise((r) => ds.listen(0, "127.0.0.1", r));
    const { B: B2, p: p2 } = await subir({ DISCORD_WEBHOOK_AQUISICAO: `http://127.0.0.1:${ds.address().port}/` });
    const d = pg.getPgClient("teste"); await d.connect(); await d.query("SET search_path TO public, extensoes"); const q = async (t, v) => (await d.query(t, v)).rows;
    const [ped] = await q("INSERT INTO pp_pedidos (codigo, token, nome, produto, total_centavos, forma, exigir_dados) VALUES ('DADOS1', 'tokdados1', 'Maria', 'Place Prime', 390000, 'personalizado', true) RETURNING id");
    const dados = { tem_cnpj: false, nome: "Maria Teste", cpf: "529.982.247-25", nascimento: "1990-02-03", email: "maria@exemplo.test", estado_civil: "casado", endereco: { cep: "01001-000", logradouro: "Praça da Sé", numero: "10", bairro: "Sé", cidade: "São Paulo", uf: "SP" } };
    const preencher = (x) => chamar(B2, null, "/api/public/placepay/p/tokdados1/dados", "POST", x), fila = () => q("SELECT status FROM integracoes_fila WHERE pedido_id = $1 AND alvo = 'discord' ORDER BY criado_em", [ped.id]), R = `/api/placepay/pedidos/${ped.id}`;
    assert.equal((await chamar(B2, adm, `${R}/discord`, "POST", {})).s, 409); // ainda não preencheu
    assert.equal((await preencher({ ...dados, cpf: "111" })).j.ok, false); assert.equal((await fila()).length, 0);
    assert.equal((await preencher(dados)).j.ok, true); assert.equal((await preencher(dados)).j.ok, true); assert.deepEqual((await fila()).map((x) => x.status), ["pendente"]); // igual não repete
    assert.equal((await preencher({ ...dados, nome: "Maria Teste Silva" })).j.ok, true); assert.deepEqual((await fila()).map((x) => x.status), ["cancelado", "pendente"]); // corrigiu: só o novo sai
    assert.equal((await chamar(B2, con, `${R}/discord`, "POST", {})).s, 403); assert.equal((await chamar(B2, null, `${R}/discord`, "POST", {})).s, 401); assert.equal(recebidos.length, 0);
    status = 404; assert.equal((await chamar(B2, adm, `${R}/discord`, "POST", {})).s, 503); status = 204; assert.equal((await fila()).at(-1).status, "pendente"); // falhou: continua na fila
    assert.equal((await chamar(B2, adm, `${R}/discord`, "POST", {})).s, 200); assert.ok(recebidos.at(-1).embeds[0].fields.some((f) => f.name === "CPF" && f.value === "529.982.247-25"));
    assert.deepEqual((await fila()).map((x) => x.status), ["cancelado", "cancelado", "feito"]);
    const visto = (await chamar(B2, adm, "/api/placepay/pedidos")).j.itens.find((x) => x.id === ped.id); assert.equal(visto.contrato_dados.nome, "Maria Teste Silva"); assert.equal(visto.discord.status, "feito");
    assert.equal((await c(adm, `${R}/discord`, "POST", {})).s, 409); // sem webhook
    assert.equal((await c(adm, "/api/integracoes/discord_aquisicao", "PUT", { campos: { url: "https://exemplo.test/api/webhooks/1/a" } })).s, 422);
    await q("INSERT INTO pp_pedidos (codigo, token, nome, produto, total_centavos, forma, telefone) VALUES ('SEPA1', 'sepa1', 'Pessoa Um', 'X', 1000, 'avista', '5511911110001'), ('SEPA2', 'sepa2', 'Pessoa Dois', 'X', 1000, 'avista', '5511911110002')");
    const cs = (await chamar(B2, adm, "/api/placepay/clientes")).j.itens.filter((x) => /^Pessoa /.test(x.nome)); assert.equal(cs.length, 2, "gente sem documento não pode virar um cliente só");
    await q("DELETE FROM pp_pedidos WHERE id = $1 OR codigo LIKE 'SEPA%'", [ped.id]); await d.end(); ds.close(); p2.kill();
    ok("dados que o cliente preenche: a equipe vê, o Discord recebe uma vez só, e falha não perde o envio");
  }
  { // DAVID OS: critério só vale aprovado, a Central registra e nunca executa, e comportamento é só de quem cuida do cliente
    const d = pg.getPgClient("teste"); await d.connect(); await d.query("SET search_path TO public, extensoes"); const q = async (t, v) => (await d.query(t, v)).rows;
    assert.equal((await c(con, "/api/dna")).s, 403); assert.equal((await c(null, "/api/dna")).s, 401);
    let dna = (await c(adm, "/api/dna")).j; assert.ok(dna.itens.length >= 9 && dna.itens.every((i) => i.status === "proposta"));
    const alvo = dna.itens[0]; dna = (await c(adm, `/api/dna/${alvo.id}/decidir`, "POST", { aprovar: true })).j; assert.equal(dna.itens.find((i) => i.id === alvo.id).status, "aprovado"); assert.equal((await c(adm, `/api/dna/${alvo.id}/decidir`, "POST", { aprovar: true })).s, 409);
    const v2 = await c(adm, "/api/dna", "POST", { secao: "decisao", titulo: "Nova versão", texto: "Texto da nova versão.", onde: ["plano"], substitui: alvo.id }); assert.equal(v2.s, 201); assert.equal(v2.j.itens.find((i) => i.id === alvo.id).status, "arquivado");
    assert.ok((await c(adm, "/api/dna", "POST", { secao: "decisao", titulo: "Sem uso", texto: "Ninguém consulta isto." })).s >= 400);
    ok("DNA: só a diretoria, nada vale antes de aprovar, e editar guarda a versão anterior");
    const [entrando] = await q("INSERT INTO clientes (nome, empresa, telefone) VALUES ('Parado', 'Parado', '11977776666') RETURNING id"); await q("INSERT INTO contratos (cliente_id, especialista_id, tipo, inicio, fim) VALUES ($1, $2, 'consultoria', current_date, current_date + 90)", [entrando.id, k.especialista_id]);
    const linha = async () => (await c(adm, "/api/onboarding/clientes")).j.items.find((l) => l.cliente_id === entrando.id); await c(adm, `/api/onboarding/cliente/${entrando.id}/contato`, "POST", { motivo: "insatisfeito", nota: "Esperava mais rapidez" });
    const dec = (await linha()).decisao; assert.equal(dec.causa, "insatisfeito"); assert.equal(dec.nivel, 3); const rota = `/api/onboarding/cliente/${entrando.id}/decisao`;
    assert.equal((await c(adm, rota, "POST", { causa: "insatisfeito", certa: false })).s, 422); assert.equal((await c(adm, rota, "POST", { causa: "tempo", certa: true })).s, 409);
    assert.equal((await c(adm, rota, "POST", { causa: "insatisfeito", certa: false, faria: "Eu mesmo ligo no mesmo dia.", motivo: "Conta nova" })).s, 201); assert.equal((await linha()).decisao.acao, dec.acao);
    const nova = (await c(adm, "/api/dna")).j.itens.find((i) => i.causa === "insatisfeito"); await c(adm, `/api/dna/${nova.id}/decidir`, "POST", { aprovar: true }); assert.equal((await linha()).decisao.acao, "Eu mesmo ligo no mesmo dia.");
    ok("onboarding: a correção da equipe só muda a regra depois que a diretoria aprova");
    const foto = async () => JSON.stringify([await q("SELECT id, status, fim FROM contratos ORDER BY id"), await q("SELECT id, status, centavos FROM pp_cobrancas ORDER BY id"), await q("SELECT count(*) FROM eventos")]), conta = async () => (await q("SELECT (SELECT count(*) FROM decisoes)::int AS d, (SELECT count(*) FROM notificacoes)::int AS n"))[0];
    const antes = await foto(), vazio = await conta(), pedido = { tipo: "cancelamento", cliente_id: k.cliente_id, motivo: "resultados", relato: "Pago há dois meses e não vejo resultado." };
    const sim = await c(con, "/api/decisoes/simular", "POST", pedido); assert.equal(sim.s, 200, JSON.stringify(sim.j)); assert.ok(sim.j.evidencias.length > 5 && sim.j.alternativas.includes("encerramento") && sim.j.precisa_aprovar); assert.deepEqual(await conta(), vazio);
    ok("simular um cancelamento não grava nem avisa ninguém");
    const deFora = ks.find((x) => x.especialista_nome !== "Ricardo" && !carteira.has(x.cliente_id)).cliente_id;
    assert.equal((await c(con, "/api/decisoes", "POST", { ...pedido, cliente_id: deFora })).s, 403); assert.equal((await c(mkt, "/api/decisoes")).s, 403);
    const [p1, p2] = await Promise.all([c(con, "/api/decisoes", "POST", pedido), c(con, "/api/decisoes", "POST", pedido)]); assert.deepEqual([p1.s, p2.s].sort(), [201, 409]); const id = (p1.j.id ?? p2.j.id), D = `/api/decisoes/${id}`;
    assert.equal((await c(con, `${D}/decidir`, "POST", { acao: "aprovar", justificativa: "Concordo com isso" })).s, 403); assert.deepEqual((await c(con, D)).j.precedentes, []);
    assert.equal((await c(adm, `/api/contratos/${k.id}`, "PATCH", { status: "encerrado" })).s, 409);
    assert.equal((await c(adm, `${D}/decidir`, "POST", { acao: "modificar", escolhida: "inventada", justificativa: "Outro caminho" })).s, 422); assert.equal((await c(adm, `${D}/resultado`, "POST", { resultado: "Ficou.", funcionou: true })).s, 409);
    assert.equal((await c(adm, `${D}/decidir`, "POST", { acao: "revisar", justificativa: "Qual era a meta?" })).j.status, "revisao"); assert.equal((await c(con, `${D}/complementar`, "POST", { texto: "Meta de 50 mil." })).j.status, "aberta");
    const fim = (await c(adm, `${D}/decidir`, "POST", { acao: "modificar", escolhida: "troca", justificativa: "Trocar o consultor." })).j; assert.deepEqual([fim.status, fim.escolhida, fim.historico.length], ["modificada", "troca", 3]); assert.equal((await c(adm, `${D}/decidir`, "POST", { acao: "aprovar", justificativa: "De novo" })).s, 409);
    assert.equal((await c(adm, `${D}/resultado`, "POST", { resultado: "O cliente ficou.", funcionou: true })).j.funcionou, true); assert.equal(await foto(), antes);
    const outroPedido = (await c(con, "/api/decisoes", "POST", pedido)).j.id, prec = (await c(adm, `/api/decisoes/${outroPedido}`)).j.precedentes; assert.equal(prec[0].resultado, "O cliente ficou."); assert.ok(!JSON.stringify(prec).includes("dois meses")); await q("DELETE FROM decisoes", []);
    ok("Central: só a gestão decide, uma vez, nada é executado sozinho e o resultado vira precedente");
    const C = `/api/comportamento/${k.cliente_id}`; assert.equal((await c(mkt, C)).s, 403); assert.equal((await c(con, `/api/comportamento/${deFora}`)).s, 403);
    const b0 = await c(con, C); assert.equal(b0.s, 200, JSON.stringify(b0.j)); assert.equal(b0.j.leitura.indicadores.length, 8);
    for (const [dias, st] of [[10, "aberta"], [12, "aberta"], [14, "aberta"], [70, "feita"], [72, "feita"], [74, "feita"]]) await q("INSERT INTO tarefas (contrato_id, titulo, responsavel, prazo, status) VALUES ($1, 'tst-comp', 'cliente', current_date - $2::int, $3)", [k.id, dias, st]);
    const ex = (await c(con, C)).j.leitura.indicadores.find((i) => i.k === "execucao"); assert.equal(ex.mudou, "caiu", JSON.stringify(ex));
    assert.equal((await c(con, `${C}/tendencia`, "PUT", { tendencia: "analitico", evidencia: "Pede o relatório antes" })).j.tendencias.length, 1); assert.equal((await c(con, `${C}/tendencia`, "PUT", { tendencia: "analitico", evidencia: null })).j.tendencias.length, 0);
    assert.equal((await c(con, `${C}/registro`, "POST", { hipotese: "tempo", acertou: false, feito: "Liguei e simplifiquei", ajudou: true, licao: "Perguntar o dia antes de cobrar." })).s, 201); assert.equal((await q("SELECT status FROM dna_criterios WHERE secao = 'experiencia'"))[0].status, "proposta");
    await q("DELETE FROM tarefas WHERE titulo = 'tst-comp'", []); await q("DELETE FROM clientes WHERE id = $1", [entrando.id]); await d.end();
    assert.equal((await c(con, "/api/decisoes/mesa")).s, 403); const mesa = await c(adm, "/api/decisoes/mesa"); assert.equal(mesa.s, 200, JSON.stringify(mesa.j)); assert.ok(Array.isArray(mesa.j.clientes));
    ok("comportamento: compara o cliente com ele mesmo, fica na carteira e a lição espera aprovação");
  }
  const livres = async () => (await c(null, `${pub}/slots?contrato=${k.id}&de=${de}`)).j.slots.map((s) => s.inicio);
  const slots = await livres(), [h1] = slots, h2 = slots.at(-1), evento = (p) => c(adm, "/api/eventos", "POST", { tipo: "interno", titulo: "Teste", duracao_min: 60, ...p });
  assert.ok(slots.length > 8);
  const a = await evento({ especialista_id: outro.id, inicio: h1, participantes: [k.especialista_id] }); assert.equal(a.s, 201);
  assert.ok(!(await livres()).includes(h1)); assert.equal((await c(null, `${pub}/marcar?contrato=${k.id}`, "POST", { inicio: h1 })).s, 409);
  ok("cliente não marca em cima de reunião interna em que o consultor só participa");
  assert.equal((await evento({ especialista_id: k.especialista_id, inicio: h2 })).s, 201);
  const mv = await c(adm, `/api/eventos/${a.j.id}`, "PATCH", { inicio: h2 }); assert.equal(mv.s, 409); assert.match(mv.j.error, /Ricardo/);
  ok("remarcar em cima de um participante é recusado e diz quem");
  const meia = new Date(Date.parse(h1) + 30 * 6e4).toISOString();
  assert.equal((await c(adm, `/api/eventos/${a.j.id}`, "PATCH", { inicio: meia, duracao_min: 30 })).s, 200);
  ok("mover meia hora não conflita com o próprio evento");
  assert.equal((await c(con, `/api/eventos/${a.j.id}`, "PATCH", { inicio: h2, forcar: true })).s, 409);
  assert.equal((await c(adm, `/api/eventos/${a.j.id}`, "PATCH", { inicio: h2, forcar: true })).s, 200);
  ok("só a gestão passa por cima do conflito");
  const ocupado = (await c(con, `/api/agenda?de=${hoje}&dias=31`)).j.eventos.find((e) => e.titulo === "Ocupado");
  assert.ok(ocupado); assert.equal(ocupado.sala, null); assert.equal((await c(mkt, `/api/eventos/${ocupado.id}`)).j.link_sala, null);
  ok("compromisso dos outros não entrega o link da sala");

  // ── limite de login
  const tentar = async (h) => { const r = new Set(); for (let i = 0; i < 40; i++) r.add((await chamar(B, null, "/api/auth/login", "POST", { email: "x@x.com", senha: "a" }, h(i))).s); return r; };
  assert.ok((await tentar((i) => ({ "x-forwarded-for": `8.8.${i}.1, 5.5.5.5` }))).has(429)); assert.ok((await tentar((i) => ({ "x-forwarded-for": `7.7.${i}.1, 10.0.0.${i}`, "cf-connecting-ip": "6.6.6.6" }))).has(429));
  ok("inventar o endereço não escapa do limite de tentativas");

  // ── aviso de gravação na sala
  const [sala] = (await c(adm, `/api/agenda?de=${hoje}&dias=31`)).j.eventos.filter((e) => e.sala).map((e) => e.sala);
  const entrarSala = (q, cookie) => new Promise((pronto, erro) => { const ws = new WebSocket(`${B.replace("http", "ws")}/api/public/sala/${sala}/sinal?${q}`, { headers: cookie ? { cookie } : {} }); ws.on("error", erro); ws.on("message", (d) => { const m = JSON.parse(d); if (m.t === "gravando") { ws.gravando = m.valor; pronto(ws); } }); });
  const ate = async (f) => { for (let i = 0; i < 40; i++) { if (f()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };
  const eq = await entrarSala("pid=equipe01", adm), cli = await entrarSala("pid=cliente01&nome=Ana");
  assert.equal(cli.gravando, false);
  cli.send(JSON.stringify({ t: "gravando", valor: true })); assert.ok(!(await ate(() => eq.gravando)));
  eq.send(JSON.stringify({ t: "gravando", valor: true })); assert.ok(await ate(() => cli.gravando));
  const tarde = await entrarSala("pid=cliente02&nome=Bia"); assert.equal(tarde.gravando, true);
  eq.send(JSON.stringify({ t: "tchau" })); assert.ok(await ate(() => cli.gravando === false && tarde.gravando === false));
  for (const w of [eq, cli, tarde]) w.terminate();
  ok("cliente vê o aviso quando a gravação começa, mesmo entrando depois, e ele some no fim");

  // ── os dois acessos do cliente: link sem senha e usuário dele
  const cls = async () => (await c(adm, "/api/clientes")).j.items;
  assert.ok((await cls()).every((x) => x.link && x.usuario === "nunca entrou"));
  ok("todo cliente tem link sem senha e usuário");
  const nc = (await c(adm, "/api/clientes", "POST", { nome: "Cliente Novo", email: "novo@exemplo.test", telefone: "11999990001" })).j; assert.equal(nc.aviso, null);
  const temp = (await c(adm, `/api/clientes/${nc.id}/acesso`, "POST", {})).j, login = (email, senha) => c(null, "/api/auth/login", "POST", { email, senha });
  let cl1 = (await login(temp.email, temp.senha)).cookie; assert.ok(cl1);
  assert.equal((await c(adm, `/api/clientes/${nc.id}/ficha`)).j.codigo_whatsapp, false); // WhatsApp desligado: a ficha manda gerar senha
  ok("cadastro novo já nasce com usuário, e a senha gerada entra");
  for (const rota of ["/api/clientes", "/api/contratos", "/api/permissoes", `/api/clientes/${alvo.id}/ficha`, "/api/especialistas", "/api/placepay/clientes", "/api/canais", "/api/guias", `/api/agenda?de=${hoje}&dias=7`]) assert.equal((await c(cl1, rota)).s, 403, `cliente abriu ${rota}`);
  assert.equal((await c(cl1, `/api/clientes/${alvo.id}/acesso`, "POST", {})).s, 403);
  ok("o usuário do cliente não abre nada da equipe nem de outro cliente");
  const db2 = pg.getPgClient("teste"); await db2.connect();
  assert.equal((await c(cl1, "/api/auth/password", "POST", { nova: "senhaNova2026" })).s, 401); // já tem senha: exige a atual
  await db2.query("UPDATE usuarios SET senha_hash = NULL WHERE email = 'novo@exemplo.test'");
  assert.equal((await login("novo@exemplo.test", temp.senha)).s, 401); assert.equal((await c(cl1, "/api/auth/me")).j.temSenha, false);
  assert.equal((await c(null, "/api/auth/password", "POST", { nova: "senhaNova2026" })).s, 401);
  assert.equal((await c(cl1, "/api/auth/password", "POST", { nova: "senhaNova2026" })).s, 200); assert.equal((await login("novo@exemplo.test", "senhaNova2026")).s, 200);
  ok("quem entrou pelo código cria a primeira senha; quem já tem precisa da atual");
  { // link de uso único no WhatsApp para o cliente criar a senha
    assert.equal((await c(adm, `/api/clientes/${nc.id}/acesso/convite`, "POST", {})).s, 503); // WhatsApp desligado: não finge que mandou
    assert.equal((await c(cl1, `/api/clientes/${nc.id}/acesso/convite`, "POST", {})).s, 403);
    const { rows: [u] } = await db2.query("SELECT id FROM usuarios WHERE email = 'novo@exemplo.test'"), tok = "convite-de-teste-123", h = createHash("sha256").update(tok).digest("hex");
    await db2.query("INSERT INTO convites_senha (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + interval '1 hour'), ($3, $2, now() - interval '1 minute')", [h, u.id, createHash("sha256").update("vencido").digest("hex")]);
    assert.equal((await c(null, "/api/auth/convite/vencido")).s, 410); assert.equal((await c(null, "/api/auth/convite/inventado")).s, 410);
    { const v = (await c(null, `/api/auth/convite/${tok}`)).j; assert.equal(v.email, "novo@exemplo.test"); assert.deepEqual(v.cadastro, { nome: "Cliente Novo", empresa: null, telefone: "11999990001" }); } // o cadastro, para ele conferir antes da senha
    assert.equal((await c(null, `/api/auth/convite/${tok}`, "POST", { nova: "curta" })).s, 422);
    const r = await c(null, `/api/auth/convite/${tok}`, "POST", { nova: "senhaDoLink2026" }); assert.equal(r.s, 200); assert.equal(r.j.destino, "/meu");
    assert.equal((await c(cl1, "/api/auth/me")).s, 401); // sessões antigas caem
    assert.equal((await login("novo@exemplo.test", "senhaDoLink2026")).s, 200);
    assert.equal((await c(null, `/api/auth/convite/${tok}`, "POST", { nova: "outraSenha2026" })).s, 410); // uma vez só
    cl1 = (await login("novo@exemplo.test", "senhaDoLink2026")).cookie; assert.equal((await c(cl1, "/api/auth/password", "POST", { atual: "senhaDoLink2026", nova: "senhaNova2026" })).s, 200);
    ok("link do WhatsApp: cria a senha uma vez, vence, derruba sessões antigas e não sai com o WhatsApp desligado");
  }
  const maria = (await c(adm, "/api/permissoes")).j.usuarios.find((u) => u.email === "ricardo@place2u.com.br");
  await db2.query("UPDATE usuarios SET senha_hash = NULL WHERE id = $1", [maria.id]);
  const vc = await c(adm, "/api/ver-como", "POST", { usuarioId: maria.id }); assert.equal(vc.s, 200);
  assert.equal((await c(`${adm}; ${vc.cookie}`, "/api/auth/password", "POST", { nova: "invasor2026" })).s, 403);
  ok("vendo como outra pessoa não dá para criar a senha dela");
  assert.equal((await c(adm, `/api/clientes/${nc.id}`, "PATCH", { email: "outro@exemplo.test" })).j.aviso, null);
  assert.equal((await login("outro@exemplo.test", "senhaNova2026")).s, 200); assert.equal((await login("novo@exemplo.test", "senhaNova2026")).s, 401); assert.equal((await c(cl1, "/api/cliente")).s, 401);
  ok("trocou o e-mail do cadastro: o login acompanha e as sessões caem");
  assert.match((await c(adm, `/api/clientes/${nc.id}`, "PATCH", { email: "ricardo@place2u.com.br" })).j.aviso, /outra pessoa/);
  const { rows: [dono] } = await db2.query("SELECT papel, cliente_id FROM usuarios WHERE email = 'ricardo@place2u.com.br'"); assert.ok(dono.papel !== "cliente" && !dono.cliente_id);
  ok("e-mail que já é de outra pessoa não toma o login dela");
  await c(adm, `/api/clientes/${nc.id}/acesso`, "DELETE"); assert.equal((await login("outro@exemplo.test", "senhaNova2026")).s, 401);
  await c(adm, `/api/clientes/${nc.id}`, "PATCH", { email: "outro@exemplo.test" }); assert.equal((await login("outro@exemplo.test", "senhaNova2026")).s, 401, "editar religou o desligado");
  assert.equal((await fetch(`${B}/api/public/c/${(await cls()).find((x) => x.id === nc.id).token_publico}`)).status, 200);
  await c(adm, `/api/clientes/${nc.id}/acesso/ligar`, "POST", {}); assert.equal((await login("outro@exemplo.test", "senhaNova2026")).s, 200); await db2.end();
  ok("usuário desligado não volta sozinho, o link segue abrindo, e religar mantém a senha");

  {
  // ── plano numa tela só, com histórico
  const meu = ks.find((x) => x.especialista_nome === "Ricardo" && x.status === "ativo"), alheio = ks.find((x) => x.especialista_nome !== "Ricardo" && x.status === "ativo"), P = `/api/contratos/${meu.id}/plano`;
  const lido = (await c(con, `${P}/ler`, "POST", { texto: "- trocar as fotos\n- Consultor: revisar o Ads" })).j;
  assert.deepEqual(lido.itens.map((i) => [i.titulo, i.responsavel]), [["Trocar as fotos", "cliente"], ["Revisar o Ads", "especialista"]]);
  const criados = await c(con, `${P}/itens`, "POST", { itens: lido.itens }); assert.equal(criados.s, 201); const [t1, t2] = criados.j.ids;
  assert.equal((await c(con, `/api/contratos/${alheio.id}/plano/itens`, "POST", { itens: lido.itens })).s, 403); assert.equal((await c(con, `/api/contratos/${alheio.id}/plano/historico`)).s, 403);
  for (const quem of [mkt, cl1]) assert.equal((await c(quem, `${P}/ler`, "POST", { texto: "x y z" })).s, quem === mkt ? 403 : 401);
  ok("consultor monta o plano do cliente dele pelo texto, e só o dele");
  assert.equal((await c(con, `/api/tarefas/${t1}`, "PATCH", { titulo: "Trocar as 5 fotos", prazo: "2027-01-10" })).s, 200);
  assert.equal((await c(con, `/api/tarefas/${t1}/mfit`, "PATCH", { passos: [{ texto: "abrir o anúncio", feito: false }] })).s, 200);
  assert.equal((await c(con, `/api/tarefas/${t2}`, "PATCH", { status: "cancelada" })).s, 200);
  const histPlano = (await c(con, `${P}/historico`)).j.items, sumiu = histPlano.find((x) => x.acao === "Excluiu");
  assert.ok(histPlano.some((x) => x.acao === "Editou" && x.mudou.includes("Título: de “Trocar as fotos” para “Trocar as 5 fotos”") && x.quem)); assert.equal(sumiu.tarefa_id, t2);
  const naFicha = async () => (await c(con, `/api/clientes/${meu.cliente_id}/ficha`)).j.tarefas.map((x) => x.id);
  assert.ok(!(await naFicha()).includes(t2)); await c(con, `/api/tarefas/${t2}`, "PATCH", { status: "aberta" }); assert.ok((await naFicha()).includes(t2));
  assert.equal((await c(con, `${P}/historico`)).j.items.find((x) => x.acao === "Excluiu").tarefa_id, null);
  ok("editar e excluir tarefa fica no histórico com quem e o quê, e o excluído volta");
  // reunião que veio do Google sem cliente
  const db3 = pg.getPgClient("teste"); await db3.connect(); await db3.query("SET search_path TO public, extensoes");
  const { rows: [doGoogle] } = await db3.query("INSERT INTO eventos (especialista_id, tipo, titulo, inicio, fim, origem) VALUES ($1, 'reuniao_cliente', 'Call', now() - interval '30 hours', now() - interval '29 hours', 'google_sync') RETURNING id", [meu.especialista_id]);
  await db3.query("INSERT INTO gravacoes (evento_id, fonte, status, transcricao, transcricao_em) VALUES ($1, 'upload', 'pronta', $2, now())", [doGoogle.id, "Cliente: vou trocar as fotos dos anúncios até sexta. Consultor: eu vou revisar a campanha de Ads e mandar o relatório para você."]);
  assert.ok((await c(con, "/api/hoje/pendencias")).j.sem_cliente.some((x) => x.id === doGoogle.id));
  assert.equal((await c(con, `/api/eventos/${doGoogle.id}/cliente`, "POST", { contrato_id: alheio.id })).s, 403);
  const ligou = await c(con, `/api/eventos/${doGoogle.id}/cliente`, "POST", { contrato_id: meu.id }); assert.equal(ligou.s, 200); assert.equal(ligou.j.plano, true);
  const pos = (await c(con, `/api/eventos/${doGoogle.id}/pos`)).j; assert.equal(pos.contrato_id, meu.id); assert.ok(pos.plano);
  assert.equal((await c(con, `/api/planos/${pos.plano.id}`, "PATCH", { proximos_passos: [{ titulo: "Revisar a campanha", responsavel: "especialista", prazo_dias: 3 }], licao_de_casa: [] })).s, 200);
  assert.equal((await c(con, `/api/planos/${pos.plano.id}/aprovar`, "POST", {})).j.tarefas, 1);
  assert.equal((await c(con, `/api/planos/${pos.plano.id}`, "PATCH", { resumo: "Resumo corrigido" })).s, 200); assert.equal((await c(con, `/api/planos/${pos.plano.id}`, "PATCH", { licao_de_casa: ["x"] })).s, 409);
  assert.ok((await c(con, `${P}/historico`)).j.items.some((x) => x.titulo === "Registro da reunião"));
  ok("reunião do Google ganha cliente num toque, o plano sai e continua editável com histórico");

  // ── módulo Mensagens: nasce desligado para todos; só a diretoria liga, e a conexão do número continua com ela
  const ROTAS_MSG = ["/api/atendimento", "/api/conversas", "/api/canais", "/api/automacoes", "/api/atendimento/sino"];
  for (const q of [adm, con]) for (const r of ROTAS_MSG) assert.equal((await c(q, r)).s, 403, r);
  const meA = (await c(adm, "/api/me")).j; assert.equal(meA.mensagens, false); assert.equal(meA.telas["/canais"], "nao");
  assert.equal((await c(con, "/api/whatsapp")).s, 403); assert.equal((await c(con, "/api/whatsapp/modulo", "PUT", { ativo: true })).s, 403);
  const wa = (await c(adm, "/api/whatsapp")).j; assert.equal(wa.status, "desconectado"); assert.equal(wa.modulo.ativo, false);
  assert.equal((await c(adm, "/api/whatsapp/modulo", "PUT", { ativo: true })).s, 200);
  for (const r of ROTAS_MSG) assert.equal((await c(adm, r)).s, 200, r); assert.equal((await c(con, "/api/me")).j.mensagens, true);
  assert.equal((await c(adm, "/api/whatsapp/modulo", "PUT", { ativo: false })).s, 200); assert.equal((await c(adm, "/api/canais")).s, 403);
  ok("módulo Mensagens nasce desligado para todos e só a diretoria liga e desliga");

  // ── o jogo do cliente: personagem, missões que destrancam, semana e conferência da estratégia
  {
    const meuK = ks.find((k) => k.especialista_nome === "Ricardo" && k.status === "ativo"), deFora = ks.find((k) => k.especialista_nome !== "Ricardo" && k.status === "ativo"), E = `/api/jogo/contrato/${meuK.id}`;
    const cli = (await c(adm, "/api/clientes")).j.items.find((x) => x.id === meuK.cliente_id), pub = `/api/public/c/${cli.link.split("/c/")[1]}`, qk = `?contrato=${meuK.id}`;
    const ele = { modelo: "revenda", estrutura: "sozinho", momento: "zero", estilo: "passo", canais: ["ML"], uf: "SP", nicho: "Pet" };
    assert.equal((await c(null, `${pub}/jogo${qk}`)).j.personagem, null);
    assert.equal((await c(null, `${pub}/jogo/personagem${qk}`, "PUT", { ...ele, canais: [] })).s, 422);
    let j = (await c(null, `${pub}/jogo/personagem${qk}`, "PUT", { ...ele, avatar: "yara" })).j; assert.equal(j.avatar, "yara"); assert.equal(j.titulo, "Vendedora"); assert.equal(j.desenvolver, undefined);
    const missoes = (est) => j.etapas.flatMap((e) => e.missoes).filter((m) => m.tipo === "modelo" && m.estado === est), tranc = missoes("trancada")[0], livre = missoes("disponivel")[0];
    assert.ok(tranc && livre);
    assert.equal((await c(null, `${pub}/jogo/missao/${tranc.ref_id}${qk}`, "POST")).s, 409);
    const [a, b] = await Promise.all([1, 2].map(() => c(null, `${pub}/jogo/missao/${livre.ref_id}${qk}`, "POST")));
    const deu = [a, b].find((x) => x.s === 201); assert.ok(deu, "nenhum dos dois toques abriu a missão");
    const dbj = pg.getPgClient("teste"); await dbj.connect();
    assert.equal((await dbj.query("SELECT count(*)::int AS n FROM tarefas WHERE contrato_id = $1 AND treino_id = $2", [meuK.id, livre.ref_id])).rows[0].n, 1);
    assert.equal((await c(null, `${pub}/jogo/semana${qk}`, "POST", { nota: 2 })).s, 422);
    assert.equal((await c(null, `${pub}/jogo/semana${qk}`, "POST", { nota: 2, comentario: "Faltou tempo" })).s, 200);
    // quem vê: o consultor dele e a gestão; o de fora e o Marketing não
    assert.equal((await c(con, E)).j.semanas[0].nota, 2); assert.equal((await c(con, `/api/jogo/contrato/${deFora.id}`)).s, 403); assert.equal((await c(mkt, E)).s, 403); assert.equal((await c(null, E)).s, 401);
    assert.equal((await c(con, "/api/jogo/time")).s, 403); const t = (await c(adm, "/api/jogo/time")).j; assert.ok(t.consultores.length > 1 && t.clientes.some((x) => x.contrato_id === meuK.id && x.tem_personagem));
    assert.ok((await c(con, "/api/jogo/meus")).j.clientes.every((x) => x.consultor === "Ricardo"));
    // trocar de personagem muda só a aparência; salvar as respostas sem escolher não apaga a escolha
    assert.equal((await c(null, `${pub}/jogo/avatar${qk}`, "PUT", { avatar: "ninguem" })).s, 422); await c(adm, `${E}/validacao`, "POST", { acao: "validar" });
    { const x = (await c(null, `${pub}/jogo/avatar${qk}`, "PUT", { avatar: "dante" })).j; assert.equal(x.avatar, "dante"); assert.equal(x.aliados.validada, true); assert.equal((await c(con, `${E}/personagem`, "PUT", ele)).j.avatar, "dante"); }
    // competências: a equipe reconhece uma vez por dia, com motivo; o que o sistema mede ninguém dá; o cliente escolhe a prioridade e não vê a orientação da equipe
    { const R = `${E}/reconhecer`, ok1 = { habilidade: "margem", motivo: "Refez o preço sozinho" }; assert.equal((await c(con, R, "POST", { ...ok1, motivo: "bom" })).s, 422); assert.equal((await c(con, R, "POST", { ...ok1, habilidade: "constancia" })).s, 422);
      const rs = await Promise.all([1, 2].map(() => c(con, R, "POST", ok1))); assert.deepEqual(rs.map((x) => x.s).sort(), [201, 409]); assert.equal((await c(mkt, R, "POST", ok1)).s, 403); assert.equal((await c(con, `/api/jogo/contrato/${deFora.id}/reconhecer`, "POST", ok1)).s, 403);
      const x = (await c(null, `${pub}/jogo/treinando${qk}`, "PUT", { habilidade: "foco" })).j, h = x.habilidades.find((y) => y.id === "margem"); assert.equal(x.treinando, "foco"); assert.equal(h.reconhecimentos[0].motivo, ok1.motivo); assert.equal(h.reconhecimentos[0].por_id, null); assert.equal(x.desenvolver, undefined);
      const eq = (await c(con, E)).j; assert.ok(eq.desenvolver.some((y) => y.id === "foco" && y.escolhida)); assert.ok((await dbj.query("SELECT 1 FROM notificacoes WHERE titulo LIKE '%quer desenvolver: Foco'")).rowCount === 1);
      const rid = h.reconhecimentos[0].id; assert.equal((await c(con, `${R}/${rid}`, "DELETE")).s, 200); assert.equal((await c(con, `${R}/${rid}`, "DELETE")).s, 403); }
    // a estratégia: quem montou não confere; mexer depois pede nova conferência
    assert.equal((await c(con, `${E}/validacao`, "POST", { acao: "validar" })).s, 403); assert.equal((await c(adm, `${E}/validacao`, "POST", { acao: "validar" })).j.validacao.situacao, "validada");
    const sobra = (await c(con, `${E}/missoes`)).j.items[0]; assert.equal((await c(con, `${E}/missao`, "POST", { treino_id: sobra.id, fase: "continuo" })).j.validacao.situacao, "montando");
    assert.equal((await c(con, `${E}/missao`, "POST", { treino_id: sobra.id, fase: "continuo" })).s, 409); assert.equal((await c(con, `${E}/missao/${sobra.id}`, "DELETE")).s, 200); assert.equal((await c(con, `${E}/missao/${livre.ref_id}`, "DELETE")).s, 409);
    await c(con, `${E}/abrir`, "POST", { fase: tranc.fase }); assert.equal((await c(null, `${pub}/jogo/missao/${tranc.ref_id}${qk}`, "POST")).s, 201);
    // o especialista escolhido confere mesmo sem ser o consultor do cliente
    const k2 = deFora, E2 = `/api/jogo/contrato/${k2.id}`; await c(adm, `${E2}/personagem`, "PUT", ele);
    const idCon = (await c(con, "/api/me")).j.especialistaId; await dbj.query("UPDATE especialistas SET cargo = 'Especialista' WHERE id = $1", [idCon]);
    assert.equal((await c(adm, `${E2}/validacao`, "POST", { acao: "pedir", apoio_id: idCon })).s, 200); assert.equal((await c(con, `${E2}/validacao`, "POST", { acao: "validar" })).j.validacao.situacao, "validada"); await dbj.end();
    ok("jogo do cliente: etapa trancada não abre, toque duplo não duplica missão, e cada um vê e confere só o que deve");
  }

  // ── os quatro produtos da casa e o tempo no Início (sem cidade escolhida, nada sai do servidor)
  const prods = async (q) => (await c(q, "/api/propostas/produtos")).j, p0 = await prods(con);
  assert.deepEqual(p0.itens.map((x) => x.id), ["mentoria", "place-start", "place-prime", "assessoria"]); assert.equal(p0.edita, false); assert.equal((await prods(adm)).edita, true);
  const { id: _i, ...ment } = p0.itens[0], novoM = { ...ment, meses: 3, final_centavos: 300000, parcelas: 3, inclui: [{ titulo: "Encontro semanal", texto: "" }] };
  assert.equal((await c(con, "/api/propostas/produtos/mentoria", "PUT", novoM)).s, 403); assert.equal((await c(adm, "/api/propostas/produtos/outro", "PUT", novoM)).s, 404);
  assert.equal((await c(adm, "/api/propostas/produtos/mentoria", "PUT", { ...novoM, tabela_centavos: 100 })).s, 422);
  assert.equal((await c(adm, "/api/propostas/produtos/mentoria", "PUT", novoM)).s, 200); assert.equal((await c(adm, "/api/propostas/produtos/assessoria", "PUT", { ...novoM, nome: "Assessoria" })).s, 200);
  const p1 = (await prods(con)).itens; assert.equal(p1[0].final_centavos, 300000); assert.equal(p1[3].meses, 3); assert.equal(p1[2].final_centavos, p0.itens[2].final_centavos);
  const hp = (await c(adm, "/api/propostas/produtos/mentoria/historico")).j.items; assert.equal(hp.length, 1); assert.ok(hp[0].mudou.includes("Meses: 3")); assert.ok(hp[0].mudou.some((x) => x.startsWith("Condição especial: ")));
  const t0 = (await c(con, "/api/clima")).j; assert.deepEqual([t0.cidade, t0.tempo, t0.edita, t0.cidades], [null, null, false, undefined]);
  assert.equal((await c(con, "/api/clima", "PUT", { cidade: "santos" })).s, 403); assert.equal((await c(adm, "/api/clima", "PUT", { cidade: "lua" })).s, 422); assert.ok((await c(adm, "/api/clima")).j.cidades.length > 20);
  ok("os quatro produtos: a gestão edita para todos, com histórico; o tempo só liga com a cidade escolhida pela gestão");

  // ── conteúdo: todos editam o texto, com volta atrás; destaque e exclusão são da gestão
  const tr = (await c(adm, "/api/treinos", "POST", { titulo: "Aula de fotos", passos: ["a", "b"], prazo_dias: 12 })).j;
  assert.equal((await c(con, `/api/treinos/${tr.id}`, "PATCH", { titulo: "Aula de fotos 2" })).s, 200);
  const agora2 = (await c(con, "/api/treinos")).j.items.find((x) => x.id === tr.id); assert.deepEqual([agora2.titulo, agora2.passos, agora2.prazo_dias], ["Aula de fotos 2", ["a", "b"], 12]);
  for (const b of [{ chave: true }, { ativo: false }, { publicos: ["comercial"] }]) assert.equal((await c(con, `/api/treinos/${tr.id}`, "PATCH", b)).s, 403, JSON.stringify(b));
  const ht = (await c(con, `/api/treinos/${tr.id}/historico`)).j.items[0]; assert.deepEqual(ht.mudou, ["Título: de “Aula de fotos” para “Aula de fotos 2”"]);
  assert.equal((await c(con, `/api/treinos/${tr.id}/restaurar`, "POST", { historico_id: ht.id })).j.titulo, "Aula de fotos");
  assert.equal((await c(mkt, `/api/treinos/${tr.id}`, "PATCH", { titulo: "Outra" })).s, 403);
  ok("consultor edita conteúdo, o histórico mostra o que mudou e dá para voltar; destacar e tirar é da gestão");
  const curso = (await c(adm, "/api/cursos", "POST", { titulo: "Curso de fotos" })).j.id, mod = (await c(adm, `/api/cursos/${curso}`)).j.modulos[0].id;
  assert.equal((await c(con, `/api/cursos/modulos/${mod}/aulas`, "POST", { treino_id: tr.id })).s, 403); await tipo("consultor"); // analista não monta curso; consultor, sim
  assert.equal((await c(con, `/api/cursos/modulos/${mod}/aulas`, "POST", { treino_id: tr.id })).s, 201); assert.equal((await c(con, `/api/cursos/${curso}`, "PATCH", { descricao: "Fotos que vendem" })).s, 200);
  assert.equal((await c(con, `/api/cursos/${curso}`, "PATCH", { publicado: true })).s, 403); assert.equal((await c(con, `/api/cursos/${curso}`, "DELETE")).s, 403); assert.equal((await c(con, `/api/cursos/modulos/${mod}`, "DELETE")).s, 403);
  assert.ok((await c(adm, `/api/cursos/${curso}/historico`)).j.items.some((x) => x.acao === "Adicionou a aula" && x.titulo === "Aula de fotos"));
  ok("consultor melhora o curso; publicar e apagar continuam com a gestão");
  await c(adm, `/api/cursos/${curso}`, "PATCH", { publicado: true, incluso_no_contrato: true }); await c(adm, `/api/treinos/${tr.id}`, "PATCH", { chave: true });
  assert.equal((await c(con, `/api/aprender/favoritos/${tr.id}`, "PUT", { favorito: true })).s, 200);
  const doRic = (await c(con, "/api/aprender/cursos")).j, doAdm = (await c(adm, "/api/aprender/cursos")).j, so = (xs) => xs.map((x) => x.titulo);
  assert.ok(so(doRic.chaves).includes("Aula de fotos")); assert.deepEqual(so(doRic.favoritas), ["Aula de fotos"]); assert.deepEqual(so(doAdm.favoritas), []);
  const { rows: [tk] } = await db3.query("SELECT token_publico FROM clientes WHERE id = $1", [meu.cliente_id]); await db3.end();
  const doCli = async () => (await c(null, `/api/public/c/${tk.token_publico}/cursos`)).j;
  assert.deepEqual([(await doCli()).items.length, (await doCli()).chaves.length], [0, 0]); // incluso no contrato não basta: o cliente vê só o que o consultor passa
  assert.equal((await c(null, `/api/public/c/${tk.token_publico}/cursos/${curso}`)).s, 404);
  assert.equal((await c(con, `/api/trilha-aulas/cliente/${meu.cliente_id}/ajuste`, "PUT", { treino_id: tr.id, acao: "por" })).s, 200);
  const cli = await doCli(); assert.ok(so(cli.chaves).includes("Aula de fotos")); assert.deepEqual(so(cli.trilha), ["Aula de fotos"]); assert.deepEqual(so(cli.items), ["Curso de fotos"]);
  assert.equal((await c(null, `/api/public/c/${tk.token_publico}/cursos/${curso}`)).s, 200);
  assert.deepEqual(so((await c(con, `/api/trilha-aulas/cliente/${meu.cliente_id}`)).j.passadas), ["Aula de fotos"]);
  await c(con, `/api/trilha-aulas/cliente/${meu.cliente_id}/ajuste`, "PUT", { treino_id: tr.id, acao: null }); assert.equal((await doCli()).items.length, 0);
  await tipo(null);
  ok("o cliente vê só as aulas que o consultor passa; aula-chave aparece para a equipe e para quem recebeu; favorita é de cada um");
  { // CRM → reuniões: sem segredo configurado o webhook recusa; a tela é só da gestão
    const w = await fetch(`${B}/api/public/crm/reunioes`, { method: "POST", headers: { "content-type": "application/json", "x-crm-signature": "x" }, body: JSON.stringify({ event: "reuniao.agendada" }) });
    assert.equal(w.status, 503); assert.equal((await c(con, "/api/crm-reunioes")).s, 403); const p = (await c(adm, "/api/crm-reunioes")).j; assert.equal(p.ligado.entrada, false); assert.equal(p.chegou[0].status, "recusado");
    ok("webhook do CRM recusa sem segredo e fica registrado; a tela é da gestão");
  }
  { // calculadora de preços: canais do contrato, salvar, planilha e a equipe acompanhando
    const pb = `/api/public/c/${tk.token_publico}/precos`, d0 = (await c(null, pb)).j; assert.ok(d0.canais.length >= 1, JSON.stringify(d0));
    const canal = d0.canais[0], fora = ["SHO", "ML", "AMZ"].find((x) => !d0.canais.includes(x));
    const e = { canal, nome: "Camiseta teste", custo: 30, custo_variavel: 2, nf_pct: 6, despesas_pct: 0, custo_fixo: 0, meta_pct: 15, preco_atual: 70 };
    const novo = await c(null, pb, "POST", e); assert.equal(novo.s, 201, JSON.stringify(novo.j));
    assert.equal((await c(null, pb, "POST", { ...e, nome: "" })).s, 422);
    if (fora) assert.equal((await c(null, pb, "POST", { ...e, canal: fora })).s, 403);
    assert.equal((await c(null, `${pb}/${novo.j.id}`, "PUT", { ...e, nome: "Camiseta UV" })).s, 200);
    const pl = await fetch(`${B}${pb}/planilha`); assert.equal(pl.status, 200); assert.match(pl.headers.get("content-type"), /spreadsheetml/);
    const bin = Buffer.from(await pl.arrayBuffer()); assert.equal(bin.subarray(0, 2).toString(), "PK"); assert.ok(bin.includes(Buffer.from("Camiseta UV")));
    const f = (await c(con, `/api/clientes/${meu.cliente_id}/precos`)).j; assert.deepEqual(f.itens.map((x) => x.nome), ["Camiseta UV"]);
    assert.equal((await c(mkt, `/api/clientes/${meu.cliente_id}/precos`)).s, 403);
    assert.equal((await c(null, `${pb}/${novo.j.id}`, "DELETE")).s, 200); assert.equal((await c(null, pb)).j.itens.length, 0);
    ok("calculadora de preços: só os canais do contrato, salva, baixa a planilha e a equipe acompanha na ficha");
  }
  { // trilha por perfil: marca da equipe, a aula na trilha do cliente, consultor tira e põe
    const pub = `/api/public/c/${tk.token_publico}/cursos`, T = `/api/trilha-aulas`, F = `${T}/cliente/${meu.cliente_id}`;
    assert.equal((await c(con, T)).s, 403); const pn = (await c(adm, T)).j; assert.ok(pn.aulas.some((a) => a.treino_id === tr.id)); assert.equal(pn.tem_chave, false);
    assert.equal((await c(adm, `${T}/aula/${tr.id}`, "PATCH", { canais: ["ML", "ZZ"], bases: [], momentos: [], nivel: "basico" })).s, 200);
    assert.deepEqual((await c(adm, T)).j.aulas.find((a) => a.treino_id === tr.id).tags, { canais: ["ML"], bases: [], momentos: [], nivel: "basico" });
    const f0 = (await c(con, F)).j; assert.ok(f0.sugestoes.some((x) => x.treino_id === tr.id)); assert.ok(!so((await c(null, pub)).j.trilha).includes("Aula de fotos")); // sugestão é só para o consultor
    assert.equal((await c(con, `${F}/ajuste`, "PUT", { treino_id: tr.id, acao: "por" })).s, 200);
    const t = (await c(null, pub)).j.trilha.find((a) => a.titulo === "Aula de fotos"); assert.equal(t.motivo, "Separada pelo seu consultor");
    const f1 = (await c(con, F)).j; assert.deepEqual([f1.passadas.length, f1.sugestoes.some((x) => x.treino_id === tr.id)], [1, false]);
    ok("sugestão pelo perfil: só a gestão marca, o consultor vê a sugestão e o cliente só recebe o que ele passa");
  }
  assert.equal((await c(con, `/api/cursos/${curso}`, "PATCH", { etapa: "continuo" })).s, 403); assert.equal((await c(adm, `/api/cursos/${curso}`, "PATCH", { etapa: "continuo" })).s, 200);
  assert.equal((await c(null, `/api/public/c/${tk.token_publico}/cursos/${curso}`)).s, 200); // o consultor passou: a etapa não segura
  await c(adm, `/api/cursos/${curso}`, "PATCH", { etapa: null }); await c(con, `/api/trilha-aulas/cliente/${meu.cliente_id}/ajuste`, "PUT", { treino_id: tr.id, acao: null });
  assert.equal((await c(null, `/api/public/c/${tk.token_publico}/cursos/${curso}`)).s, 404);
  ok("só a gestão escolhe a etapa do curso; aula passada pelo consultor abre em qualquer etapa e some quando ele tira");
  }

  // ── experiência do cliente: o painel mede o cliente, nunca a equipe; só a gestão e o CS veem
  const usoP = `${pub}/uso?contrato=${k.id}`, raivas = async () => (await c(adm, "/api/experiencia?dias=7")).j.areas.find((a) => a.area === "marcar")?.raiva ?? 0;
  assert.equal((await c(null, usoP, "POST", { tela: "/c/:token", eventos: [{ t: "raiva", area: "marcar", alvo: "Marcar" }, { t: "clique", area: "marcar", alvo: "Marcar" }] })).s, 200);
  assert.equal(await raivas(), 1);
  assert.equal((await c(adm, usoP, "POST", { tela: "/c/:token", eventos: [{ t: "raiva", area: "marcar", alvo: "Marcar" }] })).s, 200); assert.equal(await raivas(), 1);
  assert.equal((await c(null, usoP)).j.medir, true); assert.equal((await c(adm, usoP)).j.medir, false);
  for (const quem of [con, mkt]) assert.equal((await c(quem, "/api/experiencia")).s, 403);
  ok("painel do cliente mede o cliente, nunca a equipe; o painel da experiência é da gestão e do CS");
  assert.ok((await c(null, usoP)).j.perguntar.includes("marcar"));
  assert.equal((await c(null, `${pub}/uso/esforco?contrato=${k.id}`, "POST", { momento: "marcar", nota: 2, texto: "Não achei o horário" })).j.ok, true);
  assert.equal((await c(null, `${pub}/uso/esforco?contrato=${k.id}`, "POST", { momento: "marcar", nota: 5 })).j.ok, false);
  const fx = (await c(adm, `/api/experiencia/cliente/${k.cliente_id}`)).j; assert.ok(fx.sinais.some((x) => x.k === "dificil" && x.texto.includes("Não achei o horário")), JSON.stringify(fx.sinais));
  assert.equal((await c(adm, `/api/experiencia/cliente/${k.cliente_id}/tratar`, "POST", { sinal: "dificil", texto: "Liguei e mostrei o botão." })).j.alertas[0].tratado_texto, "Liguei e mostrei o botão.");
  const pl = await c(adm, "/api/experiencia/melhorias", "POST", { area: "marcar", problema: "Clientes não acham o horário", mudanca: "Botão de horário no topo" }); assert.equal(pl.s, 201); assert.equal(pl.j.items[0].antes.cliques, 2);
  ok("\"Foi fácil?\" uma vez por mês, nota baixa vira sinal na ficha, tratado com registro; melhoria guarda o antes");
  // ── Marketing: menu só do Marketing e da diretoria; tarefa que espera a de outra pessoa; projeto só fecha com tudo feito; gravação é pedido até quem grava aceitar
  {
    for (const rota of ["/api/marketing/painel", "/api/marketing/tarefas", "/api/marketing/eventos"]) assert.equal((await c(con, rota)).s, 403);
    const eqM = (await c(mkt, "/api/marketing/equipe")).j, euM = eqM.eu, dav = eqM.items.find((p) => p.tipo === "diretoria").id;
    assert.ok(eqM.items.some((p) => p.id === euM) && !eqM.items.some((p) => p.tipo === "consultor") && eqM.gestor === false);
    assert.ok((await c(mkt, "/api/marketing/eventos?quando=todos")).j.items.some((e) => e.nome === "Confra da Place" && e.inicio === "2026-12-18"));
    const pj = await c(mkt, "/api/marketing/projetos", "POST", { titulo: "Live de Natal" }); assert.equal(pj.s, 201, JSON.stringify(pj.j));
    const P = `/api/marketing/projetos/${pj.j.id}`, T = (id) => `/api/marketing/tarefas/${id}`;
    const a = (await c(mkt, "/api/marketing/tarefas", "POST", { titulo: "Roteiro", projeto_id: pj.j.id, responsavel_id: dav })).j;
    const b = await c(mkt, "/api/marketing/tarefas", "POST", { titulo: "Arte", projeto_id: pj.j.id, depende: [a.id] }); assert.equal(b.s, 201, JSON.stringify(b.j)); assert.equal(b.j.bloqueada, true);
    const travada = await c(mkt, T(b.j.id), "PATCH", { status: "fazendo" }); assert.equal(travada.s, 409); assert.match(travada.j.error, /Roteiro/);
    assert.equal((await c(adm, T(a.id), "PATCH", { depende: [b.j.id] })).s, 409); // círculo
    assert.equal((await c(mkt, "/api/marketing/tarefas", "POST", { titulo: "x", responsavel_id: "00000000-0000-4000-8000-000000000000" })).s, 422);
    assert.equal((await c(adm, T(a.id), "PATCH", { status: "feita" })).s, 200);
    assert.ok((await c(mkt, "/api/marketing/painel")).j.liberadas.some((l) => l.titulo === "Arte"));
    assert.equal((await c(mkt, P)).j.progresso, 50); assert.equal((await c(mkt, P, "PATCH", { status: "concluido" })).s, 409);
    assert.equal((await c(mkt, T(b.j.id), "PATCH", { status: "feita" })).s, 200);
    assert.deepEqual([(await c(mkt, P)).j.progresso, (await c(mkt, P)).j.status], [100, "concluido"]);
    await c(mkt, T(b.j.id), "PATCH", { status: "revisao" }); assert.equal((await c(mkt, P)).j.status, "andamento");
    ok("marketing: tarefa só anda quando a de outra pessoa fica pronta, sem círculo; o projeto fecha sozinho em 100% e reabre");
    const proc = { titulo: "Vídeo do YouTube", passos: [{ titulo: "Pauta", responsavel_id: euM, dias: 0 }, { titulo: "Gravar", dias: 2, depende: [0] }, { titulo: "Editar", dias: 5, depende: [1] }] };
    assert.equal((await c(mkt, "/api/marketing/processos", "POST", proc)).s, 403);
    const pr = await c(adm, "/api/marketing/processos", "POST", proc); assert.equal(pr.s, 201, JSON.stringify(pr.j));
    const rodado = await c(mkt, `/api/marketing/processos/${pr.j.id}/projeto`, "POST", { titulo: "Vídeo: 5 erros", inicio: "2027-01-04" }); assert.equal(rodado.s, 201);
    const pp = (await c(mkt, `/api/marketing/projetos/${rodado.j.id}`)).j; assert.equal(pp.camadas.length, 3); assert.deepEqual(pp.tarefas.map((t) => t.prazo), ["2027-01-04", "2027-01-06", "2027-01-09"]);
    const ro = await c(mkt, "/api/marketing/rotinas", "POST", { titulo: "Responder comentários", frequencia: "diaria" }); assert.equal(ro.s, 201);
    assert.equal((await c(mkt, "/api/marketing/rotinas", "POST", { titulo: "x", frequencia: "diaria", usuario_id: dav })).s, 403);
    await c(mkt, `/api/marketing/rotinas/${ro.j.id}/feito`, "POST", { feito: true }); assert.equal((await c(mkt, "/api/marketing/rotinas")).j.items[0].feito, true);
    const prod = (await c(mkt, "/api/marketing/produtividade")).j.items; assert.ok(prod.find((p) => p.id === dav).feitas >= 1 && prod.find((p) => p.id === euM).rotinas_pct > 0);
    ok("marketing: processo vira projeto com prazos e ordem; rotina do cargo marcada por período; produtividade por pessoa");
    // gravação: o ritmo da pessoa decide a duração; é pedido até ela aceitar (com termo registrado) ou recusar (com motivo)
    assert.equal((await c(mkt, `/api/marketing/ritmo/${k.especialista_id}`, "PUT", { grava_curto: true, curto_min: 2, grava_longo: false, longo_min: 45, preparo_min: 5 })).s, 200);
    const diaG = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10), ric = (await c(mkt, `/api/slots/gravacao?dia=${diaG}&canal=instagram&qtd=8`)).j.pessoas.find((p) => p.id === k.especialista_id);
    assert.equal(ric.duracao, 25); assert.equal((await c(mkt, `/api/slots/gravacao?dia=${diaG}&canal=youtube&qtd=1`)).j.pessoas.find((p) => p.id === k.especialista_id).motivo, "nao_faz_formato");
    const pedir = (h, canal = "instagram") => c(mkt, "/api/eventos", "POST", { tipo: "gravacao", especialista_id: k.especialista_id, titulo: "Gravação · Reels", inicio: `${diaG}T${h}:00-03:00`, duracao_min: 60, gravacao: { canal, quantidade: 8 } });
    assert.equal((await pedir("09", "youtube")).s, 422);
    const g1 = await pedir("09"); assert.equal(g1.s, 201, JSON.stringify(g1.j)); assert.equal(g1.j.pendente, true);
    const d = pg.getPgClient("teste"); await d.connect();
    const [ev1] = (await d.query("SELECT confirmacao, extract(epoch FROM fim - inicio)::int / 60 AS min FROM eventos WHERE id = $1", [g1.j.id])).rows; assert.deepEqual(ev1, { confirmacao: "pendente", min: 25 });
    assert.equal((await c(con, "/api/eventos/pedidos/gravacao")).j.items.length, 1);
    const R = `/api/eventos/${g1.j.id}/gravacao-resposta`;
    assert.equal((await c(mkt, R, "POST", { aceitar: true })).s, 403);
    assert.equal((await c(con, `/api/eventos/${g1.j.id}`, "PATCH", { confirmacao: "confirmado" })).s, 422);
    const ac = await c(con, R, "POST", { aceitar: true }); assert.equal(ac.s, 200, JSON.stringify(ac.j)); assert.match(ac.j.termo, /8 conteúdos para Instagram/);
    assert.equal((await c(con, R, "POST", { aceitar: true })).s, 409);
    const [gp] = (await d.query("SELECT decisao, termo IS NOT NULL AS termo, decidido_por IS NOT NULL AS por FROM gravacao_pedidos WHERE evento_id = $1", [g1.j.id])).rows; assert.deepEqual(gp, { decisao: "aceito", termo: true, por: true });
    const g2 = await pedir("14"); const R2 = `/api/eventos/${g2.j.id}/gravacao-resposta`;
    assert.equal((await c(con, R2, "POST", { aceitar: false })).s, 422);
    assert.equal((await c(con, R2, "POST", { aceitar: false, motivo: "Reunião com cliente" })).s, 200);
    assert.equal((await d.query("SELECT status FROM eventos WHERE id = $1", [g2.j.id])).rows[0].status, "cancelado");
    assert.equal((await c(mkt, `/api/eventos/${g1.j.id}`, "PATCH", { status: "cancelado" })).s, 200);
    assert.equal((await d.query("SELECT decisao FROM gravacao_pedidos WHERE evento_id = $1", [g1.j.id])).rows[0].decisao, "cancelado");
    await d.end();
    ok("gravação: canal e ritmo decidem a duração; pedido só entra na agenda com o aceite de quem grava (termo registrado); recusa pede motivo; Marketing desmarca");

    // ── equipe do cliente, atendimento, plano e S.E.L.O.
    const d2 = pg.getPgClient("teste"); await d2.connect(); await d2.query("SET search_path TO public, extensoes");
    const novo = async (email, nome, papel, cargo) => {
      const hash = (await import("bcryptjs")).default.hashSync("place2u2026", 4);
      const [u] = (await d2.query("INSERT INTO usuarios (email, nome, papel, senha_hash) VALUES ($1, $2, $3, $4) RETURNING id", [email, nome, papel, hash])).rows;
      const [e] = (await d2.query("INSERT INTO especialistas (nome, cargo, usuario_id) VALUES ($1, $2, $3) RETURNING id", [nome, cargo, u.id])).rows;
      return { cookie: await entrar(B, email), eid: e.id };
    };
    const hd = await novo("head.teste@place2u.com.br", "Helena Head", "head", "Head"), at = await novo("atend.teste@place2u.com.br", "Ana Atendimento", "especialista", "Atendimento"), cs = await novo("cs.teste@place2u.com.br", "Carla CS", "especialista", "Sucesso do cliente");
    const [{ cliente_id: cli }] = (await d2.query("SELECT cliente_id FROM contratos WHERE id = $1", [k.id])).rows;
    // liderança não mexe no plano; o consultor põe e escolhe avisar o cliente; o CS também põe (ferramentas, como usar)
    assert.equal((await c(hd.cookie, `/api/contratos/${k.id}/plano/itens`, "POST", { itens: [{ titulo: "Trocar fotos" }] })).s, 403);
    const pi = await c(con, `/api/contratos/${k.id}/plano/itens`, "POST", { itens: [{ titulo: "Trocar as fotos dos 5 mais vendidos" }], avisar: true }); assert.equal(pi.s, 201, JSON.stringify(pi.j));
    assert.equal(typeof pi.j.avisado, "number");
    if (pi.j.avisado > 0) assert.equal((await d2.query("SELECT count(*)::int AS n FROM fila WHERE automacao_id = 'plano_tarefa_nova_cliente'")).rows[0].n, 1);
    assert.equal((await c(cs.cookie, `/api/contratos/${k.id}/plano/itens`, "POST", { itens: [{ titulo: "Como usar o painel de estoque" }] })).s, 201);
    ok("plano: liderança não mexe (orienta); consultor e CS põem tarefa e escolhem avisar o cliente com o link do painel");
    // atendimento: só a equipe do cliente aparece e só nela marca
    const ini = new Date(Date.now() + 50 * 864e5); ini.setUTCHours(20, 0, 0, 0); const iniS = ini.toISOString();
    assert.equal((await c(at.cookie, `/api/distribuicao?inicio=${encodeURIComponent(iniS)}&duracao=60`)).s, 422);
    let dist = await c(at.cookie, `/api/distribuicao?inicio=${encodeURIComponent(iniS)}&duracao=60&contrato=${k.id}`); assert.equal(dist.s, 200, JSON.stringify(dist.j));
    assert.deepEqual(dist.j.equipe.map((p) => p.id), [k.especialista_id]);
    assert.equal((await c(at.cookie, `/api/clientes/${cli}/equipe`, "PUT", { items: [] })).s, 403);
    assert.equal((await c(adm, `/api/clientes/${cli}/equipe`, "PUT", { items: [{ funcao: "cs", especialista_id: cs.eid }, { funcao: "atendimento", especialista_id: at.eid }] })).s, 200);
    dist = await c(at.cookie, `/api/distribuicao?inicio=${encodeURIComponent(iniS)}&duracao=60&contrato=${k.id}`);
    assert.deepEqual(dist.j.equipe.map((p) => p.funcao).sort(), ["consultor", "cs"]);
    assert.equal((await c(at.cookie, "/api/eventos", "POST", { especialista_id: hd.eid, tipo: "encontro_consultoria", inicio: iniS, duracao_min: 60, contrato_id: k.id })).s, 403);
    assert.ok((await c(at.cookie, "/api/contratos")).j.items.some((x) => x.id === k.id));
    ok("atendimento: cliente ligado à equipe (CS, atendimento); ao marcar, só aparecem e só valem o consultor e o CS dele");
    // reunião marcada errada: quem marcou corrige a data ou exclui; nada some do histórico
    const mr = await c(at.cookie, "/api/eventos", "POST", { especialista_id: cs.eid, tipo: "encontro_consultoria", inicio: iniS, duracao_min: 60, contrato_id: k.id }); assert.equal(mr.s, 201, JSON.stringify(mr.j));
    assert.equal((await c(mkt, `/api/eventos/${mr.j.id}?engano=1`, "DELETE")).s, 403);
    const novoIni = new Date(ini.getTime() + 864e5).toISOString();
    assert.equal((await c(at.cookie, `/api/eventos/${mr.j.id}`, "PATCH", { inicio: novoIni, motivo: "Data marcada errada" })).s, 200);
    assert.equal((await c(at.cookie, `/api/eventos/${mr.j.id}?engano=0`, "DELETE")).s, 422);
    assert.equal((await c(at.cookie, `/api/eventos/${mr.j.id}?engano=1&motivo=${encodeURIComponent("Cliente errado")}`, "DELETE")).s, 200);
    assert.equal((await c(at.cookie, `/api/eventos/${mr.j.id}?engano=1`, "DELETE")).s, 409);
    const hist = (await c(at.cookie, `/api/eventos/${mr.j.id}/historico`)).j.items;
    assert.deepEqual(hist.map((h) => h.acao), ["Excluiu (marcada por engano)", "Remarcou", "Marcou"]);
    assert.ok(hist[1].mudou.some((m) => m.startsWith("De ")) && hist[1].mudou.includes("Motivo: Data marcada errada"));
    assert.equal((await c(mkt, `/api/eventos/${mr.j.id}/historico`)).s, 403);
    const canc = (await c(at.cookie, "/api/eventos/cancelados")).j.items.find((x) => x.id === mr.j.id); assert.equal(canc.excluida, true); assert.equal(canc.motivo, "Cliente errado");
    ok("agenda: quem marcou corrige a data ou exclui (engano) e cancela com motivo; sai da agenda e fica no histórico");
    // APP Place2u: baixa o áudio só com link assinado e confirma o arquivo no Drive com o token
    const TK = "tok-app-place2u-teste-123";
    assert.equal((await c(adm, "/api/integracoes/app_place2u", "PUT", { campos: { url: "http://127.0.0.1:9/gravacoes", token: TK } })).s, 200);
    await d2.query("INSERT INTO gravacoes (evento_id, fonte, arquivo_url, status) VALUES ($1, 'upload', $2, 'pronta') ON CONFLICT (evento_id) DO UPDATE SET arquivo_url = EXCLUDED.arquivo_url", [mr.j.id, `/files/gravacoes/${mr.j.id}.webm`]);
    const exp = Math.floor(Date.now() / 1000) + 600, sig = createHmac("sha256", TK).update(`${mr.j.id}.${exp}`).digest("hex");
    assert.equal((await c(null, `/api/public/gravacoes/${mr.j.id}/arquivo?exp=${exp}&sig=${"0".repeat(64)}`)).s, 403);
    assert.equal((await c(null, `/api/public/gravacoes/${mr.j.id}/arquivo?exp=${exp - 1200}&sig=${createHmac("sha256", TK).update(`${mr.j.id}.${exp - 1200}`).digest("hex")}`)).s, 403);
    assert.equal((await c(null, `/api/public/gravacoes/${mr.j.id}/arquivo?exp=${exp}&sig=${sig}`)).s, 404); // assinado certo, mas o arquivo de teste não existe no disco
    assert.equal((await c(null, `/api/public/gravacoes/${mr.j.id}/drive`, "POST", { drive_file_id: "1AbCdEfGhIjKlMnOp" })).s, 401);
    assert.equal((await chamar(B, null, `/api/public/gravacoes/${mr.j.id}/drive`, "POST", { drive_file_id: "1AbCdEfGhIjKlMnOp" }, { authorization: `Bearer ${TK}` })).s, 200);
    const gd = (await d2.query("SELECT drive_status, drive_link FROM gravacoes WHERE evento_id = $1", [mr.j.id])).rows[0];
    assert.equal(gd.drive_status, "confirmado"); assert.equal(gd.drive_link, "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view");
    ok("APP Place2u: áudio só pelo link assinado (vale 7 dias); confirmação do Drive só com o token");
    // S.E.L.O.: atendimento abre, consultor conduz, head vê tudo, orienta e confere; voltou depois do lacre quebra
    assert.equal((await c(mkt, "/api/selo")).s, 403);
    const sc = await c(at.cookie, "/api/selo", "POST", { cliente_id: cli, tipo: 3, titulo: "Venda sem estoque", fato: "4 vendas canceladas" }); assert.equal(sc.s, 201, JSON.stringify(sc.j));
    assert.equal(sc.j.estado, "Aberto"); assert.equal(sc.j.consultor_id, k.especialista_id);
    assert.equal((await c(at.cookie, "/api/selo", "POST", { cliente_id: cli, tipo: 3, titulo: "De novo" })).j.somado, true);
    assert.ok((await c(hd.cookie, "/api/selo")).j.items.some((x) => x.id === sc.j.id)); assert.ok((await c(hd.cookie, "/api/selo")).j.consultores.length >= 1);
    const SC = `/api/selo/${sc.j.id}`;
    assert.equal((await c(hd.cookie, SC, "PATCH", { ficha: { causa: "x" } })).s, 403);
    assert.equal((await c(hd.cookie, `${SC}/orientar`, "POST", { texto: "Olhe o vínculo do SKU no ERP antes de pausar." })).s, 200);
    const trava = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
    const fic = { fato: "4 vendas canceladas", cont: "pausado", avisou: true, volta: "não testamos o vínculo", pqs: "a\nb\nc", causa: "Vínculo do SKU errado no ERP", marca: "Fato", prova: "print", t1: true, t2: true, t3: true, corr: "vínculo refeito", iguais: "2 SKUs", trava: "alerta no ponto de reposição", forca: "Bloqueia", teste: "simulado", data: trava, num: "0 rupturas", d7: true, d15: true, d30: true };
    const sel = await c(con, SC, "PATCH", { ficha: fic }); assert.equal(sel.s, 200, JSON.stringify(sel.j)); assert.equal(sel.j.estado, "Selado");
    assert.equal((await c(con, `${SC}/conferir`, "POST", { valido: true })).s, 403);
    assert.ok((await c(hd.cookie, `${SC}/conferir`, "POST", { valido: true })).j.revisado_em);
    const vt = await c(con, `${SC}/voltou`, "POST", { dia: new Date().toISOString().slice(0, 10), texto: "ruptura de novo" }); assert.equal(vt.j.quebras, 1); assert.equal(vt.j.estado, "Contido, sem causa provada");
    assert.equal((await d2.query("SELECT count(*)::int AS n FROM notificacoes WHERE tipo = 'selo_orientacao'")).rows[0].n >= 1, true);
    // central de atendimento: grupo ligado nas duas telas, conversa inteira com o pedido como cartão, agenda da equipe do cliente
    await d2.query("INSERT INTO whatsapp_grupos (jid, nome) VALUES ('999@g.us', 'Loja Exemplo | Place Prime')");
    const fora = await novo("fora.teste@place2u.com.br", "Otto Fora", "especialista", "Analista");
    assert.equal((await c(at.cookie, "/api/central/grupos/999%40g.us", "PATCH", { cliente_id: cli })).s, 403);
    assert.equal((await c(adm, "/api/central/grupos/999%40g.us", "PATCH", { cliente_id: cli })).s, 200);
    assert.deepEqual((await c(at.cookie, `/api/central/grupos?cliente=${cli}`)).j.items.map((g) => g.jid), ["999@g.us"]);
    await d2.query("INSERT INTO mensagens_grupo (grupo_jid, wa_id, autor_nome, da_equipe, texto) VALUES ('999@g.us', 'w1', 'Cliente', false, 'Bom dia! Já temos os próximos passos?')");
    await d2.query("INSERT INTO atendimentos (chat, origem, cliente_id, dono_id, tipo, tema, sentimento, sinais, resumo, texto, classificado_por, status, recebida_em, prazo_em) VALUES ('999@g.us', 'grupo', $1, $2, 'duvida', 'plano', 'neutro', '{}', 'Pergunta pelos próximos passos', 'Bom dia!', 'palavras', 'aberto', now(), now() + interval '2 hours')", [cli, k.especialista_id]);
    const lst = (await c(at.cookie, "/api/central/conversas")).j.items.find((x) => x.id === "g:999@g.us"); assert.equal(lst.pendentes, 1);
    assert.ok(!(await c(fora.cookie, "/api/central/conversas")).j.items.some((x) => x.id === "g:999@g.us"));
    assert.equal((await c(fora.cookie, "/api/central/conversas/g%3A999%40g.us")).s, 403);
    assert.equal((await c(mkt, "/api/central/conversas")).s, 403);
    const cv = (await c(at.cookie, "/api/central/conversas/g%3A999%40g.us")).j;
    assert.equal(cv.mensagens.length, 1); assert.equal(cv.pedidos.length, 1); assert.deepEqual(cv.contexto.equipe.map((p) => p.funcao).sort(), ["atendimento", "cs"]);
    assert.equal((await c(at.cookie, "/api/central/conversas/g%3A999%40g.us/mensagens", "POST", { texto: "Bom dia! Já te mando." })).s, 409); // WhatsApp desligado no teste: não finge que enviou
    const ag = (await c(at.cookie, `/api/central/agenda?cliente=${cli}&dia=${iniS.slice(0, 10)}`)).j; assert.deepEqual(ag.pessoas.map((p) => p.funcao).sort(), ["consultor", "cs"]);
    // Enviar para o cliente: prévia com destino do próprio cliente, permissão, e sem WhatsApp o item segue como não comunicado
    const kc = (await d2.query("SELECT id FROM contratos WHERE cliente_id = $1 ORDER BY status = 'ativo' DESC LIMIT 1", [cli])).rows[0].id;
    const en = (await d2.query("WITH i AS (INSERT INTO contrato_entregaveis (contrato_id, titulo) VALUES ($1, 'Mapa da conta') RETURNING id) INSERT INTO entregas (entregavel_id, por) SELECT id, 'Teste' FROM i RETURNING id", [kc])).rows[0].id;
    const CM = "/api/comunicacoes", pv = await c(adm, `${CM}/previa?tipo=entrega&ref=${en}`); assert.equal(pv.s, 200, JSON.stringify(pv.j));
    assert.ok(pv.j.destinos.some((x) => x.id === "grupo:999@g.us")); assert.match(pv.j.textos.grupo, /Mapa da conta/); assert.ok(!pv.j.textos.grupo.includes("/c/")); assert.equal(pv.j.situacao.status, "nao_comunicado");
    assert.equal((await c(fora.cookie, `${CM}/previa?tipo=entrega&ref=${en}`)).s, 403); assert.equal((await c(mkt, `${CM}/pendencias`)).s, 403); assert.equal((await c(fora.cookie, `${CM}/cliente/${cli}`)).s, 403);
    assert.ok((await c(adm, `${CM}/pendencias`)).j.items.some((x) => x.ref === en && x.motivo === "nao_comunicado"));
    assert.ok(!(await c(fora.cookie, `${CM}/pendencias`)).j.items.some((x) => x.cliente_id === cli));
    const ped = { tipo: "entrega", ref: en, destino: "grupo:999@g.us", texto: pv.j.textos.grupo };
    assert.equal((await c(adm, CM, "POST", ped)).j.status, "falhou");
    assert.ok((await c(adm, `${CM}/pendencias?cliente=${cli}`)).j.items.some((x) => x.ref === en && x.motivo === "falhou"));
    const agd = await c(adm, CM, "POST", { ...ped, agendado_para: new Date(Date.now() + 2 * 86400e3).toISOString() }); assert.equal(agd.j.status, "na_fila");
    assert.equal((await c(adm, CM, "POST", ped)).s, 409); assert.equal((await c(fora.cookie, `${CM}/${agd.j.id}/cancelar`, "POST", {})).s, 403); assert.equal((await c(adm, `${CM}/${agd.j.id}/cancelar`, "POST", {})).s, 200);
    assert.equal((await c(adm, `${CM}/dispensar`, "POST", { tipo: "entrega", ref: en })).s, 200);
    assert.ok(!(await c(adm, `${CM}/pendencias`)).j.items.some((x) => x.ref === en)); assert.equal((await c(adm, `${CM}/situacoes?tipo=entrega&refs=${en}`)).j[en].status, "dispensado");
    ok("enviar para o cliente: só grupo do próprio cliente; quem não atende não vê nem cancela; sem WhatsApp fica 'falhou'; agendar, cancelar e dispensar");
    assert.equal((await c(adm, "/api/central/grupos/999%40g.us", "PATCH", { tipo: "comunidade" })).s, 200);
    assert.equal((await c(at.cookie, `/api/central/grupos?cliente=${cli}`)).j.items.length, 0);
    ok("central: grupo ligado vale na ficha e na central; conversa inteira com o pedido aberto e a equipe; agenda só com consultor e CS; quem não é da carteira não vê; sem WhatsApp não finge envio");
    await d2.end();
    ok("S.E.L.O.: atendimento abre, mesmo problema soma; head vê tudo, orienta e confere o selo (não preenche); voltou depois do lacre quebra e volta para a causa");
  }
  // ── envio de verdade com WhatsApp falso (comunicacao.envio.test.ts): duplicidade, reconexão, destino trocado, recibos
  { const p = spawn(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "apps/api/src/modules/comunicacao.envio.test.ts"], { env: { ...base, TESTE_ENVIO_DB: base.DATABASE_URL }, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { log += d; }); filhos.push(p);
    assert.equal(await new Promise((r) => p.on("close", r)), 0, log); assert.match(log, /8 passed/); ok("envio ao cliente: sem duplicar, sem grupo errado, espera a reconexão e só confirma com o número da mensagem"); }
  // ── Acompanhamento: status do parceiro, "posso contar para" e início do contrato
  { const D1 = "/api/desenvolvimento", PP = "/api/primeiros-passos", dz = pg.getPgClient("teste"); await dz.connect(); await dz.query("SET search_path TO public, extensoes");
    const { rows: [eu] } = await dz.query("SELECT e.id, e.cargo FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.email = 'ricardo@place2u.com.br'");
    await dz.query("UPDATE especialistas SET data_entrada = NULL, inicio_informado = NULL, status_dev = NULL WHERE id = $1", [eu.id]);
    const ficha = async (q) => (await c(q, `${D1}/pessoas/${eu.id}`)).j.pessoa, P = `${D1}/pessoas/${eu.id}`;
    assert.equal((await c(con, PP)).j.falta_inicio, true); assert.equal((await c(adm, PP)).j.falta_inicio, false);
    assert.equal((await c(con, `${PP}/inicio-contrato`, "PUT", { data: "2099-01-01" })).s, 422); assert.equal((await c(con, `${PP}/inicio-contrato`, "PUT", { data: "2025-02-31" })).s, 422);
    assert.equal((await c(con, `${PP}/inicio-contrato`, "PUT", { data: "2025-03-10" })).s, 200); assert.equal((await c(con, PP)).j.falta_inicio, false);
    let f = await ficha(adm); assert.equal(f.data_entrada, null); assert.equal(f.inicio_informado, "2025-03-10");
    assert.equal((await c(adm, P, "PATCH", { data_entrada: "2025-03-10" })).s, 200); f = await ficha(adm); assert.equal(f.data_entrada, "2025-03-10"); assert.equal(f.inicio_informado, null);
    assert.equal((await c(con, `${PP}/inicio-contrato`, "PUT", { data: "2024-01-01" })).s, 403);
    ok("início do contrato: o parceiro informa uma vez, só vale confirmado e depois não muda por ele");
    assert.equal((await c(adm, P, "PATCH", { status_dev: "completa", pode_contar: ["melhorias"] })).s, 200); assert.deepEqual((await ficha(adm)).pode_contar, ["melhorias"]);
    assert.ok(!("pode_contar" in (await ficha(con))));
    assert.equal((await c(adm, P, "PATCH", { status_dev: "operacional" })).s, 200); assert.deepEqual((await ficha(adm)).pode_contar, []);
    assert.equal((await c(adm, P, "PATCH", { pode_contar: ["melhorias"] })).s, 200); assert.deepEqual((await ficha(adm)).pode_contar, []);
    await dz.query("UPDATE especialistas SET cargo = 'Sucesso do cliente' WHERE id = $1", [eu.id]);
    assert.equal((await c(con, P, "PATCH", { status_dev: "potencia" })).s, 403);
    await dz.query("UPDATE especialistas SET cargo = $2, status_dev = NULL WHERE id = $1", [eu.id, eu.cargo]);
    assert.equal((await c(adm, D1)).s, 200);
    // saúde: encontro que veio do Google só com o cliente conta; a nota do cliente não chega ao consultor; as anotações ficam com a liderança
    const { rows: [ct] } = await dz.query("SELECT id, cliente_id FROM contratos WHERE status = 'ativo' AND especialista_id = $1 AND reunioes_por_mes > 0 ORDER BY inicio LIMIT 1", [eu.id]);
    await dz.query("UPDATE contratos SET inicio = current_date - 90, fim = current_date + 90 WHERE id = $1", [ct.id]);
    await dz.query("UPDATE tarefas SET prazo = current_date + 5 WHERE contrato_id = $1 AND status = 'aberta'", [ct.id]);
    await dz.query("UPDATE eventos SET status = 'cancelado' WHERE cliente_id = $1 OR contrato_id = $2", [ct.cliente_id, ct.id]);
    await dz.query("INSERT INTO eventos (tipo, titulo, especialista_id, inicio, fim, status, origem) VALUES ('reuniao_cliente', 'marco da agenda', $1, now() - interval '60 days', now() - interval '60 days' + interval '1 hour', 'realizado', 'google_sync')", [eu.id]);
    const saude = async (q) => (await c(q, "/api/merovingio")).j.leituras.find((l) => l.contrato_id === ct.id).saude;
    assert.equal((await saude(adm)).contrato, "vermelho");
    await dz.query("INSERT INTO eventos (tipo, titulo, especialista_id, cliente_id, inicio, fim, status) VALUES ('reuniao_cliente', 'veio do Google', $1, $2, now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'realizado')", [eu.id, ct.cliente_id]);
    { const x = await saude(adm); assert.equal(x.contrato, "verde", JSON.stringify(x)); }
    const parado = (await c(adm, "/api/entrega")).j.clientes.find((x) => x.contrato_id === ct.id); assert.equal(parado.realizadas, 1); assert.ok(parado.ultimo);
    await dz.query("DELETE FROM avaliacoes WHERE cliente_id = $1", [ct.cliente_id]);
    await dz.query("INSERT INTO avaliacoes (fonte, ref_id, quem, cliente_id, nome, nota, comentario) VALUES ('reuniao', gen_random_uuid(), 'teste', $1, 'Teste', 2, 'não gostei da reunião')", [ct.cliente_id]);
    const sa = await saude(adm), sc = await saude(con); assert.equal(sa.cor, "vermelho"); assert.equal(sc.cor, "vermelho"); assert.match(JSON.stringify(sa), /nota 2/); assert.doesNotMatch(JSON.stringify(sc), /nota 2/);
    assert.doesNotMatch(JSON.stringify((await c(con, P)).j.carteira), /nota 2/);
    assert.equal((await c(adm, `${P}/registros`, "POST", { tipo: "um_a_um", situacao: "anotação interna", feedback: "retorno interno", combinado: "ata em 24 h" })).s, 201);
    assert.deepEqual((await c(con, P)).j.registros, []); assert.match(JSON.stringify((await c(adm, P)).j.registros), /anotação interna/);
    // quadro: a equipe muda a situação com motivo; quem reclama não vira Em dia; Crítico abre um caso só
    { const SA = "/api/saude", U = `${SA}/${ct.cliente_id}`, M = `${U}/situacao`, { rows: [cg] } = await dz.query("SELECT cargo FROM especialistas WHERE id = $1", [eu.id]);
      const { rows: [us] } = await dz.query("SELECT u.id, u.tipo_uso FROM usuarios u JOIN especialistas e ON e.usuario_id = u.id WHERE e.id = $1", [eu.id]), tipo = (t) => dz.query("UPDATE usuarios SET tipo_uso = $2 WHERE id = $1", [us.id, t]);
      await tipo("consultor"); const { rows: [alheio] } = await dz.query("SELECT cliente_id FROM contratos k WHERE status = 'ativo' AND especialista_id <> $1 AND NOT EXISTS (SELECT 1 FROM contratos x WHERE x.cliente_id = k.cliente_id AND x.especialista_id = $1) AND NOT EXISTS (SELECT 1 FROM cliente_equipe q WHERE q.cliente_id = k.cliente_id AND q.especialista_id = $1) LIMIT 1", [eu.id]);
      const l = (await c(con, SA)).j; assert.equal(l.muda, true); assert.doesNotMatch(JSON.stringify(l), /nota 2/); assert.ok(l.clientes.some((x) => x.cliente_id === ct.cliente_id));
      if (alheio) { assert.ok(!l.clientes.some((x) => x.cliente_id === alheio.cliente_id)); assert.equal((await c(con, `${SA}/${alheio.cliente_id}`)).s, 404); assert.equal((await c(con, `${SA}/${alheio.cliente_id}/situacao`, "POST", { cor: "amarelo", motivo: "teste de alcance", proxima_acao: "x" })).s, 404); }
      assert.equal((await c(con, M, "POST", { cor: "verde", motivo: "Está tudo bem" })).s, 422); // nota 2: está insatisfeito
      assert.equal((await c(con, M, "POST", { cor: "amarelo", motivo: "Pediu mais atenção" })).s, 422); assert.equal((await c(con, M, "POST", { cor: "amarelo", motivo: "", proxima_acao: "Ligar" })).s, 422);
      const am = await c(con, M, "POST", { cor: "amarelo", motivo: "Conversamos e ele aceitou esperar", proxima_acao: "Ligar na sexta" }); assert.equal(am.s, 201, JSON.stringify(am.j)); assert.equal(am.j.saude.cor, "amarelo"); assert.equal(am.j.saude.calculada, "vermelho"); assert.equal(am.j.motivo, "Conversamos e ele aceitou esperar");
      await dz.query("UPDATE selo_casos SET arquivado = true WHERE cliente_id = $1", [ct.cliente_id]); const casos = async () => Number((await dz.query("SELECT count(*) n FROM selo_casos WHERE cliente_id = $1 AND NOT arquivado", [ct.cliente_id])).rows[0].n);
      assert.equal((await c(adm, M, "POST", { cor: "vermelho", motivo: "Disse que vai cancelar", proxima_acao: "Reunião com o head" })).s, 422);
      const vm = await c(adm, M, "POST", { cor: "vermelho", motivo: "Disse que vai cancelar", proxima_acao: "Reunião com o head", problema: 7 }); assert.equal(vm.s, 201, JSON.stringify(vm.j)); assert.ok(vm.j.caso_aberto); assert.equal(await casos(), 1);
      assert.equal((await c(adm, M, "POST", { cor: "vermelho", motivo: "Segue crítico hoje", proxima_acao: "Reunião com o head" })).s, 201); assert.equal(await casos(), 1);
      assert.ok(Number((await dz.query("SELECT count(*) n FROM notificacoes WHERE especialista_id = $1 AND tipo = 'situacao'", [eu.id])).rows[0].n) >= 1);
      await dz.query("UPDATE cliente_situacoes SET vale_ate = current_date - 1 WHERE cliente_id = $1 AND cor = 'vermelho'", [ct.cliente_id]); assert.equal((await c(adm, U)).j.saude.cor, "amarelo");
      const volta = await c(con, M, "DELETE", {}); assert.equal(volta.s, 200, JSON.stringify(volta.j)); assert.equal(volta.j.saude.situacao, null); assert.equal(volta.j.historico.length, 3);
      await tipo("analista"); assert.equal((await c(con, SA)).j.muda, false); assert.equal((await c(con, M, "POST", { cor: "amarelo", motivo: "não deveria", proxima_acao: "x" })).s, 403);
      await tipo("sdr"); assert.equal((await c(con, SA)).s, 403);
      await tipo("cs"); await dz.query("UPDATE especialistas SET cargo = 'Sucesso do cliente' WHERE id = $1", [eu.id]);
      const cs = (await c(con, SA)).j; assert.equal(cs.muda, true); if (alheio) assert.ok(cs.clientes.some((x) => x.cliente_id === alheio.cliente_id));
      const { rows: [outro] } = await dz.query("SELECT id FROM especialistas WHERE id <> $1 AND ativo LIMIT 1", [eu.id]); assert.equal((await c(con, `${D1}/pessoas/${outro.id}`)).s, 403);
      await tipo(us.tipo_uso); await dz.query("UPDATE especialistas SET cargo = $2 WHERE id = $1", [eu.id, cg.cargo]);
      ok("quadro de clientes: consultor, CS e head mudam com motivo e próxima ação; vale 14 dias; quem reclama não vira Em dia; Crítico abre um caso só; CS não abre ficha de parceiro"); }
    // renovação: alcance, benefício com custo só depois de aprovado, sininho um por pessoa e nada de WhatsApp
    { const RN = "/api/saude/renovacoes", F = `${RN}/${ct.cliente_id}`, G = `${F}/registros`;
      const { rows: [us] } = await dz.query("SELECT u.id, u.tipo_uso FROM usuarios u JOIN especialistas e ON e.usuario_id = u.id WHERE e.id = $1", [eu.id]), tipo = (t) => dz.query("UPDATE usuarios SET tipo_uso = $2 WHERE id = $1", [us.id, t]);
      const { rows: fins } = await dz.query("SELECT id, fim::text FROM contratos");
      await tipo("consultor"); await dz.query("UPDATE contratos SET fim = current_date + 200 WHERE status = 'ativo'"); assert.deepEqual((await c(adm, RN)).j.contratos, []);
      await dz.query("UPDATE contratos SET fim = (now() AT TIME ZONE 'America/Sao_Paulo')::date + 10 WHERE id = $1", [ct.id]);
      const l = (await c(con, RN)).j; assert.equal(l.contratos.length, 1); assert.equal(l.contratos[0].marco, "decidir"); assert.equal(l.contratos[0].dias, 10);
      const { rows: [alheio] } = await dz.query("SELECT cliente_id FROM contratos k WHERE status = 'ativo' AND especialista_id <> $1 AND NOT EXISTS (SELECT 1 FROM contratos x WHERE x.cliente_id = k.cliente_id AND x.especialista_id = $1) AND NOT EXISTS (SELECT 1 FROM cliente_equipe q WHERE q.cliente_id = k.cliente_id AND q.especialista_id = $1) LIMIT 1", [eu.id]);
      assert.ok(alheio); assert.equal((await c(con, `${RN}/${alheio.cliente_id}`)).s, 404); assert.equal((await c(con, `${RN}/${alheio.cliente_id}/registros`, "POST", { tipo: "problema", texto: "não deveria" })).s, 404);
      const p1 = await c(con, G, "POST", { tipo: "problema", texto: "Estoque acaba antes da reposição" }); assert.equal(p1.s, 201, JSON.stringify(p1.j)); assert.equal(p1.j.registros[0].oferta, null);
      assert.equal((await c(con, G, "POST", { tipo: "gostaria", texto: "Desconto de 10%", tem_custo: true })).s, 422); assert.equal((await c(con, G, "POST", { tipo: "problema", texto: "Problema caro", tem_custo: true, justificativa: "não se aplica aqui" })).s, 422);
      const p2 = await c(con, G, "POST", { tipo: "gostaria", texto: "Desconto de 10%", tem_custo: true, justificativa: "Custa R$ 200 por mês e segura o contrato" }); assert.equal(p2.s, 201, JSON.stringify(p2.j));
      const caro = (j) => j.registros.find((r) => r.tem_custo); assert.equal(caro(p2.j).oferta, "esperando"); const dec = `/api/decisoes/${caro(p2.j).decisao_id}`; assert.equal((await c(con, dec)).s, 200);
      assert.equal((await c(con, `${dec}/decidir`, "POST", { acao: "aprovar", justificativa: "eu mesmo aprovo" })).s, 403); assert.equal((await c(adm, `${dec}/decidir`, "POST", { acao: "modificar", escolhida: "Desconto de 5% por três meses", justificativa: "Cabe na margem" })).s, 200);
      const ap = caro((await c(con, F)).j); assert.equal(ap.oferta, "aprovado"); assert.match(ap.ajuste, /5%/);
      const kit = await c(con, `${F}/kit/${ct.id}`); assert.equal(kit.s, 200, JSON.stringify(kit.j)); assert.match(kit.j.ciclo, /Relatório do ciclo/); assert.match(kit.j.ciclo, /1 reunião realizada/); // a que veio do Google só com o cliente conta
      assert.ok(Array.isArray(kit.j.citado));
      const { rows: [outroK] } = await dz.query("SELECT id FROM contratos WHERE cliente_id <> $1 LIMIT 1", [ct.cliente_id]); assert.equal((await c(con, `${F}/kit/${outroK.id}`)).s, 404);
      const fim = await c(con, `${G}/${p1.j.registros[0].id}/encerrar`, "POST", {}); assert.equal(fim.s, 200); assert.equal(fim.j.registros.length, 2); assert.equal((await c(con, `${G}/${p1.j.registros[0].id}/encerrar`, "POST", {})).s, 404);
      await tipo("analista"); assert.equal((await c(con, F)).s, 200); assert.equal((await c(con, G, "POST", { tipo: "problema", texto: "não deveria" })).s, 403);
      await tipo("sdr"); assert.equal((await c(con, RN)).s, 403); assert.equal((await c(mkt, RN)).s, 403); await tipo(us.tipo_uso);
      const fila = async () => Number((await dz.query("SELECT (SELECT count(*) FROM fila) + (SELECT count(*) FROM avisos) n")).rows[0].n), sinos = async () => Number((await dz.query("SELECT count(*) n FROM notificacoes WHERE especialista_id = $1 AND tipo = 'renovacao'", [eu.id])).rows[0].n);
      await dz.query("UPDATE contratos SET fim = (now() AT TIME ZONE 'America/Sao_Paulo')::date + 50 WHERE id = (SELECT id FROM contratos WHERE status = 'ativo' AND especialista_id = $1 AND id <> $2 LIMIT 1)", [eu.id, ct.id]);
      const antes = await fila(); writeFileSync("apps/api/src/_ren.ts", 'import { avisarRenovacoes } from "./modules/renovacao.service.ts";\nimport { rodadaRenovacao } from "./modules/relatorio.service.ts";\nawait avisarRenovacoes(); await rodadaRenovacao(); process.exit(0);\n');
      try { for (let i = 0; i < 2; i++) { const j = rodar("_ren.ts", {}); assert.equal(await new Promise((r) => j.on("close", r)), 0, j.log); } } finally { rmSync("apps/api/src/_ren.ts", { force: true }); }
      assert.equal(await sinos(), 1); assert.equal(await fila(), antes);
      for (const k of fins) await dz.query("UPDATE contratos SET fim = $2 WHERE id = $1", [k.id, k.fim]); // os próximos testes usam as datas de antes
      ok("renovação: prazos, alcance, benefício com custo espera aprovação, kit, um sininho por pessoa sem repetir e nenhum WhatsApp"); }
    ok("saúde: reunião só com o cliente conta; vale a pior entre contrato e relação; nota e anotações internas não chegam ao consultor"); await dz.end();
    ok("status: Operacional é só execução, só head e diretoria mudam, e o parceiro não recebe o 'posso contar para'"); }
  // ── prestadores PJ: esteira do contrato (aprovado → contrato → aceite → encerramento → inativo)
  { const PJ = "/api/prestadores-pj", cad = { nome: "Lia Prado Teste", cpf: "529.982.247-25", cnpj: "11.444.777/0001-61", razao_social: "LIA PRADO ME", email: "lia@exemplo.test", telefone: "13999990000", cargo: "Analista de Marketplaces",
      atividade: "gestão de anúncios", data_nascimento: "1990-05-10", cep: "11045000", logradouro: "Rua B", numero: "5", bairro: "Boqueirão", cidade: "Santos", uf: "SP", pix_tipo: "cnpj", pix_chave: "11444777000161", valor_mensal_centavos: 250000, status: "pendente" };
    const cfg0 = (await c(adm, `${PJ}/config`)).j; assert.equal(cfg0.esteira.ligada, false);
    const est = { ...cfg0.esteira, ligada: true, link_cadastro_equipe: "https://painel.exemplo.test/cadastro/abc" }; delete est.desde;
    assert.equal((await c(adm, `${PJ}/config`, "PUT", { esteira: { ...est, modelos: { ...est.modelos, contrato: est.modelos.contrato + " {{salario}}" } } })).s, 422);
    const cfg1 = await c(adm, `${PJ}/config`, "PUT", { esteira: est }); assert.equal(cfg1.s, 200, JSON.stringify(cfg1.j)); assert.equal(cfg1.j.esteira.desde, hoje);
    ok("esteira PJ: modelo com campo que não existe não salva; ligar marca o dia");
    // desligada na criação (pendente): nada sai; aprovar dispara o contrato
    const novo = await c(adm, PJ, "POST", cad); assert.equal(novo.s, 201, JSON.stringify(novo.j));
    const id = novo.j.id, tok = novo.j.link_portal.split("/pj/")[1], P = `/api/public/pj/${tok}`;
    assert.equal((await c(adm, `${PJ}/${id}`)).j.documentos.length, 0);
    assert.equal((await c(adm, `${PJ}/${id}`, "PATCH", { status: "ativo" })).s, 200);
    const det = (await c(adm, `${PJ}/${id}`)).j; assert.equal(det.documentos.length, 1, JSON.stringify(det.documentos)); assert.equal(det.documentos[0].tipo, "contrato"); assert.equal(det.documentos[0].status, "pendente");
    assert.ok(det.prestador.inicio_em && det.prestador.fim_em, "o contrato assume início e vigência"); assert.equal(det.integracao.proxima.k, "contrato");
    ok("esteira PJ: aprovar gera o contrato sozinho, com vigência de 12 meses");
    const portal = (await chamar(B, null, P)).j; const doc = portal.documentos[0]; assert.match(doc.conteudo, /LIA PRADO ME/); assert.match(doc.conteudo, /R\$\s2\.500,00/); assert.doesNotMatch(doc.conteudo, /\{\{/);
    const A = `${P}/documentos/${doc.id}/aceitar`;
    assert.equal((await chamar(B, null, A, "POST", { nome: "Lia Prado Teste", cpf: "111.444.777-35", li: true })).s, 422);
    assert.equal((await chamar(B, null, A, "POST", { nome: "Lia Prado Teste", cpf: "529.982.247-25" })).s, 422); // sem marcar que leu
    const ac = await chamar(B, null, A, "POST", { nome: "Lia Prado Teste", cpf: "52998224725", li: true }); assert.equal(ac.s, 200, JSON.stringify(ac.j)); assert.equal(ac.j.hash, doc.hash);
    assert.equal((await chamar(B, null, A, "POST", { nome: "Lia Prado Teste", cpf: "52998224725", li: true })).s, 409);
    assert.equal((await chamar(B, null, P)).j.documentos[0].conteudo, null);
    const det2 = (await c(adm, `${PJ}/${id}`)).j; assert.equal(det2.integracao.proxima.k, "painel"); assert.ok(det2.eventos.some((e) => e.tipo === "boas_vindas"));
    const guardado = (await c(adm, `${PJ}/documentos/${doc.id}`)).j; assert.equal(guardado.aceite.nome, "Lia Prado Teste"); assert.equal(guardado.aceite.hash, doc.hash);
    assert.equal((await c(adm, `${PJ}/documentos/${doc.id}/cancelar`, "POST", {})).s, 409);
    ok("esteira PJ: aceite só com CPF do cadastro e leitura marcada; aceito não cancela nem aceita de novo; boas-vindas saem");
    // rodar de novo não duplica contrato
    await c(adm, `${PJ}/esteira/rodar`, "POST", {}); assert.equal((await c(adm, `${PJ}/${id}`)).j.documentos.length, 1);
    // mudou o telefone: nada; mudou o valor: o aditivo sai sozinho com o valor novo
    await c(adm, `${PJ}/${id}`, "PATCH", { telefone: "13988887777" }); assert.equal((await c(adm, `${PJ}/${id}`)).j.documentos.length, 1);
    await c(adm, `${PJ}/${id}`, "PATCH", { valor_mensal_centavos: 300000 });
    const adt = (await chamar(B, null, P)).j.documentos.find((x) => x.tipo === "aditivo"); assert.ok(adt, "aditivo gerado"); assert.match(adt.conteudo, /R\$\s3\.000,00/);
    // contrato com fim no passado e sem pedido de encerramento: renova por mais um período
    await c(adm, `${PJ}/${id}`, "PATCH", { fim_em: "2026-01-09" }); await c(adm, `${PJ}/esteira/rodar`, "POST", {});
    const ren = (await c(adm, `${PJ}/${id}`)).j; assert.ok(ren.prestador.fim_em.slice(0, 10) >= hoje, ren.prestador.fim_em); assert.ok(ren.eventos.some((e) => e.tipo === "contrato_renovado"));
    ok("esteira PJ: mudança de valor gera o aditivo sozinho (cadastro simples não); contrato vencido se renova por mais um período");
    // cadastro incompleto: aprovar não gera, e a linha do tempo diz o que falta
    const inc = await c(adm, PJ, "POST", { nome: "Sem Dados Teste", email: "sem@exemplo.test", status: "pendente" }); await c(adm, `${PJ}/${inc.j.id}`, "PATCH", { status: "ativo" });
    const di = (await c(adm, `${PJ}/${inc.j.id}`)).j; assert.equal(di.documentos.length, 0); assert.ok(di.eventos.some((e) => e.tipo === "documento_travado" && /CNPJ/.test(e.detalhe)));
    const pv = (await c(adm, `${PJ}/${inc.j.id}/documentos/previa?tipo=contrato`)).j; assert.ok(pv.faltam.includes("CNPJ") && pv.faltam.includes("valor mensal"));
    assert.equal((await c(adm, `${PJ}/${inc.j.id}/documentos`, "POST", { tipo: "contrato" })).s, 422);
    ok("esteira PJ: cadastro incompleto trava o contrato e diz o que falta; rodar de novo não duplica");
    // encerramento: distrato na hora; só inativa com aceite + lista + data
    const enc = await c(adm, `${PJ}/${id}/encerramento`, "POST", { fim_em: hoje, motivo_saida: "fim do projeto" }); assert.equal(enc.s, 201, JSON.stringify(enc.j)); assert.equal(enc.j.distrato_gerado, true);
    assert.equal((await c(adm, `${PJ}/${id}/encerramento`, "POST", { fim_em: hoje })).s, 409);
    const dist = (await chamar(B, null, P)).j.documentos.find((d) => d.tipo === "distrato"); assert.match(dist.conteudo, /encerram/);
    await c(adm, `${PJ}/esteira/rodar`, "POST", {}); assert.equal((await c(adm, `${PJ}/${id}`)).j.prestador.status, "ativo");
    assert.equal((await chamar(B, null, `${P}/documentos/${dist.id}/aceitar`, "POST", { nome: "Lia Prado Teste", cpf: "52998224725", li: true })).s, 200);
    const lista = (await c(adm, `${PJ}/${id}`)).j.lista_encerramento; assert.ok(lista.length >= 3);
    assert.equal((await c(adm, `${PJ}/${id}/encerramento/item`, "PUT", { item: "item que não existe", feito: true })).s, 422);
    for (const item of lista.slice(1)) assert.equal((await c(adm, `${PJ}/${id}/encerramento/item`, "PUT", { item, feito: true })).s, 200);
    await c(adm, `${PJ}/esteira/rodar`, "POST", {}); assert.equal((await c(adm, `${PJ}/${id}`)).j.prestador.status, "ativo"); // falta um item
    await c(adm, `${PJ}/${id}/encerramento/item`, "PUT", { item: lista[0], feito: true });
    await c(adm, `${PJ}/esteira/rodar`, "POST", {}); assert.equal((await c(adm, `${PJ}/${id}`)).j.prestador.status, "inativo");
    assert.equal((await c(con, `${PJ}/${id}/documentos`, "POST", { tipo: "aditivo" })).s, 403);
    ok("esteira PJ: encerrar gera o distrato; inativa só com aceite, lista completa e data alcançada; consultor não gera documento");
    await c(adm, `${PJ}/config`, "PUT", { esteira: { ...est, ligada: false } }); }
  // ── RH: pessoas CLT e estágio, ausências, lotes dos vales, processos e vaga
  { const PJ = "/api/prestadores-pj", R = `${PJ}/rh`, mes = (n) => { const d = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
    assert.equal((await c(con, R)).s, 403); assert.equal((await c(con, `${R}/pessoas`, "POST", { nome: "X Y", vinculo: "clt" })).s, 403);
    const clt = await c(adm, `${R}/pessoas`, "POST", { nome: "Rita Lopes Teste", vinculo: "clt", cargo: "Assistente", cpf: "529.982.247-25", inicio_em: "2025-01-10", salario_centavos: 200000, vt_diaria_centavos: 1000, dias_presenciais_semana: 5, va_diaria_centavos: 3300, vr_centavos: 15000, pix_chave: "rita@exemplo.test" });
    assert.equal(clt.s, 201, JSON.stringify(clt.j));
    const est = await c(adm, `${R}/pessoas`, "POST", { nome: "Edu Reis Teste", vinculo: "estagio", inicio_em: "2026-07-01", fim_em: mes(1) + "-15", vt_diaria_centavos: 800, ja_admitido: true }); assert.equal(est.s, 201);
    let p = (await c(adm, R)).j; const adm1 = p.processos.find((x) => x.rh_pessoa_id === clt.j.id);
    assert.equal(adm1.tipo, "admissao_clt"); assert.equal(adm1.itens.length, 9); assert.ok(adm1.atrasados > 0, "admissão com início no passado nasce com itens vencidos");
    assert.ok(!p.processos.some((x) => x.rh_pessoa_id === est.j.id), "quem já estava na empresa não abre admissão");
    assert.equal(p.pessoas.find((x) => x.id === clt.j.id).ferias.saldo, 30); assert.ok(p.pessoas.find((x) => x.id === est.j.id).recesso.direito >= 12);
    ok("RH: cadastrar CLT abre a admissão com lista e prazos; saldo de férias e de recesso calculados; consultor não entra");
    // lote de transporte: CLT com desconto, estagiário sem; PJ entra quando tem auxílio no cadastro
    const pj = (await c(adm, PJ, "POST", { nome: "Paulo Dias Teste", email: "paulo@exemplo.test", status: "ativo" })).j; await c(adm, `${PJ}/${pj.id}`, "PATCH", { vt_diaria_centavos: 1200, dias_presenciais_semana: 2 });
    const vt = await c(adm, `${R}/lotes`, "POST", { tipo: "vt", competencia: mes(2) }); assert.equal(vt.s, 201, JSON.stringify(vt.j));
    const it = (n) => vt.j.itens.find((x) => x.nome.startsWith(n));
    assert.equal(it("Rita").desconto_centavos, 5000); assert.equal(it("Rita").valor_centavos, it("Rita").dias * 1000); assert.equal(it("Paulo").desconto_centavos, 0); assert.ok(it("Paulo").dias < it("Rita").dias); assert.equal(it("Edu"), undefined); // termo já acabou
    const aj = await c(adm, `${R}/lotes/${vt.j.id}/item`, "PUT", { pessoa: `rh:${clt.j.id}`, dias: 10 }); assert.equal(aj.j.itens.find((x) => x.nome.startsWith("Rita")).valor_centavos, 10000); assert.equal(aj.j.total_centavos, 10000 + it("Paulo").valor_centavos);
    // crédito de 2 dias: abate do valor e o lote refeito mantém o crédito lançado
    const cr = await c(adm, `${R}/lotes/${vt.j.id}/item`, "PUT", { pessoa: `rh:${clt.j.id}`, credito_dias: 2 }); assert.equal(cr.s, 200, JSON.stringify(cr.j)); assert.equal(cr.j.itens.find((x) => x.nome.startsWith("Rita")).valor_centavos, 8000);
    const refeito = await c(adm, `${R}/lotes`, "POST", { tipo: "vt", competencia: mes(2) }); assert.equal(refeito.j.itens.find((x) => x.nome.startsWith("Rita")).credito_dias, 2);
    await c(adm, `${R}/lotes/${vt.j.id}/item`, "PUT", { pessoa: `rh:${clt.j.id}`, dias: 10, credito_dias: 0 });
    assert.equal((await c(adm, `${R}/lotes/${vt.j.id}/item`, "PUT", { pessoa: `rh:${clt.j.id}` })).s, 422);
    assert.equal((await c(adm, `${R}/lotes/${vt.j.id}/pagar`, "POST", {})).s, 409); assert.equal((await c(adm, `${R}/lotes/${vt.j.id}/aprovar`, "POST", {})).s, 200);
    assert.equal((await c(adm, `${R}/lotes/${vt.j.id}/item`, "PUT", { pessoa: `rh:${clt.j.id}`, dias: 3 })).s, 409); assert.equal((await c(adm, `${R}/lotes`, "POST", { tipo: "vt", competencia: mes(2) })).s, 409);
    const csv = await fetch(`${B}${R}/lotes/${vt.j.id}/planilha.csv`, { headers: { ...H, cookie: adm } }); assert.equal(csv.status, 200); assert.match(await csv.text(), /Rita Lopes Teste;CLT;10;0;10,00;100,00;50,00;rita@exemplo.test/);
    assert.equal((await c(adm, `${R}/lotes/${vt.j.id}/pagar`, "POST", {})).j.status, "pago");
    ok("RH: lote de transporte com desconto só de CLT, PJ pela escala, ajuste de dias, aprovação trava o lote, planilha e pagamento");
    // férias: valida a lei, consome o saldo e tira os dias do vale-alimentação
    const F = (b) => c(adm, `${R}/ausencias`, "POST", { pessoa: `rh:${clt.j.id}`, tipo: "ferias", ...b });
    assert.equal((await F({ inicio: mes(3) + "-01", fim: mes(3) + "-03" })).s, 422);
    const fer = await F({ inicio: mes(3) + "-01", fim: mes(3) + "-20", aprovar: true }); assert.equal(fer.s, 201, JSON.stringify(fer.j));
    assert.equal((await F({ inicio: mes(3) + "-10", fim: mes(3) + "-25" })).s, 422); // saldo já não comporta
    assert.equal((await c(adm, `${R}/ausencias`, "POST", { pessoa: `rh:${clt.j.id}`, tipo: "atestado", inicio: mes(3) + "-05", fim: mes(3) + "-06" })).s, 409);
    assert.equal((await c(adm, `${R}/ausencias`, "POST", { pessoa: `pj:${pj.id}`, tipo: "ferias", inicio: mes(3) + "-01", fim: mes(3) + "-10" })).s, 422);
    const rec = await c(adm, `${R}/ausencias`, "POST", { pessoa: `pj:${pj.id}`, tipo: "recesso", inicio: mes(3) + "-01", fim: mes(3) + "-10" }); assert.equal(rec.s, 201); assert.equal(rec.j.status, "pedido");
    assert.equal((await c(adm, `${R}/ausencias/${rec.j.id}/decidir`, "POST", { aprovar: true })).j.status, "aprovado"); assert.equal((await c(adm, `${R}/ausencias/${rec.j.id}/decidir`, "POST", { aprovar: false })).s, 409);
    p = (await c(adm, R)).j; assert.equal(p.pessoas.find((x) => x.id === clt.j.id).ferias.saldo, 10);
    const va = (await c(adm, `${R}/lotes`, "POST", { tipo: "va", competencia: mes(3) })).j, cheio = (await c(adm, `${R}/lotes`, "POST", { tipo: "va", competencia: mes(4) })).j;
    assert.equal(va.itens.length, 1); assert.ok(va.itens[0].dias < cheio.itens[0].dias - 10, "férias tiram os dias do vale"); assert.equal(va.itens[0].vr_centavos + va.itens[0].va_centavos, va.itens[0].valor_centavos); assert.equal(cheio.itens[0].vr_centavos, 15000);
    const pac = await c(adm, `${R}/folha/pacote?competencia=${mes(3)}`); assert.equal(pac.s, 200, JSON.stringify(pac.j));
    assert.match(pac.j.texto, /Férias:\n- Rita Lopes Teste: 01\/\d\d\/\d{4} a 20\/\d\d\/\d{4} \(20 dias\)/); assert.match(pac.j.texto, /Pessoas no mês:\n- Rita Lopes Teste \(CLT, Assistente\)/); assert.doesNotMatch(pac.j.texto, /Paulo Dias/);
    ok("RH: férias fora da lei não entram, período repetido não entra, PJ só combina recesso; férias baixam o saldo e os dias do vale-alimentação");
    // vaga com candidatos e mensagem pronta
    const vg = await c(adm, `${R}/processos`, "POST", { cargo: "Analista de Marketplaces", requisitos: "Excel; experiência com anúncios" }); assert.equal(vg.s, 201);
    const cd = await c(adm, `${R}/processos/${vg.j.id}/candidatos`, "POST", { nome: "Caio Souza", email: "caio@exemplo.test" }); assert.equal(cd.s, 201);
    const mv = await c(adm, `${R}/candidatos/${cd.j.id}`, "PATCH", { etapa: "video" }); assert.match(mv.j.mensagem, /^Olá, Caio!.*Analista de Marketplaces.*1 minuto/);
    assert.equal((await c(adm, `${R}/processos/${adm1.id}/candidatos`, "POST", { nome: "Não Pode" })).s, 404);
    ok("RH: vaga com lista, candidato por etapa e mensagem pronta para enviar");
    // desligamento: lista própria; só inativa com a lista fechada, a data alcançada e a esteira ligada
    const dl = await c(adm, `${R}/pessoas/${clt.j.id}/desligar`, "POST", { ultimo_dia: hoje }); assert.equal(dl.s, 201, JSON.stringify(dl.j)); assert.equal(dl.j.tipo, "desligamento_clt");
    assert.equal((await c(adm, `${R}/pessoas/${clt.j.id}/desligar`, "POST", { ultimo_dia: hoje })).s, 409);
    for (const i of dl.j.itens) assert.equal((await c(adm, `${R}/processos/${dl.j.id}/item`, "PUT", { k: i.k, feito: true })).s, 200);
    await c(adm, `${R}/rodar`, "POST", {}); assert.equal((await c(adm, R)).j.pessoas.find((x) => x.id === clt.j.id).ativo, true); // esteira desligada: nada sai sozinho
    const cfg = (await c(adm, `${PJ}/config`)).j, e2 = { ...cfg.esteira, ligada: true }; delete e2.desde; await c(adm, `${PJ}/config`, "PUT", { esteira: e2 });
    const rd = await c(adm, `${R}/rodar`, "POST", {}); assert.equal(rd.s, 200, JSON.stringify(rd.j));
    p = (await c(adm, R)).j; assert.equal(p.pessoas.find((x) => x.id === clt.j.id).ativo, false); assert.equal(p.processos.find((x) => x.id === dl.j.id).status, "concluido");
    await c(adm, `${PJ}/config`, "PUT", { esteira: { ...e2, ligada: false } });
    ok("RH: desligar abre a lista; com tudo conferido e na data, a rodada inativa a pessoa (só com a esteira ligada)"); }
  // ── provas PJ: entrega com evidência trava a nota; declaração de autonomia; sinais de risco; dossiê
  { const PJ = "/api/prestadores-pj", comp = hoje.slice(0, 7) + "-01";
    const novo = (await c(adm, PJ, "POST", { nome: "Nina Prova Teste", cpf: "529.982.247-25", cnpj: "11.222.333/0001-81", razao_social: "NINA PROVA ME", email: "nina@exemplo.test", pix_tipo: "cpf", pix_chave: "52998224725", status: "ativo", inicio_em: "2026-01-10" })).j;
    const tok = novo.link_portal.split("/pj/")[1], P = `/api/public/pj/${tok}`;
    const d = pg.getPgClient("teste"); await d.connect(); await d.query("SET search_path TO public, extensoes");
    const { rows: [nota] } = await d.query("INSERT INTO pj_notas (prestador_id, origem, competencia, numero, valor_bruto_centavos, valor_liquido_centavos) VALUES ($1, 'manual', $2, '77', 300000, 300000) RETURNING id", [novo.id, comp]); await d.end();
    let det = (await c(adm, `${PJ}/${novo.id}`)).j; assert.equal(det.grau, "alto");
    assert.deepEqual(det.sinais.map((x) => x.k).sort(), ["pix_cpf", "sem_contrato", "sem_declaracao"]);
    assert.ok((await c(adm, `${PJ}/sinais`)).j.items.some((x) => x.id === novo.id));
    ok("provas PJ: sinais de risco saem dos fatos do cadastro (Pix em CPF, sem contrato, sem declaração)");
    // sem a exigência, a nota segue; com ela, aprovar e pagar ficam travados até a entrega conferida
    const cfg = (await c(adm, `${PJ}/config`)).j; await c(adm, `${PJ}/config`, "PUT", { provas: { ...cfg.provas, exige_entrega: true } });
    const ap = await c(adm, `${PJ}/notas/${nota.id}/aprovar`, "POST", {}); assert.equal(ap.s, 409); assert.match(ap.j.error, /ainda não registrou a entrega/);
    assert.equal((await chamar(B, null, `${P}/entregas`, "POST", { competencia: comp, descricao: "feito", evidencias: [] })).s, 422);
    assert.equal((await chamar(B, null, `${P}/entregas`, "POST", { competencia: comp, descricao: "Otimizei 40 anúncios da Acme e entreguei o relatório do mês.", evidencias: [{ tipo: "link", valor: "javascript:alert(1)" }] })).s, 422);
    const en = await chamar(B, null, `${P}/entregas`, "POST", { competencia: comp, descricao: "Otimizei 40 anúncios da Acme e entreguei o relatório do mês.", evidencias: [{ tipo: "link", valor: "https://docs.exemplo.test/relatorio" }] }); assert.equal(en.s, 201, JSON.stringify(en.j));
    assert.match((await c(adm, `${PJ}/notas/${nota.id}/aprovar`, "POST", {})).j.error, /não foi conferida/);
    assert.equal((await c(con, `${PJ}/entregas/${en.j.id}/conferir`, "POST", { aceitar: true })).s, 403);
    assert.equal((await c(adm, `${PJ}/entregas/${en.j.id}/conferir`, "POST", { aceitar: false })).s, 422); // ajuste pede o motivo
    assert.equal((await c(adm, `${PJ}/entregas/${en.j.id}/conferir`, "POST", { aceitar: false, observacao: "faltou o link da pasta" })).s, 200);
    assert.match((await c(adm, `${PJ}/notas/${nota.id}/aprovar`, "POST", {})).j.error, /voltou para ajuste/);
    const en2 = await chamar(B, null, `${P}/entregas`, "POST", { competencia: comp, descricao: "Otimizei 40 anúncios da Acme e entreguei o relatório do mês.", evidencias: [{ tipo: "link", valor: "https://docs.exemplo.test/relatorio" }, { tipo: "link", valor: "https://drive.exemplo.test/pasta" }] });
    assert.equal((await c(adm, `${PJ}/entregas/${en2.j.id}/conferir`, "POST", { aceitar: true })).s, 200); assert.equal((await c(adm, `${PJ}/entregas/${en2.j.id}/conferir`, "POST", { aceitar: true })).s, 409);
    assert.equal((await chamar(B, null, `${P}/entregas`, "POST", { competencia: comp, descricao: "Tentando trocar a entrega já conferida deste mês.", evidencias: [{ tipo: "link", valor: "https://x.exemplo.test/a" }] })).s, 409);
    assert.equal((await c(adm, `${PJ}/notas/${nota.id}/aprovar`, "POST", {})).s, 200); assert.equal((await c(adm, `${PJ}/notas/${nota.id}/pagar`, "POST", {})).s, 200);
    await c(adm, `${PJ}/config`, "PUT", { provas: { ...cfg.provas, exige_entrega: false } });
    ok("provas PJ: nota não é aprovada nem paga sem entrega conferida; ajuste pede motivo; conferida não se altera");
    // declaração do próprio prestador: "não" vira sinal alto
    assert.equal((await chamar(B, null, `${P}/autonomia`, "POST", { outros_clientes: true, define_horario: false, meios_proprios: true, pode_substituir: true, nome: "Nina Prova Teste" })).s, 200);
    det = (await c(adm, `${PJ}/${novo.id}`)).j; assert.ok(det.sinais.some((x) => x.k === "declarou_define_horario")); assert.ok(!det.sinais.some((x) => x.k === "sem_declaracao")); assert.equal(det.entregas[0].status, "conferida");
    assert.ok((await chamar(B, null, P)).j.autonomia.respondida_em);
    const ds = await fetch(`${B}${PJ}/${novo.id}/dossie`, { headers: { ...H, cookie: adm } }), html = await ds.text(); assert.equal(ds.status, 200);
    assert.match(html, /Dossiê do contrato/); assert.match(html, /NINA PROVA ME/); assert.match(html, /Otimizei 40 anúncios/); assert.match(html, /não define os próprios horários/); assert.match(html, /SHA-256 deste dossiê: [0-9a-f]{64}/);
    assert.equal((await fetch(`${B}${PJ}/${novo.id}/dossie`, { headers: { ...H, cookie: con } })).status, 403);
    ok("provas PJ: declaração de autonomia entra nos sinais; o dossiê junta contrato, notas, entregas e pontos de atenção, com hash"); }
  // ── e-mail: servidor, porta, login e senha em campos separados; a senha nunca volta para a tela
  { const I = "/api/integracoes", senha = "S3nha:de@teste/1";
    assert.equal((await c(con, I)).s, 403);
    assert.equal((await c(adm, `${I}/email`, "PUT", { campos: { servidor: "smtp.exemplo.test", porta: "465", usuario: "não é e-mail", senha } })).s, 422);
    assert.equal((await c(adm, `${I}/email`, "PUT", { campos: { servidor: "smtp.exemplo.test", porta: "465", usuario: "rh@exemplo.test", senha } })).s, 200);
    const mail = (await c(adm, I)).j.itens.find((x) => x.id === "email"), campo = (k) => mail.campos.find((x) => x.chave === k);
    assert.equal(mail.status, "configurado", JSON.stringify(mail)); assert.equal(campo("usuario").valor, "rh@exemplo.test"); assert.equal(campo("senha").valor, "••••••••");
    assert.ok(!JSON.stringify(mail).includes("S3nha"), "a senha não aparece no painel");
    const d = pg.getPgClient("teste"); await d.connect(); const { rows: [g] } = await d.query("SELECT valor->'email'->'campos'->>'senha' AS s FROM config WHERE chave = 'integracoes'"); await d.end();
    assert.match(g.s, /^v1:/); assert.ok(!g.s.includes("S3nha"), "a senha fica cifrada no banco");
    const t = await c(adm, `${I}/email/testar`, "POST", {}); assert.equal(t.j.ok, false, JSON.stringify(t.j)); // servidor de mentira: o teste diz que falhou, sem derrubar nada
    ok("e-mail: login e senha em campos próprios, senha cifrada no banco e mascarada na tela; o teste acusa servidor inválido"); }
  // ── Autentique: uma Autentique de mentira (mesmo protocolo: GraphQL, multipart, avisos) e a API apontada para ela
  { const { createServer: http } = await import("node:http");
    const docs = new Map(), fake = { pedidos: [], recusarChave: false };
    const srv = http((req, res) => { const partes = []; req.on("data", (d) => partes.push(d)); req.on("end", () => {
      const corpo = Buffer.concat(partes).toString("utf8"), sai = (st, j) => { res.writeHead(st, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
      if (fake.recusarChave || req.headers.authorization !== "Bearer chave-de-teste-123") return sai(401, { errors: [{ message: "unauthenticated" }] });
      const visao = (d) => ({ id: d.id, name: d.name, files: { original: "https://fake.test/o.pdf", signed: d.signers.every((x) => x.signed) ? `https://fake.test/${d.id}-assinado.pdf` : null },
        signatures: [{ public_id: "dono", name: "Conta", email: "conta@fake.test", action: null, link: null, signed: null, rejected: null },
          ...d.signers.map((x, i) => ({ public_id: `s${i}`, name: x.email.split("@")[0], email: x.email, action: { name: x.action }, link: { short_link: `https://assina.fake.test/${d.id}/${i}` }, signed: x.signed ? { created_at: x.signed } : null, rejected: x.rejected ? { created_at: x.rejected, reason: "valor errado" } : null }))] });
      if ((req.headers["content-type"] ?? "").startsWith("multipart/form-data")) {
        const parte = (n) => new RegExp(`name="${n}"[^\\r\\n]*(?:\\r\\n[^\\r\\n]+)*\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`).exec(corpo)?.[1];
        const op = JSON.parse(parte("operations")), id = createHash("sha256").update(String(docs.size) + op.variables.document.name).digest("hex").slice(0, 32);
        const d = { id, name: op.variables.document.name, signers: op.variables.signers.map((x) => ({ ...x })) }; docs.set(id, d);
        fake.pedidos.push({ query: op.query, variables: op.variables, map: parte("map"), arquivo: parte("file"), tipo: /name="file"; filename="([^"]+)"/.exec(corpo)?.[1] });
        return sai(200, { data: { createDocument: visao(d) } });
      }
      const q = JSON.parse(corpo).query, id = /document\(id: "([^"]+)"\)/.exec(q)?.[1];
      if (id) return docs.has(id) ? sai(200, { data: { document: visao(docs.get(id)) } }) : sai(200, { errors: [{ message: "document not found" }] });
      return sai(200, { data: { documents: { total: docs.size } } });
    }); });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const a = await subir({ AUTENTIQUE_URL: `http://127.0.0.1:${srv.address().port}/v2/graphql` }), ca = (...x) => chamar(a.B, ...x);
    const PJ = "/api/prestadores-pj", I = "/api/integracoes/autentique_api", agora = () => new Date().toISOString();
    const lista = async () => (await ca(adm, "/api/integracoes")).j.itens.find((x) => x.id === "autentique_api");
    assert.equal((await lista()).status, "desligado");
    await ca(adm, I, "PUT", { campos: { token: "chave-de-teste-123" } }); assert.equal((await lista()).status, "parcial");
    await ca(adm, I, "PUT", { campos: { empresa_nome: "Diretoria", empresa_email: "diretoria@exemplo.test" } });
    let it = await lista(); assert.match(it.detalhe, /MODO DE TESTE/); assert.ok(!JSON.stringify(it).includes("chave-de-teste-123"), "a chave não aparece no painel");
    assert.equal((await ca(adm, `${I}/testar`, "POST", {})).j.ok, true);
    ok("Autentique: sem chave fica desligada, sem quem assina pela empresa fica parcial, nasce em modo de teste e o Testar confere a chave");
    // prestador: gerar o contrato manda para a Autentique com a pessoa e a empresa
    const cad = { nome: "Otto Braga Teste", cpf: "529.982.247-25", cnpj: "45.723.174/0001-10", razao_social: "OTTO BRAGA ME", email: "otto@exemplo.test", cargo: "Analista", atividade: "gestão de anúncios", cep: "11045000", logradouro: "Rua C", numero: "9", bairro: "Gonzaga", cidade: "Santos", uf: "SP", pix_tipo: "cnpj", pix_chave: "45723174000110", valor_mensal_centavos: 280000, status: "ativo" };
    const p = (await ca(adm, PJ, "POST", cad)).j, P = `/api/public/pj/${p.link_portal.split("/pj/")[1]}`;
    const g = await ca(adm, `${PJ}/${p.id}/documentos`, "POST", { tipo: "contrato" }); assert.equal(g.s, 201, JSON.stringify(g.j)); assert.equal(g.j.autentique, true);
    const ped = fake.pedidos.at(-1); assert.deepEqual(ped.variables.signers, [{ email: "otto@exemplo.test", action: "SIGN" }, { email: "diretoria@exemplo.test", action: "SIGN" }]);
    assert.match(ped.query, /sandbox: true/); assert.equal(JSON.parse(ped.map).file[0], "variables.file"); assert.equal(ped.tipo, "contrato.html"); assert.match(ped.arquivo, /OTTO BRAGA ME/); assert.match(ped.arquivo, /^<!doctype html>/);
    const noPortal = (await chamar(a.B, null, P)).j.documentos[0]; assert.match(noPortal.link_assinatura, /^https:\/\/assina\.fake\.test\/[0-9a-f]+\/0$/); assert.ok(!JSON.stringify(noPortal).includes("diretoria@"), "o portal não mostra os outros signatários");
    assert.equal((await chamar(a.B, null, `${P}/documentos/${g.j.id}/aceitar`, "POST", { nome: "Otto Braga Teste", cpf: "52998224725", li: true })).s, 409);
    ok("Autentique: o contrato do prestador vai em HTML com a pessoa e a empresa como signatários; o portal mostra só o link dele e o aceite interno fica fechado");
    // só um assinou: segue pendente; os dois assinaram e chegou o aviso: vale como aceite
    let det = (await ca(adm, `${PJ}/${p.id}`)).j; const env1 = det.documentos[0]; assert.equal(env1.assinatura, "enviado"); assert.equal(env1.sandbox, true);
    const fd = [...docs.values()].at(-1); fd.signers[0].signed = agora();
    assert.equal((await ca(adm, `${PJ}/assinaturas/${env1.assinatura_id}/atualizar`, "POST", {})).j.situacao, "pendente"); assert.equal((await ca(adm, `${PJ}/${p.id}`)).j.documentos[0].status, "pendente");
    fd.signers[1].signed = agora();
    assert.equal((await chamar(a.B, null, "/api/public/webhooks/autentique", "POST", { event: { type: "document.finished", data: { id: "0000000000000000aaaa" } } })).s, 200); // id que não é nosso: ignora
    assert.equal((await ca(adm, `${PJ}/${p.id}`)).j.documentos[0].status, "pendente");
    assert.equal((await chamar(a.B, null, "/api/public/webhooks/autentique", "POST", { event: { type: "document.finished", data: { id: fd.id, signatures: [{ signed: true }] } } })).s, 200);
    det = (await ca(adm, `${PJ}/${p.id}`)).j; assert.equal(det.documentos[0].status, "aceito"); assert.equal(det.documentos[0].via, "autentique"); assert.equal(det.documentos[0].assinatura, "assinado"); assert.match(det.documentos[0].pdf_assinado, /assinado\.pdf$/);
    assert.ok(det.eventos.some((e) => e.tipo === "documento_aceito" && /Autentique.*modo de teste/.test(e.detalhe))); assert.ok(!det.sinais.some((x) => x.k === "sem_contrato"));
    ok("Autentique: com um só assinando segue pendente; o aviso só manda conferir na API; todos assinaram vale como aceite, com o PDF e a marca de teste");
    // recusa avisa e devolve o documento para o aceite no portal; chave recusada não derruba a geração
    const ad = await ca(adm, `${PJ}/${p.id}/documentos`, "POST", { tipo: "aditivo" }); const fr = [...docs.values()].at(-1); fr.signers[0].rejected = agora();
    const envA = (await ca(adm, `${PJ}/${p.id}`)).j.documentos.find((x) => x.id === ad.j.id);
    assert.equal((await ca(adm, `${PJ}/assinaturas/${envA.assinatura_id}/atualizar`, "POST", {})).j.situacao, "recusado");
    det = (await ca(adm, `${PJ}/${p.id}`)).j; assert.ok(det.eventos.some((e) => e.tipo === "documento_recusado" && /valor errado/.test(e.detalhe)));
    fake.recusarChave = true; const semAut = await ca(adm, `${PJ}/${p.id}/documentos`, "POST", { tipo: "aditivo" }); fake.recusarChave = false;
    assert.equal(semAut.s, 201); assert.equal(semAut.j.autentique, false); assert.ok((await ca(adm, `${PJ}/${p.id}`)).j.eventos.some((e) => e.tipo === "autentique_falhou" && /recusou a chave/.test(e.detalhe)));
    assert.equal((await chamar(a.B, null, `${P}/documentos/${semAut.j.id}/aceitar`, "POST", { nome: "Otto Braga Teste", cpf: "52998224725", li: true })).s, 200);
    ok("Autentique: recusa fica registrada com o motivo; se a Autentique falha, o documento sai do mesmo jeito e é aceito no portal");
    // RH: o PDF do contrato de trabalho ou do termo de estágio, com a pessoa, a empresa e mais quem precisar
    const R = `${PJ}/rh`, pes = (await ca(adm, `${R}/pessoas`, "POST", { nome: "Íris Souza Teste", vinculo: "estagio", email: "iris@exemplo.test", ja_admitido: true })).j;
    const sem = (await ca(adm, `${R}/pessoas`, "POST", { nome: "Sem Email Teste", vinculo: "clt", ja_admitido: true })).j;
    const mandar = async (id, arquivo, extra = {}) => { const f = new FormData(); f.set("titulo", "Termo de estágio"); f.set("outros", "coordenador@faculdade.test"); f.set("arquivo", arquivo); for (const [k, v] of Object.entries(extra)) f.set(k, v);
      const r = await fetch(`${a.B}${R}/pessoas/${id}/assinaturas`, { method: "POST", headers: { "x-requested-with": "place2u", cookie: adm }, body: f }); return { s: r.status, j: await r.json().catch(() => null) }; };
    const pdf = new File([Buffer.from("%PDF-1.4 teste")], "termo.pdf", { type: "application/pdf" });
    assert.equal((await mandar(pes.id, new File(["oi"], "termo.txt", { type: "text/plain" }))).s, 422); assert.equal((await mandar(sem.id, pdf)).s, 422);
    const rh = await mandar(pes.id, pdf); assert.equal(rh.s, 201, JSON.stringify(rh.j));
    assert.deepEqual(fake.pedidos.at(-1).variables.signers.map((x) => x.email), ["iris@exemplo.test", "coordenador@faculdade.test", "diretoria@exemplo.test"]); assert.match(fake.pedidos.at(-1).arquivo, /^%PDF/);
    const painel = (await ca(adm, R)).j; assert.equal(painel.autentique, true); assert.equal(painel.assinaturas.find((x) => x.rh_pessoa_id === pes.id).status, "enviado");
    assert.equal((await mandar(pes.id, pdf, { outros: "iris@exemplo.test" })).s, 422); // mesmo e-mail duas vezes: nem chega a ir
    ok("Autentique: o RH envia o PDF pronto com a pessoa, o coordenador e a empresa; sem PDF ou sem e-mail não vai");
    // com segredo cadastrado, aviso sem a assinatura certa é recusado
    await ca(adm, I, "PUT", { campos: { webhook_segredo: "segredo-dos-avisos" } });
    const corpo = JSON.stringify({ event: { type: "document.finished", data: { id: fd.id } } }), mac = createHmac("sha256", "segredo-dos-avisos").update(corpo).digest("hex");
    const aviso = (h) => fetch(`${a.B}/api/public/webhooks/autentique`, { method: "POST", headers: { "content-type": "application/json", ...h }, body: corpo }).then((r) => r.status);
    assert.equal(await aviso({}), 401); assert.equal(await aviso({ "x-autentique-signature": "0".repeat(64) }), 401); assert.equal(await aviso({ "x-autentique-signature": mac }), 200);
    await ca(adm, I, "PUT", { campos: { modo: "valendo" } }); assert.match((await lista()).detalhe, /^Valendo/);
    await ca(adm, `${PJ}/${p.id}/documentos`, "POST", { tipo: "aditivo" }); assert.doesNotMatch(fake.pedidos.at(-1).query, /sandbox/);
    ok("Autentique: com segredo, aviso sem a assinatura certa é recusado; escrevendo valendo, o documento deixa de ir em modo de teste");
    await ca(adm, I, "PUT", { campos: { token: null, empresa_email: null, webhook_segredo: null, modo: null } }); srv.close(); }
  // ── Google fora do ar: chave fictícia e saída bloqueada (nada chega ao Google)
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const chave = join(dir, "sa.json"); writeFileSync(chave, JSON.stringify({ type: "service_account", client_email: "teste@teste.iam.gserviceaccount.com", private_key: privateKey }));
  const morto = "http://127.0.0.1:9", g = await subir({ GOOGLE_SA_JSON: chave, GOOGLE_AGENDA_HUB: "hub@exemplo.test", HTTPS_PROXY: morto, https_proxy: morto });
  const r = await chamar(g.B, null, `${pub}/slots?contrato=${k.id}&de=${de}`); assert.equal(r.s, 503, JSON.stringify(r.j)); assert.match(r.j.error, /agenda de Ricardo/);
  assert.equal((await chamar(g.B, null, `${pub}/marcar?contrato=${k.id}`, "POST", { inicio: slots[6] })).s, 503);
  ok("Google fora do ar: o cliente não marca às cegas");
  const ag = await chamar(g.B, adm, `/api/agenda?de=${hoje}&dias=31`); assert.equal(ag.s, 200); assert.ok(ag.j.sem_google.includes("Ricardo"));
  const eqp = await chamar(g.B, adm, "/api/eventos", "POST", { tipo: "interno", titulo: "Teste", especialista_id: k.especialista_id, inicio: slots[6], duracao_min: 30 }); assert.equal(eqp.s, 201); assert.match(eqp.j.aviso, /Google/);
  ok("Google fora do ar: a equipe marca, com aviso");
  console.log(`\n${n} verificações passaram.`);
} finally {
  for (const p of filhos) p.kill("SIGKILL");
  await pg.stop().catch(() => {}); rmSync(dir, { recursive: true, force: true });
}
