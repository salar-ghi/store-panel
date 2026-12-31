import { useState, useEffect, useRef } from "react";
import { useForm, useFieldArray, type FieldPath, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Plus, X, Package, Trash2, ChevronRight, ChevronLeft, Check, AlertCircle, Wand2, Sparkles, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PersianDatePicker } from "@/components/ui/persian-datepicker";
import { ProductImageUpload } from "./ProductImageUpload";
import { SelectFields } from "./SelectFields";
import { ProductAttributeFields } from "@/components/products/ProductAttributeFields";
import { ProductAttributeValue, ResolvedCategoryAttribute } from "@/types/attribute";
import { AttributeService } from "@/services/attribute-service";
import { CategoryService } from "@/services/category-service";
import { valuesFromList, isValueEmpty, toPayload } from "@/lib/attribute-values";
import { ProductTagSelect } from "./ProductTagSelect";
import { ProductVariantEditor } from "./ProductVariantEditor";
import { ProductIntroEditor } from "./ProductIntroEditor";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { 
  CreateProductRequest, 
  ProductAttribute, 
  WeightUnit, 
  QuantityUnit, 
  DimensionUnit, 
  ProductStatus, 
  ProductAvailability,
  ProductVariant,
  SalesMode,
  ProductContentBlock,
} from "@/types/product";
import { ProductImportMetadata } from "@/types/product-import";
import { StorageService } from "@/services/storage-service";
import { formatDateOnly, parseDateOnly, resolveReorderLimit } from "@/services/product-service";
import { sanitizeImageUrls } from "@/lib/image-upload";
import { Warehouse, Scale, ShieldCheck } from "lucide-react";
import { StorageLocationPicker } from "./StorageLocationPicker";
import { PriceInput } from "@/components/ui/price-input";
import { formatPrice, formatPersianNumber } from "@/lib/format";
import {
  WARRANTY_DURATION_PRESETS,
  formatWarrantyLabel,
  warrantyDurationMonthsSchema,
} from "@/lib/warranty";

// Weight unit options
const weightUnits: { value: WeightUnit; label: string }[] = [
  { value: 'gram', label: 'گرم (g)' },
  { value: 'kilogram', label: 'کیلوگرم (kg)' },
  { value: 'mithqal', label: 'مثقال' },
  { value: 'ounce', label: 'اونس (oz)' },
  { value: 'pound', label: 'پوند (lb)' },
];

// Quantity unit options
const quantityUnits: { value: QuantityUnit; label: string }[] = [
  { value: 'piece', label: 'عدد' },
  { value: 'box', label: 'جعبه' },
  { value: 'pack', label: 'بسته' },
  { value: 'carton', label: 'کارتن' },
  { value: 'dozen', label: 'دوجین (۱۲ عدد)' },
  { value: 'pair', label: 'جفت' },
  { value: 'set', label: 'ست' },
  { value: 'liter', label: 'لیتر' },
  { value: 'milliliter', label: 'میلی‌لیتر' },
];

// Dimension unit options
const dimensionUnits: { value: DimensionUnit; label: string }[] = [
  { value: 'cm', label: 'سانتی‌متر (cm)' },
  { value: 'm', label: 'متر (m)' },
  { value: 'mm', label: 'میلی‌متر (mm)' },
  { value: 'inch', label: 'اینچ (in)' },
  { value: 'ft', label: 'فوت (ft)' },
];

// Currency options — one currency per product; every price input in the
// pricing step uses this same unit so labels never contradict each other.
const currencies = [
  { value: 'IRT', label: 'تومان ایران (IRT)', short: 'تومان' },
  { value: 'IRR', label: 'ریال ایران (IRR)', short: 'ریال' },
  { value: 'USD', label: 'دلار آمریکا (USD)', short: 'دلار' },
  { value: 'EUR', label: 'یورو (EUR)', short: 'یورو' },
  { value: 'GBP', label: 'پوند (GBP)', short: 'پوند' },
  { value: 'AED', label: 'درهم امارات (AED)', short: 'درهم' },
];

const currencyShort = (code?: string) =>
  currencies.find((c) => c.value === (code || 'IRT'))?.short || 'تومان';


// Status options
const statusOptions: { value: ProductStatus; label: string; description: string }[] = [
  { value: 'active', label: 'فعال', description: 'محصول قابل فروش و نمایش است' },
  { value: 'inactive', label: 'غیرفعال', description: 'محصول موقتاً غیرفعال است' },
];

// Availability options
const availabilityOptions: { value: ProductAvailability; label: string; description: string }[] = [
  { value: 'available', label: 'موجود', description: 'محصول در دسترس است' },
  { value: 'unavailable', label: 'ناموجود', description: 'موقتاً ناموجود' },
  { value: 'out_of_stock', label: 'تمام شده', description: 'موجودی صفر شده' },
  { value: 'discontinued', label: 'متوقف شده', description: 'تولید متوقف شده' },
  { value: 'draft', label: 'پیش‌نویس', description: 'در حال آماده‌سازی' },
];

const dimensionSchema = z.object({
  length: z.coerce.number().nonnegative({ message: "طول باید عدد مثبت باشد." }),
  width: z.coerce.number().nonnegative({ message: "عرض باید عدد مثبت باشد." }),
  height: z.coerce.number().nonnegative({ message: "ارتفاع باید عدد مثبت باشد." }),
  weight: z.coerce.number().nonnegative({ message: "وزن باید عدد مثبت باشد." }),
  dimensionUnit: z.enum(['cm', 'm', 'mm', 'inch', 'ft']),
  weightUnit: z.enum(['gram', 'kilogram', 'mithqal', 'ounce', 'pound']),
});

const stockSchema = z.object({
  quantity: z.coerce.number().nonnegative({ message: "تعداد باید عدد غیرمنفی باشد." }),
  reorderThreshold: z.coerce.number().int().nonnegative({ message: "حد سفارش مجدد باید عدد صحیح غیرمنفی باشد." }),
  spaceId: z.coerce.number({ error: "لطفا فضای ذخیره‌سازی را انتخاب کنید." }).int().positive({ message: "لطفا فضای ذخیره‌سازی را انتخاب کنید." }),
  zoneId: z.coerce.number().int().nullable().optional(),
  shelfId: z.coerce.number({ error: "لطفا قفسه را انتخاب کنید." }).int().positive({ message: "لطفا قفسه را انتخاب کنید." }),
  quantityUnit: z.enum(['piece', 'box', 'pack', 'carton', 'dozen', 'pair', 'set', 'liter', 'milliliter']),
});

const priceSchema = z.object({
  id: z.coerce.number().optional(),
  batchNumber: z.string().nullable().optional(),
  amount: z.coerce.number().nonnegative({ message: "قیمت فروش باید عدد غیرمنفی باشد." }),
  costPrice: z.coerce.number().nonnegative({ message: "قیمت خرید باید عدد غیرمنفی باشد." }),
  currency: z.string().nullable().optional(),
  pricingTier: z.enum(['retail', 'wholesale', 'discount', 'premium']),
  effectiveDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  quantity: z.coerce.number().nonnegative({ message: "تعداد وارده باید عدد غیرمنفی باشد." }),
  soldQuantity: z.coerce.number().nonnegative().nullable().optional(),
  notes: z.string().nullable().optional(),
});

