import "./title.css";
import { svg } from "./icons";

export const views = [
  "home",
  "play",
  "friends",
  "waiting",
  "options",
  "help",
] as const;
export type MenuView = (typeof views)[number];

export function titleScreenMarkup(): string {
  return `<main id="title-screen" class="title-screen" aria-label="Main menu">
    <div class="postcard" aria-hidden="true"><div class="twinkles">${Array.from({ length: 10 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</div></div>
    <div id="menu-tools">
      <button id="title-sound" class="tile" title="Sound" aria-label="Mute sound">${svg("sound")}</button>
      <button id="options-button" class="tile" title="Settings" aria-label="Settings">${svg("settings")}</button>
    </div>
    <section id="menu-home" class="menu-home" aria-labelledby="title-heading">
      <h1 id="title-heading"><img src="./art/burrow-brawl.webp" fetchpriority="high" alt="Burrow Brawl" width="1774" height="887" draggable="false"/></h1>
      <nav class="title-actions" aria-label="Play modes">
        <button id="quick-button" class="arcade gold">${svg("swords")}<span>Quick match</span></button>
        <button id="friends-button" class="arcade green">${svg("duo")}<span>Play a friend</span></button>
        <button id="play-button" class="arcade blue">${svg("bot")}<span>Solo play</span></button>
        <button id="start-help" class="title-help">${svg("help")}<span>How to play</span></button>
      </nav>
    </section>
    <div class="menu-overlay" id="menu-overlay" hidden>
      <div class="panel menu-panel">
        <button id="menu-back" class="tile dismiss" aria-label="Back to main menu" title="Back to main menu">${svg("close")}</button>
        <section id="menu-play" aria-labelledby="menu-play-title" hidden>
          <h2 id="menu-play-title">Solo play</h2>
          <button id="continue-button" class="secondary-button" hidden>Continue <small id="continue-meta"></small></button>
          <p id="save-status" class="notice" role="status"></p>
          <form id="match-form" class="setup">
            <div class="preview"><canvas width="800" height="220" id="map-preview" aria-label="Battlefield preview"></canvas><span id="preview-name"></span></div>
            <div class="setup-fields">
              <label>Scenery<select id="theme-input"><option value="garden">Sunshine Bay</option><option value="canyon">Copper Canyon</option><option value="frost">Frost Hollow</option></select></label>
              <label>Map seed<div class="inline"><input id="seed-input" inputmode="numeric" type="number" min="1" max="999999" step="1" required value="41823"/><button type="button" id="shuffle-seed" class="shuffle-button" title="Shuffle map" aria-label="Shuffle map">↻</button></div></label>
            </div>
            <details class="crew-customization"><summary>Name your worms</summary><div class="crew-fields"><fieldset><legend>Red crew</legend><div class="name-grid" id="crew-names"></div></fieldset><fieldset><legend>Blue crew</legend><div class="name-grid" id="rival-names"></div></fieldset></div></details>
            <button type="submit" class="primary-button" id="start-button">Battle vs computer ${svg("arrow")}</button>
            <button type="button" class="secondary-button" id="practice-button">Practice range <small>Unlimited time & ammo</small></button>
            <p id="new-match-note" class="note"></p>
          </form>
        </section>
        <section id="menu-friends" aria-labelledby="menu-friends-title" hidden>
          <h2 id="menu-friends-title">Play a friend</h2><p id="friend-notice" class="notice" role="status"></p>
          <p class="intro">Create a room and share the link with your friend.</p>
          <button id="create-button" class="primary-button">Create room ${svg("arrow")}</button>
          <div class="separator">Or join with a code</div>
          <form id="join-form" class="inline"><input id="room-input" placeholder="ABC123" aria-label="Room code" pattern="[A-Za-z0-9]{6}" title="Enter the six letters and numbers of your room code" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="6" required/><button type="submit" class="secondary-button">Join</button></form>
          <div class="separator">On one device</div>
          <button id="local-button" class="secondary-button">Pass & play <small>2 players</small></button>
        </section>
        <section id="menu-waiting" aria-labelledby="menu-waiting-title" hidden>
          <h2 id="menu-waiting-title" tabindex="-1">Quick match</h2>
          <div class="loading" id="loader" aria-hidden="true"><i></i><i></i><i></i></div>
          <p id="wait-status" class="intro" role="status">Connecting…</p>
          <button id="confirm-peer" class="primary-button" hidden>Connect</button>
          <div id="invite" hidden>
            <div class="ticket"><div><small>Room code</small><strong id="room-code"></strong></div><img id="room-qr" alt="Scan to join the room" hidden /></div>
            <div class="inline"><input id="room-link" aria-label="Invite link" readonly /><button id="copy-invite" class="primary-button">${svg("copy")} Copy link</button></div>
            <p class="note" id="copy-status" role="status"></p>
          </div>
          <button id="wait-solo" class="secondary-button">Play vs computer</button>
          <button id="wait-retry" class="primary-button" hidden>Try again</button>
          <button id="wait-cancel" class="plain">Cancel</button>
        </section>
        <section id="menu-options" aria-labelledby="menu-options-title" hidden>
          <h2 id="menu-options-title">Settings</h2>
          <div id="menu-options-body"></div>
          <p class="note">Changes save automatically on this device.</p>
          <a class="plain" href="./credits.html" target="_blank" rel="noopener">Credits</a>
        </section>
        <section id="menu-help" aria-labelledby="help-title" hidden><div id="menu-help-body"></div></section>
      </div>
    </div>
  </main>`;
}
