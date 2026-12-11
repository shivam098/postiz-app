import { parse } from 'tldts';

// The cookie domain is the registrable domain. Private suffixes count, as
// they do for browsers: on name.tailnet.ts.net or name.github.io a cookie for
// .ts.net or .github.io would be refused (or shared with every other site)
export function getCookieUrlFromDomain(domain: string) {
  const url = parse(domain, { allowPrivateDomains: true });
  return url.domain! ? '.' + url.domain! : url.hostname!;
}
