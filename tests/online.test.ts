import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachRooms } from "../server/rooms";
import type { Game } from "../src/game/simulation";
import { OnlineClient, type OnlineStatus } from "../src/online/client";
import type { ServerMessage } from "../src/online/protocol";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await sleep(5);
  }
  throw new Error("Timed out waiting for the server");
}

let url: string;
const cleanup: Array<() => void> = [];
async function openServer() {
  const http = createServer();
  const closeRooms = attachRooms(http);
  await new Promise<void>((ready) => http.listen(0, "127.0.0.1", ready));
  url = "ws://127.0.0.1:" + (http.address() as AddressInfo).port + "/rooms";
  cleanup.push(() => {
    closeRooms();
    http.close();
  });
}
afterEach(() => {
  for (const fn of cleanup.splice(0).reverse()) fn();
  vi.useRealTimers();
});

class Peer {
  status?: OnlineStatus;
  message = "";
  game!: Game;
  starts = 0;
  client: OnlineClient;
  constructor(readonly session = new Map<string, string>()) {
    this.client = new OnlineClient(
      {
        onStart: (game) => {
          this.starts++;
          this.game = game;
        },
        onStatus: (status, message) => {
          this.status = status;
          this.message = message;
        },
        onNotice: (message) => {
          this.message = message;
        },
      },
      url,
      {
        setItem: (key, value) => session.set(key, value),
        getItem: (key) => session.get(key) ?? null,
        removeItem: (key) => session.delete(key),
      },
    );
    cleanup.push(() => this.client.leave());
  }
  async wait(status: OnlineStatus): Promise<void> {
    await until(() => this.status === status);
  }
}

async function pair(): Promise<[Peer, Peer]> {
  await openServer();
  const host = new Peer();
  host.client.create();
  await host.wait("waiting");
  // A tab opened from the host can inherit an exact copy of sessionStorage.
  const guest = new Peer(new Map(host.session));
  guest.client.join(host.client.code.toLowerCase());
  await Promise.all([host.wait("playing"), guest.wait("playing")]);
  return [host, guest];
}

