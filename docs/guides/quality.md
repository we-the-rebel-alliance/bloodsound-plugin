# Repair and measure audio

`inspect` measures one WAV and returns `report.passed`, `failed_checks`, duration, integrated LUFS, true peak in dBTP, clicks and other metrics. Defaults are -18 LUFS with 1 LU tolerance and -1.5 dBTP. Set `seamTolerance: 0.01` for a loop test including wrap clicks. Check `loopChecked` before interpreting `seam_ok`. Silence can be a valid file that fails a loudness check.

`plan_sheet` makes a 1440 × 900 PNG for visual review. Use `sheet` to save it. A measurement is a screening aid. Listen to the result before delivery.

## Compare a voice repair

1. Inspect a 48 kHz speech WAV. Use `plan_clean` with `preset: "narrator"` and a new filename. The other profiles are `institute`, `institute_soft`, `warm_narrator`, `singing_clean`, `room_rescue`, `percussive` and `deep_natural`.
2. Optionally select 50 or 60 Hz mains hum removal or enable `declip`, `decrackle`, `dewind` or `deharsh`. Compare `before` with `qa`. Repair produces mono even for a stereo input. The engine duplicates mono to stereo for measurement.
3. Supply the `planId` to `clean`, then ask `compare` for the original as `reference` and the repair as `candidate`. Deltas are candidate minus reference. A level change alone cannot establish that the speech sounds better.

The plugin refuses renders with reported clipping or a measured peak over 0 dBTP. Other check failures remain visible in the preview and receipt. Short effects often miss a programme loudness target.