const salesUnitSchema = z.object({
  mode: z.enum(['piece', 'weight', 'both']).default('piece'),
  weightUnit: z.enum(['gram', 'kilogram', 'mithqal', 'ounce', 'pound']).nullable().optional(),
  pricePerWeightUnit: z.coerce.number().nonnegative().nullable().optional(),
  packWeight: z.coerce.number().nonnegative().nullable().optional(),
  packLabel: z.string().nullable().optional(),
}).nullable().optional();

const formSchema = z.object({
  name: z.string().min(2, { message: "نام محصول باید حداقل ۲ کاراکتر باشد." }),
  description: z
    .string()
    .max(400, { message: "خلاصه کوتاه محصول نباید بیشتر از ۴۰۰ کاراکتر باشد." })
    .nullable()
    .optional(),
  categoryId: z.coerce.number({ error: "لطفا دسته‌بندی را انتخاب کنید." }).int().positive({ message: "لطفا دسته‌بندی را انتخاب کنید." }),
  brandId: z.coerce.number({ error: "لطفا برند را انتخاب کنید." }).int().positive({ message: "لطفا برند را انتخاب کنید." }),
  supplierId: z.coerce.number({ error: "لطفا تأمین‌کننده را انتخاب کنید." }).int().positive({ message: "لطفا تأمین‌کننده را انتخاب کنید." }),
  images: z.array(z.string()).nullable().optional(),
  tags: z.array(z.string()).nullable().optional(),
  reorderLevel: z.coerce.number().int().nonnegative().nullable().optional(),
  location: z.string().nullable().optional(),
  status: z.enum(['active', 'inactive']).nullable().optional(),
  availability: z.enum(['available', 'unavailable', 'discontinued', 'draft', 'out_of_stock']).nullable().optional(),
  dimensions: dimensionSchema.nullable().optional(),
  stock: stockSchema.nullable().optional(),
  currency: z.string().min(1, { message: "لطفا واحد پول را انتخاب کنید." }).default('IRT'),
  hasExpirationDate: z.boolean().default(false),
  prices: z.array(priceSchema).nullable().optional(),
  attributes: z.array(
    z.object({
      key: z.string().min(1, { message: "نام ویژگی نمی‌تواند خالی باشد." }),
      value: z.string().min(1, { message: "مقدار ویژگی نمی‌تواند خالی باشد." })
    })
  ).nullable().optional(),
  pricingStrategy: z.enum(['fifo', 'latest', 'average']).nullable().optional(),
  salesUnit: salesUnitSchema,
  warrantyName: z
    .string()
    .max(150, { message: "نام گارانتی نباید بیشتر از ۱۵۰ کاراکتر باشد." })
    .nullable()
    .optional(),
  warrantyDurationMonths: warrantyDurationMonthsSchema,
});


type FormData = z.infer<typeof formSchema>;

interface ProductFormProps {
  onSubmit: (data: CreateProductRequest) => void | Promise<unknown>;
  initialData?: Partial<CreateProductRequest>;
  initialNames?: {
    brandName?: string;
    supplierName?: string;
    spaceName?: string;
    zoneName?: string;
    shelfCode?: string;
  };
  isEditMode?: boolean;
  isSubmitting?: boolean;
  importMetadata?: ProductImportMetadata | null;
  onOpenSmartImport?: () => void;
}

