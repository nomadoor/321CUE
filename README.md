# 321CUE

[![English](https://img.shields.io/badge/lang-English-blue)](README.md) [![日本語](https://img.shields.io/badge/lang-%E6%97%A5%E6%9C%AC%E8%AA%9E-red)](README.ja.md)

[<img src="docs/images/site-en.png" alt="321CUE, a script editor that turns Japanese lines into voices as you write. Each row has a speaker, acting, the line and four takes, and the voices are lined up on the timeline below">](https://nomadoor.github.io/321CUE/en/)

321CUE is a UI for making Japanese audio dramas and narration with a text-to-speech model. Write the lines and the acting like stage directions, and hear them right away. Write, listen, fix. Fast and effortless.

Try it and hear the voices on [the website](https://nomadoor.github.io/321CUE/en/), no install needed.

- Every line you write gets four takes. Compare them and pick the one you like
- Give a whole line, or just part of it, acting like "furious, shouting" or "whisper". You can also add fillers such as laughs and sighs
- To create a character's voice (a persona), just describe the voice you want. You can also create one from a recording (voice cloning)
- Voices are made on your own computer by the built-in [speech.cpp](https://github.com/nyosegawa/speech.cpp). The only model currently supported is [Irodori-TTS](https://github.com/Aratako/Irodori-TTS), which speaks only Japanese
- Get the pauses right on the timeline, then export audio (WAV), subtitles (SRT) and a timeline for video editors (FCPXML, OTIO)
- Scripts are just text files. 321CUE also supports MCP, so it works as a UI for working together with AI, too

The app's UI is available in English and Japanese.

## Installation

### Windows

1. Download [321CUE-windows.zip](https://github.com/nomadoor/321CUE/releases/latest/download/321CUE-windows.zip), right-click it and choose "Extract All"
2. Double-click `install.cmd` inside it
3. If "Windows protected your PC" appears, click "More info", then "Run anyway"

### Mac (M1 or later, macOS 15 or later)

1. Download and unzip [321CUE-mac.zip](https://github.com/nomadoor/321CUE/releases/latest/download/321CUE-mac.zip), and put `321CUE.app` in Applications
2. Double-click it. If a warning says it can't be opened, close the warning
3. In System Settings, under Privacy & Security, click "Open Anyway" for 321CUE

The warnings appear because the app isn't signed by its developer.

321CUE automatically downloads about 500 MB the first time you open it and about 1.7 GB the first time you make a voice. It runs without a GPU, but making voices takes longer.

## More

- [Writing a script](docs/script.md)
- [Reference](docs/reference.md): keys, connecting an AI agent, where files are kept, models and start options
- [Development](docs/development.md): running and building from source

## License

[MIT](LICENSE)
