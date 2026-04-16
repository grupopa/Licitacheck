import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  appendSupportTicketMessage,
  createSupportTicket,
  listSupportTickets,
  updateSupportTicketStatus
} from "@/server/admin/admin-support-ticket-service";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { handleApiRouteError } from "@/server/http/api-response";

const createSchema = z.object({
  action: z.literal("CREATE"),
  subject: z.string().trim().min(3).max(160),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  requesterName: z.string().trim().min(2).max(120),
  requesterEmail: z.string().trim().email(),
  companyName: z.string().trim().max(160).optional().or(z.literal("")),
  message: z.string().trim().min(3).max(4000)
});

const replySchema = z.object({
  action: z.literal("REPLY"),
  ticketId: z.string().trim().min(1),
  content: z.string().trim().min(3).max(4000)
});

const statusSchema = z.object({
  action: z.literal("STATUS"),
  ticketId: z.string().trim().min(1),
  status: z.enum(["OPEN", "IN_PROGRESS", "CLOSED"])
});

const mutationSchema = z.union([createSchema, replySchema, statusSchema]);

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "PRIVACY_VIEW");
    const tickets = await listSupportTickets();
    return NextResponse.json(
      {
        ok: true,
        tickets
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/support-tickets",
      fallbackMessage: "Falha ao listar tickets de suporte."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PRIVACY_VIEW");
    const payload = mutationSchema.parse(await request.json());

    if (payload.action === "CREATE") {
      const ticket = await createSupportTicket({
        subject: payload.subject,
        priority: payload.priority,
        requesterName: payload.requesterName,
        requesterEmail: payload.requesterEmail,
        companyName: payload.companyName,
        message: payload.message
      });

      await recordAdminAuditLog({
        adminUserId: admin.id,
        action: "support_ticket_created",
        resourceType: "support_ticket",
        resourceId: ticket.id,
        metadata: {
          priority: ticket.priority
        }
      });
    } else if (payload.action === "REPLY") {
      const ticket = await appendSupportTicketMessage({
        ticketId: payload.ticketId,
        authorRole: "ADMIN",
        authorName: admin.name,
        content: payload.content
      });

      await recordAdminAuditLog({
        adminUserId: admin.id,
        action: "support_ticket_replied",
        resourceType: "support_ticket",
        resourceId: ticket.id
      });
    } else {
      const ticket = await updateSupportTicketStatus({
        ticketId: payload.ticketId,
        status: payload.status
      });

      await recordAdminAuditLog({
        adminUserId: admin.id,
        action: "support_ticket_status_updated",
        resourceType: "support_ticket",
        resourceId: ticket.id,
        metadata: {
          status: ticket.status
        }
      });
    }

    const tickets = await listSupportTickets();
    return NextResponse.json(
      {
        ok: true,
        tickets
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/support-tickets",
      fallbackMessage: "Falha ao atualizar ticket de suporte."
    });
  }
}
