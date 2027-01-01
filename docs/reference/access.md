# Access and limits

`all` follows host permissions without forcing an extra prompt. `ask-changes` requests approval for each save. `read-only` denies saves. Previews are reads and still use CPU and temporary disk. Explicit denials apply. Check `status.unguardedAgents` after changing rules.

- Use visible relative paths in existing workspace folders, without links, hidden segments or parent traversal. New files require hard-link support.
- Inputs: mono or stereo, 16 or 24 bit integer PCM RIFF/WAVE, 44100 or 48000 Hz, 64 sample frames to 60 seconds. Use one format chunk and one audio chunk. Maximum 20 MiB per media file and 64 MiB total distinct input.
- Effects: requested duration from 0.1 to 30 seconds. The actual length depends on the preset. Instrument parts: 100 to 30000 ms and up to 128 notes. Speech repair: 48 kHz and up to 30 seconds.
- Mix: 4800 to 2880000 stereo frames, up to 24 clips at 48 kHz and at most four minutes of complete source durations counting repeated clips. Gains span -90 to +12 dB. Optional target from -36 to -12 LUFS.
- WAV output: 24 bit PCM at 48 kHz, stereo except for mono speech repair. Inspection sheets are PNG.
- Each native call has a two-minute default limit and a 2 MiB combined diagnostic and report budget. A single preview can use multiple calls. Use a smaller file if a limit is reached.
