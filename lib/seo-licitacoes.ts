/**
 * Serviço de SEO Programático para Licitações
 *
 * Baseado no SmartLic (tjsasakifln/SmartLic) — 10k+ páginas SEO
 *
 * Gera metadados e conteúdo para páginas de SEO programático:
 * - /licitacoes/[uf] — Licitações por estado
 * - /licitacoes/[setor] — Licitações por setor
 * - /licitacoes/[uf]/[cidade] — Licitações por cidade
 * - /orgaos/[cnpj] — Páginas de órgãos públicos
 */

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface SeoPageMetadata {
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogDescription: string;
  keywords: string[];
  structuredData?: Record<string, unknown>;
  h1: string;
  breadcrumbs: { label: string; href: string }[];
}

export interface SeoLandingPage {
  slug: string;
  metadata: SeoPageMetadata;
  totalOportunidades: number;
  valorTotalEstimado: number;
  principaisOrgaos: string[];
  principaisModalidades: string[];
  ultimaAtualizacao: string;
}

// ─── Estados Brasileiros ──────────────────────────────────────────────────────

export const UFS = [
  { sigla: 'AC', nome: 'Acre' },
  { sigla: 'AL', nome: 'Alagoas' },
  { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' },
  { sigla: 'BA', nome: 'Bahia' },
  { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' },
  { sigla: 'ES', nome: 'Espírito Santo' },
  { sigla: 'GO', nome: 'Goiás' },
  { sigla: 'MA', nome: 'Maranhão' },
  { sigla: 'MT', nome: 'Mato Grosso' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { sigla: 'MG', nome: 'Minas Gerais' },
  { sigla: 'PA', nome: 'Pará' },
  { sigla: 'PB', nome: 'Paraíba' },
  { sigla: 'PR', nome: 'Paraná' },
  { sigla: 'PE', nome: 'Pernambuco' },
  { sigla: 'PI', nome: 'Piauí' },
  { sigla: 'RJ', nome: 'Rio de Janeiro' },
  { sigla: 'RN', nome: 'Rio Grande do Norte' },
  { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' },
  { sigla: 'RR', nome: 'Roraima' },
  { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' },
  { sigla: 'SE', nome: 'Sergipe' },
  { sigla: 'TO', nome: 'Tocantins' },
];

// ─── Setores de Licitação ────────────────────────────────────────────────────

export const SETORES = [
  { slug: 'tecnologia', nome: 'Tecnologia da Informação', icone: '💻' },
  { slug: 'construcao', nome: 'Construção e Engenharia', icone: '🏗️' },
  { slug: 'alimentacao', nome: 'Alimentação', icone: '🍽️' },
  { slug: 'saude', nome: 'Saúde', icone: '🏥' },
  { slug: 'facilities', nome: 'Facilities e Limpeza', icone: '🧹' },
  { slug: 'transporte', nome: 'Transporte e Logística', icone: '🚛' },
  { slug: 'seguranca', nome: 'Segurança e Vigilância', icone: '🛡️' },
  { slug: 'consultoria', nome: 'Consultoria e Serviços', icone: '📊' },
  { slug: 'material-escritorio', nome: 'Material de Escritório', icone: '📎' },
  { slug: 'moveis', nome: 'Móveis e Equipamentos', icone: '🪑' },
  { slug: 'veiculos', nome: 'Veículos e Máquinas', icone: '🚜' },
  { slug: 'medicamentos', nome: 'Medicamentos e Insumos', icone: '💊' },
  { slug: 'eventos', nome: 'Eventos e Buffet', icone: '🎉' },
  { slug: 'grafica', nome: 'Gráfica e Impressos', icone: '🖨️' },
  { slug: 'uniforme', nome: 'Uniformes e EPIs', icone: '👔' },
];

// ─── Geradores de Metadata ───────────────────────────────────────────────────

export function gerarSeoUf(uf: typeof UFS[0]): SeoPageMetadata {
  const title = `Licitações em ${uf.nome} (${uf.sigla}) — Editais Abertos [${new Date().getFullYear()}]`;
  const description = `Encontre licitações públicas abertas em ${uf.nome}. Editais de pregão, concorrência e dispensa no PNCP. Busque por cidade, valor e modalidade.`;

  return {
    title,
    description,
    canonical: `https://licitacheck.com.br/licitacoes/${uf.sigla.toLowerCase()}`,
    ogTitle: title,
    ogDescription: description,
    keywords: [
      `licitações ${uf.nome}`,
      `licitações ${uf.sigla}`,
      `editais ${uf.nome}`,
      `pregão ${uf.sigla}`,
      `PNCP ${uf.nome}`,
    ],
    h1: `Licitações Públicas em ${uf.nome}`,
    breadcrumbs: [
      { label: 'Início', href: '/' },
      { label: 'Licitações', href: '/licitacoes' },
      { label: uf.nome, href: `/licitacoes/${uf.sigla.toLowerCase()}` },
    ],
  };
}

export function gerarSeoSetor(setor: typeof SETORES[0]): SeoPageMetadata {
  const title = `Licitações de ${setor.nome} — Editais Abertos [${new Date().getFullYear()}]`;
  const description = `Encontre licitações públicas para ${setor.nome.toLowerCase()}. Editais de pregão eletrônico, concorrência e dispensa. Busque por estado, cidade e valor.`;

  return {
    title,
    description,
    canonical: `https://licitacheck.com.br/licitacoes/${setor.slug}`,
    ogTitle: title,
    ogDescription: description,
    keywords: [
      `licitações ${setor.nome.toLowerCase()}`,
      `editais ${setor.nome.toLowerCase()}`,
      `pregão ${setor.nome.toLowerCase()}`,
      `fornecedor ${setor.nome.toLowerCase()}`,
    ],
    h1: `Licitações de ${setor.nome}`,
    breadcrumbs: [
      { label: 'Início', href: '/' },
      { label: 'Licitações', href: '/licitacoes' },
      { label: setor.nome, href: `/licitacoes/${setor.slug}` },
    ],
  };
}

export function gerarSeoOrgao(cnpj: string, nome: string, uf?: string): SeoPageMetadata {
  const title = `Licitações de ${nome} — Editais e Contratos`;
  const description = `Consulte licitações e contratos de ${nome}${uf ? ` (${uf})` : ''}. Editais publicados no PNCP, contratos vigentes e histórico de compras.`;

  return {
    title,
    description,
    canonical: `https://licitacheck.com.br/orgaos/${cnpj}`,
    ogTitle: title,
    ogDescription: description,
    keywords: [
      `licitações ${nome}`,
      `editais ${nome}`,
      `contratos ${nome}`,
      `PNCP ${nome}`,
    ],
    h1: `Licitações e Contratos — ${nome}`,
    breadcrumbs: [
      { label: 'Início', href: '/' },
      { label: 'Órgãos Públicos', href: '/orgaos' },
      { label: nome, href: `/orgaos/${cnpj}` },
    ],
  };
}

// ─── Structured Data (JSON-LD) ────────────────────────────────────────────────

export function gerarFAQSchema(faqs: { question: string; answer: string }[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(faq => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function gerarBreadcrumbSchema(breadcrumbs: { label: string; href: string }[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((bc, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: bc.label,
      item: `https://licitacheck.com.br${bc.href}`,
    })),
  };
}

// ─── FAQs Padrão por Setor ───────────────────────────────────────────────────

export function gerarFaqsSetor(setor: typeof SETORES[0]): { question: string; answer: string }[] {
  return [
    {
      question: `Como encontrar licitações de ${setor.nome.toLowerCase()}?`,
      answer: `Para encontrar licitações de ${setor.nome.toLowerCase()}, acesse o PNCP (Portal Nacional de Contratações Públicas) e use os filtros por setor, estado e valor. O LicitaCheck monitora automaticamente editais de ${setor.nome.toLowerCase()} e envia alertas personalizados.`,
    },
    {
      question: `Quais documentos preciso para participar de licitações de ${setor.nome.toLowerCase()}?`,
      answer: `Os documentos básicos incluem: contrato social, CNPJ, certidões negativas (federal, estadual, municipal), CNDT, FGTS, e atestados técnicos específicos do setor de ${setor.nome.toLowerCase()}. Cada edital lista os documentos obrigatórios na seção de habilitação.`,
    },
    {
      question: `Qual o valor médio das licitações de ${setor.nome.toLowerCase()}?`,
      answer: `Os valores variam conforme o órgão e a modalidade. Licitações de ${setor.nome.toLowerCase()} podem ir de R$ 10 mil (dispensa) até milhões (concorrência). Consulte editais específicos no PNCP para valores atualizados.`,
    },
  ];
}

export function gerarFaqsUf(uf: typeof UFS[0]): { question: string; answer: string }[] {
  return [
    {
      question: `Como participar de licitações em ${uf.nome}?`,
      answer: `Para participar de licitações em ${uf.nome}, acesse o PNCP e filtre por estado ${uf.sigla}. Cada órgão pode usar plataforma própria (portal de compras estadual ou municipal). Verifique o edital para saber onde cadastrar sua proposta.`,
    },
    {
      question: `Quais os principais órgãos que licitam em ${uf.nome}?`,
      answer: `Em ${uf.nome}, os principais órgãos licitantes incluem o governo estadual, prefeituras municipais, tribunais, universidades e hospitais públicos. O LicitaCheck monitora todos eles automaticamente.`,
    },
    {
      question: `Onde os editais de ${uf.nome} são publicados?`,
      answer: `Editais de ${uf.nome} são publicados no PNCP, no Diário Oficial do Estado (DOE-${uf.sigla}) e nos portais de compras de cada órgão. O LicitaCheck centraliza essas informações em um único lugar.`,
    },
  ];
}
