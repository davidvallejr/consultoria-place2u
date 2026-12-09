/**
 * Páginas públicas exigidas pelo Google (tela de permissão OAuth): Política de Privacidade e Termos de Serviço.
 * Sem login. A seção "Dados do Google" segue a Política de Dados do Usuário das APIs do Google (uso limitado).
 */
import { Link } from "react-router-dom";

const EMPRESA = "Place2u";
const CONTATO = "privacidade@place2u.com.br"; // confirmar o e-mail de contato para privacidade
const ATUALIZADO = "9 de dezembro de 2026";

function Moldura({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <main className="mx-auto max-w-3xl px-5 py-12">
        <Link to="/entrar" className="text-sm text-coral-600 hover:underline">← {EMPRESA}</Link>
        <h1 className="mt-4 text-3xl font-bold">{titulo}</h1>
        <p className="mt-1 text-sm text-ink-muted">Atualizado em {ATUALIZADO}</p>
        <div className="prose-legal mt-8 space-y-5 text-[15px] leading-relaxed [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">{children}</div>
        <p className="mt-12 text-sm text-ink-muted">Dúvidas: <a className="text-coral-600" href={`mailto:${CONTATO}`}>{CONTATO}</a> · <Link className="text-coral-600" to="/privacidade">Privacidade</Link> · <Link className="text-coral-600" to="/termos-de-servico">Termos de Serviço</Link></p>
      </main>
    </div>
  );
}

export function PrivacidadePage() {
  return (
    <Moldura titulo="Política de Privacidade">
      <p>Esta política explica como a {EMPRESA} trata os dados pessoais no sistema de consultoria e assessoria disponível em consultoria.playtodigital.com.br, em conformidade com a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
      <h2>Quais dados coletamos</h2>
      <ul>
        <li>Cadastro: nome, e-mail, telefone, empresa e dados do contrato.</li>
        <li>Uso do sistema: reuniões marcadas, gravações e transcrições das reuniões (com aviso na sala), planos de ação e tarefas.</li>
        <li>Segurança e acesso: data e hora de login, endereço IP, região aproximada (país, estado e cidade informados pela rede) e navegador.</li>
        <li>Tempo em cada tela, de forma agregada, para melhorar o sistema.</li>
      </ul>
      <h2>Dados do Google</h2>
      <p>Quando você escolhe <strong>Entrar com Google</strong>, recebemos apenas seu nome, e-mail e foto de perfil, usados só para identificar sua conta no sistema.</p>
      <p>Quando um consultor da equipe <strong>conecta o Google Agenda</strong>, o sistema lê (somente leitura) os horários ocupados e os eventos da agenda dele para mostrar a disponibilidade e evitar marcar reuniões em conflito. Não criamos, alteramos nem apagamos eventos na agenda pessoal pela conexão, e não lemos e-mails, contatos ou arquivos.</p>
      <p>O uso e a transferência de informações recebidas das APIs do Google seguem a <a className="text-coral-600" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Política de Dados do Usuário dos Serviços de API do Google</a>, incluindo os requisitos de Uso Limitado. Os dados do Google não são vendidos, não são usados para publicidade e não são usados para treinar modelos de inteligência artificial. Os tokens de acesso ficam guardados cifrados e a conexão pode ser revogada a qualquer momento em myaccount.google.com/permissions ou pedindo à {EMPRESA}.</p>
      <h2>Para que usamos</h2>
      <ul>
        <li>Prestar os serviços contratados: agendar, realizar e registrar reuniões e entregas.</li>
        <li>Proteger as contas (identificar acessos estranhos) e cumprir obrigações legais e contratuais.</li>
        <li>Gerar resumos e planos de ação das reuniões com apoio de inteligência artificial, sempre dentro do serviço contratado.</li>
      </ul>
      <h2>Com quem compartilhamos</h2>
      <p>Apenas com fornecedores necessários para operar o serviço (hospedagem, armazenamento, assinatura eletrônica, pagamento e processamento de IA), sob obrigação de confidencialidade. Não vendemos dados pessoais.</p>
      <h2>Por quanto tempo guardamos</h2>
      <p>Enquanto durar o contrato e pelo prazo exigido por lei ou necessário para defesa de direitos. Registros de acesso são guardados por no mínimo 6 meses (Marco Civil da Internet).</p>
      <h2>Seus direitos</h2>
      <p>Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados, e revogar consentimentos, pelo e-mail <a className="text-coral-600" href={`mailto:${CONTATO}`}>{CONTATO}</a>.</p>
    </Moldura>
  );
}

export function TermosServicoPage() {
  return (
    <Moldura titulo="Termos de Serviço">
      <p>Estes termos regem o uso do sistema da {EMPRESA} (consultoria.playtodigital.com.br) por clientes, consultores e parceiros. Ao acessar, você concorda com eles e com a <Link className="text-coral-600" to="/privacidade">Política de Privacidade</Link>.</p>
      <h2>O serviço</h2>
      <p>O sistema organiza a agenda, as reuniões de consultoria e assessoria, as gravações, os planos de ação e as entregas combinadas em contrato. As condições comerciais (escopo, cota de reuniões, valores e prazos) são as do contrato assinado; em caso de conflito, o contrato prevalece.</p>
      <h2>Conta e acesso</h2>
      <ul>
        <li>O acesso é pessoal. Não compartilhe sua senha nem o link do seu painel.</li>
        <li>Você é responsável pelas informações que envia e por manter seus dados de contato atualizados.</li>
        <li>Podemos suspender o acesso em caso de uso indevido, inadimplência ou risco à segurança, conforme o contrato.</li>
      </ul>
      <h2>Reuniões e gravações</h2>
      <p>As reuniões podem ser gravadas e transcritas para registro e geração do plano de ação, com aviso na sala. É proibido gravar, capturar ou divulgar o conteúdo das reuniões e materiais sem autorização.</p>
      <h2>Propriedade intelectual</h2>
      <p>Métodos, materiais, modelos e o próprio sistema pertencem à {EMPRESA}. Os dados e informações do cliente continuam sendo do cliente.</p>
      <h2>Atualizações</h2>
      <p>Estes termos podem ser atualizados. Quando a mudança exigir aceite, o sistema mostrará o resumo das alterações e pedirá a concordância para continuar.</p>
      <h2>Contato</h2>
      <p><a className="text-coral-600" href={`mailto:${CONTATO}`}>{CONTATO}</a></p>
    </Moldura>
  );
}
