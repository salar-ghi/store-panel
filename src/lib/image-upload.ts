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

const WEBP_SKIP_MAX_BYTES = 500 * 1024;
const CANVAS_TO_BLOB_TIMEOUT_MS = 10_000;
const UPLOAD_REQUEST_TIMEOUT_MS = 45_000;

function extractSafeExtension(fileName: string): string {
  const match = fileName.match(/\.([a-zA-Z0-9]{1,8})$/);
  return match ? match[1].toLowerCase() : '';
}

function buildUploadFileName(
  originalName: string,
  mimeType: string,
  preserveOriginalExt = false,
): string {
  const baseName =
    originalName
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'image';

  const normalizedMime = mimeType.toLowerCase();
  if (normalizedMime === 'image/svg+xml') return `${baseName}.svg`;
  if (normalizedMime === 'image/webp') return `${baseName}.webp`;
  if (normalizedMime === 'image/png') return `${baseName}.png`;
  if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') return `${baseName}.jpg`;
  if (normalizedMime === 'image/gif') return `${baseName}.gif`;
  if (normalizedMime === 'image/avif') return `${baseName}.avif`;
  if (normalizedMime === 'image/bmp') return `${baseName}.bmp`;
  if (normalizedMime === 'image/tiff') return `${baseName}.tiff`;
  if (normalizedMime === 'image/heic') return `${baseName}.heic`;
  if (normalizedMime === 'image/heif') return `${baseName}.heif`;

  if (preserveOriginalExt) {
    const ext = extractSafeExtension(originalName);
    if (ext) return `${baseName}.${ext}`;
  }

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

function canvasToWebpBlobWithTimeout(
  canvas: HTMLCanvasElement,
  quality: number,
  timeoutMs: number,
): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    try {
      canvas.toBlob(
        (result) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result);
        },
        'image/webp',
        quality,
      );
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

