# StarryNight / Repair New Version (improved)

A repaired + upgraded StarryNight theme for modern Spotify (Spicetify).

## What's new
- **Realistic shooting stars**: random timing (with the occasional little burst), meteors that fan out from a shared radiant like a real shower, brighten → flare → burn out, slow down slightly, leave a fading glowing train. Rare **fireballs** are brighter, tinted green/orange, and break apart at the end.
- **Center play bar**: a glass play bar centered at the bottom (shuffle, prev, play, next, repeat, seek). When you hide the Now Playing panel, it expands with the song, a like button and volume.
- **Layouts** (profile menu → *StarryNight layout*):
  - *Vinyl + center play bar* (default)
  - *Classic bottom play bar*: Spotify's normal bar, frosted glass, with a mini spinning vinyl
  - *Vinyl only (original)*
- **Sky options** (profile menu → *StarryNight sky*): shooting stars off / calm / normal / meteor shower, Milky Way glow on/off.
- **Better sky, less CPU**: the starfield is drawn once on a canvas (instead of ~400 animated divs repainting box-shadows), with star colour temperatures, a faint Milky Way, and a few twinkling stars with diffraction spikes. Meteors pause when Spotify is minimized. Respects "reduce motion".
- **Album-colour sky**: the bottom of the sky slowly fades toward the current album's colours (toggle in *StarryNight sky*).
- **Turntable feel**: the vinyl coasts to a stop when you pause and spins back up when you play.
- **Auto-hiding center bar**: fades away when you're not using it, comes back when your mouse goes near the bottom (toggle in *StarryNight layout*).
- **Stars react to music**: stars pulse on the beat; more shooting stars in loud parts (toggle in *StarryNight sky*).
- **Glass blur**: optional frosted blur behind the play bars (*StarryNight layout*).
- **Aurora**: slow northern lights across the top, coloured by the album (toggle in *StarryNight sky*).
- **Fullscreen sky mode**: sparkle button in the top bar (or *StarryNight layout* menu) shows a big spinning vinyl over the stars. Click the vinyl to play/pause, Esc to exit.
- **Settings panel**: profile menu → *StarryNight settings*: every option in one window, with sliders for beat and album-colour strength.
- **Low-lag mode**: turns off all animation if your PC struggles.
- **Vinyl**: softer layered glow plus a static light sheen and grooves over the spinning cover.

## Install (manual)
```
spicetify config current_theme StarryNight color_scheme Base inject_theme_js 1
spicetify apply
```
Copy this folder into your Spicetify `Themes` folder as `StarryNight` first.

> Note: `manifest.json` → `include` still points at carlitos999yt's hosted theme.js. If you install through Marketplace from your own repo, point it at your own copy or you'll get the old script.

Console helpers: `StarryNight.set('layout','classic')`, `StarryNight.meteor(true)` (fireball).

## Credits
- Original theme: Brandon Chen & Julissa Laignelet
- Shooting star idea: Delroy Prithvi (Pure CSS Shooting Star)
- Repair: carlitos999yt
