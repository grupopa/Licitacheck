import { serverEnv } from "@/server/config/env";

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">LGPD</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#0B0F1A]">Política de Privacidade</h1>
        <p className="mt-2 text-sm text-[#475467]">
          Versão {serverEnv.LGPD_PRIVACY_POLICY_VERSION}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-7 text-[#334155]">
          <p>
            Esta política descreve como o LicitaCheck trata dados pessoais para autenticar usuários,
            operar análises de licitação, manter trilha de auditoria e executar obrigações legais.
          </p>
          <p>
            Coletamos dados de cadastro, dados de uso da plataforma e arquivos enviados para
            análise. Esses dados são tratados para prestação do serviço, segurança da conta e
            melhoria operacional.
          </p>
          <p>
            O titular pode solicitar acesso, correção, portabilidade, revogação de consentimento e
            exclusão quando aplicável pela central LGPD em Configurações &gt; Conta.
          </p>
          <p>
            Medidas técnicas e organizacionais são aplicadas para proteger dados contra acesso não
            autorizado, perda e uso indevido. Quando houver incidente relevante, o registro interno
            e os fluxos de notificação serão acionados conforme a lei aplicável.
          </p>
        </div>
      </div>
    </main>
  );
}
