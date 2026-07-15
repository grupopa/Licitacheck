import type { Metadata } from "next";

import { LegalDocumentPage, LegalList, LegalSection } from "@/components/public/legal-document-page";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { publicContactEmail } from "@/lib/public-contact";
import { SITE_DESCRIPTION } from "@/lib/site-metadata";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { getCurrentUser } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description:
    "Política de Privacidade do LicitaCheck, com informações sobre tratamento de dados pessoais, cookies, segurança e direitos dos titulares.",
  alternates: {
    canonical: "/politica-de-privacidade"
  },
  openGraph: {
    title: "Política de Privacidade | LicitaCheck",
    description: SITE_DESCRIPTION,
    url: "/politica-de-privacidade"
  },
  twitter: {
    title: "Política de Privacidade | LicitaCheck",
    description: SITE_DESCRIPTION
  }
};

export default async function PrivacyPolicyPage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const managedPageHtml = await getPublishedManagedPageHtml("privacy").catch(() => null);

  if (managedPageHtml) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader isAuthenticated={Boolean(currentUser)} />
        <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <LegalDocumentPage
      description="Esta política explica como o LicitaCheck trata dados pessoais na prestação de serviços de busca, análise e organização de licitações."
      eyebrow="LGPD e privacidade"
      isAuthenticated={Boolean(currentUser)}
      title="Política de Privacidade"
      version={serverEnv.LGPD_PRIVACY_POLICY_VERSION}
    >
      <LegalSection title="1. Controlador dos dados">
        <p>
          O controlador responsável pelo tratamento dos seus dados pessoais é a{" "}
          <strong>ALTATERRA ENGENHARIA &amp; TECNOLOGIA</strong>, CNPJ 66.437.101/0001-32,
          operadora da plataforma LicitaCheck — serviço SaaS B2G voltado à busca, análise,
          organização e acompanhamento de oportunidades de licitação pública.
        </p>
      </LegalSection>

      <LegalSection title="2. Dados pessoais coletados">
        <p>Podemos coletar e tratar os seguintes dados, conforme o uso da plataforma:</p>
        <LegalList
          items={[
            "Dados de cadastro: nome completo, e-mail, empresa, telefone e CNPJ quando informado.",
            "Dados de autenticação: hash de senha, tokens de sessão (armazenados como hash), endereço IP e user-agent do dispositivo.",
            "Dados de perfil empresarial: CNPJ, CNAE, UF, município, preferências de modalidade e palavras-chave de interesse.",
            "Dados de proposta comercial: razão social, endereço, representante legal, CPF/RG do representante e dados bancários para emissão de propostas — fornecidos voluntariamente pelo usuário.",
            "Dados de uso da plataforma: páginas acessadas, ações executadas, datas, logs técnicos e interações com funcionalidades.",
            "Documentos e arquivos enviados: editais, certidões, atestados, documentos de habilitação e outros arquivos carregados pelo usuário para análise.",
            "Dados de comunicação: conteúdo de e-mails transacionais, solicitações de suporte e registros de atendimento.",
            "Dados financeiros de cobrança: e-mail de cobrança, CNPJ/CPF para emissão de nota fiscal, quando aplicável."
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Finalidades do tratamento e bases legais">
        <p>
          Cada tratamento é fundamentado em base legal específica, conforme o art. 7º da LGPD:
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Finalidade</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Base legal (LGPD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Criar, autenticar e proteger contas de usuários</td>
                <td className="px-4 py-2 text-muted-foreground">Execução de contrato (art. 7º, V)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Prestar os serviços contratados (radar, análise, decisões assistidas, kanban)</td>
                <td className="px-4 py-2 text-muted-foreground">Execução de contrato (art. 7º, V)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Processar documentos e arquivos enviados</td>
                <td className="px-4 py-2 text-muted-foreground">Execução de contrato (art. 7º, V)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Comunicações transacionais (conta, segurança, cobrança)</td>
                <td className="px-4 py-2 text-muted-foreground">Execução de contrato (art. 7º, V)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Cumprir obrigações legais, fiscais e regulatórias</td>
                <td className="px-4 py-2 text-muted-foreground">Obrigação legal ou regulatória (art. 7º, II)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Registros de auditoria e segurança da informação</td>
                <td className="px-4 py-2 text-muted-foreground">Legítimo interesse (art. 7º, IX) e obrigação legal</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Envio de comunicações de marketing e conteúdo</td>
                <td className="px-4 py-2 text-muted-foreground">Consentimento (art. 7º, I) — opcional, revogável</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Personalização do radar com CNPJ/CNAE</td>
                <td className="px-4 py-2 text-muted-foreground">Consentimento (art. 7º, I) — opcional, revogável</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Analytics de uso da plataforma (PostHog)</td>
                <td className="px-4 py-2 text-muted-foreground">Consentimento (art. 7º, I) — opcional, revogável</td>
              </tr>
            </tbody>
          </table>
        </div>
      </LegalSection>

      <LegalSection title="4. Prazo de retenção dos dados">
        <p>
          Mantemos os dados pessoais pelo tempo necessário às finalidades declaradas ou conforme
          exigido por lei:
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Categoria de dado</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Prazo de retenção</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Dados de conta ativa</td>
                <td className="px-4 py-2 text-muted-foreground">Enquanto a conta estiver ativa</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Sessões de autenticação</td>
                <td className="px-4 py-2 text-muted-foreground">30 dias ou até logout/expiração</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Tokens de verificação de e-mail</td>
                <td className="px-4 py-2 text-muted-foreground">24 horas</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Tokens de redefinição de senha</td>
                <td className="px-4 py-2 text-muted-foreground">1 hora</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Documentos enviados pelo usuário</td>
                <td className="px-4 py-2 text-muted-foreground">Enquanto a análise/conta estiver ativa; excluídos com a conta</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Registros de consentimento</td>
                <td className="px-4 py-2 text-muted-foreground">Enquanto necessário para comprovação legal (mínimo 5 anos)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Solicitações de titulares (DSR)</td>
                <td className="px-4 py-2 text-muted-foreground">730 dias após encerramento da solicitação</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Logs de auditoria administrativa</td>
                <td className="px-4 py-2 text-muted-foreground">1 ano</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Dados após exclusão de conta</td>
                <td className="px-4 py-2 text-muted-foreground">Excluídos em até 30 dias, salvo obrigação legal</td>
              </tr>
            </tbody>
          </table>
        </div>
      </LegalSection>

      <LegalSection title="5. Cookies e tecnologias semelhantes">
        <p>
          Utilizamos cookies essenciais para autenticação, segurança, preservação de sessão e
          funcionamento da plataforma. Cookies não essenciais — como os de análise (PostHog) e
          de funcionalidade — são utilizados apenas com a escolha registrada pelo usuário no
          banner de consentimento. Veja nossa{" "}
          <a className="font-semibold text-blue-600" href="/politica-de-cookies">
            Política de Cookies
          </a>{" "}
          para lista completa e detalhes de cada categoria.
        </p>
      </LegalSection>

      <LegalSection title="6. Compartilhamento com terceiros">
        <p>
          Compartilhamos dados com operadores e subprocessadores que viabilizam o serviço, sempre
          na medida mínima necessária e com controles contratuais adequados:
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Terceiro</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Finalidade</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Dados compartilhados</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">País</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Google Cloud (hospedagem)</td>
                <td className="px-4 py-2 text-muted-foreground">Infraestrutura e banco de dados</td>
                <td className="px-4 py-2 text-muted-foreground">Todos os dados em repouso</td>
                <td className="px-4 py-2 text-muted-foreground">Brasil (São Paulo)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Brevo (e-mail transacional)</td>
                <td className="px-4 py-2 text-muted-foreground">Envio de e-mails de conta e notificações</td>
                <td className="px-4 py-2 text-muted-foreground">E-mail de destino, assunto, corpo</td>
                <td className="px-4 py-2 text-muted-foreground">França / UE</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">PostHog (analytics)</td>
                <td className="px-4 py-2 text-muted-foreground">Análise de uso da plataforma</td>
                <td className="px-4 py-2 text-muted-foreground">Eventos de uso, páginas acessadas (sem dados pessoais identificáveis para visitantes)</td>
                <td className="px-4 py-2 text-muted-foreground">EUA / EU (opcional)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Asaas / Stripe (pagamentos)</td>
                <td className="px-4 py-2 text-muted-foreground">Processamento de cobranças e assinaturas</td>
                <td className="px-4 py-2 text-muted-foreground">E-mail de cobrança, CNPJ, valor</td>
                <td className="px-4 py-2 text-muted-foreground">Brasil / EUA</td>
              </tr>
              <tr>
                <td className="px-4 py-2 text-muted-foreground">Provedores de IA (OpenAI, Gemini, Groq)</td>
                <td className="px-4 py-2 text-muted-foreground">Processamento de textos de editais para análise</td>
                <td className="px-4 py-2 text-muted-foreground">Textos extraídos de documentos (sem dados pessoais quando possível)</td>
                <td className="px-4 py-2 text-muted-foreground">EUA</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3">
          Não vendemos, alugamos ou cedemos dados pessoais para terceiros para fins de marketing
          ou publicidade. Não utilizamos Meta Pixel, Google Ads ou redes de publicidade.
        </p>
      </LegalSection>

      <LegalSection title="7. Transferência internacional de dados">
        <p>
          Alguns de nossos fornecedores (Google Cloud, PostHog, provedores de IA) estão localizados
          nos Estados Unidos ou na União Europeia. Ao utilizar o LicitaCheck, você está ciente de
          que seus dados podem ser transferidos internacionalmente. Adotamos as seguintes
          salvaguardas (art. 33, LGPD):
        </p>
        <LegalList
          items={[
            "Uso de provedores que adotam cláusulas contratuais padrão reconhecidas internacionalmente.",
            "Preferência por fornecedores com certificações de segurança reconhecidas (SOC 2, ISO 27001 ou equivalente).",
            "Contratos que impõem obrigações de confidencialidade e segurança equivalentes às exigidas pela LGPD."
          ]}
        />
      </LegalSection>

      <LegalSection title="8. Segurança da informação">
        <p>
          Adotamos medidas técnicas e organizacionais para proteger os dados contra acesso não
          autorizado, perda, alteração e indisponibilidade:
        </p>
        <LegalList
          items={[
            "Senhas armazenadas com hash seguro (bcrypt) — nunca em texto claro.",
            "Cookies de sessão com atributos HttpOnly, Secure e SameSite=Strict.",
            "Transmissão por HTTPS com HSTS (max-age=31536000; includeSubDomains; preload) em produção.",
            "Headers de segurança: CSP com nonce, X-Frame-Options: DENY, X-Content-Type-Options: nosniff, CORP, COOP.",
            "Controle de acesso por papel (admin / usuário), com autenticação multifator disponível via OAuth.",
            "Logs de auditoria para ações administrativas críticas.",
            "Redação automática de dados sensíveis (senha, token, e-mail, CPF, CNPJ) em todos os logs do sistema.",
            "Validação de origem em todas as requisições de mutação (proteção CSRF).",
            "Rate limiting em endpoints de autenticação e formulários.",
            "Upload com validação de tipo MIME, extensão e tamanho máximo.",
            "Revisão periódica de dependências e vulnerabilidades conhecidas."
          ]}
        />
      </LegalSection>

      <LegalSection title="9. Direitos dos titulares">
        <p>
          Você tem os seguintes direitos previstos na LGPD, exercíveis pelo Centro de Privacidade
          da sua conta (<strong>Configurações → Privacidade</strong>) ou pelo e-mail abaixo:
        </p>
        <LegalList
          items={[
            "Confirmação de tratamento: saber se tratamos seus dados.",
            "Acesso: obter cópia dos dados que mantemos sobre você.",
            "Correção: corrigir dados incompletos, inexatos ou desatualizados.",
            "Exclusão: solicitar eliminação dos dados tratados com base em consentimento.",
            "Portabilidade: receber seus dados em formato estruturado.",
            "Revogação de consentimento: retirar consentimento para finalidades opcionais.",
            "Oposição ao tratamento: opor-se a tratamentos com base em legítimo interesse.",
            "Informação sobre compartilhamento: saber com quais terceiros seus dados são compartilhados.",
            "Revisão de decisões automatizadas: solicitar revisão de decisões tomadas por processamento automatizado."
          ]}
        />
        <p>
          O prazo de resposta é de até <strong>15 dias corridos</strong> a partir do recebimento
          da solicitação, conforme art. 18 da LGPD. Solicitações são registradas e acompanhadas
          no painel administrativo.
        </p>
      </LegalSection>

      <LegalSection title="10. Incidentes de segurança">
        <p>
          Em caso de incidente de segurança que possa acarretar risco ou dano relevante aos
          titulares, adotaremos as seguintes medidas:
        </p>
        <LegalList
          items={[
            "Contenção imediata do incidente e avaliação do impacto.",
            "Notificação à ANPD em prazo razoável, conforme art. 48 da LGPD (preferencialmente em até 72 horas após a descoberta).",
            "Comunicação aos titulares afetados quando o incidente puder lhes causar risco ou dano relevante.",
            "Registro interno do incidente, medidas adotadas e resultados."
          ]}
        />
        <p>
          Para comunicar suspeita de incidente ou vulnerabilidade, entre em contato com:{" "}
          <a className="font-semibold text-blue-600" href={`mailto:${publicContactEmail}`}>
            {publicContactEmail}
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="11. Encarregado pelo tratamento de dados (DPO)">
        <p>
          O Encarregado pelo Tratamento de Dados (Data Protection Officer — DPO) é o ponto de
          contato para questões relacionadas à privacidade, exercício de direitos e comunicações
          com a Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
        <p>
          <strong>Responsável pelo Tratamento de Dados — LicitaCheck / ALTATERRA ENGENHARIA &amp; TECNOLOGIA</strong>
        </p>
        <p>
          E-mail:{" "}
          <a className="font-semibold text-blue-600" href={`mailto:${publicContactEmail}`}>
            {publicContactEmail}
          </a>
        </p>
        <p>
          Canal de solicitações LGPD:{" "}
          <a className="font-semibold text-blue-600" href="/account/privacy">
            Centro de Privacidade (usuários autenticados)
          </a>
        </p>
      </LegalSection>

      <LegalSection title="12. Atualizações desta política">
        <p>
          Esta Política de Privacidade pode ser atualizada periodicamente para refletir mudanças
          no serviço, na legislação ou nas nossas práticas. Alterações relevantes serão
          comunicadas por e-mail ou por aviso no sistema com antecedência razoável. A versão
          vigente é sempre identificada pela data no rodapé deste documento.
        </p>
      </LegalSection>
    </LegalDocumentPage>
  );
}
