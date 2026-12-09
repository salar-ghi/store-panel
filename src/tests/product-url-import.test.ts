import { describe, it, expect, vi, beforeEach } from 'bun:test';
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
import { ProductImportService } from '@/services/product-import-service';
import { CategoryService } from '@/services/category-service';
import { BrandService } from '@/services/brand-service';
import { SupplierService } from '@/services/supplier-service';
import { AttributeService } from '@/services/attribute-service';
import { TagService } from '@/services/tag-service';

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
});
