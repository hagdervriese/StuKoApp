declare module 'multicast-dns' {
  export default function multicastDns(options?: { reuseAddr?: boolean }): {
    on(event: string, listener: (...args: unknown[]) => void): void;
    respond(packet: {
      answers: Array<{ name: string; type: string; ttl?: number; data: string }>;
    }): void;
    destroy(cb?: () => void): void;
  };
}
