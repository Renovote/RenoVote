import { Button } from "@/components/ui/button";
import { ArrowRight, Play } from "lucide-react";
import { getSampleAssetUrl } from "@/lib/sampleAssets";

export function HeroSection() {
  const heroImageUrl = getSampleAssetUrl("marketingHero");

  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden">
      <div 
        className="absolute inset-0 bg-cover bg-center"
        style={heroImageUrl ? { backgroundImage: `url(${heroImageUrl})` } : undefined}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/60" />
      
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 text-center text-white">
        <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold mb-6 leading-tight">
          Transform Your Home
          <br />
          <span className="text-primary">With Confidence</span>
        </h1>
        
        <p className="text-xl md:text-2xl mb-12 text-white/90 max-w-3xl mx-auto">
          Manage every aspect of your renovation project. From inspiration to completion, track costs, collaborate with your team, and bring your vision to life.
        </p>
        
        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
          <Button 
            size="lg" 
            className="bg-primary text-primary-foreground hover:bg-primary/90 text-lg px-6 py-5 sm:px-8 sm:py-6"
            data-testid="button-get-started"
          >
            Get Started Free
            <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
          <Button 
            size="lg" 
            variant="outline" 
            className="backdrop-blur-md bg-white/20 border-white/40 text-white hover:bg-white/30 text-lg px-6 py-5 sm:px-8 sm:py-6"
            data-testid="button-watch-demo"
          >
            <Play className="mr-2 h-5 w-5" />
            Watch Demo
          </Button>
        </div>
      </div>
    </section>
  );
}
