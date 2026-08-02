/**
 * Integração Notion - Salvar Oportunidades em Database
 * 
 * Inspirado no AEC-Tenders que permite salvar em Notion CRM
 */

import { logger } from "@/server/infra/logging/logger";
import { formatCurrencyBRL } from "@/lib/format";

const notionLogger = logger.child({ scope: "notion-integration" });

export interface NotionConfig {
  apiKey: string;
  databaseId: string;
}

export interface OpportunityData {
  title: string;
  agency: string;
  cnpj: string;
  state: string;
  city?: string;
  modality: string;
  estimatedValue?: number;
  proposalDeadline?: Date;
  publicationDate?: Date;
  description: string;
  url: string;
  score?: number;
  decision?: string;
  keyHighlights?: string[];
}

export interface NotionPage {
  id: string;
  url: string;
  createdTime: string;
}

/**
 * Cliente para integração com Notion API
 */
export class NotionClient {
  private apiKey: string;
  private baseUrl = "https://api.notion.com/v1";

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  /**
   * Cria uma página no Notion com dados da oportunidade
   */
  async createOpportunityPage(
    databaseId: string,
    data: OpportunityData
  ): Promise<NotionPage | null> {
    try {
      notionLogger.info("Criando página no Notion", {
        title: data.title,
        databaseId,
      });

      const pageProperties = this.buildPageProperties(data);

      const response = await fetch(`${this.baseUrl}/pages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "Notion-Version": "2022-06-28",
        },
        body: JSON.stringify({
          parent: { database_id: databaseId },
          properties: pageProperties,
          children: this.buildPageContent(data),
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        notionLogger.error("Erro ao criar página no Notion", {
          status: response.status,
          error,
        });
        return null;
      }

      const page = await response.json();

      notionLogger.info("Página criada no Notion com sucesso", {
        pageId: page.id,
        title: data.title,
      });

      return {
        id: page.id,
        url: page.url,
        createdTime: page.created_time,
      };
    } catch (error) {
      notionLogger.error("Erro ao conectar com Notion", {
        error: error instanceof Error ? error.message : "unknown",
      });
      return null;
    }
  }

  /**
   * Verifica se a oportunidade já foi salva no Notion
   */
  async opportunityExists(
    databaseId: string,
    opportunityId: string
  ): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/databases/${databaseId}/query`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "Notion-Version": "2022-06-28",
        },
        body: JSON.stringify({
          filter: {
            property: "ID Externo",
            rich_text: {
              equals: opportunityId,
            },
          },
        }),
      });

      if (!response.ok) return false;

      const data = await response.json();
      return data.results?.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Constrói as propriedades da página
   */
  private buildPageProperties(data: OpportunityData) {
    return {
      // Título
      Name: {
        title: [
          {
            text: {
              content: data.title.substring(0, 200),
            },
          },
        ],
      },
      // Órgão
      "Órgão": {
        rich_text: [
          {
            text: {
              content: data.agency.substring(0, 200),
            },
          },
        ],
      },
      // CNPJ
      CNPJ: {
        rich_text: [
          {
            text: {
              content: data.cnpj || "",
            },
          },
        ],
      },
      // Estado
      Estado: {
        select: {
          name: data.state || "",
        },
      },
      // Cidade
      Cidade: {
        rich_text: [
          {
            text: {
              content: data.city || "",
            },
          },
        ],
      },
      // Modalidade
      Modalidade: {
        select: {
          name: data.modality,
        },
      },
      // Valor Estimado
      "Valor Estimado": {
        number: data.estimatedValue || 0,
      },
      // Prazo de Proposta
      "Prazo Proposta": {
        date: data.proposalDeadline
          ? {
              start: data.proposalDeadline.toISOString(),
            }
          : null,
      },
      // Data de Publicação
      "Data Publicação": {
        date: data.publicationDate
          ? {
              start: data.publicationDate.toISOString(),
            }
          : null,
      },
      // Score
      Score: {
        number: data.score || 0,
      },
      // Decisão
      Decisão: {
        select: {
          name: data.decision || "Pendente",
        },
      },
      // URL
      URL: {
        url: data.url,
      },
      // ID Externo (para evitar duplicação)
      "ID Externo": {
        rich_text: [
          {
            text: {
              content: data.url, // Usa URL como ID único
            },
          },
        ],
      },
      // Status
      Status: {
        select: {
          name: "Novo",
        },
      },
    };
  }

  /**
   * Constrói o conteúdo da página (descrição e destaques)
   */
  private buildPageContent(data: OpportunityData) {
    const blocks: any[] = [];

    // Descrição
    blocks.push({
      object: "block",
      type: "heading_2",
      heading_2: {
        rich_text: [
          {
            text: {
              content: "Descrição",
            },
          },
        ],
      },
    });

    blocks.push({
      object: "block",
      type: "paragraph",
      paragraph: {
        rich_text: [
          {
            text: {
              content: data.description.substring(0, 2000),
            },
          },
        ],
      },
    });

    // Destaques Principais
    if (data.keyHighlights && data.keyHighlights.length > 0) {
      blocks.push({
        object: "block",
        type: "heading_2",
        heading_2: {
          rich_text: [
            {
              text: {
                content: "Destaques Principais",
              },
            },
          ],
        },
      });

      for (const highlight of data.keyHighlights.slice(0, 10)) {
        blocks.push({
          object: "block",
          type: "bulleted_list_item",
          bulleted_list_item: {
            rich_text: [
              {
                text: {
                  content: highlight,
                },
              },
            ],
          },
        });
      }
    }

    // Link para LicitaCheck
    blocks.push({
      object: "block",
      type: "paragraph",
      paragraph: {
        rich_text: [
          {
            text: {
              content: "Fonte: LicitaCheck - ",
            },
          },
          {
            text: {
              content: "Abrir no LicitaCheck",
              link: {
                url: data.url,
              },
            },
          },
        ],
      },
    });

    return blocks;
  }

  /**
   * Lista databases disponíveis do usuário
   */
  async listDatabases(): Promise<Array<{ id: string; title: string }>> {
    try {
      const response = await fetch(`${this.baseUrl}/search`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "Notion-Version": "2022-06-28",
        },
        body: JSON.stringify({
          filter: {
            value: "database",
            property: "object",
          },
        }),
      });

      if (!response.ok) {
        return [];
      }

      const data = await response.json();

      return data.results.map((db: any) => ({
        id: db.id,
        title: db.title?.[0]?.plain_text || "Untitled",
      }));
    } catch {
      return [];
    }
  }
}

/**
 * Factory para criar cliente Notion
 */
export function createNotionClient(): NotionClient | null {
  const apiKey = process.env.NOTION_API_KEY;

  if (!apiKey) {
    notionLogger.warn("Notion API key não configurada. Defina NOTION_API_KEY");
    return null;
  }

  return new NotionClient(apiKey);
}

/**
 * Salva oportunidade no Notion do usuário
 */
export async function saveToNotion(
  databaseId: string,
  opportunity: OpportunityData
): Promise<NotionPage | null> {
  const client = createNotionClient();
  if (!client) return null;

  // Verifica se já existe
  const exists = await client.opportunityExists(databaseId, opportunity.url);
  if (exists) {
    notionLogger.info("Oportunidade já existe no Notion", { url: opportunity.url });
    return null;
  }

  return client.createOpportunityPage(databaseId, opportunity);
}
