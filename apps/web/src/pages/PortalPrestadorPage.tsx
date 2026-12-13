/**
 * /pj/:token — portal do prestador (sem senha, pelo link que a empresa manda).
 *  O que faturar no mês (com os dados do tomador prontos para copiar), enviar a nota (XML), ligar a emissão automática
 *  (certificado A1), completar o cadastro e ver aprovação e pagamento de cada nota.
 * /pj/cadastro/:codigo — autocadastro pelo link da empresa.
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Copy, FileUp, KeyRound } from "lucide-react";
import { podeTela, useMe } from "@/lib/session";
import { api } from "@/lib/api";
import { Logo } from "@/components/Logo";
import { Badge, Button, Card, Field, Input, LoadError, SectionTitle, Select, Spinner } from "@/components/ui";
import { APROVACAO, FISCAL, PIX_TIPOS, REGIMES, TOM, mesTitulo, reais, type Divergencia } from "@/lib/prestadores";

interface Portal {
  empresa: { razao_social: string; cnpj: string; endereco: string; cep: string; codigo_tributacao: string };
  prestador: Record<string, string | null | boolean | string[]> & { nome: string; pendencias: string[]; cpf_ok: boolean; certificado_status: string; certificado_validade: string | null; emissao_automatica: boolean };
  emissao_automatica_disponivel: boolean;
  sugestoes: { id: string; competencia: string; tipo: string; descricao: string; valor_centavos: number; prazo: string; status: string }[];
  notas: { id: string; competencia: string; numero: string | null; valor_bruto_centavos: number; valor_liquido_centavos: number; status_fiscal: keyof typeof FISCAL; erro_fiscal: string | null; aprovacao: keyof typeof APROVACAO; aprovacao_motivo: string | null; pagamento: string; pago_em: string | null; divergencias: Divergencia[] }[];
}

const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Copiado."), () => {});
const Casca = ({ children }: { children: React.ReactNode }) => <div className="min-h-dvh bg-canvas"><div className="mx-auto max-w-2xl px-4 py-8"><div className="mb-6"><Logo /></div>{children}</div></div>;

export default function PortalPrestadorPage() {
  const { token = "" } = useParams();
  return <Casca><PortalConteudo token={token} /></Casca>;
}

/** a mesma área, dentro do painel, para o prestador logado (sem precisar do link) */
export function MinhasNotasPJPage() {
  const me = useMe().data;
  const q = useQuery({ queryKey: ["minha-pj"], queryFn: () => api.get<{ token: string; nome: string }>("/api/minha-pj"), retry: false });
  return <div className="page max-w-2xl py-6">{podeTela(me, "/financeiro") && <div className="mb-3 flex justify-end"><Link to="/minhas-financas" className="text-sm text-ink-muted underline hover:text-ink">Minhas finanças (pessoal e CNPJ)</Link></div>}{q.error ? <LoadError error={q.error} /> : !q.data ? <Spinner /> : <PortalConteudo token={q.data.token} />}</div>;
}

