import { describe, expect, it, vi } from "vitest";
import { watchTransport } from "../src/online/peer";

describe("peer connection recovery", () => {
  it("recovers a failed transport once, even if the data channel still looks open", () => {
    const pc = Object.assign(new EventTarget(), {
      connectionState: "connected",
    });
    const close = vi.fn();
    watchTransport({
      peerConnection: pc as RTCPeerConnection,
      open: true,
      close,
    });
    const change = (state: RTCPeerConnectionState) => {
      pc.connectionState = state;
      pc.dispatchEvent(new Event("connectionstatechange"));
    };
    change("disconnected");
    change("connected");
    expect(close).not.toHaveBeenCalled();
    change("failed");
    expect(close).toHaveBeenCalledOnce();
    change("closed");
    expect(close).toHaveBeenCalledOnce();
  });

  it("leaves same-browser rooms and already closed links alone", () => {
    const close = vi.fn();
    watchTransport({ open: true, close });
    const pc = Object.assign(new EventTarget(), { connectionState: "closed" });
    watchTransport({
      peerConnection: pc as RTCPeerConnection,
      open: false,
      close,
    });
    pc.dispatchEvent(new Event("connectionstatechange"));
    expect(close).not.toHaveBeenCalled();
  });
});
