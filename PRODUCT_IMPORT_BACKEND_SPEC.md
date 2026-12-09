# مشخصات معماری و پیاده‌سازی بک‌اند «ثبت هوشمند محصول از لینک» (Smart Product URL Import Backend Spec)
## راهنمای مهندسی ویژه سرویس `salar-ghi/RetailEcommerce` (ASP.NET Core Web API)

این سند قرارداد دقیق بین پنل فرانت‌اند (`store-panel`) و سرویس بک‌اند (`RetailEcommerce`) برای قابلیت **خزش، نرمال‌سازی، انتقال تصاویر WebP و همگام‌سازی اتمیک ویژگی‌های دسته‌بندی** در محیط Production است.

> **وضعیت سازگاری فرانت‌اند:** فرانت‌اند به‌گونه‌ای طراحی شده است که همین لحظه بدون نیاز به تغییر کد، به محض استقرار اندپوینت‌های زیر روی دامنه `api.bazarazad.shop`، به‌صورت خودکار (Tier-1) از آن‌ها استفاده می‌کند.

---

## ۱. چرا پیاده‌سازی لایه بک‌اند در محیط Production ضروری است؟

۱. **عبور استاندارد از محدودیت CORS مرورگرها:** مرورگر در دامنه `panel.bazarazad.shop` به دلیل سیاست Same-Origin اجازه خواندن مستقیم HTML صفحات فروشگاهی (ترب، باسلام، تکنولایف و...) و بایت‌های خام تصاویر CDN خارجی (`dkstatics-public.digikala.com`) روی `<canvas>` را ندارد.
۲. **پایداری و مالکیت تصاویر (Anti-Hotlink & SEO):** ذخیره مستقیم لینک CDN دیجی‌کالا در دیتابیس باعث وابستگی به سرور ثالث، ریسک حذف/بلاک شدن Referer و افت امتیاز سئو می‌شود. بک‌اند باید تصویر را دانلود، به WebP بهینه تبدیل و در فضای ذخیره‌سازی داخلی (`/images/products/...`) ذخیره کند.
۳. **امنیت شبکه و جلوگیری از SSRF:** واکشی URL خارجی باید صرفاً از سمت سرور با اعتبارسنجی DNS/IP، محدودیت حجم پاسخ و Rate Limiting انجام شود.
۴. **کاهش تعداد درخواست‌های شبکه (Bulk Attribute Sync):** برای محصولاتی که ۳۰ تا ۵۰ مشخصه فنی دارند، یک اندپوینت تراکنشی Bulk همگام‌سازی ویژگی‌ها در یک Round-Trip انجام می‌شود.

---

## ۲. مجوزهای دسترسی (RBAC & Explicit Permission Grants)

بر اساس قوانین امنیتی پروژه (`AGENTS.md`)، هیچ نقشی (حتی با فلگ `isAdmin = true`) نباید بررسی صریح مجوزهای `module.feature.action` را دور بزند:

| اندپوینت | مجوز الزامی (`Permission Claim`) | توضیح |
|---|---|---|
| `POST /api/product/import-from-url` | `catalog.products.write` | خزش و استخراج متادیتای محصول از لینک خارجی |
| `POST /api/media/upload-from-url` | `catalog.products.write` (یا `catalog.brands.write` برای لوگو) | دانلود امن تصویر خارجی، تبدیل به WebP و ذخیره داخلی |
| `POST /api/category/categories/{categoryId}/attributes/bulk-sync` | `catalog.categories.write` | تعریف دسته‌جمعی کلید ویژگی‌ها و اتصال به دسته‌بندی |

---

## ۳. اندپوینت اول: خزش و واکشی اطلاعات محصول از لینک
### `POST /api/product/import-from-url`

#### ورودی (`ImportProductFromUrlRequestDto`):
```csharp
public sealed record ImportProductFromUrlRequestDto
{
    [Required, MaxLength(2048)]
    public string Url { get; init; } = default!;

    /// <summary>"digikala" | "torob" | "basalam" | "tecnolife" | "generic"</summary>
    public string? Platform { get; init; }

    /// <summary>مثلاً "20481188" برای dkp-20481188</summary>
    public string? ExternalProductId { get; init; }

    /// <summary>مثلاً "73610868" از پارامتر ?variant_id=73610868</summary>
    public string? ExternalVariantId { get; init; }
}
```

