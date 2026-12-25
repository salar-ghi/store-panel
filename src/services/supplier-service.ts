
import apiClient from '@/lib/api-client';
import { Supplier, CreateSupplierRequest, UpdateSupplierRequest } from '@/types/supplier';

function extractSupplierArray(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const nested = obj.items ?? obj.data ?? obj.result ?? obj.value ?? obj.suppliers;
    if (Array.isArray(nested)) return nested as Record<string, unknown>[];
    if (nested && typeof nested === 'object') {
      const inner = nested as Record<string, unknown>;
      const list = inner.items ?? inner.data ?? inner.result ?? inner.value;
      if (Array.isArray(list)) return list as Record<string, unknown>[];
    }
  }
  return [];
}

function normalizeSupplier(raw: Record<string, unknown>): Supplier {
  const id = Number(raw.id ?? raw.Id ?? 0);
  const name = String(raw.name ?? raw.Name ?? raw.companyName ?? raw.CompanyName ?? '').trim();
  const isApprovedRaw = raw.isApproved ?? raw.IsApproved;
  return {
    ...(raw as unknown as Supplier),
    id,
    name: name || (id > 0 ? `تأمین‌کننده #${id}` : ''),
    contactInfo: String(raw.contactInfo ?? raw.ContactInfo ?? raw.phone ?? raw.Phone ?? ''),
    isApproved: typeof isApprovedRaw === 'boolean' ? isApprovedRaw : undefined,
  };
}

export class SupplierService {
  static async getAll(): Promise<Supplier[]> {
    const response = await apiClient.get<unknown>('/api/Supplier/suppliers');
    return extractSupplierArray(response.data).map(normalizeSupplier);
  }

  static async getById(id: number): Promise<Supplier> {
    const response = await apiClient.get<unknown>(`/api/Supplier/suppliers/${id}`);
    const payload = response.data as Record<string, unknown>;
    const unwrapped =
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      payload.data &&
      typeof payload.data === 'object' &&
      ('success' in payload || 'statusCode' in payload || 'message' in payload)
        ? (payload.data as Record<string, unknown>)
        : payload;
    return normalizeSupplier(unwrapped);
  }

  static async create(data: CreateSupplierRequest): Promise<Supplier> {
    const response = await apiClient.post<Supplier>('/api/Supplier/suppliers', data);
    return response.data;
  }

  static async update(id: number, data: UpdateSupplierRequest): Promise<Supplier> {
    const response = await apiClient.put<Supplier>(`/api/Supplier/suppliers/${id}`, data);
    return response.data;
  }

  static async delete(id: number): Promise<void> {
    await apiClient.delete(`/api/Supplier/suppliers/${id}`);
  }
  
  static async getByUserId(userId: string): Promise<Supplier | null> {
    try {
      const response = await apiClient.get<Supplier>(`/api/Supplier/suppliers/user/${userId}`);
      return response.data;
    } catch (error) {
      return null;
    }
  }
  
  static async approve(id: number): Promise<Supplier> {
    const response = await apiClient.put<Supplier>(`/api/Supplier/suppliers/${id}/approve`, {});
    return response.data;
  }
  
  static async toggleStatus(id: number, isApproved: boolean): Promise<Supplier> {
    const response = await apiClient.put<Supplier>(`/api/Supplier/suppliers/${id}/status`, { isApproved });
    return response.data;
  }
  
  static async getSupplierProducts(supplierId: number): Promise<any[]> {
    const response = await apiClient.get<any[]>(`/api/Supplier/suppliers/${supplierId}/products`);
    return response.data;
  }
}
