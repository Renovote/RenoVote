import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./ThemeToggle";
import { LayoutDashboard, LogIn } from "lucide-react";
import { useLocation } from "wouter";
import { usePreviewMode } from "@/contexts/PreviewModeContext";
import { RenoVoteBrand } from "./RenoVoteBrand";
import { useAuth } from "@/hooks/useAuth";

interface PublicHeaderProps {
  projectId?: string;
}

export function PublicHeader({ projectId }: PublicHeaderProps = {}) {
  const [, setLocation] = useLocation();
  const { inPreviewMode, embeddedPreview } = usePreviewMode();
  const { user, isLoading } = useAuth();

  const handleAccountAction = () => {
    if (user) {
      setLocation("/dashboard");
      return;
    }
    const params = new URLSearchParams();
    if (projectId) {
      params.set("projectId", projectId);
      params.set("redirect", `/public-preview?projectId=${projectId}`);
    }
    const loginPath = params.toString() ? `/login?${params.toString()}` : "/login";
    setLocation(loginPath);
  };

  return (
    <header className={`${embeddedPreview ? 'absolute' : inPreviewMode ? 'sticky' : 'fixed'} top-0 left-0 right-0 z-50 backdrop-blur-xl bg-background/80 border-b border-border`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <RenoVoteBrand />

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button 
            variant="default" 
            size="sm" 
            className={`px-4${isLoading ? " invisible" : ""}`}
            disabled={isLoading}
            onClick={handleAccountAction}
            data-testid="button-login"
          >
            {user ? <LayoutDashboard data-icon="inline-start" /> : <LogIn data-icon="inline-start" />}
            {user ? "Go to dashboard" : "Sign in"}
          </Button>
        </div>
      </div>
    </header>
  );
}