#### دو الگوی خروجی مورد پذیرش فرانت‌اند (هر دو پشتیبانی شده‌اند):

##### الگوی الف (سریع‌ترین پیاده‌سازی در بک‌اند — SSRF-Safe Smart Proxy + Cache):
بک‌اند پس از اعتبارسنجی امنیتی URL:
- اگر `Platform == "digikala"` و `ExternalProductId` عددی است، درخواست `GET https://api.digikala.com/v2/product/{ExternalProductId}/` را با `IHttpClientFactory` ارسال کرده و JSON دریافتی را به شکل زیر برمی‌گرداند (موتور نرمال‌ساز فرانت‌اند تمام پردازش ریال به تومان، ابعاد، تنوع‌ها و ویژگی‌ها را انجام می‌دهد):
- برای سایر سایت‌ها، محتوای متنی HTML صفحه (حداکثر ۵ مگابایت) را واکشی کرده و در فیلد `rawPayload` قرار می‌دهد:

```json
{
  "success": true,
  "data": {
    "platform": "digikala",
    "contentType": "application/json",
    "rawPayload": {
      "status": 200,
      "data": {
        "product": { "...": "..." }
      }
    }
  }
}
```

##### الگوی ب (نرمال‌سازی کامل در سمت سرور — اختیاری جهت استفاده موبایل‌اپ یا سرویس‌های دیگر):
برگرداندن شیء هم‌شکل با اینترفیس `CrawledProductPayload` در `src/types/product-import.ts` (شامل `titleFa`, `breadcrumbs`, `brand`, `images`, `offers`, `variants`, `specifications`, `dimensions`, `contentBlocks`, `referencePriceIrt`).

#### الزامات فنی و امنیتی این اندپوینت:
1. **محافظت کامل در برابر SSRF (`SafeExternalUrlValidator`):**
   - فقط پروتکل‌های `https` (و در صورت نیاز `http`) مجاز باشند.
   - پیش از اتصال در `SocketsHttpHandler.ConnectCallback`، تمام رکوردهای DNS (`Dns.GetHostAddressesAsync`) بررسی شده و رنج‌های خصوصی یا داخلی رد شوند:
     - `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (Cloud Metadata!), `0.0.0.0/8`, `::1`, `fc00::/7`, `fe80::/10`.
2. **تنظیمات `HttpClient` اختصاصی:**
   - `Timeout = TimeSpan.FromSeconds(12)`
   - `MaxResponseContentBufferSize = 8 * 1024 * 1024` (۸ مگابایت)
   - `AllowAutoRedirect = true`, `MaxAutomaticRedirections = 3` (با اعتبارسنجی مجدد IP در ریدایرکت)
   - هدرهای استاندارد: `Accept: application/json, text/html`, `Accept-Language: fa-IR,fa;q=0.9,en;q=0.8`, `User-Agent: Mozilla/5.0 ...`
3. **کش هوشمند (`IMemoryCache` / Redis):**
   - کلید کش: `catalog:url-import:{sha256(normalizedUrl)}` با `AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(30)` تا خزش تکراری یک لینک فشار شبکه ایجاد نکند.
4. **محدودیت نرخ درخواست (Rate Limiting):**
   - حداکثر ۱۵ درخواست در دقیقه به ازای هر `UserId` (`429 Too Many Requests` با پیام فارسی).

---

## ۴. اندپوینت دوم: دانلود امن تصویر خارجی و تبدیل به WebP در سرور
### `POST /api/media/upload-from-url`

فرانت‌اند در `ProductImportService.ingestRemoteImage` ابتدا این اندپوینت را صدا می‌زند تا بدون درگیری با محدودیت CORS مرورگر، تصاویر گالری و لوگوی برند در سرور به WebP تبدیل و ذخیره شوند.

#### ورودی (`UploadMediaFromUrlRequestDto`):
```csharp
public sealed record UploadMediaFromUrlRequestDto
{
    [Required, MaxLength(2048)]
    public string ImageUrl { get; init; } = default!;

    /// <summary>"product" | "brand" | "category" | "banner"</summary>
    [Required]
    public string EntityType { get; init; } = "product";

