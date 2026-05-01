# 4K Broadcasting

4K Broadcasting is a free, self-hostable, peer-to-peer gameplay streaming prototype. It lets a host share a browser-captured game or screen with a friend through WebRTC, including game audio when the browser can capture system audio.

Built by Rabi Roil because I wanted a simple way to stream my gameplay to my friends without depending on paid broadcast services, commercial media servers, or subscription relays.

## Project Status

This is an early open-source project. The browser MVP works today for sharing a screen or game to a viewer link. The native Windows/Tauri path is being built toward direct Windows capture and AMD AMF encoding.

What works now:

- Create a room from the host page.
- Share a viewer link with a friend.
- Capture screen video with browser `getDisplayMedia`.
- Capture system/game audio when Chrome or Edge exposes `Share system audio` for the chosen source.
- Relay WebRTC setup through a tiny Node.js WebSocket signalling server.
- Attempt peer-to-peer media transport with public STUN.
- Create temporary public links with Cloudflare quick tunnels for easy remote testing.
- Build and smoke-test the native host shell and AMD AMF readiness path.

What is still in progress:

- Native Windows frame capture as the primary stream source.
- Direct AMD AMF frame submission for the dedicated host app.
- A reliable TURN option for strict NAT or firewall environments.
- Hardening for production security, authentication, and abuse prevention.

## Quick Start

Install dependencies from the repository root:

```powershell
npm install
```

Start the easiest remote sharing flow:

```powershell
npm run share
```

The script starts the signalling server, the host page, the viewer page, and temporary Cloudflare tunnel links. Your browser opens the host page with the public URLs filled in.

On the host PC:

1. Click `Room`.
2. Copy the generated viewer link.
3. Send the link to your friend.
4. Click `Start`.
5. Choose the screen or window to share.
6. Enable `Share system audio` in Chrome or Edge when the capture picker shows it.

On the viewer PC:

1. Open the link in a modern browser.
2. Wait for `Waiting for host offer`.
3. If the page shows `Play`, click it to allow playback with audio.

Stop the helper processes when you are done:

```powershell
npm run share:stop
```

For the complete run guide, see [docs/USAGE.md](docs/USAGE.md).

## Requirements

- Windows 10 or Windows 11 for the native host path.
- Node.js 20 or newer.
- Cloudflared for temporary public sharing links.
- Rust and Cargo for the Tauri/native host.
- Visual Studio 2022 Build Tools with the C++ workload for native checks and builds.
- FFmpeg on `PATH` for the AMD AMF smoke test.
- AMD GPU with AMF/VCE/VCN encoder support for the hardware encoder milestone.

Install Cloudflared on Windows:

```powershell
winget install --id Cloudflare.cloudflared -e
```

Install Rust from <https://rustup.rs/>.

## Architecture

This repository is an npm workspaces monorepo:

- `apps/signal`: Node.js WebSocket signalling server. It creates rooms and relays SDP and ICE messages. It does not relay media.
- `apps/viewer`: React/Vite browser viewer. It joins a room link and plays the incoming WebRTC stream.
- `apps/host`: React/Vite host UI plus a Tauri/Rust native shell. The current browser MVP uses `getDisplayMedia`; the native path owns Windows capture and encoder work.
- `scripts`: PowerShell helpers for sharing, native builds, and AMF validation.
- `docs`: Usage and project notes.

Media is designed to flow directly from host to viewer through WebRTC. The signalling server only helps the peers find each other and exchange connection setup messages.

## Network Model

The project is designed around a free-first model:

- Public STUN helps WebRTC discover peer-to-peer paths.
- Cloudflare quick tunnels expose the viewer app and signalling server for easy testing.
- The signalling server does not carry video or audio.
- Some NAT, CGNAT, school/work firewall, or double-NAT setups still require TURN.

TURN relays media through a server. For high-bitrate gameplay or 4K video this can consume a lot of bandwidth, so the preferred free path is direct peer-to-peer or a self-hosted TURN server on infrastructure you already control.

## Development Commands

Run the apps separately for local development:

```powershell
npm run dev:signal
npm run dev:viewer
npm run dev:host
```

Run checks:

```powershell
npm run typecheck
npm run build
```

Run the native host with the Visual Studio C++ build environment loaded:

```powershell
.\scripts\native-host.ps1 -Mode check
.\scripts\native-host.ps1 -Mode build
.\scripts\native-host.ps1 -Mode dev
```

Validate AMD AMF H.264 encoding without capturing your desktop:

```powershell
.\scripts\amf-smoke-test.ps1 -DurationSeconds 2 -Output artifacts/amf-smoke-test.mp4
```

## Repository Layout

```text
apps/
	host/       Host UI and Tauri native shell
	signal/     WebSocket signalling server
	viewer/     Browser viewer UI
docs/         Usage and project documentation
scripts/      PowerShell development and sharing helpers
artifacts/    Local generated output, ignored by Git
```

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), then open an issue or pull request with a focused change.

Good first areas:

- Better connection diagnostics.
- More browser compatibility notes.
- Native Windows capture integration.
- AMD AMF encoder experiments.
- TURN/self-hosting documentation.

## License

This project is released under the MIT License. See [LICENSE](LICENSE).
