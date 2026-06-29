/**
 * Workspace Service (DESABILITADO)
 *
 * Feature experimental temporariamente desabilitada.
 * Requer modelos Prisma: workspace, workspaceMember, workspaceInvitation
 */

export async function createWorkspace(
  _userId: string,
  _name: string
): Promise<{ success: boolean; workspaceId: string | null }> {
  return { success: false, workspaceId: null };
}

export async function getUserWorkspaces(_userId: string): Promise<any[]> {
  return [];
}

export async function inviteToWorkspace(
  _workspaceId: string,
  _email: string,
  _role: string
): Promise<{ success: boolean }> {
  return { success: false };
}

export async function acceptInvitation(
  _userId: string,
  _token: string
): Promise<{ success: boolean }> {
  return { success: false };
}

export async function removeMember(
  _workspaceId: string,
  _memberId: string
): Promise<{ success: boolean }> {
  return { success: false };
}

export async function updateMemberRole(
  _workspaceId: string,
  _memberId: string,
  _role: string
): Promise<{ success: boolean }> {
  return { success: false };
}
