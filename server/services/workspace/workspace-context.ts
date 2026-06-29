/**
 * Workspace Context (DESABILITADO)
 *
 * Feature experimental temporariamente desabilitada.
 * Requer modelos Prisma: workspace, workspaceMember
 */

export async function getCurrentWorkspace(_userId: string): Promise<null> {
  return null;
}

export async function getWorkspaceMembers(_workspaceId: string): Promise<any[]> {
  return [];
}

export async function hasWorkspaceAccess(
  _userId: string,
  _workspaceId: string
): Promise<boolean> {
  return false;
}

export async function getWorkspaceRole(
  _userId: string,
  _workspaceId: string
): Promise<string | null> {
  return null;
}
