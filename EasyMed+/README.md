# Easy Med+

An offline-first Kannada/English health-information PWA by **MetaMindds**, built for the hackathon challenge **Accessible Healthcare for Underserved Communities**. It uses plain HTML, CSS, JavaScript, and JSON with no build step, framework, or CDN. Saved preferences, one family contact, SMS demo chat, and reminders stay on this phone.

## Run locally

**Windows:** double-click `tools\serve.bat`, or run this from PowerShell in the project folder:

```powershell
.\tools\serve.bat
```

**macOS/Linux:** run:

```sh
sh tools/serve.sh
```

Both scripts start the Python web server on port 8000. Then open `http://localhost:8000` in your browser. Alternatively, install the recommended **Live Server** extension in VS Code (the workspace recommendation is in `.vscode/extensions.json`) and choose **Go Live**. The project configures its port as 8000.

Do not open `index.html` directly as a `file://` URL. Browsers block the JSON, service worker, and audio features in that mode.

If you prefer to start the server directly, run this from the project folder:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000`. The app code/content is under 1 MB, excluding generated MP3 audio.

## Install and test offline

1. Host the folder on HTTPS (or use localhost while developing) and open it once while online.
2. In Chrome on Android, use **Install app** / **Add to Home screen**.
3. In Chrome DevTools, check **Application → Service Workers** and **Cache Storage → easy-med-plus-v6**.
4. Turn on DevTools **Network → Offline** and reload. Test health guides, symptom check, facilities, SOS, reminders, SMS demo, and settings. Generated audio is cached the first time it plays online, or download the selected language from **Settings → Offline audio** before going offline.

The app's first ever visit needs the server to deliver the bundled files and register the service worker.

## Generating Kannada audio

MP3s are not included by default. Run these commands in a terminal with internet access:

```sh
pip install edge-tts
python tools/generate_audio.py --lang kn
```

The script uses `kn-IN-SapnaNeural` and `en-IN-NeerjaNeural`, reads the language packs and symptom rules, and limits itself to six concurrent requests. To generate English too, run `python tools/generate_audio.py --lang en` (or omit `--lang` for both languages). It writes `audio/manifest.json` and reports any failed files in `tools/audio_failed.txt`.

The script is resumable: stop it at any time and run the same command again. Existing MP3s larger than 1 KB are skipped. Use `--only guides`, `--only symptoms`, or `--only sos` to select a group, and `--limit N` to cap the number of files for a test run. Longer guides are split into ordered parts and played consecutively. Generated audio files and the manifest must be committed or copied along with the app for users to receive them offline. If files are missing, Easy Med+ tries browser speech; if the phone has no matching voice, it shows a message and keeps the text readable. The shared player supports pause/resume, stop, replay, seeking, and speed control.

## Update language or health guidance

Edit `data/en.json` and `data/kn.json` together. Keep the same keys and structure. Symptom question order, icons, and flag severity are in `data/symptoms.json`; any red flag produces RED, else any amber flag produces AMBER, else GREEN. The final fever check asks whether a person can eat/drink normally; a NO answer raises the fever outcome to AMBER.

Run the local validation script after changing content:

```powershell
node tools/check_translations.js
```

All medical content—including the existing guides and the new symptom advice—is **general prototype guidance and must be reviewed by a qualified health professional before real-world use**. Do not treat it as diagnosis or individual medical advice.

## Fill in facility records

`data/facilities_template.csv` has editable rows for a district hospital and District Health Office in each of Karnataka's 31 districts. It has no invented phone numbers. Open it in a spreadsheet, and replace/add records only using an official source. Fill the phone only after checking it, then add the source URL or official directory name and `last_verified` date (`YYYY-MM-DD`). Valid phones are 10-digit Indian mobile numbers, landlines with STD code, or 3–4 digit helplines. Leave unknown numbers blank.

After saving the CSV, run:

```powershell
node tools/csv_to_facilities_json.js
node tools/check_translations.js
```

The converter validates columns, district/type, phone, and verification date, then updates `data/facilities.json` while preserving the district list and statewide helplines. Entries lacking a verification date remain marked as sample. The current facility names are templates, **not verified listings**; district-level PHC/pharmacy entries still need official data.

## Real vs. simulated

**Real in the prototype:** offline PWA shell and bundled data; bilingual interface and guides; device speech when a matching voice exists; optional prerecorded audio once generated and cached; deterministic symptom questions/outcomes; local reminders and family contact; emergency `tel:` links for 108, 112, and 104; facility call/map links only when data is supplied and valid.

**Simulated or incomplete:** the SMS feature is a local chat simulator and sends no text messages; `5xxxx` is a demo placeholder, not a real service number; district hospital and health-office names are unverified templates; facility phone numbers are intentionally blank and no PHC/pharmacy directory is supplied; maps need internet; vaccine dates are reminder prompts and must be checked against the child's immunisation card and health worker.

No login, tracking, ads, or backend are used. Standard telephone or SMS charges may apply when a user places a real call or sends a real SMS outside the demo.