/**
 * Resizes and compresses an image File into a binary WebP Blob using an off-screen Canvas.
 * - SVGs are preserved as-is without rasterization.
 * - WebP files <= 500 KB skip Canvas re-encoding completely and return the file directly.
 * - Falls back cleanly to returning the original file if Canvas/toBlob fails, returns null, or times out.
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

  const isWebp =
    file.type.toLowerCase() === 'image/webp' ||
    (!file.type && file.name.toLowerCase().endsWith('.webp'));
  if (isWebp && file.size <= WEBP_SKIP_MAX_BYTES) {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  let resizedBitmap: ImageBitmap | null = null;
  let fallbackObjectUrl: string | null = null;
  let source: CanvasImageSource;
  let sourceWidth: number;
  let sourceHeight: number;

  try {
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

    if (!sourceWidth || !sourceHeight) {
      return file;
    }

    const ratio = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
    const width = Math.max(1, Math.round(sourceWidth * ratio));
    const height = Math.max(1, Math.round(sourceHeight * ratio));

    const needsDownscale = width < sourceWidth || height < sourceHeight;

    // Prefer off-thread createImageBitmap resize when supported to avoid stalling the main thread on 12MP+ photos
    if (needsDownscale && bitmap && typeof createImageBitmap === 'function') {
      try {
        const candidate = await createImageBitmap(bitmap, {
          resizeWidth: width,
          resizeHeight: height,
          resizeQuality: 'high',
        });
        if (candidate.width === width && candidate.height === height) {
          resizedBitmap = candidate;
          source = resizedBitmap;
          sourceWidth = width;
          sourceHeight = height;
          bitmap.close?.();
          bitmap = null;
        } else {
          candidate.close?.();
        }
      } catch {
        // Browser does not support resize options on createImageBitmap; fall back to two-step canvas downscaling
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    // Two-step downscaling when source is still >2x larger than target to keep main-thread work fast
    let drawSource: CanvasImageSource = source;
    let currentW = sourceWidth;
    let currentH = sourceHeight;

    if (currentW > width * 2 || currentH > height * 2) {
      const stepW = Math.max(width, Math.round(currentW / 2));
      const stepH = Math.max(height, Math.round(currentH / 2));
      const stepCanvas = document.createElement('canvas');
      stepCanvas.width = stepW;
      stepCanvas.height = stepH;
      const stepCtx = stepCanvas.getContext('2d');
      if (stepCtx) {
        stepCtx.imageSmoothingEnabled = true;
        stepCtx.imageSmoothingQuality = 'medium';
        stepCtx.drawImage(drawSource, 0, 0, stepW, stepH);
        drawSource = stepCanvas;
        currentW = stepW;
        currentH = stepH;
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawSource, 0, 0, width, height);

    const blob = await canvasToWebpBlobWithTimeout(canvas, quality, CANVAS_TO_BLOB_TIMEOUT_MS);
    if (!blob || blob.size === 0 || (blob.type && blob.type !== 'image/webp')) {
      return file;
    }

    return blob;
  } catch (error) {
    console.warn('Client-side WebP conversion failed, falling back to original file:', error);
    return file;
  } finally {
    resizedBitmap?.close?.();
    bitmap?.close?.();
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
    if (typeof record.data === 'string' && record.data.trim()) {
      return { url: record.data.trim() };
    }
    const candidate =
      record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : record.result && typeof record.result === 'object'
          ? (record.result as Record<string, unknown>)
          : record;

    const rawUrl =
      candidate.url ??
      candidate.Url ??
      candidate.path ??
      candidate.Path ??
      candidate.filePath ??
      candidate.FilePath ??
      candidate.fileUrl ??
      candidate.FileUrl ??
      candidate.imageUrl ??
      candidate.ImageUrl;

    const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';

    const rawThumb = candidate.thumbUrl ?? candidate.ThumbUrl ?? candidate.thumbnailUrl;
    const thumbUrl = typeof rawThumb === 'string' && rawThumb.trim() ? rawThumb.trim() : undefined;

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
    const usedOriginalFile = compressedBlob === file;
    const mimeType =
      compressedBlob.type || (usedOriginalFile ? file.type : 'image/webp') || 'image/webp';
    const fileName = buildUploadFileName(file.name, mimeType, usedOriginalFile);
    const uploadPart =
      typeof File !== 'undefined' &&
      compressedBlob instanceof File &&
      compressedBlob.name !== fileName &&
      typeof compressedBlob.arrayBuffer === 'function'
        ? new File([await compressedBlob.arrayBuffer()], fileName, { type: mimeType })
        : compressedBlob;

    const normalizedEntity = NORMALIZED_ENTITY_TYPE[entityType];
    const folder = ENTITY_MEDIA_FOLDER[entityType];

    const formData = new FormData();
    formData.append('file', uploadPart, fileName);
    formData.append('entityType', normalizedEntity);
    formData.append('folder', folder);

    const response = await apiClient.post<
      MediaUploadResponse | { data?: MediaUploadResponse } | string
    >('/api/Media/upload', formData, {
      params: {
        entityType: normalizedEntity,
        folder,
      },
      timeout: UPLOAD_REQUEST_TIMEOUT_MS,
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

  const normalizedPath = trimmed.replace(/\\/g, '/').replace(/^(\.\/)+/, '');

  // Relative media path from backend (e.g. "images/products/abc.webp" or "/images/banners/xyz.webp")
  const looksLikeRelativePath =
    normalizedPath.startsWith('/') ||
    /^(images|uploads|media|static)\//i.test(normalizedPath) ||
    /\.(webp|png|jpe?g|gif|svg|avif|bmp|ico)(\?.*)?$/i.test(normalizedPath);

  if (looksLikeRelativePath) {
    return `${API_BASE_URL}/${normalizedPath.replace(/^\/+/, '')}`;
  }

  // Fallback for other legacy raw base64 payloads
  if (trimmed.length > 64 && /^[A-Za-z0-9+/]+=*$/.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed}`;
  }

  return `${API_BASE_URL}/${normalizedPath.replace(/^\/+/, '')}`;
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

export interface UploadErrorDetails {
  statusCode?: number;
  message: string;
}

/**
 * Extracts structured HTTP status code and human-readable error message from Axios or standard Error instances.
 */
