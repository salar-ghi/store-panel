import { describe, it, expect, vi, beforeEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import {
  buildProductAttributeValueForSpec,
  extractDimensionsAndWeight,
  generateAttributeCode,
  inferSpecTypeAndValue,
  irrToIrt,
  normalizeComparisonKey,
  parseDigikalaV2Payload,
  parseExternalProductUrl,
  parseGenericHtmlOrJsonLd,
} from '@/lib/product-import-parser';
import {
  ImportNetworkFallbackError,
  ProductImportService,
} from '@/services/product-import-service';
import { CategoryService } from '@/services/category-service';
import { BrandService } from '@/services/brand-service';
import { ProductService, normalizeProduct } from '@/services/product-service';
import { SupplierService } from '@/services/supplier-service';
import { AttributeService } from '@/services/attribute-service';
import { TagService } from '@/services/tag-service';
import {
  formatWarrantyLabel,
  parseWarrantyInfo,
  warrantyDurationMonthsSchema,
} from '@/lib/warranty';

const SAMPLE_DIGIKALA_URL =
  'https://www.digikala.com/product/dkp-20481188/%DA%AF%D9%88%D8%B4%DB%8C-%D9%85%D9%88%D8%A8%D8%A7%DB%8C%D9%84-%D8%A7%D9%BE%D9%84-%D9%85%D8%AF%D9%84-iphone-17-pro-max-zaa-%D8%AA%DA%A9-%D8%B3%DB%8C%D9%85-%DA%A9%D8%A7%D8%B1%D8%AA-esim-%D8%B8%D8%B1%D9%81%DB%8C%D8%AA-256-%DA%AF%DB%8C%DA%AF%D8%A7%D8%A8%D8%A7%DB%8C%D8%AA-%D9%88-%D8%B1%D9%85-12-%DA%AF%DB%8C%DA%AF%D8%A7%D8%A8%D8%A7%DB%8C%D8%AA-%D9%86%D8%A7%D8%AA-%D8%A7%DA%A9%D8%AA%DB%8C%D9%88/?product_id=20481188&variant_id=73610868';

const MOCK_DIGIKALA_V2_RESPONSE = {
  status: 200,
  data: {
    product: {
      id: 20481188,
      title_fa:
        'گوشی موبایل اپل مدل iPhone 17 Pro Max ZAA تک سیم کارت eSIM ظرفیت 256 گیگابایت و رم 12 گیگابایت - نات اکتیو',
      title_en: 'Apple iPhone 17 Pro Max ZAA Single SIM eSIM 256GB And 12GB RAM Mobile Phone',
      status: 'marketable',
      category: {
        id: 11,
        title_fa: 'گوشی موبایل',
      },
      brand: {
        id: 10,
        code: 'apple',
        title_fa: 'اپل',
        title_en: 'Apple',
        logo: {
          url: ['https://dkstatics-public.digikala.com/digikala-brands/apple.png?x-oss-process=image/resize,w_200'],
        },
      },
      breadcrumb: [
        { id: 1, title: 'دیجی‌کالا', url: { uri: '/' } },
        { id: 2, title: 'موبایل', url: { uri: '/main/mobile/' } },
        { id: 11, title: 'گوشی موبایل', url: { uri: '/search/category-mobile-phone/' } },
        { id: 99, title: 'گوشی موبایل اپل', url: { uri: '/search/category-mobile-phone/apple/' } },
      ],
      images: {
        main: {
          url: ['https://dkstatics-public.digikala.com/digikala-products/main-iphone17.jpg?x-oss-process=image/resize,m_lfit,h_800,w_800'],
        },
        list: [
          { url: ['https://dkstatics-public.digikala.com/digikala-products/side-1.jpg?x=1'] },
          { url: ['https://dkstatics-public.digikala.com/digikala-products/side-2.jpg'] },
        ],
      },
      default_variant: {
        id: 73610001,
        status: 'marketable',
        is_buy_box_winner: true,
        color: { id: 1, title: 'مشکی تیتانیوم', hex_code: '#1c1c1c' },
        warranty: { title_fa: 'گارانتی ۱۸ ماهه شرکتی' },
        seller: { title: 'دیجی‌کالا', is_official: true },
        price: {
          selling_price: 1_450_000_000, // 145,000,000 Toman
          rrp_price: 1_500_000_000,
        },
      },
      variants: [
        {
          id: 73610001,
          status: 'marketable',
          color: { id: 1, title: 'مشکی تیتانیوم', hex_code: '#1c1c1c' },
          warranty: { title_fa: 'گارانتی ۱۸ ماهه شرکتی' },
          seller: { title: 'دیجی‌کالا' },
          price: { selling_price: 1_450_000_000, rrp_price: 1_500_000_000 },
        },
        {
          id: 73610868,
          status: 'marketable',
          color: { id: 2, title: 'صحرایی تیتانیوم', hex_code: '#c2a687' },
          warranty: { title_fa: 'گارانتی ۱۸ ماهه الماس' },
          seller: { title: 'همراه شاپ' },
          price: { selling_price: 1_520_000_000, rrp_price: 1_550_000_000 }, // 152,000,000 Toman
        },
        {
          id: 73610999,
          status: 'marketable',
          color: { id: 2, title: 'صحرایی تیتانیوم', hex_code: '#c2a687' },
          warranty: { title_fa: 'گارانتی شرکتی' },
          seller: { title: 'فروشنده دوم' },
          price: { selling_price: 1_540_000_000, rrp_price: 1_560_000_000 },
        },
      ],
      review: {
        description: 'آیفون ۱۷ پرو مکس پرچمدار جدید اپل با تراشه قدرتمند و بدنه تیتانیومی است.',
        attributes: [
          { title: 'حافظه داخلی', values: ['256 گیگابایت'] },
          { title: 'مقدار RAM', values: ['12 گیگابایت'] },
        ],
      },
      expert_reviews: {
        review_sections: [
          {
            title: 'طراحی و کیفیت ساخت',
            sections: [
              { text: 'فریم تیتانیومی نسل جدید مقاومت بسیار بالایی در برابر ضربه دارد.' },
            ],
          },
        ],
      },
      specifications: [
        {
          title: 'مشخصات کلی',
          attributes: [
            { title: 'ابعاد', values: ['۱۶۳ × ۷۷.۶ × ۸.۲۵ میلی‌متر'] },
            { title: 'وزن', values: ['۲۲۷ گرم'] },
            { title: 'تعداد سیم کارت', values: ['تک سیم‌کارت (eSIM)'] },
            { title: 'حافظه داخلی', values: ['256 گیگابایت'] },
            { title: 'مقدار RAM', values: ['12 گیگابایت'] },
            { title: 'پشتیبانی از کارت حافظه', values: ['ندارد'] },
            { title: 'بلوتوث', values: ['دارد (نسخه 5.4)'] },
          ],
        },
      ],
    },
  },
};

describe('Smart Product URL Import — Parser, Normalizer & Provisioning', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts product_id and variant_id accurately from encoded Digikala product URLs and blocks SSRF hosts', () => {
    const parsed = parseExternalProductUrl(SAMPLE_DIGIKALA_URL);
    expect(parsed.platform).toBe('digikala');
    expect(parsed.externalProductId).toBe('20481188');
    expect(parsed.externalVariantId).toBe('73610868');

    expect(() => parseExternalProductUrl('http://localhost:8080/product/dkp-1')).toThrow();
    expect(() => parseExternalProductUrl('http://192.168.1.10/secret')).toThrow();
    expect(() => parseExternalProductUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => parseExternalProductUrl('javascript:alert(1)')).toThrow();
  });

  it('normalizes Digikala v2 JSON: honors URL variant_id, converts IRR->IRT, deduplicates colors, and extracts dimensions', () => {
    const source = parseExternalProductUrl(SAMPLE_DIGIKALA_URL);
    const payload = parseDigikalaV2Payload(MOCK_DIGIKALA_V2_RESPONSE, source, 'dev-proxy');

    // URL had variant_id=73610868 (1,520,000,000 Rials -> 152,000,000 Tomans)
    expect(payload.selectedOffer?.externalVariantId).toBe('73610868');
    expect(payload.referencePriceIrt).toBe(152_000_000);
    expect(irrToIrt(1_520_000_000)).toBe(152_000_000);

    // Breadcrumbs exclude "دیجی‌کالا" root and brand-filtered SEO landing node "گوشی موبایل اپل"
    expect(payload.breadcrumbs.map((b) => b.title)).toEqual(['موبایل', 'گوشی موبایل']);

    // Images stripped of resize query params and deduplicated
    expect(payload.images.length).toBe(3);
    expect(payload.images[0].url).toBe(
      'https://dkstatics-public.digikala.com/digikala-products/main-iphone17.jpg',
    );
    expect(payload.images[0].isMain).toBe(true);

    // Variants: 3 seller offers collapse into 2 unique color options!
    expect(payload.variants.length).toBe(1);
    expect(payload.variants[0].type).toBe('color');
    expect(payload.variants[0].options.map((o) => o.name)).toEqual([
      'مشکی تیتانیوم',
      'صحرایی تیتانیوم',
    ]);

    // Physical dimensions & weight parsed from Persian numerals
    expect(payload.dimensions).toEqual({
      length: 163,
      width: 77.6,
      height: 8.25,
      weight: 227,
      dimensionUnit: 'mm',
      weightUnit: 'gram',
    });

    // Specifications: "ندارد" -> Boolean(false), while "دارد (نسخه 5.4)" preserves full String!
    const memCard = payload.specifications.find((s) => s.suggestedCode === 'memory_card_support');
    expect(memCard?.inferredDataType).toBe('Boolean');
    expect(memCard?.parsedBool).toBe(false);

    const bt = payload.specifications.find((s) => s.suggestedCode === 'bluetooth');
    expect(bt?.inferredDataType).toBe('String');
    expect(bt?.joinedValue).toBe('دارد (نسخه 5.4)');

    // Editorial content blocks populated for Tab 2
    expect(payload.contentBlocks.length).toBeGreaterThanOrEqual(4);
  });

  it('computes category missing chain and brand ZWNJ-insensitive matching accurately', () => {
    const existingCategories = [
      { id: 5, name: 'موبایل', description: 'دسته موبایل', createdAt: '2026-01-01' },
    ];
    const catPlan = ProductImportService.resolveCategoryPlan(
      [{ title: 'موبایل' }, { title: 'گوشی‌موبایل' }],
      existingCategories,
    );
    expect(catPlan.matchedCategory).toBeNull();
    expect(catPlan.attachUnderCategoryId).toBe(5);
    expect(catPlan.missingChain).toEqual(['گوشی‌موبایل']);

    const exactPlan = ProductImportService.resolveCategoryPlan(
      [{ title: 'موبایل' }, { title: 'گوشی موبایل' }],
      [
        ...existingCategories,
        { id: 12, name: 'گوشی‌موبایل', description: 'گوشی', parentId: 5, createdAt: '2026-01-01' },
      ],
    );
    expect(exactPlan.matchedCategory?.id).toBe(12);
    expect(exactPlan.missingChain).toEqual([]);

    const brandPlan = ProductImportService.resolveBrandPlan(
      { nameFa: 'اپل', nameEn: 'Apple' },
      [{ id: 77, name: 'Apple', description: 'Apple Inc', createdTime: '2026-01-01' }],
    );
    expect(brandPlan.matchedBrand?.id).toBe(77);
  });

  it('provisions missing category, brand, category attribute keys, and builds all 7 tabs of CreateProductRequest', async () => {
    const source = parseExternalProductUrl(SAMPLE_DIGIKALA_URL);
    const crawled = parseDigikalaV2Payload(MOCK_DIGIKALA_V2_RESPONSE, source, 'manual-paste');

    vi.spyOn(CategoryService, 'createCategory').mockImplementation(async (req) => ({
      id: req.name === 'موبایل' ? 100 : 101,
      name: req.name,
      description: req.description,
      parentId: req.parentId,
      createdAt: '2026-12-07',
    }));

    vi.spyOn(BrandService, 'create').mockResolvedValue({
      id: 202,
      name: 'اپل',
      description: 'برند اپل',
      createdTime: '2026-12-07',
      categoryIds: [101],
    });

    vi.spyOn(SupplierService, 'create').mockResolvedValue({
      id: 303,
      name: 'تأمین‌کننده بازرگانی آریا',
      contactInfo: '09120000000',
    });

    let nextAttrId = 500;
    vi.spyOn(AttributeService, 'getAll').mockResolvedValue([]);
    vi.spyOn(AttributeService, 'resolveCategoryAttributes').mockResolvedValue([]);
    vi.spyOn(AttributeService, 'create').mockImplementation(async (req) => ({
      id: ++nextAttrId,
      code: req.code,
      name: req.name,
      dataType: req.dataType,
      unit: req.unit,
      isFilterable: Boolean(req.isFilterable),
      isSearchable: true,
      isComparable: Boolean(req.isComparable),
      isRequired: Boolean(req.isRequired),
      isVariantAttribute: false,
      sortOrder: req.sortOrder ?? 0,
    }));
    const assignSpy = vi
      .spyOn(AttributeService, 'assignCategoryAttribute')
      .mockImplementation(async (categoryId, req) => ({
        id: 900 + req.attributeDefinitionId,
        categoryId,
        attributeDefinitionId: req.attributeDefinitionId,
        isRequired: Boolean(req.isRequired),
        sortOrder: req.sortOrder ?? 0,
        isVisibleOnProductPage: true,
        isFilterable: Boolean(req.isFilterable),
      }));

    vi.spyOn(TagService, 'getAllTags').mockResolvedValue([]);
    vi.spyOn(TagService, 'createTag').mockImplementation(async (req) => ({
      id: `tag-${req.name}`,
      name: req.name,
      slug: req.name,
      productCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const catPlan = ProductImportService.resolveCategoryPlan(crawled.breadcrumbs, []);
    const brPlan = ProductImportService.resolveBrandPlan(crawled.brand, []);
    const plannedAttrs = ProductImportService.planCategoryAttributes(crawled.specifications, [], []);

    const result = await ProductImportService.provisionAndBuildProductDraft({
      crawled,
      categoryPlan: catPlan,
      brandPlan: brPlan,
      existingCategories: [],
      existingBrands: [],
      answers: {
        name: crawled.seoSuggestedTitleFa,
        description: crawled.shortDescription,
        status: 'active',
        availability: 'available',
        categoryMode: 'create_chain',
        brandMode: 'create_new',
        newBrandName: 'اپل',
        supplierMode: 'quick_create',
        quickSupplierName: 'تأمین‌کننده بازرگانی آریا',
        quickSupplierPhone: '09120000000',
        currency: 'IRT',
        inputQuantity: 15,
        costPrice: 141_000_000,
        sellingPrice: 152_000_000,
        quantityUnit: 'piece',
        reorderThreshold: 3,
        spaceId: 1,
        zoneId: 2,
        shelfId: 8,
        selectedImageUrls: crawled.images.map((i) => i.url),
        coverImageUrl: crawled.images[0].url,
        rehostImagesToServer: false,
        includeVariants: true,
        includeContentBlocks: true,
        selectedTags: ['گوشی موبایل', 'اپل'],
        createMissingTags: true,
        plannedAttributes: plannedAttrs,
      },
    });

    expect(result.metadata.createdCategories).toEqual(['موبایل', 'گوشی موبایل']);
    expect(result.metadata.createdBrand).toBe('اپل');
    expect(result.metadata.createdSupplier).toBe('تأمین‌کننده بازرگانی آریا');
    expect(result.initialData.categoryId).toBe(101);
    expect(result.initialData.brandId).toBe(202);
    expect(result.initialData.supplierId).toBe(303);
    expect(result.initialData.prices?.[0].quantity).toBe(15);
    expect(result.initialData.prices?.[0].costPrice).toBe(141_000_000);
    expect(result.initialData.prices?.[0].amount).toBe(152_000_000);
    expect(result.initialData.stock?.spaceId).toBe(1);
    expect(result.initialData.stock?.shelfId).toBe(8);
    expect(result.initialData.dimensions?.length).toBe(163);
    expect(result.initialData.variants?.length).toBe(1);
    expect(result.initialData.warrantyName).toBe('گارانتی ۱۸ ماهه الماس');
    expect(result.initialData.warrantyDurationMonths).toBe(18);
    expect(result.initialData.warrantyLabel).toBe('گارانتی ۱۸ ماهه الماس');
    // 5 non-dimension specs selected -> 5 AttributeDefinitions created & bound to categoryId=101 + 5 EAV values!
    expect(assignSpy).toHaveBeenCalledTimes(5);
    expect(result.initialData.attributeValues?.length).toBe(5);
  });

  it('parses generic Schema.org Product JSON-LD HTML pages accurately', () => {
    const html = `
      <html>
        <head>
          <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": "هدفون بی‌سیم سونی مدل WH-1000XM5",
            "description": "هدفون حذف نویز پرچمدار سونی",
            "image": ["https://example.com/xm5-1.jpg", "https://example.com/xm5-2.jpg"],
            "brand": { "@type": "Brand", "name": "سونی" },
            "category": "کالای دیجیتال > هدفون و هدست",
            "offers": {
              "@type": "Offer",
              "price": "185000000",
              "priceCurrency": "IRR",
              "availability": "https://schema.org/InStock"
            },
            "additionalProperty": [
              { "@type": "PropertyValue", "name": "وزن", "value": "250 گرم" },
              { "@type": "PropertyValue", "name": "عمر باتری", "value": "30 ساعت" }
            ]
          }
          </script>
        </head>
      </html>
    `;
    const src = parseExternalProductUrl('https://shop-example.ir/product/xm5');
    const res = parseGenericHtmlOrJsonLd(html, src, 'manual-paste');

    expect(res.titleFa).toBe('هدفون بی‌سیم سونی مدل WH-1000XM5');
    expect(res.brand?.nameFa).toBe('سونی');
    expect(res.breadcrumbs.map((b) => b.title)).toEqual(['کالای دیجیتال', 'هدفون و هدست']);
    expect(res.referencePriceIrt).toBe(18_500_000);
    expect(res.dimensions?.weight).toBe(250);
    expect(res.specifications.length).toBe(2);
  });

  it('generates collision-free ASCII attribute codes and maps typed EAV values', () => {
    const used = new Set<string>();
    const c1 = generateAttributeCode('حافظه داخلی', used);
    const c2 = generateAttributeCode('حافظه‌داخلی', used);
    const c3 = generateAttributeCode('ویژگی اختصاصی ناشناخته', used);

    expect(c1).toBe('internal_storage');
    expect(c2).toBe('internal_storage_2');
    expect(c3).toMatch(/^attr_[0-9a-f]{8}$/);
    expect(normalizeComparisonKey('صفحه نمایش')).toBe(normalizeComparisonKey('صفحه‌نمایش'));

    const inferred = inferSpecTypeAndValue(['۵۰۰۰ میلی‌آمپر ساعت']);
    expect(inferred.inferredDataType).toBe('Integer');
    expect(inferred.parsedInt).toBe(5000);
    expect(inferred.inferredUnit).toBe('mAh');

    const eavSelect = buildProductAttributeValueForSpec(
      {
        id: '1',
        rawKey: 'سیستم عامل',
        normalizedKey: 'سیستم عامل',
        suggestedCode: 'operating_system',
        rawValues: ['iOS'],
        joinedValue: 'iOS',
        inferredDataType: 'String',
        isKeySpec: true,
      },
      {
        id: 42,
        code: 'operating_system',
        name: 'سیستم عامل',
        dataType: 'Select',
        options: [
          { id: 10, value: 'Android', label: 'اندروید' },
          { id: 11, value: 'iOS', label: 'iOS' },
        ],
      },
    );
    expect(eavSelect.attributeOptionId).toBe(11);
  });

  it('extracts dkp-20672612 with variant_id=83017022: selects exact variant price, color, warranty, SKU, and IRR->IRT currency', () => {
    const url20672612 =
      'https://www.digikala.com/product/dkp-20672612/%D8%B3%D8%A7%D8%B9%D8%AA-%D9%87%D9%88%D8%B4%D9%85%D9%86%D8%AF/?variant_id=83017022';
    const source = parseExternalProductUrl(url20672612);
    expect(source.externalProductId).toBe('20672612');
    expect(source.externalVariantId).toBe('83017022');

    const payload = parseDigikalaV2Payload(
      {
        status: 200,
        data: {
          product: {
            id: 20672612,
            title_fa: 'ساعت هوشمند سامسونگ مدل Galaxy Watch Ultra',
            title_en: 'Samsung Galaxy Watch Ultra',
            status: 'marketable',
            brand: {
              id: 18,
              code: 'samsung',
              title_fa: 'سامسونگ',
              title_en: 'Samsung',
              logo: {
                url: ['https://dkstatics-public.digikala.com/digikala-brands/samsung.png?x-oss-process=image/resize,w_200'],
              },
            },
            images: {
              main: { url: ['https://dkstatics-public.digikala.com/digikala-products/watch-main.jpg?x=1'] },
              list: [],
            },
            default_variant: {
              id: 83017001,
              sku: 'DKPC-83017001',
              status: 'marketable',
              color: { id: 1, title: 'نقره‌ای تیتانیوم', hex_code: '#c0c0c0' },
              warranty: { title_fa: 'گارانتی ۱۲ ماهه داریا' },
              seller: { title: 'دیجی‌کالا' },
              price: { selling_price: 295_000_000, rrp_price: 310_000_000 },
            },
            variants: [
              {
                id: 83017001,
                sku: 'DKPC-83017001',
                status: 'marketable',
                color: { id: 1, title: 'نقره‌ای تیتانیوم', hex_code: '#c0c0c0' },
                warranty: { title_fa: 'گارانتی ۱۲ ماهه داریا' },
                seller: { title: 'دیجی‌کالا' },
                price: { selling_price: 295_000_000, rrp_price: 310_000_000 },
              },
              {
                id: 83017022,
                sku: 'DKPC-83017022',
                status: 'marketable',
                color: { id: 2, title: 'خاکستری تیتانیوم', hex_code: '#6b7280' },
                warranty: { title_fa: 'گارانتی ۱۸ ماهه هما تلکام' },
                seller: { title: 'فروشگاه رسمی پارس', is_official: true },
                price: { selling_price: 328_500_000, rrp_price: 345_000_000 },
              },
            ],
          },
        },
      },
      source,
      'backend',
    );

    expect(payload.selectedOffer?.externalVariantId).toBe('83017022');
    expect(payload.selectedOffer?.sku).toBe('DKPC-83017022');
    expect(payload.selectedOffer?.colorName).toBe('خاکستری تیتانیوم');
    expect(payload.selectedOffer?.colorHex).toBe('#6b7280');
    expect(payload.selectedOffer?.warrantyName).toBe('گارانتی ۱۸ ماهه هما تلکام');
    expect(payload.selectedOffer?.warrantyDurationMonths).toBe(18);
    expect(payload.selectedOffer?.sellingPriceIrr).toBe(328_500_000);
    expect(payload.selectedOffer?.sellingPriceIrt).toBe(32_850_000);
    expect(payload.selectedOffer?.rrpPriceIrt).toBe(34_500_000);
    expect(payload.selectedOffer?.currency).toBe('IRT');
    expect(payload.selectedOffer?.sourceCurrency).toBe('IRR');
    expect(payload.referencePriceIrt).toBe(32_850_000);
    expect(payload.referenceCurrency).toBe('IRT');
    expect(payload.sellerReference?.sku).toBe('DKPC-83017022');
    expect(payload.sellerReference?.warranty).toBe('گارانتی ۱۸ ماهه هما تلکام');
    expect(payload.sellerReference?.warrantyDurationMonths).toBe(18);
    expect(payload.sellerReference?.colorName).toBe('خاکستری تیتانیوم');
    expect(payload.variants[0].options.find((o) => o.name === 'خاکستری تیتانیوم')?.sku).toBe(
      'DKPC-83017022',
    );
  });

  it('propagates 502/503/504/500 structured diagnostics into ImportNetworkFallbackError and keeps 403 permission denied distinct', async () => {
    const targetUrl = 'https://www.digikala.com/product/dkp-20672612/?variant_id=83017022';

    // 502 upstream blocked from Digikala
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
      response: {
        status: 502,
        data: {
          message: 'واکشی محصول توسط دیجی‌کالا مسدود شد',
          details: 'Cloudflare WAF returned 403 on server IP for dkp-20672612',
          attemptedStrategies: ['digikala_api_v2', 'digikala_html_next_data'],
        },
      },
    });

    let caught502: unknown;
    try {
      await ProductImportService.crawlFromUrl(targetUrl);
    } catch (e) {
      caught502 = e;
    }

    expect(caught502).toBeInstanceOf(ImportNetworkFallbackError);
    const err502 = caught502 as ImportNetworkFallbackError;
    expect(err502.statusCode).toBe(502);
    expect(err502.kind).toBe('upstream_blocked');
    expect(err502.directApiUrl).toBe('https://api.digikala.com/v2/product/20672612/');
    expect(err502.backendMessage).toBe('واکشی محصول توسط دیجی‌کالا مسدود شد');
    expect(err502.backendDetails).toContain('Cloudflare WAF returned 403');
    expect(err502.attemptedStrategies).toEqual(['digikala_api_v2', 'digikala_html_next_data']);
    expect(err502.message).toContain('واکشی محصول توسط دیجی‌کالا مسدود شد');
    expect(err502.message).toContain('Cloudflare WAF returned 403');
    expect(err502.message).toContain('digikala_api_v2');
    expect(err502.message).not.toContain('هنوز فعال نیست');

    // 500 internal error also propagates structured diagnostic without pretending route is unimplemented
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
      response: {
        status: 500,
        data: {
          message: 'Unexpected parser exception in backend',
          details: 'NullReferenceException in DigikalaScraperService',
          attemptedStrategies: ['digikala_api_v2'],
        },
      },
    });

    let caught500: unknown;
    try {
      await ProductImportService.crawlFromUrl(targetUrl);
    } catch (e) {
      caught500 = e;
    }
    expect(caught500).toBeInstanceOf(ImportNetworkFallbackError);
    const err500 = caught500 as ImportNetworkFallbackError;
    expect(err500.statusCode).toBe(500);
    expect(err500.kind).toBe('backend_error');
    expect(err500.message).toContain('Unexpected parser exception in backend');

    // 403 from our own API -> standard Error (permission denied), NOT ImportNetworkFallbackError
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          message: "Missing required permission 'catalog.products.write'",
        },
      },
    });

    let caught403: unknown;
    try {
      await ProductImportService.crawlFromUrl(targetUrl);
    } catch (e) {
      caught403 = e;
    }
    expect(caught403).toBeInstanceOf(Error);
    expect(caught403).not.toBeInstanceOf(ImportNetworkFallbackError);
    expect((caught403 as Error).message).toContain('catalog.products.write');
  });

  it('parses __NEXT_DATA__ JSON, __NEXT_DATA__ HTML pages, and JSON-LD fallback payloads in parseDigikalaV2Payload', () => {
    const source = parseExternalProductUrl(
      'https://www.digikala.com/product/dkp-20672612/?variant_id=83017022',
    );

    const nextDataPayload = {
      props: {
        pageProps: {
          dehydratedState: {
            queries: [
              {
                queryKey: ['recommendations'],
                state: { data: { items: [{ id: 1, title_fa: 'پیشنهاد دیگر' }] } },
              },
              {
                queryKey: ['pdp', 20672612],
                state: {
                  data: {
                    data: {
                      product: {
                        id: 20672612,
                        title_fa: 'گوشی موبایل شیائومی مدل Redmi Note 14',
                        title_en: 'Xiaomi Redmi Note 14',
                        status: 'marketable',
                        brand: {
                          title_fa: 'شیائومی',
                          title_en: 'Xiaomi',
                          logo: {
                            url: ['https://dkstatics-public.digikala.com/digikala-brands/xiaomi.png?w=180'],
                          },
                        },
                        category: { id: 11, title_fa: 'گوشی موبایل' },
                        images: {
                          main: {
                            url: ['https://dkstatics-public.digikala.com/digikala-products/rn14-main.jpg?x=1'],
                          },
                          list: [
                            { url: ['https://dkstatics-public.digikala.com/digikala-products/rn14-side.jpg?x=2'] },
                          ],
                        },
                        variants: [
                          {
                            id: 83017022,
                            sku: 'DKPC-83017022',
                            status: 'marketable',
                            color: { title: 'آبی یخی', hex_code: '#60a5fa' },
                            warranty: { title_fa: 'گارانتی ۱۸ ماهه تسک میران' },
                            price: { selling_price: 185_000_000, rrp_price: 192_000_000 },
                          },
                        ],
                      },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    };

    const parsedObj = parseDigikalaV2Payload(nextDataPayload, source, 'manual-paste');
    expect(parsedObj.titleFa).toBe('گوشی موبایل شیائومی مدل Redmi Note 14');
    expect(parsedObj.selectedOffer?.externalVariantId).toBe('83017022');
    expect(parsedObj.referencePriceIrt).toBe(18_500_000);
    expect(parsedObj.brand?.logoUrl).toBe(
      'https://dkstatics-public.digikala.com/digikala-brands/xiaomi.png',
    );

    const htmlWithNextData = `<!doctype html><html><head><title>Digikala</title></head><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
      nextDataPayload,
    )}</script></body></html>`;
    const parsedHtml = parseGenericHtmlOrJsonLd(htmlWithNextData, source, 'manual-paste');
    expect(parsedHtml.titleFa).toBe('گوشی موبایل شیائومی مدل Redmi Note 14');
    expect(parsedHtml.selectedOffer?.sku).toBe('DKPC-83017022');
    expect(parsedHtml.referencePriceIrt).toBe(18_500_000);

    // JSON-LD fallback passed directly to parseDigikalaV2Payload
    const jsonLdFallback = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'گوشی تست JSON-LD',
      image: ['https://dkstatics-public.digikala.com/digikala-products/ld-1.jpg?x=1'],
      brand: { '@type': 'Brand', name: 'شیائومی' },
      offers: {
        '@type': 'Offer',
        sku: '83017022',
        price: 185_000_000,
        priceCurrency: 'IRR',
        availability: 'https://schema.org/InStock',
      },
    };
    const parsedLd = parseDigikalaV2Payload(jsonLdFallback, source, 'backend');
    expect(parsedLd.titleFa).toBe('گوشی تست JSON-LD');
    expect(parsedLd.referencePriceIrt).toBe(18_500_000);
    expect(parsedLd.images[0].url).toBe(
      'https://dkstatics-public.digikala.com/digikala-products/ld-1.jpg',
    );
  });

  it('extracts and deduplicates gallery, brand logo, expert review images, and full Persian descriptions with pros/cons', () => {
    const source = parseExternalProductUrl('https://www.digikala.com/product/dkp-20672612/');
    const payload = parseDigikalaV2Payload(
      {
        status: 200,
        data: {
          product: {
            id: 20672612,
            title_fa: 'لپ‌تاپ ایسوس مدل Zenbook 14',
            status: 'marketable',
            brand: {
              id: 4,
              code: 'asus',
              title_fa: 'ایسوس',
              title_en: 'ASUS',
              logo: {
                url: ['https://dkstatics-public.digikala.com/digikala-brands/asus.png?x-oss-process=image/resize,w_200'],
              },
            },
            images: {
              main: {
                url: ['https://dkstatics-public.digikala.com/digikala-products/zb-main.jpg?x-oss-process=image/resize,w_800'],
              },
              list: [
                { url: ['https://dkstatics-public2.digikala.com/digikala-products/zb-main.jpg?x=2'] },
                { url: ['https://dkstatics-public.digikala.com/digikala-products/zb-side.jpg?w=600'] },
                { url: ['https://dkstatics-public.digikala.com/digikala-products/zb-side.jpg?w=300'] },
              ],
            },
            review: {
              description: '<p>معرفی کوتاه لپ‌تاپ سبک و قدرتمند ایسوس.</p>',
            },
            expert_reviews: {
              description:
                '<p>در بررسی تخصصی، کیفیت صفحه‌نمایش OLED بسیار چشمگیر است.</p><img src="https://dkstatics-public.digikala.com/digikala-review/rev-oled.jpg?x-oss-process=image/resize,w_700" alt="صفحه‌نمایش OLED" />',
              attributes: [
                { title: 'نقاط قوت', values: ['وزن بسیار سبک', 'نمایشگر OLED باکیفیت'] },
                { title: 'نقاط ضعف', values: ['عدم امکان ارتقای رم'] },
              ],
              review_sections: [
                {
                  title: 'طراحی و پورت‌ها',
                  image: {
                    url: ['https://dkstatics-public.digikala.com/digikala-review/rev-ports.jpg?w=800'],
                  },
                  sections: [
                    {
                      text: '<p>بدنه تمام فلزی با پورت تاندربولت ۴.</p><img src="https://dkstatics-public2.digikala.com/digikala-review/rev-oled.jpg?w=400" />',
                      image: {
                        url: ['https://dkstatics-public.digikala.com/digikala-review/rev-chassis.jpg?w=500'],
                      },
                    },
                  ],
                },
              ],
            },
            default_variant: {
              id: 83017022,
              status: 'marketable',
              price: { selling_price: 650_000_000 },
            },
          },
        },
      },
      source,
      'backend',
    );

    // Gallery images deduplicated by canonical path across subdomains & query params
    expect(payload.images.map((i) => i.url)).toEqual([
      'https://dkstatics-public.digikala.com/digikala-products/zb-main.jpg',
      'https://dkstatics-public.digikala.com/digikala-products/zb-side.jpg',
    ]);

    // Brand logo stripped of query params
    expect(payload.brand?.logoUrl).toBe(
      'https://dkstatics-public.digikala.com/digikala-brands/asus.png',
    );

    // Review images extracted from expert_reviews.description + review_sections + subsection HTML & deduplicated
    expect(payload.reviewImages?.map((i) => i.url)).toEqual([
      'https://dkstatics-public.digikala.com/digikala-review/rev-oled.jpg',
      'https://dkstatics-public.digikala.com/digikala-review/rev-ports.jpg',
      'https://dkstatics-public.digikala.com/digikala-review/rev-chassis.jpg',
    ]);

    // Full Persian description includes review.description + expert_reviews.description + pros/cons
    expect(payload.fullDescription).toContain('معرفی کوتاه لپ‌تاپ سبک و قدرتمند ایسوس.');
    expect(payload.fullDescription).toContain('کیفیت صفحه‌نمایش OLED بسیار چشمگیر است.');
    expect(payload.fullDescription).toContain('نقاط قوت:');
    expect(payload.fullDescription).toContain('وزن بسیار سبک');
    expect(payload.fullDescription).toContain('نقاط ضعف:');
    expect(payload.fullDescription).toContain('عدم امکان ارتقای رم');

    // ContentBlocks contain headings, paragraphs, pros/cons, and all unique review images
    const blockTexts = payload.contentBlocks.map((b) => b.text).filter(Boolean).join('\n');
    expect(blockTexts).toContain('معرفی کوتاه لپ‌تاپ سبک و قدرتمند ایسوس.');
    expect(blockTexts).toContain('کیفیت صفحه‌نمایش OLED بسیار چشمگیر است.');
    expect(blockTexts).toContain('نقاط قوت');
    expect(blockTexts).toContain('نقاط ضعف');
    expect(blockTexts).toContain('بدنه تمام فلزی با پورت تاندربولت ۴.');
    expect(
      payload.contentBlocks.filter((b) => b.type === 'image').map((b) => b.image),
    ).toEqual([
      'https://dkstatics-public.digikala.com/digikala-review/rev-oled.jpg',
      'https://dkstatics-public.digikala.com/digikala-review/rev-ports.jpg',
      'https://dkstatics-public.digikala.com/digikala-review/rev-chassis.jpg',
    ]);
  });

  it('batch re-hosts gallery and review images via /api/media/upload-batch-from-urls with per-image fallback and hotlink warnings', async () => {
    const img1 = 'https://dkstatics-public.digikala.com/digikala-products/p1.jpg';
    const img2 = 'https://dkstatics-public.digikala.com/digikala-review/r1.jpg';
    const img3 = 'https://dkstatics-public.digikala.com/digikala-review/r2.jpg';

    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(async (url, body: unknown) => {
      const rec = body as { imageUrl?: string };
      if (url === '/api/media/upload-batch-from-urls') {
        return {
          data: {
            results: [
              { sourceUrl: img1, url: 'images/products/p1.webp', success: true },
              { sourceUrl: img2, error: 'Timeout from CDN', success: false },
            ],
          },
        };
      }
      if (url === '/api/media/upload-from-url') {
        if (rec.imageUrl === img2) {
          return { data: { url: 'images/products/r1.webp' } };
        }
        throw new Error('CDN 403 Forbidden');
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('CORS blocked'));

    const batchRes = await ProductImportService.ingestRemoteImagesBatch([img1, img2, img3], 'product');

    expect(postSpy).toHaveBeenCalledWith(
      '/api/media/upload-batch-from-urls',
      expect.objectContaining({ imageUrls: [img1, img2, img3], entityType: 'product' }),
      expect.anything(),
    );
    expect(batchRes.byUrl[img1]).toMatchObject({
      rehosted: true,
      status: 'rehosted',
      url: 'images/products/p1.webp',
    });
    expect(batchRes.byUrl[img2]).toMatchObject({
      rehosted: true,
      status: 'rehosted',
      url: 'images/products/r1.webp',
    });
    expect(batchRes.byUrl[img3]).toMatchObject({
      rehosted: false,
      status: 'failed',
      url: img3,
    });
    expect(batchRes.byUrl[img3].error).toContain('CDN 403 Forbidden');
  });

  it('provisionAndBuildProductDraft re-hosts selected gallery and review images and warns on failed external hotlinks', async () => {
    const source = parseExternalProductUrl('https://www.digikala.com/product/dkp-20672612/?variant_id=83017022');
    const crawled = parseDigikalaV2Payload(
      {
        status: 200,
        data: {
          product: {
            id: 20672612,
            title_fa: 'هدفون تست',
            status: 'marketable',
            category: { id: 1, title_fa: 'هدفون' },
            brand: { id: 2, title_fa: 'سونی', title_en: 'Sony' },
            images: {
              main: { url: ['https://dkstatics-public.digikala.com/digikala-products/g1.jpg?x=1'] },
              list: [{ url: ['https://dkstatics-public.digikala.com/digikala-products/g2.jpg?x=1'] }],
            },
            expert_reviews: {
              description: '<p>نقد کامل</p><img src="https://dkstatics-public.digikala.com/digikala-review/rv1.jpg?x=1" />',
            },
            default_variant: {
              id: 83017022,
              sku: 'DKPC-83017022',
              status: 'marketable',
              price: { selling_price: 50_000_000 },
            },
          },
        },
      },
      source,
      'backend',
    );

    vi.spyOn(CategoryService, 'createCategory').mockResolvedValue({
      id: 10,
      name: 'هدفون',
      description: 'هدفون',
      createdAt: '2026-12-18',
    });
    vi.spyOn(BrandService, 'create').mockResolvedValue({
      id: 20,
      name: 'سونی',
      description: 'سونی',
      createdTime: '2026-12-18',
      categoryIds: [10],
    });
    vi.spyOn(AttributeService, 'getAll').mockResolvedValue([]);
    vi.spyOn(AttributeService, 'resolveCategoryAttributes').mockResolvedValue([]);
    vi.spyOn(TagService, 'getAllTags').mockResolvedValue([]);
    vi.spyOn(TagService, 'createTag').mockImplementation(async (req) => ({
      id: req.name,
      name: req.name,
      slug: req.name,
      productCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const g1 = 'https://dkstatics-public.digikala.com/digikala-products/g1.jpg';
    const g2 = 'https://dkstatics-public.digikala.com/digikala-products/g2.jpg';
    const rv1 = 'https://dkstatics-public.digikala.com/digikala-review/rv1.jpg';

    vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/api/media/upload-batch-from-urls') {
        return {
          data: {
            results: [
              { sourceUrl: g1, url: 'images/products/g1.webp', success: true },
              { sourceUrl: g2, error: 'Upstream 502', success: false },
              { sourceUrl: rv1, url: 'images/products/rv1.webp', success: true },
            ],
          },
        };
      }
      throw new Error('Upstream 502');
    });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('CORS blocked'));

    const res = await ProductImportService.provisionAndBuildProductDraft({
      crawled,
      categoryPlan: ProductImportService.resolveCategoryPlan(crawled.breadcrumbs, []),
      brandPlan: ProductImportService.resolveBrandPlan(crawled.brand, []),
      existingCategories: [],
      existingBrands: [],
      answers: {
        name: crawled.seoSuggestedTitleFa,
        description: crawled.fullDescription,
        status: 'active',
        availability: 'available',
        categoryMode: 'create_chain',
        brandMode: 'create_new',
        newBrandName: 'سونی',
        supplierMode: 'existing',
        existingSupplierId: 5,
        currency: 'IRT',
        inputQuantity: 3,
        costPrice: 4_000_000,
        sellingPrice: 5_000_000,
        quantityUnit: 'piece',
        reorderThreshold: 1,
        spaceId: 1,
        shelfId: 2,
        selectedImageUrls: [g1, g2],
        coverImageUrl: g1,
        rehostImagesToServer: true,
        includeVariants: true,
        includeContentBlocks: true,
        selectedTags: [],
        createMissingTags: false,
        plannedAttributes: [],
      },
    });

    expect(res.initialData.images).toEqual(['images/products/g1.webp', g2]);
    expect(res.initialData.coverImage).toBe('images/products/g1.webp');
    expect(res.initialData.contentBlocks?.find((b) => b.type === 'image')?.image).toBe(
      'images/products/rv1.webp',
    );
    expect(res.metadata.uploadedImagesCount).toBe(1);
    expect(res.metadata.rehostedReviewImagesCount).toBe(1);
    expect(res.metadata.fallbackExternalImagesCount).toBe(1);
    expect(res.metadata.failedImages).toEqual([{ url: g2, error: 'Upstream 502' }]);
    expect(res.metadata.warnings.some((w) => w.includes('انتقال 1 تصویر به سرور ناموفق بود'))).toBe(
      true,
    );
  });

  it('parses warranty duration/name, coerces empty Zod values to null without throwing, and normalizes warranty payloads', () => {
    expect(parseWarrantyInfo('گارانتی ۱۸ ماهه هما تلکام')).toEqual({
      warrantyName: 'گارانتی ۱۸ ماهه هما تلکام',
      warrantyDurationMonths: 18,
    });
    expect(parseWarrantyInfo('گارانتی شرکتی')).toEqual({
      warrantyName: 'گارانتی شرکتی',
      warrantyDurationMonths: null,
    });
    expect(parseWarrantyInfo('گارانتی ۲ ساله داریا')).toEqual({
      warrantyName: 'گارانتی ۲ ساله داریا',
      warrantyDurationMonths: 24,
    });
    expect(parseWarrantyInfo('بدون گارانتی')).toEqual({
      warrantyName: null,
      warrantyDurationMonths: null,
    });

    expect(formatWarrantyLabel('گارانتی داریا همراه', 18)).toBe('گارانتی داریا همراه (۱۸ ماه)');
    expect(formatWarrantyLabel('گارانتی ۱۸ ماهه الماس', 18)).toBe('گارانتی ۱۸ ماهه الماس');
    expect(formatWarrantyLabel(null, 12)).toBe('گارانتی ۱۲ ماهه');
    expect(formatWarrantyLabel('', null)).toBeNull();

    expect(warrantyDurationMonthsSchema.parse('')).toBeNull();
    expect(warrantyDurationMonthsSchema.parse('   ')).toBeNull();
    expect(warrantyDurationMonthsSchema.parse(null)).toBeNull();
    expect(warrantyDurationMonthsSchema.parse(undefined)).toBeNull();
    expect(warrantyDurationMonthsSchema.parse(Number.NaN)).toBeNull();
    expect(warrantyDurationMonthsSchema.parse('۱۸')).toBe(18);
    expect(warrantyDurationMonthsSchema.parse(24)).toBe(24);
    expect(warrantyDurationMonthsSchema.safeParse('abc').success).toBe(false);
    expect(warrantyDurationMonthsSchema.safeParse(-3).success).toBe(false);

    const normalized = normalizeProduct({
      id: 999,
      name: 'گوشی تست',
      description: 'تست',
      categoryId: 1,
      brandId: 2,
      supplierId: 3,
      status: 'active',
      availability: 'available',
      WarrantyName: 'گارانتی داریا همراه',
      WarrantyDurationMonths: 18,
      WarrantyLabel: 'گارانتی داریا همراه (۱۸ ماه)',
    } as unknown as Parameters<typeof normalizeProduct>[0]);
    expect(normalized.warrantyName).toBe('گارانتی داریا همراه');
    expect(normalized.warrantyDurationMonths).toBe(18);
    expect(normalized.warrantyLabel).toBe('گارانتی داریا همراه (۱۸ ماه)');
  });
});
