import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  FileCode2,
  FolderTree,
  ImageIcon,
  Layers,
  Link2,
  Loader2,
  PackagePlus,
  Palette,
  Plus,
  Search,
  Sparkles,
  Star,
  Tag as TagIcon,
  TrendingUp,
  Truck,
  Wand2,
  Warehouse,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { CategoryTreeSelect } from '@/components/categories/CategoryTreeSelect';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PriceInput } from '@/components/ui/price-input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatPersianNumber, formatPrice } from '@/lib/format';
import { parseExternalProductUrl } from '@/lib/product-import-parser';
import { cn } from '@/lib/utils';
import { AttributeService } from '@/services/attribute-service';
import { BrandService } from '@/services/brand-service';
import { CategoryService } from '@/services/category-service';
import {
  ImportNetworkFallbackError,
  ProductImportService,
} from '@/services/product-import-service';
import { StorageService } from '@/services/storage-service';
import { SupplierService } from '@/services/supplier-service';
import { useAuthStore } from '@/store/auth-store';
import { ATTRIBUTE_DATA_TYPES, AttributeDataType } from '@/types/attribute';
import { QuantityUnit } from '@/types/product';
import {
  CrawledProductPayload,
  OperatorImportAnswers,
  PlannedCategoryAttributeItem,
  ProvisionedProductImportResult,
} from '@/types/product-import';
import { StorageSpaceTypeLabels } from '@/types/storage';

interface SmartProductImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportReady: (result: ProvisionedProductImportResult) => void;
}

