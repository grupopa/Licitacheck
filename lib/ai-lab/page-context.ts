export type AiLabWorkspacePageContext = {
  path: string;
  title: string;
  description?: string;
  module?: string;
  helpHint?: string;
};

export function resolveAiLabWorkspacePageContext(pathname: string): AiLabWorkspacePageContext {
  if (pathname === "/onboarding") {
    return {
      path: pathname,
      title: "Onboarding",
      description: "Personalização inicial da empresa",
      module: "Cadastro e personalização",
      helpHint: "Explique como completar CNPJ, CNAE e preferências do radar."
    };
  }

  if (pathname === "/inicio" || pathname === "/dashboard") {
    return {
      path: pathname,
      title: "Início",
      description: "Visão executiva do workspace",
      module: "Visão geral",
      helpHint: "Explique os principais números e próximos passos."
    };
  }

  if (pathname === "/radar") {
    return {
      path: pathname,
      title: "Radar de Oportunidades",
      description: "Busca e descoberta de licitações",
      module: "Radar",
      helpHint: "Explique busca, filtros, mapa, score e exportação."
    };
  }

  if (pathname.startsWith("/radar/detalhe")) {
    return {
      path: pathname,
      title: "Detalhe da oportunidade",
      description: "Leitura e decisão sobre uma licitação",
      module: "Radar",
      helpHint: "Explique resumo, riscos, documentos, relatórios e próximas ações."
    };
  }

  if (pathname === "/mapa") {
    return {
      path: pathname,
      title: "Mapa de licitações",
      description: "Visualização geográfica das oportunidades",
      module: "Mapa",
      helpHint: "Explique como usar o mapa para localizar oportunidades."
    };
  }

  if (pathname === "/opportunities") {
    return {
      path: pathname,
      title: "Minhas Licitações",
      description: "Pipeline e acompanhamento operacional",
      module: "Pipeline",
      helpHint: "Explique o pipeline, status e organização das licitações."
    };
  }

  if (pathname.startsWith("/opportunities/")) {
    return {
      path: pathname,
      title: "Detalhes da licitação",
      description: "Acompanhamento de um processo específico",
      module: "Pipeline",
      helpHint: "Explique a etapa atual, pendências e próximas ações."
    };
  }

  if (pathname === "/analyses") {
    return {
      path: pathname,
      title: "Análises",
      description: "Leitura e inteligência sobre editais",
      module: "Análises",
      helpHint: "Explique relatórios, pareceres e o que fazer com a análise."
    };
  }

  if (pathname.startsWith("/analyses/")) {
    return {
      path: pathname,
      title: "Análise do edital",
      description: "Detalhamento e chat contextual",
      module: "Análises",
      helpHint: "Explique campos, riscos, documentos e como interpretar o relatório."
    };
  }

  if (pathname === "/ferramentas/propostas" || pathname.startsWith("/ferramentas/propostas/")) {
    return {
      path: pathname,
      title: "Propostas",
      description: "Criação e revisão de propostas",
      module: "Ferramentas",
      helpHint: "Explique como montar proposta e revisar consistência."
    };
  }

  if (pathname === "/ferramentas" || pathname.startsWith("/ferramentas/")) {
    return {
      path: pathname,
      title: "Ferramentas",
      description: "Módulos operacionais do produto",
      module: "Ferramentas",
      helpHint: "Explique o uso do módulo aberto na tela."
    };
  }

  if (pathname === "/monitoring") {
    return {
      path: pathname,
      title: "Monitoramento",
      description: "Acompanhamento de eventos e mudanças",
      module: "Monitoramento",
      helpHint: "Explique eventos, alertas e acompanhamentos."
    };
  }

  if (pathname === "/notifications") {
    return {
      path: pathname,
      title: "Notificações",
      description: "Centro de alertas do usuário",
      module: "Notificações",
      helpHint: "Explique notificações, pendências e alertas."
    };
  }

  if (pathname === "/account") {
    return {
      path: pathname,
      title: "Configurações",
      description: "Conta, preferências e personalização",
      module: "Configurações",
      helpHint: "Explique como alterar perfil, preferências e empresa."
    };
  }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return {
      path: pathname,
      title: "Admin",
      description: "Operação interna e gestão do sistema",
      module: "Admin",
      helpHint: "Explique os controles administrativos sem expor dados sensíveis."
    };
  }

  return {
    path: pathname,
    title: "Workspace",
    description: "Área autenticada do LicitaCheck",
    module: "Workspace",
    helpHint: "Explique a tela atual com base no que foi enviado."
  };
}

