import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./ThemeToggle";
import { Home, LogIn } from "lucide-react";
import { useLocation } from "wouter";
import { usePreviewMode } from "@/contexts/PreviewModeContext";

interface PublicHeaderProps {
  projectId?: string;
}

export function PublicHeader({ projectId }: PublicHeaderProps = {}) {
  const [, setLocation] = useLocation();
  const { inPreviewMode, embeddedPreview } = usePreviewMode();

  const handleLogin = () => {
    const params = new URLSearchParams();
    if (projectId) {
      params.set("projectId", projectId);
      params.set("redirect", `/public-preview?projectId=${projectId}`);
    }
    const loginPath = params.toString() ? `/login?${params.toString()}` : "/login";
    setLocation(loginPath);
  };

  return (
    <header className={`${inPreviewMode && !embeddedPreview ? 'sticky' : 'fixed'} top-0 left-0 right-0 z-50 backdrop-blur-xl bg-background/80 border-b border-border`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setLocation("/")}>
          <Home className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-lg font-bold">Ice House Renovation</h1>
            <p className="text-xs text-muted-foreground">Project Showcase</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button 
            variant="default" 
            size="sm" 
            onClick={handleLogin}
            data-testid="button-login"
          >
            <LogIn className="h-4 w-4 mr-2" />
            Login to Manage
          </Button>
        </div>
      </div>
    </header>
  );
}
