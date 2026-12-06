# Kiju Web Photo Booth (Offline USB Edition)

100% offline-capable, watermark-free browser photo booth built for live events.

## Quick Start (Windows)
1. Install **Node.js LTS** (one-time).
2. Plug in the Android phone (USB Debugging ON) with your USB data cable.
3. Double-click **`run_booth.bat`**.
   - Installs `express` and `ws` on first run.
   - Runs `adb reverse tcp:3000 tcp:3000` so the phone can open `http://localhost:3000/camera` with zero SSL warnings and zero Wi-Fi.
   - Opens the booth monitor at `http://localhost:3000/booth`.
4. **Testing without a phone?** Press **`C`** inside `/booth` to switch to your laptop's built-in webcam immediately.

## Keyboard Controls
- **`Space`**: Start 3-2-1 countdown & shoot session (or start new session from Review)
- **`3` / `4` / `5`**: Select photo count
- **`←` / `→`**: Cycle 8 live filters
- **`↑` / `↓`**: Cycle strip templates (plus any `.png` dropped into `public/overlays/`)
- **`M`**: Mirror toggle
- **`C`**: Switch camera source (Phone USB <-> PC Webcam)
- **`R` / `Esc`**: Reset for next guest

## Custom Event Frames
Drop any transparent `.png` overlay into `public/overlays/` and refresh `/booth`—it automatically appears in the template list. All finished PNG strips and animated GIFs auto-save silently to `./output/YYYY-MM-DD/`.
