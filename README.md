<h1 align="center">SMIOpenCode</h1>

<p align="center">
  <b>SMI2000's self-hosted fork of</b> <a href="https://opencode.ai"><b>OpenCode</b></a><br/>
  <sub>The open source AI coding agent, under SMI2000's own providers, relay and branding.</sub>
</p>

<p align="center">
  <a href="https://github.com/elricdog/opencode/releases"><img src="https://img.shields.io/github/v/release/elricdog/opencode?label=release&color=00695C" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://github.com/elricdog/opencode/actions/workflows/smio-release.yml"><img src="https://img.shields.io/github/actions/workflow/status/elricdog/opencode/smio-release.yml?label=build" alt="Build status"></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D6?logo=windows&logoColor=white" alt="Windows">
</p>

**SMIOpenCode** is a fork of [OpenCode](https://opencode.ai) created by **SMI2000**. It ships the same
agent with SMI2000's identity baked in — providers, relay and defaults — as a **Windows desktop app**
distributed through [GitHub Releases](https://github.com/elricdog/opencode/releases). An Android build
lives in a separate repository.

- **SMI providers, seeded.** `SERVERIA-1` and `ORIBELL` (OpenAI-compatible) are preconfigured on first
  install; add your own API keys in **Settings → Providers**.
- **Self-hosted relay.** Remote access pairs through SMI2000's OpenTunnel server
  (`serveriatunnel.smi2000.net`), never a hosted default.
- **Auto-update with a countdown.** When a newer version is staged and no session is working, a 60-second
  counter appears beside the update arrow and installs at zero. Press the version text to stop it.
- **Factory defaults.** A fresh install opens in Night Owl dark with the reference machine's settings and
  no first-run wizard; uninstalling wipes every personal trace.
- **Bundled MCP servers.** Nine development servers (playwright, chrome-devtools, memory, filesystem,
  everything, shadcn, fetch, …) ship disabled in **Settings → Extensions**, each with a description.

## Download

| | |
| --- | --- |
| **Windows** | [`smiopencode-win-x64.exe`](https://github.com/elricdog/opencode/releases/latest) — unsigned build, SmartScreen may warn on first run |
| **Landing page** | [serveriatunnel.smi2000.net:9091](https://serveriatunnel.smi2000.net:9091) · [serveria.smi2000.net:9091](https://serveria.smi2000.net:9091) |

## About this fork

SMIOpenCode is built on [OpenCode](https://opencode.ai). The upstream project's README — and all of its
translations — is preserved at **[README-upstream.md](README-upstream.md)**.

---

<sub>SMIOpenCode es un fork de OpenCode creat per SMI2000.</sub>