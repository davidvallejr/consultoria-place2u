/**
 * Portal de cursos: o seller se cadastra sozinho na página de divulgação, assiste às aulas abertas e paga as outras.
 * Aqui ficam as regras de liberação e a página pública (HTML único, o mesmo visual do gerador de proposta).
 */
import { CASES, CSS, destaque, esc, moeda } from "./proposta.ts";

/* ── liberação das aulas ── */
export interface AulaPortal { id: string; modulo_id: string; liberacao?: string | null; preco_centavos?: number | null }
export interface AcessoAluno { gratis_ate: string | Date; tudo_ate?: string | Date | null; /** aulas pagas */ aulas: ReadonlySet<string>; /** cursos pagos por inteiro */ cursos: ReadonlySet<string> }
/** sem escolha na aula, o primeiro módulo é aberto e o resto é pago */
export const aulaAberta = (a: AulaPortal, primeiroModulo: string | undefined) => (a.liberacao ? a.liberacao === "livre" : a.modulo_id === primeiroModulo);
/** o que foi pago fica para sempre; as abertas valem pelos dias de teste; a liderança pode abrir tudo por um período */
export function aulaLiberada(a: AulaPortal, cursoId: string, primeiroModulo: string | undefined, x: AcessoAluno, agora = new Date()): boolean {
  const vale = (d: string | Date | null | undefined) => !!d && new Date(d).getTime() > agora.getTime();
  return x.aulas.has(a.id) || x.cursos.has(cursoId) || vale(x.tudo_ate) || (aulaAberta(a, primeiroModulo) && vale(x.gratis_ate));
}
/** preço da aula: o dela, senão o do curso, senão o padrão do portal */
export const precoDaAula = (a: { preco_centavos?: number | null }, curso: { preco_aula_centavos?: number | null }, padrao: number) => a.preco_centavos ?? curso.preco_aula_centavos ?? padrao;

/* ── cadastro (os mesmos dados do formulário da lp.place2u.com.br) ── */
export const CANAIS_LEAD = ["Mercado Livre", "Amazon", "Americanas marketplace", "Shopee", "Olist", "Magazine Luiza", "Outros", "Ainda não vendo nos marketplaces"] as const;
export const FUNCIONARIOS_LEAD = ["1 a 5", "6 a 10", "Mais de 10"] as const;
export const FATURAMENTO_LEAD = ["Até R$7.000", "R$7mil a R$40mil", "R$40mil a R$100mil", "R$100mil a R$300mil", "R$300mil a R$1 milhão", "Acima de R$1 milhão"] as const;

export const slugDe = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");

/* ── página de divulgação ── */
/** o que se edita; vazio = texto padrão tirado do curso */
/* ── leads: quem se cadastrou sozinho ── */
export const ETAPAS_LEAD = [{ id: "novo", rotulo: "Novo" }, { id: "contato", rotulo: "Em contato" }, { id: "negociacao", rotulo: "Negociando" }, { id: "ganho", rotulo: "Virou cliente" }, { id: "perdido", rotulo: "Sem interesse" }] as const;
export type EtapaLead = (typeof ETAPAS_LEAD)[number]["id"];
export interface SinaisLead { comprou: number; /** abriu o pagamento e não pagou */ em_aberto: number; aulas_vistas: number; criado_em: string; ultimo_acesso: string | null }
/** quem chamar primeiro, pelo que a pessoa fez no portal. quente: pagou, quis pagar ou viu 3 aulas; morno: viu alguma ou voltou outro dia */
export function interesseDoLead(a: SinaisLead): { nivel: "quente" | "morno" | "frio"; motivo: string } {
  if (a.comprou > 0) return { nivel: "quente", motivo: "já comprou" };
  if (a.em_aberto > 0) return { nivel: "quente", motivo: "abriu o pagamento e não pagou" };
  if (a.aulas_vistas >= 3) return { nivel: "quente", motivo: `viu ${a.aulas_vistas} aulas` };
  if (a.aulas_vistas > 0) return { nivel: "morno", motivo: a.aulas_vistas === 1 ? "viu 1 aula" : `viu ${a.aulas_vistas} aulas` };
  if (a.ultimo_acesso && Date.parse(a.ultimo_acesso) - Date.parse(a.criado_em) > 12 * 3_600_000) return { nivel: "morno", motivo: "voltou ao portal" };
  return { nivel: "frio", motivo: "só se cadastrou" };
}

