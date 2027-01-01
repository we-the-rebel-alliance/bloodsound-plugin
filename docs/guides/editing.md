# Design a sound and mix it

## Choose an effect or instrument

`catalog` accepts `kind: "sfx"` or `kind: "instruments"` and an optional `query`. Presets expose `category`, `default_dur_s` and `loopable`. Use `plan_sfx` with the exact ID, a fresh output and a seed. A preset can cap time or ignore a parameter. Trust the preview’s `qa.frames`. Only loopable effects take `loop: true`.

Use `plan_render` for a single instrument. `durationMs` includes the release tail. Each of up to 128 events takes a MIDI key from 0 to 127, integer `atMs`, integer `durationMs` and optional velocity from 0.01 to 1. The default velocity is 0.8. Overlapping repeated keys are refused. Try the instrument’s suggested `probeMidi` with one isolated note first. Some instruments have a limited natural range. Use original or supplied notes.

## Place clips precisely

At 48 kHz, one sample frame contains one sample per channel. Convert a video frame to a sample offset with `round(frame * 48000 * fpsDenominator / fpsNumerator)`. For 24 fps, frame 96 starts at sample frame 192000. Round each absolute position independently, especially for fractional frame rates.

This input to `plan_mix` places a switch at frame 96 of an eight-second film:

```json
{
  "frames": 384000,
  "clips": [
    { "file": "switch.wav", "at": 192000, "gainDb": -3, "fadeOut": 120 }
  ],
  "output": "film.wav"
}
```

`start` and `length` trim the source. Omit `length` for the whole remainder. The clip must fit. Fades are linear, in sample frames. The sum of both fades cannot exceed the clip length. Balance ranges from -1 (left) to 1 (right), attenuating the opposite channel. The centre preserves both channels. The optional `targetLufs` engages upstream mastering with a nominal -2 dBTP ceiling. Check the measured loudness and peak. Without a target, the mix retains unity master gain.

Review the actual settings and QA, then supply the `planId` to `mix`. Deliver the WAV beside the picture. Bloodshot handles video cuts and can independently screen the WAV. Combining video and audio into one container is a separate step.
