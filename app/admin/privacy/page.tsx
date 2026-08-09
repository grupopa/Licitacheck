import { PrivacyAdminConsole } from "@/components/admin/privacy-admin-console";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";
import {
  listAdminDataSubjectRequests,
  listPrivacyIncidents
} from "@/server/services/privacy/privacy-service";

export const dynamic = "force-dynamic";

export default async function AdminPrivacyPage() {
  await requireAdminPortalPageAccess("/admin/privacy", "PRIVACY_VIEW");

  const [requests, incidents] = await Promise.all([
    listAdminDataSubjectRequests({
      page: 1,
      pageSize: 20
    }).catch(() => null),
    listPrivacyIncidents({
      page: 1,
      pageSize: 20
    }).catch(() => null)
  ]);

  if (!requests || !incidents) {
    return <DatabaseUnavailableState />;
  }

  return (
    <PrivacyAdminConsole
      initialRequests={{
        page: requests.page,
        pageSize: requests.pageSize,
        total: requests.total,
        items: requests.items.map((item) => ({
          id: item.id,
          type: item.type,
          status: item.status,
          subjectEmail: item.subjectEmail,
          requestText: item.requestText,
          responseText: item.responseText,
          requestedAt: item.requestedAt.toISOString(),
          dueAt: item.dueAt ? item.dueAt.toISOString() : null,
          resolvedAt: item.resolvedAt ? item.resolvedAt.toISOString() : null,
          user: {
            id: item.user.id,
            name: item.user.name,
            email: item.user.email
          }
        }))
      }}
      initialIncidents={{
        page: incidents.page,
        pageSize: incidents.pageSize,
        total: incidents.total,
        items: incidents.items.map((item) => ({
          id: item.id,
          title: item.title,
          description: item.description,
          severity: item.severity,
          status: item.status,
          detectedAt: item.detectedAt.toISOString(),
          affectedSubjectsEstimate: item.affectedSubjectsEstimate
        }))
      }}
    />
  );
}
