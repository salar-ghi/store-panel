import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import BehaviorService, { RawActivityExplorerQuery } from '@/services/behavior-service';
import {
  ApiActivityAnalyticsDashboardDto,
  BehaviorDeviceFilter,
  BehaviorRange,
  CreateBehaviorGoalRequest,
  MerchandisingFocusMode,
  UserBehaviorSegmentFilter,
} from '@/types/behavior';

/**
 * Shared TanStack Query defaults for behavior tracking & analytics:
 * - 5 minute staleTime (matches RetailEcommerce IMemoryCache TTL, zero redundant hits on tab switches)
 * - refetchOnWindowFocus: false (strict query discipline)
 */
export const BEHAVIOR_QUERY_OPTIONS = {
  staleTime: 5 * 60 * 1000,
  refetchOnWindowFocus: false,
  retry: false,
} as const;

/**
 * Single unified CQRS read against GET /api/Activity/analytics/dashboard.
 * Shared across all 6 extractions so switching tabs costs 0 extra rollup queries.
 */
export function useActivityAnalyticsDashboard(range: BehaviorRange, enabled = true) {
  return useQuery({
    queryKey: ['behavior', 'dashboard', range],
    queryFn: () => BehaviorService.getAnalyticsDashboard(range, 100),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useActivityIngestionStats(enabled = true) {
  return useQuery({
    queryKey: ['behavior', 'ingestion-stats'],
    queryFn: () => BehaviorService.getIngestionStats(),
    enabled,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useRunActivityRollup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dateUtcIso?: string) => BehaviorService.runDailyRollup(dateUtcIso),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['behavior'] });
    },
  });
}

export function useRawActivityExplorer(
  query: RawActivityExplorerQuery,
  enabled = true,
) {
  return useQuery({
    queryKey: ['behavior', 'raw-explorer', query],
    queryFn: () => BehaviorService.getRawActivities(query),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useBehaviorUsersSummary(params: {
  range: BehaviorRange;
  deviceType?: BehaviorDeviceFilter;
  page: number;
  pageSize?: number;
  search?: string;
  segment?: UserBehaviorSegmentFilter;
  sortBy?: string;
  enabled?: boolean;
}) {
  const { enabled = true, ...query } = params;
  return useQuery({
    queryKey: ['behavior', 'users', query],
    queryFn: () => BehaviorService.getUsersSummary(query),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useUserProfileBehavior(userId: string, range: BehaviorRange, enabled = true) {
  return useQuery({
    queryKey: ['behavior', 'user-summary', userId, range],
    queryFn: () => BehaviorService.getUserProfileBehavior(userId, range),
    enabled: !!userId && enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useUserActivityTimeline(params: {
  userId: string;
  range: BehaviorRange;
  page: number;
  pageSize?: number;
  eventType?: string;
  enabled?: boolean;
}) {
  const { enabled = true, userId, ...query } = params;
  return useQuery({
    queryKey: ['behavior', 'user-events', userId, query],
    queryFn: () => BehaviorService.getUserActivity(userId, query),
    placeholderData: keepPreviousData,
    enabled: !!userId && enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useBehaviorFunnel(
  range: BehaviorRange,
  deviceType: BehaviorDeviceFilter,
  enabled = true,
  cachedDashboard?: ApiActivityAnalyticsDashboardDto,
) {
  return useQuery({
    queryKey: ['behavior', 'funnel', range, deviceType, cachedDashboard?.generatedAtUtc ?? ''],
    queryFn: () => BehaviorService.getFunnel({ range, deviceType }, cachedDashboard),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useMerchandisingMatrix(params: {
  range: BehaviorRange;
  mode: MerchandisingFocusMode;
  page: number;
  pageSize?: number;
  search?: string;
  enabled?: boolean;
}) {
  const { enabled = true, ...query } = params;
  return useQuery({
    queryKey: ['behavior', 'merchandising', query],
    queryFn: () => BehaviorService.getMerchandising(query),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useCatalogGaps(params: {
  range: BehaviorRange;
  page: number;
  pageSize?: number;
  enabled?: boolean;
  cachedDashboard?: ApiActivityAnalyticsDashboardDto;
}) {
  const { enabled = true, cachedDashboard, ...query } = params;
  return useQuery({
    queryKey: ['behavior', 'catalog-gaps', query, cachedDashboard?.generatedAtUtc ?? ''],
    queryFn: () => BehaviorService.getCatalogGaps(query, cachedDashboard),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useBannerCampaignRoas(params: {
  range: BehaviorRange;
  deviceType: BehaviorDeviceFilter;
  page: number;
  pageSize?: number;
  enabled?: boolean;
  cachedDashboard?: ApiActivityAnalyticsDashboardDto;
}) {
  const { enabled = true, cachedDashboard, ...query } = params;
  return useQuery({
    queryKey: ['behavior', 'banner-roas', query, cachedDashboard?.generatedAtUtc ?? ''],
    queryFn: () => BehaviorService.getBannerRoas(query, cachedDashboard),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function usePricingPromoEffectiveness(params: {
  range: BehaviorRange;
  page: number;
  pageSize?: number;
  enabled?: boolean;
}) {
  const { enabled = true, ...query } = params;
  return useQuery({
    queryKey: ['behavior', 'pricing-promo', query],
    queryFn: () => BehaviorService.getPricingPromo(query),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useWebVitalsMonitor(
  range: BehaviorRange,
  deviceType: BehaviorDeviceFilter,
  enabled = true,
  cachedDashboard?: ApiActivityAnalyticsDashboardDto,
) {
  return useQuery({
    queryKey: ['behavior', 'web-vitals', range, deviceType, cachedDashboard?.generatedAtUtc ?? ''],
    queryFn: () => BehaviorService.getWebVitals({ range, deviceType }, cachedDashboard),
    placeholderData: keepPreviousData,
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useBehaviorGoals(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ['behavior', 'goals', userId ?? 'global'],
    queryFn: () => BehaviorService.getGoals(userId),
    enabled,
    ...BEHAVIOR_QUERY_OPTIONS,
  });
}

export function useBehaviorGoalMutations(userId?: string) {
  const queryClient = useQueryClient();
  const key = ['behavior', 'goals', userId ?? 'global'];

  const createGoal = useMutation({
    mutationFn: (payload: CreateBehaviorGoalRequest) => BehaviorService.createGoal(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const deleteGoal = useMutation({
    mutationFn: (id: string) => BehaviorService.deleteGoal(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key });
    },
  });

  return { createGoal, deleteGoal };
}
