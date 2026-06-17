/**
 * Auth — legacy page, redirects to the new /login page.
 * Kept so that existing links to /auth still work.
 */
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function AuthPage() {
  const [, navigate] = useLocation();
  useEffect(() => { navigate("/login", { replace: true }); }, [navigate]);
  return null;
}
