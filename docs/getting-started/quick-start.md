# Quick start

After [installation](installation.md), open a writable folder and ask:

> Find the tactile switch effects. Make toggle_on with seed 42, preview its peak and duration, and save it as switch.wav. Put it half a second into a two-second mix and make a PNG report.

The first request looks up `toggle_on` and renders a temporary WAV. The preview includes its actual sample count, levels and SHA-256. A commit supplies the returned `planId` alone. Each following output has its own preview. The default `all` mode follows your rules and does not add a confirmation prompt.

The first effect can be shorter than a loudness measurement window. Judge programme loudness on the mix. [Learn the timing units](../guides/editing.md).
