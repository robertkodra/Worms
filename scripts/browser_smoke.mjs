// End-to-end test. Two fresh browser contexts play using the real input surface.
// No game state is injected. Only read the development build's inspection data.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const peerRooms = process.env.VITE_PEER_ROOMS === "1";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
});
let browser;
let voiceContext;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  const host = await browser.newPage({
    viewport: { width: 1210, height: 780 },
  });
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const errors = [];
  for (const page of [host, guest]) {
    page.setDefaultTimeout(peerRooms ? 31000 : 12000);
    if (peerRooms)
      page.on("console", (e) => {
        if (e.type() === "error") console.error(e.text());
      });
    page.on("pageerror", (error) => errors.push(error.message));
  }
  const both = (fn) => Promise.all([fn(host), fn(guest)]);
  const state = (page) => page.evaluate(() => window.__burrow);
  const started = (page) => page.waitForSelector("#game-shell:not([hidden])");
  const ready = (page) => page.waitForSelector("#skip-button:enabled");
  const leave = async (page) => {
    await page.click("#pause-button");
    await page.click("#menu-button");
    await page.waitForSelector("#menu-home");
  };
  await host.goto(origin);
  await host.click("#friends-button");
  await host.click("#create-button");
  if (peerRooms) await host.click("#confirm-peer");
  await host.waitForSelector("#room-code");
  const link = await host.inputValue("#room-link");
  assert.match(link, /room=[A-Z0-9]{6}$/);
  await guest.goto(link);
  if (peerRooms) await guest.click("#confirm-peer");
  await both(started);
  await ready(host);
  const [a, b] = await both(state);
  assert.equal(a.seed, b.seed);
  assert.deepEqual([a.playerTeam, b.playerTeam], [0, 1]);
  assert.ok(await guest.locator("#skip-button").isDisabled());
  await host.keyboard.down("KeyA");
  await guest.waitForFunction(
    (x) => window.__burrow.worms[0].x < x,
    a.worms[0].x,
  );
  await host.keyboard.up("KeyA");
  await host.click("#arsenal-button");
  await host.click('[data-item="sniper"]');
  const pip = (await state(host)).worms[0];
  await host.mouse.move((pip.x * 1210) / 1600, 602);
  await host.keyboard.press("KeyF");
  await guest.waitForFunction(() => window.__burrow.terrainRevision > 1);
  await guest.reload();
  await started(guest);
  const restored = await state(guest);
  assert.equal(restored.playerTeam, 1);
  assert.equal(restored.terrainRevision, (await state(host)).terrainRevision);
  await ready(guest);
  await guest.touchscreen.tap(188, 260);
  await host.waitForFunction(() => window.__burrow.stats.shots >= 2);
  await ready(host);
  console.log(
    "Invite, player ownership, terrain, reload and touch controls passed.",
  );

  // Skip unused turns until rising water leaves a winner or draw.
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const current = await state(host);
    if (current.winner !== null) break;
    if (current.phase === "aim") {
      const player = current.team === 0 ? host : guest;
      // The server can advance past a drowning worm before its HUD updates.
      if (await player.locator("#skip-button").isEnabled())
        await player
          .locator("#skip-button")
          .click({ timeout: 800 })
          .catch((error) => {
            if (error.name !== "TimeoutError") throw error;
          });
    }
    await host.waitForTimeout(140);
  }
  await both((page) => page.waitForSelector("#result-dialog[open]"));
  const [result, peer] = await both(state);
  assert.deepEqual(result.stats, peer.stats);
  assert.equal(result.winner, peer.winner);
  await host.click("#rematch-button");
  await guest.waitForFunction(() =>
    document.getElementById("rematch-note").textContent.includes("rematch"),
  );
  await guest.click("#rematch-button");
  await ready(guest);
  assert.deepEqual(
    (await both(state)).map((s) => s.playerTeam),
    [1, 0],
  );
  await leave(host);
  await guest.waitForSelector("#friend-notice:not(:empty)");
  await guest.click("#menu-back");
  await both((page) => page.click("#quick-button"));
  await both(started);
  assert.equal(guest.url(), host.url());
  await leave(guest);
  await host.waitForSelector("#friend-notice:not(:empty)");
  await host.click("#menu-back");
  console.log(
    `Matched results after ${result.turn} turns, rematch, switching sides and quick match passed.`,
  );

  await host.click("#play-button");
  await host.fill("#seed-input", "41823");
  await host.selectOption("#theme-input", "frost");
  await host.click("#start-button");
  await ready(host);
  await host.mouse.move(800, 230);
  await host.mouse.down();
  await host.waitForTimeout(600);
  await host.mouse.up();
  await host.waitForFunction(() => window.__burrow.turn >= 2, undefined, {
    timeout: 32_000,
  });
  await leave(host);
  await host.click("#play-button");
  await host.click("#continue-button");
  await ready(host);
  assert.equal((await state(host)).turn, 2);
  await leave(host);
  const saved = () =>
    host.evaluate(() => localStorage.getItem("burrow-match-v1"));
  const previous = await saved();
  assert.ok(previous);
  await host.click("#play-button");
  await host.fill("#seed-input", "41823");
  await host.click("#practice-button");
  await ready(host);
  const practice = await state(host);
  assert.equal(practice.worms.length, 4);
  assert.equal(practice.seed, 41823);

  // Toss the pear almost straight up so it stays on the range. The counter
  // advances on actual Web Audio playback, independently of the visual cue.
  await host.click("#arsenal-button");
  await host.click('[data-item="pear"]');
  await host.mouse.move((practice.worms[0].x * 1210) / 1600, 170);
  await host.keyboard.press("KeyF");
  await host.waitForFunction(() => window.__burrow.projectile?.kind === "pear");
  assert.equal((await state(host)).sound.choirPlays, practice.sound.choirPlays);
  await host.waitForFunction(
    (before) =>
      window.__burrow.sound.choirPlays > before &&
      document
        .querySelector(".fuse-label:not([hidden])")
        ?.textContent.includes("♪"),
    practice.sound.choirPlays,
  );
  const solo = await state(host);
  assert.equal(solo.projectile.kind, "pear");
  assert.equal(solo.stats.craters, practice.stats.craters);
  await host.waitForFunction(
    (ticks) => window.__burrow.retreatTicks <= ticks - 15,
    solo.retreatTicks,
  );
  const hovering = await state(host);
  assert.equal(hovering.projectile.x, solo.projectile.x);
  assert.ok(hovering.projectile.y <= solo.projectile.y);
  await host.waitForFunction(
    (before) =>
      !window.__burrow.projectile && window.__burrow.stats.craters > before,
    practice.stats.craters,
  );
  const finale = await state(host);
  assert.equal(finale.stats.craters, practice.stats.craters + 1);
  assert.equal(finale.sound.choirPlays, practice.sound.choirPlays + 1);
  console.log("Choir Pear hovered, played the solo once and burst on cue.");
  await leave(host);
  await host.click("#friends-button");
  await host.click("#local-button");
  await ready(host);
  await host.click("#skip-button");
  await host.waitForFunction(() => window.__burrow.turn === 1);
  await ready(host);
  await host.click("#quick-1");
  await host.keyboard.press("Space");
  await host.waitForFunction(() => !window.__burrow.worms[3].grounded);
  await leave(host);
  assert.equal(previous, await saved());
  assert.deepEqual(errors, []);
  console.log(
    "Computer opponent, continue, practice, shared-device turns and solo save isolation passed.",
  );

  // Keep the voice assertions in a fresh storage context. The multiplayer
  // pages above have already started games and stored matches. These checks
  // verify that voice and mute preferences persist across a real reload.
  voiceContext = await browser.newContext({
    viewport: { width: 1210, height: 780 },
  });
  const voicePage = await voiceContext.newPage();
  voicePage.setDefaultTimeout(12_000);
  voicePage.on("pageerror", (error) => errors.push(error.message));
  await voicePage.goto(origin);
  await voicePage.evaluate(() => localStorage.clear());
  await voicePage.reload();
  await voicePage.click("#options-button");
  await voicePage.waitForSelector("#menu-options:not([hidden])");
  const voiceToggle = voicePage.locator("#voice-setting");
  const soundToggle = voicePage.locator("#sound-setting");
  const voicePreview = voicePage.locator("#test-voice");
  assert.equal(await voiceToggle.isChecked(), true);
  assert.equal(await soundToggle.isChecked(), true);
  assert.equal(await voicePreview.isDisabled(), false);

  // The preview is a real bundled clip, so this catches broken paths and
  // autoplay regressions while also checking the player's readable caption.
  await voicePreview.click();
  await voicePage.waitForFunction(() =>
    /what was that/i.test(
      document.querySelector("#voice-note")?.textContent ?? "",
    ),
  );
  await voicePage.waitForFunction(
    () => Number(window.__burrow?.sound?.clipsPlayed ?? 0) > 0,
  );
  const previewClips = await voicePage.evaluate(
    () => window.__burrow.sound.clipsPlayed,
  );
  assert.ok(previewClips > 0);

  // Both controls disable preview together and survive navigation. Restore
  // them before exercising in-match captions below.
  await voiceToggle.uncheck();
  await soundToggle.uncheck();
  assert.equal(await voicePreview.isDisabled(), true);
  await voicePage.reload();
  await voicePage.click("#options-button");
  await voicePage.waitForSelector("#menu-options:not([hidden])");
  assert.equal(await voiceToggle.isChecked(), false);
  assert.equal(await soundToggle.isChecked(), false);
  await voiceToggle.check();
  await soundToggle.check();
  assert.equal(await voicePreview.isDisabled(), false);

  // A turn greeting proves that the enabled voice path is wired into the
  // running match, not only the settings preview. Captions remain visible
  // when the master sound switch is subsequently muted.
  await voicePage.click("#menu-back");
  await voicePage.click("#play-button");
  await voicePage.click("#start-button");
  await voicePage.waitForSelector("#game-shell:not([hidden])");
  await voicePage.waitForSelector("#skip-button:enabled");
  await voicePage.waitForFunction(
    () =>
      window.__burrow.sound.clipsPlayed > 0 &&
      document.querySelector("#banter")?.textContent?.trim().length > 0,
  );
  assert.ok((await voicePage.locator("#banter").textContent()).trim());
  const inMatchClips = await voicePage.evaluate(
    () => window.__burrow.sound.clipsPlayed,
  );
  assert.ok(inMatchClips >= previewClips);

  await voicePage.click("#pause-button");
  await voicePage.locator("#sound-setting").uncheck();
  await voicePage.click("#resume-button");
  await voicePage.waitForSelector("#skip-button:enabled");
  const mutedBeforeSkip = await voicePage.evaluate(
    () => window.__burrow.sound.clipsPlayed,
  );
  const mutedTurn = await voicePage.evaluate(() => window.__burrow.turn);
  const previousCaption = (
    await voicePage.locator("#banter").textContent()
  ).trim();
  await voicePage.waitForTimeout(2450); // Let the greeting cooldown finish.
  await voicePage.click("#skip-button");
  await voicePage.waitForFunction(
    ({ turn, caption }) =>
      window.__burrow.turn > turn &&
      (document.getElementById("banter")?.textContent ?? "").trim() !== caption,
    { turn: mutedTurn, caption: previousCaption },
  );
  assert.ok((await voicePage.locator("#banter").textContent()).trim());
  await voicePage.waitForTimeout(500);
  assert.equal(
    await voicePage.evaluate(() => window.__burrow.sound.clipsPlayed),
    mutedBeforeSkip,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Voice preview, preference persistence, in-match speech and muted captions passed.",
  );
} finally {
  await voiceContext?.close();
  await browser?.close();
  await server.close();
}
