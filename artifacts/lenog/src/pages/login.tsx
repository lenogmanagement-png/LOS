import { useState, useEffect } from "react";
import { useSignIn, useUser } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Loader2 } from "lucide-react";
import { signInWithPassword, completeAccountRecovery, type PasswordResetChallenge } from "@workspace/api-client-react";

import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";

const signInSchema = z.object({
  email: z.string().email("Please enter a valid work email"),
  password: z.string().min(1, "Password is required"),
});

// Where to go after signing in. Only paths inside this app, so the link can't send people elsewhere.
function redirectTarget() {
  const target = new URLSearchParams(window.location.search).get("redirect_url");
  return target && /^\/(?![/\\])/.test(target) ? target : "/app";
}

export default function Login() {
  // Clerk Core v3 API signature
  const { signIn, fetchStatus } = useSignIn();
  const { isSignedIn } = useUser();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [resetChallenge, setResetChallenge] = useState<PasswordResetChallenge | null>(null);

  useEffect(() => {
    if (isSignedIn && !resetChallenge) {
      setLocation(redirectTarget());
    }
  }, [isSignedIn, resetChallenge, setLocation]);

  const form = useForm<z.infer<typeof signInSchema>>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  // The API checks the password and returns a one-time sign-in ticket, so there is no emailed verification code.
  const onSubmit = async (values: z.infer<typeof signInSchema>) => {
    if (!signIn) return;
    setIsLoading(true);

    try {
      const result = await signInWithPassword({ email: values.email, password: values.password }, { cache: "no-store" });
      form.setValue("password", "");
      if ("passwordResetRequired" in result) { setResetChallenge(result); return; }
      const { ticket } = result;
      const { error } = await signIn.ticket({ ticket });
      if (error) throw new Error(error.longMessage || error.message);
      if (signIn.status !== "complete") throw new Error("Sign-in could not be completed. Please try again or contact your superadmin.");
      const { error: finalizeError } = await signIn.finalize({
        navigate: () => { setLocation(redirectTarget()); },
      });
      if (finalizeError) throw new Error(finalizeError.message);
    } catch (err: any) {
      form.setValue("password", "");
      toast({
        title: "Login failed",
        description: err.message || "An unexpected error occurred",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const busy = isLoading || fetchStatus === "fetching";

  if (resetChallenge) return <CompletePasswordResetForm challenge={resetChallenge} onDone={() => setResetChallenge(null)} />;

  return (
    <AuthShell title="Welcome back" subtitle="Sign in with your work email to continue.">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium text-gray-700">Work email</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="username" placeholder="name@lenog.com.my" className="h-11" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between">
                  <FormLabel className="text-sm font-medium text-gray-700">Password</FormLabel>
                  <Link href="/reset-password" className="text-sm font-medium text-[#0D7259] hover:text-[#0A5C48] hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <FormControl>
                  <Input type="password" autoComplete="current-password" className="h-11" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button
            type="submit"
            disabled={busy}
            className="group h-11 w-full bg-[#0D7259] text-white hover:bg-[#0A5C48]"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? "Signing in..." : "Sign in"}
            {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
          </Button>
        </form>
      </Form>
    </AuthShell>
  );
}

const resetPasswordSchema = z.object({
  newPassword: z.string().min(12, "Use at least 12 characters").max(128, "Use at most 128 characters"),
  confirmPassword: z.string(),
}).refine(values => values.newPassword === values.confirmPassword, { message: "Passwords don't match", path: ["confirmPassword"] });

function CompletePasswordResetForm({ challenge, onDone }: { challenge: PasswordResetChallenge; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const form = useForm<z.infer<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { newPassword: "", confirmPassword: "" } });
  const submit = async (values: z.infer<typeof resetPasswordSchema>) => {
    setBusy(true);
    try {
      const result = await completeAccountRecovery({ resetToken: challenge.resetToken, newPassword: values.newPassword }, { cache: "no-store" });
      form.reset();
      toast({ title: "Password changed", description: result.message });
      onDone();
    } catch (error: any) { form.reset(); toast({ title: "Password reset failed", description: error.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <AuthShell title="Choose your new password" subtitle="Your temporary password has been used. Choose a new password before accessing LENOG.">
    <p className="mb-4 text-sm text-muted-foreground">Complete this step before {new Date(challenge.expiresAt).toLocaleTimeString()}. Closing this form requires a new temporary password from your superadmin.</p>
    <Form {...form}><form onSubmit={form.handleSubmit(submit)} className="space-y-4">
      {([['newPassword', 'New password'], ['confirmPassword', 'Confirm new password']] as const).map(([name, label]) => <FormField key={name} control={form.control} name={name} render={({ field }) => <FormItem><FormLabel>{label}</FormLabel><FormControl><Input type="password" autoComplete="new-password" {...field} /></FormControl><FormMessage /></FormItem>} />)}
      <Button type="submit" disabled={busy} className="w-full">{busy ? "Saving..." : "Set new password"}</Button>
      <Button type="button" variant="outline" disabled={busy} className="w-full" onClick={onDone}>Cancel reset</Button>
    </form></Form>
  </AuthShell>;
}
