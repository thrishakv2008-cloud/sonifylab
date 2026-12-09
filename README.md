# SonifyLab

**Accessible STEM graph sonification tool turning equations, CSV datasets, and science curves into spatial audio, spoken stories, and offline study packets.**

Built for the **Silicon Valley Buildathon**, SonifyLab empowers blind, low-vision, and multimodal students to independently explore, hear, and understand STEM graphs without relying solely on visual charts.

---

## Live Links

* **Live Web App:** https://sonifylab.vercel.app/
* **GitHub Repository:** https://github.com/thrishakv2008-cloud/sonifylab

---

## Key Features

* **Spatial Audio Sonification (Web Audio API):** Maps X-axis progression to smooth left-to-right stereo panning, Y-axis values to musical pitch, zero crossings to distinct audio chimes, and negative regions to a warm low undertone.
* **Multi-Subject STEM Library:** Curated interactive examples across **Physics**, **Chemistry**, **Biology**, **Economics**, **Computer Science**, and **Mathematics**—plus local saving for custom student graphs.
* **Custom Equation & CSV Table Explorer:**
  * Plot mathematical expressions (supporting implicit multiplication such as `2x + 1` and clean asymptote handling for functions like `cot(x)`).
  * Paste or edit datasets in a 2-column **CSV Table** and switch live between **Line Graph**, **Bar Chart**, and **Dots + Trend Line** styles.
* **5th-Grader-Friendly Spoken Explanations:** Translates every graph's axes, shape story, and Key Spots into clear, everyday English—read aloud on demand via **Explain Out Loud** with selectable narration voices (`Warm`, `Bright`, `Calm`) and a **Tones Only (Screen-Reader Safe)** mode.
* **Offline Study Packet Export (PDF & WAV):** Generates a downloadable `.pdf` study guide containing the rendered graph snapshot, axis breakdown, narrative story, and Key Spot coordinates—alongside `.wav` audio export for offline listening.
* **Full Keyboard & Screen-Reader Accessibility:** Includes a semantic **View as Table** data view, **Full Screen [F]** graph isolation, Light/Dark themes, and zero-conflict keyboard navigation.

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause audio sweep |
| `←` / `→` | Step backward / forward along data points |
| `↑` / `↓` | Switch active curve (on multi-line graphs) |
| `M` | Mute / Unmute sound |
| `F` | Toggle Full Screen graph view |
| `+` / `-` | Zoom in / out |
| `0` | Reset zoom |

---

## Tech Stack

* **Frontend:** React, TypeScript, Vite, Tailwind CSS
* **Audio & Speech:** Web Audio API (custom stereo synthesizer & WAV encoder), Web Speech API (`speechSynthesis`)
* **Visualization & Export:** HTML5 Canvas, Client-side PDF Study Packet Generator
* **Deployment:** Vercel

---

## Run Locally

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/thrishakv2008-cloud/sonifylab.git](https://github.com/thrishakv2008-cloud/sonifylab.git)
   cd sonifylab
