import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import * as api from "@/lib/api";

const TOKEN_KEY = "report_platform_token";

const AuthContext = createContext<{
  token: string | null;
  user: api.AuthUser | null;
  isLoading: boolean;
  login: (body: api.LoginBody) => Promise<api.AuthUser>;
  logout: () => void;
  setUser: (user: api.AuthUser | null) => void;
} | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null
  );
  const [user, setUserState] = useState<api.AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(!!token);

  const setUser = useCallback((u: api.AuthUser | null) => {
    setUserState(u);
  }, []);

  const login = useCallback(async (body: api.LoginBody): Promise<api.AuthUser> => {
    const res = await api.login(body);
    localStorage.setItem(TOKEN_KEY, res.token);
    setToken(res.token);
    setUserState(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUserState(null);
  }, []);

  useEffect(() => {
    if (!token) {
      setIsLoading(false);
      return;
    }
    api
      .getMe(token)
      .then((u) => {
        setUserState(u);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUserState(null);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [token]);

  const value = useMemo(
    () => ({ token, user, isLoading, login, logout, setUser }),
    [token, user, isLoading, login, logout, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
