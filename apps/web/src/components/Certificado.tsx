/** O certificado em si (A4 deitado): usado na página pública e na prévia do editor da escola. */
import { jornada as J } from "@place2u/domain";

/** consultoria (padrão) ou curso concluído (tipo "curso": curso, aulas e concluido_em no lugar de consultoria/início/fim) */
export interface DadosCertificado { tipo?: "consultoria" | "curso"; cliente: string; empresa: string; consultoria: string; inicio: string; fim: string; consultor: string; itens: number; horas: string; curso?: string; aulas?: number; concluido_em?: string; modelo: J.ModeloCertificado; escola: { nome: string; logo_url: string | null } }
const data = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export function Certificado({ d, codigo }: { d: DadosCertificado; codigo: string }) {
  const m = d.modelo;
  const texto = d.tipo === "curso" ? J.textoCertificado(m.texto, { CLIENTE: d.cliente, EMPRESA: d.empresa, CURSO: d.curso, AULAS: d.aulas, HORAS: d.horas, CODIGO: codigo })
    : J.textoCertificado(m.texto, { CLIENTE: d.cliente, EMPRESA: d.empresa, CONSULTORIA: d.consultoria.toLowerCase(), INICIO: data(d.inicio), FIM: data(d.fim), CONSULTOR: d.consultor, ITENS: d.itens, HORAS: d.horas, CODIGO: codigo });
  return (
    <div className="certificado relative mx-auto aspect-[297/210] w-full max-w-[1000px] overflow-hidden bg-white text-[#151b2b] shadow-pop" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
      {m.fundo_url ? <img src={m.fundo_url} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-[3%] border-[6px] border-double" style={{ borderColor: m.cor }} />}
      <div className="relative flex h-full flex-col items-center justify-center px-[10%] text-center">
        {d.escola.logo_url && <img src={d.escola.logo_url} alt="" className="mb-[2%] h-[12%] object-contain" />}
        <h1 className="text-[clamp(18px,4.2vw,44px)] font-bold leading-tight" style={{ color: m.cor }}>{m.titulo}</h1>
        <p className="mt-[3%] text-[clamp(11px,1.9vw,20px)] leading-relaxed">{texto}</p>
        <div className="mt-[5%] flex flex-col items-center">
          {m.assinatura_url && <img src={m.assinatura_url} alt="" className="h-[clamp(28px,6vw,64px)] object-contain" />}
          <div className="w-[clamp(140px,24vw,260px)] border-t border-[#151b2b]/60 pt-1 text-[clamp(10px,1.4vw,15px)]"><b>{m.assinante}</b>{m.cargo && <span className="block opacity-70">{m.cargo}</span>}</div>
        </div>
        <p className="absolute bottom-[4%] text-[clamp(8px,1vw,11px)] opacity-60">Código de verificação {codigo} · verifique em {typeof location !== "undefined" ? location.host : "place2u"}/certificado/{codigo}</p>
      </div>
    </div>
  );
}
