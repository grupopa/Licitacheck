/**
 * Contract Services (DESABILITADO)
 *
 * Features experimentais temporariamente desabilitadas.
 * Requer modelo Prisma: contract
 */

export async function getContract(_contractId: string): Promise<null> {
  return null;
}

export async function listContracts(_userId: string): Promise<any[]> {
  return [];
}

export async function createContract(_data: any): Promise<{ success: boolean }> {
  return { success: false };
}

export async function updateContract(_id: string, _data: any): Promise<{ success: boolean }> {
  return { success: false };
}

export async function getContractActivities(_contractId: string): Promise<any[]> {
  return [];
}

export async function getContractInvoices(_contractId: string): Promise<any[]> {
  return [];
}

export async function createInvoice(_contractId: string, _data: any): Promise<{ success: boolean }> {
  return { success: false };
}

export async function getContractPayments(_contractId: string): Promise<any[]> {
  return [];
}

export async function getContractDeliveries(_contractId: string): Promise<any[]> {
  return [];
}

export async function getContractEmpenhos(_contractId: string): Promise<any[]> {
  return [];
}