const QUANTITY_UNITS: { value: QuantityUnit; label: string }[] = [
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

const MAX_GALLERY_IMAGES = 5;

export function SmartProductImportDialog({
  open,
  onOpenChange,
  onImportReady,
}: SmartProductImportDialogProps) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);

  // ---- Stage state ----
  const [step, setStep] = useState<'url' | 'review'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [isCrawling, setIsCrawling] = useState(false);
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [manualRawInput, setManualRawInput] = useState('');
  const [fallbackDirectApiUrl, setFallbackDirectApiUrl] = useState<string | undefined>();

  // ---- Crawled payload & operator answers ----
  const [crawled, setCrawled] = useState<CrawledProductPayload | null>(null);
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
  const [attrSearch, setAttrSearch] = useState('');
  const [attrOverrides, setAttrOverrides] = useState<
    Record<string, Partial<PlannedCategoryAttributeItem>>
  >({});
  const [newTagText, setNewTagText] = useState('');
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [provisionProgress, setProvisionProgress] = useState<{ label: string; pct: number }>({
    label: '',
    pct: 0,
  });

  const [answers, setAnswers] = useState<OperatorImportAnswers>({
    name: '',
    description: '',
    status: 'active',
    availability: 'draft',
    categoryMode: 'create_chain',
    brandMode: 'create_new',
    supplierMode: 'existing',
    currency: 'IRT',
    inputQuantity: 0,
    costPrice: 0,
    sellingPrice: 0,
    batchNotes: '',
    quantityUnit: 'piece',
    reorderThreshold: 5,
    spaceId: 0,
    zoneId: undefined,
    shelfId: 0,
    selectedImageUrls: [],
    coverImageUrl: '',
    rehostImagesToServer: true,
    includeVariants: true,
    includeContentBlocks: true,
    selectedTags: [],
    createMissingTags: true,
    plannedAttributes: [],
  });

  // ---- Catalog & Warehouse Queries ----
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: CategoryService.getAllCategories,
    enabled: open,
  });

  const { data: brands = [] } = useQuery({
    queryKey: ['brands'],
    queryFn: BrandService.getAll,
    enabled: open,
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers'],
    queryFn: SupplierService.getAll,
    enabled: open,
  });

  const { data: globalAttributes = [] } = useQuery({
    queryKey: ['attribute-definitions'],
    queryFn: AttributeService.getAll,
    enabled: open,
  });

  const { data: spaces = [] } = useQuery({
    queryKey: ['storage', 'spaces'],
    queryFn: () => StorageService.getSpaces(),
    enabled: open,
  });

  const { data: zones = [] } = useQuery({
    queryKey: ['storage', 'zones', answers.spaceId],
    queryFn: () => StorageService.getZones(answers.spaceId || undefined),
    enabled: open && answers.spaceId > 0,
  });

  const { data: shelves = [] } = useQuery({
    queryKey: ['storage', 'shelves', answers.spaceId, answers.zoneId],
    queryFn: () =>
      StorageService.getShelves({
        spaceId: answers.spaceId || undefined,
        zoneId: answers.zoneId || undefined,
      }),
    enabled: open && answers.spaceId > 0,
  });

  const { data: linkedUserSupplier } = useQuery({
    queryKey: ['supplier-by-user', currentUser?.id],
    queryFn: () => SupplierService.getByUserId(currentUser!.id),
    enabled: open && Boolean(currentUser?.id),
  });

  // Live URL preview badge before crawling
  const liveParsedUrl = useMemo(() => {
    if (!urlInput.trim()) return null;
    try {
      return parseExternalProductUrl(urlInput);
    } catch {
      return null;
    }
  }, [urlInput]);

  // Category & Brand resolution plans
  const categoryPlan = useMemo(
    () =>
      crawled
        ? ProductImportService.resolveCategoryPlan(crawled.breadcrumbs, categories)
        : null,
    [crawled, categories],
  );

  const brandPlan = useMemo(
    () => (crawled ? ProductImportService.resolveBrandPlan(crawled.brand, brands) : null),
    [crawled, brands],
  );

  // Effective category ID for resolving inherited/existing category attributes during review
  const previewCategoryId = useMemo(() => {
    if (!crawled) return undefined;
    if (answers.categoryMode === 'existing' && answers.existingCategoryId) {
      return answers.existingCategoryId;
    }
    return categoryPlan?.matchedCategory?.id ?? categoryPlan?.attachUnderCategoryId;
  }, [crawled, answers.categoryMode, answers.existingCategoryId, categoryPlan]);

  const { data: previewCategoryAttributes = [] } = useQuery({
    queryKey: ['category-attributes', previewCategoryId],
    queryFn: () => AttributeService.resolveCategoryAttributes(previewCategoryId!, categories),
    enabled: open && Boolean(previewCategoryId) && categories.length > 0,
  });

  // Check explicit permissions if user permissions array is present (per AGENTS.md)
  const hasPermission = (permKey: string): boolean => {
    const perms = currentUser?.permissions;
    if (!perms || perms.length === 0) return true; // Defer to backend enforcement when client list is empty
    return perms.includes(permKey);
  };

  const canCreateCategory = hasPermission('catalog.categories.write');
  const canCreateBrand = hasPermission('catalog.brands.write');
  const canCreateSupplier = hasPermission('suppliers.suppliers.write');

  // Initialize operator answers whenever a new product is crawled
  const initializeReviewFromPayload = (payload: CrawledProductPayload) => {
    const catPlan = ProductImportService.resolveCategoryPlan(payload.breadcrumbs, categories);
    const brPlan = ProductImportService.resolveBrandPlan(payload.brand, brands);
    const initialAttrs = ProductImportService.planCategoryAttributes(
      payload.specifications,
      globalAttributes,
      previewCategoryAttributes,
    );

    const topGallery = payload.images.slice(0, MAX_GALLERY_IMAGES).map((img) => img.url);
    const mainImg = payload.images.find((i) => i.isMain)?.url || topGallery[0] || '';

    const defaultSupplierId =
      linkedUserSupplier?.id ?? (suppliers.length === 1 ? suppliers[0].id : undefined);

    setCrawled(payload);
    setAttrOverrides({});
    setSelectedOfferId(payload.selectedOffer?.externalVariantId || '');
    setAnswers({
      name: payload.seoSuggestedTitleFa || payload.titleFa,
      description: payload.shortDescription,
      status: 'active',
      availability: 'draft',
      categoryMode: catPlan.matchedCategory
        ? 'existing'
        : canCreateCategory
          ? 'create_chain'
          : 'existing',
      existingCategoryId: catPlan.matchedCategory?.id ?? categories[0]?.id,
      brandMode: brPlan.matchedBrand
        ? 'existing'
        : canCreateBrand
          ? 'create_new'
          : 'existing',
      existingBrandId: brPlan.matchedBrand?.id ?? brands[0]?.id,
      newBrandName: brPlan.suggestedName,
      supplierMode:
        defaultSupplierId || suppliers.length > 0 || !canCreateSupplier
          ? 'existing'
          : 'quick_create',
      existingSupplierId: defaultSupplierId,
      quickSupplierName: '',
      quickSupplierContact: '',
      quickSupplierPhone: '',
      currency: 'IRT',
      inputQuantity: 0,
      costPrice: 0,
      sellingPrice: payload.referencePriceIrt || 0,
      batchNotes: '',
      quantityUnit: 'piece',
      reorderThreshold: 5,
      spaceId: spaces.length === 1 ? spaces[0].id : 0,
      zoneId: undefined,
      shelfId: 0,
      selectedImageUrls: topGallery,
      coverImageUrl: mainImg,
      rehostImagesToServer: true,
      includeVariants: payload.variants.length > 0,
      includeContentBlocks: payload.contentBlocks.length > 0,
      selectedTags: payload.suggestedTags,
      createMissingTags: true,
      plannedAttributes: initialAttrs,
    });
    setStep('review');
  };

  const effectiveSupplierId = answers.existingSupplierId ?? linkedUserSupplier?.id;

  const effectivePlannedAttributes = useMemo(() => {
    if (!crawled) return [];
    const baseList = ProductImportService.planCategoryAttributes(
      crawled.specifications,
      globalAttributes,
      previewCategoryAttributes,
    );
    return baseList.map((item) => {
      const ov = attrOverrides[item.spec.id];
      if (!ov) return item;
      return {
        ...item,
        ...ov,
        dataType: item.action === 'already_bound' ? item.dataType : (ov.dataType ?? item.dataType),
        spec: ov.spec ?? item.spec,
      };
    });
  }, [crawled, globalAttributes, previewCategoryAttributes, attrOverrides]);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrlInput(text.trim());
    } catch {
      toast.error('دسترسی به کلیپ‌بورد مرورگر امکان‌پذیر نشد؛ لطفاً با Ctrl+V جای‌گذاری کنید.');
    }
  };

  const handleStartCrawl = async () => {
    if (!urlInput.trim()) {
      toast.error('لطفاً ابتدا لینک صفحه محصول را وارد کنید.');
      return;
    }
    setIsCrawling(true);
    setFallbackDirectApiUrl(undefined);
    try {
      const result = await ProductImportService.crawlFromUrl(urlInput);
      initializeReviewFromPayload(result);
      toast.success('اطلاعات محصول با موفقیت استخراج و تحلیل شد.');
    } catch (err: unknown) {
      if (err instanceof ImportNetworkFallbackError) {
        setFallbackDirectApiUrl(err.directApiUrl);
        setShowManualFallback(true);
        toast.warning('محدودیت CORS مرورگر شناسایی شد؛ بخش ورود کمکی فعال گردید.');
      } else {
        const msg = err instanceof Error ? err.message : 'خطا در واکشی اطلاعات از لینک واردشده';
        toast.error(msg);
      }
    } finally {
      setIsCrawling(false);
    }
  };

  const handleManualParse = () => {
    if (!manualRawInput.trim()) {
      toast.error('لطفاً متن JSON یا کد HTML صفحه محصول را وارد کنید.');
      return;
    }
    try {
      const result = ProductImportService.parseManualInput(manualRawInput, urlInput);
      initializeReviewFromPayload(result);
      toast.success('داده‌های محصول با موفقیت پردازش شد.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'فرمت داده واردشده قابل پردازش نیست.');
    }
  };

  const handleOfferChange = (offerId: string) => {
    setSelectedOfferId(offerId);
    const found = crawled?.offers.find((o) => o.externalVariantId === offerId);
    if (found && found.sellingPriceIrt > 0) {
      setAnswers((prev) => ({
        ...prev,
        sellingPrice: found.sellingPriceIrt,
      }));
    }
  };

  const toggleGalleryImage = (url: string) => {
    setAnswers((prev) => {
      const exists = prev.selectedImageUrls.includes(url);
      if (exists) {
        const next = prev.selectedImageUrls.filter((u) => u !== url);
        const nextCover = prev.coverImageUrl === url ? next[0] || '' : prev.coverImageUrl;
        return { ...prev, selectedImageUrls: next, coverImageUrl: nextCover };
      }
      if (prev.selectedImageUrls.length >= MAX_GALLERY_IMAGES) {
        toast.warning(`حداکثر ${formatPersianNumber(MAX_GALLERY_IMAGES)} تصویر برای گالری محصول قابل انتخاب است.`);
        return prev;
      }
      const next = [...prev.selectedImageUrls, url];
      return {
        ...prev,
        selectedImageUrls: next,
        coverImageUrl: prev.coverImageUrl || url,
      };
    });
  };

  const updatePlannedAttr = (
    specId: string,
    patch: Partial<PlannedCategoryAttributeItem>,
  ) => {
    setAttrOverrides((prev) => ({
      ...prev,
      [specId]: {
        ...(prev[specId] || {}),
        ...patch,
      },
    }));
  };

  const handleBulkSelectAttributes = (mode: 'all' | 'key_only' | 'none') => {
    const nextOverrides: Record<string, Partial<PlannedCategoryAttributeItem>> = { ...attrOverrides };
    for (const item of effectivePlannedAttributes) {
      nextOverrides[item.spec.id] = {
        ...(nextOverrides[item.spec.id] || {}),
        selected:
          mode === 'all'
            ? !item.spec.isDimensionOrWeight
            : mode === 'key_only'
              ? item.spec.isKeySpec && !item.spec.isDimensionOrWeight
              : false,
      };
    }
    setAttrOverrides(nextOverrides);
  };

  const handleAddTag = () => {
    const t = newTagText.trim();
    if (!t) return;
    if (!answers.selectedTags.includes(t) && answers.selectedTags.length < 10) {
      setAnswers((prev) => ({ ...prev, selectedTags: [...prev.selectedTags, t] }));
    }
    setNewTagText('');
  };

  // Margin calculations for Seller / Finance visibility
  const profitMetrics = useMemo(() => {
    const sell = Number(answers.sellingPrice) || 0;
    const cost = Number(answers.costPrice) || 0;
    if (sell <= 0 || cost <= 0) return null;
    const profit = sell - cost;
    const marginPct = ((profit / sell) * 100).toFixed(1);
    return { profit, marginPct: Number(marginPct), isLoss: profit < 0 };
  }, [answers.sellingPrice, answers.costPrice]);

  // Filtered attributes in review table
  const filteredPlannedAttributes = useMemo(() => {
    const q = attrSearch.trim().toLowerCase();
    if (!q) return effectivePlannedAttributes;
    return effectivePlannedAttributes.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.spec.joinedValue.toLowerCase().includes(q),
    );
  }, [effectivePlannedAttributes, attrSearch]);

  const attributeSummaryCounts = useMemo(() => {
    const selected = effectivePlannedAttributes.filter((a) => a.selected);
    return {
      totalSelected: selected.length,
      alreadyBound: selected.filter((a) => a.action === 'already_bound').length,
      bindGlobal: selected.filter((a) => a.action === 'bind_existing_global').length,
      createNew: selected.filter((a) => a.action === 'create_and_bind').length,
    };
  }, [effectivePlannedAttributes]);

  const handleExecuteProvisionAndTransfer = async () => {
    if (!crawled || !categoryPlan || !brandPlan) return;

    // Validate critical operator inputs upfront
    if (answers.name.trim().length < 2) {
      toast.error('نام محصول باید حداقل ۲ کاراکتر باشد.');
      return;
    }
    if (answers.categoryMode === 'existing' && !answers.existingCategoryId) {
      toast.error('لطفاً دسته‌بندی محصول را انتخاب کنید یا حالت ایجاد خودکار را فعال نمایید.');
      return;
    }
    if (answers.brandMode === 'existing' && !answers.existingBrandId) {
      toast.error('لطفاً برند محصول را انتخاب کنید یا حالت تعریف برند جدید را فعال نمایید.');
      return;
    }
    if (answers.supplierMode === 'existing' && !effectiveSupplierId) {
      toast.error('لطفاً تأمین‌کننده محصول را انتخاب کنید (یا از گزینه ثبت سریع تأمین‌کننده استفاده نمایید).');
      return;
    }
    if (answers.supplierMode === 'quick_create' && (answers.quickSupplierName || '').trim().length < 2) {
      toast.error('لطفاً نام تأمین‌کننده جدید را وارد کنید.');
      return;
    }

    // Auto-switch availability to 'available' if operator entered positive stock & left draft untouched
    const resolvedAnswers: OperatorImportAnswers = {
      ...answers,
      existingSupplierId: effectiveSupplierId,
      plannedAttributes: effectivePlannedAttributes,
      availability:
        answers.inputQuantity > 0 && answers.availability === 'draft'
          ? 'available'
          : answers.availability,
    };

    setIsProvisioning(true);
    setProvisionProgress({ label: 'شروع آماده‌سازی پیش‌نیازهای کاتالوگ...', pct: 5 });

    try {
      const result = await ProductImportService.provisionAndBuildProductDraft({
        crawled,
        answers: resolvedAnswers,
        categoryPlan,
        brandPlan,
        existingCategories: categories,
        existingBrands: brands,
        onProgress: (label, pct) => setProvisionProgress({ label, pct }),
      });

      // Refresh React Query caches so ProductForm sees newly created Category, Brand, Supplier, Tags & Attributes immediately
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['categories'] }),
        queryClient.invalidateQueries({ queryKey: ['brands'] }),
        queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
        queryClient.invalidateQueries({ queryKey: ['attribute-definitions'] }),
        queryClient.invalidateQueries({ queryKey: ['category-attributes'] }),
        queryClient.invalidateQueries({ queryKey: ['tags'] }),
      ]);

      toast.success('پیش‌نیازها ثبت شد و تمام ۷ مرحله فرم محصول تکمیل گردید.');
      onImportReady(result);
      onOpenChange(false);
    } catch (err: unknown) {
      const axiosMsg = (err as { response?: { data?: { message?: string } } })?.response?.data
        ?.message;
      const msg = axiosMsg || (err instanceof Error ? err.message : 'خطا در آماده‌سازی اطلاعات محصول');
      toast.error(msg);
    } finally {
      setIsProvisioning(false);
    }
  };

  const resetToUrlStep = () => {
    setStep('url');
    setCrawled(null);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isProvisioning && onOpenChange(next)}>
      <DialogContent
        dir="rtl"
        className="sm:max-w-[1020px] max-h-[94vh] overflow-hidden p-0 gap-0 bg-background"
      >
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b bg-gradient-to-l from-primary/10 via-card to-card">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Wand2 className="h-5 w-5" />
              </div>
              <div className="text-right">
                <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                  ثبت هوشمند محصول از لینک
                  <Badge variant="secondary" className="text-[10px] font-medium">
                    خزش خودکار ۷ مرحله‌ای
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  استخراج خودکار مشخصات، تصاویر، تنوع‌ها، دسته‌بندی، برند و تعریف کلید-مقدار ویژگی‌ها از دیجی‌کالا و سایر پلتفرم‌ها
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs self-start sm:self-center">
              <Badge variant={step === 'url' ? 'default' : 'secondary'} className="gap-1">
                <span>۱</span> دریافت لینک
              </Badge>
              <span className="text-muted-foreground">←</span>
              <Badge variant={step === 'review' ? 'default' : 'outline'} className="gap-1">
                <span>۲</span> تطبیق و اطلاعات انبار
              </Badge>
            </div>
          </div>
        </DialogHeader>

        {/* Body */}
        <div className="overflow-y-auto max-h-[calc(94vh-145px)] px-6 py-5 space-y-5">
          {step === 'url' ? (
            <div className="space-y-5">
              {/* URL Input Card */}
              <Card className="border-primary/25 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Link2 className="h-4 w-4 text-primary" />
                    لینک صفحه محصول مبدا
                  </CardTitle>
                  <CardDescription className="text-xs leading-6">
                    لینک کامل کارت محصول در <strong>دیجی‌کالا</strong> (شامل شناسه محصول و تنوع انتخابی مانند{' '}
                    <code dir="ltr" className="bg-muted px-1.5 py-0.5 rounded text-[11px]">
                      dkp-20481188?...&variant_id=73610868
                    </code>
                    ) یا سایر فروشگاه‌های استاندارد را وارد کنید.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Input
                        dir="ltr"
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleStartCrawl();
                          }
                        }}
                        placeholder="https://www.digikala.com/product/dkp-20481188/..."
                        className="h-11 pr-3 pl-24 text-xs sm:text-sm font-mono"
                        disabled={isCrawling}
                      />
                      <div className="absolute left-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        {urlInput && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setUrlInput('')}
                            title="پاک کردن"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 px-2 text-[11px] gap-1"
                          onClick={handlePasteClipboard}
                        >
                          <ClipboardPaste className="h-3 w-3" />
                          چسباندن
                        </Button>
                      </div>
                    </div>

                    <Button
                      type="button"
                      onClick={handleStartCrawl}
                      disabled={isCrawling || !urlInput.trim()}
                      className="h-11 px-6 gap-2 shrink-0"
                    >
                      {isCrawling ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          در حال خزش صفحه محصول...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          استخراج هوشمند اطلاعات
                        </>
                      )}
                    </Button>
                  </div>

                  {/* Live detected URL badges */}
                  {liveParsedUrl && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 text-xs">
                      <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                      <span className="font-medium">پلتفرم شناسایی‌شده:</span>
                      <Badge variant="secondary">{liveParsedUrl.platformLabel}</Badge>
                      {liveParsedUrl.externalProductId && (
                        <Badge variant="outline" dir="ltr" className="font-mono text-[11px]">
                          ID: {liveParsedUrl.externalProductId}
                        </Badge>
                      )}
                      {liveParsedUrl.externalVariantId && (
                        <Badge variant="outline" dir="ltr" className="font-mono text-[11px] border-primary/40 text-primary">
                          Variant: {liveParsedUrl.externalVariantId}
                        </Badge>
                      )}
                    </div>
                  )}

                  {/* Collapsible Manual JSON / HTML Fallback */}
                  <Collapsible open={showManualFallback} onOpenChange={setShowManualFallback}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        {showManualFallback
                          ? 'بستن بخش ورود دستی JSON / سورس صفحه'
                          : 'ورود دستی JSON یا سورس HTML صفحه (ویژه زمان محدودیت شبکه یا CORS)'}
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="pt-3 space-y-3">
                      <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5 text-xs">
                        {fallbackDirectApiUrl && (
                          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md bg-amber-500/10 border border-amber-500/30">
                            <span className="text-foreground">
                              ۱. روی دکمه مقابل کلیک کنید، متن بازشده را کپی (Ctrl+A سپس Ctrl+C) و در کادر زیر قرار دهید:
                            </span>
                            <a
                              href={fallbackDirectApiUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                            >
                              باز کردن داده JSON محصول
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        )}
                        <Textarea
                          dir="ltr"
                          value={manualRawInput}
                          onChange={(e) => setManualRawInput(e.target.value)}
                          placeholder='{"status":200,"data":{"product":{...}}} یا کد سورس HTML صفحه محصول...'
                          className="min-h-[110px] font-mono text-xs"
                        />
                        <div className="flex justify-end">
                          <Button type="button" variant="outline" size="sm" onClick={handleManualParse}>
                            پردازش متن جای‌گذاری‌شده
                          </Button>
                        </div>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </CardContent>
              </Card>

              {/* Multi-specialist Architecture Highlights */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Card className="bg-muted/20 shadow-none">
                  <CardContent className="p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <FolderTree className="h-4 w-4 text-primary" />
                      دسته‌بندی، برند و کلید ویژگی‌ها
                    </div>
                    <p className="text-xs text-muted-foreground leading-5">
                      اگر دسته‌بندی یا برند در سیستم نباشد به‌صورت سلسله‌مراتبی ساخته می‌شود و کلید تمام مشخصات فنی به دسته‌بندی متصل می‌گردد.
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-muted/20 shadow-none">
                  <CardContent className="p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      تبدیل ریال به تومان و سئو
                    </div>
                    <p className="text-xs text-muted-foreground leading-5">
                      قیمت تنوع انتخابی به‌طور خودکار از ریال به تومان تبدیل شده، رنگ‌ها ادغام می‌شوند و عنوان، تگ‌ها و محتوای معرفی بهینه‌سازی می‌گردند.
                    </p>
                  </CardContent>
                </Card>

                <Card className="bg-muted/20 shadow-none">
                  <CardContent className="p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Warehouse className="h-4 w-4 text-primary" />
                      کنترل دقیق انبار و تأمین‌کننده
                    </div>
                    <p className="text-xs text-muted-foreground leading-5">
                      تعداد وارده، قیمت خرید، فضای انبار، قفسه و تأمین‌کننده در مرحله بعد از ادمین یا پشتیبان پرسیده شده و در ۷ تب فرم می‌نشیند.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : (
            crawled &&
            categoryPlan &&
            brandPlan && (
              <div className="space-y-5">
                {/* 1. Product Identity, SEO & Offer Summary */}
                <Card className="shadow-sm">
                  <CardContent className="p-4 space-y-4">
                    <div className="flex flex-col md:flex-row gap-4">
                      {/* Cover preview */}
                      <div className="w-24 h-24 rounded-xl border bg-muted/30 overflow-hidden shrink-0 flex items-center justify-center self-center md:self-start">
                        {answers.coverImageUrl ? (
                          <img
                            src={answers.coverImageUrl}
                            alt={answers.name}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="h-8 w-8 text-muted-foreground/50" />
                        )}
                      </div>

                      <div className="flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{crawled.source.platformLabel}</Badge>
                          {crawled.source.externalProductId && (
                            <Badge variant="outline" dir="ltr" className="font-mono text-[10px]">
                              DKP-{crawled.source.externalProductId}
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px]">
                            {formatPersianNumber(crawled.images.length)} تصویر
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {formatPersianNumber(crawled.specifications.length)} مشخصه فنی
                          </Badge>
                          {crawled.variants.length > 0 && (
                            <Badge variant="outline" className="text-[10px]">
                              {formatPersianNumber(
                                crawled.variants.reduce((acc, v) => acc + v.options.length, 0),
                              )}{' '}
                              گزینه تنوع
                            </Badge>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Label className="text-xs font-semibold">نام محصول (تب ۱)</Label>
                            {crawled.titleFa !== answers.name && (
                              <button
                                type="button"
                                onClick={() => setAnswers((p) => ({ ...p, name: crawled.titleFa }))}
                                className="text-[11px] text-primary hover:underline"
                              >
                                بازگردانی عنوان کامل منبع
                              </button>
                            )}
                          </div>
                          <Input
                            value={answers.name}
                            onChange={(e) => setAnswers((p) => ({ ...p, name: e.target.value }))}
                            className="h-9 text-sm font-medium"
                          />
                          {crawled.titleEn && (
                            <p dir="ltr" className="text-[11px] text-muted-foreground font-mono truncate">
                              {crawled.titleEn}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t">
                      {/* Source Offer Selector */}
                      <div className="space-y-1.5 md:col-span-2">
                        <Label className="text-xs text-muted-foreground">
                          تنوع / فروشنده مرجع قیمت در منبع
                        </Label>
                        {crawled.offers.length > 0 ? (
                          <Select value={selectedOfferId} onValueChange={handleOfferChange}>
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue placeholder="انتخاب پیشنهاد مرجع" />
                            </SelectTrigger>
                            <SelectContent>
                              {crawled.offers.map((o) => (
                                <SelectItem key={o.externalVariantId} value={o.externalVariantId}>
                                  <span className="text-xs">
                                    {o.title} —{' '}
                                    {o.sellingPriceIrt > 0
                                      ? formatPrice(o.sellingPriceIrt, 'تومان')
                                      : 'ناموجود'}
                                    {o.externalVariantId === crawled.source.externalVariantId
                                      ? ' (انتخاب‌شده در لینک)'
                                      : ''}
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="h-9 px-3 rounded-md border bg-muted/30 flex items-center text-xs text-muted-foreground">
                            بدون تنوع قیمت فعال در منبع
                          </div>
                        )}
                      </div>

                      {/* Initial Availability */}
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">وضعیت اولیه انتشار</Label>
                        <Select
                          value={answers.availability}
                          onValueChange={(v: OperatorImportAnswers['availability']) =>
                            setAnswers((p) => ({ ...p, availability: v }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="draft">پیش‌نویس (توصیه‌شده جهت بازبینی)</SelectItem>
                            <SelectItem value="available">موجود و آماده فروش</SelectItem>
                            <SelectItem value="unavailable">موقتاً ناموجود</SelectItem>
                            <SelectItem value="out_of_stock">اتمام موجودی</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">توضیحات خلاصه و متا (تب ۱)</Label>
                      <Textarea
                        value={answers.description}
                        onChange={(e) => setAnswers((p) => ({ ...p, description: e.target.value }))}
                        className="min-h-[72px] text-xs leading-6"
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* 2. Classification: Category, Brand & Supplier */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Category Resolution */}
                  <Card className="shadow-none border-border/80">
                    <CardHeader className="py-3 px-4 border-b bg-muted/20">
                      <CardTitle className="text-sm flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <FolderTree className="h-4 w-4 text-primary" />
                          دسته‌بندی محصول
                        </span>
                        {categoryPlan.matchedCategory ? (
                          <Badge variant="secondary" className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                            موجود در سیستم
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600">
                            دسته جدید
                          </Badge>
                        )}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3 text-xs">
                      <div className="rounded-md bg-muted/40 p-2 text-[11px]">
                        <span className="text-muted-foreground">مسیر استخراج‌شده: </span>
                        <span className="font-medium">{categoryPlan.breadcrumbPreview}</span>
                      </div>

                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={answers.categoryMode === 'existing' ? 'default' : 'outline'}
                          className="flex-1 h-7 text-[11px]"
                          onClick={() => setAnswers((p) => ({ ...p, categoryMode: 'existing' }))}
                        >
                          انتخاب موجود
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={answers.categoryMode === 'create_chain' ? 'default' : 'outline'}
                          className="flex-1 h-7 text-[11px]"
                          disabled={!canCreateCategory && categoryPlan.missingChain.length > 0}
                          onClick={() => setAnswers((p) => ({ ...p, categoryMode: 'create_chain' }))}
                        >
                          ساخت خودکار
                        </Button>
                      </div>

                      {answers.categoryMode === 'existing' ? (
                        <CategoryTreeSelect
                          categories={categories}
                          value={answers.existingCategoryId?.toString()}
                          onChange={(v) =>
                            setAnswers((p) => ({ ...p, existingCategoryId: Number(v) }))
                          }
                          placeholder="انتخاب دسته‌بندی موجود"
                          className="h-9 text-xs"
                        />
                      ) : (
                        <div className="rounded-md border border-dashed border-primary/40 bg-primary/5 p-2.5 space-y-1 text-[11px]">
                          {categoryPlan.missingChain.length > 0 ? (
                            <>
                              <div className="font-medium text-primary">
                                سلسله‌مراتب زیر به‌طور خودکار ایجاد می‌شود:
                              </div>
                              <div>{categoryPlan.missingChain.join(' ← ')}</div>
                            </>
                          ) : (
                            <div>
                              منطبق با دسته موجود: <strong>{categoryPlan.matchedCategory?.name}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Brand Resolution */}
                  <Card className="shadow-none border-border/80">
                    <CardHeader className="py-3 px-4 border-b bg-muted/20">
                      <CardTitle className="text-sm flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <TagIcon className="h-4 w-4 text-primary" />
                          برند محصول
                        </span>
                        {brandPlan.matchedBrand ? (
                          <Badge variant="secondary" className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                            موجود در سیستم
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600">
                            برند جدید
                          </Badge>
                        )}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3 text-xs">
                      <div className="rounded-md bg-muted/40 p-2 flex items-center gap-2 text-[11px]">
                        {brandPlan.logoUrl && (
                          <img
                            src={brandPlan.logoUrl}
                            alt={brandPlan.suggestedName}
                            className="h-5 w-5 object-contain rounded"
                          />
                        )}
                        <span className="text-muted-foreground">برند منبع:</span>
                        <span className="font-medium">
                          {crawled.brand?.nameFa || 'نامشخص'}
                          {crawled.brand?.nameEn ? ` (${crawled.brand.nameEn})` : ''}
                        </span>
                      </div>

                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={answers.brandMode === 'existing' ? 'default' : 'outline'}
                          className="flex-1 h-7 text-[11px]"
                          onClick={() => setAnswers((p) => ({ ...p, brandMode: 'existing' }))}
                        >
                          انتخاب موجود
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={answers.brandMode === 'create_new' ? 'default' : 'outline'}
                          className="flex-1 h-7 text-[11px]"
                          disabled={!canCreateBrand}
                          onClick={() => setAnswers((p) => ({ ...p, brandMode: 'create_new' }))}
                        >
                          تعریف خودکار برند
                        </Button>
                      </div>

                      {answers.brandMode === 'existing' ? (
                        <Select
                          value={answers.existingBrandId?.toString()}
                          onValueChange={(v) =>
                            setAnswers((p) => ({ ...p, existingBrandId: Number(v) }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="انتخاب برند موجود" />
                          </SelectTrigger>
                          <SelectContent>
                            {brands.map((b) => (
                              <SelectItem key={b.id} value={b.id.toString()}>
                                {b.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="space-y-1.5">
                          <Input
                            value={answers.newBrandName || ''}
                            onChange={(e) =>
                              setAnswers((p) => ({ ...p, newBrandName: e.target.value }))
                            }
                            placeholder="نام برند جدید..."
                            className="h-9 text-xs"
                          />
                          <p className="text-[10px] text-muted-foreground">
                            برند جدید همراه با لوگو ساخته و به دسته‌بندی محصول متصل می‌شود.
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Supplier Selection (Answered by Admin / Supporter) */}
                  <Card
                    className={cn(
                      'shadow-none',
                      answers.supplierMode === 'existing' && !effectiveSupplierId
                        ? 'border-amber-500/60 ring-1 ring-amber-500/20'
                        : 'border-border/80',
                    )}
                  >
                    <CardHeader className="py-3 px-4 border-b bg-muted/20">
                      <CardTitle className="text-sm flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Truck className="h-4 w-4 text-primary" />
                          تأمین‌کننده ما
                        </span>
                        <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">
                          تعیین توسط ادمین/پشتیبان
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3 text-xs">
                      {crawled.sellerReference?.name && (
                        <div className="rounded-md bg-muted/40 p-2 text-[11px] truncate">
                          <span className="text-muted-foreground">فروشنده در منبع: </span>
                          <span className="font-medium">{crawled.sellerReference.name}</span>
                        </div>
                      )}

                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={answers.supplierMode === 'existing' ? 'default' : 'outline'}
                          className="flex-1 h-7 text-[11px]"
                          onClick={() => setAnswers((p) => ({ ...p, supplierMode: 'existing' }))}
                        >
                          تأمین‌کننده موجود
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={answers.supplierMode === 'quick_create' ? 'default' : 'outline'}
                          className="flex-1 h-7 text-[11px]"
                          disabled={!canCreateSupplier}
                          onClick={() => setAnswers((p) => ({ ...p, supplierMode: 'quick_create' }))}
                        >
                          + ثبت سریع جدید
                        </Button>
                      </div>

                      {answers.supplierMode === 'existing' ? (
                        <Select
                          value={effectiveSupplierId?.toString()}
                          onValueChange={(v) =>
                            setAnswers((p) => ({ ...p, existingSupplierId: Number(v) }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="انتخاب تأمین‌کننده فروشگاه *" />
                          </SelectTrigger>
                          <SelectContent>
                            {suppliers.map((s) => (
                              <SelectItem key={s.id} value={s.id.toString()}>
                                {s.name}
                                {s.isApproved === false ? ' (در انتظار تأیید)' : ''}
                              </SelectItem>
                            ))}
                            {suppliers.length === 0 && (
                              <SelectItem value="_empty" disabled>
                                تأمین‌کننده‌ای ثبت نشده — از دکمه ثبت سریع استفاده کنید
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="space-y-2">
                          <Input
                            value={answers.quickSupplierName || ''}
                            onChange={(e) =>
                              setAnswers((p) => ({ ...p, quickSupplierName: e.target.value }))
                            }
                            placeholder="نام شرکت یا تأمین‌کننده *"
                            className="h-8 text-xs"
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <Input
                              value={answers.quickSupplierPhone || ''}
                              onChange={(e) =>
                                setAnswers((p) => ({ ...p, quickSupplierPhone: e.target.value }))
                              }
                              placeholder="تلفن تماس"
                              className="h-8 text-xs"
                            />
                            <Input
                              value={answers.quickSupplierContact || ''}
                              onChange={(e) =>
                                setAnswers((p) => ({ ...p, quickSupplierContact: e.target.value }))
                              }
                              placeholder="نام رابط / توضیح تماس"
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* 3. Admin / Supporter Operational Questions: Input Quantity, Cost Price & Warehouse Shelf */}
                <Card className="border-r-4 border-r-primary shadow-sm">
                  <CardHeader className="py-3.5 px-4 border-b bg-primary/5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                          <Warehouse className="h-4 w-4 text-primary" />
                          اطلاعات عملیاتی انبار، تعداد ورود و قیمت خرید (پاسخ توسط ادمین / پشتیبان)
                        </CardTitle>
                        <CardDescription className="text-[11px] mt-0.5">
                          این مقادیر مختص انبار و حسابداری فروشگاه شماست و مستقیم در تب‌های ۳ («قیمت و سری ورود») و ۴ («موجودی و انبار») ثبت می‌شوند.
                        </CardDescription>
                      </div>
                      {profitMetrics && (
                        <Badge
                          variant={profitMetrics.isLoss ? 'destructive' : 'secondary'}
                          className="text-xs gap-1"
                        >
                          {profitMetrics.isLoss
                            ? `زیان در هر واحد: ${formatPrice(Math.abs(profitMetrics.profit), 'تومان')}`
                            : `حاشیه سود: ${formatPersianNumber(profitMetrics.marginPct)}% (${formatPrice(profitMetrics.profit, 'تومان')})`}
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {/* Row 1: Quantity & Prices */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">تعداد وارده اولیه (تعداد ورود)</Label>
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          value={answers.inputQuantity}
                          onChange={(e) =>
                            setAnswers((p) => ({
                              ...p,
                              inputQuantity: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                            }))
                          }
                          placeholder="مثال: 10"
                          className="h-9 text-sm"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">واحد شمارش کالا</Label>
                        <Select
                          value={answers.quantityUnit}
                          onValueChange={(v) =>
                            setAnswers((p) => ({ ...p, quantityUnit: v as QuantityUnit }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {QUANTITY_UNITS.map((u) => (
                              <SelectItem key={u.value} value={u.value}>
                                {u.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">قیمت خرید واحد (تمام‌شده)</Label>
                        <PriceInput
                          value={answers.costPrice}
                          onChange={(val) => setAnswers((p) => ({ ...p, costPrice: val || 0 }))}
                          placeholder="0"
                          suffix="تومان"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-medium">قیمت فروش ما</Label>
                          {crawled.referencePriceIrt > 0 && (
                            <span className="text-[10px] text-muted-foreground">
                              مرجع: {formatPrice(crawled.referencePriceIrt, 'تومان')}
                            </span>
                          )}
                        </div>
                        <PriceInput
                          value={answers.sellingPrice}
                          onChange={(val) => setAnswers((p) => ({ ...p, sellingPrice: val || 0 }))}
                          placeholder="0"
                          suffix="تومان"
                        />
                      </div>
                    </div>

                    {/* Row 2: Warehouse Space -> Zone -> Shelf + Reorder Threshold */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">فضای ذخیره‌سازی انبار</Label>
                        <Select
                          value={answers.spaceId ? answers.spaceId.toString() : undefined}
                          onValueChange={(v) =>
                            setAnswers((p) => ({
                              ...p,
                              spaceId: Number(v),
                              zoneId: undefined,
                              shelfId: 0,
                            }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="انتخاب فضای انبار" />
                          </SelectTrigger>
                          <SelectContent>
                            {spaces.map((sp) => (
                              <SelectItem key={sp.id} value={sp.id.toString()}>
                                {sp.name} ({StorageSpaceTypeLabels[sp.type]})
                              </SelectItem>
                            ))}
                            {spaces.length === 0 && (
                              <SelectItem value="_none" disabled>
                                فضایی در بخش انبار ثبت نشده است
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">بخش / راهرو (اختیاری)</Label>
                        <Select
                          disabled={!answers.spaceId}
                          value={answers.zoneId ? answers.zoneId.toString() : '_none'}
                          onValueChange={(v) =>
                            setAnswers((p) => ({
                              ...p,
                              zoneId: v === '_none' ? undefined : Number(v),
                              shelfId: 0,
                            }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="بدون بخش" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">— بدون بخش —</SelectItem>
                            {zones.map((z) => (
                              <SelectItem key={z.id} value={z.id.toString()}>
                                {z.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">قفسه نگهداری</Label>
                        <Select
                          disabled={!answers.spaceId}
                          value={answers.shelfId ? answers.shelfId.toString() : undefined}
                          onValueChange={(v) =>
                            setAnswers((p) => ({ ...p, shelfId: Number(v) }))
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="انتخاب قفسه" />
                          </SelectTrigger>
                          <SelectContent>
                            {shelves.map((sh) => (
                              <SelectItem key={sh.id} value={sh.id.toString()}>
                                {sh.code} {sh.name ? `— ${sh.name}` : ''}
                              </SelectItem>
                            ))}
                            {shelves.length === 0 && (
                              <SelectItem value="_none" disabled>
                                قفسه‌ای در این فضا یافت نشد
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">حد هشدار سفارش مجدد</Label>
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          value={answers.reorderThreshold}
                          onChange={(e) =>
                            setAnswers((p) => ({
                              ...p,
                              reorderThreshold: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                            }))
                          }
                          className="h-9 text-sm"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* 4. Deep Review Tabs: Attributes (Key + Value), Gallery Images, Variants, Content & Dimensions */}
                <Tabs defaultValue="attributes" dir="rtl" className="w-full">
                  <TabsList className="grid grid-cols-2 sm:grid-cols-4 h-auto p-1 bg-muted/50">
                    <TabsTrigger value="attributes" className="py-2 text-xs gap-1.5">
                      <Layers className="h-3.5 w-3.5" />
                      ویژگی‌های دسته‌بندی ({formatPersianNumber(attributeSummaryCounts.totalSelected)})
                    </TabsTrigger>
                    <TabsTrigger value="images" className="py-2 text-xs gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5" />
                      گالری تصاویر ({formatPersianNumber(answers.selectedImageUrls.length)}/{formatPersianNumber(MAX_GALLERY_IMAGES)})
                    </TabsTrigger>
                    <TabsTrigger value="variants" className="py-2 text-xs gap-1.5">
                      <Palette className="h-3.5 w-3.5" />
                      متغیرها ({formatPersianNumber(crawled.variants.length)})
                    </TabsTrigger>
                    <TabsTrigger value="seo-content" className="py-2 text-xs gap-1.5">
                      <Boxes className="h-3.5 w-3.5" />
                      معرفی، ابعاد و تگ‌ها
                    </TabsTrigger>
                  </TabsList>

                  {/* Tab A: Category Attribute Keys + Product Values */}
                  <TabsContent value="attributes" className="mt-3">
                    <Card className="shadow-none">
                      <CardHeader className="py-3 px-4 border-b space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <CardTitle className="text-sm">
                              تعریف کلید ویژگی برای دسته‌بندی و ثبت مقدار محصول (تب ۷)
                            </CardTitle>
                            <CardDescription className="text-[11px] mt-0.5">
                              ویژگی‌های تیک‌خورده در صورت نبودن در دسته‌بندی، ابتدا به عنوان کلید ویژگی در آن دسته‌بندی تعریف شده و سپس مقدار استخراج‌شده برای محصول ثبت می‌شود.
                            </CardDescription>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <Badge variant="secondary">
                              موجود در دسته: {formatPersianNumber(attributeSummaryCounts.alreadyBound)}
                            </Badge>
                            <Badge variant="outline">
                              اتصال از بانک ویژگی: {formatPersianNumber(attributeSummaryCounts.bindGlobal)}
                            </Badge>
                            <Badge variant="outline" className="border-primary/40 text-primary">
                              تعریف کلید جدید: {formatPersianNumber(attributeSummaryCounts.createNew)}
                            </Badge>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="relative w-full sm:w-64">
                            <Search className="h-3.5 w-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              value={attrSearch}
                              onChange={(e) => setAttrSearch(e.target.value)}
                              placeholder="جستجو در کلید یا مقدار ویژگی..."
                              className="h-8 pr-8 text-xs"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => handleBulkSelectAttributes('all')}
                            >
                              انتخاب همه فنی‌ها
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => handleBulkSelectAttributes('key_only')}
                            >
                              فقط کلیدی‌ها
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => handleBulkSelectAttributes('none')}
                            >
                              لغو همه
                            </Button>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="p-0">
                        {filteredPlannedAttributes.length === 0 ? (
                          <div className="py-8 text-center text-xs text-muted-foreground">
                            مشخصه فنی منطبقی یافت نشد.
                          </div>
                        ) : (
                          <div className="max-h-72 overflow-y-auto divide-y">
                            {filteredPlannedAttributes.map((item) => (
                              <div
                                key={item.spec.id}
                                className={cn(
                                  'grid grid-cols-1 sm:grid-cols-12 items-center gap-2 px-4 py-2.5 text-xs transition-colors',
                                  !item.selected && 'opacity-55 bg-muted/20',
                                )}
                              >
                                <div className="sm:col-span-4 flex items-center gap-2">
                                  <Checkbox
                                    checked={item.selected}
                                    onCheckedChange={(c) =>
                                      updatePlannedAttr(item.spec.id, { selected: Boolean(c) })
                                    }
                                  />
                                  <Input
                                    value={item.name}
                                    disabled={item.action === 'already_bound'}
                                    onChange={(e) =>
                                      updatePlannedAttr(item.spec.id, { name: e.target.value })
                                    }
                                    className="h-7 text-xs font-medium"
                                  />
                                </div>

                                <div className="sm:col-span-4">
                                  <Input
                                    value={item.spec.joinedValue}
                                    onChange={(e) =>
                                      updatePlannedAttr(item.spec.id, {
                                        spec: { ...item.spec, joinedValue: e.target.value },
                                      })
                                    }
                                    className="h-7 text-xs"
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <Select
                                    disabled={item.action === 'already_bound'}
                                    value={item.dataType}
                                    onValueChange={(v) =>
                                      updatePlannedAttr(item.spec.id, {
                                        dataType: v as AttributeDataType,
                                      })
                                    }
                                  >
                                    <SelectTrigger className="h-7 text-[11px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {ATTRIBUTE_DATA_TYPES.map((dt) => (
                                        <SelectItem key={dt.value} value={dt.value}>
                                          {dt.label}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                                  {item.action === 'already_bound' ? (
                                    <Badge variant="secondary" className="text-[10px]">
                                      متصل در دسته
                                    </Badge>
                                  ) : item.action === 'bind_existing_global' ? (
                                    <Badge variant="outline" className="text-[10px]">
                                      اتصال موجود
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-primary/40 text-primary"
                                    >
                                      + کلید جدید
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* Tab B: Images Picker */}
                  <TabsContent value="images" className="mt-3">
                    <Card className="shadow-none">
                      <CardHeader className="py-3 px-4 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <CardTitle className="text-sm">
                            انتخاب تصاویر گالری و تصویر اصلی (حداکثر ۵ تصویر)
                          </CardTitle>
                          <CardDescription className="text-[11px] mt-0.5">
                            روی تصویر کلیک کنید تا انتخاب/لغو شود؛ با دکمه ستاره، تصویر اصلی (کاور) را تعیین کنید.
                          </CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch
                            id="rehost-webp"
                            checked={answers.rehostImagesToServer}
                            onCheckedChange={(c) =>
                              setAnswers((p) => ({ ...p, rehostImagesToServer: c }))
                            }
                          />
                          <Label htmlFor="rehost-webp" className="text-xs cursor-pointer">
                            تبدیل به WebP و آپلود در سرور ما
                          </Label>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4">
                        {crawled.images.length === 0 ? (
                          <p className="text-center py-6 text-xs text-muted-foreground">
                            تصویری در صفحه منبع یافت نشد.
                          </p>
                        ) : (
                          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-3">
                            {crawled.images.map((img) => {
                              const isSelected = answers.selectedImageUrls.includes(img.url);
                              const isCover = answers.coverImageUrl === img.url && isSelected;
                              return (
                                <div
                                  key={img.id}
                                  onClick={() => toggleGalleryImage(img.url)}
                                  className={cn(
                                    'relative group aspect-square rounded-xl border-2 overflow-hidden cursor-pointer transition-all bg-muted/20',
                                    isCover
                                      ? 'border-primary ring-2 ring-primary/30'
                                      : isSelected
                                        ? 'border-emerald-500/80'
                                        : 'border-border opacity-60 hover:opacity-100',
                                  )}
                                >
                                  <img
                                    src={img.thumbnailUrl || img.url}
                                    alt=""
                                    className="w-full h-full object-contain p-1"
                                  />
                                  {isSelected && (
                                    <span className="absolute top-1.5 left-1.5 h-5 w-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow">
                                      <Check className="h-3 w-3" />
                                    </span>
                                  )}
                                  {isSelected && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setAnswers((p) => ({ ...p, coverImageUrl: img.url }));
                                      }}
                                      className={cn(
                                        'absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[10px] flex items-center gap-0.5 shadow',
                                        isCover
                                          ? 'bg-primary text-primary-foreground'
                                          : 'bg-background/90 text-foreground hover:bg-primary hover:text-primary-foreground',
                                      )}
                                    >
                                      <Star className={cn('h-2.5 w-2.5', isCover && 'fill-current')} />
                                      {isCover ? 'اصلی' : 'انتخاب اصلی'}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* Tab C: Variants */}
                  <TabsContent value="variants" className="mt-3">
                    <Card className="shadow-none">
                      <CardHeader className="py-3 px-4 border-b flex flex-row items-center justify-between">
                        <div>
                          <CardTitle className="text-sm">متغیرهای استخراج‌شده محصول (تب ۶)</CardTitle>
                          <CardDescription className="text-[11px] mt-0.5">
                            رنگ‌ها و سایزها بدون تکرار ادغام شده و مابه‌التفاوت قیمت هر گزینه به تومان محاسبه شده است.
                          </CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                          <Switch
                            id="inc-variants"
                            checked={answers.includeVariants}
                            onCheckedChange={(c) =>
                              setAnswers((p) => ({ ...p, includeVariants: c }))
                            }
                          />
                          <Label htmlFor="inc-variants" className="text-xs cursor-pointer">
                            انتقال متغیرها به فرم
                          </Label>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 space-y-3">
                        {crawled.variants.length === 0 ? (
                          <p className="text-center py-6 text-xs text-muted-foreground">
                            تنوع رنگ یا سایز مجزایی در صفحه منبع وجود ندارد.
                          </p>
                        ) : (
                          crawled.variants.map((v, idx) => (
                            <div key={idx} className="space-y-2">
                              <div className="text-xs font-semibold flex items-center gap-2">
                                <span>{v.name}</span>
                                <Badge variant="secondary" className="text-[10px]">
                                  {formatPersianNumber(v.options.length)} گزینه
                                </Badge>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {v.options.map((opt, oIdx) => (
                                  <div
                                    key={oIdx}
                                    className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs bg-card"
                                  >
                                    {v.type === 'color' && (
                                      <span
                                        className="h-4 w-4 rounded-full border shrink-0"
                                        style={{ backgroundColor: opt.value }}
                                      />
                                    )}
                                    <span className="font-medium">{opt.name}</span>
                                    {opt.priceAdjustment ? (
                                      <Badge variant="outline" className="text-[10px]">
                                        +{formatPrice(opt.priceAdjustment, 'تومان')}
                                      </Badge>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* Tab D: Editorial Content, Dimensions & SEO Tags */}
                  <TabsContent value="seo-content" className="mt-3">
                    <Card className="shadow-none">
                      <CardContent className="p-4 space-y-4 text-xs">
                        {/* Physical Dimensions Preview */}
                        <div className="rounded-lg border bg-muted/20 p-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold">ابعاد و وزن فیزیکی (تب ۵): </span>
                            {crawled.dimensions ? (
                              <span className="text-muted-foreground">
                                طول {crawled.dimensions.length} × عرض {crawled.dimensions.width} × ارتفاع{' '}
                                {crawled.dimensions.height} ({crawled.dimensions.dimensionUnit}) — وزن:{' '}
                                {crawled.dimensions.weight} ({crawled.dimensions.weightUnit})
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                در مشخصات منبع ذکر نشده (در تب ۵ قابل ویرایش است)
                              </span>
                            )}
                          </div>
                          {crawled.dimensions && (
                            <Badge variant="secondary" className="text-[10px]">
                              استخراج خودکار
                            </Badge>
                          )}
                        </div>

                        {/* Content Blocks Toggle */}
                        <div className="rounded-lg border p-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold">
                              بلوک‌های معرفی تخصصی و نقد محصول (تب ۲)
                            </div>
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              {formatPersianNumber(crawled.contentBlocks.length)} بلوک عنوان، متن و تصویر آماده انتقال به ویرایشگر معرفی محصول
                            </div>
                          </div>
                          <Switch
                            checked={answers.includeContentBlocks}
                            onCheckedChange={(c) =>
                              setAnswers((p) => ({ ...p, includeContentBlocks: c }))
                            }
                          />
                        </div>

                        {/* SEO Tags */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold">برچسب‌های پیشنهادی سئو (تب ۷)</Label>
                            <div className="flex items-center gap-1.5">
                              <Switch
                                id="create-tags"
                                checked={answers.createMissingTags}
                                onCheckedChange={(c) =>
                                  setAnswers((p) => ({ ...p, createMissingTags: c }))
                                }
                              />
                              <Label htmlFor="create-tags" className="text-[11px] text-muted-foreground">
                                ثبت خودکار تگ‌های جدید
                              </Label>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Input
                              value={newTagText}
                              onChange={(e) => setNewTagText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTag();
                                }
                              }}
                              placeholder="افزودن برچسب دلخواه..."
                              className="h-8 text-xs max-w-xs"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8"
                              onClick={handleAddTag}
                            >
                              <Plus className="h-3.5 w-3.5 ml-1" />
                              افزودن
                            </Button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {answers.selectedTags.map((tag) => (
                              <Badge key={tag} variant="secondary" className="gap-1 pr-2 pl-1 py-1">
                                <span>{tag}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAnswers((p) => ({
                                      ...p,
                                      selectedTags: p.selectedTags.filter((t) => t !== tag),
                                    }))
                                  }
                                  className="hover:text-destructive"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>
                </Tabs>

                {/* Warnings banner if any */}
                {crawled.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                    {crawled.warnings.map((w, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t bg-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {isProvisioning ? (
            <div className="w-full space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-primary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {provisionProgress.label}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatPersianNumber(provisionProgress.pct)}%
                </span>
              </div>
              <Progress value={provisionProgress.pct} className="h-2" />
            </div>
          ) : step === 'review' ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={resetToUrlStep}
                className="gap-1.5"
              >
                <ArrowRight className="h-4 w-4" />
                تغییر لینک مبدا
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onOpenChange(false)}
                >
                  انصراف
                </Button>
                <Button
                  type="button"
                  onClick={handleExecuteProvisionAndTransfer}
                  className="gap-2 px-5"
                >
                  <PackagePlus className="h-4 w-4" />
                  ساخت پیش‌نیازها و انتقال به فرم ۷ مرحله‌ای
                </Button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                بستن
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
