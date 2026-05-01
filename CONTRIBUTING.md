# Contributing

Thanks for helping improve 4K Broadcasting. This project is early, practical, and gameplay-focused: the goal is to make low-latency peer-to-peer streaming understandable, hackable, and useful for friends who just want to watch a game.

## Before You Start

1. Read [README.md](README.md) for the project overview.
2. Read [docs/USAGE.md](docs/USAGE.md) for the current working flow.
3. Run `npm install` from the repository root.
4. Run `npm run typecheck` before opening a pull request.

## Development Setup

Use three terminals for local development:

```powershell
npm run dev:signal
npm run dev:viewer
npm run dev:host
```

Use the sharing helper for remote tests:

```powershell
npm run share
```

Stop the helper when finished:

```powershell
npm run share:stop
```

## Pull Request Guidelines

- Keep changes focused and explain the user-facing behavior.
- Include documentation updates when setup, commands, or behavior changes.
- Avoid adding paid services or mandatory hosted infrastructure to the core path.
- Prefer simple, inspectable code over complex abstractions.
- Do not commit generated build output, logs, local artifacts, or secrets.

## Testing Checklist

Run these before submitting a change:

```powershell
npm run typecheck
npm run build
```

For native host changes, also run the relevant native helper:

```powershell
.\scripts\native-host.ps1 -Mode check
```

For AMD AMF changes, run:

```powershell
.\scripts\amf-smoke-test.ps1 -DurationSeconds 2 -Output artifacts/amf-smoke-test.mp4
```

## Areas That Need Help

- Native Windows capture implementation.
- AMD AMF hardware encoder integration.
- WebRTC diagnostics and troubleshooting UX.
- Browser compatibility documentation.
- Self-hosted TURN documentation for users who already have suitable infrastructure.