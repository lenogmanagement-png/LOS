import { useState } from "react";
import { Link } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRequestPasswordReset } from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";

const resetSchema = z.object({
  email: z.string().email("Please enter a valid work email"),
  fullName: z.string().min(2, "Full name must be at least 2 characters"),
});

// Title case normalizer
const toTitleCase = (str: string) => {
  return str.toLowerCase().split(' ').map(word => 
    word.charAt(0).toUpperCase() + word.slice(1)
  ).join(' ');
};

export default function ResetPassword() {
  const { toast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const requestReset = useRequestPasswordReset();

  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { email: "", fullName: "" },
  });

  const onSubmit = (values: z.infer<typeof resetSchema>) => {
    const normalizedFullName = toTitleCase(values.fullName);
    
    requestReset.mutate({
      data: {
        email: values.email,
        fullName: normalizedFullName,
      }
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
    <div className="min-h-screen w-full flex items-center justify-center bg-[#f7f8f9] p-4">
      <Card className="w-full max-w-md bg-white border-gray-200 shadow-sm">
        <CardHeader className="flex flex-col items-center space-y-4 pt-10 pb-6">
          <img src="/logo.png" alt="Lenog Logo" className="h-[60px] object-contain" />
          <div className="flex flex-col items-center space-y-1 text-center">
            <CardTitle className="text-xl font-medium text-gray-900">Reset Password</CardTitle>
            <CardDescription className="text-sm text-gray-500">
              Submit a password-reset request
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pb-10 px-8">
          {submitted ? (
            <div className="text-center space-y-6">
              <div className="text-sm text-gray-700 bg-gray-50 p-4 rounded-md border border-gray-100">
                Your request has been submitted to the admin team. They will contact you to verify your identity.
              </div>
              <Button 
                variant="outline" 
                className="w-full h-11 border-gray-300 text-gray-700 font-medium hover:bg-gray-50"
                asChild
              >
                <Link href="/">Back to sign in</Link>
              </Button>
            </div>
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
                  name="fullName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm font-normal text-gray-700">Full name</FormLabel>
                      <FormControl>
                        <Input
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
                    disabled={requestReset.isPending} 
                    className="h-11 w-full bg-[#116952] hover:bg-[#0e5c47] text-white font-medium shadow-sm transition-colors"
                  >
                    {requestReset.isPending ? "Submitting..." : "Submit request"}
                  </Button>
                  <Button 
                    type="button" 
                    variant="outline" 
                    className="h-11 w-full border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors"
                    asChild
                  >
                    <Link href="/">Cancel</Link>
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