function PortalConteudo({ token }: { token: string }) {
  const qc = useQueryClient();
  const url = `/api/public/pj/${token}`;
  const q = useQuery({ queryKey: ["portal-pj", token], queryFn: () => api.get<Portal>(url), retry: false });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["portal-pj", token] });
  if (q.error) return <LoadError error={q.error} />;
  if (!q.data) return <Spinner />;
  const d = q.data;
  const abertas = d.sugestoes.filter((s) => s.status === "enviada");

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Olá, {d.prestador.nome.split(" ")[0]}</h1>
      <p className="mb-6 text-ink-muted">Aqui você vê o que faturar para a {d.empresa.razao_social}, envia a nota e acompanha o pagamento.</p>

      {d.prestador.pendencias.length > 0 && <Card className="mb-5 border-amber-900 p-4 text-sm"><b>Complete seu cadastro:</b> falta {d.prestador.pendencias.join(", ")}. Sem isso a nota não pode ser paga.</Card>}

      <Card className="mb-5 p-5">
        <SectionTitle title="O que faturar" subtitle="Emita a nota no Emissor Nacional (gov.br/nfse) com estes dados e envie o XML aqui embaixo." />
        {abertas.length ? abertas.map((s) => (
          <div key={s.id} className="mt-3 rounded-2xl bg-canvas p-4">
            <div className="flex items-center justify-between gap-2"><b>{mesTitulo(s.competencia)}</b><span className="text-lg font-semibold">{reais(s.valor_centavos)}</span></div>
            <p className="mt-1 text-sm text-ink-muted">{s.descricao}</p>
            <p className="mt-1 text-sm">Enviar até <b>{s.prazo.split("-").reverse().join("/")}</b></p>
            <EnviarNota url={url} sugestaoId={s.id} onFeito={recarregar} />
          </div>
        )) : <p className="mt-3 text-sm text-ink-muted">Nenhuma nota pedida agora. Se a empresa combinou um valor com você, envie a nota mesmo assim:<EnviarNota url={url} onFeito={recarregar} /></p>}
        <div className="mt-4 grid gap-2 text-sm">
          {[["Tomador", d.empresa.razao_social], ["CNPJ do tomador", d.empresa.cnpj], ["Endereço", `${d.empresa.endereco} · CEP ${d.empresa.cep}`], ["Código de tributação", d.empresa.codigo_tributacao]].map(([k, v]) => (
            <button key={k} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-canvas" onClick={() => copiar(v!)}><span className="text-ink-muted">{k}</span><span className="flex items-center gap-2 font-medium">{v}<Copy className="h-3.5 w-3.5 text-ink-soft" /></span></button>
          ))}
        </div>
      </Card>

      {d.emissao_automatica_disponivel && <Certificado url={url} p={d.prestador} onFeito={recarregar} />}

      <Card className="mb-5 p-5">
        <SectionTitle title="Suas notas" />
        {d.notas.length ? <ul className="mt-2 divide-y divide-line">{d.notas.map((n) => (
          <li key={n.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><span className="flex-1"><b>{mesTitulo(n.competencia)}</b> · nota {n.numero ?? "—"} · {reais(n.valor_bruto_centavos)}</span>
              <Badge tone={FISCAL[n.status_fiscal][1]}>{FISCAL[n.status_fiscal][0]}</Badge><Badge tone={APROVACAO[n.aprovacao][1]}>{APROVACAO[n.aprovacao][0]}</Badge>
              <Badge tone={n.pagamento === "pago" ? TOM.ok : TOM.neutro}>{n.pagamento === "pago" ? `paga em ${n.pago_em?.split("-").reverse().join("/")}` : "pagamento pendente"}</Badge></div>
            {n.aprovacao === "reprovada" && n.aprovacao_motivo && <p className="mt-1 text-coral-700">Reprovada: {n.aprovacao_motivo}. Cancele no Emissor Nacional e envie uma nova.</p>}
            {n.erro_fiscal && <p className="mt-1 text-coral-700">{n.erro_fiscal}</p>}
            {n.divergencias?.length > 0 && n.aprovacao === "pendente" && <p className="mt-1 text-amber-300">A empresa vai conferir: {n.divergencias.map((x) => `${x.campo} esperado ${x.esperado}`).join(" · ")}</p>}
          </li>))}</ul> : <p className="mt-2 text-sm text-ink-muted">Nenhuma nota ainda.</p>}
      </Card>

      <Cadastro url={url} p={d.prestador} onFeito={recarregar} />
    </>
  );
}

function EnviarNota({ url, sugestaoId, onFeito }: { url: string; sugestaoId?: string; onFeito: () => void }) {
  const [xml, setXml] = useState<File | null>(null); const [pdf, setPdf] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: () => { const f = new FormData(); f.set("xml", xml!); if (pdf) f.set("pdf", pdf); if (sugestaoId) f.set("sugestao_id", sugestaoId); return api.post<{ divergencias: Divergencia[] }>(`${url}/notas`, f); },
    onSuccess: (r) => { toast.success(r.divergencias.length ? "Nota recebida. Algo não bateu com o pedido: a empresa vai conferir." : "Nota recebida e conferida."); setXml(null); setPdf(null); onFeito(); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field label="XML da nota"><Input type="file" accept=".xml,text/xml,application/xml" onChange={(e) => setXml(e.target.files?.[0] ?? null)} /></Field>
      <Field label="PDF (opcional)"><Input type="file" accept=".pdf,application/pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} /></Field>
      <Button loading={m.isPending} disabled={!xml} onClick={() => m.mutate()}><FileUp className="h-4 w-4" />Enviar</Button>
    </div>
  );
}

