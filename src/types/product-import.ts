import { AttributeDataType, AttributeDefinition, ProductAttributeValue, ResolvedCategoryAttribute } from './attribute';
import { Brand } from './brand';
import { Category } from './category';
import {
  CreateProductRequest,
  ProductContentBlock,
  ProductDimension,
  ProductVariant,
  QuantityUnit,
} from './product';

export type ExternalPlatform =
  | 'digikala'
  | 'torob'
  | 'basalam'
  | 'tecnolife'
  | 'generic';

export type ImportFetchTransport =
  | 'backend'
  | 'dev-proxy'
  | 'direct-cors'
  | 'manual-paste';

export interface ParsedSourceUrl {
  rawUrl: string;
  normalizedUrl: string;
  platform: ExternalPlatform;
  platformLabel: string;
  externalProductId?: string;
  externalVariantId?: string;
}

export interface CrawledBreadcrumbNode {
  id?: string | number;
  title: string;
  uri?: string;
}

export interface CrawledBrandInfo {
  id?: string | number;
  nameFa: string;
  nameEn?: string;
  code?: string;
  logoUrl?: string;
  description?: string;
}

export interface CrawledImageItem {
  id: string;
  url: string;
  thumbnailUrl?: string;
  isMain?: boolean;
  caption?: string;
  source?: 'gallery' | 'review';
}

export interface CrawledVariantOffer {
  externalVariantId: string;
  sku?: string;
  title: string;
  colorName?: string;
  colorHex?: string;
  sizeName?: string;
  capacityName?: string;
  warrantyName?: string;
  warrantyDurationMonths?: number | null;
  sellerName?: string;
  sellerRating?: number;
  isOfficialSeller?: boolean;
  isBuyBoxWinner?: boolean;
  sellingPriceIrr?: number;
  rrpPriceIrr?: number;
  sellingPriceIrt: number;
  rrpPriceIrt?: number;
  currency?: 'IRT';
  sourceCurrency?: 'IRR' | string;
  discountPercent?: number;
  orderLimit?: number;
  isAvailable: boolean;
}

export interface CrawledSpecAttribute {
  id: string;
  groupTitle?: string;
  rawKey: string;
  normalizedKey: string;
  suggestedCode: string;
  rawValues: string[];
  joinedValue: string;
  inferredDataType: AttributeDataType;
  inferredUnit?: string;
  parsedInt?: number;
  parsedDecimal?: number;
  parsedBool?: boolean;
  selectOptions?: string[];
  isKeySpec: boolean;
  /** True if this row was already mapped into physical dimensions/weight. */
  isDimensionOrWeight?: boolean;
}

export interface CrawledProductPayload {
  source: ParsedSourceUrl;
  titleFa: string;
  titleEn?: string;
  seoSuggestedTitleFa: string;
  shortDescription: string;
  fullDescription: string;
  suggestedTags: string[];
  breadcrumbs: CrawledBreadcrumbNode[];
  brand: CrawledBrandInfo | null;
  images: CrawledImageItem[];
  reviewImages?: CrawledImageItem[];
  contentBlocks: ProductContentBlock[];
  dimensions: ProductDimension | null;
  variants: ProductVariant[];
  offers: CrawledVariantOffer[];
  selectedOffer: CrawledVariantOffer | null;
  referencePriceIrt: number;
  referenceRrpIrt?: number;
  referenceCurrency?: 'IRT';
  specifications: CrawledSpecAttribute[];
  sellerReference?: {
    name?: string;
    rating?: number;
    warranty?: string;
    warrantyDurationMonths?: number | null;
    isOfficial?: boolean;
    sku?: string;
    colorName?: string;
    colorHex?: string;
    variantId?: string;
  };
  marketableStatus: 'available' | 'out_of_stock' | 'unavailable';
  warnings: string[];
  fetchedVia: ImportFetchTransport;
}

