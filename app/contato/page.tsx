import { Mail, MessageCircle, ShieldCheck } from "lucide-react";

import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  publicCompanyCnpj,
  publicCompanyName,
  publicContactEmail,
  publicWhatsappDisplay,
  publicWhatsappUrl
} from "@/lib/public-contact";

type ContactPageProps = {
  searchParams: Promise<{
    sent?: string;
    error?: string;
  }>;
};

export const dynamic = "force-dynamic";

export default async function ContactPage({ searchParams }: ContactPageProps) {
  const params = await searchParams;
  const sent = params.sent === "1";
  const failed = params.error === "1";

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#111827]">
      <SiteHeader />

      <main>
        <section className="bg-[#07111F] px-4 py-16 text-white sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.88fr_1fr] lg:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FCD34D]">
                Contato LicitaCheck
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
                Fale com a nossa equipe
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-8 text-[#D6DEE8]">
                Tire dúvidas, converse sobre planos, solicite suporte ou entenda como encaixar o LicitaCheck na sua rotina de licitações.
              </p>

              <div className="mt-8 grid gap-3">
                <ContactOption
                  icon={MessageCircle}
                  title="WhatsApp"
                  detail={publicWhatsappDisplay}
                  href={publicWhatsappUrl}
                  external
                />
                <ContactOption
                  icon={Mail}
                  title="E-mail"
                  detail={publicContactEmail}
                  href={`mailto:${publicContactEmail}`}
                />
                <div className="rounded-[10px] border border-white/10 bg-white/[0.05] p-4">
                  <p className="font-semibold text-white">{publicCompanyName}</p>
                  <p className="mt-1 text-sm text-[#D6DEE8]">CNPJ {publicCompanyCnpj}</p>
                </div>
              </div>
            </div>

            <div className="rounded-[14px] border border-[#E7DED0] bg-white p-5 text-[#111827] shadow-[0_28px_70px_-48px_rgba(17,24,39,0.9)] sm:p-6">
              <div className="mb-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#B45309]">
                  Formulário
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Envie sua mensagem</h2>
                <p className="mt-2 text-sm leading-6 text-[#4B5563]">
                  Responderemos pelo e-mail ou telefone informado.
                </p>
              </div>

              {sent ? (
                <div className="mb-5 rounded-[10px] border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#166534]">
                  Mensagem enviada. Em breve entraremos em contato.
                </div>
              ) : null}

              {failed ? (
                <div className="mb-5 rounded-[10px] border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-sm font-medium text-[#9A3412]">
                  Não foi possível enviar agora. Você também pode chamar pelo WhatsApp.
                </div>
              ) : null}

              <form action="/api/contact" method="post" className="grid gap-4">
                <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" />

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-2 text-sm font-semibold">
                    Nome
                    <Input name="name" required placeholder="Seu nome" />
                  </label>
                  <label className="grid gap-2 text-sm font-semibold">
                    E-mail
                    <Input name="email" type="email" required placeholder="voce@empresa.com.br" />
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-2 text-sm font-semibold">
                    WhatsApp ou telefone
                    <Input name="phone" placeholder="+55 00 00000-0000" />
                  </label>
                  <label className="grid gap-2 text-sm font-semibold">
                    Empresa
                    <Input name="company" placeholder="Nome da empresa" />
                  </label>
                </div>

                <label className="grid gap-2 text-sm font-semibold">
                  Assunto
                  <Input name="subject" required placeholder="Dúvidas, vendas ou suporte" />
                </label>

                <label className="grid gap-2 text-sm font-semibold">
                  Mensagem
                  <Textarea name="message" required placeholder="Conte rapidamente como podemos ajudar." />
                </label>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <Button type="submit" className="h-12 bg-[#B45309] px-7 text-white hover:bg-[#92400E]">
                    Enviar mensagem
                  </Button>
                  <Button
                    asChild
                    type="button"
                    variant="outline"
                    className="h-12 border-[#D6C8B6] bg-white px-7"
                  >
                    <a href={publicWhatsappUrl} target="_blank" rel="noreferrer">
                      Chamar no WhatsApp
                    </a>
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </section>

        <section className="px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-6xl gap-4 md:grid-cols-3">
            {[
              "Dúvidas sobre planos e teste inicial",
              "Venda consultiva para equipes de licitação",
              "Suporte para contas e uso da plataforma"
            ].map((item) => (
              <div key={item} className="flex items-center gap-3 rounded-[10px] border border-[#E7DED0] bg-white p-4 shadow-sm">
                <ShieldCheck className="h-5 w-5 shrink-0 text-[#047857]" />
                <span className="text-sm font-medium text-[#374151]">{item}</span>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function ContactOption({
  icon: Icon,
  title,
  detail,
  href,
  external = false
}: {
  icon: typeof MessageCircle;
  title: string;
  detail: string;
  href: string;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className="flex items-center gap-3 rounded-[10px] border border-white/10 bg-white/[0.05] p-4 transition hover:bg-white/[0.08]"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[#F59E0B] text-[#111827]">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="font-semibold text-white">{title}</p>
        <p className="mt-1 text-sm text-[#D6DEE8]">{detail}</p>
      </div>
    </a>
  );
}
