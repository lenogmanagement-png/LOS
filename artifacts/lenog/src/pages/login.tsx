import { useState, useEffect } from "react";
import { useSignIn, useUser } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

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
  const [verification, setVerification] = useState<"email" | "totp" | null>(null);
  const [code, setCode] = useState("");
  const [verificationError, setVerificationError] = useState("");

  const finishSignIn = async () => {
    const { error } = await signIn.finalize({
      navigate: () => { setLocation(redirectTarget()); },
    });
    if (error) throw new Error(error.message);
  };

  const sendVerificationCode = async () => {
    setVerificationError("");
    setIsLoading(true);
    try {
      const { error } = await signIn.mfa.sendEmailCode();
      if (error) throw new Error(error.message);
      toast({ title: "Verification code sent", description: "Check your work email, including the spam folder." });
    } catch (error) {
      setVerificationError(error instanceof Error ? error.message : "Unable to send a code. Please try again.");
    } finally { setIsLoading(false); }
  };

  const verifySignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setVerificationError("");
    try {
      const { error } = verification === "totp"
        ? await signIn.mfa.verifyTOTP({ code: code.trim() })
        : await signIn.mfa.verifyEmailCode({ code: code.trim() });
      if (error) throw new Error(error.message);
      if (signIn.status !== "complete") throw new Error("Verification is not complete. Please try again.");
      await finishSignIn();
    } catch (error) {
      setVerificationError(error instanceof Error ? error.message : "Unable to verify the code.");
    } finally { setIsLoading(false); }
  };

  useEffect(() => {
    if (isSignedIn) {
      setLocation(redirectTarget());
    }
  }, [isSignedIn, setLocation]);

  const form = useForm<z.infer<typeof signInSchema>>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: z.infer<typeof signInSchema>) => {
    if (!signIn) return;
    setIsLoading(true);

    try {
      const { error } = await signIn.password({
        emailAddress: values.email,
        password: values.password,
      });

      if (error) {
        toast({
          title: "Login failed",
          description: error.longMessage || error.message || "Invalid email or password",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      if (signIn.status === 'complete') {
        await finishSignIn();
      } else if (signIn.status === "needs_client_trust" || signIn.status === "needs_second_factor") {
        const hasEmail = signIn.supportedSecondFactors?.some(factor => factor.strategy === "email_code");
        const hasTotp = signIn.supportedSecondFactors?.some(factor => factor.strategy === "totp");
        if (hasEmail || signIn.status === "needs_client_trust") {
          setVerification("email");
          form.setValue("password", "");
          await sendVerificationCode();
        } else if (hasTotp) {
          setVerification("totp");
          form.setValue("password", "");
        } else {
          throw new Error("This account requires a verification method that is not supported here. Contact your superadmin.");
        }
      } else {
        toast({
          title: "Unable to complete sign in",
          description: signIn.status === "needs_new_password"
            ? "Your password must be changed. Use Reset password to contact the superadmin."
            : `Sign-in requires another step (${signIn.status}). Please contact your superadmin.`,
          variant: "destructive",
        });
      }
    } catch (err: any) {
      console.error(err);
      toast({
        title: "Login failed",
        description: err.errors?.[0]?.longMessage || err.message || "An unexpected error occurred",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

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
          {verification ? (
            <form onSubmit={verifySignIn} className="space-y-5">
              <p className="text-sm text-gray-600">
                {verification === "email"
                  ? "Verify this sign-in using the code sent to your work email."
                  : "Enter the code from your authenticator app."}
              </p>
              <label htmlFor="verification-code" className="block text-sm text-gray-700">Verification code</label>
              <Input id="verification-code" value={code} onChange={event => setCode(event.target.value)}
                autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" required autoFocus />
              {verificationError && <p role="alert" className="text-sm text-red-600">{verificationError}</p>}
              <Button type="submit" className="w-full" disabled={isLoading || fetchStatus === "fetching" || code.length !== 6}>
                {isLoading ? "Verifying..." : "Verify and sign in"}
              </Button>
              {verification === "email" && <Button type="button" variant="outline" className="w-full"
                disabled={isLoading || fetchStatus === "fetching"} onClick={sendVerificationCode}>Send a new code</Button>}
              <Button type="button" variant="ghost" className="w-full" disabled={isLoading}
                onClick={() => { setVerification(null); setCode(""); setVerificationError(""); }}>Back to sign in</Button>
            </form>
          ) : (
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
                  disabled={isLoading || fetchStatus === "fetching"} 
                  className="h-11 w-full bg-[#116952] hover:bg-[#0e5c47] text-white font-medium shadow-sm transition-colors"
                >
                  {(isLoading || fetchStatus === "fetching") ? "Signing in..." : "Sign in"}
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