export interface CategoryResolutionPlan {
  matchedCategory: Category | null;
  /** Ancestor-to-leaf category names that do not exist yet and should be created in order. */
  missingChain: string[];
  /** Existing category ID under which the first missing node should be attached (if partial match). */
  attachUnderCategoryId?: number;
  breadcrumbPreview: string;
}

export interface BrandResolutionPlan {
  matchedBrand: Brand | null;
  suggestedName: string;
  suggestedDescription: string;
  logoUrl?: string;
}

export type AttributeSyncAction =
  | 'already_bound'
  | 'bind_existing_global'
  | 'create_and_bind';

export interface PlannedCategoryAttributeItem {
  spec: CrawledSpecAttribute;
  selected: boolean;
  action: AttributeSyncAction;
  dataType: AttributeDataType;
  unit?: string;
  code: string;
  name: string;
  isRequired: boolean;
  isFilterable: boolean;
  existingGlobalDef?: AttributeDefinition;
  existingCategoryAttr?: ResolvedCategoryAttribute;
  /** True when an existing Select/MultiSelect definition needs a new AttributeOption appended. */
  needsOptionAppend?: boolean;
}

export type ImageRehostItemStatus = 'idle' | 'uploading' | 'rehosted' | 'failed';

export interface ImageRehostResult {
  sourceUrl: string;
  url: string;
  thumbUrl?: string;
  rehosted: boolean;
  status: 'rehosted' | 'failed';
  error?: string;
}

export interface ImportBackendErrorDetails {
  status?: number;
  message?: string;
  details?: string;
  attemptedStrategies?: string[];
  errorCode?: string;
  kind?: 'upstream_blocked' | 'backend_error' | 'endpoint_unavailable' | 'cors_blocked';
}

export interface OperatorImportAnswers {
  // Identity & SEO
  name: string;
  description: string;
  status: 'active' | 'inactive';
  availability: 'available' | 'unavailable' | 'discontinued' | 'draft' | 'out_of_stock';
  selectedOfferId?: string;
  warrantyName?: string | null;
  warrantyDurationMonths?: number | null;

  // Category
  categoryMode: 'existing' | 'create_chain';
  existingCategoryId?: number;

  // Brand
  brandMode: 'existing' | 'create_new';
  existingBrandId?: number;
  newBrandName?: string;

  // Supplier (must be chosen or created by Admin / Supporter / Supplier)
  supplierMode: 'existing' | 'quick_create';
  existingSupplierId?: number;
  quickSupplierName?: string;
  quickSupplierContact?: string;
  quickSupplierPhone?: string;

  // Pricing & Input Batch (answered by Admin / Supporter)
  currency: string;
  inputQuantity: number;
  costPrice: number;
  sellingPrice: number;
  batchNotes?: string;

  // Inventory & Warehouse (answered by Admin / Supporter)
  quantityUnit: QuantityUnit;
  reorderThreshold: number;
  spaceId: number;
  zoneId?: number;
  shelfId: number;

  // Media, Variants, Content & Attributes selection
  selectedImageUrls: string[];
  coverImageUrl: string;
  rehostImagesToServer: boolean;
  rehostedImageMap?: Record<string, string>;
  includeVariants: boolean;
  includeContentBlocks: boolean;
  selectedTags: string[];
  createMissingTags: boolean;
  plannedAttributes: PlannedCategoryAttributeItem[];
}

export interface ProductImportMetadata {
  sourceUrl: string;
  platformLabel: string;
  externalProductId?: string;
  externalVariantId?: string;
  createdCategories: string[];
  createdBrand?: string;
  createdSupplier?: string;
  syncedAttributesCount: number;
  uploadedImagesCount: number;
  rehostedReviewImagesCount?: number;
  fallbackExternalImagesCount: number;
  failedImages?: { url: string; error?: string }[];
  warnings: string[];
}

export interface ProvisionedProductImportResult {
  initialData: Partial<CreateProductRequest>;
  metadata: ProductImportMetadata;
}
