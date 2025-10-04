import { PublicHeader } from "@/components/PublicHeader";
import { HeroSection } from "@/components/HeroSection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, Lightbulb, DollarSign, Users, BarChart3, Image } from "lucide-react";

export default function LandingPage() {
  const features = [
    {
      icon: Lightbulb,
      title: "Idea Board",
      description: "Pinterest-style board to collect and vote on renovation ideas with your team.",
    },
    {
      icon: BarChart3,
      title: "Phase Tracking",
      description: "Organize your project into phases with progress tracking and status updates.",
    },
    {
      icon: DollarSign,
      title: "Cost Management",
      description: "Track estimated vs actual costs, manage budgets, and prevent overruns.",
    },
    {
      icon: Image,
      title: "Interactive Floorplans",
      description: "Visualize your space with annotated floorplans and room-by-room planning.",
    },
    {
      icon: Users,
      title: "Team Collaboration",
      description: "Share progress with stakeholders and get feedback on design decisions.",
    },
    {
      icon: CheckCircle2,
      title: "Approval Workflow",
      description: "Vote on ideas, approve phases, and keep everyone aligned on decisions.",
    },
  ];

  return (
    <div className="min-h-screen">
      <PublicHeader />
      <HeroSection />
      
      <section className="py-20 px-6 bg-background">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold mb-4">Everything You Need</h2>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              A complete platform to manage your home renovation from concept to completion
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature, index) => (
              <Card key={index} className="hover-elevate transition-all">
                <CardHeader>
                  <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                    <feature.icon className="h-6 w-6 text-primary" />
                  </div>
                  <CardTitle>{feature.title}</CardTitle>
                  <CardDescription className="text-base">
                    {feature.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>

          <div className="text-center mt-16">
            <Button size="lg" className="text-lg px-8 py-6" data-testid="button-cta-features">
              Start Your Project Today
            </Button>
          </div>
        </div>
      </section>

      <section className="py-20 px-6 bg-card">
        <div className="max-w-5xl mx-auto text-center">
          <h2 className="text-4xl font-bold mb-6">Ready to Transform Your Space?</h2>
          <p className="text-xl text-muted-foreground mb-8">
            Join thousands of homeowners managing successful renovation projects
          </p>
          <Button size="lg" className="text-lg px-8 py-6" data-testid="button-cta-footer">
            Get Started Free
          </Button>
        </div>
      </section>
    </div>
  );
}
