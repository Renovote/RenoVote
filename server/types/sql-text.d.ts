// sql-bootstrap.ts imports sql/schema.sql as bundled text (via the `with {
// type: "text" }` import attribute) instead of reading it from disk at
// runtime, so applySchema() works on Cloudflare Workers, which has no
// filesystem — see the "Cloudflare-native commercial runtime" section in
// README.md.
declare module "*.sql?raw" {
  const content: string;
  export default content;
}
