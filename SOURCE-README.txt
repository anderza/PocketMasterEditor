Pocket Master Editor 1.0.2 · Windows x64 · Sonicake Pocket Master (QME-10)

The interface and Windows launcher are adapted from GP-50 Editor. This distribution is licensed under GPL-3.0. The independent SonicStudio and SonicMaster components remain under their original MIT terms. Their license notices are in app/web/vendor.

SonicStudio, Sonicake Pedaliera Community & Contributors
https://github.com/andreaalcaini/sonicake-preset-manager
USB/BLE transport, helpers and preset file structure.

SonicMaster, Andrii Klaptsov
https://github.com/Skyggedans/SonicMaster
Effect and command tables, Pocket Master model capabilities, NAM DSP, CLO encoding, and the reference DI used by the converter.

Windows build
1. Run dart compile js -O2 --no-source-maps nam-dsp/worker.dart -o app/web/nam-worker.js
2. From app, run rsrc -arch amd64 -ico web/app-icon.ico -o windows_amd64.syso
3. From app, run GO111MODULE=off GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -H windowsgui" -o "../Pocket Master Editor 1.0.2.exe" .
4. From the project root, zip SOURCE-README.txt, app, nam-dsp and setup.nsi into Pocket-Master-Editor-Source.zip, then run makensis setup.nsi.
