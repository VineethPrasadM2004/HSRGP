import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { getDeviceId, getDeviceName } from "@/lib/device";
import type { UserRole } from "@/lib/api";

const ROLE_DASHBOARD: Record<UserRole, string> = {
  admin: "/admin/dashboard",
  hr: "/hr/dashboard",
  finance: "/finance/dashboard",
  sde: "/sde/dashboard",
};

export default function LoginPage() {
  const { login, token, user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  useEffect(() => {
    if (token && user) navigate(ROLE_DASHBOARD[user.role], { replace: true });
  }, [token, user, navigate]);
  const [password, setPassword] = useState("");
  const [deviceId, setDeviceId] = useState(() => getDeviceId());
  const [deviceName, setDeviceName] = useState(() => getDeviceName());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login({
        email: email.trim(),
        password,
        deviceId: deviceId.trim() || undefined,
        deviceName: deviceName.trim() || undefined,
      });
      const redirectPath = ROLE_DASHBOARD[user.role];
      navigate(redirectPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Report Generation Platform</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} method="post" action="#">
          <CardContent className="space-y-4">
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deviceId">Device ID</Label>
              <Input
                id="deviceId"
                type="text"
                placeholder="Optional"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deviceName">Device Name</Label>
              <Input
                id="deviceName"
                type="text"
                placeholder="e.g. Chrome - MacBook"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
            </Button>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
