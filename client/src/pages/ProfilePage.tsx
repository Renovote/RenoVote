import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Pencil } from "lucide-react";
import { z } from "zod";
import { AddressesCard } from "@/components/profile/AddressesCard";
import { PlanUsageCard } from "@/components/profile/PlanUsageCard";
import { McpAccessCard } from "@/components/profile/McpAccessCard";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

// TEMP: dev-only email template preview links. Remove once there's a real place for this.
const EMAIL_TEMPLATE_PREVIEWS = [
  { value: "project-invitation", label: "Project invitation" },
  { value: "welcome-user", label: "Welcome email" },
  { value: "password-reset", label: "Password reset" },
];

const userUpdateSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
});

const CURRENCIES = [
  { value: "USD", label: "USD — US Dollar" },
  { value: "CAD", label: "CAD — Canadian Dollar" },
  { value: "EUR", label: "EUR — Euro" },
  { value: "GBP", label: "GBP — British Pound" },
  { value: "AUD", label: "AUD — Australian Dollar" },
];

export default function ProfilePage() {
  const { user, features } = useAuth();
  const { toast } = useToast();
  const [editingUser, setEditingUser] = useState(false);
  const checklist = PAGE_CHECKLISTS.ProfilePage;

  const userForm = useForm<z.infer<typeof userUpdateSchema>>({
    resolver: zodResolver(userUpdateSchema),
    defaultValues: {
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: async (data: z.infer<typeof userUpdateSchema>) => {
      const response = await apiRequest("PATCH", "/api/auth/user", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      toast({ title: "Profile updated successfully" });
      setEditingUser(false);
    },
    onError: () => {
      toast({ title: "Failed to update profile", variant: "destructive" });
    },
  });

  const updateCurrencyMutation = useMutation({
    mutationFn: async (preferredCurrency: string) => {
      const response = await apiRequest("PATCH", "/api/auth/user", { preferredCurrency });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      toast({ title: "Currency preference updated" });
    },
    onError: () => {
      toast({ title: "Failed to update currency", variant: "destructive" });
    },
  });

  const updateImageCompressionMutation = useMutation({
    mutationFn: async (imageCompression: boolean) => {
      const response = await apiRequest("PATCH", "/api/auth/user", { imageCompression });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      toast({ title: "Photo compression updated" });
    },
    onError: () => {
      toast({ title: "Failed to update photo compression", variant: "destructive" });
    },
  });

  if (!user) {
    return (
      <div className="container mx-auto px-3 py-4 sm:p-6">
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const userInitials = `${user.firstName?.[0] || ""}${user.lastName?.[0] || ""}`.toUpperCase();

  return (
    <div className="container mx-auto max-w-4xl px-3 py-4 sm:p-6">
      <div className="space-y-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <Card>
          <CardHeader>
            <CardTitle>Profile Information</CardTitle>
            <CardDescription>Manage your personal information</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-6">
              <Avatar className="h-20 w-20">
                <AvatarImage
                  src={user.profileImageUrl || undefined}
                  alt={`${user.firstName} ${user.lastName}`}
                  data-testid="img-profile"
                />
                <AvatarFallback data-testid="text-profile-initials">{userInitials}</AvatarFallback>
              </Avatar>
              <div className="flex-1">
                {editingUser ? (
                  <Form {...userForm}>
                    <form
                      onSubmit={userForm.handleSubmit((data) => updateUserMutation.mutate(data))}
                      className="space-y-4"
                    >
                      <FormField
                        control={userForm.control}
                        name="firstName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>First Name</FormLabel>
                            <FormControl>
                              <Input {...field} data-testid="input-first-name" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={userForm.control}
                        name="lastName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Last Name</FormLabel>
                            <FormControl>
                              <Input {...field} data-testid="input-last-name" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <div className="flex gap-2">
                        <Button type="submit" disabled={updateUserMutation.isPending} data-testid="button-save-profile">
                          {updateUserMutation.isPending ? "Saving..." : "Save"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setEditingUser(false)}
                          data-testid="button-cancel-edit"
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  </Form>
                ) : (
                  <div>
                    <h3 className="text-2xl font-semibold" data-testid="text-user-name">
                      {user.firstName} {user.lastName}
                    </h3>
                    <p className="text-muted-foreground" data-testid="text-user-email">
                      {user.email}
                    </p>
                    <Button
                      variant="outline"
                      className="mt-4"
                      onClick={() => setEditingUser(true)}
                      data-testid="button-edit-profile"
                    >
                      <Pencil className="h-4 w-4 mr-2" />
                      Edit Profile
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Preferences</CardTitle>
            <CardDescription>Choose how prices and photos are handled across your projects</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-2 sm:max-w-xs">
              <Label htmlFor="preferred-currency">Currency</Label>
              <Select
                value={user.preferredCurrency || "USD"}
                disabled={updateCurrencyMutation.isPending}
                onValueChange={(value) => updateCurrencyMutation.mutate(value)}
              >
                <SelectTrigger id="preferred-currency" data-testid="select-preferred-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((currency) => (
                    <SelectItem key={currency.value} value={currency.value}>
                      {currency.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="mt-6 flex items-start justify-between gap-4 sm:max-w-xl">
              <div className="space-y-1">
                <Label htmlFor="image-compression">Compress photos when uploading</Label>
                <p className="text-sm text-muted-foreground">
                  Converts JPEG and PNG photos to WebP in your browser before they upload, so they take far less
                  storage and load faster. Photos already uploaded are not changed; add one again to shrink it.
                </p>
              </div>
              <Switch
                id="image-compression"
                data-testid="switch-image-compression"
                checked={Boolean(user.imageCompression)}
                disabled={updateImageCompressionMutation.isPending}
                onCheckedChange={(checked) => updateImageCompressionMutation.mutate(checked)}
              />
            </div>
          </CardContent>
        </Card>

        {import.meta.env.DEV && (
          <Card data-testid="card-email-template-previews">
            <CardHeader>
              <CardTitle>Email template previews (temp)</CardTitle>
              <CardDescription>Dev-only links to view rendered email templates with sample data. Nothing is sent.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {EMAIL_TEMPLATE_PREVIEWS.map((template) => (
                <Button key={template.value} variant="outline" size="sm" asChild>
                  <a href={`/api/dev/email-preview/${template.value}`} target="_blank" rel="noopener noreferrer">
                    {template.label}
                  </a>
                </Button>
              ))}
            </CardContent>
          </Card>
        )}

        {features.billing && <PlanUsageCard />}

        {!features.demo && <McpAccessCard billingUrl={features.billingUrl || undefined} />}

        <AddressesCard user={user} />
      </div>
    </div>
  );
}
