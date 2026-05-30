import Link from "next/link";

const extensionStoreUrl =
  process.env.NEXT_PUBLIC_COMPRASGOV_EXTENSION_INSTALL_URL?.trim() || "";

export default function ComprasGovExtensionGuidePage() {
  const hasStoreInstall = Boolean(extensionStoreUrl);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          ComprasGov
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-foreground">
          Ativar monitoramento do ComprasGov
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Fluxo para cliente final: clique em instalar, faça login no Gov.br e pronto. A extensão
          é usada apenas para validar a sessão do monitoramento, sem coletar senha ou dados
          financeiros.
        </p>

        <div className="mt-6 space-y-4">
          <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
              Passo 1
            </p>
            <p className="mt-1 text-sm text-emerald-600">
              Instale a extensão Licitacheck Session Bridge no Chrome/Edge (uma única vez).
            </p>
            {hasStoreInstall ? (
              <p className="mt-1 text-xs text-emerald-700">
                O navegador abre a loja oficial. Clique em <strong>Adicionar</strong> e finalize.
              </p>
            ) : (
              <p className="mt-1 text-xs text-emerald-700">
                Se sua instalação for por pacote local, use o botão abaixo e siga o guia rápido.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {hasStoreInstall ? (
                <a
                  href={extensionStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-foreground hover:bg-emerald-700"
                >
                  Instalar extensão (1 clique)
                </a>
              ) : (
                <a
                  href="/downloads/comprasgov-session-bridge.zip"
                  className="inline-flex items-center rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-foreground hover:bg-emerald-700"
                >
                  Baixar extensão
                </a>
              )}
            </div>
            {!hasStoreInstall ? (
              <details className="mt-3 rounded-md border border-emerald-200 bg-card p-3 text-xs text-emerald-600 dark:text-emerald-400">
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

          <section className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Passo 2
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Volte ao Licitacheck, abra a tela de conexão do ComprasGov e clique em
              `Verificar extensão`.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Quando aparecer <strong>Extensão ativa</strong>, siga para o próximo passo.
            </p>
          </section>

          <section className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Passo 3
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Faça o login no Gov.br e clique em `Capturar sessão automática` para ativar o
              monitoramento.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Pronto. Depois disso, o monitoramento segue automaticamente em segundo plano.
            </p>
          </section>
        </div>

        <div className="mt-8">
          <Link
            href="/monitoring"
            className="inline-flex items-center rounded-md border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
          >
            Voltar ao monitoramento
          </Link>
        </div>
      </div>
    </main>
  );
}