function Certificado({ url, p, onFeito }: { url: string; p: Portal["prestador"]; onFeito: () => void }) {
  const [arq, setArq] = useState<File | null>(null); const [senha, setSenha] = useState("");
  const m = useMutation({
    mutationFn: () => { const f = new FormData(); f.set("certificado", arq!); f.set("senha", senha); return api.post(`${url}/certificado`, f); },
    onSuccess: () => { toast.success("Certificado aceito. A partir de agora a empresa emite a sua nota do mês."); setArq(null); setSenha(""); onFeito(); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Card className="mb-5 p-5">
      <SectionTitle title="Emissão automática" subtitle="Envie o seu certificado digital e-CNPJ A1 uma vez e a nota do mês sai sozinha, no valor combinado. O arquivo e a senha vão direto para o emissor fiscal; não ficam guardados aqui." />
      {p.emissao_automatica ? <p className="mt-3 flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" />Ligada{p.certificado_validade ? ` · certificado válido até ${String(p.certificado_validade).split("-").reverse().join("/")}` : ""}</p> : (
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Certificado A1 (.pfx)"><Input type="file" accept=".pfx,.p12" onChange={(e) => setArq(e.target.files?.[0] ?? null)} /></Field>
          <Field label="Senha do certificado"><Input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
          <Button loading={m.isPending} disabled={!arq || !senha} onClick={() => m.mutate()}><KeyRound className="h-4 w-4" />Ligar</Button>
        </div>
      )}
    </Card>
  );
}

const CAMPOS_PORTAL: [string, string, ("data" | "regime" | "pix" | "uf")?][] = [
  ["nome", "Nome completo"], ["data_nascimento", "Data de nascimento", "data"], ["cpf", "CPF"], ["email", "E-mail"], ["telefone", "Telefone com DDD"], ["atividade", "Atividade"],
  ["cnpj", "CNPJ"], ["razao_social", "Razão social"], ["regime", "Regime", "regime"], ["cep", "CEP"], ["logradouro", "Logradouro"], ["numero", "Número"], ["complemento", "Complemento"],
  ["bairro", "Bairro"], ["cidade", "Cidade"], ["uf", "UF", "uf"], ["pix_tipo", "Tipo de chave Pix", "pix"], ["pix_chave", "Chave Pix"],
];

function Cadastro({ url, p, onFeito }: { url: string; p: Portal["prestador"] | null; onFeito: (link?: string) => void }) {
  const [f, setF] = useState<Record<string, string>>({});
  const novo = !p;
  const m = useMutation({
    mutationFn: () => { const b = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() === "" ? null : v.trim()])); return novo ? api.post<{ link_portal: string }>(url, b) : api.patch(url, b); },
    onSuccess: (r) => { toast.success("Cadastro salvo."); setF({}); onFeito((r as { link_portal?: string })?.link_portal); },
    onError: (e) => toast.error((e as Error).message),
  });
  const valor = (k: string) => (k in f ? f[k] : k === "cpf" ? "" : ((p?.[k] as string | null) ?? ""));
  return (
    <Card className="p-5">
      <SectionTitle title={novo ? "Seu cadastro" : "Seus dados"} subtitle={novo ? "Preencha tudo para receber pelos serviços." : p!.cpf_ok ? "CPF já cadastrado (não aparece aqui por segurança)." : "Confira e complete o que faltar."} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {CAMPOS_PORTAL.map(([k, rot, tipo]) => (
          <Field key={k} label={rot}>
            {tipo === "regime" ? <Select value={valor(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">—</option>{REGIMES.map((r) => <option key={r.k} value={r.k}>{r.rotulo}</option>)}</Select>
              : tipo === "pix" ? <Select value={valor(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">—</option>{PIX_TIPOS.map((r) => <option key={r.k} value={r.k}>{r.rotulo}</option>)}</Select>
                : <Input type={tipo === "data" ? "date" : "text"} maxLength={tipo === "uf" ? 2 : undefined} placeholder={k === "cpf" && p?.cpf_ok ? "já cadastrado" : undefined} value={valor(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
          </Field>
        ))}
      </div>
      <div className="mt-4 flex justify-end"><Button loading={m.isPending} disabled={!Object.keys(f).length} onClick={() => m.mutate()}>{novo ? "Enviar cadastro" : "Salvar"}</Button></div>
    </Card>
  );
}

export function AutocadastroPrestadorPage() {
  const { codigo = "" } = useParams();
  const [feito, setFeito] = useState<string | null>(null);
  return (
    <Casca>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">Cadastro de prestador</h1>
      {feito ? <Card className="p-5"><p>Cadastro enviado. Guarde o seu link de acesso:</p><button className="mt-2 break-all text-left font-medium text-brand-700 underline" onClick={() => copiar(feito)}>{feito}</button></Card>
        : <Cadastro url={`/api/public/pj/cadastro/${codigo}`} p={null} onFeito={(link) => link && setFeito(link)} />}
    </Casca>
  );
}