    /// <summary>"products" | "brands" | "categories" | "banners"</summary>
    public string Folder { get; init; } = "products";
}
```

#### منطق پردازش در بک‌اند (پیشنهاد با `SixLabors.ImageSharp`):
1. اعتبارسنجی آدرس با `SafeExternalUrlValidator` و محدودیت سقف دانلود `10 MB`.
2. بررسی `Content-Type` و **Magic Bytes** بایت‌های اولیه فایل (صرفاً `JPEG`, `PNG`, `WebP`, `AVIF`, `GIF`).
3. تغییر اندازه با حفظ نسبت تصویر (`ResizeMode.Max`):
   - برای `product`: حداکثر `1200x1200`، انکودر `WebpEncoder { Quality = 82 }`
   - برای `brand` و `category`: حداکثر `400x400`، انکودر `WebpEncoder { Quality = 82 }`
4. تولید نسخه بندانگشتی اختیاری (`300x300`) و ذخیره در مسیر `wwwroot/images/{folder}/{guid}.webp`.
5. خروجی دقیقاً هم‌ساختار با `POST /api/Media/upload`:

```json
{
  "url": "images/products/8f9c2d1a-4b7e-4e11-9a2b-71f09e3c11d4.webp",
  "thumbUrl": "images/products/8f9c2d1a-4b7e-4e11-9a2b-71f09e3c11d4-thumb.webp"
}
```

---

## ۵. اندپوینت سوم (بهینه‌سازی پیشنهادی Enterprise): همگام‌سازی دسته‌جمعی ویژگی‌های دسته‌بندی
### `POST /api/category/categories/{categoryId}/attributes/bulk-sync`

در حال حاضر فرانت‌اند با دسته‌بندی همزمان کنترل‌شده (`BATCH_SIZE = 4`) از اندپوینت‌های موجود `POST /api/Attribute/attributes` و `POST /api/Category/categories/{id}/attributes` استفاده می‌کند و کاملاً کار می‌کند. بااین‌حال، برای اتمیک بودن کامل در دیتابیس و رساندن ۳۰ درخواست به **۱ درخواست واحد**، پیشنهاد می‌شود اندپوینت زیر اضافه گردد:

#### ورودی (`BulkSyncCategoryAttributesRequestDto`):
```csharp
public sealed record BulkSyncCategoryAttributesRequestDto
{
    public List<UpsertCategoryAttributeItemDto> Items { get; init; } = new();
}

public sealed record UpsertCategoryAttributeItemDto
{
    [Required, MaxLength(128)]
    public string Code { get; init; } = default!;

    [Required, MaxLength(200)]
    public string Name { get; init; } = default!;

    /// <summary>"String" | "Integer" | "Decimal" | "Boolean" | "Date" | "Select" | "MultiSelect"</summary>
    [Required]
    public string DataType { get; init; } = "String";

    public string? Unit { get; init; }
    public bool IsFilterable { get; init; } = true;
    public bool IsSearchable { get; init; } = true;
    public bool IsComparable { get; init; }
    public bool IsRequired { get; init; }
    public int SortOrder { get; init; }
    public List<string>? EnsureOptionValues { get; init; }
}
```

#### رفتار تراکنشی (`BeginTransactionAsync`):
1. برای هر آیتم، ابتدا در جدول `AttributeDefinitions` بر اساس `LOWER(Code)` یا `NormalizedName` جستجو می‌شود؛ در صورت نبود، رکورد جدید ایجاد می‌شود.
2. اگر `DataType` از نوع `Select` یا `MultiSelect` باشد و مقادیر `EnsureOptionValues` در `AttributeOptions` موجود نباشند، گزینه‌های جدید اضافه می‌شوند.
3. در جدول واسط `CategoryAttributeDefinitions` بررسی می‌شود که آیا این `AttributeDefinitionId` به `categoryId` (یا والدهای آن) متصل هست یا خیر؛ در صورت عدم اتصال، رکورد اتصال ثبت می‌گردد.
4. لیست نهایی `ResolvedCategoryAttributeDto` همراه با `AttributeDefinitionId` و `AttributeOptionId`ها در پاسخ برگردانده می‌شود.
