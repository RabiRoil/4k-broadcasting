# Usage Guide

This guide explains how to run the current 4K Broadcast prototype on Windows, including the easier flow for a friend on a different network.

4K Broadcasting was built by Rabi Roil because I wanted a straightforward way to stream my gameplay to my friends with low latency, game audio, and a free-first peer-to-peer network model.

## What Works Today

- A Node.js signalling server creates rooms and relays WebRTC setup messages.
- A React host page can create a room, capture a screen/window, and send it peer-to-peer with WebRTC.
- A React viewer page can open a shared link, auto-join the room, and play the stream with game audio when the browser capture picker includes system audio.
- The native Tauri host builds successfully and can enumerate Windows displays.
- AMD AMF H.264 hardware encoding can be smoke-tested with FFmpeg.
- A one-command sharing launcher can create temporary public links using free Cloudflare quick tunnels.

The current browser MVP uses browser screen capture for the live stream. Your friend does not need to install anything yet; they open a link in their browser. The native Tauri path is ready for the next step: replacing browser capture with native Windows capture and direct AMF encoding.

## One-Time Setup

Install these tools:

1. Node.js 20 or newer.
2. FFmpeg on `PATH`.
3. Rustup, Rust, and Cargo.
4. Visual Studio 2022 Build Tools with the C++ workload.
5. Cloudflared for easy free temporary public links.

Install Cloudflared on Windows:

```powershell
winget install --id Cloudflare.cloudflared -e
```

Then install project dependencies from the repository root:

```powershell
npm install
```

## Easiest Way to Share With a Friend

This is the recommended flow when your friend is on a different network.

From the repository root, run:

```powershell
npm run share
```

The script starts:

- the signalling server;
- the host page;
- the viewer page;
- a free temporary public tunnel for the viewer page;
- a free temporary public tunnel for signalling.

Your browser opens the host page with the public URLs already filled in.

On your PC:

1. Click `Room`.
2. Copy the generated link.
3. Send that link to your friend.
4. Click `Start`.
5. Choose the screen or window to share.
6. Enable `Share system audio` in the browser capture picker when it is available.

On your friend's PC:

1. Open the link in a modern browser.
2. Wait for the page to say `Waiting for host offer`.
3. Once you click `Start`, the viewer negotiates WebRTC and the video should appear.
4. If the browser blocks autoplay with audio, click `Play` in the viewer page or use the video controls.

For game audio, use a Chromium-based browser such as Chrome or Edge on the host PC. Browser system-audio capture support depends on the selected source and browser; if the picker does not show `Share system audio`, the viewer will receive video only. Sharing the entire screen usually gives the best chance of capturing game audio.

To stop the sharing helper:

```powershell
npm run share:stop
```

The generated public links are temporary. Run `npm run share` again when you want a fresh sharing session.

Important: this simple flow uses Cloudflare only to expose the viewer page and signalling server. The video path still attempts peer-to-peer WebRTC. If the diagnostics show WebRTC `failed`, the two networks probably cannot connect directly without TURN.

## Manual Local Broadcast

Use this flow only when testing on one machine or one local network.

Open three terminals from the repository root.

Terminal 1, start signalling:

```powershell
npm run dev:signal
```

Terminal 2, start the host UI:

```powershell
npm run dev:host
```

Terminal 3, start the viewer UI:

```powershell
npm run dev:viewer
```

Open the host page:

```text
http://localhost:5174/
```

Click `Room`. Copy the generated viewer link.

Open the viewer link locally or send it to a friend. A viewer link looks like this:

```text
http://localhost:5173?room=abcdefgh
```

For a friend outside your machine, prefer `npm run share`. Manually replacing `localhost` is only enough if your friend can already reach your machine through port forwarding, VPN, LAN, or another tunnel.

Click `Start` in the host UI and choose the screen/window to broadcast. Viewers who already opened the link will wait until capture starts, then WebRTC negotiation begins.

## Run the Native Host

The native Tauri host uses the helper script so the Visual Studio C++ build environment is loaded correctly.

Check the native host:

```powershell
.\scripts\native-host.ps1 -Mode check
```

Build the native host:

```powershell
.\scripts\native-host.ps1 -Mode build
```

Run the native host in development mode:

```powershell
.\scripts\native-host.ps1 -Mode dev
```

The release executable is written to:

```text
apps\host\src-tauri\target\release\broadcast-host.exe
```

## Validate AMD AMF Encoding

Run the smoke test:

```powershell
.\scripts\amf-smoke-test.ps1 -DurationSeconds 2 -Output artifacts/amf-smoke-test.mp4
```

This encodes a generated 4K60 test pattern with `h264_amf`. It does not capture your desktop.

## Reading the Diagnostics

The host diagnostics show:

- `Mbps out`: total outbound WebRTC video bitrate.
- `active`: number of active peer connections.
- `queued`: viewers waiting for you to start capture.
- Per-viewer connection state, such as `connecting`, `connected`, `failed`, or `disconnected`.

The viewer diagnostics show:

- WebRTC connection state.
- ICE connection state.
- Inbound bitrate.
- FPS.
- Received frame size.
- Jitter.
- Packet loss.

If the viewer is stuck at `Waiting for host offer`, the host has not started capture yet or did not receive the viewer join event.

If WebRTC reaches `failed`, NAT traversal probably failed. Try the same network first, verify firewall rules, then test port forwarding or IPv6. A TURN relay is the reliable fallback, but high-bitrate 4K TURN is not free unless you self-host it on hardware/bandwidth you already control.

## Network Notes

For local testing, `localhost` is fine. For friends over the internet, you need reachable URLs for the viewer app and signalling server.

The media path is peer-to-peer when NAT traversal succeeds. The signalling server does not relay video.

Free NAT traversal options:

- Public STUN servers.
- Self-hosted signalling.
- IPv6 direct connectivity.
- Router port forwarding where needed.
- Self-hosted `coturn` if you already have a reachable machine and enough bandwidth.

## Why There Is Still a Network Limit

The easy sharing script removes the confusing setup around public URLs, but it does not make every NAT combination magically peer-to-peer. WebRTC can connect directly in many home-network cases, especially with STUN. Some strict NAT, CGNAT, school/work firewall, or double-NAT combinations require TURN.

TURN relays video through a server. For 4K60 this can use tens of Mbps per viewer, so a paid relay is exactly what this project is trying to avoid. A free option is possible only if you already control a public machine with enough bandwidth and run `coturn` yourself.

## Useful Commands

```powershell
npm run typecheck
npm run build
npm run share
npm run share:stop
.\scripts\native-host.ps1 -Mode check
.\scripts\native-host.ps1 -Mode build
.\scripts\amf-smoke-test.ps1
```

## Current Limitations

- Browser capture is the current live-stream path.
- Native Windows capture and direct AMF frame submission are not fully implemented yet.
- Browser codec compatibility means H.264 is the practical first target.
- Multi-viewer streaming currently sends one WebRTC peer connection per viewer.
- Some NAT/firewall combinations cannot work peer-to-peer without TURN.
