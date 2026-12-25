import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  AtSign,
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Globe,
  IdCard,
  Info,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  User as UserIcon,
  Users,
} from "lucide-react";

import { useAuthStore } from "@/store/auth-store";
import { ProfileService } from "@/services/profile-service";
import { ProfileFieldKey, resolveProfilePolicy } from "@/lib/profile-policy";
import {
  ACCESS_MODULES,
  isCatalogPermissionKey,
  modulePermissionKeys,
  permissionLabel,
} from "@/lib/access";
import { parseApiError } from "@/lib/notify-error";
import { compressImageToWebp, validateImageFile } from "@/lib/image-upload";
import { getToken, getTokenExpiry, msUntilExpiry } from "@/lib/token";
import { formatPersianDate } from "@/lib/persian-date";
import { formatPersianNumber } from "@/lib/format";
import { ChangePasswordPayload, DEFAULT_PROFILE_PREFERENCES, EditableProfileFields } from "@/types/profile";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const optionalMin = (min: number, message: string) =>
  z
    .string()
    .trim()
    .refine((val) => val.length === 0 || val.length >= min, message);

const profileSchema = z.object({
  firstName: optionalMin(2, "نام باید حداقل ۲ کاراکتر باشد"),
  lastName: optionalMin(2, "نام خانوادگی باید حداقل ۲ کاراکتر باشد"),
  displayName: optionalMin(2, "نام نمایشی باید حداقل ۲ کاراکتر باشد"),
  username: optionalMin(3, "نام کاربری باید حداقل ۳ کاراکتر باشد"),
  email: z.string().trim().email("ایمیل واردشده معتبر نیست").or(z.literal("")),
  phoneNumber: z
    .string()
    .trim()
    .refine((v) => v.length === 0 || v.length >= 10, "شماره موبایل معتبر وارد کنید"),
  description: z.string().max(1000, "توضیحات نمی‌تواند بیش از ۱۰۰۰ کاراکتر باشد"),
  jobTitle: z.string().trim().max(120, "عنوان شغلی طولانی است"),
  department: z.string().trim().max(120, "نام دپارتمان طولانی است"),
  branchName: z.string().trim().max(120, "نام شعبه طولانی است"),
  employeeCode: z.string().trim().max(40, "کد پرسنلی طولانی است"),
  nationalCode: z
    .string()
    .trim()
    .refine((v) => v.length === 0 || /^\d{10}$/.test(v), "کد ملی باید ۱۰ رقم عددی باشد"),
  birthDate: z.string().trim().max(30, "فرمت تاریخ تولد معتبر نیست"),
  city: z.string().trim().max(80, "نام شهر طولانی است"),
  address: z.string().trim().max(400, "آدرس طولانی است"),
  emergencyContact: z
    .string()
    .trim()
    .refine((v) => v.length === 0 || v.length >= 8, "شماره تماس اضطراری معتبر نیست"),
  website: z
    .string()
    .trim()
    .refine((v) => v.length === 0 || /^https?:\/\/.+/i.test(v), "آدرس وب‌سایت باید با http:// یا https:// شروع شود"),
  avatarUrl: z.string().trim(),
  preferences: z.object({
    preferredLandingPage: z.enum([
      "/",
      "/orders",
      "/products",
      "/inventory",
      "/finance",
      "/analytics",
      "/profile",
    ]),
    itemsPerPage: z.union([z.literal(10), z.literal(20), z.literal(50)]),
    compactMode: z.boolean(),
    emailNotifications: z.boolean(),
    smsNotifications: z.boolean(),
    desktopNotifications: z.boolean(),
    defaultAnalyticsRange: z.enum(["7d", "30d", "90d"]),
    defaultBranchName: z.string().trim(),
    defaultWarehouseName: z.string().trim(),
  }),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "رمز عبور فعلی را وارد کنید"),
    newPassword: z.string().min(6, "رمز عبور جدید باید حداقل ۶ کاراکتر باشد"),
    confirmPassword: z.string().min(6, "تکرار رمز عبور را وارد کنید"),
  })
  .refine((vals) => vals.newPassword === vals.confirmPassword, {
    message: "رمز عبور جدید و تکرار آن یکسان نیستند",
    path: ["confirmPassword"],
  });

type ProfileTabKey = "info" | "config" | "permissions" | "security";
const VALID_TABS = new Set<ProfileTabKey>(["info", "config", "permissions", "security"]);