export interface TextosPagina { titulo?: string; abertura?: string; para_quem?: string[]; aprende?: string[]; botao?: string; cases?: boolean }
export interface DadosPagina {
  curso: { id: string; slug: string; titulo: string; descricao: string | null; capa_url: string | null; preco_curso_centavos: number | null; modulos: { titulo: string; aulas: { titulo: string; aberta: boolean }[] }[] };
  textos: TextosPagina; dias: number; preco_aula_centavos: number; base: string; marca?: { nome: string; destaque?: string };
}
export interface DadosVitrine { cursos: { titulo: string; descricao: string | null; capa_url: string | null; slug: string; aulas: number }[]; dias: number; preco_aula_centavos: number; base: string; marca?: { nome: string; destaque?: string } }

const abs = (base: string, u: string) => (/^https?:\/\//.test(u) ? u : /^\/(?!\/)/.test(u) ? base + u : "");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const FORM_CSS = `${CSS}
.form{border:1px solid var(--or)}.form input:not([type=checkbox]),.form select{width:100%;padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:#0B1020;color:var(--txt);font:inherit;font-size:16px}
.form input:focus,.form select:focus,.btn:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--or);outline-offset:2px}
.dois{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}@media(max-width:560px){.dois{grid-template-columns:1fr}}
fieldset{border:0;margin-top:12px}legend{font-size:13px;color:var(--mut);margin-bottom:2px}.ops{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}.ops .chk{margin-top:8px}
.erro{display:none;margin-top:14px;padding:12px;border-radius:12px;background:rgba(255,90,90,.12);border:1px solid #ff6b6b;color:#ffc9c9;font-size:14px}
.entrar{color:var(--txt);font-weight:700;font-size:14px}.capa{width:100%;border-radius:16px;margin-top:22px;display:block;aspect-ratio:16/9;object-fit:cover}
details{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-top:8px}summary{cursor:pointer;font-weight:700}
details li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line);font-size:14px;color:#C9D1E3}details ul{list-style:none;margin-top:10px}
.livre{color:var(--ok);font-weight:700;white-space:nowrap}.pago{color:var(--mut);white-space:nowrap}
.lista{list-style:none}.lista li{padding:6px 0 6px 24px;position:relative}.lista li:before{content:"✓";position:absolute;left:0;color:var(--ok);font-weight:800}
.curso{text-decoration:none;color:inherit;display:block}.curso:hover{border-color:var(--or)}.curso img{width:100%;border-radius:10px;aspect-ratio:16/9;object-fit:cover;margin-bottom:10px}.curso h3{font-size:16px;line-height:1.3}.curso small{color:var(--or2);font-weight:600}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`;

function formulario(cursoId: string | null, dias: number, botao: string) {
  const campo = (id: string, rotulo: string, extra: string) => `<div><label for="${id}">${rotulo}</label><input id="${id}" name="${id}" required ${extra}></div>`;
  const lista = (id: string, rotulo: string, ops: readonly string[]) => `<div><label for="${id}">${rotulo}</label><select id="${id}" name="${id}" required><option value="">Escolha</option>${ops.map((o) => `<option>${esc(o)}</option>`).join("")}</select></div>`;
  return `<section id="cadastro"><div class="eyebrow">Cadastro gratuito</div><h2>Crie o seu acesso e comece agora.</h2>
