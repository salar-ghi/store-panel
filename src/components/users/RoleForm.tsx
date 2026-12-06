import { useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { UserService } from "@/services/user-service";
import { toast } from "@/components/ui/use-toast";
import { parseApiError } from "@/lib/notify-error";
import { requiredPermissionsSchema } from "@/lib/access";
import { AccessSelector } from "@/components/users/AccessSelector";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const roleFormSchema = z.object({
  name: z.string().trim().min(2, "نام نقش باید حداقل ۲ کاراکتر باشد"),
  permissions: requiredPermissionsSchema,
});

type FormValues = z.infer<typeof roleFormSchema>;

interface RoleFormProps {
  onRoleAdded: () => void;
}

export function RoleForm({ onRoleAdded }: RoleFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: {
      name: "",
      permissions: [],
    },
  });

  const onSubmit = async (data: FormValues) => {
    setIsSubmitting(true);
    try {
      await UserService.createRole({
        name: data.name.trim(),
        permissions: data.permissions,
      });

      toast({
        title: "نقش ایجاد شد",
        description: `نقش ${data.name.trim()} با موفقیت ایجاد شد`,
      });

      form.reset();
      onRoleAdded();
    } catch (error: unknown) {
      const parsed = parseApiError(error, "خطا در ایجاد نقش");
      toast({
        title: "خطا",
        description: parsed.userMessage,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 pt-4" dir="rtl">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>نام نقش</FormLabel>
              <FormControl>
                <Input placeholder="مثلاً Admin، Manager یا FinanceManager" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="permissions"
          render={({ field }) => (
            <FormItem>
              <AccessSelector
                value={Array.isArray(field.value) ? field.value : []}
                onChange={field.onChange}
              />
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? "در حال ایجاد..." : "ایجاد نقش"}
        </Button>
      </form>
    </Form>
  );
}
