import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload, X, Image, Loader2 } from "lucide-react";
import {
  uploadImage,
  validateImageFile,
  getImageUrl,
  getUploadErrorMessage,
  ImageEntityType,
  ImageCompressionOptions,
} from "@/lib/image-upload";
import { toast } from "sonner";

interface ImageUploadProps {
  onImageUpload: (imageUrl: string) => void;
  entityType: ImageEntityType;
  compressionOptions?: Partial<ImageCompressionOptions>;
  currentImage?: string;
  label?: string;
  className?: string;
}

export function ImageUpload({
  onImageUpload,
  entityType,
  compressionOptions,
  currentImage,
  label = "تصویر",
  className = "",
}: ImageUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [uncontrolledUrl, setUncontrolledUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const localBlobUrlRef = useRef<string | null>(null);

  const revokeLocalBlobUrl = () => {
    if (localBlobUrlRef.current) {
      URL.revokeObjectURL(localBlobUrlRef.current);
      localBlobUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeLocalBlobUrl();
    };
  }, []);

  const previewUrl =
    localPreviewUrl ??
    (currentImage !== undefined
      ? currentImage
        ? getImageUrl(currentImage)
        : null
      : uncontrolledUrl);

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      validateImageFile(file);

      revokeLocalBlobUrl();
      const preview = URL.createObjectURL(file);
      localBlobUrlRef.current = preview;
      setLocalPreviewUrl(preview);

      setIsUploading(true);
      const uploadedUrl = await uploadImage(file, entityType, compressionOptions);

      revokeLocalBlobUrl();
      setLocalPreviewUrl(null);
      setUncontrolledUrl(getImageUrl(uploadedUrl));
      onImageUpload(uploadedUrl);
      toast.success("تصویر با موفقیت به WebP تبدیل و آپلود شد");
    } catch (error: unknown) {
      revokeLocalBlobUrl();
      setLocalPreviewUrl(null);
      toast.error(getUploadErrorMessage(error, "خطا در آپلود تصویر"));
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const handleRemoveImage = () => {
    revokeLocalBlobUrl();
    setLocalPreviewUrl(null);
    setUncontrolledUrl(null);
    onImageUpload("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <Label className="flex items-center gap-2">
        <Image className="h-4 w-4" />
        {label}
      </Label>

      <div className="border-2 border-dashed border-gray-300 rounded-lg p-4">
        {previewUrl ? (
          <div className="relative">
            <img
              src={previewUrl}
              alt="پیش‌نمایش تصویر"
              className="w-full h-48 object-cover rounded-lg"
            />
            {isUploading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-background/75 backdrop-blur-[1px]">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span className="text-xs font-medium text-foreground">
                  در حال تبدیل به WebP و آپلود...
                </span>
              </div>
            )}
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="absolute top-2 right-2"
              onClick={handleRemoveImage}
              disabled={isUploading}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="text-center py-8">
            <Upload className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-500 mb-4">برای آپلود تصویر کلیک کنید</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? "در حال آپلود..." : "انتخاب تصویر"}
            </Button>
          </div>
        )}
      </div>

      <Input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );
}
