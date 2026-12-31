import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ImageIcon,
  ImageOff,
  Loader2,
  Plus,
  Star,
  Upload,
  X,
} from "lucide-react";
import {
  getImageUrl,
  getUploadErrorDetails,
  sanitizeImageUrls,
  uploadImage,
  validateImageFile,
} from "@/lib/image-upload";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface ProductImageUploadProps {
  value: string[];
  onChange: (images: string[]) => void;
  coverImage?: string;
  onCoverChange?: (cover: string) => void;
  maxImages?: number;
}

interface PendingUploadItem {
  id: string;
  file: File;
  fileName: string;
  previewUrl: string;
}

interface FailedUploadItem {
  id: string;
  fileName: string;
  statusCode?: number;
  message: string;
}

const MAX_CONCURRENT_UPLOADS = 2;

export function ProductImageUpload({
  value = [],
  onChange,
  coverImage,
  onCoverChange,
  maxImages = 5,
}: ProductImageUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const uploadCounterRef = useRef<number>(0);

  const images = useMemo(() => sanitizeImageUrls(value), [value]);
  const latestImagesRef = useRef<string[]>(images);
  useEffect(() => {
    latestImagesRef.current = images;
  }, [images]);

  const resolvedCover = coverImage && images.includes(coverImage) ? coverImage : images[0];
  const latestCoverRef = useRef<string | undefined>(resolvedCover);
  useEffect(() => {
    latestCoverRef.current = resolvedCover;
  }, [resolvedCover]);

  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [uploadErrors, setUploadErrors] = useState<FailedUploadItem[]>([]);
  // Map of uploaded server URL -> local blob: preview URL for instant/fallback display
  const [localPreviewMap, setLocalPreviewMap] = useState<Record<string, string>>({});
  // Map of server URL -> failing resolved remote URL (when <img> fires onError)
  const [brokenRemoteUrls, setBrokenRemoteUrls] = useState<Record<string, string>>({});
  // Guard against infinite onError if a local fallback blob URL also cannot be decoded by <img>
  const [unrecoverableLocalUrls, setUnrecoverableLocalUrls] = useState<Record<string, boolean>>({});

  const isUploading = pendingUploads.length > 0;

  useEffect(() => {
    const activeUrls = objectUrlsRef.current;
    return () => {
      activeUrls.forEach((url) => URL.revokeObjectURL(url));
      activeUrls.clear();
    };
  }, []);

  const revokeObjectUrl = (url?: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    objectUrlsRef.current.delete(url);
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;

    const currentCount = latestImagesRef.current.length + pendingUploads.length;
    if (currentCount + files.length > maxImages) {
      toast.error(`حداکثر ${maxImages} تصویر مجاز است`);
      return;
    }

    uploadCounterRef.current += 1;
    const batchId = `batch-${uploadCounterRef.current}`;
    const newPendingItems: PendingUploadItem[] = files.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(previewUrl);
      return {
        id: `${batchId}-${idx}`,
        file,
        fileName: file.name,
        previewUrl,
      };
    });

    setUploadErrors([]);
    setPendingUploads((prev) => [...prev, ...newPendingItems]);

    const succeededUrls: string[] = [];
    const failedItems: FailedUploadItem[] = [];
    let nextQueueIndex = 0;

    const runWorker = async () => {
      while (nextQueueIndex < newPendingItems.length) {
        const item = newPendingItems[nextQueueIndex++];
        try {
          validateImageFile(item.file);
          const rawUrl = await uploadImage(item.file, "product");
          const trimmedUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";
          if (!trimmedUrl) {
            throw new Error("آدرس تصویر معتبری از سرور دریافت نشد.");
          }

          succeededUrls.push(trimmedUrl);
          setLocalPreviewMap((prev) => ({
            ...prev,
            [trimmedUrl]: item.previewUrl,
          }));

          const nextImages = sanitizeImageUrls([...latestImagesRef.current, trimmedUrl]);
          const hadCover = Boolean(
            latestCoverRef.current && latestImagesRef.current.includes(latestCoverRef.current),
          );
          latestImagesRef.current = nextImages;
          onChange(nextImages);

          if (!hadCover && nextImages.length > 0 && onCoverChange) {
            latestCoverRef.current = nextImages[0];
            onCoverChange(nextImages[0]);
          }
        } catch (error: unknown) {
          revokeObjectUrl(item.previewUrl);
          const details = getUploadErrorDetails(error, "خطا در آپلود تصویر");
          failedItems.push({
            id: item.id,
            fileName: item.fileName,
            statusCode: details.statusCode,
            message: details.message,
          });
        } finally {
          setPendingUploads((prev) => prev.filter((p) => p.id !== item.id));
        }
      }
    };

    const workerCount = Math.min(MAX_CONCURRENT_UPLOADS, newPendingItems.length);
    await Promise.allSettled(Array.from({ length: workerCount }, () => runWorker()));

    if (failedItems.length > 0) {
      setUploadErrors(failedItems);
      if (succeededUrls.length > 0) {
        toast.warning(
          `${succeededUrls.length} تصویر آپلود شد، اما آپلود ${failedItems.length} فایل ناموفق بود`,
        );
      } else {
        const first = failedItems[0];
        const statusPrefix = first.statusCode ? `(HTTP ${first.statusCode}) ` : "";
        toast.error(`${first.fileName}: ${statusPrefix}${first.message}`);
      }
    } else if (succeededUrls.length > 0) {
      toast.success(
        succeededUrls.length === 1
          ? "تصویر با موفقیت به WebP تبدیل و آپلود شد"
          : "تصاویر با موفقیت به WebP تبدیل و آپلود شدند",
      );
    }
  };

  const handleRemoveImage = (index: number) => {
    const removed = images[index];
    const nextImages = sanitizeImageUrls(images.filter((_, i) => i !== index));
    latestImagesRef.current = nextImages;
    onChange(nextImages);

    if (removed && !nextImages.includes(removed)) {
      const blobUrl = localPreviewMap[removed];
      if (blobUrl) {
        revokeObjectUrl(blobUrl);
      }
      setLocalPreviewMap((prev) => {
        if (!(removed in prev)) return prev;
        const next = { ...prev };
        delete next[removed];
        return next;
      });
      setBrokenRemoteUrls((prev) => {
        if (!(removed in prev)) return prev;
        const next = { ...prev };
        delete next[removed];
        return next;
      });
      setUnrecoverableLocalUrls((prev) => {
        if (!(removed in prev)) return prev;
        const next = { ...prev };
        delete next[removed];
        return next;
      });
    }

    // If we just removed the cover, fall back to the new first image (or empty)
    if (onCoverChange && removed === resolvedCover) {
      const nextCover = nextImages[0] || "";
      latestCoverRef.current = nextCover || undefined;
      onCoverChange(nextCover);
    }
  };

  const handleSetCover = (img: string) => {
    onCoverChange?.(img);
  };

  const handleImageError = (imageUrl: string, resolvedUrl: string) => {
    if (brokenRemoteUrls[imageUrl]) {
      setUnrecoverableLocalUrls((prev) => ({ ...prev, [imageUrl]: true }));
      return;
    }
    console.error("Failed to load uploaded image:", resolvedUrl);
    setBrokenRemoteUrls((prev) => ({ ...prev, [imageUrl]: resolvedUrl }));
  };

  const totalCount = images.length + pendingUploads.length;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label className="flex items-center gap-2 text-sm font-medium">
            <ImageIcon className="h-4 w-4 text-primary" />
            تصاویر محصول
          </Label>
          <span className="text-xs text-muted-foreground">
            {images.length} / {maxImages}
            {pendingUploads.length > 0 && (
              <span className="mr-1.5 text-primary">
                ({pendingUploads.length} در حال آپلود)
              </span>
            )}
          </span>
        </div>

        {uploadErrors.length > 0 && (
          <Alert
            variant="destructive"
            dir="rtl"
            className="flex items-start gap-2.5 bg-destructive/5 [&>svg]:static [&>svg]:shrink-0 [&>svg]:mt-0.5 [&>svg~*]:pl-0 [&>svg+div]:translate-y-0"
          >
            <AlertCircle className="h-4 w-4" />
            <div className="flex-1 min-w-0 space-y-1">
              <AlertTitle className="text-sm font-semibold">
                خطا در آپلود {uploadErrors.length === 1 ? "تصویر" : `${uploadErrors.length} تصویر`}
              </AlertTitle>
              <AlertDescription>
                <ul className="space-y-1 text-xs list-disc pr-4">
                  {uploadErrors.map((err) => (
                    <li key={err.id} className="break-words">
                      <span className="font-medium">{err.fileName}</span>
                      {err.statusCode != null && (
                        <span
                          dir="ltr"
                          className="mx-1.5 inline-flex items-center rounded bg-destructive/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                        >
                          HTTP {err.statusCode}
                        </span>
                      )}
                      <span>— {err.message}</span>
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 text-destructive hover:bg-destructive/10"
              onClick={() => setUploadErrors([])}
              aria-label="بستن خطا"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </Alert>
        )}

        {(images.length > 0 || pendingUploads.length > 0) && (
          <>
            {images.length > 0 && (
              <p className="text-xs text-muted-foreground">
                روی هر تصویر کلیک کنید تا به عنوان <span className="font-medium text-foreground">تصویر اصلی</span> انتخاب شود.
              </p>
            )}
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-3">
              {images.map((imageUrl, index) => {
                const isCover = imageUrl === resolvedCover;
                const resolvedRemoteUrl = getImageUrl(imageUrl);
                const localBlobUrl = localPreviewMap[imageUrl];
                const failingUrl = brokenRemoteUrls[imageUrl];
                const isRemoteBroken = Boolean(failingUrl);
                const showFallbackPlaceholder =
                  isRemoteBroken && (!localBlobUrl || Boolean(unrecoverableLocalUrls[imageUrl]));
                const displayedSrc = isRemoteBroken && localBlobUrl ? localBlobUrl : resolvedRemoteUrl;

                return (
                  <div
                    key={`${imageUrl}-${index}`}
                    className={cn(
                      "relative group aspect-square rounded-xl overflow-hidden border-2 transition-all",
                      isCover
                        ? "border-primary shadow-md ring-2 ring-primary/30"
                        : "border-border hover:border-primary/50"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleSetCover(imageUrl)}
                      className="w-full h-full block focus:outline-none focus:ring-2 focus:ring-primary/40"
                      title={isCover ? "تصویر اصلی" : "انتخاب به عنوان تصویر اصلی"}
                    >
                      {showFallbackPlaceholder ? (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-muted/60 text-muted-foreground p-2">
                          <ImageOff className="h-6 w-6 opacity-60" />
                        </div>
                      ) : (
                        <img
                          src={displayedSrc}
                          alt={`تصویر محصول ${index + 1}`}
                          className="w-full h-full object-cover"
                          onError={() => handleImageError(imageUrl, resolvedRemoteUrl)}
                        />
                      )}

                      {/* Hover overlay */}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center pointer-events-none">
                        {!isCover && (
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 bg-background/90 text-foreground text-[10px] font-medium px-2 py-1 rounded-full">
                            <Check className="h-3 w-3" />
                            انتخاب اصلی
                          </div>
                        )}
                      </div>
                    </button>

                    {/* Cover badge */}
                    {isCover && (
                      <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 bg-primary text-primary-foreground text-[10px] font-medium px-2 py-0.5 rounded-full shadow">
                        <Star className="h-3 w-3 fill-current" />
                        اصلی
                      </div>
                    )}

                    {/* Broken remote image badge with failing URL tooltip */}
                    {isRemoteBroken && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            title={`خطا در بارگذاری از سرور: ${failingUrl}`}
                            className="absolute bottom-1.5 inset-x-1.5 z-10 flex items-center justify-center gap-1 rounded-md border border-amber-400/70 bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-sm cursor-help"
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span className="truncate">خطا در بارگذاری از سرور</span>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" dir="rtl" className="max-w-xs space-y-1 text-right">
                          <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                            دریافت تصویر از سرور با خطا مواجه شد
                          </p>
                          <p dir="ltr" className="font-mono text-[10px] break-all text-muted-foreground">
                            {failingUrl}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {/* Remove */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveImage(index);
                      }}
                      aria-label="حذف تصویر"
                      className="absolute top-1.5 left-1.5 z-10 h-6 w-6 inline-flex items-center justify-center rounded-full bg-destructive text-destructive-foreground opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shadow"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}

              {pendingUploads.map((pending) => (
                <div
                  key={pending.id}
                  aria-busy="true"
                  className="relative aspect-square rounded-xl overflow-hidden border-2 border-dashed border-primary/50 bg-muted/40"
                >
                  <img
                    src={pending.previewUrl}
                    alt={pending.fileName}
                    className="w-full h-full object-cover opacity-80"
                  />
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-background/60 backdrop-blur-[1px] px-2">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span className="text-[10px] font-medium text-foreground text-center truncate max-w-full">
                      در حال آپلود...
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {totalCount < maxImages && (
          <div className="border-2 border-dashed border-border hover:border-primary/40 transition-colors rounded-xl p-5 bg-muted/30">
            <div className="flex flex-col items-center text-center">
              <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2">
                <Upload className="h-5 w-5" />
              </div>
              <p className="text-sm text-muted-foreground mb-3">
                {totalCount === 0
                  ? "تصاویر محصول را آپلود کنید"
                  : `می‌توانید ${maxImages - totalCount} تصویر دیگر اضافه کنید`}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                {isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 ml-1 animate-spin" />
                    در حال تبدیل به WebP و آپلود...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 ml-1" />
                    {totalCount === 0 ? "انتخاب تصاویر" : "افزودن تصویر"}
                  </>
                )}
              </Button>
              {totalCount === 0 && (
                <p className="text-[11px] text-muted-foreground mt-2">
                  اولین تصویر به صورت پیش‌فرض به عنوان تصویر اصلی انتخاب می‌شود
                </p>
              )}
            </div>
          </div>
        )}

        <Input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>
    </TooltipProvider>
  );
}
