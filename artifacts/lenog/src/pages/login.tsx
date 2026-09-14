import { useState, useEffect } from "react";
import { useSignIn, useUser } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSignInWithPassword } from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
  const passwordSignIn = useSignInWithPassword();

  useEffect(() => {
    if (isSignedIn) {
      setLocation(redirectTarget());
    }
  }, [isSignedIn, setLocation]);

  const form = useForm<z.infer<typeof signInSchema>>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  // The API checks the password and returns a one-time sign-in ticket, so there is no emailed verification code.
  const onSubmit = async (values: z.infer<typeof signInSchema>) => {
    if (!signIn) return;
    setIsLoading(true);

    try {
      const { ticket } = await passwordSignIn.mutateAsync({ data: { email: values.email, password: values.password } });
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

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#f7f8f9] p-4">
      <Card className="w-full max-w-md bg-white border-gray-200 shadow-sm">
        <CardHeader className="flex flex-col items-center space-y-4 pt-10 pb-6">
          <img src="/logo.png" alt="Lenog Logo" className="h-[60px] object-contain" />
          <div className="flex flex-col items-center space-y-1 text-center">
            <CardTitle className="text-xl font-medium text-gray-900">Sign in</CardTitle>
            <CardDescription className="text-sm text-gray-500">
              Lenog Operating System
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pb-10 px-8">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-normal text-gray-700">Work email</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        autoComplete="username"
                        className="h-11 border-gray-300 focus-visible:ring-primary focus-visible:border-primary transition-colors"
                        {...field}
                      />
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
                    <FormLabel className="text-sm font-normal text-gray-700">Password</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="current-password"
                        className="h-11 border-gray-300 focus-visible:ring-primary focus-visible:border-primary transition-colors"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex flex-col space-y-3 pt-2">
                <Button
                  type="submit"
                  disabled={busy}
                  className="h-11 w-full bg-[#116952] hover:bg-[#0e5c47] text-white font-medium shadow-sm transition-colors"
                >
                  {busy ? "Signing in..." : "Sign in"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors"
                  asChild
                >
                  <Link href="/reset-password">Reset password</Link>
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
