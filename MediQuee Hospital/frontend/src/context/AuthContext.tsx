// ----------------------------------------------------------------------------
// SECURITY TRADEOFF NOTE:
// Currently, we are storing the JWT token in `localStorage`.
// Using `localStorage` is NOT secure against XSS (Cross-Site Scripting) attacks,
// because any JavaScript running on the page can access the token.
// For a production-grade application, an HTTP-only, Secure cookie should be
// used to store session tokens to mitigate XSS risks.
// However, given the current Vite + React SPA architecture without a BFF (Backend For Frontend),
// localStorage provides a necessary, scoped integration point. We will keep this implementation
// explicitly documented here rather than calling it secure.
// ----------------------------------------------------------------------------

import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { authApi, normalizeRole } from "../services/authApi";
import {
  clearHospitalToken,
  getHospitalToken,
  isHospitalPortalRole,
  setHospitalToken,
} from "../lib/tokenStorage";

export type Role = 'admin' | 'doctor' | 'nurse' | 'receptionist' | 'lab';

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  active?: boolean;
  designation?: string | null;
  avatar?: string | null;
  dob?: string | null;
  gender?: string | null;
  address?: string | null;
  licenseNumber?: string | null;
  qualification?: string | null;
  specialization?: string | null;
  experienceYears?: number | null;
  consultationFee?: number | null;
  bio?: string | null;
  digitalSignature?: string | null;
  prescriptionSettings?: any;
  presenceStatus?: string | null;
  hospitalId?: string | null;
  departmentId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  dateOfBirth?: string | null;
  registrationNumber?: string | null;
  education?: string | null;
  experience?: number | null;
  opFee?: number | null;
  hospitalName?: string | null;
  departmentName?: string | null;
  hospitalPhone?: string | null;
  hospitalEmail?: string | null;
  hospitalAddress?: string | null;
  hospitalFacilityAddress?: {
    type: string;
    street: string;
    city: string;
    state: string;
    pincode: string;
  } | null;
  hospital?: {
    id: string;
    name: string;
    businessType?: string | null;
    facilityType?: string;
    registrationNumber?: string;
    contactPhone?: string;
    contactEmail?: string;
    addressLine1?: string;
    area?: string;
    city?: string;
    state?: string;
    pincode?: string;
    verificationStatus?: string | null;
  } | null;
  department?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
};

export type AuthContextType = {
  isAuthenticated: boolean;
  role: Role | null;
  token: string | null;
  user: User | null;
  isLoading: boolean;
  login: (token: string, role: Role) => void;
  logout: () => void;
  updateUser: (updated: Partial<User>) => void;
  refreshUser: () => Promise<void>;
};

export const defaultAuthContext: AuthContextType = {
  isAuthenticated: false,
  role: null,
  token: null,
  user: null,
  isLoading: true,
  login: () => {},
  logout: () => {},
  updateUser: () => {},
  refreshUser: async () => {},
};

// Singleton context to guarantee stability across Vite Hot Module Reloading (HMR) in development
const AuthContext =
  (import.meta.env.DEV && (globalThis as unknown as Record<string, unknown>).__MEDIQUEE_AUTH_CONTEXT__ as React.Context<AuthContextType>) ||
  createContext<AuthContextType>(defaultAuthContext);

if (import.meta.env.DEV) {
  (globalThis as unknown as Record<string, unknown>).__MEDIQUEE_AUTH_CONTEXT__ = AuthContext;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [role, setRole] = useState<Role | null>(null);
  const [token, setToken] = useState<string | null>(() => getHospitalToken());
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Validate token on mount
  useEffect(() => {
    const validateToken = async () => {
      const storedToken = getHospitalToken();
      if (!storedToken) {
        setIsLoading(false);
        return;
      }

      try {
        const fetchedUser = await authApi.getMe(storedToken);
        if (!isHospitalPortalRole(fetchedUser?.role)) {
          throw new Error("Unauthorized role for Hospital portal");
        }
        setToken(storedToken);
        // The backend determines the authoritative role
        const backendRole = normalizeRole(fetchedUser.role);
        setRole(backendRole);
        setUser(fetchedUser);
        setIsAuthenticated(true);
      } catch (error) {
        console.error("Token validation failed:", error);
        logout(); // clear invalid state
      } finally {
        setIsLoading(false);
      }
    };

    validateToken();
  }, []);

  const login = (newToken: string, newRole: Role) => {
    setIsAuthenticated(true);
    setRole(newRole);
    setToken(newToken);
    setHospitalToken(newToken);
    
    // Fetch user details proactively to avoid waiting for reload
    authApi.getMe(newToken).then(u => setUser(u)).catch(console.error);
  };

  const logout = () => {
    setIsAuthenticated(false);
    setRole(null);
    setToken(null);
    setUser(null);
    clearHospitalToken();
  };

  const updateUser = (updated: Partial<User>) => {
    setUser((prev) => prev ? { ...prev, ...updated } : null);
  };

  const refreshUser = async () => {
    const storedToken = getHospitalToken();
    if (storedToken) {
      try {
        const fetched = await authApi.getMe(storedToken);
        if (!isHospitalPortalRole(fetched?.role)) {
          logout();
          return;
        }
        setUser(fetched);
      } catch (err) {
        console.error("Failed to refresh user:", err);
      }
    }
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, role, token, user, isLoading, login, logout, updateUser, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  return context ?? defaultAuthContext;
}

