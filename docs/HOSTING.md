# Hosting Burrow Brawl

## Static hosting

The [Vercel configuration](../vercel.json) enables peer rooms. Build the equivalent site with `VITE_PEER_ROOMS=1 npm run build` and serve `dist/` over HTTPS. On a project subpath, build with `VITE_PEER_ROOMS=1 npm run build -- --base=/Worms/`, substituting the actual path. Use the same hostname and build for both players.

The browser that creates a room runs the match. The [free PeerJS signaling service](https://peerjs.com/server/getting-started) introduces the two browsers. They exchange game data over WebRTC. Tabs under the same browser profile can exchange frames through BroadcastChannel instead. There is no hosted TURN relay for networks that block direct connections. The first connection screen explains that a peer may see the other player's IP address. No camera or microphone access is needed. The game has no account system. Keep private invites between the two players.

Keep the host tab open and in the foreground. Refreshing or closing it ends the room. A guest who reloads has 45 seconds to rejoin the host. A network that blocks WebRTC or the signaling service may prevent a match. Try another network, play on one device or use the Node server below. This arrangement is meant for casual games. A player running a modified host can control the simulation.

## Node hosting

For server-controlled matches run one Node.js 22.12+ process for the browser game and its multiplayer rooms.

```sh
npm ci
npm run build
npm start
```

The default address is `http://localhost:3000`. Set `PORT` and `HOST` to change the listener. It binds to `0.0.0.0` by default so another device on the same network can join. Use `HOST=127.0.0.1 npm start` for a local-only game.

## Playing with a friend

- On a home network, open the network address printed by `npm start` on the host computer before creating a room. Both devices must be able to reach that address. When opened on localhost, the production server suggests a private IPv4 address for invites if it can reach its own game page on that interface. If the device firewall blocks incoming connections, invites fall back to localhost. On a machine with multiple network adapters, open the correct address from the startup list explicitly. A link containing `localhost` only works on that same computer. Scan the in-game QR code to open a network invite on a phone.
- For internet play, run the app on one publicly reachable Node host with HTTPS. Use the same public origin for the game and its `/rooms` WebSocket endpoint. A reverse proxy must preserve the public Host header, support WebSocket upgrades and keep the connection open. No account or external matchmaking service is required.
- To test locally, open an invite in a second browser tab. Two tabs on the same server can also try quick match. Both `npm run dev` and `npm run preview` include the room server.
- A static copy of the default Node build cannot open online rooms. Use the peer build described above for static hosting.

## Node room lifetime and privacy

Each private code admits one guest. Quick match pairs two people waiting on the same server, and a friend can also claim a free seat by code. Treat the invite as a secret until the guest joins.

The server checks whose turn it is and runs the game at 60 ticks per second. It sends positions, events, equipment, and terrain changes to both players. Opening a menu or switching tabs leaves the clock running. A dropped connection pauses the match for up to 45 seconds. Reopening the link in the same tab can restore that seat using a random token in session storage. The token stays out of the invite URL.

Leaving intentionally closes the room. Unfilled rooms expire after 15 minutes. Finished matches allow five minutes for a rematch. Both players must agree, then a new battlefield loads and the starting player switches.

Rooms and matchmaking use process memory. A restart ends active games. Keep the instance running and avoid load balancing across independent processes. A larger public deployment would need shared room routing, capacity testing and traffic controls. The game server stores no permanent player profiles or match history. Hosting providers may still keep standard request logs.

## Hosting choices

The [Render Blueprint](../render.yaml) is a starter configuration for a single Node web service in Frankfurt, with manual deployment. One public URL serves both the game and its rooms. [Render supports WebSockets](https://render.com/docs/websocket) on the same port as HTTP. The [free plan](https://render.com/docs/free) can sleep after 15 idle minutes, so the first visit may take about a minute. An instance replacement ends any active rooms.

On Vercel the players use the static build described above. Running the Node room server in ephemeral functions would require coordination and persistent state across instances. See [Vercel’s WebSocket guidance](https://vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections).
