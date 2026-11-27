# Ys IV — English patcher

Apply the **English text translation**, with an optional **English dub**, to
your own PC Engine CD copy of *Ys IV: The Dawn of Ys*.

Runs offline on **Windows, macOS, and Linux**, using a current desktop browser.
All patch assets are included in a normal clone or GitHub ZIP download.
No Python, Wine, Node.js, FFmpeg, compiler, package install, Git LFS, or separate
patch downloads are needed to use the patcher. No game image or BIOS is included.

## Use

1. Download this repository using **Code → Download ZIP** and extract it, or clone it.
2. Open **`index.html`** in your browser. Optional interactive launchers:

   | System | Launcher |
   | --- | --- |
   | Linux | `sh start.sh` |
   | macOS | `sh start.sh`, or double-click `start.command` |
   | Windows | Double-click `start.cmd` |

3. Choose **English text** to keep Japanese voices, or **English text + English dub**.
4. Select your original **CUE and all 32 BIN files together** in the file picker.
5. Click **Create English disc**. After verification and patching, save the ZIP.
6. Extract the output ZIP and open **`Ys IV - English.cue`** in your PC Engine CD emulator.

Keep the output CUE and all 32 BINs together. The emulator needs its usual
Super CD-ROM BIOS setup. The patcher does not install an emulator or BIOS.

Your original files are only read. Patching never uploads them, and the patcher
makes no network requests. Allow a few minutes and approximately 1 GB of disk
space for the output ZIP, plus another 1 GB when extracting it. Use a desktop
browser with sufficient free RAM; generating a CD image is memory intensive.
The download contains all six English voice tracks, so the repository is large
(approximately 210 MiB before Git compression).

## Supported disc

**Ys IV - The Dawn of Ys (Japan) (Rev 3)**, as 32 individual BIN tracks and a CUE.
The patcher verifies every track's SHA-256 against the supported original dump,
as well as its CUE modes and indexes. Filenames may differ; track bytes must match.

Other revisions, already-patched discs, single-BIN images, CHDs, and ISO/WAV sets
are rejected. These restrictions are deliberate: this is the layout verified
against the supplied patches, and other layouts have not been tested.

## Credits

This utility applies the original creators' work. It does not claim authorship
of the translation, dub, or game.

- **English text translation:** NightWolve (Nick Livaditis), project lead,
  programming, hacking, and editing; Shimarisu (Rachel), translation;
  Deuce (Jeff), final translation and review; Neill Corlett, Dave Shadoff,
  Akimaru (Mika Peurala), D-boy (Derrick), Justus Johnston, mjmmx (Mike),
  and ViperD (Daniel Wester).
- **English dub:** Michael G. (**Burnt Lasagna**), director, voice direction,
  synchronization, and mixing; NightWolve, programming and technical support;
  Shimarisu and Deuce, translation; the entire cast and supporting contributors.
- **Cross-platform patching utility:** maintained by
  [thedynamicpupil](https://github.com/thedynamicpupil).

See [CREDITS.md](CREDITS.md) for the cast, roles, and supporting credits.
The [original translation README](docs/original/translation-readme.txt) and
[original dub README](docs/original/dub/readme.html), including the illustrated
cast credits, are preserved unchanged. The translated speech transcript is
included as [YsIVSpeech.txt](docs/original/YsIVSpeech.txt).

Original project: [Ys Utopia — Ys IV](https://www.ysutopia.net/projects/ys4/).
Ys and the original game belong to their respective rights holders, including
Nihon Falcom and Hudson Soft.

## What it does

The patcher extracts Track 02's 67,420,160-byte MODE1 payload after the CUE's
224-sector pregap and applies the original `YsIV-ISO.ppf` v0.95 text patch.
For the dub, it reproduces the original batch file's 232 zero-fill operations,
then decodes the original `YsIV.xdelta` VCDIFF patch. All 4,498 text patch records
are verified afterward.

It reinserts the payload into the raw data track and regenerates EDC/ECC for
changed sectors. For the optional dub, English audio replaces tracks 01, 07,
24, 28, 29, and 30. Track 01 receives one trailing sector of silence (1/75 second)
to preserve its original length. Every track length, pregap, and CUE index stays
the same. The remaining tracks are copied unchanged.

Assets are losslessly gzip-compressed and base64-wrapped in local JavaScript
containers so they load from `file://` without a web server or local-file fetch
permissions. The original PPF and VCDIFF bytes are recovered unchanged; English
audio is decoded from the supplied APE tracks without altering its PCM samples.
Every recovered asset is checked by SHA-256 before use. These files are data
containers; no original Windows executables are needed or included.

The output includes `verification.json` with the patch mode and all output track
SHA-256 hashes. The text-and-dub data track is additionally checked against the
previously verified native xdelta3/PPF result.

## Verification and development

There is no build step for users. Developers can run the algorithm and bundled
asset checks with Node.js 22 or newer:

```sh
node tests/selftest.cjs
```

An optional integration check uses your local original disc, without copying
game files into the repository:

```sh
node tests/selftest.cjs --disc /path/to/original-disc-folder
```

This checks both patch modes, regenerated sector protection, source hashes,
and the full-dub data track against the native-tool reference. Browser smoke
tests and native comparisons are documented in [docs/VERIFICATION.md](docs/VERIFICATION.md).
The user visually checked the previously produced text-and-dub disc and reported
that it looked okay; a full playthrough has not been performed. Browser-based operation is cross-platform by
design; OS-specific launcher testing is documented separately.

Maintainers can regenerate the bundled asset containers with
`python3 tools/build_assets.py --text-pack PATH --dub-pack PATH`. That development
step requires FFmpeg and the original patch packs; users of the completed repo
do not need either. `assets/metadata.json` records original and decoded hashes.

## Licensing and redistribution

The new utility code is [MIT licensed](LICENSE). This license does **not** cover
the bundled third-party patches, voices, documentation, artwork, or game.

The original translation terms permit free redistribution of the unchanged
patch with its unchanged documentation, and prohibit distributing it with a
game image or charging for it. The dub documentation describes the patch as
free and for personal use, and prohibits unauthorized pressing or selling.
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the original documents
for their exact terms. Do not add game images, patched discs, BIOS files, or
saves to this repository.
