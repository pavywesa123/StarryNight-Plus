# ✦ StarryNight Plus

**A living night sky for Spotify.** Realistic shooting stars, a soft aurora, a sky that takes on the colours of the album you're playing, stars that pulse to the beat, and a spinning vinyl that coasts to a stop when you pause.

Built on the classic StarryNight theme for [Spicetify](https://spicetify.app), repaired for modern Spotify and rebuilt from the ground up.

![StarryNight Plus](base.png)

<!-- SCREENSHOTS: upload your pictures into a "screenshots" folder with these names, then delete this line and the matching end line below.
## Screenshots

| Aurora + center play bar | Classic layout |
|---|---|
| ![Aurora](screenshots/aurora.png) | ![Classic layout](screenshots/classic.png) |

| Fullscreen sky mode | Settings panel |
|---|---|
| ![Fullscreen sky](screenshots/fullscreen.png) | ![Settings](screenshots/settings.png) |
END SCREENSHOTS -->

---

## Features

### The sky
- **Realistic shooting stars**: they arrive at random times, fan out from one point like a real meteor shower, then brighten, flare and burn out, leaving a fading glowing trail. Every so often a **fireball** streaks across, tinted green or orange, and breaks apart at the end.
- **Aurora**: soft northern-light curtains sway across the top of the sky, with a bright lower edge and rays fading upward.
- **Album-colour sky**: the sky, the aurora and the vinyl glow slowly shift to match the album you're playing.
- **Stars react to the music**: the stars pulse on every beat, a glow rises from the bottom on each bar, and loud parts bring more shooting stars.
- **A real starfield**: hundreds of stars in natural colours, a faint Milky Way, and a few bright twinkling stars with little light spikes.

### The player
- **Three layouts**:
  - **Vinyl + center bar** (default): a spinning vinyl at the top right plus a play bar in the middle.
  - **Classic bar**: Spotify's normal bottom bar in frosted glass, with a mini spinning vinyl.
  - **Vinyl only**: the original StarryNight layout.
- **Center play bar**: shuffle, previous, play, next, repeat, seek, like and volume. It hides itself when you're not using it, and expands with the cover and song name when you close the side panel.
- **Turntable feel**: the vinyl slowly coasts to a stop when you pause and spins back up when you play.
- **Fullscreen sky mode**: click the ✦ button in the top bar for a big spinning vinyl floating in the stars. Click the vinyl to play or pause, and press **Esc** to exit.

### Easy to tune
- **Settings panel**: every option in one window, with sliders for beat strength, beat timing and album-colour strength.
- **Light on your PC**: the heavy work is done once and the animation runs on your graphics card. Everything pauses when Spotify is minimized.
- **Low-lag mode**: one switch turns off all the animation if your PC struggles.

---

## Install

### From the Marketplace (easiest)
1. Open **Marketplace → Themes** in Spotify.
2. Search for **StarryNight Plus** and click **Install**.

### Manually
1. Download this repo and put its files in a folder called `StarryNight-Plus` inside your Spicetify Themes folder:
   - **Windows:** `%appdata%\spicetify\Themes\StarryNight-Plus`
   - **macOS / Linux:** `~/.config/spicetify/Themes/StarryNight-Plus`
2. Run:
   ```
   spicetify config current_theme StarryNight-Plus color_scheme Base inject_theme_js 1
   spicetify apply
   ```

**Colour schemes:** `Base`, `Cotton-candy`, `Forest`, `Galaxy`, `Orange`, `Sky`, `Sunrise`. To switch, run `spicetify config color_scheme Galaxy`, then `spicetify apply`.

---

## Settings

Click your **profile picture** (top right of Spotify), then **StarryNight settings**.

| Section | Options |
|---|---|
| **Layout** | Player style · Auto-hide center bar · Glass blur |
| **Sky** | Shooting stars (Off / Calm / Normal / Shower) · Aurora · Milky Way glow · Sky follows album colours · Album colour strength |
| **Music** | Stars react to the beat · Beat effect strength · Beat timing |
| **Performance** | Low-lag mode |

The bottom of the panel has buttons for **Fullscreen sky**, **Test a shooting star** and **Reset to defaults**. Changes apply instantly and are saved.

---

## Tips & troubleshooting

- **Stars flash before or after the beat?** Move the **Beat timing** slider. Bluetooth headphones usually need about **+150 to +250 ms**.
- **Laggy?** Turn off **Glass blur** first, then **Aurora**. If it's still slow, turn on **Low-lag mode**.
- **Sky looks foggy on some albums?** Lower **Album colour strength**, or turn off **Milky Way glow**.
- **Theme not loading properly?** Press **Ctrl + Shift + I** (run `spicetify enable-devtools` first if that doesn't open anything), open the **Console** tab and run `StarryNight.debug()`. Include what it prints when you report a problem.
- **Spotify updated and things look broken?** Run `spicetify backup apply`.

**Console extras:** `StarryNight.meteor(true)` launches a fireball. `StarryNight.zen()` toggles fullscreen sky mode.

---

## Credits

- **StarryNight Plus**: [pavywesa123](https://github.com/pavywesa123)
- **Repair**: carlitos999yt
- **Original StarryNight**: Brandon Chen & Julissa Laignelet ([spicetify-themes](https://github.com/spicetify/spicetify-themes))
- **Original shooting star idea**: Delroy Prithvi (Pure CSS Shooting Star)
