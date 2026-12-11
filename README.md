# Burrow Brawl

An original, turn-based browser game for two rival crews of earthworms. Three worms per side start on seeded islands, sometimes underground. You get 45 seconds to move and attack, then five seconds to find cover. Each blast changes the terrain. Water rises after round 12.

## Play

[Play online](https://robertkodra.github.io/Worms/) or host the room server locally.

Use Node.js 22.12 or newer. From the project directory, run the following commands.

```sh
npm ci
npm run build
npm start
```

Open [the game](http://localhost:3000). To play across devices, use the local network address shown by the server.

- **Play a friend** creates a room for two. Share the link, scan the QR code on another device, or enter the six-character code in the game. The match starts when the second player joins. Both players can request a rematch, which swaps starting sides.
- **Quick match** pairs you with another waiting player. You can also send the link while you wait or switch to a computer opponent.
- **Pass & play** lets two people take turns on one device. Choose it under Play a friend.
- **Solo play** includes a computer opponent, three environments, editable worm names and a map preview. The game saves locally at the start of your turn. The untimed practice range restores the map and inventory after each attempt. Local two-player, practice and online matches leave solo saves intact.

No account is required. The hosted version uses a direct browser connection for online play. Keep the host tab open. Direct connections may reveal your IP address to your opponent, and some networks block WebRTC. The local Node version has its own room server. See [hosting and room lifetime](docs/HOSTING.md).

## Hear the island

Use **Settings → Try a voice** to cycle through the six worms. Change **Voice pitch** to replay the same line at a different pitch. **Wiggle** plays a few footsteps and **Choir Pear** previews the singing fruit. The music, effect and voice levels are independent. Preferences live on this device. Captions stay on when you mute the game.

Each stride has a soft landing and an alternating rubber squeak. The worm nearest a ticking object can squeal before it goes off. A rival gets the punchline after a miss. The voices use 52 short lines, with three performances per line. Each character has its own pitch and an animated mouth.

Try the **Choir Pear** in the practice range. Choose it from the arsenal and toss it onto an island. It bounces, floats up for a 1.5-second solo and bursts into stars. Each team gets one per match. In a room, the shared game clock controls the music cue. Rejoining partway through starts at the corresponding note.

The [voice director](src/banter.ts) chooses the speaker. The [studio](scripts/studio/README.md) creates all performances locally and the [clip manifest](public/audio/voices/manifest.json) records durations and checksums. Only finished audio ships to players. Web Audio renders the rest of the effects and the three arrangements of the original island score, *Low Tide*.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | A / D or ← / → | Hold a side arrow |
| Jump | Space, or Shift + Space to backflip | Up arrow |
| Aim | Move the pointer or press ↑ / ↓ | Touch and drag on the field |
| Attack | Hold the primary mouse button or F, then release | Hold and release on the field |
| Equipment | 1–4 for quick slots, Q or right-click for the arsenal | Tap a slot or the arsenal |
| Camera | Drag with the right button, scroll to zoom, R to recenter, Shift + R for overview | Drag with two fingers, tap the target to toggle overview |
| Menu | Escape | Pause button |

A short tap repeats your last power. Online turns continue while menus are open. A lost connection pauses the match for up to 45 seconds.

## Development

- `npm run dev` starts Vite with the room server on port 5173.
- `npm run preview` serves an existing build with rooms on port 4173.
- `npm run test:browser` plays through a match and rematch in two Chromium contexts, then exercises the other modes. Run `npx playwright install chromium` once first or provide a local executable via `CHROMIUM_PATH`.
- `VITE_PEER_ROOMS=1 npm run test:browser` exercises the static-host transport and uses the public PeerJS signaling service.
- `npm run check` runs the simulation, multiplayer and audio tests, checks types, builds the browser bundle and runs a privacy pattern check.

The browser uses Canvas 2D. In solo play a worker plans the computer’s actions. In a Node-hosted match, one process runs the simulation and streams changes over WebSockets. On a static host, one of the players runs the simulation. Neither mode needs a database.

## Art and project history

See the [illustrations and prompts](assets/manifests/illustrations.md), [asset inventory](assets/manifests/prototype.json) and [credits](public/credits.html). Original project and asset distribution terms have not been selected. Third-party notices are in [public/licenses](public/licenses).

The earlier [release record](docs/RELEASE.md), [design notes](docs/GAME_DESIGN.md), [technical plan](docs/TECHNICAL_DESIGN.md) and [roadmap](planning/ROADMAP.md) describe the previous single-player prototype. Burrow Brawl is independent of Team17.
