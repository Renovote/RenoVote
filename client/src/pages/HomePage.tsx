import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LogIn, ExternalLink } from "lucide-react";
import { Link } from "wouter";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";
import type { Idea } from '@contracts/models';
import { resolveAssetUrl } from '@/lib/assetUrls';
import { PublicFooter } from '@/components/PublicFooter';

function ProjectCover({ projectId, name }: { projectId: string; name: string }) {
  const { data } = useQuery<Idea[]>({ queryKey: ['/api/showcase', projectId, 'ideas'] });
  const url = data?.find(idea => idea.imageUrls?.length)?.imageUrls?.[0];
  return url ? <img className="public-project-cover" loading="lazy" src={resolveAssetUrl(url)} alt={name} /> : null;
}

interface PublicProject {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  publishedAt: string;
}

export default function HomePage() {
  const [ , navigate ] = useLocation();
  const { user } = useAuth();

  const { data: publicProjects, isLoading } = useQuery<PublicProject[]>({
    queryKey: ["/api/public-projects"],
  });

  const checklist = PAGE_CHECKLISTS.HomePage;

  const handleAccountAction = () => {
    navigate(user ? "/dashboard" : "/login");
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b sticky top-0 z-50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground">RenoVote</h1>
          </div>
          <Button
            onClick={handleAccountAction}
            variant="default"
            data-testid="button-login"
            className="gap-2 px-4"
          >
            <LogIn className="w-4 h-4" />
            {user ? "Go to dashboard" : "Owner sign in"}
          </Button>
        </div>
      </header>

      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />

      {/* Public Projects Grid */}
      <section id="public-projects" className="max-w-7xl mx-auto px-4 py-12 sm:px-6">
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="animate-pulse">
                <CardHeader>
                  <div className="h-6 bg-muted rounded w-3/4 mb-2" />
                  <div className="h-4 bg-muted rounded w-1/2" />
                </CardHeader>
                <CardContent>
                  <div className="h-20 bg-muted rounded" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : publicProjects && publicProjects.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {publicProjects.map((project) => (
              <Card key={project.id} className="hover-elevate transition-all" data-testid={`card-project-${project.id}`}>
                <ProjectCover projectId={project.id} name={project.name} />
                <CardHeader>
                  <CardTitle className="text-xl">{project.name}</CardTitle>
                  <CardDescription>
                    {project.ownerFirstName && project.ownerLastName
                      ? `by ${project.ownerFirstName} ${project.ownerLastName}`
                      : 'Anonymous Owner'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground line-clamp-3">
                    {project.description || 'Follow this exciting renovation journey'}
                  </p>
                </CardContent>
                <CardFooter>
                  <Link href={`/showcase/${project.id}`}>
                    <Button 
                      variant="outline" 
                      className="w-full gap-2"
                      data-testid={`button-view-${project.id}`}
                    >
                      View Project
                      <ExternalLink className="w-4 h-4" />
                    </Button>
                  </Link>
                </CardFooter>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="py-12 text-center space-y-4">
              <p className="text-muted-foreground text-lg">
                No public projects available yet. Check back soon!
              </p>
              <Button onClick={handleAccountAction} variant="default" className="gap-2">
                <LogIn className="w-4 h-4" />
                {user ? "Go to dashboard" : "Sign in to start a project"}
              </Button>
            </CardContent>
          </Card>
        )}
      </section>

      <PublicFooter />
    </div>
  );
}