export function ProductForm({
  onSubmit,
  initialData,
  initialNames,
  isEditMode = false,
  isSubmitting = false,
  importMetadata,
  onOpenSmartImport,
}: ProductFormProps) {
  const [internalSubmitting, setInternalSubmitting] = useState(false);
  const submitLockRef = useRef<boolean>(false);
  const submitting = Boolean(isSubmitting || internalSubmitting);
  const [productImages, setProductImages] = useState<string[]>(() =>
    sanitizeImageUrls(initialData?.images || [])
  );
  const [coverImage, setCoverImage] = useState<string>(() => {
    const initialList = sanitizeImageUrls(initialData?.images || []);
    const rawCover = typeof initialData?.coverImage === "string" ? initialData.coverImage.trim() : "";
    return rawCover || initialList[0] || "";
  });
  const [selectedTags, setSelectedTags] = useState<string[]>(initialData?.tags || []);
  const [attributes, setAttributes] = useState<ProductAttribute[]>(initialData?.attributes || []);
  const [variants, setVariants] = useState<ProductVariant[]>(initialData?.variants || []);
  const [activeTab, setActiveTab] = useState("basic");
  const [attributeValues, setAttributeValues] = useState<Record<number, ProductAttributeValue>>(
    valuesFromList(initialData?.attributeValues)
  );
  const hasEditedAttributesRef = useRef(false);
  const [invalidAttributeIds, setInvalidAttributeIds] = useState<number[]>([]);
  const [contentBlocks, setContentBlocks] = useState<ProductContentBlock[]>(
    initialData?.contentBlocks || []
  );

  useEffect(() => {
    if (
      !hasEditedAttributesRef.current &&
      Object.keys(attributeValues).length === 0 &&
      initialData?.attributeValues &&
      initialData.attributeValues.length > 0
    ) {
      setAttributeValues(valuesFromList(initialData.attributeValues));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData?.attributeValues]);

  const {
    data: spaces = [],
    isError: isSpacesError,
    refetch: refetchSpaces,
  } = useQuery({
    queryKey: ['storage', 'spaces'],
    queryFn: () => StorageService.getSpaces(),
    staleTime: 5 * 60_000,
    refetchOnMount: (query) => query.state.status !== "error",
  });

  const { data: allCategories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: CategoryService.getAllCategories,
    staleTime: 5 * 60_000,
    refetchOnMount: (query) => query.state.status !== "error",
  });


  const initialHasExpirationDate =
    Boolean(initialData?.hasExpirationDate) ||
    Boolean(initialData?.prices?.some((p) => Boolean(parseDateOnly(p.expiryDate))));

  const resolvedReorderInitial = resolveReorderLimit(
    initialData?.stock?.reorderThreshold,
    initialData?.reorderLevel,
  );

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema) as Resolver<FormData>,
    defaultValues: {
      name: initialData?.name || "",
      description: initialData?.description || "",
      categoryId: initialData?.categoryId || undefined,
      brandId: initialData?.brandId || undefined,
      supplierId: initialData?.supplierId || undefined,
      images: initialData?.images || [],
      tags: initialData?.tags || [],
      reorderLevel: resolvedReorderInitial,
      location: initialData?.location || "",
      status: initialData?.status || 'active',
      availability: initialData?.availability || 'draft',
      dimensions: initialData?.dimensions || {
        length: 0,
        width: 0,
        height: 0,
        weight: 0,
        dimensionUnit: "cm",
        weightUnit: "gram"
      },
      stock: initialData?.stock ? {
        quantity: initialData.stock.quantity ?? 0,
        reorderThreshold: resolvedReorderInitial,
        spaceId: initialData.stock.spaceId ?? initialData.stock.warehouseId ?? 0,
        zoneId: initialData.stock.zoneId ?? undefined,
        shelfId: initialData.stock.shelfId ?? 0,
        quantityUnit: initialData.stock.quantityUnit ?? "piece",
      } : {
        quantity: 0,
        reorderThreshold: resolvedReorderInitial,
        spaceId: 0,
        zoneId: undefined,
        shelfId: 0,
        quantityUnit: "piece",
      },
      currency: initialData?.prices?.[0]?.currency || 'IRT',
      hasExpirationDate: initialHasExpirationDate,
      prices: initialData?.prices && initialData.prices.length > 0
        ? initialData.prices.map((p) => ({
            id: p.id,
            batchNumber: p.batchNumber ?? "",
            amount: Number(p.amount) || 0,
            costPrice: Number(p.costPrice) || 0,
            currency: p.currency || "IRT",
            pricingTier: p.pricingTier || "retail",
            effectiveDate: p.effectiveDate ?? "",
            expiryDate: p.expiryDate ?? null,
            quantity: Number(p.quantity) || 0,
            soldQuantity: Number(p.soldQuantity) || 0,
            notes: p.notes ?? "",
          }))
        : [{
            batchNumber: `BATCH-${Date.now()}`,
            amount: 0,
            costPrice: 0,
            currency: "IRT",
            pricingTier: "retail",
            effectiveDate: new Date().toISOString().split('T')[0],
            expiryDate: null,
            quantity: 0,
            soldQuantity: 0,
            notes: ""
          }],
      attributes: (initialData?.attributes || []).filter((a) => a?.key?.trim() && a?.value?.trim()),
      pricingStrategy: initialData?.pricingStrategy || 'fifo',
      salesUnit: initialData?.salesUnit || { mode: 'piece', weightUnit: 'kilogram' },
      warrantyName: initialData?.warrantyName ?? "",
      warrantyDurationMonths: initialData?.warrantyDurationMonths ?? null,
    },
  });

  const { fields: priceFields, append: appendPrice, remove: removePrice } = useFieldArray({
    control: form.control,
    name: "prices"
  });

  const selectedCategoryId = form.watch("categoryId");
  const hasExpirationDate = form.watch("hasExpirationDate");
  const currency = form.watch("currency") || 'IRT';
  const currencyLabel = currencyShort(currency);

  // Category attributes (incl. inherited) — used for validation on the last step
  const { data: categoryAttributes = [] } = useQuery<ResolvedCategoryAttribute[]>({
    queryKey: ["category-attributes", selectedCategoryId],
    queryFn: () => AttributeService.resolveCategoryAttributes(selectedCategoryId!, allCategories),
    enabled: !!selectedCategoryId && allCategories.length > 0,
  });

  const requiredAttributes = categoryAttributes.filter(
    (a) => a.isRequired ?? a.attributeDefinition.isRequired
  );
  const missingAttributes = requiredAttributes.filter((a) =>
    isValueEmpty(a.attributeDefinition.dataType, attributeValues[a.attributeDefinitionId])
  );


  const handleSubmit = async (data: FormData) => {
    const resolvedHasExpirationDate = Boolean(data.hasExpirationDate);
    if (!resolvedHasExpirationDate && data.prices?.length) {
      data.prices.forEach((_, idx) => {
        form.setValue(`prices.${idx}.expiryDate`, null, {
          shouldDirty: false,
          shouldValidate: false,
        });
      });
    }

    const sanitizedImages = sanitizeImageUrls(productImages);
    const trimmedCover = typeof coverImage === "string" ? coverImage.trim() : "";
    const resolvedCover = trimmedCover && sanitizedImages.includes(trimmedCover)
      ? trimmedCover
      : sanitizedImages[0];

    const normalizedWarrantyName = data.warrantyName?.trim() || null;
    const normalizedWarrantyMonths =
      typeof data.warrantyDurationMonths === "number" &&
      Number.isFinite(data.warrantyDurationMonths) &&
      data.warrantyDurationMonths > 0
        ? Math.trunc(data.warrantyDurationMonths)
        : null;
    const warrantyLabel = formatWarrantyLabel(
      normalizedWarrantyName,
      normalizedWarrantyMonths,
    );

    const productData: CreateProductRequest = {
      name: data.name,
      description: (data.description || "").trim(),
      categoryId: data.categoryId,
      brandId: data.brandId,
      supplierId: data.supplierId,
      images: sanitizedImages,
      coverImage: resolvedCover,
      tags: selectedTags,
      attributes: attributes,
      attributeValues: categoryAttributes.length
        ? toPayload(categoryAttributes, attributeValues)
        : Object.values(attributeValues).filter(
            (v) =>
              v.stringValue != null ||
              v.intValue != null ||
              v.decimalValue != null ||
              v.boolValue != null ||
              v.dateValue != null ||
              v.attributeOptionId != null ||
              (v.attributeOptionIds && v.attributeOptionIds.length > 0)
          ),
      location: data.location || undefined,
      reorderLevel: data.stock?.reorderThreshold ?? data.reorderLevel ?? 0,
      status: data.status || 'active',
      availability: data.availability || 'available',
      dimensions: data.dimensions ? {
        length: data.dimensions.length,
        width: data.dimensions.width,
        height: data.dimensions.height,
        weight: data.dimensions.weight,
        dimensionUnit: data.dimensions.dimensionUnit,
        weightUnit: data.dimensions.weightUnit,
      } : undefined,
      stock: data.stock ? {
        quantity: data.stock.quantity,
        reorderThreshold: data.stock.reorderThreshold,
        spaceId: data.stock.spaceId,
        zoneId: data.stock.zoneId ?? undefined,
        shelfId: data.stock.shelfId,
        quantityUnit: data.stock.quantityUnit,
      } : undefined,
      prices: data.prices ? data.prices.map(price => ({
        ...(price.id != null ? { id: price.id } : {}),
        batchNumber: price.batchNumber ?? undefined,
        amount: price.amount,
        costPrice: price.costPrice,
        currency: data.currency || 'IRT',
        pricingTier: price.pricingTier,
        effectiveDate: price.effectiveDate || new Date().toISOString().split('T')[0],
        expiryDate: resolvedHasExpirationDate ? (price.expiryDate || null) : null,
        quantity: price.quantity,
        soldQuantity: price.soldQuantity || 0,
        notes: price.notes ?? undefined,
      })) : undefined,
      variants: variants.length > 0 ? variants : undefined,
      contentBlocks: contentBlocks.length
        ? contentBlocks.map((b, i) => ({ ...b, sortOrder: i }))
        : undefined,
      pricingStrategy: data.pricingStrategy ?? undefined,
      hasExpirationDate: resolvedHasExpirationDate,
      salesUnit: data.salesUnit
        ? {
            mode: data.salesUnit.mode ?? 'piece',
            weightUnit: data.salesUnit.weightUnit ?? undefined,
            pricePerWeightUnit: data.salesUnit.pricePerWeightUnit ?? undefined,
            packWeight: data.salesUnit.packWeight ?? undefined,
            packLabel: data.salesUnit.packLabel ?? undefined,
          }
        : undefined,
      warrantyName: normalizedWarrantyName,
      warrantyDurationMonths: normalizedWarrantyMonths,
      warrantyLabel,
    };
    
    await onSubmit(productData);
  };

  const handleAddAttribute = () => {
    setAttributes([...attributes, { key: "", value: "" }]);
  };

  const handleRemoveAttribute = (index: number) => {
    const newAttributes = [...attributes];
    newAttributes.splice(index, 1);
    setAttributes(newAttributes);
  };

  const handleAttributeChange = (index: number, field: 'key' | 'value', value: string) => {
    const newAttributes = [...attributes];
    newAttributes[index][field] = value;
    setAttributes(newAttributes);
  };

  const handleAddPriceBatch = () => {
    appendPrice({
      batchNumber: `BATCH-${Date.now()}`,
      amount: 0,
      costPrice: 0,
      currency: form.getValues("currency") || "IRT",
      pricingTier: "retail",
      effectiveDate: new Date().toISOString().split('T')[0],
      expiryDate: form.getValues("hasExpirationDate") ? "" : null,
      quantity: 0,
      soldQuantity: 0,
      notes: ""
    });
  };

  const watchedPrices = form.watch("prices");
  const watchedStockSpaceId = Number(form.watch("stock.spaceId") || 0);
  const watchedStockShelfId = Number(form.watch("stock.shelfId") || 0);
  const watchedSupplierId = Number(form.watch("supplierId") || 0);
  const firstBatchCost = Number(watchedPrices?.[0]?.costPrice || 0);
  const firstBatchQty = Number(watchedPrices?.[0]?.quantity || 0);
  const needsPricingOperatorReview = firstBatchCost <= 0 || firstBatchQty <= 0;
  const needsWarehouseOperatorReview = watchedStockSpaceId <= 0 || watchedStockShelfId <= 0;
  const getTotalStock = () => {
    return (watchedPrices || []).reduce(
      (sum, p) => sum + (Number(p?.quantity) || 0) - (Number(p?.soldQuantity) || 0),
      0,
    );
  };

  // Keep stock.quantity in lockstep with the sum of batch quantities (single source of truth)
  useEffect(() => {
    const total = getTotalStock();
    if (form.getValues("stock.quantity") !== total) {
      form.setValue("stock.quantity", total, { shouldValidate: false, shouldDirty: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(watchedPrices)]);


  // ---- Wizard step configuration ----
  type StepKey = "basic" | "content" | "inventory" | "dimensions" | "pricing" | "variants" | "attributes";
  const steps: {
    key: StepKey;
    label: string;
    fields: (keyof FormData | string)[];
  }[] = [
    {
      key: "basic",
      label: "اطلاعات اولیه",
      fields: ["name", "description", "warrantyName", "warrantyDurationMonths", "categoryId", "brandId", "supplierId", "status", "availability"],
    },
    { key: "content", label: "معرفی محصول", fields: [] },
    {
      key: "pricing",
      label: "قیمت و سری ورود",
      fields: ["prices"],
    },
    {
      key: "inventory",
      label: "موجودی و انبار",
      fields: ["stock.quantityUnit", "stock.reorderThreshold", "stock.spaceId", "stock.shelfId"],
    },
    {
      key: "dimensions",
      label: "ابعاد و وزن",
      fields: [
        "dimensions.length", "dimensions.width", "dimensions.height", "dimensions.weight",
        "dimensions.dimensionUnit", "dimensions.weightUnit",
      ],
    },
    { key: "variants", label: "متغیرها", fields: [] },
    { key: "attributes", label: "ویژگی‌ها", fields: [] },
  ];

  const currentStepIndex = steps.findIndex((s) => s.key === activeTab);
  const isLastStep = currentStepIndex === steps.length - 1;
  const isFirstStep = currentStepIndex === 0;

  const goToStep = (key: StepKey) => setActiveTab(key);

  const handleValidationFailure = (error: unknown) => {
    const maybeIssues = (
      error as { issues?: Array<{ path?: Array<PropertyKey>; message?: string }> } | null | undefined
    )?.issues;

    if (Array.isArray(maybeIssues) && maybeIssues.length > 0) {
      const messages: string[] = [];
      let firstBadStep: (typeof steps)[number] | undefined;

      maybeIssues.forEach((issue) => {
        const path = Array.isArray(issue.path) ? issue.path.map(String).join(".") : "";
        const message = issue.message || "مقدار واردشده نامعتبر است.";
        if (path) {
          form.setError(path as FieldPath<FormData>, { type: "manual", message });
          if (!firstBadStep) {
            firstBadStep = steps.find((s) =>
              s.fields.some((f) => path === f || path.startsWith(`${f}.`))
            );
          }
        }
        messages.push(message);
      });

      if (firstBadStep) {
        setActiveTab(firstBadStep.key);
      }

      toast.error(
        firstBadStep
          ? `فیلدهای ضروری در مرحله «${firstBadStep.label}» تکمیل نشده است`
          : "خطا در اعتبارسنجی اطلاعات محصول",
        {
          description: messages.slice(0, 3).join(" • ") || "لطفاً موارد قرمز رنگ را اصلاح کنید.",
        },
      );
      return;
    }

    toast.error("خطا در اعتبارسنجی اطلاعات محصول", {
      description:
        error instanceof Error && error.message
          ? error.message
          : "لطفاً فیلدهای فرم را بررسی و دوباره تلاش کنید.",
    });
  };

  const handleNext = async () => {
    const step = steps[currentStepIndex];
    if (!step || currentStepIndex >= steps.length - 1) return;
    const fields = step.fields as any[];
    try {
      const valid = fields.length === 0 ? true : await form.trigger(fields, { shouldFocus: true });
      if (!valid) {
        const errs = form.formState.errors as any;
        const missing: string[] = [];
        fields.forEach((f) => {
          const path = String(f).split(".");
          let cur: any = errs;
          for (const p of path) cur = cur?.[p];
          if (cur?.message) missing.push(cur.message);
        });
        toast.error(`لطفاً فیلدهای ضروری «${step.label}» را تکمیل کنید`, {
          description: missing.slice(0, 3).join(" • ") || "برخی فیلدها نامعتبر هستند.",
        });
        return;
      }
      setActiveTab(steps[currentStepIndex + 1].key);
    } catch (err) {
      handleValidationFailure(err);
    }
  };

  const handlePrev = () => {
    if (!isFirstStep) setActiveTab(steps[currentStepIndex - 1].key);
  };

  const collectErrorEntries = (obj: unknown, prefix = ""): Array<{ path: string; message: string }> => {
    if (!obj || typeof obj !== "object") return [];
    const out: Array<{ path: string; message: string }> = [];
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      const rec = v as Record<string, unknown>;
      const nextPath = prefix ? `${prefix}.${k}` : k;
      if (typeof rec.message === "string" && rec.message) {
        out.push({ path: nextPath, message: rec.message });
      } else {
        out.push(...collectErrorEntries(rec, nextPath));
      }
    }
    return out;
  };

  // Validate every step before final submit
  const submitForm = form.handleSubmit(handleSubmit, (errors) => {
    const entries = collectErrorEntries(errors);
    const firstBadStep = steps.find((s) =>
      s.fields.some((f) => {
        const path = String(f).split(".");
        let cur: any = errors;
        for (const p of path) cur = cur?.[p];
        return !!cur;
      })
    );
    const detailText =
      entries
        .slice(0, 4)
        .map((e) => `${e.message} (${e.path})`)
        .join(" • ") || "لطفاً موارد قرمز رنگ را اصلاح کنید.";

    if (firstBadStep) {
      setActiveTab(firstBadStep.key);
      toast.error(`فیلدهای ضروری در مرحله «${firstBadStep.label}» تکمیل نشده است`, {
        description: detailText,
      });
    } else {
      toast.error("خطا در اعتبارسنجی اطلاعات محصول", {
        description: detailText,
      });
    }
  });

  /**
   * Submission happens ONLY from the explicit final button (and only when the
   * category's required attributes are filled). Native form submit is blocked
   * so pressing Enter or landing on the last step never fires a request.
   */
  const handleFinalSubmit = async (e?: React.BaseSyntheticEvent) => {
    e?.preventDefault();
    if (submitLockRef.current || isSubmitting) return;
    if (activeTab !== "attributes") {
      setActiveTab("attributes");
      return;
    }
    if (missingAttributes.length > 0) {
      setInvalidAttributeIds(missingAttributes.map((a) => a.attributeDefinitionId));
      toast.error("ویژگی‌های الزامی این دسته‌بندی تکمیل نشده است", {
        description: missingAttributes
          .map((a) => a.attributeDefinition.name)
          .slice(0, 4)
          .join(" • "),
      });
      return;
    }
    setInvalidAttributeIds([]);
    submitLockRef.current = true;
    setInternalSubmitting(true);
    try {
      await submitForm(e);
    } catch (err) {
      handleValidationFailure(err);
    } finally {
      submitLockRef.current = false;
      setInternalSubmitting(false);
    }
  };


  return (
    <Form {...form}>
      <form
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          // never submit on Enter — only the explicit final button submits
          if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "TEXTAREA") {
            e.preventDefault();
          }
        }}
        className="space-y-6"
        dir="rtl"
      >
        {/* Smart URL Import Callout / 7-Tab Import Readiness Banner */}
        {!isEditMode && !importMetadata && onOpenSmartImport && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3">
            <div className="flex items-center gap-2.5 text-xs">
              <div className="h-8 w-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Wand2 className="h-4 w-4" />
              </div>
              <div>
                <p className="font-semibold text-foreground">
                  ثبت سریع محصول از لینک دیجی‌کالا و سایر پلتفرم‌ها
                </p>
                <p className="text-muted-foreground mt-0.5">
                  استخراج خودکار مشخصات، تصاویر، تنوع‌ها، دسته‌بندی، برند و کلید ویژگی‌ها بدون تایپ دستی
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenSmartImport}
              className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10 shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              تکمیل خودکار از لینک
            </Button>
          </div>
        )}

        {importMetadata && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-primary shrink-0" />
                <span className="font-semibold text-foreground">
                  پیش‌نویس هوشمند از {importMetadata.platformLabel}
                </span>
                {importMetadata.createdCategories.length > 0 && (
                  <Badge variant="secondary" className="text-[10px]">
                    + دسته‌بندی: {importMetadata.createdCategories.join(" › ")}
                  </Badge>
                )}
                {importMetadata.createdBrand && (
                  <Badge variant="secondary" className="text-[10px]">
                    + برند: {importMetadata.createdBrand}
                  </Badge>
                )}
                {importMetadata.createdSupplier && (
                  <Badge variant="secondary" className="text-[10px]">
                    + تأمین‌کننده: {importMetadata.createdSupplier}
                  </Badge>
                )}
                {importMetadata.syncedAttributesCount > 0 && (
                  <Badge variant="outline" className="text-[10px]">
                    {formatPersianNumber(importMetadata.syncedAttributesCount)} ویژگی همگام‌شده
                  </Badge>
                )}
              </div>
              {onOpenSmartImport && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onOpenSmartImport}
                  className="h-7 px-2 text-[11px] text-primary"
                >
                  واکشی لینک دیگر
                </Button>
              )}
            </div>

            {/* Actionable checklist for operator-required tabs */}
            {(needsPricingOperatorReview ||
              needsWarehouseOperatorReview ||
              !watchedSupplierId ||
              missingAttributes.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-primary/15">
                <span className="text-muted-foreground font-medium">نیازمند بررسی ادمین/پشتیبان:</span>
                {!watchedSupplierId && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("basic")}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/25"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    انتخاب تأمین‌کننده (تب ۱)
                  </button>
                )}
                {needsPricingOperatorReview && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("pricing")}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/25"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    تعداد وارده و قیمت خرید (تب ۳)
                  </button>
                )}
                {needsWarehouseOperatorReview && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("inventory")}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/25"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    انتخاب فضا و قفسه انبار (تب ۴)
                  </button>
                )}
                {missingAttributes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("attributes")}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/25"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {formatPersianNumber(missingAttributes.length)} ویژگی الزامی دسته‌بندی (تب ۷)
                  </button>
                )}
              </div>
            )}

            {(importMetadata.fallbackExternalImagesCount > 0 || importMetadata.warnings.length > 0) && (
              <div className="space-y-1 pt-1.5 border-t border-amber-500/25">
                {importMetadata.fallbackExternalImagesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("basic")}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/25"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {formatPersianNumber(importMetadata.fallbackExternalImagesCount)} تصویر با لینک خارجی ثبت شده (در تب ۱ یا ۲ بازبینی کنید)
                  </button>
                )}
                {importMetadata.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Enterprise stepper */}
        <div className="sticky top-0 z-10 -mx-6 px-6 pt-1 pb-2 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="rounded-lg border bg-card">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">مرحله</span>
              <span className="font-semibold text-foreground">{currentStepIndex + 1}</span>
              <span className="text-muted-foreground">از {steps.length}</span>
              <span className="mx-2 text-border">|</span>
              <span className="font-medium text-foreground">{steps[currentStepIndex].label}</span>
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {Math.round(((currentStepIndex + 1) / steps.length) * 100)}%
            </div>
          </div>
          <div className="h-0.5 bg-muted">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${((currentStepIndex + 1) / steps.length) * 100}%` }}
            />
          </div>
        </div>
        </div>


        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as StepKey)} className="w-full" dir="rtl">
          <TabsList className="grid grid-cols-7 mb-6 h-auto bg-muted/40 p-1">
            {steps.map((s, idx) => {
              const done = idx < currentStepIndex;
              const active = idx === currentStepIndex;
              return (
                <TabsTrigger
                  key={s.key}
                  value={s.key}
                  className="gap-1.5 py-2 data-[state=active]:bg-background data-[state=active]:shadow-sm"
                >
                  <span
                    className={
                      "inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold transition-colors " +
                      (active
                        ? "bg-primary text-primary-foreground"
                        : done
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground")
                    }
                  >
                    {done ? <Check className="h-3 w-3" /> : idx + 1}
                  </span>
                  <span className="hidden sm:inline text-xs">{s.label}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {/* Tab 1: Basic Info (kept mounted so local blob previews & active uploads survive step switches) */}
          <TabsContent value="basic" forceMount className="space-y-5 data-[state=inactive]:hidden">
            {/* Section: Identity */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  اطلاعات شناسایی
                </CardTitle>
                <CardDescription>نام و خلاصه کوتاه محصول</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>نام محصول</FormLabel>
                      <FormControl>
                        <Input placeholder="مثال: گوشی سامسونگ گلکسی S24" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => {
                    const summaryLength = (field.value ?? "").length;
                    return (
                      <FormItem>
                        <FormLabel>خلاصه کوتاه محصول (اختیاری)</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="خلاصه کوتاه و یک‌خطی برای کارت محصول و پیش‌نمایش (حداکثر ۴۰۰ کاراکتر)..."
                            maxLength={400}
                            className="min-h-[88px] resize-none"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <div className="flex items-center justify-between gap-2">
                          <FormDescription>
                            برای معرفی کامل و بلاگ‌مانند از مرحله ۲ («معرفی محصول») استفاده کنید.
                          </FormDescription>
                          <span
                            className={
                              "text-[11px] tabular-nums shrink-0 " +
                              (summaryLength > 400 ? "text-destructive" : "text-muted-foreground")
                            }
                          >
                            {formatPersianNumber(summaryLength)} / {formatPersianNumber(400)}
                          </span>
                        </div>
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />
              </CardContent>
            </Card>

            {/* Section: Warranty */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  گارانتی و خدمات پس از فروش (اختیاری)
                </CardTitle>
                <CardDescription>
                  نام شرکت گارانتی‌کننده و مدت اعتبار گارانتی را مشخص کنید
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <FormField
                    control={form.control}
                    name="warrantyName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>نام گارانتی</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="مثلاً: گارانتی داریا همراه یا گارانتی شرکتی"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormDescription>
                          نام شرکت یا نوع گارانتی کالا (اختیاری)
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="warrantyDurationMonths"
                    render={({ field }) => {
                      const currentMonths =
                        field.value === null || field.value === undefined || field.value === ("" as unknown)
                          ? null
                          : Number(field.value);
                      return (
                        <FormItem>
                          <FormLabel>مدت گارانتی (ماه)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min={0}
                              step={1}
                              placeholder="مثلاً: ۱۸"
                              value={field.value ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value;
                                field.onChange(raw === "" ? null : raw);
                              }}
                              onBlur={field.onBlur}
                              name={field.name}
                              ref={field.ref}
                            />
                          </FormControl>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {WARRANTY_DURATION_PRESETS.map((preset) => {
                              const isSelected =
                                preset.months === null
                                  ? currentMonths === null || currentMonths === 0 || Number.isNaN(currentMonths)
                                  : currentMonths === preset.months;
                              return (
                                <Button
                                  key={preset.label}
                                  type="button"
                                  size="sm"
                                  variant={isSelected ? "default" : "outline"}
                                  className="h-7 px-2.5 text-xs rounded-full"
                                  onClick={() => {
                                    form.setValue("warrantyDurationMonths", preset.months, {
                                      shouldDirty: true,
                                      shouldValidate: true,
                                    });
                                  }}
                                >
                                  {preset.label}
                                </Button>
                              );
                            })}
                          </div>
                          <FormMessage />
                        </FormItem>
                      );
                    }}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Section: Status */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  وضعیت محصول
                </CardTitle>
                <CardDescription>وضعیت فعالیت و موجودی محصول را تعیین کنید</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <FormField
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>وضعیت فعالیت</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب وضعیت" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {statusOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                <div className="flex flex-col">
                                  <span>{option.label}</span>
                                  <span className="text-xs text-muted-foreground">{option.description}</span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="availability"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>وضعیت موجودی</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب وضعیت" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {availabilityOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                <div className="flex flex-col">
                                  <span>{option.label}</span>
                                  <span className="text-xs text-muted-foreground">{option.description}</span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Section: Classification */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  دسته‌بندی و برند
                </CardTitle>
                <CardDescription>دسته، برند و تأمین‌کننده محصول</CardDescription>
              </CardHeader>
              <CardContent>
                <SelectFields
                  control={form.control}
                  initialBrandName={initialNames?.brandName}
                  initialSupplierName={initialNames?.supplierName}
                />
              </CardContent>
            </Card>

            {/* Section: Images */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  گالری تصاویر
                </CardTitle>
                <CardDescription>
                  حداکثر ۵ تصویر آپلود کنید. روی هر تصویر کلیک کنید تا به عنوان «تصویر اصلی» انتخاب شود.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ProductImageUpload
                  value={productImages}
                  onChange={setProductImages}
                  coverImage={coverImage}
                  onCoverChange={setCoverImage}
                  maxImages={5}
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tab 2: Product introduction (blog-style content, kept mounted for preview & upload state) */}
          <TabsContent value="content" forceMount className="space-y-5 data-[state=inactive]:hidden">
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base">معرفی محصول</CardTitle>
                <CardDescription>
                  این بخش مخصوص معرفی کامل و بلاگ‌مانند محصول است (ترکیب عنوان، متن و تصویر). نیازی به تکرار خلاصه کوتاه مرحله ۱ نیست.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ProductIntroEditor value={contentBlocks} onChange={setContentBlocks} />
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tab 5: Pricing & Import Batches */}
          <TabsContent value="pricing" className="space-y-5">
            {/* Explainer card: how batch/lot pricing works */}
            <Card className="bg-muted/30 border-dashed shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  <Package className="h-5 w-5 text-primary" />
                  مدیریت قیمت بر اساس سری ورود (Batch / Lot)
                </CardTitle>
                <CardDescription className="leading-6">
                  هر بار که محصول جدید وارد انبار می‌شود (مثلاً ۱۰۰۰۰ عدد کوکاکولا با قیمت خرید ۲ دلار)
                  یک <strong>«سری ورود»</strong> جدید ثبت کنید. سری بعدی (مثلاً ۵۰۰۰ عدد با قیمت ۲.۵ دلار)
                  هیچ تداخلی با سری قبلی ندارد. سیستم به‌صورت <strong>FIFO</strong> ابتدا موجودی سری‌های قدیمی‌تر را
                  می‌فروشد و قیمت فروش هر سری مستقل است. این روش برای سوپرمارکت کوچک، فروشگاه زنجیره‌ای و
                  فروشگاه آنلاین یکسان کار می‌کند.
                </CardDescription>
              </CardHeader>
            </Card>

            {/* One currency for the whole product — every price below uses it */}
            <FormField
              control={form.control}
              name="currency"
              render={({ field }) => (
                <FormItem>
                  <Card className="shadow-none">
                    <CardHeader className="py-4">
                      <CardTitle className="text-base">واحد پول محصول</CardTitle>
                      <CardDescription>
                        همه قیمت‌های این محصول (خرید، فروش، قیمت وزنی) با این واحد ثبت و نمایش داده می‌شوند.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Select onValueChange={field.onChange} value={field.value || 'IRT'}>
                        <FormControl>
                          <SelectTrigger className="md:w-72">
                            <SelectValue placeholder="انتخاب واحد پول" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {currencies.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </CardContent>
                  </Card>
                </FormItem>
              )}
            />

            {/* Per-product pricing strategy across multiple batches */}

            <FormField
              control={form.control}
              name="pricingStrategy"
              render={({ field }) => (
                <FormItem>
                  <Card className="shadow-none">
                    <CardHeader className="py-4">
                      <CardTitle className="text-base">روش نمایش قیمت بین سری‌ها</CardTitle>
                      <CardDescription>
                        وقتی چند سری با قیمت‌های متفاوت برای این محصول دارید، قیمت فروش بر اساس کدام سری نمایش داده شود؟
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Select onValueChange={field.onChange} value={field.value || 'fifo'}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="fifo">اولین ورودی، اولین خروج (FIFO) — توصیه‌شده</SelectItem>
                          <SelectItem value="latest">آخرین قیمت ثبت‌شده</SelectItem>
                          <SelectItem value="average">میانگین وزنی موجودی</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </CardContent>
                  </Card>
                </FormItem>
              )}
            />

            {/* Product-level expiration date toggle */}
            <FormField
              control={form.control}
              name="hasExpirationDate"
              render={({ field }) => (
                <FormItem>
                  <Card className="shadow-none">
                    <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-1">
                        <FormLabel className="text-base font-semibold leading-none cursor-pointer">
                          این محصول دارای تاریخ انقضا است
                        </FormLabel>
                        <FormDescription>
                          در صورت غیرفعال بودن، تاریخ انقضای تمام سری‌های این محصول هنگام ذخیره پاک می‌شود.
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={Boolean(field.value)}
                          onCheckedChange={(checked) => {
                            field.onChange(checked);
                            if (!checked) {
                              const currentPrices = form.getValues("prices") || [];
                              currentPrices.forEach((_, idx) => {
                                form.setValue(`prices.${idx}.expiryDate`, null, {
                                  shouldDirty: true,
                                  shouldValidate: false,
                                });
                              });
                            }
                          }}
                        />
                      </FormControl>
                    </CardContent>
                  </Card>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Card className="shadow-none">

              <CardHeader className="py-4 flex flex-row items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Package className="h-4 w-4 text-primary" />
                    سری‌های وارداتی و قیمت‌گذاری
                  </CardTitle>
                  <CardDescription>
                    هر سری ورود کالا با قیمت و تعداد مختلف ثبت می‌شود و از موجودی و قیمت قبلی جدا است
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="secondary" className="text-xs">
                    موجودی کل: {formatPersianNumber(getTotalStock())}
                  </Badge>
                  <Button type="button" variant="outline" size="sm" onClick={handleAddPriceBatch}>
                    <Plus className="h-4 w-4 ml-1" />
                    افزودن سری جدید
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {priceFields.map((field, index) => (
                  <Card key={field.id} className="border-dashed">
                    <CardHeader className="py-3 flex flex-row items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">سری {index + 1}</Badge>
                        <FormField
                          control={form.control}
                          name={`prices.${index}.batchNumber`}
                          render={({ field }) => (
                            <Input 
                              placeholder="شماره سری" 
                              className="w-40 h-8" 
                              {...field}
                              value={field.value ?? ""}
                            />
                          )}
                        />
                      </div>
                      {priceFields.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removePrice(index)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="pt-0 space-y-4">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <FormField
                          control={form.control}
                          name={`prices.${index}.quantity`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>تعداد وارده</FormLabel>
                              <FormControl>
                                <Input type="number" placeholder="0" min={0} step={1} {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`prices.${index}.soldQuantity`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>تعداد فروخته شده</FormLabel>
                              <FormControl>
                                <Input type="number" placeholder="0" min={0} step={1} {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`prices.${index}.costPrice`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>قیمت خرید (تمام شده)</FormLabel>
                              <FormControl>
                                <PriceInput
                                  value={field.value}
                                  onChange={field.onChange}
                                  allowDecimal
                                  placeholder="0"
                                  suffix={currencyLabel}
                                />
                              </FormControl>
                              {field.value ? (
                                <FormDescription className="text-[11px]">
                                  {formatPrice(field.value, currencyLabel)}
                                </FormDescription>
                              ) : null}
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`prices.${index}.amount`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>قیمت فروش</FormLabel>
                              <FormControl>
                                <PriceInput
                                  value={field.value}
                                  onChange={field.onChange}
                                  allowDecimal
                                  placeholder="0"
                                  suffix={currencyLabel}
                                />
                              </FormControl>
                              {field.value ? (
                                <FormDescription className="text-[11px]">
                                  {formatPrice(field.value, currencyLabel)}
                                </FormDescription>
                              ) : null}
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">


                        <FormField
                          control={form.control}
                          name={`prices.${index}.pricingTier`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>سطح قیمت‌گذاری</FormLabel>
                              <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="انتخاب" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="retail">خرده‌فروشی</SelectItem>
                                  <SelectItem value="wholesale">عمده‌فروشی</SelectItem>
                                  <SelectItem value="discount">تخفیف‌دار</SelectItem>
                                  <SelectItem value="premium">ویژه</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`prices.${index}.effectiveDate`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>تاریخ ورود به انبار (اختیاری)</FormLabel>
                              <FormControl>
                                <PersianDatePicker
                                  value={parseDateOnly(field.value)}
                                  onChange={(d) => field.onChange(d ? formatDateOnly(d) : "")}
                                  placeholder="انتخاب تاریخ ورود"
                                />
                              </FormControl>
                              <FormDescription>در صورت خالی بودن، تاریخ امروز ثبت می‌شود</FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`prices.${index}.expiryDate`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>تاریخ خروج / انقضا (اختیاری)</FormLabel>
                              <FormControl>
                                {hasExpirationDate ? (
                                  <PersianDatePicker
                                    value={parseDateOnly(field.value)}
                                    onChange={(d) => field.onChange(d ? formatDateOnly(d) : null)}
                                    placeholder="انتخاب تاریخ خروج"
                                    clearable
                                  />
                                ) : (
                                  <div className="flex h-10 items-center">
                                    <Badge
                                      variant="secondary"
                                      className="font-normal text-xs text-muted-foreground"
                                    >
                                      بدون تاریخ انقضا (کالای دیجیتال / غیرفاسدشدنی)
                                    </Badge>
                                  </div>
                                )}
                              </FormControl>
                              <FormDescription>
                                {hasExpirationDate
                                  ? "تاریخ شمسی"
                                  : "برای فعال‌سازی، گزینه تاریخ انقضا را روشن کنید"}
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <FormField
                        control={form.control}
                        name={`prices.${index}.notes`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>یادداشت (اختیاری)</FormLabel>
                            <FormControl>
                              <Input placeholder="توضیحات اضافی درباره این سری..." {...field} value={field.value ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </CardContent>
                  </Card>
                ))}

                {priceFields.length === 0 && (
                  <div className="text-center py-8 text-muted-foreground border-2 border-dashed rounded-lg">
                    <Package className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>هنوز سری وارداتی ثبت نشده است</p>
                    <Button type="button" variant="outline" className="mt-4" onClick={handleAddPriceBatch}>
                      <Plus className="h-4 w-4 ml-1" />
                      افزودن سری اول
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tab 3: Inventory — Storage Hierarchy (Space → Zone → Shelf) */}
          <TabsContent value="inventory" className="space-y-5">
            {/* Explainer */}
            <Card className="bg-muted/30 border-dashed shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  <Warehouse className="h-5 w-5 text-primary" />
                  محل نگهداری محصول در ساختار انبار
                </CardTitle>
                <CardDescription className="leading-6">
                  محل دقیق این محصول را در سلسله‌مراتب <strong>فضای ذخیره‌سازی ← بخش (اختیاری) ← قفسه</strong> مشخص کنید.
                  این ساختار برای سوپرمارکت کوچک، فروشگاه زنجیره‌ای با زیرزمین و انبار آنلاین (Dark Store) یکسان کار می‌کند
                  و به مسئول انبار کمک می‌کند سریع کالا را پیدا کند.
                </CardDescription>
              </CardHeader>
            </Card>

            {/* Section 1: Counting unit & quantities */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  واحد و موجودی
                </CardTitle>
                <CardDescription>واحد شمارش، موجودی اولیه و آستانه هشدار</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <FormField
                    control={form.control}
                    name="stock.quantityUnit"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>واحد شمارش</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب واحد" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {quantityUnits.map((unit) => (
                              <SelectItem key={unit.value} value={unit.value}>
                                {unit.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription>عدد، جعبه، بسته، لیتر …</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Read-only summary instead of a disabled input — stock always
                      comes from the batches registered in step 4 */}
                  <div className="rounded-lg border bg-muted/30 p-3 flex flex-col justify-center">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-muted-foreground">موجودی اولیه</span>
                      <Badge variant="secondary" className="text-[10px] font-normal">
                        از سری‌های ورود
                      </Badge>
                    </div>
                    <div className="mt-1 text-2xl font-bold tabular-nums">
                      {formatPersianNumber(getTotalStock())}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("pricing")}
                      className="mt-1 self-start text-xs text-primary hover:underline"
                    >
                      ثبت موجودی در مرحله «قیمت و سری ورود» ←
                    </button>
                  </div>


                  <FormField
                    control={form.control}
                    name="stock.reorderThreshold"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>حد هشدار سفارش مجدد</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="0"
                            min={0}
                            step={1}
                            {...field}
                            value={field.value ?? 0}
                          />
                        </FormControl>
                        <FormDescription>
                          وقتی موجودی ({formatPersianNumber(getTotalStock())}) به این عدد برسد هشدار کمبود ارسال می‌شود
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                </div>
              </CardContent>
            </Card>

            {/* Section 1b: Sales Mode (piece vs by-weight) */}
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base flex items-center gap-2">
                  <Scale className="h-4 w-4 text-primary" />
                  نحوه فروش این محصول
                </CardTitle>
                <CardDescription>
                  مشخص کنید این محصول به صورت <strong>عددی</strong> (مثل موبایل)، <strong>وزنی</strong>
                  (مثل گوشت، لوبیا، مرغ) یا <strong>هر دو</strong> فروخته می‌شود.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <FormField
                    control={form.control}
                    name="salesUnit.mode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>روش فروش</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || 'piece'}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="piece">عددی (شمارشی)</SelectItem>
                            <SelectItem value="weight">وزنی (کیلوگرم / گرم)</SelectItem>
                            <SelectItem value="both">هر دو (بسته یا فله)</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {form.watch('salesUnit.mode') !== 'piece' && (
                    <>
                      <FormField
                        control={form.control}
                        name="salesUnit.weightUnit"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>واحد وزن فروش</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || 'kilogram'}>
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="kilogram">کیلوگرم</SelectItem>
                                <SelectItem value="gram">گرم</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="salesUnit.pricePerWeightUnit"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>قیمت هر واحد وزن</FormLabel>
                            <FormControl>
                              <PriceInput
                                value={field.value}
                                onChange={field.onChange}
                                placeholder="مثلاً ۱۵۰٬۰۰۰"
                                suffix={`${currencyLabel}/${form.watch('salesUnit.weightUnit') === 'gram' ? 'گرم' : 'کیلو'}`}
                              />
                            </FormControl>
                            <FormDescription>
                              {field.value
                                ? formatPrice(field.value, currencyLabel) + ' برای هر ' + (form.watch('salesUnit.weightUnit') === 'gram' ? 'گرم' : 'کیلوگرم')
                                : 'قیمت پایه برای فروش وزنی'}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </>
                  )}
                </div>

                {form.watch('salesUnit.mode') === 'both' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
                    <FormField
                      control={form.control}
                      name="salesUnit.packWeight"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>وزن هر بسته</FormLabel>
                          <FormControl>
                            <PriceInput
                              value={field.value}
                              onChange={field.onChange}
                              allowDecimal
                              placeholder="مثلاً ۳۵"
                              suffix={form.watch('salesUnit.weightUnit') === 'gram' ? 'گرم' : 'کیلوگرم'}
                            />
                          </FormControl>
                          <FormDescription>وزن یک بسته آماده‌ی فروش (مثلاً کیسه ۳۵ کیلویی لوبیا)</FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="salesUnit.packLabel"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>عنوان بسته (اختیاری)</FormLabel>
                          <FormControl>
                            <Input placeholder="مثلاً کیسه ۳۵ کیلویی" {...field} value={field.value || ''} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Section 2: Storage location (Space → Zone → Shelf) */}
            <StorageLocationPicker
              form={form}
              spaces={spaces}
              spacesError={isSpacesError}
              onRetrySpaces={() => refetchSpaces()}
              initialNames={{
                spaceName: initialNames?.spaceName,
                zoneName: initialNames?.zoneName,
                shelfCode: initialNames?.shelfCode,
              }}
            />
          </TabsContent>

          {/* Tab 4: Dimensions & Weight */}
          <TabsContent value="dimensions" className="space-y-5">
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base">ابعاد و وزن محصول</CardTitle>
                <CardDescription>
                  واحد اندازه‌گیری ابعاد و وزن را برای حمل، بسته‌بندی و چیدمان قفسه مشخص کنید
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="dimensions.dimensionUnit"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>واحد ابعاد (طول، عرض، ارتفاع)</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب واحد" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {dimensionUnits.map((unit) => (
                              <SelectItem key={unit.value} value={unit.value}>
                                {unit.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="dimensions.weightUnit"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>واحد وزن</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="انتخاب واحد" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {weightUnits.map((unit) => (
                              <SelectItem key={unit.value} value={unit.value}>
                                {unit.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <FormField
                    control={form.control}
                    name="dimensions.length"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>طول</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="0" min={0} step={0.01} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="dimensions.width"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>عرض</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="0" min={0} step={0.01} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="dimensions.height"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>ارتفاع</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="0" min={0} step={0.01} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="dimensions.weight"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>وزن</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="0" min={0} step={0.01} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          

          {/* Tab 6: Variants */}
          <TabsContent value="variants" className="space-y-5">
            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base">متغیرهای محصول</CardTitle>
                <CardDescription>
                  متغیرهایی مانند رنگ، سایز، ظرفیت و... را تعریف کنید. هر متغیر می‌تواند چندین گزینه داشته باشد.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ProductVariantEditor 
                  variants={variants}
                  onChange={setVariants}
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tab 7: Attributes & Tags */}
          <TabsContent value="attributes" className="space-y-5">
            <ProductAttributeFields
              categoryId={selectedCategoryId}
              values={attributeValues}
              invalidIds={invalidAttributeIds}
              onChange={(v) => {
                hasEditedAttributesRef.current = true;
                setAttributeValues(v);
                setInvalidAttributeIds([]);
              }}
            />

            <Card className="shadow-none">
              <CardHeader className="py-4">
                <CardTitle className="text-base">تگ‌های محصول</CardTitle>
                <CardDescription>برچسب‌هایی برای جستجو و فیلتر سریع‌تر محصول</CardDescription>
              </CardHeader>
              <CardContent>
                <ProductTagSelect
                  value={selectedTags}
                  onChange={setSelectedTags}
                  maxTags={10}
                />
              </CardContent>
            </Card>

          </TabsContent>
        </Tabs>

        <div className="sticky bottom-0 -mx-6 px-6 py-3 mt-2 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 border-t z-10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={handlePrev}
            disabled={isFirstStep || submitting}
            className="gap-1"
          >
            <ChevronRight className="h-4 w-4" />
            مرحله قبل
          </Button>

          <div className="hidden md:flex items-center gap-1.5 text-xs text-muted-foreground">
            <AlertCircle className="h-3.5 w-3.5" />
            {isLastStep && missingAttributes.length > 0
              ? `${formatPersianNumber(missingAttributes.length)} ویژگی الزامی این دسته‌بندی تکمیل نشده است`
              : "برای رفتن به مرحله بعد، فیلدهای ضروری این مرحله باید تکمیل شوند"}
          </div>

          {!isLastStep ? (
            <Button key="next" type="button" onClick={handleNext} disabled={submitting} className="gap-1 min-w-[140px]">
              مرحله بعد: {steps[currentStepIndex + 1].label}
              <ChevronLeft className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              key="submit"
              type="button"
              onClick={handleFinalSubmit}
              disabled={submitting}
              className="min-w-[160px] gap-1"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {submitting
                ? isEditMode
                  ? "در حال بروزرسانی..."
                  : "در حال ثبت..."
                : isEditMode
                ? "بروزرسانی محصول"
                : "ایجاد نهایی محصول"}
            </Button>
          )}

        </div>
      </form>
    </Form>
  );
}
