// Test-only stand-in for the "cloudflare:workers" runtime module.
export class DurableObject {
  constructor(protected ctx: unknown, protected env: unknown) {}
}
