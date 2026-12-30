import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import "@fontsource-variable/inter";
import "./index.css";
import { Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { NaoEncontrado } from "@/lib/nao-encontrado";
import { lazySeguro as lazy, ligarProtecao } from "@/lib/protecao";
import { ProtecaoTela } from "@/components/ProtecaoTela";

ligarProtecao(); // tela branca vira aviso + recarga automática quando o sistema é atualizado

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

const AlunoPage = lazy(() => import("@/pages/AlunoPage"));
const AlunoEntrarPage = lazy(() => import("@/pages/AlunoPage").then((m) => ({ default: m.AlunoEntrarPage })));
const AlunoCursoPage = lazy(() => import("@/pages/AlunoPage").then((m) => ({ default: m.AlunoCursoPage })));
const ConfiguracoesPage = lazy(() => import("@/pages/ConfiguracoesPage"));
const PortalCursosPage = lazy(() => import("@/pages/PortalCursosPage"));
const PortalCursoPage = lazy(() => import("@/pages/PortalCursosPage").then((m) => ({ default: m.PortalCursoPage })));
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const CriarSenhaPage = lazy(() => import("@/pages/CriarSenhaPage"));
const PlacePayCheckoutPage = lazy(() => import("@/pages/PlacePayCheckoutPage"));
const PlacePayPage = lazy(() => import("@/pages/PlacePayPage"));
const ReunioesRealizadasPage = lazy(() => import("@/pages/ReunioesRealizadasPage"));
const PropostaGeradorPage = lazy(() => import("@/pages/PropostaGeradorPage"));
const CobrarPage = lazy(() => import("@/pages/CobrarPage"));
const PanelLayout = lazy(() => import("@/layouts/PanelLayout"));
const HojePage = lazy(() => import("@/pages/HojePage"));
const DuvidasPage = lazy(() => import("@/pages/DuvidasPage"));
const CanaisPage = lazy(() => import("@/pages/CanaisPage"));
const SeloPage = lazy(() => import("@/pages/SeloPage"));
const ComunicarPage = lazy(() => import("@/pages/ComunicarPage"));
const CentralPage = lazy(() => import("@/pages/CentralPage"));
const AgendaPage = lazy(() => import("@/pages/AgendaPage"));
const AgendaPessoaPage = lazy(() => import("@/pages/AgendaPessoaPage"));
const TermosPage = lazy(() => import("@/pages/TermosPage"));
const AoVivoPage = lazy(() => import("@/pages/AoVivoPage"));
const PrivacidadePage = lazy(() => import("@/pages/LegalPage").then((m) => ({ default: m.PrivacidadePage })));
const TermosServicoPage = lazy(() => import("@/pages/LegalPage").then((m) => ({ default: m.TermosServicoPage })));
import { Presenca } from "@/components/Presenca";
const TermoPublicoPage = lazy(() => import("@/pages/TermoPublicoPage"));
const MesPage = lazy(() => import("@/pages/MesPage"));
const ClientesPage = lazy(() => import("@/pages/ClientesPage"));
const ClientePage = lazy(() => import("@/pages/ClientePage"));
const TarefaPage = lazy(() => import("@/pages/TarefaPage"));
const DossiePage = lazy(() => import("@/pages/DossiePage"));
const ClienteTarefaPage = lazy(() => import("@/pages/ClienteTarefaPage"));
const ClienteReuniaoPage = lazy(() => import("./pages/ClienteReuniaoPage"));
const ClienteAulasPage = lazy(() => import("@/pages/ClienteAulasPage"));
const ClienteCursoPage = lazy(() => import("@/pages/ClienteCursoPage"));
const CursosPage = lazy(() => import("@/pages/CursosPage"));
const AprenderPage = lazy(() => import("@/pages/AprenderPage"));
const PlanosPage = lazy(() => import("@/pages/PlanosPage"));
const PlataformaPage = lazy(() => import("@/pages/PlataformaPage"));
const CertificadoPage = lazy(() => import("@/pages/CertificadoPage"));
const AssinaturaPendentePage = lazy(() => import("@/pages/AssinaturaPendentePage"));
const SeuPlanoPage = lazy(() => import("@/pages/SeuPlanoPage"));
const CursoPage = lazy(() => import("@/pages/CursoPage"));
const TreinosPage = lazy(() => import("@/pages/TreinosPage"));
const AssinarContratoPage = lazy(() => import("@/pages/AssinarContratoPage"));
const VerificarDocumentoPage = lazy(() => import("@/pages/VerificarDocumentoPage"));
const ContratosPage = lazy(() => import("@/pages/ContratosPage"));
const ClientePublicoPage = lazy(() => import("@/pages/ClientePublicoPage"));
const DinamicaPage = lazy(() => import("@/pages/DinamicaPage"));
const EntregaPage = lazy(() => import("@/pages/EntregaPage"));
const WhatsAppPage = lazy(() => import("@/pages/WhatsAppPage"));
const IaPage = lazy(() => import("@/pages/IaPage"));
const IntegracoesPage = lazy(() => import("@/pages/IntegracoesPage"));
const CopilotoPage = lazy(() => import("@/pages/CopilotoPage"));
const SalaPage = lazy(() => import("@/pages/SalaPage"));
const EscalarPage = lazy(() => import("@/pages/EscalarPage"));
const RituaisPage = lazy(() => import("@/pages/RituaisPage"));
const AutomacoesPage = lazy(() => import("@/pages/AutomacoesPage"));
const MensagensPage = lazy(() => import("@/pages/MensagensPage"));
const GravarPage = lazy(() => import("@/pages/GravarPage"));
const MktPainelPage = lazy(() => import("@/pages/marketing/MktPainelPage"));
const MktTarefasPage = lazy(() => import("@/pages/marketing/MktTarefasPage"));
const MktProjetosPage = lazy(() => import("@/pages/marketing/MktProjetosPage"));
const MktEventosPage = lazy(() => import("@/pages/marketing/MktEventosPage"));
const MktPlanoPage = lazy(() => import("@/pages/marketing/MktPlanoPage"));
const MktProcessosPage = lazy(() => import("@/pages/marketing/MktProcessosPage"));
const MktProdutividadePage = lazy(() => import("@/pages/marketing/MktProdutividadePage"));
const EspecialistasPage = lazy(() => import("@/pages/EspecialistasPage"));
const EspecialistaPage = lazy(() => import("@/pages/EspecialistaPage"));
const AcompanhamentoPage = lazy(() => import("@/pages/AcompanhamentoPage"));
const DesenvolvimentoPage = lazy(() => import("@/pages/DesenvolvimentoPage"));
const PermissoesPage = lazy(() => import("@/pages/PermissoesPage"));
const DesenvolvimentoPessoaPage = lazy(() => import("@/pages/DesenvolvimentoPessoaPage"));
const PrestadoresPage = lazy(() => import("@/pages/PrestadoresPage"));
const PrestadoresNotasPage = lazy(() => import("@/pages/PrestadoresNotasPage"));
const PrestadoresConfigPage = lazy(() => import("@/pages/PrestadoresConfigPage"));
const RhPage = lazy(() => import("@/pages/RhPage"));
const PortalPrestadorPage = lazy(() => import("@/pages/PortalPrestadorPage"));
const MinhasFinancasPage = lazy(() => import("@/pages/MinhasFinancasPage"));
const FinanceiroPage = lazy(() => import("@/pages/FinanceiroPage"));
const FluxosPage = lazy(() => import("@/pages/FluxosPage"));
const DecisoesPage = lazy(() => import("@/pages/DecisoesPage"));
const DnaPage = lazy(() => import("@/pages/DnaPage"));
const ExperienciaPage = lazy(() => import("@/pages/ExperienciaPage"));
const TrilhaAulasPage = lazy(() => import("@/pages/TrilhaAulasPage"));
const CrmReunioesPage = lazy(() => import("@/pages/CrmReunioesPage"));
const OnboardingPage = lazy(() => import("@/pages/OnboardingPage"));
const DatasImportantesPage = lazy(() => import("@/pages/DatasImportantesPage"));
const CadastroEquipePage = lazy(() => import("@/pages/CadastroEquipePage"));
const PrimeirosPassosPage = lazy(() => import("@/pages/PrimeirosPassosPage"));
const TrilhaPage = lazy(() => import("@/pages/TrilhaPage"));
const CarteiraPage = lazy(() => import("@/pages/CarteiraPage"));
const MinhaAgendaPage = lazy(() => import("@/pages/MinhaAgendaPage"));
import { useMe, visaoEquipe } from "@/lib/session";
const MinhasNotasPJPage = lazy(() => import("@/pages/PortalPrestadorPage").then((m) => ({ default: m.MinhasNotasPJPage })));
const AutocadastroPrestadorPage = lazy(() => import("@/pages/PortalPrestadorPage").then((m) => ({ default: m.AutocadastroPrestadorPage })));

/** /agenda: diretoria, heads e líderes veem o multicalendário (a equipe toda); consultor, vendedor e CS, a agenda simples (a própria). */
function AgendaPorCargo() {
  const me = useMe();
  if (!me.data) return <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  return visaoEquipe(me.data) ? <AgendaPage /> : <MinhaAgendaPage />;
}

/** A proteção reinicia a cada troca de página (o aviso de erro não "gruda" nas outras telas). */
function ProtecaoPorRota({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <ProtecaoTela key={pathname}>{children}</ProtecaoTela>;
}

const Loading = () => <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <ProtecaoPorRota>
        <Presenca />
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="entrar" element={<LoginPage />} />
            <Route path="criar-senha/:token" element={<CriarSenhaPage />} />
            <Route path="cadastro/:codigo" element={<CadastroEquipePage />} />
            <Route path="c/:token" element={<ClientePublicoPage />} />
            <Route path="meu" element={<ClientePublicoPage />} />
            <Route path="c/:token/t/:id" element={<ClienteTarefaPage />} />
            <Route path="meu/t/:id" element={<ClienteTarefaPage />} />
            <Route path="c/:token/r/:id" element={<ClienteReuniaoPage />} />
            <Route path="meu/r/:id" element={<ClienteReuniaoPage />} />
            <Route path="c/:token/aulas" element={<ClienteAulasPage />} />
            <Route path="meu/aulas" element={<ClienteAulasPage />} />
            <Route path="c/:token/curso/:id" element={<ClienteCursoPage />} />
            <Route path="meu/curso/:id" element={<ClienteCursoPage />} />
            <Route path="aluno" element={<AlunoPage />} />
            <Route path="aluno/entrar" element={<AlunoEntrarPage />} />
            <Route path="aluno/curso/:id" element={<AlunoCursoPage />} />
            <Route path="sala/:codigo" element={<SalaPage />} />
            <Route path="pp/:token" element={<PlacePayCheckoutPage />} />
            <Route path="cobrar" element={<CobrarPage />} />
            <Route path="pj/cadastro/:codigo" element={<AutocadastroPrestadorPage />} />
            <Route path="pj/:token" element={<PortalPrestadorPage />} />
            <Route path="assinar/:token" element={<AssinarContratoPage />} />
            <Route path="termos/:id" element={<TermoPublicoPage />} />
            <Route path="verificar/:codigo" element={<VerificarDocumentoPage />} />
            <Route path="certificado/:codigo" element={<CertificadoPage />} />
            <Route path="assinatura" element={<AssinaturaPendentePage />} />
            <Route path="planos" element={<PlanosPage />} />
            <Route path="privacidade" element={<PrivacidadePage />} />
            <Route path="termos-de-servico" element={<TermosServicoPage />} />
            <Route path="verificar" element={<VerificarDocumentoPage />} />
            <Route element={<PanelLayout />}>
              <Route index element={<Navigate to="/hoje" replace />} />
              <Route path="hoje" element={<HojePage />} />
              <Route path="agenda" element={<AgendaPorCargo />} />
              <Route path="agenda/minha" element={<MinhaAgendaPage />} />
              <Route path="agenda/equipe" element={<AgendaPage />} />
              <Route path="agenda/pessoa/:id" element={<AgendaPessoaPage />} />
              <Route path="agenda/mes" element={<MesPage />} />
              <Route path="gravar" element={<GravarPage />} />
              <Route path="marketing" element={<MktPainelPage />} />
              <Route path="marketing/tarefas" element={<MktTarefasPage />} />
              <Route path="marketing/projetos" element={<MktProjetosPage />} />
              <Route path="marketing/projetos/:id" element={<MktProjetosPage />} />
              <Route path="marketing/gravacoes" element={<GravarPage />} />
              <Route path="marketing/eventos" element={<MktEventosPage />} />
              <Route path="marketing/plano" element={<MktPlanoPage />} />
              <Route path="marketing/processos" element={<MktProcessosPage />} />
              <Route path="marketing/produtividade" element={<MktProdutividadePage />} />
              <Route path="escalar" element={<EscalarPage />} />
              <Route path="rituais" element={<RituaisPage />} />
              <Route path="mensagens" element={<MensagensPage />} />
              <Route path="automacoes" element={<AutomacoesPage />} />
              <Route path="dinamica" element={<DinamicaPage />} />
              <Route path="gestao" element={<EntregaPage />} />
              <Route path="whatsapp" element={<WhatsAppPage />} />
              <Route path="ia" element={<IaPage />} />
              <Route path="termos-de-uso" element={<TermosPage />} />
              <Route path="ao-vivo" element={<AoVivoPage />} />
              <Route path="integracoes" element={<IntegracoesPage />} />
              <Route path="placepay" element={<PlacePayPage />} />
              <Route path="reunioes-realizadas" element={<ReunioesRealizadasPage />} />
              <Route path="propostas" element={<PropostaGeradorPage />} />
              <Route path="copiloto/:id" element={<CopilotoPage />} />
              <Route path="clientes" element={<ClientesPage />} />
              <Route path="decisoes" element={<DecisoesPage />} />
              <Route path="fluxos" element={<FluxosPage />} />
              <Route path="dna" element={<DnaPage />} />
              <Route path="experiencia" element={<ExperienciaPage />} />
              <Route path="trilha-aulas" element={<TrilhaAulasPage />} />
              <Route path="crm-reunioes" element={<CrmReunioesPage />} />
              <Route path="onboarding" element={<OnboardingPage />} />
              <Route path="clientes/:id" element={<ClientePage />} />
              <Route path="treinos" element={<TreinosPage />} />
              <Route path="duvidas" element={<DuvidasPage />} />
              <Route path="canais" element={<CanaisPage />} />
              <Route path="atendimento" element={<CentralPage />} />
              <Route path="selo" element={<SeloPage />} />
              <Route path="comunicar" element={<ComunicarPage />} />
              <Route path="tarefas/:id" element={<TarefaPage />} />
              <Route path="cursos" element={<CursosPage />} />
              <Route path="cursos/:id" element={<CursoPage />} />
              <Route path="configuracoes" element={<ConfiguracoesPage />} />
              <Route path="portal-cursos" element={<PortalCursosPage />} />
              <Route path="portal-cursos/:id" element={<PortalCursoPage />} />
              <Route path="plano" element={<SeuPlanoPage />} />
              <Route path="aprender" element={<AprenderPage />} />
              <Route path="plataforma" element={<PlataformaPage />} />
              <Route path="aprender/curso/:id" element={<ClienteCursoPage />} />
              <Route path="contratos/:id/dossie" element={<DossiePage />} />
              <Route path="contratos" element={<ContratosPage />} />
              <Route path="especialistas" element={<EspecialistasPage />} />
              <Route path="especialistas/:id" element={<EspecialistaPage />} />
              <Route path="acompanhamento" element={<AcompanhamentoPage />} />
              <Route path="desenvolvimento" element={<DesenvolvimentoPage />} />
              <Route path="permissoes" element={<PermissoesPage />} />
              <Route path="desenvolvimento/:id" element={<DesenvolvimentoPessoaPage />} />
              <Route path="prestadores" element={<PrestadoresPage />} />
              <Route path="minhas-notas-pj" element={<MinhasNotasPJPage />} />
              <Route path="minhas-financas" element={<MinhasFinancasPage />} />
              <Route path="financeiro" element={<FinanceiroPage />} />
              <Route path="financeiro/:pagina" element={<FinanceiroPage />} />
              <Route path="prestadores/notas" element={<PrestadoresNotasPage />} />
              <Route path="prestadores/config" element={<PrestadoresConfigPage />} />
              <Route path="prestadores/rh" element={<RhPage />} />
              <Route path="primeiros-passos" element={<PrimeirosPassosPage />} />
              <Route path="carteira" element={<CarteiraPage />} />
              <Route path="trilhas/:id" element={<TrilhaPage />} />
              <Route path="datas-importantes" element={<DatasImportantesPage />} />
            </Route>
            <Route path="*" element={<NaoEncontrado />} />
          </Routes>
        </Suspense>
        </ProtecaoPorRota>
      </BrowserRouter>
      <Toaster richColors position="top-center" />
    </QueryClientProvider>
  </React.StrictMode>,
);
