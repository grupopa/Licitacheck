import Link from "next/link";

const extensionStoreUrl =
  process.env.NEXT_PUBLIC_COMPRASGOV_EXTENSION_INSTALL_URL?.trim() || "";

export default function ComprasGovExtensionGuidePage() {
  const hasStoreInstall = Boolean(extensionStoreUrl);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          ComprasGov
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-[#0B0F1A]">
          Ativar monitoramento do ComprasGov
        </h1>
        <p className="mt-3 text-sm text-[#475467]">
          Fluxo para cliente final: clique em instalar, faça login no Gov.br e pronto. A extensão
          é usada apenas para validar a sessão do monitoramento, sem coletar senha ou dados
          financeiros.
        </p>

        <div className="mt-6 space-y-4">
          <section className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#047857]">
              Passo 1
            </p>
            <p className="mt-1 text-sm text-[#065F46]">
              Instale a extensão Licitacheck Session Bridge no Chrome/Edge (uma única vez).
            </p>
            {hasStoreInstall ? (
              <p className="mt-1 text-xs text-[#047857]">
                O navegador abre a loja oficial. Clique em <strong>Adicionar</strong> e finalize.
              </p>
            ) : (
              <p className="mt-1 text-xs text-[#047857]">
                Se sua instalação for por pacote local, use o botão abaixo e siga o guia rápido.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {hasStoreInstall ? (
                <a
                  href={extensionStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center rounded-md bg-[#047857] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  Instalar extensão (1 clique)
                </a>
              ) : (
                <a
                  href="/downloads/comprasgov-session-bridge.zip"
                  className="inline-flex items-center rounded-md bg-[#047857] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  Baixar extensão
                </a>
              )}
            </div>
            {!hasStoreInstall ? (
              <details className="mt-3 rounded-md border border-[#A7F3D0] bg-white p-3 text-xs text-[#047857]">
                <summary className="cursor-pointer font-semibold">
                  Precisa de ajuda? Ver instalação manual
                </summary>
                <ol className="mt-2 list-decimal space-y-1 pl-4">
                  <li>Extraia o arquivo `.zip` para uma pasta.</li>
                  <li>Abra `chrome://extensions` (ou `edge://extensions`).</li>
                  <li>Ative `Modo do desenvolvedor`.</li>
                  <li>Clique em `Carregar sem compactação` e selecione a pasta extraída.</li>
                </ol>
              </details>
            ) : null}
          </section>

          <section className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#475467]">
              Passo 2
            </p>
            <p className="mt-1 text-sm text-[#334155]">
              Volte ao Licitacheck, abra a tela de conexão do ComprasGov e clique em
              `Verificar extensão`.
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Quando aparecer <strong>Extensão ativa</strong>, siga para o próximo passo.
            </p>
          </section>

          <section className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#475467]">
              Passo 3
            </p>
            <p className="mt-1 text-sm text-[#334155]">
              Faça o login no Gov.br e clique em `Capturar sessão automática` para ativar o
              monitoramento.
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Pronto. Depois disso, o monitoramento segue automaticamente em segundo plano.
            </p>
          </section>
        </div>

        <div className="mt-8">
          <Link
            href="/monitoring"
            className="inline-flex items-center rounded-md border border-[#D1D5DB] px-3 py-2 text-xs font-semibold text-[#374151] hover:bg-[#F3F4F6]"
          >
            Voltar ao monitoramento
          </Link>
        </div>
      </div>
    </main>
  );
}
