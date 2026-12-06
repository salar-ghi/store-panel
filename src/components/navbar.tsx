
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useSidebarStore } from "@/store/sidebar-store";
import { useAuthStore } from "@/store/auth-store";
import { Menu, Search, User, LogOut, Bell, Settings as SettingsIcon, UserCheck } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { useNavigate } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";
import { toast } from "sonner";

export function Navbar() {
  const { toggle } = useSidebarStore();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [notificationCount, setNotificationCount] = useState(0);

  const fullName = user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() : "";
  const displayTitle = user?.displayName?.trim() || fullName || user?.username || "حساب کاربری من";
  const initials =
    `${user?.firstName?.[0] || ""}${user?.lastName?.[0] || ""}`.trim().toUpperCase() ||
    user?.username?.[0]?.toUpperCase() ||
    "";

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Function to handle marking a notification as read
  const handleMarkAsRead = (notificationId: number) => {
    // Decrease notification count by 1
    setNotificationCount(prev => Math.max(0, prev - 1));
    toast.success("اعلان به عنوان خوانده شده علامت گذاری شد");
  };

  // Function to handle viewing all notifications
  const handleViewAllNotifications = () => {
    navigate('/notifications');
    // Reset notification count when viewing all
    setNotificationCount(0);
  };


  return (
    <header className="flex h-14 items-center gap-4 border-b bg-background px-4 lg:px-6">
      <Button variant="ghost" size="icon" onClick={toggle} className="h-8 w-8">
        <Menu className="h-5 w-5" />
        <span className="sr-only">باز/بستن منو</span>
      </Button>
      <div className="flex-1">
        <div className="relative md:w-64 lg:w-80">
          <Search className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="جستجو..."
            className="w-full bg-background pr-8 md:w-64 lg:w-80 text-right"
          />
        </div>
      </div>

      <div className="flex items-center gap-4">
        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative">
              <Bell className="h-5 w-5" />
              {notificationCount > 0 && (
                <Badge className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-[10px]">
                  {notificationCount}
                </Badge>
              )}
            </Button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="text-auto">اعلان‌های جدید</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="max-h-80 overflow-y-auto text-right">
              {notificationCount > 0 ? (
                <>
                  <DropdownMenuItem 
                    className="flex flex-col items-start"
                    onClick={() => handleMarkAsRead(1)}
                  >
                    <p className="font-medium">موجودی پایین محصول</p>
                    <span className="text-sm text-muted-foreground">محصول "گوشی سامسونگ A52" به حد پایین موجودی رسید.</span>
                    <span className="text-xs text-muted-foreground mt-1">20 دقیقه پیش</span>
                  </DropdownMenuItem>
                  {notificationCount > 1 && (
                    <DropdownMenuItem 
                      className="flex flex-col items-start"
                      onClick={() => handleMarkAsRead(2)}
                    >
                      <p className="font-medium">سفارش جدید</p>
                      <span className="text-sm text-muted-foreground">یک سفارش جدید از کاربر "علی محمدی" ثبت شد.</span>
                      <span className="text-xs text-muted-foreground mt-1">1 ساعت پیش</span>
                    </DropdownMenuItem>
                  )}
                  {notificationCount > 2 && (
                    <DropdownMenuItem 
                      className="flex flex-col items-start"
                      onClick={() => handleMarkAsRead(3)}
                    >
                      <p className="font-medium">محصول جدید</p>
                      <span className="text-sm text-muted-foreground">محصول جدید "هندزفری بلوتوث" به انبار اضافه شد.</span>
                      <span className="text-xs text-muted-foreground mt-1">2 ساعت پیش</span>
                    </DropdownMenuItem>
                  )}
                </>
              ) : (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  هیچ اعلان جدیدی وجود ندارد
                </div>
              )}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleViewAllNotifications}>
              <span className="mx-auto">مشاهده همه اعلان‌ها</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
          
        </DropdownMenu>
        <ThemeToggle />
        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="overflow-hidden rounded-full"
            >
              {user?.avatarUrl || initials ? (
                <Avatar className="h-8 w-8">
                  <AvatarImage src={user?.avatarUrl || undefined} alt={displayTitle} className="object-cover" />
                  <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                    {initials || <User className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
              ) : (
                <User className="h-5 w-5" />
              )}
              <span className="sr-only">منوی کاربر</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            <DropdownMenuLabel className="space-y-1">
              <div className="font-semibold truncate">{displayTitle}</div>
              {user?.username && displayTitle !== user.username && (
                <div className="text-[11px] font-normal text-muted-foreground" dir="ltr">
                  @{user.username}
                </div>
              )}
              {user?.roles && user.roles.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {user.roles.slice(0, 2).map((r) => (
                    <Badge key={r} variant="secondary" className="text-[10px]">
                      {r}
                    </Badge>
                  ))}
                </div>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/profile')} className="text-right cursor-pointer">
              <UserCheck className="ml-2 h-4 w-4" />
              پروفایل من
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate('/settings')} className="text-right cursor-pointer">
              <SettingsIcon className="ml-2 h-4 w-4" />
              تنظیمات
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-right cursor-pointer">
              <LogOut className="ml-2 h-4 w-4" />
              خروج
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
