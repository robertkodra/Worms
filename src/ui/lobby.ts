import { createClient, type OnlineStatus } from "../online/client";
import type { Game } from "../game/simulation";
import { svg } from "./icons";
import qrCode from "qrcode-generator";

const peerRooms = import.meta.env.VITE_PEER_ROOMS === "1";
const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
  location.hostname,
);

interface LobbyHooks {
  showWaiting(): void;
  cancel(): void;
  solo(): void;
  start(match: Game): void;
  status(status: OnlineStatus, message: string): void;
  notice(message: string): void;
}

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

export class Lobby {
  readonly client: ReturnType<typeof createClient>;
  private choice: "quick" | "create" | "join" = "quick";
  private requestedCode = "";
  private link = element<HTMLInputElement>("room-link");
  private code = element<HTMLInputElement>("room-input");
  private copy = element("copy-invite");
  private copyStatus = element("copy-status");
  private copyTimeout?: ReturnType<typeof setTimeout>;
  private playing = false;

  constructor(private hooks: LobbyHooks) {
    this.client = createClient({
      onStatus: (status, message) => this.update(status, message),
      onStart: (game) => {
        this.setRoom(this.client.code);
        this.playing = true;
        hooks.start(game);
      },
      onNotice: hooks.notice,
    });
    element("quick-button").onclick = () => this.open("quick");
    element("create-button").onclick = () => this.open("create");
    element("join-form").onsubmit = (e) => {
      e.preventDefault();
      this.open("join", this.code.value);
    };
    this.code.oninput = () => {
      this.code.value = this.code.value
        .replace(/[^a-z0-9]/gi, "")
        .toUpperCase();
    };
    this.code.onpaste = (event) => {
      const pasted = event.clipboardData?.getData("text").trim() || "";
      const match = /[?&]room=([a-z0-9]{6})/i.exec(pasted);
      if (match) {
        event.preventDefault();
        this.code.value = match[1].toUpperCase();
      }
    };
    element("wait-cancel").onclick = hooks.cancel;
    element("wait-solo").onclick = hooks.solo;
    element("wait-retry").onclick = () =>
      this.open(this.choice, this.requestedCode);
    this.link.onclick = () => this.link.select();
    this.copy.onclick = () => void this.copyLink();
  }

  acceptInvite() {
    const code = new URL(location.href).searchParams.get("room");
    if (code && /^[a-z0-9]{6}$/i.test(code)) this.open("join", code);
  }

  private setRoom(code: string) {
    const url = new URL(location.href);
    if (code) url.searchParams.set("room", code);
    else url.searchParams.delete("room");
    if (url.href !== location.href) history.replaceState(null, "", url);
    if (loopback && this.client.lanAddress)
      url.hostname = this.client.lanAddress;
    this.link.value = url.origin + url.pathname + "?room=" + code;
  }

  private open(choice: Lobby["choice"], code = "") {
    this.choice = choice;
    this.requestedCode = code.toUpperCase();
    this.hooks.showWaiting();
    this.resetCopy();
    const confirm = element("confirm-peer");
    const connect = () => {
      confirm.hidden = true;
      if (choice === "join") this.client.join(code);
      else this.client[choice]();
    };
    if (peerRooms) {
      let accepted = false;
      try {
        accepted = sessionStorage.getItem("burrow-peer-notice") === "yes";
      } catch {}
      if (!accepted) {
        this.update(
          "connecting",
          "Online matches connect you directly to another player using WebRTC. Your opponent may see your IP address. Keep the host tab open during play.",
        );
        element("menu-waiting-title").textContent =
          choice === "quick"
            ? "Quick match"
            : choice === "join"
              ? "Join " + this.requestedCode
              : "Private room";
        element("loader").hidden = true;
        element("wait-solo").hidden = true;
        confirm.textContent =
          choice === "quick"
            ? "Find a player"
            : choice === "join"
              ? "Join match"
              : "Create my room";
        confirm.hidden = false;
        confirm.onclick = () => {
          try {
            sessionStorage.setItem("burrow-peer-notice", "yes");
          } catch {}
          connect();
        };
        confirm.focus();
        return;
      }
    }
    connect();
  }

  leave() {
    element("confirm-peer").hidden = true;
    element("confirm-peer").onclick = null;
    this.playing = false;
    this.client.leave();
    this.setRoom("");
    clearTimeout(this.copyTimeout);
  }

  private update(status: OnlineStatus, message: string) {
    const ended = status === "error" || status === "left";
    if (ended) this.setRoom("");
    if (this.playing) {
      this.hooks.status(status, message);
      return;
    }
    const waiting = status === "waiting" || status === "searching";
    const quick =
      status === "searching" ||
      (this.choice === "quick" && status !== "waiting");
    element("menu-waiting-title").textContent = ended
      ? "Room unavailable"
      : quick
        ? "Quick match"
        : this.choice === "join" && !waiting
          ? "Joining room"
          : "Private room";
    element("wait-status").textContent = message;
    element("wait-retry").hidden = !ended;
    element("wait-cancel").textContent = ended ? "Main menu" : "Cancel";
    element("loader").hidden = ended;
    element("wait-solo").hidden = !quick || ended;
    element("invite").hidden = !waiting;
    if (waiting) {
      this.setRoom(this.client.code);
      element("room-code").textContent = this.client.code;
      const qr = element<HTMLImageElement>("room-qr");
      qr.hidden = loopback && !this.client.lanAddress;
      if (!qr.hidden) {
        const image = qrCode(0, "M");
        image.addData(this.link.value);
        image.make();
        qr.src = image.createDataURL(6, 24);
      }
      this.resetCopy();
    }
  }

  private resetCopy() {
    clearTimeout(this.copyTimeout);
    this.copy.innerHTML = svg("copy") + " Copy link";
    this.copyStatus.textContent =
      loopback && !this.client.lanAddress
        ? "This link only works on this computer. Open it in another tab to play."
        : "Scan or share the link. The battle starts when your friend joins.";
  }

  private async copyLink() {
    let copied = false;
    try {
      await navigator.clipboard.writeText(this.link.value);
      copied = true;
    } catch {
      // Local network HTTP and some embedded browsers lack Clipboard API access.
      this.link.select();
      try {
        copied = document.execCommand("copy");
      } catch {}
    }
    if (copied) {
      this.copy.focus();
      this.copy.innerHTML = svg("check") + " Copied!";
    } else {
      this.copyStatus.textContent =
        "Copy the selected link to share your room.";
    }
    clearTimeout(this.copyTimeout);
    this.copyTimeout = setTimeout(() => this.resetCopy(), 3200);
  }
}
