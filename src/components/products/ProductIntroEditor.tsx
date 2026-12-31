import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Heading2,
  ImageOff,
  ImagePlus,
  Loader2,
  Text,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  getImageUrl,
  getUploadErrorDetails,
  uploadImage,
  validateImageFile,
} from "@/lib/image-upload";
import { ProductContentBlock } from "@/types/product";
import { cn } from "@/lib/utils";

interface Props {
  value: ProductContentBlock[];
  onChange: (blocks: ProductContentBlock[]) => void;
}

interface IntroUploadError {
  fileName: string;
  statusCode?: number;
  message: string;
}

const newId = () => Math.random().toString(36).slice(2, 10);

export function ProductIntroEditor({ value, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingIndex = useRef<number | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [pendingPreviewByIndex, setPendingPreviewByIndex] = useState<Record<number, string>>({});
  const [localPreviewMap, setLocalPreviewMap] = useState<Record<string, string>>({});
  const [brokenRemoteUrls, setBrokenRemoteUrls] = useState<Record<string, string>>({});
  const [unrecoverableLocalUrls, setUnrecoverableLocalUrls] = useState<Record<string, boolean>>({});
  const [uploadError, setUploadError] = useState<IntroUploadError | null>(null);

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

  const update = (index: number, patch: Partial<ProductContentBlock>) =>
    onChange(value.map((b, i) => (i === index ? { ...b, ...patch } : b)));

  const add = (type: ProductContentBlock["type"]) =>
    onChange([...value, { id: newId(), type, text: "", image: "", caption: "" }]);

  const remove = (index: number) => {
    const target = value[index];
    const nextBlocks = value.filter((_, i) => i !== index);
    onChange(nextBlocks);

    const removedImg = target?.image?.trim();
    if (removedImg && !nextBlocks.some((b) => b.image?.trim() === removedImg)) {
      const blobUrl = localPreviewMap[removedImg];
      if (blobUrl) revokeObjectUrl(blobUrl);
      setLocalPreviewMap((prev) => {
        if (!(removedImg in prev)) return prev;
        const next = { ...prev };
        delete next[removedImg];
        return next;
      });
      setBrokenRemoteUrls((prev) => {
        if (!(removedImg in prev)) return prev;
        const next = { ...prev };
        delete next[removedImg];
        return next;
      });
      setUnrecoverableLocalUrls((prev) => {
        if (!(removedImg in prev)) return prev;
        const next = { ...prev };
        delete next[removedImg];
        return next;
      });
    }
  };

  const move = (index: number, dir: -1 | 1) => {
    const to = index + dir;
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  };

  const pickImage = (index: number) => {
    pendingIndex.current = index;
    fileRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const index = pendingIndex.current;
    e.target.value = "";
    if (!file || index == null) return;

    const previewUrl = URL.createObjectURL(file);
    objectUrlsRef.current.add(previewUrl);
    setUploadError(null);
    setPendingPreviewByIndex((prev) => ({ ...prev, [index]: previewUrl }));
    setUploadingIndex(index);

    try {
      validateImageFile(file);
      const rawUrl = await uploadImage(file, "product");
      const uploadedUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";
      if (!uploadedUrl) {
        throw new Error("آدرس تصویر معتبری از سرور دریافت نشد.");
      }

      setLocalPreviewMap((prev) => ({ ...prev, [uploadedUrl]: previewUrl }));
      update(index, { image: uploadedUrl });
      toast.success("تصویر با موفقیت به WebP تبدیل و آپلود شد");
    } catch (err: unknown) {
      revokeObjectUrl(previewUrl);
      const details = getUploadErrorDetails(err, "خطا در بارگذاری تصویر");
      setUploadError({
        fileName: file.name,
        statusCode: details.statusCode,
        message: details.message,
      });
      const statusPrefix = details.statusCode ? `(HTTP ${details.statusCode}) ` : "";
      toast.error(`${file.name}: ${statusPrefix}${details.message}`);
    } finally {
      setPendingPreviewByIndex((prev) => {
        if (!(index in prev)) return prev;
        const next = { ...prev };
        delete next[index];
        return next;
      });
      setUploadingIndex(null);
    }
  };

  const handleImageError = (imageValue: string, resolvedUrl: string) => {
    if (brokenRemoteUrls[imageValue]) {
      setUnrecoverableLocalUrls((prev) => ({ ...prev, [imageValue]: true }));
      return;
    }
    console.error("Failed to load uploaded image:", resolvedUrl);
    setBrokenRemoteUrls((prev) => ({ ...prev, [imageValue]: resolvedUrl }));
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFile}
        />

        {uploadError && (
          <Alert
            variant="destructive"
            dir="rtl"
            className="flex items-start gap-2.5 bg-destructive/5 [&>svg]:static [&>svg]:shrink-0 [&>svg]:mt-0.5 [&>svg~*]:pl-0 [&>svg+div]:translate-y-0"
          >
            <AlertCircle className="h-4 w-4" />
            <div className="flex-1 min-w-0 space-y-1">
              <AlertTitle className="text-sm font-semibold">خطا در آپلود تصویر</AlertTitle>
              <AlertDescription className="text-xs break-words">
                <span className="font-medium">{uploadError.fileName}</span>
                {uploadError.statusCode != null && (
                  <span
                    dir="ltr"
                    className="mx-1.5 inline-flex items-center rounded bg-destructive/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  >
                    HTTP {uploadError.statusCode}
                  </span>
                )}
                <span>— {uploadError.message}</span>
              </AlertDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 text-destructive hover:bg-destructive/10"
              onClick={() => setUploadError(null)}
              aria-label="بستن خطا"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </Alert>
        )}

        {value.length === 0 ? (
          <div className="rounded-lg border-2 border-dashed py-8 text-center text-xs text-muted-foreground">
            هنوز محتوایی اضافه نشده است. با دکمه‌های زیر متن، عنوان یا تصویر اضافه کنید.
          </div>
        ) : (
          <div className="space-y-2.5">
            {value.map((block, index) => {
              const trimmedImage = block.image?.trim() || "";
              const pendingPreview = pendingPreviewByIndex[index];
              const resolvedRemoteUrl = trimmedImage ? getImageUrl(trimmedImage) : "";
              const localBlobUrl = trimmedImage ? localPreviewMap[trimmedImage] : undefined;
              const failingUrl = trimmedImage ? brokenRemoteUrls[trimmedImage] : undefined;
              const isRemoteBroken = Boolean(failingUrl);
              const showFallbackPlaceholder =
                isRemoteBroken &&
                (!localBlobUrl || Boolean(unrecoverableLocalUrls[trimmedImage]));
              const displayedSrc =
                isRemoteBroken && localBlobUrl ? localBlobUrl : resolvedRemoteUrl;

              return (
                <div
                  key={block.id ?? index}
                  className="rounded-lg border bg-card p-3 space-y-2"
                >
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px] gap-1">
                      {block.type === "heading" && <Heading2 className="h-3 w-3" />}
                      {block.type === "paragraph" && <Text className="h-3 w-3" />}
                      {block.type === "image" && <ImagePlus className="h-3 w-3" />}
                      {block.type === "heading"
                        ? "عنوان"
                        : block.type === "paragraph"
                        ? "متن"
                        : "تصویر"}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">
                      بلوک {index + 1}
                    </span>
                    <div className="ms-auto flex items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={index === value.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-destructive hover:bg-destructive/10"
                        onClick={() => remove(index)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {block.type === "heading" && (
                    <Input
                      value={block.text || ""}
                      onChange={(e) => update(index, { text: e.target.value })}
                      placeholder="مثال: چرا این محصول را انتخاب کنیم؟"
                      className="h-9 text-sm font-semibold"
                    />
                  )}

                  {block.type === "paragraph" && (
                    <Textarea
                      value={block.text || ""}
                      onChange={(e) => update(index, { text: e.target.value })}
                      placeholder="متن معرفی محصول را بنویسید..."
                      className="min-h-[90px] text-sm leading-6"
                    />
                  )}

                  {block.type === "image" && (
                    <div className="space-y-2">
                      <div className="relative">
                        <button
                          type="button"
                          disabled={uploadingIndex === index}
                          onClick={() => pickImage(index)}
                          className={cn(
                            "w-full rounded-lg border border-dashed overflow-hidden transition-colors hover:border-primary/60",
                            !trimmedImage && !pendingPreview && "py-7 text-xs text-muted-foreground"
                          )}
                        >
                          {uploadingIndex === index && pendingPreview ? (
                            <div className="relative w-full">
                              <img
                                src={pendingPreview}
                                alt={block.caption || "پیش‌نمایش تصویر معرفی محصول"}
                                className="w-full max-h-56 object-contain bg-muted/30 opacity-80"
                              />
                              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-background/60 backdrop-blur-[1px]">
                                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                <span className="text-xs font-medium text-foreground">
                                  در حال تبدیل به WebP و آپلود...
                                </span>
                              </div>
                            </div>
                          ) : uploadingIndex === index ? (
                            <span className="flex items-center justify-center gap-1.5 py-7 text-xs text-muted-foreground">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              در حال تبدیل به WebP و آپلود...
                            </span>
                          ) : trimmedImage ? (
                            showFallbackPlaceholder ? (
                              <div className="flex flex-col items-center justify-center gap-1.5 py-8 bg-muted/40 text-muted-foreground">
                                <ImageOff className="h-7 w-7 opacity-60" />
                                <span className="text-xs">تصویر از سرور بارگذاری نشد</span>
                              </div>
                            ) : (
                              <img
                                src={displayedSrc}
                                alt={block.caption || "تصویر معرفی محصول"}
                                className="w-full max-h-56 object-contain bg-muted/30"
                                onError={() => handleImageError(trimmedImage, resolvedRemoteUrl)}
                              />
                            )
                          ) : (
                            <span className="flex items-center justify-center gap-1.5">
                              <ImagePlus className="h-4 w-4" />
                              انتخاب تصویر
                            </span>
                          )}
                        </button>

                        {isRemoteBroken && uploadingIndex !== index && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                tabIndex={0}
                                title={`خطا در بارگذاری از سرور: ${failingUrl}`}
                                className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-md border border-amber-400/70 bg-amber-500/95 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm cursor-help"
                              >
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span>خطا در بارگذاری از سرور</span>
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
                      </div>

                      <Input
                        value={block.caption || ""}
                        onChange={(e) => update(index, { caption: e.target.value })}
                        placeholder="زیرنویس تصویر (اختیاری)"
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => add("heading")}>
            <Heading2 className="h-3.5 w-3.5 ml-1" />
            افزودن عنوان
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => add("paragraph")}>
            <Text className="h-3.5 w-3.5 ml-1" />
            افزودن متن
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => add("image")}>
            <ImagePlus className="h-3.5 w-3.5 ml-1" />
            افزودن تصویر
          </Button>
        </div>
      </div>
    </TooltipProvider>
  );
}
