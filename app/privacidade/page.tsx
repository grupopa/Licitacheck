import { serverEnv } from "@/server/config/env";

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">LGPD</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#0B0F1A]">Politica de privacidade</h1>
        <p className="mt-2 text-sm text-[#475467]">
          Versao {serverEnv.LGPD_PRIVACY_POLICY_VERSION}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-7 text-[#334155]">
          <p>
            Esta politica descreve como o LicitaCheck trata dados pessoais para autenticar usuarios,
            operar analises de licitacao, manter trilha de auditoria e executar obrigacoes legais.
          </p>
          <p>
            Coletamos dados de cadastro, dados de uso da plataforma e arquivos enviados para
            analise. Esses dados sao tratados para prestacao do servico, seguranca da conta e
            melhoria operacional.
          </p>
          <p>
            O titular pode solicitar acesso, correcao, portabilidade, revogacao de consentimento e
            exclusao quando aplicavel pela central LGPD em Configuracoes &gt; Conta.
          </p>
          <p>
            Medidas tecnicas e organizacionais sao aplicadas para proteger dados contra acesso nao
            autorizado, perda e uso indevido. Quando houver incidente relevante, o registro interno
            e os fluxos de notificacao serao acionados conforme a lei aplicavel.
          </p>
        </div>
      </div>
    </main>
  );
}
