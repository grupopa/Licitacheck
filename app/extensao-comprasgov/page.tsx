import Link from "next/link";

const extensionStoreUrl =
  process.env.NEXT_PUBLIC_COMPRASGOV_EXTENSION_INSTALL_URL?.trim() || "";

export default function ComprasGovExtensionGuidePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          ComprasGov
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-[#0B0F1A]">
          Instalação da extensão de monitoramento
        </h1>
        <p className="mt-3 text-sm text-[#475467]">
          Esta extensão é usada apenas para validar a sessão do ComprasGov no navegador local.
          Não coleta senha do Gov.br e não captura dados financeiros.
        </p>

        <div className="mt-6 space-y-4">
          <section className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#047857]">
              Passo 1
            </p>
            <p className="mt-1 text-sm text-[#065F46]">
              Instale a extensão no Chrome/Edge.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {extensionStoreUrl ? (
                <a
                  href={extensionStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center rounded-md bg-[#047857] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  Instalar pela loja
                </a>
              ) : (
                <a
                  href="/downloads/comprasgov-session-bridge.zip"
                  className="inline-flex items-center rounded-md bg-[#047857] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  Baixar pacote da extensão
                </a>
              )}
            </div>
            {!extensionStoreUrl ? (
              <p className="mt-2 text-xs text-[#047857]">
                Após baixar, extraia o arquivo `.zip`, abra `chrome://extensions` (ou
                `edge://extensions`), ative Modo do desenvolvedor e use Carregar sem compactação.
              </p>
            ) : null}
          </section>

          <section className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#475467]">
              Passo 2
            </p>
            <p className="mt-1 text-sm text-[#334155]">
              Volte ao Licitacheck, abra o modal de conexão do ComprasGov e clique em
              `Verificar extensão`.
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
