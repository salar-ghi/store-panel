import apiClient from '@/lib/api-client';
import { ImageEntityType, getUploadErrorMessage, uploadImage } from '@/lib/image-upload';
import { extractMissingPermission, parseApiError } from '@/lib/notify-error';
import {
  buildProductAttributeValueForSpec,
  canonicalizeImageUrl,
  generateAttributeCode,
  normalizeComparisonKey,
  normalizePersianText,
  parseDigikalaV2Payload,
  parseExternalProductUrl,
  parseGenericHtmlOrJsonLd,
} from '@/lib/product-import-parser';
import { formatWarrantyLabel, parseWarrantyInfo } from '@/lib/warranty';
import { AttributeService } from '@/services/attribute-service';
import { BrandService } from '@/services/brand-service';
import { CategoryService } from '@/services/category-service';
import { SupplierService } from '@/services/supplier-service';
import { TagService } from '@/services/tag-service';
import {
  AttributeDefinition,
  ProductAttributeValue,
  ResolvedCategoryAttribute,
} from '@/types/attribute';
import { Brand } from '@/types/brand';
import { Category } from '@/types/category';
import {
  CreateProductRequest,
  ProductAttribute,
  ProductContentBlock,
} from '@/types/product';
import {
  BrandResolutionPlan,
  CategoryResolutionPlan,
  CrawledBrandInfo,
  CrawledBreadcrumbNode,
  CrawledProductPayload,
  CrawledSpecAttribute,
  ImageRehostResult,
  ImportBackendErrorDetails,
  OperatorImportAnswers,
  PlannedCategoryAttributeItem,
  ProvisionedProductImportResult,
} from '@/types/product-import';

export class ImportNetworkFallbackError extends Error {
  public readonly directApiUrl?: string;
  public readonly sourceUrl: string;
  public readonly statusCode?: number;
  public readonly backendMessage?: string;
  public readonly backendDetails?: string;
  public readonly attemptedStrategies?: string[];
  public readonly errorCode?: string;
  public readonly kind?: ImportBackendErrorDetails['kind'];

  constructor(
    message: string,
    sourceUrl: string,
    directApiUrl?: string,
    backendError?: ImportBackendErrorDetails,
  ) {
    super(message);
    this.name = 'ImportNetworkFallbackError';
    this.sourceUrl = sourceUrl;
    this.directApiUrl = directApiUrl;
    this.statusCode = backendError?.status;
    this.backendMessage = backendError?.message;
    this.backendDetails = backendError?.details;
    this.attemptedStrategies = backendError?.attemptedStrategies;
    this.errorCode = backendError?.errorCode;
    this.kind = backendError?.kind;
  }
}

function asObj(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function extractBackendImportError(err: unknown): ImportBackendErrorDetails {
  const axiosErr = err as {
    response?: { status?: number; data?: unknown };
    message?: string;
  };
  const status = axiosErr?.response?.status;
  const rawData = axiosErr?.response?.data;

  let parsedData: unknown = rawData;
  if (typeof rawData === 'string' && rawData.trim().startsWith('{')) {
    try {
      parsedData = JSON.parse(rawData);
    } catch {
      // keep raw string
    }
  }

  const top = asObj(parsedData);
  const nested = asObj(top?.data);

  const pickStr = (...vals: unknown[]): string | undefined => {
    for (const v of vals) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return undefined;
  };

  const pickStrategies = (...vals: unknown[]): string[] | undefined => {
    for (const v of vals) {
      if (Array.isArray(v)) {
        const items = v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        if (items.length > 0) return items;
      }
    }
    return undefined;
  };

  const message =
    pickStr(
      top?.message,
      nested?.message,
      top?.title,
      nested?.title,
      top?.error,
      nested?.error,
      typeof parsedData === 'string' ? parsedData : undefined,
      axiosErr?.message,
    ) || undefined;

  const details = pickStr(top?.details, nested?.details, top?.detail, nested?.detail);
  const attemptedStrategies = pickStrategies(
    top?.attemptedStrategies,
    nested?.attemptedStrategies,
  );
  const errorCode = pickStr(top?.errorCode, nested?.errorCode);

  return {
    status: typeof status === 'number' ? status : typeof top?.statusCode === 'number' ? top.statusCode : undefined,
    message,
    details,
    attemptedStrategies,
    errorCode,
  };
}

function formatBackendDiagnosticMessage(
  info: ImportBackendErrorDetails,
  isDigikala: boolean,
): string {
  const status = info.status;
  let headline: string;
  if (status === 502) {
    headline =
      'سرور نتوانست اطلاعات محصول را از سایت مبدا دریافت کند (خطای ۵۰۲ — احتمال مسدودسازی IP سرور توسط دیجی‌کالا / Cloudflare).';
  } else if (status === 503 || status === 504) {
    headline = `سرویس مبدا موقتاً در دسترس نیست یا زمان انتظار پاسخ سرور به پایان رسید (خطای ${status}).`;
  } else if (status === 500) {
    headline = 'خطای داخلی سرور هنگام پردازش و خزش لینک محصول رخ داد (خطای ۵۰۰).';
  } else if (status === 429) {
    headline = 'تعداد درخواست‌های واکشی در سرور موقتاً به سقف مجاز رسیده است (خطای ۴۲۹).';
  } else {
    headline = 'واکشی خودکار از سمت سرور با خطا مواجه شد.';
  }

  const parts: string[] = [headline];
  if (info.message && info.message !== headline) {
    parts.push(`پیام سرور: ${info.message}`);
  }
  if (info.details) {
    parts.push(`جزئیات: ${info.details}`);
  }
  if (info.attemptedStrategies && info.attemptedStrategies.length > 0) {
    parts.push(`روش‌های بررسی‌شده: ${info.attemptedStrategies.join('، ')}`);
  }
  parts.push(
    isDigikala
      ? 'می‌توانید با دکمه «باز کردن JSON دیجی‌کالا در تب جدید» داده را از مرورگر خود کپی و با یک کلیک پردازش کنید.'
      : 'می‌توانید سورس صفحه (Ctrl+U) یا JSON محصول را در بخش ورود دستی جای‌گذاری کنید.',
  );

  return parts.join(' ');
}

function unwrapDto<T>(raw: unknown): T {
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    if (rec.data && typeof rec.data === 'object') {
      return rec.data as T;
    }
  }
  return raw as T;
}

function isDevEnvironment(): boolean {
  return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
}

