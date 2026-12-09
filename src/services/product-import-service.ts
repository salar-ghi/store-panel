import apiClient from '@/lib/api-client';
import { ImageEntityType, uploadImage } from '@/lib/image-upload';
import {
  buildProductAttributeValueForSpec,
  generateAttributeCode,
  normalizeComparisonKey,
  normalizePersianText,
  parseDigikalaV2Payload,
  parseExternalProductUrl,
  parseGenericHtmlOrJsonLd,
} from '@/lib/product-import-parser';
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
  OperatorImportAnswers,
  PlannedCategoryAttributeItem,
  ProvisionedProductImportResult,
} from '@/types/product-import';

export class ImportNetworkFallbackError extends Error {
  public readonly directApiUrl?: string;
  public readonly sourceUrl: string;

  constructor(message: string, sourceUrl: string, directApiUrl?: string) {
    super(message);
    this.name = 'ImportNetworkFallbackError';
    this.sourceUrl = sourceUrl;
    this.directApiUrl = directApiUrl;
  }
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
        if (unwrapped.product || dataField?.product) {
          return parseDigikalaV2Payload(unwrapped, source, 'backend');
        }
      }
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: { message?: string } } };
      const status = axiosErr?.response?.status;
      if (status === 403) {
        throw new Error(
          axiosErr?.response?.data?.message || 'شما مجوز لازم برای ثبت هوشمند محصول از لینک را ندارید.',
        );
      }
      if (status === 400 || status === 422) {
        throw new Error(
          axiosErr?.response?.data?.message || 'لینک ارسالی توسط سرور معتبر شناخته نشد.',
        );
      }
      // 404 / 405 / 501 / Network Error on unimplemented backend endpoint -> continue to Tier 2
    }

    // Tier 2A: Vite Dev Server proxy for Digikala v2 API
    if (source.platform === 'digikala' && source.externalProductId) {
      const digikalaApiPath = `/v2/product/${source.externalProductId}/`;
      const directDigikalaApiUrl = `https://api.digikala.com${digikalaApiPath}`;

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
        const directResp = await fetch(directDigikalaApiUrl, {
          headers: { Accept: 'application/json' },
        });
        if (directResp.ok) {
          const json = await directResp.json();
          return parseDigikalaV2Payload(json, source, 'direct-cors');
        }
      } catch {
        // Blocked by CORS or network
      }

      throw new ImportNetworkFallbackError(
        'واکشی مستقیم از مرورگر به دلیل محدودیت CORS مسدود شد و اندپوینت خزش بک‌اند هنوز فعال نیست. می‌توانید پاسخ JSON لینک کمکی زیر را کپی و در بخش ورود دستی جای‌گذاری کنید.',
        source.normalizedUrl,
        directDigikalaApiUrl,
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
      'واکشی مستقیم این دامنه از مرورگر به دلیل سیاست امنیتی CORS نیازمند فعال‌سازی اندپوینت بک‌اند (/api/product/import-from-url) است. در حال حاضر می‌توانید سورس صفحه (Ctrl+U) یا JSON محصول را در کادر زیر قرار دهید.',
      source.normalizedUrl,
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
   * Downloads a remote image, compresses it to WebP, and uploads it to our Media storage.
   * Uses backend `/api/media/upload-from-url` if available, falls back to client-side Canvas WebP,
   * and gracefully returns the canonical remote URL if CORS prevents binary read.
   */
  static async ingestRemoteImage(
    remoteUrl: string,
    entityType: ImageEntityType,
    indexHint = 1,
  ): Promise<{ url: string; rehosted: boolean }> {
    const trimmed = remoteUrl.trim();
    if (!trimmed) return { url: '', rehosted: false };

    // 1. Try server-side remote image ingestion endpoint if backend supports it
    try {
      const folderMap: Record<ImageEntityType, string> = {
        product: 'products',
        brand: 'brands',
        category: 'categories',
        banner: 'banners',
        'banner-desktop': 'banners',
        'banner-mobile': 'banners',
      };
      const resp = await apiClient.post<unknown>(
        '/api/media/upload-from-url',
        {
          imageUrl: trimmed,
          entityType: entityType === 'banner-desktop' || entityType === 'banner-mobile' ? 'banner' : entityType,
          folder: folderMap[entityType],
        },
        { _skipAuthLogout: true },
      );
      const dto = unwrapDto<{ url?: string; Url?: string }>(resp.data);
      const uploadedPath = dto?.url || dto?.Url;
      if (uploadedPath && typeof uploadedPath === 'string') {
        return { url: uploadedPath.trim(), rehosted: true };
      }
    } catch {
      // Endpoint not yet deployed or failed; fall through to client-side WebP upload
    }

    // 2. Fetch binary via Vite dev proxy (for dkstatics) or CORS fetch, compress to WebP & upload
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
          return { url: storedUrl, rehosted: true };
        }
      }
    } catch {
      // Graceful fallback to external HTTPS URL
    }

    return { url: trimmed, rehosted: false };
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
        if (brandPlan.logoUrl && answers.rehostImagesToServer) {
          const logoRes = await ProductImportService.ingestRemoteImage(brandPlan.logoUrl, 'brand', 1);
          brandLogoPath = logoRes.url || undefined;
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

    // ---- Step 6: Gallery & Content Images WebP Re-hosting ----
    onProgress?.('در حال بهینه‌سازی WebP و بارگذاری تصاویر محصول...', 88);
    const chosenGalleryUrls = answers.selectedImageUrls.slice(0, 5);
    let uploadedImagesCount = 0;
    let fallbackExternalImagesCount = 0;
    const finalGalleryImages: string[] = [];
    let finalCoverImage = '';

    for (let idx = 0; idx < chosenGalleryUrls.length; idx++) {
      const srcUrl = chosenGalleryUrls[idx];
      if (answers.rehostImagesToServer) {
        const res = await ProductImportService.ingestRemoteImage(srcUrl, 'product', idx + 1);
        if (res.url) {
          finalGalleryImages.push(res.url);
          if (res.rehosted) uploadedImagesCount++;
          else fallbackExternalImagesCount++;
          if (srcUrl === answers.coverImageUrl || (!finalCoverImage && idx === 0)) {
            finalCoverImage = res.url;
          }
        }
      } else {
        finalGalleryImages.push(srcUrl);
        fallbackExternalImagesCount++;
        if (srcUrl === answers.coverImageUrl || (!finalCoverImage && idx === 0)) {
          finalCoverImage = srcUrl;
        }
      }
    }

    if (!finalCoverImage && finalGalleryImages.length > 0) {
      finalCoverImage = finalGalleryImages[0];
    }

    if (answers.rehostImagesToServer && fallbackExternalImagesCount > 0) {
      warnings.push(
        `${fallbackExternalImagesCount} تصویر به دلیل محدودیت CORS شبکه خارجی به صورت لینک مستقیم CDN ثبت شد (با فعال‌سازی اندپوینت بک‌اند /api/media/upload-from-url، ذخیره داخلی WebP انجام می‌شود).`,
      );
    }

    let finalContentBlocks: ProductContentBlock[] = [];
    if (answers.includeContentBlocks && crawled.contentBlocks.length > 0) {
      finalContentBlocks = await Promise.all(
        crawled.contentBlocks.map(async (block, idx) => {
          if (block.type === 'image' && block.image && answers.rehostImagesToServer) {
            const r = await ProductImportService.ingestRemoteImage(block.image, 'product', 100 + idx);
            return { ...block, image: r.url || block.image, sortOrder: idx };
          }
          return { ...block, sortOrder: idx };
        }),
      );
    }

    // ---- Step 7: Assemble Complete 7-Tab Product Draft ----
    onProgress?.('در حال آماده‌سازی فرم ۷ مرحله‌ای محصول...', 98);

    const todayIso = new Date().toISOString().split('T')[0];
    const sourceRefNote = [
      `واردشده از ${crawled.source.platformLabel}`,
      crawled.source.externalProductId ? `شناسه: ${crawled.source.externalProductId}` : '',
      crawled.source.externalVariantId ? `تنوع: ${crawled.source.externalVariantId}` : '',
      crawled.sellerReference?.warranty ? `گارانتی مرجع: ${crawled.sellerReference.warranty}` : '',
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
        externalVariantId: crawled.source.externalVariantId,
        createdCategories,
        createdBrand: createdBrandName,
        createdSupplier: createdSupplierName,
        syncedAttributesCount,
        uploadedImagesCount,
        fallbackExternalImagesCount,
        warnings,
      },
    };
  }
}
