# 321CUE

[![English](https://img.shields.io/badge/lang-English-blue)](README.md) [![日本語](https://img.shields.io/badge/lang-%E6%97%A5%E6%9C%AC%E8%AA%9E-red)](README.ja.md)

[<img src="docs/images/site-en.png" alt="321CUE, a script editor that turns Japanese lines into voices as you write. Each row has a speaker, acting, the line and four takes, and the voices are lined up on the timeline below">](https://nomadoor.github.io/321CUE/en/)

321CUE is text-to-speech software for making audio dramas and narration in Japanese. If you don't like how a line is said, change its words or its acting, and only that line is read again, right away.

You can try it and hear the voices on [the website](https://nomadoor.github.io/321CUE/en/), without installing anything.

- Each line you write is read in four takes. Listen to them and choose the one you like
- Add acting such as "furious, shouting" or "whisper" to a whole line or to part of it. You can also put in a laugh or a sigh
- Make a character's voice from a description in words or from a recording
- The voices are made on your own computer by the built-in [speech.cpp](https://github.com/nyosegawa/speech.cpp). The model supported for now is [Irodori-TTS](https://github.com/Aratako/Irodori-TTS), which speaks Japanese only
- Set the pauses on the timeline, then export audio (WAV), subtitles (SRT) and a timeline for video editors (FCPXML, OTIO)
- A script is just a text file, and 321CUE supports MCP, so you can also write it together with an AI agent

The app itself can be shown in English or Japanese.

## Installation

### Windows

1. Download [321CUE-windows.zip](https://github.com/nomadoor/321CUE/releases/latest/download/321CUE-windows.zip), right-click it and choose "Extract All"
2. Double-click `install.cmd` inside it
3. If "Windows protected your PC" appears, click "More info", then "Run anyway"

### Mac (M1 or later, macOS 15 or later)

1. Download and unzip [321CUE-mac.zip](https://github.com/nomadoor/321CUE/releases/latest/download/321CUE-mac.zip), and put `321CUE.app` in Applications
2. Double-click it, and if a warning says it can't be opened, close the warning
3. In System Settings, under Privacy & Security, click "Open Anyway" for 321CUE

The warnings appear because the app has no developer signature.

321CUE downloads about 500 MB when you first open it, and about 1.7 GB when you first make a voice. It works without a GPU, but voices take longer to make.

## More

- [Writing a script](docs/script.md)
- [Reference](docs/reference.md): keys, connecting an AI agent, where files are kept, models and start options
- [Development](docs/development.md): running and building from source

## License

[MIT](LICENSE)
