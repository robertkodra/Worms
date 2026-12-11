// Some firewalls block WebRTC between two tabs on the same machine. A
// same-origin rendezvous is enough in this case. Each guest has its own lane.
export class TabLink {
  readonly label = "burrow";
  readonly serialization = "binary";
  readonly dataChannel = undefined;
  open = true;
  private wire: BroadcastChannel;
  private received?: (data: unknown) => void;
  private ended?: () => void;
  private unload = () => this.close();

  constructor(name: string) {
    this.wire = new BroadcastChannel(name);
    this.wire.onmessage = ({ data }) => {
      if (data === null) this.finish();
      else this.received?.(data);
    };
    addEventListener("pagehide", this.unload, { once: true });
  }
  on(event: "open" | "close" | "error", fn: () => void): void;
  on(event: "data", fn: (data: unknown) => void): void;
  on(event: string, fn: (data?: unknown) => void) {
    if (event === "open")
      queueMicrotask(() => {
        if (this.open) fn();
      });
    if (event === "data") this.received = fn;
    if (event === "close") this.ended = fn;
  }
  send(data: string) {
    if (this.open) this.wire.postMessage(data);
  }
  close() {
    if (!this.open) return;
    this.wire.postMessage(null);
    this.finish();
  }
  private finish() {
    if (!this.open) return;
    this.open = false;
    removeEventListener("pagehide", this.unload);
    this.wire.close();
    this.ended?.();
  }
}

export function inviteTabs(address: string, accept: (link: TabLink) => void) {
  if (!("BroadcastChannel" in window)) return;
  const inbox = new BroadcastChannel(address);
  inbox.onmessage = ({ data }) => {
    if (typeof data !== "string" || !/^[0-9a-f-]{36}$/.test(data)) return;
    accept(new TabLink(address + ":" + data));
    inbox.postMessage({ accepted: data });
  };
  return inbox;
}

export function findTab(address: string): Promise<TabLink | undefined> {
  if (!("BroadcastChannel" in window) || !crypto.randomUUID)
    return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const inbox = new BroadcastChannel(address);
    const guard = setTimeout(() => {
      inbox.close();
      resolve(undefined);
    }, 180);
    inbox.onmessage = ({ data }) => {
      if (data?.accepted !== id) return;
      clearTimeout(guard);
      inbox.close();
      resolve(new TabLink(address + ":" + id));
    };
    inbox.postMessage(id);
  });
}
