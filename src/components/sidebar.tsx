
import { cn } from "@/lib/utils";
import { useSidebarStore } from "@/store/sidebar-store";
import { 
  LayoutDashboard,
  Package, 
  ShoppingBag, 
  Users, 
  BarChart3, 
  Percent, 
  Settings, 
  Box,
  Tag,
  FolderTree,
  Image,
  PictureInPicture,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ShoppingCart,
  Package as PackageIcon,
  PackageX,
  Boxes,
  Bell,
  MessageSquare,
  Inbox,
  Truck,
  Wallet,
  Receipt,
  Banknote,
  Building2,
  FileBarChart,
  LayoutGrid,
  ShieldCheck,
  BookOpen,
  Activity,
  Monitor,
  HandCoins,
  FileSpreadsheet
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { formatPersianNumber } from "@/lib/format";
import { ReviewService, reviewKeys } from "@/services/review-service";

interface SidebarProps {
  className?: string;
}

interface SidebarItemProps {
  icon: React.ElementType;
  title: string;
  path: string;
  isActive?: boolean;
  hasSubItems?: boolean;
  isExpanded?: boolean;
  badgeCount?: number;
  onClick?: () => void;
}

const sidebarItems = [
  { title: "داشبورد", path: "/", icon: LayoutDashboard },
  { title: "بنرها", path: "/banners", icon: Image },
  { title: "دسته‌بندی‌ها", path: "/categories", icon: FolderTree },
  { title: "برندها", path: "/brands", icon: Tag },
  { title: "محصولات", path: "/products", icon: Package },
  { title: "دیدگاه‌ها و امتیازات", path: "/reviews", icon: MessageSquare, badgeKey: "reviews" as const },
  { title: "تامین‌کنندگان", path: "/suppliers", icon: Truck },
  { 
    title: "انبارداری", 
    path: "/inventory", 
    icon: Boxes,
    subItems: [
      { title: "موجودی", path: "/inventory", icon: Box },
      { title: "فضاها و قفسه‌ها", path: "/inventory/storage", icon: PackageIcon },
      { title: "ثبت ورودی", path: "/inventory/inputs", icon: Inbox },
    ]
  },
  { 
    title: "سفارشات", 
    path: "/orders", 
    icon: ShoppingBag,
    subItems: [
      { title: "سفارشات جدید", path: "/orders", icon: ShoppingCart },
      { title: "سفارشات مرجوعی", path: "/orders/returned", icon: PackageX },
      { title: "تحلیل سفارشات", path: "/orders/analytics", icon: BarChart3 },
    ]
  },
  
  { 
    title: "اعلان‌ها و پیام‌ها", 
    path: "/notifications", 
    icon: Bell,
    subItems: [
      { title: "اعلان‌ها", path: "/notifications", icon: Bell },
      { title: "پیام‌ها", path: "/messages", icon: MessageSquare },
      { title: "تنظیمات اعلان‌ها", path: "/notification-settings", icon: Settings },
    ]
  },
  {
    title: "مدیریت مالی",
    path: "/finance",
    icon: Wallet,
    subItems: [
      { title: "داشبورد مالی", path: "/finance", icon: LayoutGrid },
      { title: "تراکنش‌ها", path: "/finance/transactions", icon: Receipt },
      { title: "صف تایید مالی", path: "/finance/approvals", icon: ShieldCheck },
      { title: "قبوض و پرداخت‌ها", path: "/finance/bills", icon: Receipt },
      { title: "دفتر کل و اسناد دوبل", path: "/finance/ledger", icon: BookOpen },
      { title: "حقوق و دستمزد", path: "/finance/payroll", icon: Banknote },
      { title: "شعبه‌ها و حساب‌ها", path: "/finance/branches", icon: Building2 },
      { title: "صندوق‌ها و شیفت POS", path: "/finance/pos", icon: Monitor },
      { title: "نسیه مشتریان (AR)", path: "/finance/receivables", icon: HandCoins },
      { title: "بدهی تامین‌کنندگان (AP)", path: "/finance/payables", icon: FileSpreadsheet },
      { title: "گزارش‌های مالی", path: "/finance/reports", icon: FileBarChart },
    ]
  },
  { title: "تگ‌ها", path: "/tags", icon: PictureInPicture },
  { title: "تخفیف‌ها", path: "/promotions", icon: Percent },
  { title: "کاربران", path: "/users", icon: Users },
  { title: "تحلیل‌ها", path: "/analytics", icon: BarChart3 },
  { title: "رفتار و قیف فروش", path: "/analytics/behavior", icon: Activity },
  { title: "تنظیمات", path: "/settings", icon: Settings },
];

function SidebarItem({ 
  icon: Icon, 
  title, 
  path, 
  isActive,
  hasSubItems,
  isExpanded,
  badgeCount,
  onClick
}: SidebarItemProps) {
  const { collapsed } = useSidebarStore();

  return (
    <button
      onClick={onClick}
      className={cn(
        "relative flex w-full items-center gap-2 rounded-md px-3 py-2 transition-colors",
        isActive 
          ? "bg-sidebar-accent text-sidebar-accent-foreground" 
          : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
        collapsed ? "justify-center" : "flex-row justify-between" 
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Icon className={cn("h-5 w-5 shrink-0", collapsed && "h-6 w-6")} />
        {!collapsed && <span className="truncate">{title}</span>}
      </div>
      {!collapsed && badgeCount !== undefined && badgeCount > 0 && (
        <Badge
          variant="secondary"
          className="mr-auto h-5 min-w-5 px-1.5 text-[10px] bg-warning/15 text-warning border border-warning/30 tabular-nums"
        >
          {formatPersianNumber(badgeCount)}
        </Badge>
      )}
      {collapsed && badgeCount !== undefined && badgeCount > 0 && (
        <span className="absolute top-1.5 left-1.5 h-2 w-2 rounded-full bg-warning" />
      )}
      {!collapsed && hasSubItems && (
        <div className="mr-auto">
          {isExpanded ? <ChevronLeft className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      )}
    </button>
  );
}

export function Sidebar({ className }: SidebarProps) {
  const { collapsed } = useSidebarStore();
  const location = useLocation();
  const [expandedItems, setExpandedItems] = useState<string[]>(["سفارشات", "انبارداری", "اعلان‌ها و پیام‌ها", "مدیریت مالی"]);

  const { data: pendingReviewsCount = 0 } = useQuery({
    queryKey: reviewKeys.pendingCount,
    queryFn: ReviewService.getPendingCount,
    staleTime: 60_000,
    retry: false,
  });

  const toggleExpanded = (title: string) => {
    setExpandedItems(prev => 
      prev.includes(title) 
        ? prev.filter(item => item !== title) 
        : [...prev, title]
    );
  };

  return (
    <div
      className={cn(
        "flex flex-col border-r bg-sidebar h-screen transition-all duration-300",
        collapsed ? "w-[70px]" : "w-[240px]",
        className
      )}
    >
      <div className="p-4 h-14 flex items-center border-b">
        {!collapsed && (
          <h1 className="font-semibold text-lg">مدیریت فروشگاه</h1>
        )}
        {collapsed && (
          <Box className="h-6 w-6 mx-auto" />
        )}
      </div>
      <nav className="flex-1 p-2 space-y-1 overflow-y-auto scrollbar-hidden">
        {sidebarItems.map((item) => {
          const isExpanded = expandedItems.includes(item.title);
          const hasSubItems = item.subItems && item.subItems.length > 0;
          
          return (
            <div key={item.title} className="flex flex-col">
              {hasSubItems ? (
                <SidebarItem
                  title={item.title}
                  icon={item.icon}
                  path={item.path}
                  isActive={location.pathname === item.path && !location.pathname.includes('/returned')}
                  hasSubItems={hasSubItems}
                  isExpanded={isExpanded}
                  onClick={() => toggleExpanded(item.title)}
                />
              ) : (
                <Link to={item.path}>
                  <SidebarItem
                    title={item.title}
                    icon={item.icon}
                    path={item.path}
                    badgeCount={
                      "badgeKey" in item && item.badgeKey === "reviews"
                        ? pendingReviewsCount
                        : undefined
                    }
                    isActive={location.pathname === item.path}
                  />
                </Link>
              )}
              
              {hasSubItems && !isExpanded && !collapsed && (
                <div className="mr-4 mt-1 border-r pr-2 border-sidebar-border space-y-1 animate-fade-in">
                  {item.subItems!.map(subItem => (
                    <Link key={subItem.title} to={subItem.path}>
                      <SidebarItem
                        title={subItem.title}
                        icon={subItem.icon}
                        path={subItem.path}
                        isActive={
                          subItem.path === "/orders" 
                            ? location.pathname === "/orders" && !location.pathname.includes('/returned')
                            : location.pathname.includes(subItem.path)
                        }
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}
