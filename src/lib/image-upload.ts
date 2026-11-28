import apiClient from '@/lib/api-client';

/**
 * Handles client-side WebP compression/resizing and multipart/form-data media uploads
 * for products, banners (desktop & mobile), categories, and brands.
 */

const rawApiBaseUrl =
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_URL ||
  'http://localhost:5000';

const API_BASE_URL = rawApiBaseUrl.replace(/\/+$/, '');

export const UPLOAD_CONFIG = {
  apiUrl: `${API_BASE_URL}/api/Media/upload`,
  baseImageUrl: API_BASE_URL,
};

export type ImageEntityType =
  | 'category'
  | 'brand'
  | 'product'
  | 'banner'
  | 'banner-desktop'
  | 'banner-mobile';

export interface ImageCompressionOptions {
  maxWidth: number;
  maxHeight: number;
  quality: number;
}

export interface MediaUploadResponse {
  url: string;
  thumbUrl?: string;
}

export const IMAGE_COMPRESSION_PRESETS: Record<ImageEntityType, ImageCompressionOptions> = {
  product: { maxWidth: 1200, maxHeight: 1200, quality: 0.82 },
  banner: { maxWidth: 1600, maxHeight: 600, quality: 0.82 },
  'banner-desktop': { maxWidth: 1600, maxHeight: 600, quality: 0.82 },
  'banner-mobile': { maxWidth: 800, maxHeight: 500, quality: 0.80 },
  category: { maxWidth: 400, maxHeight: 400, quality: 0.82 },
  brand: { maxWidth: 400, maxHeight: 400, quality: 0.82 },
};

const NORMALIZED_ENTITY_TYPE: Record<ImageEntityType, 'category' | 'brand' | 'product' | 'banner'> = {
  category: 'category',
  brand: 'brand',
  product: 'product',
  banner: 'banner',
  'banner-desktop': 'banner',
  'banner-mobile': 'banner',
};

const ENTITY_MEDIA_FOLDER: Record<ImageEntityType, string> = {
  category: 'categories',
  brand: 'brands',
  product: 'products',
  banner: 'banners',
  'banner-desktop': 'banners',
  'banner-mobile': 'banners',
};

const LOCAL_PUBLIC_ASSETS = new Set(['/placeholder.svg', '/favicon.ico', '/robots.txt']);

function buildUploadFileName(originalName: string, mimeType: string): string {
  const baseName =
    originalName
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'image';

  if (mimeType === 'image/svg+xml') return `${baseName}.svg`;
  if (mimeType === 'image/webp') return `${baseName}.webp`;
  if (mimeType === 'image/png') return `${baseName}.png`;
  if (mimeType === 'image/jpeg') return `${baseName}.jpg`;
  return `${baseName}.webp`;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('خطا در خواندن فایل تصویر.'));
    img.src = objectUrl;
  });
}

/**
 * Resizes and compresses an image File into a binary WebP Blob using an off-screen Canvas.
 * SVGs are preserved as-is without rasterization.
 */
export async function compressImageToWebp(
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality = 0.82,
): Promise<Blob> {
  const isSvg =
    file.type === 'image/svg+xml' ||
    file.name.toLowerCase().endsWith('.svg');
  if (isSvg) {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  let fallbackObjectUrl: string | null = null;
  let source: CanvasImageSource;
  let sourceWidth: number;
  let sourceHeight: number;

  if (typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
    } catch {
      fallbackObjectUrl = URL.createObjectURL(file);
      const img = await loadImageElement(fallbackObjectUrl);
      source = img;
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
    }
  } else {
    fallbackObjectUrl = URL.createObjectURL(file);
    const img = await loadImageElement(fallbackObjectUrl);
    source = img;
    sourceWidth = img.naturalWidth || img.width;
    sourceHeight = img.naturalHeight || img.height;
  }

  try {
    if (!sourceWidth || !sourceHeight) {
      throw new Error('ابعاد تصویر قابل تشخیص نیست.');
    }

    const ratio = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
    const width = Math.max(1, Math.round(sourceWidth * ratio));
    const height = Math.max(1, Math.round(sourceHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('مرورگر از پردازش تصویر (Canvas) پشتیبانی نمی‌کند.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error('خطا در تبدیل تصویر به فرمت WebP.'));
          }
        },
        'image/webp',
        quality,
      );
    });

    return blob;
  } finally {
    bitmap?.close();
    if (fallbackObjectUrl) {
      URL.revokeObjectURL(fallbackObjectUrl);
    }
  }
}

function extractMediaUploadResponse(payload: unknown): MediaUploadResponse {
  if (typeof payload === 'string' && payload.trim()) {
    return { url: payload.trim() };
  }

  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const candidate =
      record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : record;

    const url =
      typeof candidate.url === 'string'
        ? candidate.url.trim()
        : typeof candidate.Url === 'string'
          ? candidate.Url.trim()
          : '';

    const thumbUrl =
      typeof candidate.thumbUrl === 'string'
        ? candidate.thumbUrl.trim()
        : typeof candidate.ThumbUrl === 'string'
          ? candidate.ThumbUrl.trim()
          : undefined;

    if (url) {
      return { url, thumbUrl };
    }
  }

  throw new Error('پاسخ نامعتبر از سرور هنگام آپلود تصویر دریافت شد.');
}

/**
 * Validates, resizes/compresses to WebP, uploads as multipart/form-data to POST /api/Media/upload,
 * and returns { url, thumbUrl } with relative media paths.
 */
