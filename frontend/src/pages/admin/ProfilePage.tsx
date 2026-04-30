import { useRef, useState, useEffect } from "react";
import { Camera, Loader2, User, Mail, Bell } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import * as api from "@/lib/api";
import AdminPageFrame from "@/components/admin/AdminPageFrame";

export default function AdminProfilePage() {
  const { user, token, setUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [account, setAccount] = useState<api.AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);

  const displayName =
    account?.display_name || account?.email?.split("@")[0] || user?.email?.split("@")[0] || "User";
  const roleLabel = account?.role
    ? account.role.charAt(0).toUpperCase() + account.role.slice(1)
    : "";

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .getMe(token)
      .then((u) => {
        setAccount(u);
        setEditName(u.display_name ?? u.email?.split("@")[0] ?? "");
        setEditEmail(u.email ?? "");
      })
      .catch(() => setError("Failed to load profile"))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select an image (JPEG, PNG, or GIF).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5MB.");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const { avatarUrl } = await api.uploadAvatar(token, dataUrl);
      const updated = await api.getMe(token);
      setUser({ ...updated, avatarUrl: avatarUrl ?? updated.avatarUrl ?? null });
      if (account) setAccount({ ...account, avatarUrl: avatarUrl ?? account.avatarUrl ?? null });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleSaveAccount() {
    if (!token) return;
    setSavingAccount(true);
    setError(null);
    try {
      const { user: u } = await api.updateAccount(token, {
        display_name: editName.trim() || null,
        email: editEmail.trim(),
      });
      setAccount(u);
      setUser(u);
      setSuccess("Profile updated.");
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingAccount(false);
    }
  }

  if (loading) {
    return (
      <AdminPageFrame containerClassName="p-4 sm:p-6">
        <div className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AdminPageFrame>
    );
  }

  return (
    <AdminPageFrame containerClassName="p-3 sm:p-4">
      <div className="mx-auto max-w-4xl space-y-8 pb-12 px-2 sm:px-0">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Profile</h1>
          <p className="text-muted-foreground mt-1">Manage your account</p>
        </div>

      {error && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-green-500/50 bg-green-500/10 px-4 py-3 text-sm text-green-700 dark:text-green-400">
          {success}
        </div>
      )}

      {/* Profile Avatar */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Profile Avatar
          </CardTitle>
          <CardDescription>Your profile picture (stored in S3)</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-6">
          <div className="relative group">
            <Avatar className="h-24 w-24 border-4 border-background shadow-md">
              {account?.avatarUrl || user?.avatarUrl ? (
                <AvatarImage
                  src={api.avatarUrlForDisplay(account?.avatarUrl || user?.avatarUrl) ?? (account?.avatarUrl || user?.avatarUrl || "")}
                  alt={displayName}
                  className="object-cover"
                />
              ) : null}
              <AvatarFallback className="text-2xl font-semibold text-muted-foreground">
                {(account?.email || user?.email)?.[0]?.toUpperCase() ?? "?"}
              </AvatarFallback>
            </Avatar>
            <label className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={handleFileChange}
                disabled={uploading}
              />
              {uploading ? (
                <Loader2 className="h-8 w-8 animate-spin text-white" />
              ) : (
                <Camera className="h-8 w-8 text-white" />
              )}
            </label>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Uploading…" : "Upload avatar"}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">Max 5MB. JPEG, PNG, GIF, WebP.</p>
          </div>
        </CardContent>
      </Card>

      {/* Personal Information */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Personal Information
          </CardTitle>
          <CardDescription>Identity verification and basic account info</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Name</p>
              <p className="font-medium">{displayName}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Email</p>
              <p className="font-medium">{account?.email ?? "—"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Role</p>
              <p className="font-medium">{roleLabel}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Account Status</p>
              <p className="font-medium">{account?.is_active ? "Active" : "Inactive"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Joined</p>
              <p className="font-medium">
                {account?.created_at
                  ? new Date(account.created_at).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "—"}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Last Login</p>
              <p className="font-medium">
                {account?.last_login_at
                  ? new Date(account.last_login_at).toLocaleString("en-US", {
                      hour12: true,
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    })
                  : "—"}
              </p>
              <p className="text-xs text-muted-foreground">Latest successful login (from login audit)</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">Last Active</p>
              <p className="font-medium">
                {account?.last_active_at
                  ? new Date(account.last_active_at).toLocaleString("en-US", {
                      hour12: true,
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    })
                  : "—"}
              </p>
              <p className="text-xs text-muted-foreground">Updated on each API call (debounced)</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Account Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            Account Settings
          </CardTitle>
          <CardDescription>Update name and email</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="display_name">Display name</Label>
              <Input
                id="display_name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Your name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </div>
          </div>
          <Button onClick={handleSaveAccount} disabled={savingAccount}>
            {savingAccount ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving…
              </>
            ) : (
              "Save changes"
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Notification Preferences (Optional) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notification Preferences
          </CardTitle>
          <CardDescription>Configure alerts (optional)</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Send email for failed jobs, worker crashes, and system errors. (Coming soon)
          </p>
        </CardContent>
      </Card>
      </div>
    </AdminPageFrame>
  );
}