<form class="card form" id="f" novalidate>
<div class="dois">${campo("nome", "Nome", 'autocomplete="name" minlength="3" maxlength="120"')}${campo("email", "E-mail", 'type="email" autocomplete="email" maxlength="200"')}
${campo("telefone", "WhatsApp com DDD", 'type="tel" autocomplete="tel" inputmode="tel" maxlength="30"')}${campo("empresa", "Nome da empresa", 'autocomplete="organization" maxlength="160"')}
${campo("nicho", "Nicho em que atua", 'maxlength="160"')}${lista("funcionarios", "Quantos funcionários tem na sua empresa?", FUNCIONARIOS_LEAD)}</div>
<fieldset><legend>Já vende nos marketplaces? Quais?</legend><div class="ops">${CANAIS_LEAD.map((c) => `<label class="chk"><input type="checkbox" name="canais" value="${esc(c)}"> <span>${esc(c)}</span></label>`).join("")}</div></fieldset>
<div class="dois">${lista("faturamento", "Faturamento mensal da empresa (loja física e online)", FATURAMENTO_LEAD)}${campo("senha", "Crie uma senha (8 caracteres ou mais)", 'type="password" autocomplete="new-password" minlength="8" maxlength="200"')}</div>
<label class="chk"><input type="checkbox" id="aceite" required> <span>Aceito que a Place2u guarde estes dados e fale comigo por WhatsApp e e-mail. <a href="/privacidade" target="_blank" rel="noopener" style="color:var(--or2)">Política de privacidade</a></span></label>
<div class="erro" id="erro" role="alert"></div>
<button class="btn" id="enviar" type="submit">${esc(botao)}</button>
<p style="text-align:center;margin-top:10px;font-size:13px;color:var(--mut)">${plural(dias, "dia", "dias")} de acesso às aulas abertas. Sem cartão.</p>
</form></section>
<script>(function(){var f=document.getElementById('f'),e=document.getElementById('erro'),b=document.getElementById('enviar'),t=b.textContent,CURSO=${JSON.stringify(cursoId).replace(/</g, "\\u003c")};
function erro(m,id){e.textContent=m;e.style.display='block';var x=id&&document.getElementById(id);if(x)x.focus();else e.scrollIntoView({block:'center'});}
f.addEventListener('submit',function(ev){ev.preventDefault();e.style.display='none';
var falta=[].find.call(f.querySelectorAll('input[name],select[name]'),function(x){return x.type!=='checkbox'&&!x.checkValidity();});
if(falta){var r=f.querySelector('label[for="'+falta.id+'"]').textContent;return erro((falta.value.trim()?'Confira o campo: ':'Preencha o campo: ')+r,falta.id);}
var canais=[].map.call(f.querySelectorAll('input[name=canais]:checked'),function(x){return x.value;});if(!canais.length)return erro('Marque onde você já vende (ou "Ainda não vendo nos marketplaces").');
if(!document.getElementById('aceite').checked)return erro('Marque o aceite para criar o acesso.','aceite');
var o={};new URLSearchParams(location.search).forEach(function(v,k){if(/^(utm_[a-z]+|gclid|fbclid)$/.test(k))o[k]=v.slice(0,200);});if(document.referrer)o.veio_de=document.referrer.slice(0,300);
var d={curso_id:CURSO,canais:canais,origem:o,aceite:true};['nome','email','telefone','empresa','nicho','funcionarios','faturamento','senha'].forEach(function(k){d[k]=document.getElementById(k).value;});
b.disabled=true;b.textContent='Criando o seu acesso…';
fetch('/api/aluno/cadastro',{method:'POST',headers:{'content-type':'application/json','x-requested-with':'place2u'},body:JSON.stringify(d)}).then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error||'Não foi possível concluir. Tente de novo.');location.href=CURSO?'/aluno/curso/'+CURSO:'/aluno';});}).catch(function(x){b.disabled=false;b.textContent=t;erro(x.message==='Failed to fetch'?'Sem conexão. Tente de novo.':x.message);});});})();</script>`;
}

function moldura(o: { titulo: string; descricao: string; imagem: string; url: string; marca?: { nome: string; destaque?: string }; botao: string; corpo: string; rodape: string }) {
  const m = o.marca ?? { nome: "Place", destaque: "2u" };
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.titulo)} · ${esc(m.nome)}${esc(m.destaque ?? "")}</title><meta name="description" content="${esc(o.descricao.slice(0, 160))}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(o.titulo)}"><meta property="og:description" content="${esc(o.descricao.slice(0, 200))}"><meta property="og:url" content="${esc(o.url)}">${o.imagem ? `<meta property="og:image" content="${esc(o.imagem)}">` : ""}
<link rel="icon" href="/favicon.svg"><link rel="canonical" href="${esc(o.url)}">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"><style>${FORM_CSS}</style></head>
<body><div class="wrap"><div class="top"><div class="logo">${esc(m.nome)}<b>${esc(m.destaque ?? "")}</b></div><a class="entrar" href="/aluno/entrar">Já tenho acesso</a></div>
${o.corpo}
<div class="foot">${esc(m.nome)}${esc(m.destaque ?? "")} · <a href="/privacidade" style="color:inherit">Privacidade</a></div></div>
<div class="sticky"><div class="in"><div class="p">${o.rodape}</div><a href="#cadastro">${esc(o.botao)}</a></div></div></body></html>`;
}