function rewriteCdnUrlForDevProxy(remoteUrl: string): string {
  if (!isDevEnvironment()) return remoteUrl;
  try {
    const parsed = new URL(remoteUrl);
    if (parsed.hostname === 'dkstatics-public.digikala.com') {
      return `/__dev-scraper/digikala-cdn${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // ignore malformed URLs
  }
  return remoteUrl;
}

export class ProductImportService {
  /**
   * Crawls an external product URL using a 3-tier resilient transport:
   *  1. Backend `POST /api/product/import-from-url` (production SSRF-safe scraper/proxy)
   *  2. Vite Dev Proxy (`/__dev-scraper/...`) in local development
   *  3. Direct browser CORS fetch when permitted by the upstream API
   */
  static async crawlFromUrl(rawUrl: string): Promise<CrawledProductPayload> {
    const source = parseExternalProductUrl(rawUrl);

    // Tier 1: Backend scraper endpoint
    let tier1UnavailableReason = '';
    const directDigikalaApiUrl =
      source.platform === 'digikala' && source.externalProductId
        ? `https://api.digikala.com/v2/product/${source.externalProductId}/`
        : undefined;

    try {
      const response = await apiClient.post<unknown>(
        '/api/product/import-from-url',
        {
          url: source.normalizedUrl,
          platform: source.platform,
          externalProductId: source.externalProductId,
          externalVariantId: source.externalVariantId,
        },
        { _skipAuthLogout: true },
      );

      const rawRespObj = asObj(response.data);
      if (rawRespObj && rawRespObj.success === false) {
        const structuredErr = extractBackendImportError({ response: { status: typeof rawRespObj.statusCode === 'number' ? rawRespObj.statusCode : 502, data: rawRespObj } });
        if (structuredErr.status === 403) {
          throw new Error(
            structuredErr.message || 'شما مجوز لازم برای ثبت هوشمند محصول از لینک را ندارید.',
          );
        }
        throw new ImportNetworkFallbackError(
          formatBackendDiagnosticMessage(structuredErr, source.platform === 'digikala'),
          source.normalizedUrl,
          directDigikalaApiUrl,
          {
            ...structuredErr,
            kind:
              structuredErr.status === 502 || structuredErr.status === 503 || structuredErr.status === 504
                ? 'upstream_blocked'
                : 'backend_error',
          },
        );
      }

      const unwrapped = unwrapDto<Record<string, unknown>>(response.data);
      if (unwrapped && typeof unwrapped === 'object') {
        // Case 1A: Backend returned already-normalized CrawledProductPayload
        if (typeof unwrapped.titleFa === 'string' && Array.isArray(unwrapped.specifications)) {
          return {
            ...(unwrapped as unknown as CrawledProductPayload),
            source,
            fetchedVia: 'backend',
          };
        }
        // Case 1B: Backend returned upstream Digikala v2 envelope or { rawPayload }
        if (unwrapped.rawPayload) {
          if (typeof unwrapped.rawPayload === 'string') {
            return parseGenericHtmlOrJsonLd(unwrapped.rawPayload, source, 'backend');
          }
          return parseDigikalaV2Payload(unwrapped.rawPayload, source, 'backend');
        }
        const dataField = unwrapped.data as Record<string, unknown> | undefined;
        if (unwrapped.product || dataField?.product || unwrapped.props) {
          return parseDigikalaV2Payload(unwrapped, source, 'backend');
        }
      }
    } catch (err: unknown) {
      if (err instanceof ImportNetworkFallbackError) {
        throw err;
      }

      const backendErr = extractBackendImportError(err);
      const status = backendErr.status;

      if (status === 403) {
        const missingPerm = extractMissingPermission(backendErr.message);
        if (missingPerm) {
          const parsedPermErr = parseApiError(
            err,
            'شما مجوز لازم برای ثبت هوشمند محصول از لینک را ندارید.',
          );
          const msg = backendErr.details
            ? `${parsedPermErr.userMessage} (${backendErr.details})`
            : parsedPermErr.userMessage;
          throw new Error(msg);
        }
        const baseMsg =
          backendErr.message || 'شما مجوز لازم برای ثبت هوشمند محصول از لینک را ندارید.';
        throw new Error(backendErr.details ? `${baseMsg} (${backendErr.details})` : baseMsg);
      }

      if (status === 401) {
        throw new Error(
          backendErr.message || 'احراز هویت انجام نشد یا نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.',
        );
      }

      if (status === 400 || status === 422) {
        const baseMsg = backendErr.message || 'لینک ارسالی توسط سرور معتبر شناخته نشد.';
        throw new Error(backendErr.details ? `${baseMsg} (${backendErr.details})` : baseMsg);
      }

      if (
        status === 502 ||
        status === 503 ||
        status === 504 ||
        status === 500 ||
        status === 429
      ) {
        const kind: ImportBackendErrorDetails['kind'] =
          status === 502 || status === 503 || status === 504
            ? 'upstream_blocked'
            : 'backend_error';
        throw new ImportNetworkFallbackError(
          formatBackendDiagnosticMessage(backendErr, source.platform === 'digikala'),
          source.normalizedUrl,
          directDigikalaApiUrl,
          { ...backendErr, kind },
        );
      }

      // Only 404 / 405 / 501 (unimplemented route) or network error (!status) fall through to Tier 2
      tier1UnavailableReason = status
        ? `پاسخ HTTP ${status} از اندپوینت بک‌اند`
        : backendErr.message || 'عدم دسترسی به سرور بک‌اند';
    }

    // Tier 2A: Vite Dev Server proxy for Digikala v2 API
    if (source.platform === 'digikala' && source.externalProductId) {
      const digikalaApiPath = `/v2/product/${source.externalProductId}/`;

      if (isDevEnvironment()) {
        try {
          const proxyResp = await fetch(`/__dev-scraper/digikala-api${digikalaApiPath}`, {
            headers: { Accept: 'application/json' },
          });
          if (proxyResp.ok) {
            const json = await proxyResp.json();
            return parseDigikalaV2Payload(json, source, 'dev-proxy');
          }
        } catch {
          // Fall through to direct CORS attempt
        }
      }

      // Tier 2B: Direct CORS fetch to Digikala public API v2
      try {
        const directResp = await fetch(directDigikalaApiUrl!, {
          headers: { Accept: 'application/json' },
        });
        if (directResp.ok) {
          const json = await directResp.json();
          return parseDigikalaV2Payload(json, source, 'direct-cors');
        }
      } catch {
        // Blocked by CORS or network
      }

      const fallbackDetail = tier1UnavailableReason
        ? `(${tier1UnavailableReason}) `
        : '';
      throw new ImportNetworkFallbackError(
        `واکشی مستقیم از مرورگر به دلیل محدودیت CORS مسدود شد و اندپوینت خزش بک‌اند در دسترس نبود ${fallbackDetail}. می‌توانید با دکمه‌های بخش ورود دستی زیر، داده JSON دیجی‌کالا را در تب جدید باز کرده و با یک کلیک پردازش کنید.`,
        source.normalizedUrl,
        directDigikalaApiUrl,
        {
          kind: 'cors_blocked',
          details: tier1UnavailableReason || undefined,
        },
      );
    }

    // Tier 2C: Generic platform direct fetch
    try {
      const resp = await fetch(source.normalizedUrl, {
        headers: { Accept: 'text/html,application/json' },
      });
      if (resp.ok) {
        const text = await resp.text();
        return parseGenericHtmlOrJsonLd(text, source, 'direct-cors');
      }
    } catch {
      // Blocked by CORS
    }

    throw new ImportNetworkFallbackError(
      `واکشی مستقیم این دامنه از مرورگر به دلیل سیاست امنیتی CORS مسدود شد${tier1UnavailableReason ? ` (${tier1UnavailableReason})` : ''}. می‌توانید سورس صفحه (Ctrl+U) یا JSON محصول را در کادر ورود دستی قرار دهید.`,
      source.normalizedUrl,
      undefined,
      {
        kind: 'cors_blocked',
        details: tier1UnavailableReason || undefined,
      },
    );
  }

  /**
   * Tier 3 offline/CORS-proof parser: accepts pasted Digikala API JSON, JSON-LD, or HTML page source.
   */
  static parseManualInput(rawContent: string, rawUrl?: string): CrawledProductPayload {
    const fallbackUrl =
      rawUrl && rawUrl.trim() ? rawUrl.trim() : 'https://www.digikala.com/product/dkp-0/';
    let source;
    try {
      source = parseExternalProductUrl(fallbackUrl);
    } catch {
      source = {
        rawUrl: fallbackUrl,
        normalizedUrl: fallbackUrl,
        platform: 'generic' as const,
        platformLabel: 'ورود دستی داده ساختاریافته',
      };
    }
    return parseGenericHtmlOrJsonLd(rawContent, source, 'manual-paste');
  }

  /**
   * Matches crawled breadcrumbs against existing `Category[]` from leaf to root
   * and computes the exact missing chain that must be created if not found.
   */
  static resolveCategoryPlan(
    breadcrumbs: CrawledBreadcrumbNode[],
    existingCategories: Category[],
  ): CategoryResolutionPlan {
    const cleanCrumbs = breadcrumbs
      .map((b) => normalizePersianText(b.title))
      .filter(Boolean);

    if (cleanCrumbs.length === 0) {
      return {
        matchedCategory: null,
        missingChain: ['محصولات عمومی'],
        breadcrumbPreview: 'محصولات عمومی',
      };
    }

    const breadcrumbPreview = cleanCrumbs.join(' › ');
    const byNormName = new Map<string, Category>();
    for (const cat of existingCategories) {
      const k = normalizeComparisonKey(cat.name);
      if (k && !byNormName.has(k)) {
        byNormName.set(k, cat);
      }
    }

    // Check from deepest leaf upward
    for (let i = cleanCrumbs.length - 1; i >= 0; i--) {
      const hit = byNormName.get(normalizeComparisonKey(cleanCrumbs[i]));
      if (hit) {
        if (i === cleanCrumbs.length - 1) {
          return {
            matchedCategory: hit,
            missingChain: [],
            breadcrumbPreview,
          };
        }
        return {
          matchedCategory: null,
          attachUnderCategoryId: hit.id,
          missingChain: cleanCrumbs.slice(i + 1),
          breadcrumbPreview,
        };
      }
    }

    return {
      matchedCategory: null,
      missingChain: cleanCrumbs,
      breadcrumbPreview,
    };
  }

  /**
   * Matches crawled brand (Persian & English titles) against existing `Brand[]`.
   */
  static resolveBrandPlan(
    crawledBrand: CrawledBrandInfo | null,
    existingBrands: Brand[],
  ): BrandResolutionPlan {
    if (!crawledBrand || (!crawledBrand.nameFa && !crawledBrand.nameEn)) {
      const fallbackName = 'متفرقه';
      const hit =
        existingBrands.find(
          (b) =>
            normalizeComparisonKey(b.name) === normalizeComparisonKey(fallbackName) ||
            normalizeComparisonKey(b.name) === 'عمومی',
        ) || null;
      return {
        matchedBrand: hit,
        suggestedName: fallbackName,
        suggestedDescription: 'برند عمومی و محصولات متفرقه ثبت‌شده در کاتالوگ فروشگاه',
      };
    }

    const faKey = normalizeComparisonKey(crawledBrand.nameFa);
    const enKey = normalizeComparisonKey(crawledBrand.nameEn);

    const matchedBrand =
      existingBrands.find((b) => {
        const bKey = normalizeComparisonKey(b.name);
        if (!bKey) return false;
        if (faKey && bKey === faKey) return true;
        if (enKey && bKey === enKey) return true;
        if (faKey && enKey && (bKey === `${faKey}${enKey}` || bKey === `${enKey}${faKey}`)) {
          return true;
        }
        return false;
      }) || null;

    const suggestedName = crawledBrand.nameFa || crawledBrand.nameEn || 'متفرقه';
    const baseDesc =
      crawledBrand.description && crawledBrand.description.length >= 12
        ? crawledBrand.description
        : `محصولات اصلی و رسمی برند ${suggestedName}${crawledBrand.nameEn ? ` (${crawledBrand.nameEn})` : ''} در فروشگاه`;

    return {
      matchedBrand,
      suggestedName,
      suggestedDescription: baseDesc,
      logoUrl: crawledBrand.logoUrl,
    };
  }

  /**
   * Plans how each crawled technical specification maps to the category's EAV schema:
   *  - `already_bound`: attribute is already assigned to `categoryId` (or inherited)
   *  - `bind_existing_global`: attribute exists in global dictionary, needs `assignCategoryAttribute`
   *  - `create_and_bind`: needs `AttributeService.create` + `AttributeService.assignCategoryAttribute`
   */
  static planCategoryAttributes(
    specs: CrawledSpecAttribute[],
    globalDefinitions: AttributeDefinition[],
    resolvedCategoryAttributes: ResolvedCategoryAttribute[],
  ): PlannedCategoryAttributeItem[] {
    const catByKey = new Map<string, ResolvedCategoryAttribute>();
    const catByCode = new Map<string, ResolvedCategoryAttribute>();
    for (const ca of resolvedCategoryAttributes) {
      const k = normalizeComparisonKey(ca.attributeDefinition.name);
      if (k) catByKey.set(k, ca);
      if (ca.attributeDefinition.code) {
        catByCode.set(ca.attributeDefinition.code.toLowerCase(), ca);
      }
    }

    const globalByKey = new Map<string, AttributeDefinition>();
    const globalByCode = new Map<string, AttributeDefinition>();
    const usedCodes = new Set<string>();
    for (const gd of globalDefinitions) {
      const k = normalizeComparisonKey(gd.name);
      if (k) globalByKey.set(k, gd);
      if (gd.code) {
        const lower = gd.code.toLowerCase();
        globalByCode.set(lower, gd);
        usedCodes.add(lower);
      }
    }

    const checkNeedsOptionAppend = (def: AttributeDefinition, joinedValue: string): boolean => {
      if (def.dataType !== 'Select' && def.dataType !== 'MultiSelect') return false;
      const targetNorm = normalizeComparisonKey(joinedValue);
      if (!targetNorm) return false;
      const exists = (def.options ?? []).some(
        (o) =>
          normalizeComparisonKey(o.value) === targetNorm ||
          normalizeComparisonKey(o.label) === targetNorm,
      );
      return !exists;
    };

    return specs.map((spec) => {
      const specKey = normalizeComparisonKey(spec.normalizedKey);
      const existingCatAttr =
        catByKey.get(specKey) || catByCode.get(spec.suggestedCode.toLowerCase());

      if (existingCatAttr) {
        const def = existingCatAttr.attributeDefinition;
        return {
          spec,
          selected: !spec.isDimensionOrWeight,
          action: 'already_bound',
          dataType: def.dataType,
          unit: def.unit || spec.inferredUnit,
          code: def.code,
          name: def.name,
          isRequired: Boolean(existingCatAttr.isRequired ?? def.isRequired),
          isFilterable: Boolean(existingCatAttr.isFilterable ?? def.isFilterable),
          existingGlobalDef: def,
          existingCategoryAttr: existingCatAttr,
          needsOptionAppend: checkNeedsOptionAppend(def, spec.joinedValue),
        };
      }

      const existingGlobal =
        globalByKey.get(specKey) || globalByCode.get(spec.suggestedCode.toLowerCase());

      if (existingGlobal) {
        return {
          spec,
          selected: !spec.isDimensionOrWeight,
          action: 'bind_existing_global',
          dataType: existingGlobal.dataType,
          unit: existingGlobal.unit || spec.inferredUnit,
          code: existingGlobal.code,
          name: existingGlobal.name,
          isRequired: false,
          isFilterable: spec.isKeySpec,
          existingGlobalDef: existingGlobal,
          needsOptionAppend: checkNeedsOptionAppend(existingGlobal, spec.joinedValue),
        };
      }

      const safeCode = generateAttributeCode(spec.normalizedKey, usedCodes);
      return {
        spec,
        selected: !spec.isDimensionOrWeight,
        action: 'create_and_bind',
        dataType: spec.inferredDataType,
        unit: spec.inferredUnit,
        code: safeCode,
        name: spec.normalizedKey,
        isRequired: false,
        isFilterable: spec.isKeySpec,
      };
    });
  }

  /**
   * Downloads a remote image, converts to WebP, and uploads it to our Media storage.
   * Tries backend `POST /api/media/upload-from-url`, falls back to client-side Canvas WebP
   * (via Vite dev proxy or CORS fetch), and returns `{ url, rehosted, status, error }`.
   */
  static async ingestRemoteImage(
    remoteUrl: string,
    entityType: ImageEntityType,
    indexHint = 1,
  ): Promise<ImageRehostResult> {
    const trimmed = remoteUrl.trim();
    if (!trimmed) {
      return { sourceUrl: '', url: '', rehosted: false, status: 'failed', error: 'آدرس تصویر خالی است.' };
    }

    // Already hosted locally / relative path / data URI
    if (!/^https?:\/\//i.test(trimmed)) {
      return { sourceUrl: trimmed, url: trimmed, rehosted: true, status: 'rehosted' };
    }

    const folderMap: Record<ImageEntityType, string> = {
      product: 'products',
      brand: 'brands',
      category: 'categories',
      banner: 'banners',
      'banner-desktop': 'banners',
      'banner-mobile': 'banners',
    };
    const normalizedEntity =
      entityType === 'banner-desktop' || entityType === 'banner-mobile' ? 'banner' : entityType;
    const folder = folderMap[entityType];

    let serverError = '';

    // 1. Try server-side remote image ingestion endpoint
    try {
      const resp = await apiClient.post<unknown>(
        '/api/media/upload-from-url',
        {
          imageUrl: trimmed,
          entityType: normalizedEntity,
          folder,
        },
        { _skipAuthLogout: true },
      );
      const dto = unwrapDto<{ url?: string; Url?: string; thumbUrl?: string; ThumbUrl?: string }>(
        resp.data,
      );
      const uploadedPath = dto?.url || dto?.Url;
      if (uploadedPath && typeof uploadedPath === 'string') {
        return {
          sourceUrl: trimmed,
          url: uploadedPath.trim(),
          thumbUrl: dto?.thumbUrl || dto?.ThumbUrl,
          rehosted: true,
          status: 'rehosted',
        };
      }
      serverError = 'پاسخ نامعتبر از اندپوینت انتقال تصویر سرور دریافت شد.';
    } catch (err: unknown) {
      const backendErr = extractBackendImportError(err);
      serverError = backendErr.message || getUploadErrorMessage(err, 'خطا در انتقال تصویر از سرور');
    }

    // 2. Fetch binary via Vite dev proxy (for dkstatics) or CORS fetch, compress to WebP & upload
    let clientError = '';
    try {
      const fetchUrl = rewriteCdnUrlForDevProxy(trimmed);
      const imgResp = await fetch(fetchUrl, { mode: 'cors' });
      if (imgResp.ok) {
        const blob = await imgResp.blob();
        if (blob.size > 0) {
          const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
          const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
          const file = new File([blob], `imported-${entityType}-${indexHint}.${ext}`, { type: mime });
          const storedUrl = await uploadImage(file, entityType);
          return {
            sourceUrl: trimmed,
            url: storedUrl,
            rehosted: true,
            status: 'rehosted',
          };
        }
        clientError = 'فایل تصویر خالی بود.';
      } else {
        clientError = `خطای HTTP ${imgResp.status} در دریافت مستقیم تصویر`;
      }
    } catch (err: unknown) {
      clientError = err instanceof Error ? err.message : 'محدودیت CORS در دریافت مستقیم تصویر';
    }

    return {
      sourceUrl: trimmed,
      url: trimmed,
      rehosted: false,
      status: 'failed',
      error: serverError || clientError || 'خطا در دانلود و ذخیره تصویر روی سرور',
    };
  }

  /**
   * Re-hosts multiple remote images using `POST /api/media/upload-batch-from-urls`,
   * falling back to `ingestRemoteImage` (`/api/media/upload-from-url` per image) for any
   * missing/failed items or when the batch endpoint is unavailable.
   */
  static async ingestRemoteImagesBatch(
    urls: string[],
    entityType: ImageEntityType = 'product',
    options?: {
      onItemResolved?: (result: ImageRehostResult, completedCount: number, totalCount: number) => void;
    },
  ): Promise<{
    results: ImageRehostResult[];
    byUrl: Record<string, ImageRehostResult>;
  }> {
    const folderMap: Record<ImageEntityType, string> = {
      product: 'products',
      brand: 'brands',
      category: 'categories',
      banner: 'banners',
      'banner-desktop': 'banners',
      'banner-mobile': 'banners',
    };
    const normalizedEntity =
      entityType === 'banner-desktop' || entityType === 'banner-mobile' ? 'banner' : entityType;
    const folder = folderMap[entityType];

    const uniqueUrls: string[] = [];
    const seenInput = new Set<string>();
    for (const raw of urls) {
      const trimmed = (raw || '').trim();
      if (!trimmed || seenInput.has(trimmed)) continue;
      seenInput.add(trimmed);
      uniqueUrls.push(trimmed);
    }

    const byUrl: Record<string, ImageRehostResult> = {};
    if (uniqueUrls.length === 0) {
      return { results: [], byUrl };
    }

    const remoteUrls: string[] = [];
    for (const u of uniqueUrls) {
      if (!/^https?:\/\//i.test(u)) {
        const localRes: ImageRehostResult = {
          sourceUrl: u,
          url: u,
          rehosted: true,
          status: 'rehosted',
        };
        byUrl[u] = localRes;
        options?.onItemResolved?.(localRes, Object.keys(byUrl).length, uniqueUrls.length);
      } else {
        remoteUrls.push(u);
      }
    }

    if (remoteUrls.length > 0) {
      // 1. Try batch ingestion endpoint first
      try {
        const resp = await apiClient.post<unknown>(
          '/api/media/upload-batch-from-urls',
          {
            imageUrls: remoteUrls,
            entityType: normalizedEntity,
            folder,
            items: remoteUrls.map((imageUrl) => ({
              imageUrl,
              entityType: normalizedEntity,
              folder,
            })),
          },
          { _skipAuthLogout: true },
        );

        const rawData = resp.data;
        const unwrapped = unwrapDto<unknown>(rawData);
        const unwrappedObj = asObj(unwrapped);
        const batchList = Array.isArray(unwrapped)
          ? unwrapped
          : Array.isArray(unwrappedObj?.results)
            ? unwrappedObj.results
            : Array.isArray(unwrappedObj?.items)
              ? unwrappedObj.items
              : Array.isArray(unwrappedObj?.uploaded)
                ? unwrappedObj.uploaded
                : [];

        const canonToInput = new Map<string, string>();
        for (const u of remoteUrls) {
          canonToInput.set(canonicalizeImageUrl(u).cleanUrl, u);
        }

        batchList.forEach((rawItem, idx) => {
          const item = asObj(rawItem);
          if (!item) return;
          const srcRaw =
            (typeof item.sourceUrl === 'string' && item.sourceUrl) ||
            (typeof item.imageUrl === 'string' && item.imageUrl) ||
            (typeof item.originalUrl === 'string' && item.originalUrl) ||
            (typeof item.inputUrl === 'string' && item.inputUrl) ||
            remoteUrls[idx] ||
            '';
          const matchedSource =
            remoteUrls.find((u) => u === srcRaw) ||
            canonToInput.get(canonicalizeImageUrl(srcRaw).cleanUrl);
          if (!matchedSource) return;

          const uploadedUrl =
            (typeof item.url === 'string' && item.url.trim()) ||
            (typeof item.Url === 'string' && item.Url.trim()) ||
            (typeof item.storedUrl === 'string' && item.storedUrl.trim()) ||
            (typeof item.path === 'string' && item.path.trim()) ||
            '';
          const thumbUrl =
            (typeof item.thumbUrl === 'string' && item.thumbUrl.trim()) ||
            (typeof item.ThumbUrl === 'string' && item.ThumbUrl.trim()) ||
            undefined;
          const itemOk = item.success !== false && item.ok !== false && !item.error && Boolean(uploadedUrl);

          if (itemOk) {
            const res: ImageRehostResult = {
              sourceUrl: matchedSource,
              url: uploadedUrl,
              thumbUrl,
              rehosted: true,
              status: 'rehosted',
            };
            byUrl[matchedSource] = res;
            options?.onItemResolved?.(res, Object.keys(byUrl).length, uniqueUrls.length);
          }
        });
      } catch {
        // Batch endpoint unavailable or failed; fall back to per-image upload-from-url below
      }

      // 2. Fallback per image via /api/media/upload-from-url (+ client WebP fallback) for any unresolved URLs
      const remaining = remoteUrls.filter((u) => !byUrl[u]);
      const CONCURRENCY = 3;
      for (let i = 0; i < remaining.length; i += CONCURRENCY) {
        const chunk = remaining.slice(i, i + CONCURRENCY);
        await Promise.all(
          chunk.map(async (u, offset) => {
            const res = await ProductImportService.ingestRemoteImage(u, entityType, i + offset + 1);
            byUrl[u] = res;
            options?.onItemResolved?.(res, Object.keys(byUrl).length, uniqueUrls.length);
          }),
        );
      }
    }

    const results = uniqueUrls.map((u) => byUrl[u]);
    return { results, byUrl };
  }

  /**
   * Executes the end-to-end provisioning workflow:
   *  1. Creates missing Category hierarchy (`POST /api/Category/categories`)
   *  2. Creates or links Brand (`POST /api/Brand/brands`)
   *  3. Creates Supplier if inline quick-create was selected (`POST /api/Supplier/suppliers`)
   *  4. Defines missing Category Attribute keys & options (`POST /api/Attribute/attributes` + `POST /api/Category/categories/{id}/attributes`)
   *  5. Syncs Tags (`POST /api/Tag/tags`)
   *  6. Re-hosts gallery & content images as optimized WebP (`POST /api/Media/upload`)
   *  7. Builds the complete 7-tab `CreateProductRequest` draft
   */
  static async provisionAndBuildProductDraft(params: {
    crawled: CrawledProductPayload;
    answers: OperatorImportAnswers;
    categoryPlan: CategoryResolutionPlan;
    brandPlan: BrandResolutionPlan;
    existingCategories: Category[];
    existingBrands: Brand[];
    onProgress?: (stepLabel: string, percent: number) => void;
  }): Promise<ProvisionedProductImportResult> {
    const {
      crawled,
      answers,
      categoryPlan,
      brandPlan,
      existingCategories,
      existingBrands,
      onProgress,
    } = params;

    const warnings: string[] = [...crawled.warnings];
    const createdCategories: string[] = [];
    let createdBrandName: string | undefined;
    let createdSupplierName: string | undefined;

    // ---- Step 1: Resolve or Create Category Chain ----
    onProgress?.('در حال بررسی و ثبت دسته‌بندی محصول...', 12);
    let finalCategoryId = answers.existingCategoryId;
    const allCategoriesSnapshot = [...existingCategories];

    if (answers.categoryMode === 'create_chain') {
      const chainToCreate =
        categoryPlan.missingChain.length > 0
          ? categoryPlan.missingChain
          : ['محصولات عمومی'];
      let parentId = categoryPlan.attachUnderCategoryId;

      for (const catName of chainToCreate) {
        // Double-check idempotency in case category already exists under same name
        const existingHit = allCategoriesSnapshot.find(
          (c) => normalizeComparisonKey(c.name) === normalizeComparisonKey(catName),
        );
        if (existingHit) {
          parentId = existingHit.id;
          finalCategoryId = existingHit.id;
          continue;
        }

        const created = unwrapDto<Category>(
          await CategoryService.createCategory({
            name: catName,
            description: `دسته‌بندی تخصصی ${catName} در کاتالوگ فروشگاه`,
            parentId,
          }),
        );
        if (!created?.id) {
          throw new Error(`خطا در دریافت شناسه دسته‌بندی ایجادشده «${catName}» از سرور.`);
        }
        createdCategories.push(catName);
        allCategoriesSnapshot.push(created);
        parentId = created.id;
        finalCategoryId = created.id;
      }
    }

    if (!finalCategoryId) {
      throw new Error('دسته‌بندی محصول مشخص نشده است.');
    }

    // ---- Step 2: Resolve, Create, or Link Brand ----
    onProgress?.('در حال بررسی و ثبت برند محصول...', 26);
    let finalBrandId = answers.existingBrandId;

    if (answers.brandMode === 'create_new') {
      const brandName = normalizePersianText(answers.newBrandName || brandPlan.suggestedName);
      const duplicateHit = existingBrands.find(
        (b) => normalizeComparisonKey(b.name) === normalizeComparisonKey(brandName),
      );
      if (duplicateHit) {
        finalBrandId = duplicateHit.id;
      } else {
        let brandLogoPath: string | undefined;
        const preRehostedLogo = brandPlan.logoUrl ? answers.rehostedImageMap?.[brandPlan.logoUrl] : undefined;
        if (preRehostedLogo) {
          brandLogoPath = preRehostedLogo;
        } else if (brandPlan.logoUrl && answers.rehostImagesToServer) {
          const logoRes = await ProductImportService.ingestRemoteImage(brandPlan.logoUrl, 'brand', 1);
          brandLogoPath = logoRes.url || undefined;
          if (!logoRes.rehosted) {
            warnings.push(
              `لوگوی برند «${brandName}» به سرور منتقل نشد (${logoRes.error || 'خطای شبکه'}) و با لینک خارجی ثبت گردید.`,
            );
          }
        } else if (brandPlan.logoUrl) {
          brandLogoPath = brandPlan.logoUrl;
        }

        const desc =
          brandPlan.suggestedDescription && brandPlan.suggestedDescription.length >= 12
            ? brandPlan.suggestedDescription
            : `محصولات رسمی و اصلی برند ${brandName} در کاتالوگ فروشگاه`;

        const createdBrand = unwrapDto<Brand>(
          await BrandService.create({
            name: brandName,
            description: desc,
            logo: brandLogoPath,
            categoryIds: [finalCategoryId],
          }),
        );
        if (!createdBrand?.id) {
          throw new Error(`خطا در ایجاد برند «${brandName}» در سرور.`);
        }
        finalBrandId = createdBrand.id;
        createdBrandName = brandName;
      }
    }

    // Ensure existing brand is linked to `finalCategoryId` if it uses category scoping (prevents SelectFields hiding it!)
    if (finalBrandId && answers.brandMode === 'existing') {
      const existingBrandObj = existingBrands.find((b) => b.id === finalBrandId);
      if (
        existingBrandObj &&
        Array.isArray(existingBrandObj.categoryIds) &&
        existingBrandObj.categoryIds.length > 0 &&
        !existingBrandObj.categoryIds.includes(finalCategoryId)
      ) {
        try {
          await BrandService.update(existingBrandObj.id, {
            name: existingBrandObj.name,
            description:
              existingBrandObj.description && existingBrandObj.description.length >= 10
                ? existingBrandObj.description
                : `محصولات برند ${existingBrandObj.name} در فروشگاه`,
            logo: existingBrandObj.logo,
            categoryIds: [...existingBrandObj.categoryIds, finalCategoryId],
          });
        } catch {
          warnings.push(
            `اتصال خودکار برند «${existingBrandObj.name}» به دسته‌بندی جدید انجام نشد؛ در صورت نیاز از بخش برندها متصل کنید.`,
          );
        }
      }
    }

    if (!finalBrandId) {
      throw new Error('برند محصول مشخص نشده است.');
    }

    // ---- Step 3: Resolve or Quick-Create Supplier ----
    onProgress?.('در حال بررسی اطلاعات تأمین‌کننده...', 38);
    let finalSupplierId = answers.existingSupplierId;

    if (answers.supplierMode === 'quick_create') {
      const supName = normalizePersianText(answers.quickSupplierName || '');
      const supContact = normalizePersianText(
        answers.quickSupplierContact || answers.quickSupplierPhone || 'ثبت سریع حین واردسازی محصول',
      );
      if (supName.length < 2) {
        throw new Error('نام تأمین‌کننده جدید باید حداقل ۲ کاراکتر باشد.');
      }
      const createdSup = unwrapDto<{ id: number; name: string }>(
        await SupplierService.create({
          name: supName,
          contactInfo: supContact.length >= 5 ? supContact : `${supContact} - تماس مستقیم`,
          phone: answers.quickSupplierPhone?.trim() || undefined,
          categories: [finalCategoryId],
        }),
      );
      if (!createdSup?.id) {
        throw new Error('خطا در ثبت تأمین‌کننده جدید.');
      }
      finalSupplierId = createdSup.id;
      createdSupplierName = supName;
    }

    if (!finalSupplierId) {
      throw new Error('انتخاب یا تعریف تأمین‌کننده توسط ادمین/پشتیبان الزامی است.');
    }

    // ---- Step 4: Sync Category Attribute Definitions & Compute ProductAttributeValues ----
    onProgress?.('در حال تعریف کلید ویژگی‌های دسته‌بندی و مقداردهی محصول...', 55);
    const selectedAttrPlans = answers.plannedAttributes.filter((item) => item.selected);
    const attributeValues: ProductAttributeValue[] = [];
    const legacyKeyValues: ProductAttribute[] = [];
    let syncedAttributesCount = 0;

    let freshGlobalDefs: AttributeDefinition[] = [];
    let freshResolvedCatAttrs: ResolvedCategoryAttribute[] = [];
    try {
      [freshGlobalDefs, freshResolvedCatAttrs] = await Promise.all([
        AttributeService.getAll(),
        AttributeService.resolveCategoryAttributes(finalCategoryId, allCategoriesSnapshot),
      ]);
    } catch {
      // Proceed gracefully if attribute endpoints fail
    }

    const globalByCode = new Map(freshGlobalDefs.map((d) => [d.code.toLowerCase(), d]));
    const globalByName = new Map(freshGlobalDefs.map((d) => [normalizeComparisonKey(d.name), d]));
    const catAttrByDefId = new Map(
      freshResolvedCatAttrs.map((ca) => [ca.attributeDefinitionId, ca]),
    );

    // Process in controlled batches of 4 to stay fast without overwhelming backend DB connections
    const BATCH_SIZE = 4;
    for (let i = 0; i < selectedAttrPlans.length; i += BATCH_SIZE) {
      const slice = selectedAttrPlans.slice(i, i + BATCH_SIZE);
      const pct = 55 + Math.round(((i + slice.length) / Math.max(1, selectedAttrPlans.length)) * 20);
      onProgress?.(
        `در حال همگام‌سازی ویژگی‌های دسته‌بندی (${Math.min(i + slice.length, selectedAttrPlans.length)} از ${selectedAttrPlans.length})...`,
        pct,
      );

      await Promise.all(
        slice.map(async (plan, sliceIdx) => {
          legacyKeyValues.push({
            key: plan.name,
            value: plan.spec.joinedValue,
          });

          try {
            let targetDef: AttributeDefinition | undefined =
              globalByName.get(normalizeComparisonKey(plan.name)) ||
              globalByCode.get(plan.code.toLowerCase()) ||
              plan.existingGlobalDef;

            // Create AttributeDefinition if not in global dictionary
            if (!targetDef) {
              const needsOpts = plan.dataType === 'Select' || plan.dataType === 'MultiSelect';
              const initialOptions = needsOpts
                ? [
                    {
                      value: plan.spec.joinedValue,
                      label: plan.spec.joinedValue,
                      sortOrder: 0,
                      isActive: true,
                    },
                  ]
                : undefined;

              try {
                targetDef = unwrapDto<AttributeDefinition>(
                  await AttributeService.create({
                    name: plan.name,
                    code: plan.code,
                    dataType: plan.dataType,
                    unit: plan.unit,
                    isFilterable: plan.isFilterable,
                    isSearchable: true,
                    isComparable: plan.spec.isKeySpec,
                    isRequired: plan.isRequired,
                    isVariantAttribute: false,
                    sortOrder: i + sliceIdx,
                    options: initialOptions,
                  }),
                );
              } catch {
                // Retry once with timestamp-salted code in case of race/code collision
                const retryCode = `${plan.code}_${Date.now().toString(36).slice(-4)}`;
                targetDef = unwrapDto<AttributeDefinition>(
                  await AttributeService.create({
                    name: plan.name,
                    code: retryCode,
                    dataType: plan.dataType,
                    unit: plan.unit,
                    isFilterable: plan.isFilterable,
                    isSearchable: true,
                    isComparable: plan.spec.isKeySpec,
                    isRequired: plan.isRequired,
                    isVariantAttribute: false,
                    sortOrder: i + sliceIdx,
                    options: initialOptions,
                  }),
                );
              }

              if (targetDef?.id) {
                globalByCode.set(targetDef.code.toLowerCase(), targetDef);
                globalByName.set(normalizeComparisonKey(targetDef.name), targetDef);
              }
            } else if (
              (targetDef.dataType === 'Select' || targetDef.dataType === 'MultiSelect') &&
              plan.spec.joinedValue
            ) {
              // Ensure Select / MultiSelect definition contains the crawled option
              const normVal = normalizeComparisonKey(plan.spec.joinedValue);
              const hasOption = (targetDef.options ?? []).some(
                (o) =>
                  normalizeComparisonKey(o.value) === normVal ||
                  normalizeComparisonKey(o.label) === normVal,
              );
              if (!hasOption) {
                const updatedOpts = [
                  ...(targetDef.options ?? []),
                  {
                    value: plan.spec.joinedValue,
                    label: plan.spec.joinedValue,
                    sortOrder: (targetDef.options ?? []).length,
                    isActive: true,
                  },
                ];
                targetDef = unwrapDto<AttributeDefinition>(
                  await AttributeService.update(targetDef.id, {
                    name: targetDef.name,
                    code: targetDef.code,
                    dataType: targetDef.dataType,
                    unit: targetDef.unit,
                    isFilterable: targetDef.isFilterable,
                    isSearchable: targetDef.isSearchable,
                    isComparable: targetDef.isComparable,
                    isRequired: targetDef.isRequired,
                    isVariantAttribute: targetDef.isVariantAttribute,
                    sortOrder: targetDef.sortOrder,
                    options: updatedOpts,
                  }),
                );
              }
            }

            if (!targetDef?.id) return;

            // Bind to Category if not already bound or inherited
            if (!catAttrByDefId.has(targetDef.id)) {
              await AttributeService.assignCategoryAttribute(finalCategoryId!, {
                attributeDefinitionId: targetDef.id,
                isRequired: plan.isRequired,
                isFilterable: plan.isFilterable,
                isVisibleOnProductPage: true,
                sortOrder: freshResolvedCatAttrs.length + i + sliceIdx,
              });
            }

            // Build typed EAV value for this product
            const typedVal = buildProductAttributeValueForSpec(plan.spec, targetDef);
            attributeValues.push(typedVal);
            syncedAttributesCount++;
          } catch {
            warnings.push(`ثبت ویژگی «${plan.name}» در دسته‌بندی با خطا مواجه شد (در لیست کلید-مقدار حفظ شد).`);
          }
        }),
      );
    }

    // Also satisfy any pre-existing required category attributes that weren't in the crawled specs
    // by leaving them visible for the operator in Tab 7 (ProductForm highlights them automatically).

    // ---- Step 5: Sync SEO Tags ----
    onProgress?.('در حال تطبیق برچسب‌های سئو...', 78);
    const resolvedTagIds: string[] = [];
    if (answers.selectedTags.length > 0) {
      try {
        const allTags = (await TagService.getAllTags()) ?? [];
        const tagByNorm = new Map(allTags.map((t) => [normalizeComparisonKey(t.name), t]));
        const tagPalette = ['blue', 'indigo', 'teal', 'purple', 'cyan', 'green'];

        for (let idx = 0; idx < answers.selectedTags.length; idx++) {
          const tagName = normalizePersianText(answers.selectedTags[idx]);
          if (!tagName) continue;
          const existingTag = tagByNorm.get(normalizeComparisonKey(tagName));
          if (existingTag?.id) {
            resolvedTagIds.push(String(existingTag.id));
          } else if (answers.createMissingTags) {
            try {
              const createdTag = unwrapDto<{ id: string }>(
                await TagService.createTag({
                  name: tagName,
                  description: `برچسب خودکار برای ${tagName}`,
                  color: tagPalette[idx % tagPalette.length],
                }),
              );
              if (createdTag?.id) {
                resolvedTagIds.push(String(createdTag.id));
              }
            } catch {
              // Non-fatal if user lacks catalog.tags.write permission
            }
          }
        }
      } catch {
        // Non-fatal
      }
    }

    // ---- Step 6: Gallery & Content Images Batch WebP Re-hosting ----
    onProgress?.('در حال انتقال و بهینه‌سازی تصاویر گالری و نقد محصول...', 88);
    const chosenGalleryUrls = answers.selectedImageUrls.slice(0, 5);
    const reviewImageUrls =
      answers.includeContentBlocks && crawled.contentBlocks.length > 0
        ? crawled.contentBlocks
            .filter((b): b is ProductContentBlock & { image: string } => b.type === 'image' && Boolean(b.image))
            .map((b) => b.image)
        : [];

    const preRehostedMap = answers.rehostedImageMap ?? {};
    const urlsNeedingBatch = Array.from(new Set([...chosenGalleryUrls, ...reviewImageUrls])).filter(
      (u) => !preRehostedMap[u] && /^https?:\/\//i.test(u),
    );

    let batchResultMap: Record<string, ImageRehostResult> = {};
    if (answers.rehostImagesToServer && urlsNeedingBatch.length > 0) {
      const batchRes = await ProductImportService.ingestRemoteImagesBatch(urlsNeedingBatch, 'product', {
        onItemResolved: (_res, done, total) => {
          const pct = 86 + Math.round((done / Math.max(1, total)) * 10);
          onProgress?.(`در حال انتقال تصاویر به سرور (${done} از ${total})...`, pct);
        },
      });
      batchResultMap = batchRes.byUrl;
    }

    const resolveRehosted = (srcUrl: string): ImageRehostResult => {
      if (preRehostedMap[srcUrl]) {
        return { sourceUrl: srcUrl, url: preRehostedMap[srcUrl], rehosted: true, status: 'rehosted' };
      }
      if (!/^https?:\/\//i.test(srcUrl)) {
        return { sourceUrl: srcUrl, url: srcUrl, rehosted: true, status: 'rehosted' };
      }
      if (batchResultMap[srcUrl]) {
        return batchResultMap[srcUrl];
      }
      return {
        sourceUrl: srcUrl,
        url: srcUrl,
        rehosted: false,
        status: 'failed',
        error: answers.rehostImagesToServer ? 'انتقال تصویر انجام نشد' : 'انتقال به سرور غیرفعال بود',
      };
    };

    let uploadedImagesCount = 0;
    let rehostedReviewImagesCount = 0;
    let fallbackExternalImagesCount = 0;
    const failedImages: { url: string; error?: string }[] = [];
    const finalGalleryImages: string[] = [];
    let finalCoverImage = '';

    for (let idx = 0; idx < chosenGalleryUrls.length; idx++) {
      const srcUrl = chosenGalleryUrls[idx];
      if (answers.rehostImagesToServer) {
        const res = resolveRehosted(srcUrl);
        if (res.url) {
          finalGalleryImages.push(res.url);
          if (res.rehosted) {
            uploadedImagesCount++;
          } else {
            fallbackExternalImagesCount++;
            failedImages.push({ url: srcUrl, error: res.error });
          }
          if (srcUrl === answers.coverImageUrl || (!finalCoverImage && idx === 0)) {
            finalCoverImage = res.url;
          }
        }
      } else {
        finalGalleryImages.push(srcUrl);
        if (/^https?:\/\//i.test(srcUrl)) {
          fallbackExternalImagesCount++;
        }
        if (srcUrl === answers.coverImageUrl || (!finalCoverImage && idx === 0)) {
          finalCoverImage = srcUrl;
        }
      }
    }

    if (!finalCoverImage && finalGalleryImages.length > 0) {
      finalCoverImage = finalGalleryImages[0];
    }

    let finalContentBlocks: ProductContentBlock[] = [];
    if (answers.includeContentBlocks && crawled.contentBlocks.length > 0) {
      finalContentBlocks = crawled.contentBlocks.map((block, idx) => {
        if (block.type === 'image' && block.image) {
          if (answers.rehostImagesToServer) {
            const res = resolveRehosted(block.image);
            if (res.rehosted) {
              rehostedReviewImagesCount++;
            } else {
              fallbackExternalImagesCount++;
              failedImages.push({ url: block.image, error: res.error });
            }
            return { ...block, image: res.url || block.image, sortOrder: idx };
          }
          if (/^https?:\/\//i.test(block.image)) {
            fallbackExternalImagesCount++;
          }
        }
        return { ...block, sortOrder: idx };
      });
    }

    if (answers.rehostImagesToServer && failedImages.length > 0) {
      const sampleErrors = failedImages
        .map((f) => f.error)
        .filter((e): e is string => Boolean(e))
        .slice(0, 2)
        .join('؛ ');
      warnings.push(
        `هشدار مهم: انتقال ${failedImages.length} تصویر به سرور ناموفق بود و فعلاً با لینک خارجی ذخیره شدند${sampleErrors ? ` (${sampleErrors})` : ''}. پیش از انتشار نهایی، تصاویر را بررسی یا مجدداً آپلود کنید.`,
      );
    } else if (!answers.rehostImagesToServer && fallbackExternalImagesCount > 0) {
      warnings.push(
        `توجه: گزینه انتقال تصاویر به سرور غیرفعال بود؛ ${fallbackExternalImagesCount} تصویر به صورت لینک خارجی CDN ثبت شد و در صورت مسدود شدن لینک مبدا نمایش داده نخواهد شد.`,
      );
    }

    // ---- Step 7: Assemble Complete 7-Tab Product Draft ----
    onProgress?.('در حال آماده‌سازی فرم ۷ مرحله‌ای محصول...', 98);

    const activeOffer =
      (answers.selectedOfferId
        ? crawled.offers.find((o) => o.externalVariantId === answers.selectedOfferId)
        : undefined) ?? crawled.selectedOffer;

    const rawWarranty =
      activeOffer?.warrantyName ||
      crawled.sellerReference?.warranty ||
      crawled.specifications.find((s) => s.suggestedCode === 'warranty')?.joinedValue;
    const parsedWarranty = parseWarrantyInfo(rawWarranty);
    const warrantyName =
      answers.warrantyName !== undefined
        ? answers.warrantyName?.trim() || null
        : parsedWarranty.warrantyName;
    const warrantyDurationMonths =
      answers.warrantyDurationMonths !== undefined
        ? answers.warrantyDurationMonths
        : parsedWarranty.warrantyDurationMonths;
    const warrantyLabel = formatWarrantyLabel(warrantyName, warrantyDurationMonths);

    const todayIso = new Date().toISOString().split('T')[0];
    const sourceRefNote = [
      `واردشده از ${crawled.source.platformLabel}`,
      crawled.source.externalProductId ? `شناسه: ${crawled.source.externalProductId}` : '',
      activeOffer?.externalVariantId || crawled.source.externalVariantId
        ? `تنوع: ${activeOffer?.externalVariantId || crawled.source.externalVariantId}`
        : '',
      activeOffer?.sku ? `SKU: ${activeOffer.sku}` : '',
      activeOffer?.warrantyName || crawled.sellerReference?.warranty
        ? `گارانتی مرجع: ${activeOffer?.warrantyName || crawled.sellerReference?.warranty}`
        : '',
      answers.batchNotes?.trim() || '',
    ]
      .filter(Boolean)
      .join(' | ');

    const initialData: Partial<CreateProductRequest> = {
      name: answers.name.trim(),
      description: answers.description.trim(),
      categoryId: finalCategoryId,
      brandId: finalBrandId,
      supplierId: finalSupplierId,
      status: answers.status,
      availability: answers.availability,
      warrantyName,
      warrantyDurationMonths,
      warrantyLabel,
      images: finalGalleryImages,
      coverImage: finalCoverImage || undefined,
      tags: resolvedTagIds,
      contentBlocks: finalContentBlocks,
      reorderLevel: answers.reorderThreshold,
      pricingStrategy: 'fifo',
      salesUnit: {
        mode: 'piece',
        weightUnit: 'kilogram',
      },
      prices: [
        {
          batchNumber: `IMP-${crawled.source.externalProductId || Date.now().toString().slice(-6)}`,
          quantity: Math.max(0, Number(answers.inputQuantity) || 0),
          soldQuantity: 0,
          costPrice: Math.max(0, Number(answers.costPrice) || 0),
          amount: Math.max(0, Number(answers.sellingPrice) || 0),
          currency: answers.currency || 'IRT',
          pricingTier: 'retail',
          effectiveDate: todayIso,
          notes: sourceRefNote,
        },
      ],
      stock: {
        quantity: Math.max(0, Number(answers.inputQuantity) || 0),
        reorderThreshold: Math.max(0, Number(answers.reorderThreshold) || 0),
        spaceId: Number(answers.spaceId) || 0,
        zoneId: answers.zoneId ? Number(answers.zoneId) : undefined,
        shelfId: Number(answers.shelfId) || 0,
        quantityUnit: answers.quantityUnit || 'piece',
      },
      dimensions: crawled.dimensions ?? {
        length: 0,
        width: 0,
        height: 0,
        weight: 0,
        dimensionUnit: 'cm',
        weightUnit: 'gram',
      },
      variants: answers.includeVariants ? crawled.variants : [],
      attributes: legacyKeyValues,
      attributeValues,
    };

    onProgress?.('فرم محصول آماده بررسی نهایی است!', 100);

    return {
      initialData,
      metadata: {
        sourceUrl: crawled.source.normalizedUrl,
        platformLabel: crawled.source.platformLabel,
        externalProductId: crawled.source.externalProductId,
        externalVariantId: activeOffer?.externalVariantId || crawled.source.externalVariantId,
        createdCategories,
        createdBrand: createdBrandName,
        createdSupplier: createdSupplierName,
        syncedAttributesCount,
        uploadedImagesCount,
        rehostedReviewImagesCount,
        fallbackExternalImagesCount,
        failedImages: failedImages.length > 0 ? failedImages : undefined,
        warnings,
      },
    };
  }
}
