import { SITE_URL, SITE_DESCRIPTION } from "@/lib/site-metadata";
import { publicCompanyName, publicContactEmail, publicWhatsappDisplay } from "@/lib/public-contact";

function OrganizationJsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "LicitaCheck",
    legalName: publicCompanyName,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.png`,
    description: SITE_DESCRIPTION,
    email: publicContactEmail,
    telephone: publicWhatsappDisplay,
    sameAs: [],
    contactPoint: {
      "@type": "ContactPoint",
      telephone: publicWhatsappDisplay,
      contactType: "customer service",
      availableLanguage: "Portuguese",
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

function SoftwareApplicationJsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "LicitaCheck",
    url: SITE_URL,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description:
      "Plataforma para busca, análise e organização de licitações públicas brasileiras. Ajuda empresas a avaliar editais, identificar riscos e decidir onde participar.",
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "BRL",
      availability: "https://schema.org/InStock",
    },
    creator: {
      "@type": "Organization",
      name: publicCompanyName,
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

function FAQJsonLd() {
  const faqs = [
    {
      question: "O que é o LicitaCheck?",
      answer:
        "O LicitaCheck é uma plataforma que ajuda empresas que vendem para o governo a encontrar, analisar e organizar licitações públicas com mais segurança e eficiência.",
    },
    {
      question: "Como o LicitaCheck ajuda na análise de editais?",
      answer:
        "A plataforma utiliza inteligência artificial para analisar editais, identificar riscos, verificar habilitação e apontar oportunidades relevantes para o perfil da empresa.",
    },
    {
      question: "Quais portais de licitação o LicitaCheck cobre?",
      answer:
        "O LicitaCheck monitora os principais portais de compras governamentais do Brasil, incluindo ComprasGov, BEC, BLL, e portais estaduais e municipais.",
    },
  ];

  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

export function LandingJsonLd() {
  return (
    <>
      <OrganizationJsonLd />
      <SoftwareApplicationJsonLd />
      <FAQJsonLd />
    </>
  );
}
