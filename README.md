# ONE TV

**A premium Fire TV interface you can drive with a remote or with your voice.**
ONE TV pairs a cinematic, fully D-pad-navigable TV frontend (Home, Apps, Channels, HDMI, Device Center, Now Playing) with an Alexa+ control layer. Natural-language requests such as *"open Lumeo"*, *"change to Stadium Sports"*, *"switch to the game console"* or *"I want to watch cricket"* are turned into structured actions and executed on the TV UI, which reports a clear result back.

Built for the [Build, Ship, Shape: Amazon Developer Hackathon](https://amazonappdev2026.devpost.com). Licensed MIT.

| Home | Channels guide | Now Playing |
|---|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Guide](docs/screenshots/04-channels-guide.png) | ![Player](docs/screenshots/07-now-playing-vod.png) |
| **HDMI inputs** | **Device Center** | **"I want to watch cricket"** |
| ![HDMI](docs/screenshots/05-hdmi-inputs.png) | ![Devices](docs/screenshots/06-device-center.png) | ![Voice](docs/screenshots/09-alexa-cricket.png) |

> **Everything is simulated.** There is no real cable box, console, streaming service or broadcast signal. The device states, channel guide and apps are a self-contained simulation so the experience can be demonstrated anywhere. The content catalog is fictional (see [Brand names](#brand-names--trademarks)).

---

## Quick start

Requires Node.js 20+.

```bash
npm install
npm start            # http://127.0.0.1:8787  (UI + MCP server + TV bridge)
npm test             # 83 tests
npm run build        # single-file bundle -> dist/index.html (~120 KB)
```

Open <http://127.0.0.1:8787>. The **Alexa+** pill in the header (or the `V` key) opens the voice panel: speak (browser speech recognition, where available) or type a command. `dist/index.html` also works on its own from `file://` or any static host, with Alexa+ running in simulated mode.

Optional environment variables: `PORT` (8787), `HOST` (127.0.0.1), `ONETV_TOKEN` (require `Authorization: Bearer <token>` on `/mcp` and `/api/command`), `ONETV_ALLOWED_HOSTS` (comma-separated tunnel hostnames), `ONETV_EXPOSE_LOCAL=1` (see Security), `ONETV_DEMO_ALIASES=1` (see Brand names).

## Remote and keyboard controls

| Remote | Key | Action |
|---|---|---|
| D-pad | Arrow keys | Move focus (spatial, remembers position per row) |
| Select | Enter / Space | Activate |
| Back | Esc / Backspace | Back / close |
| Home | `H` | Home screen |
| Menu | `M` | Device Center |
| Play/Pause, Rew, FF | `K`, `J`, `L` | Playback; left/right on the seek bar skips 10 s |
| Volume / Mute | `+` `-` `0` | Volume (5 per step) / mute |
| Channel up/down | `]` `[` (PageUp/PageDown) | Change channel; Up/Down in live TV does the same |
| Voice | `V` | Open Alexa+ |
| Virtual remote | `R` (or `?remote=1`) | On-screen remote for mouse/touch demos |

Fire TV remote key codes (back, menu, media keys) are mapped as well. Note: in Amazon's Web App Tester the Menu button opens DevTools.

## Architecture

```
 Alexa+ ──(MCP, Streamable HTTP)──┐
 curl / any client ─ POST /api/command ─┤
                                        ▼
                          ┌──────── server/ (Node) ────────┐
                          │ mcp.js   MCP tools + schemas   │
                          │ nlu.js + voice.js  intent →    │
                          │          structured actions    │
                          │ bridge.js  command queue (SSE) │
                          └───────────┬────────────────────┘
                     SSE /tv/events ▲ │ ▲ POST /tv/state, /tv/result
                                      ▼ │
   Remote / D-pad ───────────►  src/core/store.js  ◄── Alexa+ panel (simulated mode: runs the same NLU in-page)
                                (one dispatch(), ActionResult)
                                      │
                                src/ui/*  (Home, Apps, Channels, HDMI, Devices, Player)
```

- **One dispatch path.** The remote and voice both call `store.dispatch({type, params}, {source})` and receive the same `ActionResult` (`status` success/warning/error, a machine `code`, a human `message`, a spoken `speech` line, `changed`, `details`). The UI never has a separate "voice code path", so the existing frontend is unchanged by the voice layer.
- **Action types:** `OPEN_APP`, `CHANGE_CHANNEL`, `SWITCH_HDMI`, `PLAY_CONTENT`, `SET_VOLUME`, plus `PLAYBACK`, `NAVIGATE`, `POWER_DEVICE`.
- **NLU is local and deterministic:** pattern-based intents, fuzzy entity matching (typos, number words, "channel one oh seven"), compound commands ("open Lumeo and set volume to 20"), topic search with synonyms ("cricket" → live match on channel 107), and clarification when ambiguous (*"Did you mean … ?"*, answerable by name or ordinal). A `fallback` hook exists for plugging in an LLM; no LLM adapter is included.
- **Simulated hardware states** drive the UI: standby / off / waking (1.5 s CEC wake), disconnected, cable signal lost or weak. Switching to a dead input shows a "No signal" slate; voice results explain why.

### Voice command → action

| You say | Action |
|---|---|
| "Open Lumeo" | `OPEN_APP {appId: "lumeo"}` |
| "Change to Stadium Sports" / "channel one oh five" | `CHANGE_CHANNEL {number: 105}` |
| "Switch to the game console" | `SWITCH_HDMI {port: 2, deviceId: "console"}` (wakes it if in standby) |
| "I want to watch cricket" | `PLAY_CONTENT {contentId: "live-cricket"}` → live on channel 107 |
| "Set volume to 40" / "turn it down" / "mute" | `SET_VOLUME {level \| delta \| mute}` ("turn it down" = delta −10) |
| "Pause" / "skip forward 30 seconds" | `PLAYBACK {command, seconds?}` |
| "Go home" / "open the guide" | `NAVIGATE {target}` |
| "Turn on the media player" | `POWER_DEVICE {deviceId: "player", power: "on"}` |

### MCP tools (`/mcp`, MCP spec 2025-11-25, stateless Streamable HTTP)

`onetv_process_command` (natural-language entry point), `onetv_open_app`, `onetv_change_channel`, `onetv_switch_hdmi`, `onetv_play_content`, `onetv_set_volume`, `onetv_playback`, `onetv_navigate`, `onetv_power_device`, `onetv_get_state`, `onetv_list_catalog`. Every tool has zod input and output schemas and annotations. Results return the structured `ActionResult`; if the TV is not connected, tools return a clear `TV_OFFLINE` error rather than pretending to succeed.

Try it without Alexa:

```bash
curl -s localhost:8787/api/command -H 'content-type: application/json' \
  -d '{"utterance":"I want to watch cricket"}'
```

With the UI open in a browser, the TV changes channel and the JSON response contains the executed actions and results.

## Connecting to Alexa+

Alexa+ add-ons connect to a public HTTPS MCP endpoint. For local development:

1. `npm start`
2. Expose it: `cloudflared tunnel --url http://127.0.0.1:8787` (or any HTTPS tunnel).
3. Allow the tunnel host: `ONETV_ALLOWED_HOSTS=<your-subdomain>.trycloudflare.com npm start`. Set `ONETV_TOKEN` if your registration supports a static bearer token.
4. Register `https://<tunnel-host>/mcp` as the add-on's MCP endpoint using Amazon's Alexa+ developer tooling, and follow Amazon's current documentation for the add-on manifest, example phrases and testing. Device testing requires Alexa+ developer access (Private Preview at the time of writing).
5. Keep the ONE TV page open (it is the "TV" that receives commands).

Listing copy and example phrases are drafted in [`SUBMISSION.md`](SUBMISSION.md).

## Running on Fire TV

ONE TV is a standard HTML/JS web app (1920×1080 stage scaled to the viewport), so it can run as a Fire TV web app via Amazon's tooling: host the contents of `dist/` on HTTPS (or serve `npm start` on your LAN) and load it with the Web App Tester, or package it per Amazon's Fire TV web app documentation. Use a real device or Amazon's Fire TV simulator for any demo footage; the headless screenshots in `docs/` are only previews.

## Brand names & trademarks

The default catalog is entirely **fictional** (apps Lumeo, Arena, Tunebox, Tinyverse, Fitloop, Newsnow, Docuvia, Cookline; channels such as Stadium Sports), with procedurally generated artwork. No third-party logos, artwork, footage or music is included. People naturally say real brand names to voice assistants, so an **opt-in** file, `examples/brand-aliases.example.json`, maps spoken brand names onto the fictional entries. It is off by default (`ONETV_DEMO_ALIASES=1` to enable) and is for private testing only. Do not show real brand names in submission materials, and replace the mappings with your own licensed integrations if you ship this for real.

## Security notes

- The server binds to `127.0.0.1` by default and validates `Host`/`Origin` headers (DNS-rebinding protection, as the MCP transport spec requires).
- `ONETV_TOKEN` adds bearer-token auth to `/mcp` and `/api/command`. It is optional; without it, anyone who can reach those URLs can control the TV.
- `/tv/*` (the TV bridge) and the static UI have no authentication. They are meant to be local only, and requests arriving through a tunnel or proxy (forwarding headers present) are refused unless `ONETV_EXPOSE_LOCAL=1`. This is a header heuristic, not a substitute for network controls; treat a public tunnel as temporary and turn it off after testing.
- Input is size-limited (256 KB) and validated with schemas; the server stores nothing persistently and keeps no user data.

## Limitations (honest status)

- **Not verified on hardware:** tested in desktop Chromium (including headless E2E) and via an MCP client; not yet run on a physical Fire TV, the Fire TV simulator, or the Web App Tester.
- **Not verified with real Alexa+:** the MCP server is spec-compliant and tested with the official MCP client SDK; registration as an Alexa+ add-on and on-device voice testing depend on Amazon's developer access and are not covered here.
- **No OAuth.** Auth is a public endpoint or a static bearer token; OAuth 2.1 with PKCE is not implemented.
- **Speech recognition** uses the browser Web Speech API where available (not on every Fire TV WebView); typing and example chips are the fallback. On a real device, Alexa+ itself provides the speech layer.
- **LLM fallback** is a hook only; the shipped NLU is rule-based.
- Content, channels and devices are simulated; the guide is generated deterministically from the clock.

## Project layout

```
src/core/     catalog, epg, store (actions + state), nlu, voice, bridge-client   (DOM-free, unit tested)
src/ui/       screens, player, nav (spatial focus), alexa overlay, art, icons
server/       index (HTTP), mcp (tools), bridge (TV command channel)
scripts/      build.js (esbuild single-file bundle)
test/         store, nlu, voice, MCP end-to-end (83 tests)
examples/     opt-in brand alias file
docs/         screenshots
```

## Hackathon compliance checklist

- [x] Original work created for this hackathon; fictional catalog and generated artwork; no third-party trademarks or copyrighted media in the default build
- [x] Open-source license (MIT) included
- [x] Third-party dependencies are permissively licensed: `@modelcontextprotocol/sdk` (MIT), `zod` (MIT), `esbuild` (MIT, dev only). Optional Google Fonts Outfit and Inter (SIL OFL) load from Google with a system-font fallback
- [x] Runs from a clean checkout with `npm install && npm start`
- [ ] Demo video (≤ 3 minutes) recorded on a real Fire TV device or simulator: **owner to complete**
- [ ] Repository public with license visible, or shared with the judges listed in the Official Rules: **owner to complete**
- [ ] Product feedback / friction log written from your own experience: **owner to complete**

Always check the current [Official Rules](https://amazonappdev2026.devpost.com) before submitting.

## License

MIT. See [LICENSE](LICENSE).
