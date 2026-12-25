# Reference

## Keys

On a Mac, use ⌘ in place of Ctrl, and option in place of Alt.

| Key | What it does |
|---|---|
| Space | Play and pause (when you are not writing) |
| Alt + Enter | Play and pause (while you are writing, too) |
| Ctrl + Enter | Play from the line the cursor is in |
| Alt + 1 to 4 | Listen to a take of the line the cursor is in. The take in use does not change |
| I / O | Set the start (IN) / end (OUT) of the playback range to the current position |
| P | Pin or unpin the clips selected on the timeline |
| Delete | Delete the selected lines or clips |
| Ctrl + Z / Ctrl + Y | Undo / redo |
| Ctrl + mouse wheel | Zoom the timeline in and out |

## Takes

Each line is read four times (takes). You can change the number in Settings, from 1 to 8.

- Rest the pointer on a number to hear that take. Click it to use it
- The button at the right end of a line keeps the take in use and regenerates the others
- When you change the speaking speed or the persona's voice, the take you were using stays as "old". Click it to go back to that voice
- Choose "Manual" from the arrow beside "Auto" at the top, and no voice is made until you click "Generate"

A voice made under the same conditions is not made again. If you change something and then change it back, the voices made before are used.

## Using an AI agent

While 321CUE is open, an agent can connect over MCP (Streamable HTTP) at `http://127.0.0.1:3210/mcp`. Add this URL to the agent's MCP settings.

An agent can read and write the script, make the voices, change the pauses, export, create personas and so on. It gets the list of tools, with what each one does, when it connects.

- You can keep editing the same script while the agent writes. If you both change the same line, yours is kept
- Undo also works on what the agent changed
- An agent cannot hear the voices. Listen to the takes and the personas' voices yourself, and choose them

## Where files are kept

| What | Windows | Mac and Linux |
|---|---|---|
| Scripts and the voices of their lines | `C:\Users\<name>\321CUE` | `~/321CUE` |
| Personas, settings and the speech engine | `%LOCALAPPDATA%\321cue` | `~/.local/share/321cue` |
| The models that make the voices | `%LOCALAPPDATA%\speech.cpp` | On a Mac, `~/Library/Caches/speech.cpp`; on Linux, `~/.cache/speech.cpp` |

You can change the folders for scripts and personas in Settings.

Beside a script `Episode 1.txt`, 321CUE makes:

| Name | What is in it |
|---|---|
| `Episode 1.json` | The takes in use, pauses, volume and speaking speed |
| `Episode 1.takes/` | The takes |
| `Episode 1.media/` | Audio and video put on the timeline |
| `Episode 1.export/` | What you exported, unless you chose another location |

To uninstall 321CUE, delete the app and the last two folders in the first table. Your scripts and the voices of their lines stay. On Windows, the app is `%LOCALAPPDATA%\Programs\321CUE` and 321CUE in the Start menu.

## Models

You choose a model when you make a persona's voice. A voice and its model go together, so the model changes only when you switch to a voice made with another model.

| Model | |
|---|---|
| `irodori-tts-v5` | The default. Makes a voice in 10 steps. You can change the number under "Adjust" |
| `irodori-tts-v5-pdd4` | Makes a voice in 4 steps, faster than the default model |
| `irodori-tts-v5-pdd2` | Makes a voice in 2 steps |
| `irodori-tts-v5-mf` | Makes a voice in a few steps. It cannot make a voice from a description, so use a recording |

All four models are under the MIT License, and you can use the voices you make commercially. Follow the [terms](https://huggingface.co/Aratako/Irodori-TTS-v5-Small) set by the author of the model, such as not imitating a person's voice without their consent. The voices of Nina and Ichi that come with 321CUE were also made with these models, from a description, and the same terms apply.

Without a GPU, the CPU is used. Measured on a Ryzen 7 9700X with the CPU only, one take of a 4.4-second line took 9.5 seconds with `irodori-tts-v5` and 7.2 seconds with `irodori-tts-v5-pdd4`. If it is slow, lower the number of takes in Settings, or use `irodori-tts-v5-pdd4`.

## Start options

These are for starting 321CUE from a terminal. No window opens then, so open `http://127.0.0.1:3210/` in a browser.

```bash
321cue [options] [script.txt]
```

| Option | Default | Meaning |
|---|---|---|
| `--root` | The one chosen in Settings, or else the script's folder | The folder of scripts shown on the left |
| `--personas` | The one chosen in Settings, or else `personas` in the `321cue` folder under "Where files are kept" | The folder of personas |
| `--port` | `3210` | The port |
| `--takes` | `4` | Takes made for each line. If you changed the number in Settings, that number is used |
| `--workers` | `4` | How many voices to make at once |
| `--backend` | The one chosen in Settings | `speech` uses only the built-in engine. `irodori` uses an external server as well. `mock` is for trying the app with no GPU and no downloads: a tone sounds in place of a voice |
| `--irodori-url` | The one written in Settings | The URL of the external server |
| `--no-embed` | | Does not use the model that finds acting words (about 500 MB). Only the words in the list can be used |

## External server

To use a model the built-in engine does not have, connect an [Irodori-TTS-Server](https://github.com/Aratako/Irodori-TTS-Server). Write its URL under "External server" in Settings and click "Connect". You can then choose the server's model when you make a persona's voice.

The server holds only the model it was started with. To use different models for different personas, write the command that starts the server in `settings.json` (in the folder for settings under "Where files are kept"). 321CUE then restarts the server with the model it needs. This is an example for Linux:

```json
{
  "irodori_server": {
    "models": ["Aratako/Irodori-TTS-v5-Small", "dena-ai/Irodori-TTS-v5-Small-PDD-4step"],
    "start": "IRODORI_HF_CHECKPOINT={checkpoint} IRODORI_PRELOAD=true uv run --directory ~/Irodori-TTS-Server --no-sync python /path/to/321CUE/tools/irodori_server.py --host 127.0.0.1 --port 8088",
    "stop": "fuser -k -TERM 8088/tcp"
  }
}
```

- `models`: the models to use, by their names on Hugging Face. The first one is the default
- `start`: the command that starts the server. `{checkpoint}` is replaced by the name of the model. 321CUE waits until the server answers, with no time limit while the command is running
- `stop`: the command that stops it. Without this, 321CUE can stop only a server it started itself

If the server does not start, the reason is shown on the lines that use that model. What the command prints is kept in `irodori-server.log`, in the same folder as `settings.json`.

DeNA's distilled models (with `PDD` in the name) do not run on Irodori-TTS-Server alone. Start them with [`tools/irodori_server.py`](../tools/irodori_server.py) in this repository, as in the example. The same command starts the other models too.