describe("online rooms over real WebSockets", () => {
  it("joins by code, reserves two distinct seats, rejects extra guests and closes on leave", async () => {
    const [host, guest] = await pair();
    expect(host.client.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(host.client.team).toBe(0);
    expect(guest.client.team).toBe(1);
    expect(guest.game.seed).toBe(host.game.seed);
    expect(guest.session).not.toEqual(host.session);
    const stranger = new Peer();
    stranger.client.join(guest.client.code);
    await stranger.wait("error");
    expect(stranger.message).toMatch(/two players/);
    const code = guest.client.code;
    host.client.leave();
    await guest.wait("left");
    stranger.client.join(code);
    await stranger.wait("error");
    expect(stranger.message).toMatch(/not found/);
  });

  it("pairs only public matches and still accepts a friend's code while searching", async () => {
    await openServer();
    const privateHost = new Peer(),
      first = new Peer(),
      second = new Peer();
    privateHost.client.create();
    await privateHost.wait("waiting");
    first.client.quick();
    await first.wait("searching");
    second.client.quick();
    await Promise.all([first.wait("playing"), second.wait("playing")]);
    expect(first.client.code).toBe(second.client.code);
    expect(first.client.code).not.toBe(privateHost.client.code);
    expect(privateHost.status).toBe("waiting");
    const quick = new Peer(),
      friend = new Peer();
    quick.client.quick();
    await quick.wait("searching");
    friend.client.join(quick.client.code);
    await Promise.all([quick.wait("playing"), friend.wait("playing")]);
  });

  it("streams movement, aim, jumps, a turn change, terrain cuts, events and inventory", async () => {
    const [host, guest] = await pair();
    const x = guest.game.active.x;
    const target = { x: 1050, y: 430 };
    host.client.input(1, -0.5, "grenade", target, 0.62);
    await until(() => guest.game.active.x > x);
    expect(guest.client.aim).toEqual({
      angle: -0.5,
      weapon: "grenade",
      target,
      power: 0.62,
    });
    host.client.stop();
    expect(guest.client.skip()).toBe(false);
    expect(host.client.jump(1, false)).toBe(true);
    await until(() => guest.game.events.some((e) => e.type === "jump"));
    expect(host.client.skip()).toBe(true);
    await until(() => guest.game.turn === 1 && host.game.turn === 1);
    const revision = host.game.terrain.revision;
    expect(guest.client.attack("sniper", Math.PI / 2, 1, target)).toBe(true);
    await until(
      () =>
        host.game.terrain.revision > revision &&
        guest.game.terrain.revision > revision,
    );
    expect(host.game.events.some((e) => e.type === "tracer")).toBe(true);
    expect(host.game.inventory[1].sniper).toBe(2);
    expect(host.game.phase).toBe("retreat");
    expect(
      Buffer.from(host.game.terrain.cells).equals(guest.game.terrain.cells),
    ).toBe(true);
    expect(host.starts).toBe(1);
    expect(guest.starts).toBe(1);
  });

  it("enforces turn ownership on the server and resumes the same state after a dropped socket", async () => {
    await openServer();
    const host = new Peer();
    host.client.create();
    await host.wait("waiting");
    const socket = new WebSocket(url);
    cleanup.push(() => socket.close());
    const inbox: ServerMessage[] = [];
    socket.onmessage = ({ data }) => inbox.push(JSON.parse(data));
    await until(() => socket.readyState === WebSocket.OPEN);
    const code = host.client.code;
    socket.send(JSON.stringify({ type: "join", code }));
    await host.wait("playing");
    await until(() => inbox.some((message) => message.type === "seat"));
    const seat = inbox.find((message) => message.type === "seat")!;
    expect(seat.team).toBe(1);
    socket.send(JSON.stringify({ type: "skip", turn: 0, match: 1 }));
    socket.send(
      JSON.stringify({
        type: "jump",
        turn: 0,
        match: 1,
        direction: 1,
        backflip: false,
      }),
    );
    await until(() => host.game.ticks >= 6);
    expect(host.game.phase).toBe("aim");
    expect(host.game.events.some((e) => e.type === "jump")).toBe(false);
    host.client.attack("sniper", Math.PI / 2, 1, { x: 100, y: 130 });
    await until(() => host.game.terrain.revision > 1);
    socket.close();
    await host.wait("opponent-away");
    const ticks = host.game.ticks;
    await sleep(80);
    expect(host.game.ticks).toBe(ticks);
    expect(host.client.connected).toBe(false);
    const key = [...host.session.keys()][0];
    const reloaded = new Peer(new Map([[key, seat.token]]));
    reloaded.client.join(code);
    await Promise.all([reloaded.wait("playing"), host.wait("playing")]);
    expect(reloaded.client.team).toBe(1);
    expect(host.starts).toBe(1);
    expect(reloaded.game.phase).toBe("retreat");
    expect(
      Buffer.from(reloaded.game.terrain.cells).equals(host.game.terrain.cells),
    ).toBe(true);
    expect(reloaded.game.stats).toEqual(host.game.stats);
    await until(() => host.game.ticks > ticks);
  });

  it("ends an entire match on both peers, then swaps the starting team by mutual agreement", async () => {
    // Only advance the simulation clock. Every message still crosses a real
    // socket, including both players' actual skip and rematch commands.
    vi.useFakeTimers({
      toFake: ["setInterval", "clearInterval", "performance"],
    });
    const [host, guest] = await pair();
    for (let step = 1; step <= 120 && host.game.phase !== "over"; step++) {
      if (host.game.phase === "aim") {
        const current = [host, guest][host.game.active.team];
        expect(current.client.skip()).toBe(true);
        await until(
          () => host.game.phase === "settle" && guest.game.phase === "settle",
        );
      }
      // Rising water can eliminate multiple worms and force another turn
      // before the next player gets a chance to act.
      vi.advanceTimersByTime(800);
      await until(() =>
        [host, guest].every(
          (p) => p.game.phase === "over" || p.game.ticks >= step * 48 - 2,
        ),
      );
    }
    expect(host.game.phase).toBe("over");
    expect(host.game.winner).toBe(guest.game.winner);
    expect(host.client.rematch()).toBe(true);
    await host.wait("rematch");
    await guest.wait("invited");
    expect(guest.message).toMatch(/wants a rematch/);
    expect(guest.starts).toBe(1);
    expect(guest.client.rematch()).toBe(true);
    await until(() => host.starts === 2 && guest.starts === 2);
    expect(host.game.phase).toBe("aim");
    expect(guest.game.turn).toBe(0);
    expect(guest.client.team).toBe(0);
    expect(host.client.team).toBe(1);
  });
});
