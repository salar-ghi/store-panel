import apiClient from '@/lib/api-client';
import {
  StorageSpace,
  StorageZone,
  Shelf,
  CreateStorageSpaceRequest,
  CreateStorageZoneRequest,
  CreateShelfRequest,
} from '@/types/storage';

const BASE = '/api/inventory';

function extractArray(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const nested = obj.items ?? obj.data ?? obj.result ?? obj.value;
    if (Array.isArray(nested)) return nested as Record<string, unknown>[];
    if (nested && typeof nested === 'object') {
      const inner = nested as Record<string, unknown>;
      const list = inner.items ?? inner.data ?? inner.result ?? inner.value;
      if (Array.isArray(list)) return list as Record<string, unknown>[];
    }
  }
  return [];
}

function normalizeSpace(raw: Record<string, unknown>): StorageSpace {
  return {
    ...(raw as unknown as StorageSpace),
    id: Number(raw.id ?? raw.Id ?? 0),
    name: String(raw.name ?? raw.Name ?? ''),
    type: String(raw.type ?? raw.Type ?? 'warehouse') as StorageSpace['type'],
    code:
      typeof (raw.code ?? raw.Code) === 'string' ? String(raw.code ?? raw.Code) : undefined,
    capacity: Number(raw.capacity ?? raw.Capacity ?? 0),
    used: Number(raw.used ?? raw.Used ?? 0),
    isActive: typeof (raw.isActive ?? raw.IsActive) === 'boolean'
      ? Boolean(raw.isActive ?? raw.IsActive)
      : true,
    createdAt: String(raw.createdAt ?? raw.CreatedAt ?? ''),
  };
}

function normalizeZone(raw: Record<string, unknown>): StorageZone {
  return {
    ...(raw as unknown as StorageZone),
    id: Number(raw.id ?? raw.Id ?? 0),
    spaceId: Number(raw.spaceId ?? raw.SpaceId ?? 0),
    name: String(raw.name ?? raw.Name ?? ''),
    code:
      typeof (raw.code ?? raw.Code) === 'string' ? String(raw.code ?? raw.Code) : undefined,
    description:
      typeof (raw.description ?? raw.Description) === 'string'
        ? String(raw.description ?? raw.Description)
        : undefined,
  };
}

function normalizeShelf(raw: Record<string, unknown>): Shelf {
  const zoneIdRaw = raw.zoneId ?? raw.ZoneId;
  return {
    ...(raw as unknown as Shelf),
    id: Number(raw.id ?? raw.Id ?? 0),
    spaceId: Number(raw.spaceId ?? raw.SpaceId ?? 0),
    zoneId: zoneIdRaw != null && Number(zoneIdRaw) > 0 ? Number(zoneIdRaw) : undefined,
    code: String(raw.code ?? raw.Code ?? ''),
    name:
      typeof (raw.name ?? raw.Name) === 'string' ? String(raw.name ?? raw.Name) : undefined,
    capacity: Number(raw.capacity ?? raw.Capacity ?? 0),
    used: Number(raw.used ?? raw.Used ?? 0),
    isActive: typeof (raw.isActive ?? raw.IsActive) === 'boolean'
      ? Boolean(raw.isActive ?? raw.IsActive)
      : true,
  };
}

export class StorageService {
  // ---- Spaces ----
  static async getSpaces(): Promise<StorageSpace[]> {
    const { data } = await apiClient.get<unknown>(`${BASE}/spaces`);
    return extractArray(data).map(normalizeSpace);
  }

  static async createSpace(data: CreateStorageSpaceRequest): Promise<StorageSpace> {
    const res = await apiClient.post<StorageSpace>(`${BASE}/spaces`, data);
    return res.data;
  }

  static async updateSpace(id: number, data: Partial<StorageSpace>): Promise<StorageSpace> {
    const res = await apiClient.put<StorageSpace>(`${BASE}/spaces/${id}`, data);
    return res.data;
  }

  static async deleteSpace(id: number): Promise<void> {
    await apiClient.delete(`${BASE}/spaces/${id}`);
  }

  // ---- Zones ----
  static async getZones(spaceId?: number): Promise<StorageZone[]> {
    const { data } = await apiClient.get<unknown>(`${BASE}/zones`, {
      params: spaceId ? { spaceId } : undefined,
    });
    return extractArray(data).map(normalizeZone);
  }

  static async createZone(data: CreateStorageZoneRequest): Promise<StorageZone> {
    const res = await apiClient.post<StorageZone>(`${BASE}/zones`, data);
    return res.data;
  }

  static async updateZone(id: number, data: Partial<StorageZone>): Promise<StorageZone> {
    const res = await apiClient.put<StorageZone>(`${BASE}/zones/${id}`, data);
    return res.data;
  }

  static async deleteZone(id: number): Promise<void> {
    await apiClient.delete(`${BASE}/zones/${id}`);
  }

  // ---- Shelves ----
  static async getShelves(filter?: { spaceId?: number; zoneId?: number }): Promise<Shelf[]> {
    const { data } = await apiClient.get<unknown>(`${BASE}/shelves`, {
      params: filter && (filter.spaceId || filter.zoneId) ? filter : undefined,
    });
    return extractArray(data).map(normalizeShelf);
  }

  static async createShelf(data: CreateShelfRequest): Promise<Shelf> {
    const res = await apiClient.post<Shelf>(`${BASE}/shelves`, data);
    return res.data;
  }

  static async updateShelf(id: number, data: Partial<Shelf>): Promise<Shelf> {
    const res = await apiClient.put<Shelf>(`${BASE}/shelves/${id}`, data);
    return res.data;
  }

  static async deleteShelf(id: number): Promise<void> {
    await apiClient.delete(`${BASE}/shelves/${id}`);
  }
}