export function renderPaginaCurso(d: DadosPagina): string {
  const { curso: k, textos: t } = d, aulas = k.modulos.flatMap((m) => m.aulas), abertas = aulas.filter((a) => a.aberta).length;
  const titulo = t.titulo?.trim() || k.titulo, abertura = t.abertura?.trim() || k.descricao || "", botao = t.botao?.trim() || "Começar grátis";
  const aprende = t.aprende?.filter((x) => x.trim()) ?? [], para = t.para_quem?.filter((x) => x.trim()) ?? [], capa = k.capa_url ? abs(d.base, k.capa_url) : "";
  const caixa = (xs: string[]) => `<div class="card"><ul class="lista">${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
  return moldura({ titulo: k.titulo, descricao: abertura || k.titulo, imagem: capa, url: `${d.base}/aulas/${k.slug}`, marca: d.marca, botao,
    rodape: `<b>${plural(abertas, "aula aberta", "aulas abertas")}</b><br>por ${plural(d.dias, "dia", "dias")}`,
    corpo: `<div class="eyebrow">Curso online · ${plural(aulas.length, "aula", "aulas")}</div><h1>${destaque(titulo)}</h1>${abertura ? `<p class="lead">${esc(abertura)}</p>` : ""}
${capa ? `<img class="capa" src="${esc(capa)}" alt="">` : ""}
<a class="btn" href="#cadastro">${esc(botao)}</a>
${aprende.length ? `<section><div class="eyebrow">O que você aprende</div>${caixa(aprende)}</section>` : ""}
${para.length ? `<section><div class="eyebrow">Para quem é</div>${caixa(para)}</section>` : ""}
<section><div class="eyebrow">Conteúdo</div><h2>${plural(k.modulos.length, "módulo", "módulos")}, ${plural(aulas.length, "aula", "aulas")}.</h2>${k.modulos.map((m, i) => `<details${i === 0 ? " open" : ""}><summary>${esc(m.titulo)}</summary><ul>${m.aulas.map((a) => `<li><span>${esc(a.titulo)}</span><span class="${a.aberta ? "livre" : "pago"}">${a.aberta ? "aberta" : "avulsa"}</span></li>`).join("")}</ul></details>`).join("")}</section>
<section><div class="eyebrow">Como funciona</div><div class="grid g3"><div class="card"><h4>1. Cadastre-se</h4><p>O acesso abre na hora.</p></div><div class="card"><h4>2. Assista às aulas abertas</h4><p>${plural(abertas, "aula liberada", "aulas liberadas")} por ${plural(d.dias, "dia", "dias")}.</p></div><div class="card"><h4>3. Siga no seu ritmo</h4><p>Cada aula avulsa sai por ${moeda(d.preco_aula_centavos)}${k.preco_curso_centavos ? `, ou o curso inteiro por ${moeda(k.preco_curso_centavos)}` : ""}. O que você paga fica seu.</p></div></div></section>
${t.cases === false || d.marca ? "" : `<section><div class="eyebrow">Resultados de clientes da consultoria</div><div class="grid g3 case">${CASES.map(([b, x]) => `<div class="card"><b>${esc(b)}</b><p>${esc(x)}</p></div>`).join("")}</div></section>`}
${formulario(k.id, d.dias, botao)}` });
}

/** /aulas: todos os cursos do portal e o cadastro */
export function renderVitrine(d: DadosVitrine): string {
  const desc = `Aulas práticas para vender em marketplaces. ${plural(d.dias, "dia", "dias")} de aulas abertas, sem cartão.`;
  return moldura({ titulo: "Cursos para vender mais nos marketplaces", descricao: desc, imagem: "", url: `${d.base}/aulas`, marca: d.marca, botao: "Começar grátis", rodape: `<b>${plural(d.cursos.length, "curso", "cursos")}</b><br>${plural(d.dias, "dia", "dias")} de aulas abertas`,
    corpo: `<div class="eyebrow">Cursos online</div><h1>Aprenda a vender mais nos <em>marketplaces</em>.</h1><p class="lead">Cadastre-se, monte a sua lista de cursos e assista às aulas abertas por ${plural(d.dias, "dia", "dias")}. Depois, cada aula avulsa sai a partir de ${moeda(d.preco_aula_centavos)}.</p>
<a class="btn" href="#cadastro">Começar grátis</a>
<section><div class="eyebrow">Escolha por onde começar</div><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${d.cursos.map((k) => `<a class="card curso" href="/aulas/${esc(k.slug)}">${k.capa_url && abs(d.base, k.capa_url) ? `<img src="${esc(abs(d.base, k.capa_url))}" alt="" loading="lazy">` : ""}<h3>${esc(k.titulo)}</h3><small>${plural(k.aulas, "aula", "aulas")}</small></a>`).join("")}</div></section>
${formulario(null, d.dias, "Criar meu acesso")}` });
}
