import { describe, it, expect, vi, beforeEach, afterEach } from 'bun:test';
import apiClient from '@/lib/api-client';
import {
  compressImageToWebp,
  uploadImage,
  uploadImageWithMeta,
  resolveImageUrl,
  IMAGE_COMPRESSION_PRESETS,
  UPLOAD_CONFIG,
} from '@/lib/image-upload';
import {
  isValidBannerLink,
  normalizeBannerLink,
  resolveBannerPreviewHref,
  STOREFRONT_BASE_URL,
} from '@/lib/banner-link';

describe('Image Compression, Multipart Upload & Banner Links', () => {
  const originalCreateImageBitmap = (globalThis as any).createImageBitmap;
  const originalDocument = (globalThis as any).document;

  let lastCanvasSize = { width: 0, height: 0 };
  let lastToBlobArgs: { type?: string; quality?: number } = {};
  let bitmapClosed = false;

  function mockCanvasAndBitmap(srcWidth: number, srcHeight: number) {
    lastCanvasSize = { width: 0, height: 0 };
    lastToBlobArgs = {};
    bitmapClosed = false;

    (globalThis as any).createImageBitmap = async () => ({
      width: srcWidth,
      height: srcHeight,
      close: () => {
        bitmapClosed = true;
      },
    });

    (globalThis as any).document = {
      createElement: (tag: string) => {
        if (tag !== 'canvas') throw new Error(`Unexpected element: ${tag}`);
        const canvas: any = {
          width: 0,
          height: 0,
          getContext: () => ({
            imageSmoothingEnabled: false,
            imageSmoothingQuality: 'low',
            drawImage: (_img: unknown, _x: number, _y: number, w: number, h: number) => {
              lastCanvasSize = { width: w, height: h };
            },
          }),
          toBlob: (cb: (blob: Blob | null) => void, type?: string, quality?: number) => {
            lastToBlobArgs = { type, quality };
            cb(new Blob(['webp-bytes'], { type: type || 'image/webp' }));
          },
        };
        return canvas;
      },
    };
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    (globalThis as any).createImageBitmap = originalCreateImageBitmap;
    (globalThis as any).document = originalDocument;
  });

  describe('Action A1: WebP compression presets and canvas resizing', () => {
    it('defines expected dimensions and quality for every entity type', () => {
      expect(IMAGE_COMPRESSION_PRESETS.product).toEqual({ maxWidth: 1200, maxHeight: 1200, quality: 0.82 });
      expect(IMAGE_COMPRESSION_PRESETS['banner-desktop']).toEqual({ maxWidth: 1600, maxHeight: 600, quality: 0.82 });
      expect(IMAGE_COMPRESSION_PRESETS['banner-mobile']).toEqual({ maxWidth: 800, maxHeight: 500, quality: 0.80 });
      expect(IMAGE_COMPRESSION_PRESETS.category).toEqual({ maxWidth: 400, maxHeight: 400, quality: 0.82 });
      expect(IMAGE_COMPRESSION_PRESETS.brand).toEqual({ maxWidth: 400, maxHeight: 400, quality: 0.82 });
    });

    it('downscales large images preserving aspect ratio into a WebP Blob and closes bitmap', async () => {
      mockCanvasAndBitmap(2400, 1800);
      const file = new File(['raw-png'], 'camera-photo.png', { type: 'image/png' });

      const blob = await compressImageToWebp(file, 1200, 1200, 0.82);

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('image/webp');
      expect(lastCanvasSize).toEqual({ width: 1200, height: 900 });
      expect(lastToBlobArgs).toEqual({ type: 'image/webp', quality: 0.82 });
      expect(bitmapClosed).toBe(true);
    });

    it('never upscales images smaller than target bounds', async () => {
      mockCanvasAndBitmap(300, 200);
      const file = new File(['small-jpg'], 'thumb.jpg', { type: 'image/jpeg' });

      await compressImageToWebp(file, 1200, 1200, 0.82);

      expect(lastCanvasSize).toEqual({ width: 300, height: 200 });
    });

    it('preserves SVG files without canvas rasterization', async () => {
      const svgFile = new File(['<svg></svg>'], 'logo.svg', { type: 'image/svg+xml' });

      const result = await compressImageToWebp(svgFile, 400, 400, 0.82);

      expect(result).toBe(svgFile);
      expect(result.type).toBe('image/svg+xml');
    });
  });

  describe('Action A2: multipart/form-data upload to POST /api/Media/upload', () => {
    it('uploads compressed WebP Blob via FormData and returns relative url', async () => {
      mockCanvasAndBitmap(2000, 2000);
      let capturedUrl = '';
      let capturedData: unknown;
      let capturedConfig: any;

      vi.spyOn(apiClient, 'post').mockImplementationOnce(async (url, data, config) => {
        capturedUrl = url;
        capturedData = data;
        capturedConfig = config;
        return {
          data: {
            url: 'images/products/abc.webp',
            thumbUrl: 'images/products/abc-thumb.webp',
          },
        } as any;
      });

      const file = new File(['large-image'], 'Product Photo.PNG', { type: 'image/png' });
      const result = await uploadImageWithMeta(file, 'product');

      expect(capturedUrl).toBe('/api/Media/upload');
      expect(capturedData).toBeInstanceOf(FormData);
      const fd = capturedData as FormData;
      const uploadedFile = fd.get('file') as File;
      expect(uploadedFile).toBeInstanceOf(Blob);
      expect(uploadedFile.type).toBe('image/webp');
      expect(uploadedFile.name).toBe('Product-Photo.webp');
      expect(fd.get('entityType')).toBe('product');
      expect(fd.get('folder')).toBe('products');
      expect(capturedConfig?.params).toEqual({ entityType: 'product', folder: 'products' });
      expect(result).toEqual({
        url: 'images/products/abc.webp',
        thumbUrl: 'images/products/abc-thumb.webp',
      });
    });

    it('uses distinct banner desktop (1600x600, 0.82) and mobile (800x500, 0.80) settings', async () => {
      const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
        data: { url: 'images/banners/hero.webp' },
      } as any);

      mockCanvasAndBitmap(3200, 1200);
      const desktopUrl = await uploadImage(
        new File(['desktop'], 'hero.jpg', { type: 'image/jpeg' }),
        'banner-desktop',
      );
      expect(desktopUrl).toBe('images/banners/hero.webp');
      expect(lastCanvasSize).toEqual({ width: 1600, height: 600 });
      expect(lastToBlobArgs).toEqual({ type: 'image/webp', quality: 0.82 });

      mockCanvasAndBitmap(1600, 1000);
      await uploadImage(
        new File(['mobile'], 'hero-m.jpg', { type: 'image/jpeg' }),
        'banner-mobile',
      );
      expect(lastCanvasSize).toEqual({ width: 800, height: 500 });
      expect(lastToBlobArgs).toEqual({ type: 'image/webp', quality: 0.80 });
      expect(postSpy).toHaveBeenCalledTimes(2);
    });

    it('strips application/json Content-Type in apiClient request interceptor for FormData', () => {
      const handlers = (apiClient.interceptors.request as any).handlers;
      const requestHandler = handlers[0].fulfilled;
      const formData = new FormData();
      formData.append('file', new Blob(['data'], { type: 'image/webp' }), 'test.webp');

      const config = requestHandler({
        data: formData,
        headers: { 'Content-Type': 'application/json' },
      });

      expect(config.headers['Content-Type']).toBeUndefined();
    });
  });

  describe('Image URL resolution', () => {
    it('resolves relative backend media paths against API base URL', () => {
      expect(resolveImageUrl('images/products/abc.webp')).toBe(
        `${UPLOAD_CONFIG.baseImageUrl}/images/products/abc.webp`,
      );
      expect(resolveImageUrl('/images/banners/hero.webp')).toBe(
        `${UPLOAD_CONFIG.baseImageUrl}/images/banners/hero.webp`,
      );
    });

    it('preserves absolute URLs, blob/data URLs, local static assets, and legacy raw base64', () => {
      expect(resolveImageUrl('https://api.bazarazad.shop/images/p.webp')).toBe(
        'https://api.bazarazad.shop/images/p.webp',
      );
      expect(resolveImageUrl('blob:http://localhost:8080/123')).toBe('blob:http://localhost:8080/123');
      expect(resolveImageUrl('data:image/webp;base64,UklGR')).toBe('data:image/webp;base64,UklGR');
      expect(resolveImageUrl('/placeholder.svg')).toBe('/placeholder.svg');
      expect(resolveImageUrl('/9j/4AAQSkZJRg==')).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
      expect(resolveImageUrl('iVBORw0KGgoAAA==')).toBe('data:image/png;base64,iVBORw0KGgoAAA==');
    });
  });

  describe('Action A3: Relative and canonical banner links', () => {
    it('accepts relative storefront paths and canonical https URLs', () => {
      expect(isValidBannerLink('')).toBe(true);
      expect(isValidBannerLink('/')).toBe(true);
      expect(isValidBannerLink('/category/perfume')).toBe(true);
      expect(isValidBannerLink('/category/mobile')).toBe(true);
      expect(isValidBannerLink('/product/42')).toBe(true);
      expect(isValidBannerLink('/products?brand=sony&sort=price#list')).toBe(true);
      expect(isValidBannerLink('https://bazarazad.shop/category/perfume')).toBe(true);
      expect(isValidBannerLink('http://localhost:3000/product/42')).toBe(true);
    });

    it('rejects malformed or unsafe banner links', () => {
      expect(isValidBannerLink('//evil.com/phish')).toBe(false);
      expect(isValidBannerLink('javascript:alert(1)')).toBe(false);
      expect(isValidBannerLink('category/perfume')).toBe(false);
      expect(isValidBannerLink('/category/with space')).toBe(false);
      expect(isValidBannerLink('not a url')).toBe(false);
    });

    it('normalizes links and resolves storefront preview hrefs', () => {
      expect(normalizeBannerLink('  /category/perfume  ')).toBe('/category/perfume');
      expect(normalizeBannerLink('   ')).toBeUndefined();
      expect(resolveBannerPreviewHref('/category/perfume')).toBe(
        `${STOREFRONT_BASE_URL}/category/perfume`,
      );
      expect(resolveBannerPreviewHref('https://bazarazad.shop/product/42')).toBe(
        'https://bazarazad.shop/product/42',
      );
    });
  });
});