function FieldLockHint({
  fieldKey,
  policy,
}: {
  fieldKey: ProfileFieldKey;
  policy: ReturnType<typeof resolveProfilePolicy>;
}) {
  const editable = policy.canEditField(fieldKey);
  if (editable) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
        <Unlock className="h-3 w-3" />
        قابل ویرایش
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-normal text-amber-600 dark:text-amber-400"
      title={policy.fieldReasons[fieldKey]}
    >
      <Lock className="h-3 w-3" />
      قفل برای نقش شما
    </span>
  );
}

export default function Profile() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

  const rawTab = searchParams.get("tab") as ProfileTabKey | null;
  const activeTab: ProfileTabKey = rawTab && VALID_TABS.has(rawTab) ? rawTab : "info";

  const handleTabChange = (val: string) => {
    const next = val as ProfileTabKey;
    const sp = new URLSearchParams(searchParams);
    if (next === "info") {
      sp.delete("tab");
    } else {
      sp.set("tab", next);
    }
    setSearchParams(sp, { replace: true });
  };

  const { data: fetchResult, isLoading } = useQuery({
    queryKey: ["my-profile", user?.id, user?.username],
    queryFn: () => ProfileService.getMyProfile(user),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const profile = fetchResult?.profile;
  const policy = useMemo(
    () => resolveProfilePolicy(profile ?? user),
    [profile, user],
  );

  const form = useForm<EditableProfileFields>({
    resolver: zodResolver(profileSchema) as Resolver<EditableProfileFields>,
    defaultValues: {
      firstName: "",
      lastName: "",
      displayName: "",
      username: "",
      email: "",
      phoneNumber: "",
      description: "",
      jobTitle: "",
      department: "",
      branchName: "",
      employeeCode: "",
      nationalCode: "",
      birthDate: "",
      city: "",
      address: "",
      emergencyContact: "",
      website: "",
      avatarUrl: "",
      preferences: DEFAULT_PROFILE_PREFERENCES,
    },
  });

  useEffect(() => {
    if (!profile) return;
    form.reset({
      firstName: profile.firstName,
      lastName: profile.lastName,
      displayName: profile.displayName,
      username: profile.username,
      email: profile.email,
      phoneNumber: profile.phoneNumber,
      description: profile.description,
      jobTitle: profile.jobTitle,
      department: profile.department,
      branchName: profile.branchName,
      employeeCode: profile.employeeCode,
      nationalCode: profile.nationalCode,
      birthDate: profile.birthDate,
      city: profile.city,
      address: profile.address,
      emergencyContact: profile.emergencyContact,
      website: profile.website,
      avatarUrl: profile.avatarUrl,
      preferences: profile.preferences,
    });
  }, [profile, form]);

  const watchedFirstName = useWatch({ control: form.control, name: "firstName" });
  const watchedLastName = useWatch({ control: form.control, name: "lastName" });
  const watchedDisplayName = useWatch({ control: form.control, name: "displayName" });
  const watchedJobTitle = useWatch({ control: form.control, name: "jobTitle" });
  const watchedDepartment = useWatch({ control: form.control, name: "department" });
  const watchedAvatarUrl = useWatch({ control: form.control, name: "avatarUrl" });

  const saveMutation = useMutation({
    mutationFn: (values: EditableProfileFields) =>
      ProfileService.updateMyProfile(user, values, policy),
    onSuccess: (res) => {
      queryClient.setQueryData(["my-profile", user?.id, user?.username], {
        profile: res.profile,
        syncSource: res.syncSource,
        backendProfileEndpointAvailable: res.syncSource === "profile-api",
      });
      if (res.syncedWithServer) {
        toast.success("اطلاعات پروفایل با موفقیت در سرور ذخیره شد", {
          id: "profile-save-ok",
        });
      } else {
        toast.warning(
          "اطلاعات پروفایل در مرورگر ذخیره شد؛ برای ذخیره دائمی در سرور، اندپوینت پروفایل در بک‌اند لازم است",
          { id: "profile-save-local" },
        );
      }
    },
    onError: (err) => {
      const parsed = parseApiError(err, "ذخیره اطلاعات پروفایل ناموفق بود");
      toast.error(parsed.userMessage, { id: "profile-save-err" });
    },
  });

  const passwordForm = useForm<ChangePasswordPayload>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const passwordMutation = useMutation({
    mutationFn: ProfileService.changeMyPassword,
    onSuccess: () => {
      toast.success("رمز عبور شما با موفقیت تغییر یافت", { id: "profile-pwd-ok" });
      passwordForm.reset();
    },
    onError: (err) => {
      const parsed = parseApiError(err, "تغییر رمز عبور با خطا مواجه شد");
      toast.error(parsed.userMessage, { id: "profile-pwd-err" });
    },
  });

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    try {
      validateImageFile(file);
      const blob = await compressImageToWebp(file, 256, 256, 0.8);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("خطا در خواندن تصویر"));
        reader.readAsDataURL(blob);
      });
      form.setValue("avatarUrl", dataUrl, { shouldDirty: true });
      toast.success("تصویر پروفایل آماده ثبت شد؛ برای ذخیره دکمه «ذخیره تغییرات» را بزنید", {
        id: "profile-avatar-ready",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "بارگذاری تصویر ناموفق بود";
      toast.error(msg, { id: "profile-avatar-err" });
    } finally {
      setAvatarBusy(false);
      e.target.value = "";
    }
  };

  const fullName = `${watchedFirstName || ""} ${watchedLastName || ""}`.trim();
  const effectiveName = watchedDisplayName?.trim() || fullName || profile?.username || user?.username || "حساب کاربری من";
  const initials =
    `${watchedFirstName?.[0] || ""}${watchedLastName?.[0] || ""}`.trim().toUpperCase() ||
    (profile?.username?.[0] || user?.username?.[0] || "U").toUpperCase();

  const roles = profile?.roles ?? user?.roles ?? [];
  const permissions = profile?.permissions ?? user?.permissions ?? [];
  const isAdmin = profile?.isAdmin ?? Boolean(user?.isAdmin);
  const catalogPermissions = permissions.filter(isCatalogPermissionKey);
  const legacyPermissions = permissions.filter((p) => !isCatalogPermissionKey(p));

  const fieldMatrix = policy.getFieldMatrix();
  const tokenExpiry = getTokenExpiry();
  const remainingMinutes = Math.max(0, Math.round(msUntilExpiry() / 60_000));
  const hasJwtToken = Boolean(getToken());

  if (isLoading && !profile) {
    return (
      <div className="space-y-6" dir="rtl">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-12 w-full max-w-2xl rounded-xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8" dir="rtl">
      {/* Profile Hero Header */}
      <Card className="relative overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/10 shadow-md">
        <div className="pointer-events-none absolute -top-20 -left-20 h-60 w-60 rounded-full bg-primary/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-12 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />

        <CardContent className="relative p-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="relative w-fit">
                <Avatar className="h-24 w-24 rounded-2xl border-2 border-primary/30 shadow-lg">
                  <AvatarImage src={watchedAvatarUrl || undefined} alt={effectiveName} className="object-cover" />
                  <AvatarFallback className="rounded-2xl bg-gradient-to-br from-primary to-primary/70 text-primary-foreground text-2xl font-bold">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarFile}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  disabled={avatarBusy}
                  onClick={() => fileInputRef.current?.click()}
                  title="تغییر تصویر پروفایل"
                  className="absolute -bottom-2 -left-2 h-8 w-8 rounded-full shadow-md"
                >
                  <Camera className="h-4 w-4" />
                </Button>
                {watchedAvatarUrl && (
                  <Button
                    type="button"
                    size="icon"
                    variant="destructive"
                    onClick={() => form.setValue("avatarUrl", "", { shouldDirty: true })}
                    title="حذف تصویر"
                    className="absolute -top-2 -left-2 h-6 w-6 rounded-full shadow-sm"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight">{effectiveName}</h1>
                  {isAdmin && (
                    <Badge className="gap-1 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/20">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      مدیر سیستم
                    </Badge>
                  )}
                  <Badge
                    variant="outline"
                    className={
                      fetchResult?.backendProfileEndpointAvailable
                        ? "gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    }
                  >
                    {fetchResult?.backendProfileEndpointAvailable ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        همگام با سرور
                      </>
                    ) : (
                      <>
                        <Info className="h-3 w-3" />
                        ذخیره‌سازی محلی + تکمیلی
                      </>
                    )}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1" dir="ltr">
                    <AtSign className="h-3.5 w-3.5" />
                    {profile?.username || user?.username}
                  </span>
                  {(watchedJobTitle || watchedDepartment) && (
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5" />
                      {[watchedJobTitle, watchedDepartment].filter(Boolean).join(" • ")}
                    </span>
                  )}
                  {(profile?.phoneNumber || user?.phoneNumber) && (
                    <span className="inline-flex items-center gap-1" dir="ltr">
                      <Phone className="h-3.5 w-3.5" />
                      {profile?.phoneNumber || user?.phoneNumber}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {roles.length > 0 ? (
                    roles.map((r) => (
                      <Badge key={r} variant="secondary" className="gap-1 text-xs">
                        <Shield className="h-3 w-3 text-primary" />
                        {r}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      بدون نقش اختصاص‌یافته
                    </Badge>
                  )}
                  <Badge variant="outline" className="gap-1 text-xs border-primary/30 text-primary">
                    <Sparkles className="h-3 w-3" />
                    {policy.tierLabel}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {policy.capabilities.isSystemAdmin && (
                <Button asChild variant="outline" size="sm" className="gap-1.5">
                  <Link to="/users">
                    <Users className="h-4 w-4" />
                    مدیریت کاربران
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link to="/settings">
                  <Settings2 className="h-4 w-4" />
                  تنظیمات فروشگاه
                </Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {!fetchResult?.backendProfileEndpointAvailable && (
        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-200">
          <Info className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle>اطلاعیه همگام‌سازی پروفایل با سرور</AlertTitle>
          <AlertDescription className="mt-1 text-xs leading-relaxed">
            اندپوینت اختصاصی پروفایل کاربر (<code dir="ltr" className="font-mono">GET/PUT /api/User/profile</code>) هنوز در بک‌اند پیاده‌سازی نشده است.
            اطلاعات تکمیلی و تنظیمات شخصی شما فعلاً در مرورگر نگهداری می‌شوند (و برای مدیران در صورت دسترسی، فیلدهای پایه از طریق{" "}
            <code dir="ltr" className="font-mono">/api/User/users/&#123;id&#125;</code> نیز همگام‌سازی می‌شوند).
          </AlertDescription>
        </Alert>
      )}

      {fetchResult?.serverErrorNotice && (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>خطای دریافت پروفایل از سرور</AlertTitle>
          <AlertDescription className="text-xs">{fetchResult.serverErrorNotice}</AlertDescription>
        </Alert>
      )}

      <Tabs value={activeTab} onValueChange={handleTabChange} dir="rtl" className="space-y-6">
        <TabsList className="grid w-full max-w-3xl grid-cols-4">
          <TabsTrigger value="info" className="gap-1.5">
            <UserIcon className="h-4 w-4 hidden sm:inline" />
            اطلاعات پروفایل
          </TabsTrigger>
          <TabsTrigger value="config" className="gap-1.5">
            <Settings2 className="h-4 w-4 hidden sm:inline" />
            پیکربندی و دسترسی نقش
          </TabsTrigger>
          <TabsTrigger value="permissions" className="gap-1.5">
            <Shield className="h-4 w-4 hidden sm:inline" />
            نقش‌ها و مجوزها
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-1.5">
            <KeyRound className="h-4 w-4 hidden sm:inline" />
            امنیت و نشست
          </TabsTrigger>
        </TabsList>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(
              (vals) => saveMutation.mutate(vals),
              () => {
                toast.error("لطفاً مقادیر نامعتبر در فرم پروفایل را اصلاح کنید", {
                  id: "profile-validation-err",
                });
              },
            )}
          >
            {/* Tab 1: Personal & Extended Profile Information */}
            <TabsContent value="info" className="space-y-6 mt-0">
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Identity & Contact */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <IdCard className="h-5 w-5 text-primary" />
                      مشخصات هویتی و تماس
                    </CardTitle>
                    <CardDescription>
                      نام، ایمیل و اطلاعات فردی خود را وارد یا ویرایش کنید. فیلدهای دارای قفل بر اساس نقش شما محدود شده‌اند.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="firstName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>نام</span>
                              <FieldLockHint fieldKey="firstName" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="نام خود را وارد کنید"
                                disabled={!policy.canEditField("firstName")}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="lastName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>نام خانوادگی</span>
                              <FieldLockHint fieldKey="lastName" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="نام خانوادگی خود را وارد کنید"
                                disabled={!policy.canEditField("lastName")}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="displayName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center justify-between">
                            <span>نام نمایشی در پنل</span>
                            <FieldLockHint fieldKey="displayName" policy={policy} />
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder="مثلاً مهندس رضایی"
                              disabled={!policy.canEditField("displayName")}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="username"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>نام کاربری</span>
                              <FieldLockHint fieldKey="username" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                dir="ltr"
                                disabled={!policy.canEditField("username")}
                                readOnly={!policy.canEditField("username")}
                                {...field}
                              />
                            </FormControl>
                            {policy.fieldReasons.username && (
                              <FormDescription className="text-[11px]">
                                {policy.fieldReasons.username}
                              </FormDescription>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="phoneNumber"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>شماره موبایل</span>
                              <FieldLockHint fieldKey="phoneNumber" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                dir="ltr"
                                placeholder="09123456789"
                                disabled={!policy.canEditField("phoneNumber")}
                                readOnly={!policy.canEditField("phoneNumber")}
                                {...field}
                              />
                            </FormControl>
                            {policy.fieldReasons.phoneNumber && (
                              <FormDescription className="text-[11px]">
                                {policy.fieldReasons.phoneNumber}
                              </FormDescription>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                              ایمیل
                            </span>
                            <FieldLockHint fieldKey="email" policy={policy} />
                          </FormLabel>
                          <FormControl>
                            <Input
                              dir="ltr"
                              type="email"
                              placeholder="name@company.com"
                              disabled={!policy.canEditField("email")}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="nationalCode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>کد ملی (اختیاری)</span>
                              <FieldLockHint fieldKey="nationalCode" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                dir="ltr"
                                maxLength={10}
                                placeholder="۱۰ رقم بدون خط تیره"
                                disabled={!policy.canEditField("nationalCode")}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="birthDate"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                                تاریخ تولد
                              </span>
                              <FieldLockHint fieldKey="birthDate" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                dir="ltr"
                                placeholder="1370/05/15"
                                disabled={!policy.canEditField("birthDate")}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* Work & Extended Extra Data */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Briefcase className="h-5 w-5 text-primary" />
                      اطلاعات سازمانی و تکمیلی
                    </CardTitle>
                    <CardDescription>
                      سمت شغلی، محل خدمت، آدرس، شماره تماس اضطراری و معرفی پروفایل را تکمیل کنید.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="jobTitle"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>سمت / عنوان شغلی</span>
                              <FieldLockHint fieldKey="jobTitle" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="مثلاً مدیر فروشگاه"
                                disabled={!policy.canEditField("jobTitle")}
                                {...field}
                              />
                            </FormControl>
                            {policy.fieldReasons.jobTitle && (
                              <FormDescription className="text-[11px]">
                                {policy.fieldReasons.jobTitle}
                              </FormDescription>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="department"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>واحد / دپارتمان</span>
                              <FieldLockHint fieldKey="department" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="مثلاً عملیات فروش / مالی"
                                disabled={!policy.canEditField("department")}
                                {...field}
                              />
                            </FormControl>
                            {policy.fieldReasons.department && (
                              <FormDescription className="text-[11px]">
                                {policy.fieldReasons.department}
                              </FormDescription>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="branchName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                                شعبه / محل خدمت
                              </span>
                              <FieldLockHint fieldKey="branchName" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="مثلاً شعبه مرکزی تهران"
                                disabled={!policy.canEditField("branchName")}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="employeeCode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>کد پرسنلی</span>
                              <FieldLockHint fieldKey="employeeCode" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                dir="ltr"
                                placeholder="EMP-1001"
                                disabled={!policy.canEditField("employeeCode")}
                                {...field}
                              />
                            </FormControl>
                            {policy.fieldReasons.employeeCode && (
                              <FormDescription className="text-[11px]">
                                {policy.fieldReasons.employeeCode}
                              </FormDescription>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="city"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                                شهر
                              </span>
                              <FieldLockHint fieldKey="city" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input placeholder="تهران" disabled={!policy.canEditField("city")} {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="emergencyContact"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center justify-between">
                              <span>شماره تماس اضطراری</span>
                              <FieldLockHint fieldKey="emergencyContact" policy={policy} />
                            </FormLabel>
                            <FormControl>
                              <Input
                                dir="ltr"
                                placeholder="09120000000"
                                disabled={!policy.canEditField("emergencyContact")}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="address"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center justify-between">
                            <span>آدرس محل سکونت یا دفتر</span>
                            <FieldLockHint fieldKey="address" policy={policy} />
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder="آدرس کامل..."
                              disabled={!policy.canEditField("address")}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="website"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                              وب‌سایت یا پروفایل سازمانی
                            </span>
                            <FieldLockHint fieldKey="website" policy={policy} />
                          </FormLabel>
                          <FormControl>
                            <Input
                              dir="ltr"
                              placeholder="https://example.com"
                              disabled={!policy.canEditField("website")}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                              درباره من / توضیحات تکمیلی
                            </span>
                            <FieldLockHint fieldKey="description" policy={policy} />
                          </FormLabel>
                          <FormControl>
                            <Textarea
                              rows={3}
                              placeholder="توضیحات شغلی، حوزه‌های مسئولیت یا یادداشت‌های تکمیلی..."
                              disabled={!policy.canEditField("description")}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </CardContent>
                </Card>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
                <div className="text-xs text-muted-foreground">
                  شناسه کاربر: <code className="font-mono bg-muted px-1.5 py-0.5 rounded">{profile?.id || "نامشخص"}</code>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => form.reset()}
                    disabled={!form.formState.isDirty || saveMutation.isPending}
                    className="gap-1.5"
                  >
                    <RotateCcw className="h-4 w-4" />
                    بازگردانی
                  </Button>
                  <Button type="submit" disabled={saveMutation.isPending} className="gap-1.5">
                    <Save className="h-4 w-4" />
                    {saveMutation.isPending ? "در حال ذخیره..." : "ذخیره تغییرات پروفایل"}
                  </Button>
                </div>
              </div>
            </TabsContent>

            {/* Tab 2: Role-Based Profile Configuration */}
            <TabsContent value="config" className="space-y-6 mt-0">
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <LayoutDashboard className="h-5 w-5 text-primary" />
                      پیکربندی شخصی محیط کار
                    </CardTitle>
                    <CardDescription>
                      گزینه‌های صفحه شروع و اعلان‌ها متناسب با نقش و دسترسی‌های شما فیلتر شده‌اند.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FormField
                      control={form.control}
                      name="preferences.preferredLandingPage"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>صفحه پیش‌فرض پس از ورود</FormLabel>
                          <Select value={field.value} onValueChange={field.onChange}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="انتخاب صفحه شروع" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {policy.availableLandingPages.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormDescription className="text-xs">
                            تنها مسیرهایی که متناسب با نقش شما هستند نمایش داده می‌شوند.
                          </FormDescription>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="preferences.itemsPerPage"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>تعداد ردیف پیش‌فرض در جداول</FormLabel>
                          <Select
                            value={String(field.value)}
                            onValueChange={(v) => field.onChange(Number(v) as 10 | 20 | 50)}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="10">{formatPersianNumber(10)} ردیف</SelectItem>
                              <SelectItem value="20">{formatPersianNumber(20)} ردیف</SelectItem>
                              <SelectItem value="50">{formatPersianNumber(50)} ردیف</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="preferences.compactMode"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                          <div className="space-y-0.5">
                            <FormLabel>نمایش فشرده جداول و لیست‌ها</FormLabel>
                            <FormDescription className="text-xs">
                              کاهش فاصله عمودی ردیف‌ها برای مشاهده داده‌های بیشتر
                            </FormDescription>
                          </div>
                          <FormControl>
                            <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <Separator />

                    <div className="space-y-3">
                      <Label className="text-sm font-medium">کانال‌های دریافت اعلان شخصی</Label>
                      {(
                        [
                          ["emailNotifications", "اعلان‌های ایمیلی"],
                          ["smsNotifications", "اعلان‌های پیامکی"],
                          ["desktopNotifications", "اعلان‌های درون پنل"],
                        ] as const
                      ).map(([prefKey, label]) => (
                        <FormField
                          key={prefKey}
                          control={form.control}
                          name={`preferences.${prefKey}`}
                          render={({ field }) => (
                            <FormItem className="flex flex-row items-center justify-between rounded-lg border px-3 py-2.5">
                              <FormLabel className="cursor-pointer font-normal">{label}</FormLabel>
                              <FormControl>
                                <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Role-specific operational preferences */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Award className="h-5 w-5 text-primary" />
                      آیتم‌های اختصاصی نقش ({policy.tierLabel})
                    </CardTitle>
                    <CardDescription>
                      این بخش بر اساس نقش‌های کاری شما تنظیمات تخصصی مرتبط را فعال می‌کند.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {policy.capabilities.isFinance && (
                      <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">پیکربندی عملیات مالی</span>
                          <Badge variant="outline">دسترسی مالی فعال</Badge>
                        </div>
                        <FormField
                          control={form.control}
                          name="preferences.defaultBranchName"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">شعبه پیش‌فرض در گزارش‌ها و تراکنش‌ها</FormLabel>
                              <FormControl>
                                <Input placeholder="مثلاً شعبه مرکزی" {...field} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </div>
                    )}

                    {policy.capabilities.isInventory && (
                      <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">پیکربندی انبارداری</span>
                          <Badge variant="outline">دسترسی انبار فعال</Badge>
                        </div>
                        <FormField
                          control={form.control}
                          name="preferences.defaultWarehouseName"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">انبار پیش‌فرض هنگام ثبت ورودی</FormLabel>
                              <FormControl>
                                <Input placeholder="مثلاً انبار اصلی" {...field} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </div>
                    )}

                    {policy.capabilities.isAnalytics && (
                      <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">پیکربندی تحلیل و گزارش‌ها</span>
                          <Badge variant="outline">دسترسی تحلیل فعال</Badge>
                        </div>
                        <FormField
                          control={form.control}
                          name="preferences.defaultAnalyticsRange"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs">بازه زمانی پیش‌فرض داشبورد رفتار</FormLabel>
                              <Select value={field.value} onValueChange={field.onChange}>
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="7d">۷ روز اخیر</SelectItem>
                                  <SelectItem value="30d">۳۰ روز اخیر</SelectItem>
                                  <SelectItem value="90d">۹۰ روز اخیر</SelectItem>
                                </SelectContent>
                              </Select>
                            </FormItem>
                          )}
                        />
                      </div>
                    )}

                    {!policy.capabilities.isFinance &&
                      !policy.capabilities.isInventory &&
                      !policy.capabilities.isAnalytics && (
                        <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                          تنظیمات تخصصی مالی، انبار یا تحلیل برای نقش فعلی شما فعال نیست. در صورت نیاز از مدیر سیستم درخواست نقش مرتبط کنید.
                        </div>
                      )}
                  </CardContent>
                  <CardFooter className="justify-end border-t pt-4">
                    <Button type="submit" disabled={saveMutation.isPending} className="gap-1.5">
                      <Save className="h-4 w-4" />
                      {saveMutation.isPending ? "در حال ذخیره..." : "ذخیره تنظیمات پروفایل"}
                    </Button>
                  </CardFooter>
                </Card>
              </div>

              {/* Transparent Role-Based Field Access Matrix */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">جدول وضعیت ویرایش فیلدهای پروفایل بر اساس نقش شما</CardTitle>
                  <CardDescription className="text-xs">
                    هر فیلد بر اساس نقش فعلی شما به‌صورت خودکار قابل ویرایش یا قفل (فقط خواندنی) است.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-lg border">
                    <Table dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead>فیلد پروفایل</TableHead>
                          <TableHead>دسته</TableHead>
                          <TableHead>وضعیت برای نقش فعلی</TableHead>
                          <TableHead>نقش مجاز برای تغییر</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {fieldMatrix.map((item) => (
                          <TableRow key={item.key}>
                            <TableCell className="font-medium">{item.label}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {item.category === "identity"
                                ? "هویتی"
                                : item.category === "organization"
                                ? "سازمانی"
                                : "تماس و نشانی"}
                            </TableCell>
                            <TableCell>
                              {item.editable ? (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                >
                                  <Unlock className="h-3 w-3" />
                                  قابل ویرایش
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                >
                                  <Lock className="h-3 w-3" />
                                  فقط خواندنی
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {item.requiredRoleLabel}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </form>
        </Form>

        {/* Tab 3: Roles & Permissions Inspection */}
        <TabsContent value="permissions" className="space-y-6 mt-0">
          <Alert>
            <Shield className="h-4 w-4" />
            <AlertTitle>حاکمیت دسترسی‌ها در سرور</AlertTitle>
            <AlertDescription className="text-xs leading-relaxed">
              تغییر نقش‌ها، وضعیت مدیر سیستم و مجوزهای کاتالوگ (<code dir="ltr" className="font-mono">module.feature.action</code>) در بخش پروفایل شخصی امکان‌پذیر نیست
              و تنها توسط مدیر دارای مجوز در صفحه مدیریت کاربران و نقش‌ها اعمال می‌شود.
            </AlertDescription>
          </Alert>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">نقش‌های اختصاص‌یافته</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {roles.length > 0 ? (
                    roles.map((role) => (
                      <Badge key={role} variant="secondary" className="gap-1.5 px-3 py-1">
                        <BadgeCheck className="h-3.5 w-3.5 text-primary" />
                        {role}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">نقشی برای این حساب ثبت نشده است</span>
                  )}
                </div>
                <Separator />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">وضعیت مدیر سیستم (isAdmin)</span>
                  <Badge variant={isAdmin ? "default" : "outline"}>
                    {isAdmin ? "فعال" : "غیرفعال"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">تعداد مجوزهای کاتالوگ</span>
                  <span className="font-bold tabular-nums">{formatPersianNumber(catalogPermissions.length)}</span>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">ماتریس مجوزهای صادرشده برای این حساب</CardTitle>
                <CardDescription className="text-xs">
                  اگر این فهرست خالی باشد یا مجوزهای قدیمی داشته باشد، درخواست‌ها در سرور با خطای ۴۰۳ مواجه می‌شوند.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {legacyPermissions.length > 0 && (
                  <Alert className="border-amber-500/40 bg-amber-500/10">
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                    <AlertTitle className="text-xs">مجوزهای قدیمی (Legacy)</AlertTitle>
                    <AlertDescription className="mt-2 flex flex-wrap gap-1.5">
                      {legacyPermissions.map((p) => (
                        <Badge key={p} variant="outline" className="font-mono text-[11px]" dir="ltr">
                          {p} ({permissionLabel(p)})
                        </Badge>
                      ))}
                    </AlertDescription>
                  </Alert>
                )}

                {catalogPermissions.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                    مجوز صریح کاتالوگ در توکن یا پاسخ کاربر وجود ندارد (یا سرور مجوزها را در پاسخ لاگین برنگردانده است).
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {ACCESS_MODULES.map((mod) => {
                      const keys = modulePermissionKeys(mod.id);
                      const granted = keys.filter((k) => catalogPermissions.includes(k));
                      if (granted.length === 0) return null;
                      return (
                        <div key={mod.id} className="rounded-lg border p-3 space-y-2">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{mod.label}</span>
                            <Badge variant="secondary" className="tabular-nums">
                              {formatPersianNumber(granted.length)} / {formatPersianNumber(keys.length)}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {granted.map((k) => (
                              <Badge key={k} variant="outline" className="text-[11px]">
                                {permissionLabel(k)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 4: Security & Active Session */}
        <TabsContent value="security" className="space-y-6 mt-0">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <KeyRound className="h-5 w-5 text-primary" />
                  تغییر رمز عبور
                </CardTitle>
                <CardDescription>
                  برای امنیت بیشتر، از رمز عبور قوی حداقل ۶ کاراکتری استفاده کنید.
                </CardDescription>
              </CardHeader>
              <Form {...passwordForm}>
                <form onSubmit={passwordForm.handleSubmit((vals) => passwordMutation.mutate(vals))}>
                  <CardContent className="space-y-4">
                    <FormField
                      control={passwordForm.control}
                      name="currentPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>رمز عبور فعلی</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input
                                type={showPasswords ? "text" : "password"}
                                className="pl-10"
                                {...field}
                              />
                              <button
                                type="button"
                                onClick={() => setShowPasswords((v) => !v)}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                aria-label={showPasswords ? "پنهان کردن رمز" : "نمایش رمز"}
                              >
                                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                              </button>
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={passwordForm.control}
                      name="newPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>رمز عبور جدید</FormLabel>
                          <FormControl>
                            <Input type={showPasswords ? "text" : "password"} {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={passwordForm.control}
                      name="confirmPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>تکرار رمز عبور جدید</FormLabel>
                          <FormControl>
                            <Input type={showPasswords ? "text" : "password"} {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </CardContent>
                  <CardFooter>
                    <Button type="submit" disabled={passwordMutation.isPending} className="w-full gap-1.5">
                      <KeyRound className="h-4 w-4" />
                      {passwordMutation.isPending ? "در حال بروزرسانی..." : "بروزرسانی رمز عبور"}
                    </Button>
                  </CardFooter>
                </form>
              </Form>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  وضعیت نشست فعلی
                </CardTitle>
                <CardDescription>اطلاعات توکن احراز هویت و زمان اعتبار نشست جاری</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <span className="text-muted-foreground">وضعیت احراز هویت</span>
                  <Badge variant={hasJwtToken ? "default" : "destructive"}>
                    {hasJwtToken ? "نشست فعال" : "نامعتبر"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <span className="text-muted-foreground">زمان باقی‌مانده تا انقضای توکن</span>
                  <span className="font-medium tabular-nums">
                    {remainingMinutes > 0 ? `${formatPersianNumber(remainingMinutes)} دقیقه` : "نامشخص"}
                  </span>
                </div>
                {tokenExpiry && (
                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <span className="text-muted-foreground">تاریخ انقضا</span>
                    <span className="text-xs font-medium">
                      {formatPersianDate(new Date(tokenExpiry))} •{" "}
                      {new Date(tokenExpiry).toLocaleTimeString("fa-IR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                )}
              </CardContent>
              <CardFooter>
                <Button
                  type="button"
                  variant="destructive"
                  className="w-full gap-2"
                  onClick={() => {
                    logout();
                    navigate("/login");
                  }}
                >
                  <LogOut className="h-4 w-4" />
                  خروج از حساب کاربری
                </Button>
              </CardFooter>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
