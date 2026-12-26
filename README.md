<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png"><img src="docs/logo.png" alt="Taveuni" height="72"></picture></h1>

A desktop app for looking after your computer and working with AI. For Windows and Mac.

![Computer overview, sample data](docs/computer.png)

## Install

Windows, in PowerShell:

```powershell
curl.exe -Lo "$env:TEMP\taveuni.exe" https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-windows-x64-setup.exe; & "$env:TEMP\taveuni.exe" --yes
```

Mac, in Terminal:

```sh
curl -L https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-mac-$(uname -m).zip -o /tmp/Taveuni.zip && ditto -xk /tmp/Taveuni.zip /Applications && open /Applications/Taveuni.app
```

Or download a file:

| | Installer | Without installing |
|---|---|---|
| Windows 10, 11 | [setup.exe](https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-windows-x64-setup.exe) | [zip](https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-windows-x64.zip) |
| Mac, Apple silicon | [dmg](https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-mac-arm64.dmg) | [zip](https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-mac-arm64.zip) |
| Mac, Intel | [dmg](https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-mac-x86_64.dmg) | [zip](https://github.com/antimeridian-co/Taveuni/releases/latest/download/Taveuni-mac-x86_64.zip) |

Downloaded files are not signed yet, so the first launch shows a warning. On Windows choose More info, then Run anyway. On a Mac open System Settings, Privacy & Security, then Open Anyway.

## What it does

- **Computer**: see what uses the CPU, memory and graphics. Clean caches, find files, remove duplicates, uninstall and update programs, manage startup apps and services.
- **AI**: sign in to ChatGPT, Gemini, Grok, GitHub Copilot, Mistral, Qwen, Kimi or OpenRouter with your own account, connect Claude, DeepSeek and others with an API key, or run a local model with Ollama or LM Studio.
- **Projects**: put several AI members to work on one folder. They ask before saving files or running commands, unless you turn that off. Each can work in its own copy, and you choose which changes to keep.
- **Chats**: talk to a secretary, staff, critics and personas that you set up yourself. Type or speak.
- **Calendar**: events, to-dos and notes, synced with iCloud, Naver, Yahoo, Fastmail, Nextcloud and other CalDAV calendars. Google and Outlook are read-only for now. To sync your own computers without a calendar account, choose a folder in OneDrive, iCloud Drive, Google Drive or Dropbox.
- **Desktop**: a widget with today's events, to-dos and notes, and a marble that rolls around the screen and opens a window when you click it.
- **Files**: send to other devices with LocalSend or Tailscale.

English, 한국어, 日本語, 简体中文, Español, Français, Deutsch, Português.

## Data

Chats, settings and keys stay on your computer, in `%APPDATA%\Taveuni` or `~/Library/Application Support/Taveuni`. What you write to an AI, the files it reads and the computer details you ask it about go to the provider you connected.

## Contact

[Issues](https://github.com/antimeridian-co/Taveuni/issues)

## License

[MIT](LICENSE). Copyright Antimeridian. The Taveuni name and character images may only be used with this app.
