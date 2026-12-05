# Protocol '91 (Chapter 1)

A free, open-source 3D first-person survival and puzzle game built with Three.js, Vite, and Blender. Runs directly in your desktop browser with no engine exports or downloads required.

**Play online:** https://protocol91.davjzk.com

> **Note:** Desktop browsers only (Mac / Windows / Linux). Mouse and keyboard are required.

---

## About the Game

You wake up inside an underground shelter and have to work your way into the deeper sectors of the facility. Along the way you explore the bunker, read notes, hack retro terminals, solve physics and laser puzzles with a gravity gun, and deal with security drones.

Chapter 1 is playable from start to finish. It is still an (very) early alpha, so expect a few rough edges, and feel free to open an issue if you run into bugs or performance problems.

### Features
- 3D underground bunker and lab environments modeled in Blender
- GX-91 Gravity Gun for physics puzzles (cargo crates, pressure plates, laser beams, optical prisms)
- Interactive IBTE computer terminals and touch-terminal hacking
- PX-91 pistol and combat encounters with security drones
- Inventory, radial menu, notes, and checkpoint saving
- Configurable graphics settings (PBR materials, GTAO, bloom, volumetric light, fog, quality presets)
- English and German language support

---

## Running Locally (Windows / macOS / Linux)

All you need is [Node.js](https://nodejs.org/) (v18 or newer recommended).

1. Clone the repository:
   ```bash
   git clone https://github.com/davidjendreizak/Protocol-91.git
   cd Protocol-91/game
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the local dev server:
   ```bash
   npm run dev
   ```

4. Open your browser (Chrome, Firefox, Edge, or Safari) and go to:
   ```
   http://localhost:5173
   ```

### Building for Production
To create a static production build:
```bash
npm run build
```
The built files will be output to `game/dist/`. You can test the production build locally with:
```bash
npm run preview
```

---

## Controls

| Key | Action |
| :--- | :--- |
| `W A S D` | Move |
| `Space` | Jump |
| `C` / `Ctrl` | Crouch |
| `E` | Pick up / Interact / Drop object |
| `F` | Put item into inventory |
| `1` | Switch / Holster weapon (PX-91 Pistol / GX-91 Grav Gun) |
| `Left Click` | Fire / Grav-Lift / Throw held object |
| `Right Click` | Aim / Grav-Push / Rotate held object |
| `R` | Reload / Rotate held object |
| `Mouse Wheel` | Adjust distance of held object |
| `Tab` | Open radial menu |
| `I` | Open inventory |
| `Esc` | Pause menu / Leave terminal |

---

## Tech Stack
- **Rendering:** [Three.js](https://threejs.org/)
- **Bundler / Dev Server:** [Vite](https://vite.dev/)
- **3D Assets & Level Design:** Blender
- **Language:** Vanilla JavaScript, HTML, CSS

---

## Feedback & Contributing

Since this is a solo open-source alpha project, feedback, bug reports, and pull requests are always welcome. Feel free to open an issue on [GitHub](https://github.com/davidjendreizak/Protocol-91/issues) if something breaks or if you have ideas for improvements.

---

## Credits

Created by [David Jendreizak](https://github.com/davidjendreizak).  
Additional sound effects from Freesound (see in-game credits for full attribution).

## License

See the [LICENSE](LICENSE) file for details.

---

*Note: This project was developed with the assistance of AI.*
