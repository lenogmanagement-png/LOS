import { useState } from "react";
import { Link } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { useRequestPasswordReset } from "@workspace/api-client-react";

import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { spring } from "@/lib/motion";

const resetSchema = z.object({
  email: z.string().email("Please enter a valid work email"),
});

export default function ResetPassword() {
  const { toast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const requestReset = useRequestPasswordReset();

  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = (values: z.infer<typeof resetSchema>) => {
    requestReset.mutate({
      data: { email: values.email }
    }, {
      onSuccess: () => {
        setSubmitted(true);
      },
      onError: (error: any) => {
        toast({
          title: "Request failed",
          description: error.message || "Failed to submit reset request. Please try again.",
          variant: "destructive",
        });
      }
    });
  };

  return (
    <AuthShell title="Reset your password" subtitle="Enter your work email and the admin team will help you get back in.">
      {submitted ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 text-center">
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={spring}
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#0D7259]/10 text-[#0D7259]"
          >
            <CheckCircle2 className="h-7 w-7" />
          </motion.div>
          <p className="text-sm text-gray-600">
            Your request has been submitted to the admin team. They will contact you to verify your identity.
          </p>
          <Button variant="outline" className="h-11 w-full" asChild>
            <Link href="/"><ArrowLeft className="h-4 w-4" />Back to sign in</Link>
          </Button>
        </motion.div>
      ) : (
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
            <div className="space-y-3 pt-1">
              <Button type="submit" disabled={requestReset.isPending} className="h-11 w-full bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                {requestReset.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {requestReset.isPending ? "Submitting..." : "Submit request"}
              </Button>
              <Button type="button" variant="ghost" className="h-11 w-full text-gray-600" asChild>
                <Link href="/"><ArrowLeft className="h-4 w-4" />Back to sign in</Link>
              </Button>
            </div>
          </form>
        </Form>
      )}
    </AuthShell>
  );
}
