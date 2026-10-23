# ONE TV: Submission kit

**Deadline: Fri Oct 23, 2026, 12:00 pm PDT = Sat Oct 24, 00:30 IST.** Re-check the [Official Rules](https://amazonappdev2026.devpost.com) for the current requirements; this file is a draft, not legal advice.

Items marked **YOU** must be done by you; they require your device, account or personal experience, and I have not done or fabricated them.

---

## 1. Checklist (work top to bottom)

- [ ] **YOU** Create a GitHub repo, push this folder, and make it **public** with the MIT `LICENSE` visible. (If private, share it with the judge accounts named in the Official Rules; the rules list them, so copy them from the Devpost page.)
- [ ] **YOU** Run it on a **real Fire TV device or the Fire TV simulator** (README → "Running on Fire TV") and record the demo video there.
- [ ] **YOU** Upload the video (≤ 3 min) to YouTube or Vimeo, set it to public, and paste the link in Devpost.
- [ ] **YOU** On Devpost: pick the track(s) that fit (Fire TV and/or Alexa+), the Open Source mini-challenge if offered, and paste the description from §2.
- [ ] **YOU** Fill in the Product Feedback / friction log (§4) **from your own experience**.
- [ ] If you register the Alexa+ add-on, paste the listing copy from §3.
- [ ] Do not show real brand names, logos or copyrighted music in the video or screenshots (the default build is fictional; keep `ONETV_DEMO_ALIASES` off while recording).
- [ ] Submit at least a few hours before the deadline; time zones are easy to get wrong.

## 2. Devpost project description (draft)

**Inspiration.** Living-room TVs have become a tangle of apps, cable boxes and game consoles, each with its own remote. Saying "I want to watch cricket" should be enough.

**What it does.** ONE TV is a cinematic Fire TV interface (Home, Apps, Channels, HDMI, Device Center, Now Playing) that works entirely from a remote's D-pad, with clear focus states and smooth transitions. An Alexa+ control layer understands natural language and turns it into structured actions (`OPEN_APP`, `CHANGE_CHANNEL`, `SWITCH_HDMI`, `PLAY_CONTENT`, `SET_VOLUME`, plus playback, navigation and power) that run on the TV UI, which sends a clear result back so Alexa can say what happened. It handles the messy cases too: a console in standby is woken before switching, a disconnected laptop or lost cable signal is explained instead of silently failing, ambiguous requests trigger a short clarification, and compound requests ("open Lumeo and set volume to 20") run in order.

**How we built it.** A DOM-free state machine sits behind a single `dispatch()` used by both the remote and voice, so voice control needed no redesign of the frontend. A local rule-based NLU (fuzzy matching, number words, topic search) produces the actions. A Node server exposes them as MCP tools (spec 2025-11-25, Streamable HTTP, typed input/output schemas) that Alexa+ can call, and bridges commands to the running TV UI over SSE. The UI is plain JavaScript compiled to a single 120 KB HTML file. 83 automated tests cover the store, NLU, voice flow and an end-to-end MCP client → server → TV round trip; MCP round-trip latency on loopback is a few milliseconds.

**Challenges.** Spatial D-pad navigation that feels natural (row memory, focus traps in overlays); making voice results meaningful when hardware is "off"; keeping the NLU deterministic and testable; avoiding third-party trademarks by using a fictional catalog.

**What we learned / what's next.** *(Write your own: see §4.)* Honest status: tested in desktop Chromium and with an MCP client; on-device Fire TV and Alexa+ add-on testing, OAuth, and an LLM fallback for the NLU are the next steps.

**Built with:** JavaScript, Node.js, Model Context Protocol, esbuild, zod, Alexa+, Fire TV.

*(Edit the two sentences above to reflect what you actually tested on a device before you submit. Do not claim device or Alexa+ testing you did not do.)*

## 3. Alexa+ add-on listing copy (checked against the limits)

| Field | Text | Length / limit |
|---|---|---|
| Name | ONE TV | 6 / ≤ 30 |
| Short description | Control your TV by voice: open apps, change channels, switch HDMI inputs, play live sports and set volume. | 106 / ≤ 123 |
| Example phrase 1 | Alexa, ask ONE TV to open Lumeo | 31 / ≤ 200 |
| Example phrase 2 | Alexa, tell ONE TV to change to Stadium Sports | 46 / ≤ 200 |
| Example phrase 3 | Alexa, ask ONE TV to switch to the game console | 47 / ≤ 200 |
| Example phrase 4 | Alexa, tell ONE TV I want to watch cricket | 42 / ≤ 200 |

Limits are the ones I noted from Amazon's documentation; confirm them in the current docs/CLI before registering.

## 4. Product feedback & friction log (template: fill in yourself)

Judges value specific, honest feedback on the Amazon tools you used. Only write what you actually experienced. Suggested structure:

- **Tools/APIs I used:** (e.g., Fire TV web app tooling, Alexa+ add-on tooling, MCP)
- **What worked well:** (specific moments)
- **Friction / what was confusing:** (step, what you expected, what happened, how long it cost you)
- **Documentation gaps:** (page, what was missing)
- **Suggestions:** (concrete, one line each)

Facts you can state truthfully about the build, if they match your experience: the MCP server was tested with the official TypeScript MCP SDK client; the NLU is rule-based by design for deterministic, sub-second responses.

## 5. Demo video storyboard (≤ 3:00, real device or simulator)

| Time | Show | Say / voice |
|---|---|---|
| 0:00–0:15 | ONE TV Home on the Fire TV | One-line pitch: one interface and one voice for everything on your TV |
| 0:15–0:50 | D-pad through Home → Apps → Channels guide → HDMI → Device Center | Focus states, row memory, the live guide, device statuses |
| 0:50–1:10 | Now Playing (VOD and live), OSD, volume | Remote-only control |
| 1:10–1:45 | Voice: "Open Lumeo", "Change to Stadium Sports", "Set volume to 40" | UI changes and Alexa's spoken result |
| 1:45–2:15 | "Switch to the game console" (wakes from standby); "Switch to the laptop" (disconnected, explained) | Simulated hardware states and honest errors |
| 2:15–2:35 | "I want to watch cricket" → live channel; an ambiguous request → clarification | Intent detection and clarification |
| 2:35–3:00 | Architecture slide (README diagram), repo link, what's next | Remote and voice share one action path; MCP tools; open source |

Rules of thumb: no real brands or logos, no copyrighted music (use silence or music you own or that is licensed), keep the voiceover original, state clearly that devices and content are simulated, and keep it under 3 minutes (judges may stop watching after that).

## 6. Honest limitations to state if asked

Not yet verified on physical Fire TV hardware or a real Alexa+ device; no OAuth (public endpoint or static bearer token); speech-to-text on the web build depends on browser support; the LLM fallback is a hook, not an implementation; all devices, channels and content are simulated.
