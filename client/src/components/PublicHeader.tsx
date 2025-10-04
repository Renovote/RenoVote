import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./ThemeToggle";
import { Home, LogIn } from "lucide-react";

export function PublicHeader() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-background/80 border-b border-border">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Home className="h-6 w-6 text-primary" />
          <span className="text-xl font-bold">RenovateHub</span>
        </div>
        
        <nav className="hidden md:flex items-center gap-8">
          <a href="#" className="text-sm font-medium hover:text-primary transition-colors" data-testid="link-features">Features</a>
          <a href="#" className="text-sm font-medium hover:text-primary transition-colors" data-testid="link-how-it-works">How It Works</a>
          <a href="#" className="text-sm font-medium hover:text-primary transition-colors" data-testid="link-pricing">Pricing</a>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button variant="outline" size="sm" data-testid="button-login">
            <LogIn className="h-4 w-4 mr-2" />
            Login
          </Button>
        </div>
      </div>
    </header>
  );
}