export async function uploadImageWithMeta(
  file: File,
  entityType: ImageEntityType,
  options?: Partial<ImageCompressionOptions>,
): Promise<MediaUploadResponse> {
  try {
    validateImageFile(file);

    const preset = IMAGE_COMPRESSION_PRESETS[entityType];
    const maxWidth = options?.maxWidth ?? preset.maxWidth;
    const maxHeight = options?.maxHeight ?? preset.maxHeight;
    const quality = options?.quality ?? preset.quality;

    const compressedBlob = await compressImageToWebp(file, maxWidth, maxHeight, quality);
    const mimeType = compressedBlob.type || 'image/webp';
    const fileName = buildUploadFileName(file.name, mimeType);

    const normalizedEntity = NORMALIZED_ENTITY_TYPE[entityType];
    const folder = ENTITY_MEDIA_FOLDER[entityType];

    const formData = new FormData();
    formData.append('file', compressedBlob, fileName);
    formData.append('entityType', normalizedEntity);
    formData.append('folder', folder);

    const response = await apiClient.post<
      MediaUploadResponse | { data?: MediaUploadResponse } | string
    >('/api/Media/upload', formData, {
      params: {
        entityType: normalizedEntity,
        folder,
      },
    });

    return extractMediaUploadResponse(response.data);
  } catch (error) {
    console.error('Error uploading image:', error);
    throw error;
  }
}

/**
 * Compresses an image to WebP and uploads it via multipart/form-data to POST /api/Media/upload,
 * returning the stored relative media URL (e.g. "images/products/abc.webp").
 */
export async function uploadImage(
  file: File,
  entityType: ImageEntityType,
  options?: Partial<ImageCompressionOptions>,
): Promise<string> {
  const result = await uploadImageWithMeta(file, entityType, options);
  return result.url;
}

/**
 * Resolves a stored media reference (relative path like "images/products/abc.webp",
 * full URL, blob preview URL, or legacy base64) into a displayable <img> src URL.
 */
export function resolveImageUrl(imageValue?: string | null): string {
  if (!imageValue) return '';
  const trimmed = imageValue.trim();
  if (!trimmed) return '';

  // Already a data URL, local blob preview, or absolute HTTP(S) URL
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    /^https?:\/\//i.test(trimmed)
  ) {
    return trimmed;
  }

  // Local static assets served by the admin panel itself
  if (LOCAL_PUBLIC_ASSETS.has(trimmed)) {
    return trimmed;
  }

  // Backward compatibility for legacy raw Base64 strings without data: prefix
  if (trimmed.startsWith('/9j/')) {
    return `data:image/jpeg;base64,${trimmed}`;
  }
  if (trimmed.startsWith('iVBORw0KGgo')) {
    return `data:image/png;base64,${trimmed}`;
  }
  if (trimmed.startsWith('UklGR')) {
    return `data:image/webp;base64,${trimmed}`;
  }
  if (trimmed.startsWith('R0lGOD')) {
    return `data:image/gif;base64,${trimmed}`;
  }

  // Relative media path from backend (e.g. "images/products/abc.webp" or "/images/banners/xyz.webp")
  const looksLikeRelativePath =
    trimmed.startsWith('/') ||
    /^(images|uploads|media|static)\//i.test(trimmed) ||
    /\.(webp|png|jpe?g|gif|svg|avif|bmp|ico)(\?.*)?$/i.test(trimmed);

  if (looksLikeRelativePath) {
    return `${API_BASE_URL}/${trimmed.replace(/^\/+/, '')}`;
  }

  // Fallback for other legacy raw base64 payloads
  if (trimmed.length > 64 && /^[A-Za-z0-9+/]+=*$/.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed}`;
  }

  return `${API_BASE_URL}/${trimmed.replace(/^\/+/, '')}`;
}

/**
 * Backwards-compatible alias for resolveImageUrl.
 */
export function base64ToImageUrl(imageValue: string): string {
  return resolveImageUrl(imageValue);
}

/**
 * Creates a preview URL for a file before upload.
 */
export function createImagePreview(file: File): string {
  return URL.createObjectURL(file);
}

/**
 * Validates if a file is a valid image - supports all common image formats.
 */
export function validateImageFile(file: File): boolean {
  const validTypes = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/svg+xml',
    'image/bmp',
    'image/tiff',
    'image/avif',
    'image/heic',
    'image/heif',
  ];
  const maxSize = 10 * 1024 * 1024; // 10MB

  // Also check by extension if type is empty or generic
  const extension = file.name.split('.').pop()?.toLowerCase();
  const validExtensions = [
    'jpg',
    'jpeg',
    'png',
    'gif',
    'webp',
    'svg',
    'bmp',
    'tiff',
    'avif',
    'heic',
    'heif',
  ];

  const isValidType =
    validTypes.includes(file.type) ||
    Boolean(extension && validExtensions.includes(extension)) ||
    file.type.startsWith('image/');

  if (!isValidType) {
    throw new Error('فرمت فایل نامعتبر است. لطفا یک تصویر معتبر آپلود کنید.');
  }

  if (file.size > maxSize) {
    throw new Error('حجم فایل بیش از حد مجاز است. لطفا تصویری کمتر از ۱۰ مگابایت آپلود کنید.');
  }

  return true;
}

/**
 * Gets the full displayable image URL from a relative media path, full URL, or legacy base64.
 */
export function getImageUrl(imageValue?: string | null): string {
  return resolveImageUrl(imageValue);
}

/**
 * Extracts a human-readable error message from Axios or standard Error instances.
 */
export function getUploadErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const axiosLike = error as {
      response?: { data?: { message?: unknown } };
      message?: unknown;
    };
    if (typeof axiosLike.response?.data?.message === 'string' && axiosLike.response.data.message.trim()) {
      return axiosLike.response.data.message;
    }
    if (typeof axiosLike.message === 'string' && axiosLike.message.trim()) {
      return axiosLike.message;
    }
  }
  return fallback;
}