export function getUploadErrorDetails(error: unknown, fallback: string): UploadErrorDetails {
  if (error && typeof error === 'object') {
    const axiosLike = error as {
      code?: unknown;
      response?: { status?: number; data?: unknown };
      message?: unknown;
    };

    const statusCode =
      typeof axiosLike.response?.status === 'number' ? axiosLike.response.status : undefined;
    const data = axiosLike.response?.data;

    let backendMsg = '';
    if (data && typeof data === 'object') {
      const rec = data as Record<string, unknown>;
      if (typeof rec.message === 'string' && rec.message.trim()) {
        backendMsg = rec.message.trim();
      } else if (typeof rec.error === 'string' && rec.error.trim()) {
        backendMsg = rec.error.trim();
      } else if (typeof rec.title === 'string' && rec.title.trim()) {
        backendMsg = rec.title.trim();
      } else if (rec.errors && typeof rec.errors === 'object') {
        for (const val of Object.values(rec.errors as Record<string, unknown>)) {
          if (Array.isArray(val) && typeof val[0] === 'string' && val[0].trim()) {
            backendMsg = val[0].trim();
            break;
          }
          if (typeof val === 'string' && val.trim()) {
            backendMsg = val.trim();
            break;
          }
        }
      }
    } else if (typeof data === 'string' && data.trim() && !/<[a-z][\s\S]*>/i.test(data)) {
      backendMsg = data.trim();
    }

    if (backendMsg) {
      return { statusCode, message: backendMsg };
    }

    const code = typeof axiosLike.code === 'string' ? axiosLike.code : '';
    const rawMessage = typeof axiosLike.message === 'string' ? axiosLike.message.trim() : '';

    if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || /timeout/i.test(rawMessage)) {
      return {
        statusCode,
        message: 'زمان آپلود تصویر به پایان رسید (تایم‌اوت ۴۵ ثانیه). لطفاً اتصال شبکه را بررسی کرده و دوباره تلاش کنید.',
      };
    }

    if (code === 'ERR_NETWORK' || /^network error$/i.test(rawMessage)) {
      return {
        statusCode,
        message: 'خطا در برقراری ارتباط با سرور هنگام آپلود تصویر.',
      };
    }

    if (statusCode === 413) {
      return { statusCode, message: 'حجم فایل تصویر بیش از حد مجاز سرور است.' };
    }
    if (statusCode === 401 || statusCode === 403) {
      return { statusCode, message: 'دسترسی برای آپلود تصویر مجاز نیست.' };
    }
    if (statusCode === 404) {
      return { statusCode, message: 'مسیر آپلود تصویر روی سرور یافت نشد (404).' };
    }
    if (statusCode && statusCode >= 500) {
      return { statusCode, message: `خطای سرور هنگام پردازش و ذخیره تصویر (HTTP ${statusCode}).` };
    }

    if (rawMessage) {
      return { statusCode, message: rawMessage };
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return { message: error.message.trim() };
  }

  return { message: fallback };
}

/**
 * Trims URLs and filters out empty or whitespace-only entries.
 */
export function sanitizeImageUrls(urls: readonly (string | null | undefined)[]): string[] {
  return urls
    .map((url) => (typeof url === 'string' ? url.trim() : ''))
    .filter((url) => url.length > 0);
}

/**
 * Extracts a human-readable error message from Axios or standard Error instances.
 */
export function getUploadErrorMessage(error: unknown, fallback: string): string {
  return getUploadErrorDetails(error, fallback).message;
}
