# 360° AUDIO — Simple Windows app prototype

This is the simplified successor to the earlier Python proof-of-concept.

## User experience
- One main on/off button.
- Two choices only: Cinema and Studio.
- No Python, virtual-cable download, EQ panel, or manual audio-device setup is intended for the packaged user app.
- The Windows package bundles the Electron runtime, so end users do not install Node.js.

## Audio path
The app uses Electron's Windows system-loopback capture through `setDisplayMediaRequestHandler()` with `audio: 'loopbackWithMute'`, then applies Web Audio HRTF panning and light room ambience. Windows loopback support is documented by Electron and is Windows-only. The screen video track is stopped immediately; it is requested only because the Electron display-media API selects a desktop source.

## Important prototype qualification
This source project has not yet been built or tested on a Windows machine in this environment. It is not a signed or released installer. System-loopback capture and pass-through must be validated on Windows 10 and 11, especially that the app's processed output does not get re-captured. If that behavior proves unstable on a Windows build, the correct production route is a signed Windows audio APO/driver or a bundled virtual audio driver, not telling users to install Python or a separate cable app.

The spatial effect is a first-pass stereo-to-binaural HRTF scene using virtual front and rear sources. It cannot recover separate studio stems or true object-based spatial tracks from an ordinary stereo mix.

## Build
The GitHub Actions workflow builds the Windows installer and portable executable on a Windows runner. It uses the current stable Electron 45.7 line (released 9 December 2026). A developer can also build locally on Windows with Node.js 22 or newer:

```powershell
npm install
npm run dist:win
```

End users of the resulting installer or portable executable do not need Node.js or Python.
