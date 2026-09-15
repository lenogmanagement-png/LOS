import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useChangePassword } from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(12, "Use at least 12 characters").max(128, "Use at most 128 characters"),
  confirmPassword: z.string(),
})
  .refine(values => values.newPassword === values.confirmPassword, { message: "Passwords don't match", path: ["confirmPassword"] })
  .refine(values => values.newPassword !== values.currentPassword, { message: "Choose a password different from your current one", path: ["newPassword"] });

type PasswordValues = z.infer<typeof passwordSchema>;
const fields: { name: keyof PasswordValues; label: string; autoComplete: string }[] = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password (min 12 characters)", autoComplete: "new-password" },
  { name: "confirmPassword", label: "Confirm new password", autoComplete: "new-password" },
];

export default function ChangePassword() {
  return (
    <AccountLayout title="Reset password" description="Choose a new password for signing in to Lenog. You'll stay signed in here, and your other devices will be signed out.">
      {() => <ChangePasswordForm />}
    </AccountLayout>
  );
}

function ChangePasswordForm() {
  const { toast } = useToast();
  const changePassword = useChangePassword();
  const form = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const onSubmit = (values: PasswordValues) => {
    changePassword.mutate({ data: { currentPassword: values.currentPassword, newPassword: values.newPassword } }, {
      onSuccess: ({ message }) => {
        toast({ title: "Password changed", description: message });
        form.reset();
      },
      onError: (err: any) => {
        form.setValue("currentPassword", "");
        toast({ title: "Password not changed", description: err.message, variant: "destructive" });
      },
    });
  };

  return (
    <Card className="max-w-md">
      <CardContent className="pt-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {fields.map(({ name, label, autoComplete }) => (
              <FormField key={name} control={form.control} name={name} render={({ field }) => (
                <FormItem>
                  <FormLabel>{label}</FormLabel>
                  <FormControl><Input type="password" autoComplete={autoComplete} {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            ))}
            <Button type="submit" disabled={changePassword.isPending} className="w-full bg-[#0D7259] text-white hover:bg-[#0A5C48]">
              {changePassword.isPending ? "Saving..." : "Change password"}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
