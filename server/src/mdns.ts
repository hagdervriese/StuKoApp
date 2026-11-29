import os from 'node:os';
import makeMdns from 'multicast-dns';

/**
 * Normalizes a human-friendly alias (e.g. "Buchhaltung", "Lohnbüro 1")
 * into a valid DNS/mDNS hostname label (e.g. "buchhaltung", "lohnbuero-1").
 */
export function sanitizeNetworkAlias(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function getLanIpv4Addresses(): string[] {
  const ips: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const addr of entries) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.push(addr.address);
      }
    }
  }
  return ips;
}

interface MdnsInstance {
  on(event: string, listener: (...args: unknown[]) => void): void;
  respond(packet: {
    answers: Array<{ name: string; type: 'A'; ttl: number; data: string }>;
  }): void;
  destroy(cb?: () => void): void;
}

/**
 * Announces `<alias>.local` over Multicast DNS (RFC 6762) so Windows 10/11,
 * macOS, and Linux computers on the same office LAN can reach the server at
 * `http://<alias>.local:<port>` without touching router or hosts files.
 */
export class MdnsAliasAdvertiser {
  private instance: MdnsInstance | null = null;
  private currentAlias = '';
  public active = false;

  updateAlias(rawAlias: string): void {
    const clean = sanitizeNetworkAlias(rawAlias);
    if (clean === this.currentAlias && (clean === '' || this.instance !== null)) {
      return;
    }
    this.stop();
    this.currentAlias = clean;
    if (!clean) return;

    try {
      const mdns = (makeMdns as unknown as (opts: { reuseAddr: boolean }) => MdnsInstance)({
        reuseAddr: true,
      });
      const fqdn = `${clean}.local`;

      mdns.on('error', () => {
        this.active = false;
      });

      mdns.on('query', (query: unknown) => {
        const q = query as { questions?: Array<{ name?: string; type?: string }> };
        if (!q?.questions) return;
        const matched = q.questions.some(
          (item) =>
            item.name?.toLowerCase() === fqdn &&
            (item.type === 'A' || item.type === 'ANY'),
        );
        if (!matched) return;

        const ips = getLanIpv4Addresses();
        if (ips.length === 0) return;

        mdns.respond({
          answers: ips.map((ip) => ({
            name: fqdn,
            type: 'A',
            ttl: 120,
            data: ip,
          })),
        });
      });

      this.instance = mdns;
      this.active = true;
    } catch {
      this.active = false;
      this.instance = null;
    }
  }

  stop(): void {
    if (this.instance) {
      try {
        this.instance.destroy();
      } catch {
        // ignore
      }
      this.instance = null;
    }
    this.active = false;
    this.currentAlias = '';
  }
}
