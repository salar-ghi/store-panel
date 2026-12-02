import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { UsersHeader } from "@/components/users/UsersHeader";
import { UsersTabContent, RolesTabContent } from "@/components/users/UsersTabContent";
import { UserDetailsDialog } from "@/components/users/UserDetailsDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery } from "@tanstack/react-query";
import { UserService } from "@/services/user-service";
import { CustomerSegmentsTab } from "@/components/users/CustomerSegmentsTab";
import { BasketsTab } from "@/components/users/BasketsTab";
import { Loader2 } from "lucide-react";

const UserBehaviorTab = lazy(() => import("@/components/users/UserBehaviorTab"));

type UsersTabKey = "users" | "activity" | "segments" | "baskets" | "roles";

const VALID_TABS = new Set<UsersTabKey>([
  "users",
  "activity",
  "segments",
  "baskets",
  "roles",
]);

export default function Users() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") as UsersTabKey | null;
  const activeTab: UsersTabKey =
    rawTab && VALID_TABS.has(rawTab) ? rawTab : "users";

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [dialogDefaultTab, setDialogDefaultTab] = useState<"profile" | "activity" | "goals">("profile");
  const [refreshCounter, setRefreshCounter] = useState(0);

  const { refetch: refetchUsers } = useQuery({
    queryKey: ["users", refreshCounter],
    queryFn: UserService.getAllUsers,
    enabled: false,
  });

  const { refetch: refetchRoles } = useQuery({
    queryKey: ["roles", refreshCounter],
    queryFn: UserService.getAllRoles,
    enabled: false,
  });

  const handleUserAdded = () => {
    refetchUsers();
    setRefreshCounter((prev) => prev + 1);
  };

  const handleRoleAdded = () => {
    refetchRoles();
    setRefreshCounter((prev) => prev + 1);
  };

  const handleUserClick = (
    userId: string,
    defaultTab: "profile" | "activity" | "goals" = "profile"
  ) => {
    setDialogDefaultTab(defaultTab);
    setSelectedUserId(userId);
  };

  const handleCloseDialog = () => {
    setSelectedUserId(null);
  };

  const handleTabChange = (value: string) => {
    const next = value as UsersTabKey;
    const sp = new URLSearchParams(searchParams);
    if (next === "users") {
      sp.delete("tab");
    } else {
      sp.set("tab", next);
    }
    setSearchParams(sp, { replace: true });
  };

  return (
    <div className="space-y-6" dir="rtl">
      <UsersHeader onUserAdded={handleUserAdded} onRoleAdded={handleRoleAdded} />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full" dir="rtl">
        <TabsList className="grid w-full max-w-3xl grid-cols-5">
          <TabsTrigger value="users">لیست کاربران</TabsTrigger>
          <TabsTrigger value="activity">رفتار و فعالیت</TabsTrigger>
          <TabsTrigger value="segments">سگمنت‌ها</TabsTrigger>
          <TabsTrigger value="baskets">سبدهای خرید</TabsTrigger>
          <TabsTrigger value="roles">مدیریت نقش‌ها</TabsTrigger>
        </TabsList>

        <TabsContent value="users" dir="rtl">
          <UsersTabContent onUserClick={(id) => handleUserClick(id, "profile")} />
        </TabsContent>

        <TabsContent value="activity" dir="rtl" className="mt-6">
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            }
          >
            {activeTab === "activity" && (
              <UserBehaviorTab onSelectUser={(id) => handleUserClick(id, "activity")} />
            )}
          </Suspense>
        </TabsContent>

        <TabsContent value="segments" dir="rtl" className="mt-6">
          <CustomerSegmentsTab onUserClick={(id) => handleUserClick(id, "profile")} />
        </TabsContent>

        <TabsContent value="baskets" dir="rtl" className="mt-6">
          <BasketsTab />
        </TabsContent>

        <TabsContent value="roles" dir="rtl">
          <RolesTabContent onRoleAdded={handleRoleAdded} />
        </TabsContent>
      </Tabs>

      {selectedUserId && (
        <UserDetailsDialog
          key={`${selectedUserId}-${dialogDefaultTab}`}
          userId={selectedUserId}
          open={!!selectedUserId}
          defaultTab={dialogDefaultTab}
          onClose={handleCloseDialog}
        />
      )}
    </div>
  );
}
