import { Instagram, Mail } from "lucide-react";
import type { ProjectVisibilitySettings } from "@contracts/models";

export function PublicFooter({
  settings,
  renovoteBranding = true,
}: {
  settings?: Partial<ProjectVisibilitySettings>;
  /** Free-tier entitlement: shows a "Powered by RenoVote" credit line. Paid tiers omit it. */
  renovoteBranding?: boolean;
}) {
  if (settings?.showFooterPublic === false) return null;
  const email = settings?.footerContactEmail || "hello@renovote.app";
  return (
    <footer data-showcase-section="footer" className="public-footer">
      <div className="public-footer-brand"><p className="eyebrow">RENOVATION JOURNAL</p><h2>Make room for what matters.</h2><p>Have a project to share or a question about RenoVote?</p><a className="public-footer-contact" href={`mailto:${email}`}><Mail aria-hidden="true" /> {email}</a></div>
      <div><h3>Explore</h3><nav aria-label="Public sitemap" className="public-footer-links"><a href="/#public-projects">Public projects</a><a href="/">Home</a><a href="/login">Owner sign in</a></nav></div>
      <div><h3>Follow along</h3><div className="public-footer-links public-footer-socials" aria-label="Social links">
        {settings?.footerInstagramUrl ? <a href={settings.footerInstagramUrl} target="_blank" rel="noreferrer"><Instagram aria-hidden="true" /> Instagram</a> : <span><Instagram aria-hidden="true" /> Instagram <small>coming soon</small></span>}
        {settings?.footerPinterestUrl ? <a href={settings.footerPinterestUrl} target="_blank" rel="noreferrer">Pinterest</a> : <span>Pinterest <small>coming soon</small></span>}
      </div></div>
      <p className="public-footer-legal">
        © {new Date().getFullYear()}{renovoteBranding ? " · Powered by RenoVote" : ""}
      </p>
    </footer>
  );
}
