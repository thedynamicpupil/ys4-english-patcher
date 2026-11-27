# Verification record

Validated against the supplied Japan (Rev 3), 32-track BIN/CUE dump.
No game bytes are included in this repository or in its test fixtures.

## Completed locally

- Applied the original PPF and VCDIFF patches using native Linux tools, then
  compared both resulting raw data tracks against the JavaScript implementation.
- **Text only:** Track 02 SHA-256
  `985bea4cc1b19ddb3345faa91097285839d076510c1d9a04bd6e59c147d2eec9`.
- **Text + dub:** Track 02 SHA-256
  `fe8f15bd8a659c34851b2e695a12fa9e1f23a5dad8dae7d357469881bba337fc`.
- Verified all 4,498 translation records in both modes.
- Verified all 32 source track hashes, every sector's regenerated EDC/ECC in
  both output data tracks, and unchanged pregap bytes.
- Independently decoded all six English APE tracks with FFmpeg; compared PCM
  hashes with every bundled audio asset. Track 01's one-sector silence padding
  is applied only when assembling the output disc.
- Tested VCDIFF ADD, RUN, overlapping COPY, source COPY, target-window COPY,
  and malformed input handling using synthetic, non-game data.
- Tested bundled gzip recovery with both native browser-compatible APIs in
  Node.js and Node's independent zlib implementation, including all asset hashes.
- Tested ZIP headers, file CRCs, and central-directory offsets.
- Checked shell syntax and simulated both Linux and macOS launcher routing,
  invalid input, and default selection. Windows launcher is included; it has not
  been run locally on Windows.
- Completed the full offline browser flow in Chrome for both text-only and
  text-and-dub modes: selected the actual CUE/BIN files, submitted the form,
  generated the disc, and downloaded the resulting ZIP.
- Independently extracted both browser ZIPs with Python, checked their CRCs,
  CUE descriptors and verification reports, and compared every output track's
  SHA-256 against the native reference or unchanged original. All 64 tracks
  across the two output modes matched.
- Confirmed the browser made no HTTP requests and reported no runtime errors.
- Added regression checks for LF, CRLF and CR CUE line endings, plus invalid
  layout and missing-track rejection.
- The user visually checked the previously patched text-and-dub disc and
  reported that it looked okay. Its data track is byte-identical to this utility's
  output; this was a user spot-check, not a full playthrough.

## Limits and reproducible browser checks

A complete gameplay test, Safari, Windows GUI launching, and macOS GUI launching
have not been tested locally. GitHub Actions runs the core and bundled-asset
checks on Windows, macOS, and Linux; the offline browser smoke check runs on
Linux. The full disc browser tests use the owner's original disc locally and
do not upload it to GitHub or CI.

To run the browser integration check on a machine that permits a Chromium
debugging process:

```sh
CHROME_BIN=google-chrome node tests/browser-smoke.cjs \
  --disc /path/to/original-disc --mode dub --download-dir /tmp/ys4-dub-test
CHROME_BIN=google-chrome node tests/browser-smoke.cjs \
  --disc /path/to/original-disc --mode text --download-dir /tmp/ys4-text-test
```

Use the Chromium executable's path on Windows/macOS. The test launches a
temporary isolated headless profile, uses the actual file picker and patch
form, checks the output download, and rejects unexpected HTTP requests or
browser runtime errors. It does not upload the disc.

The automated workflow runs core tests and all bundled-asset checks on Linux,
macOS, and Windows. A passing core workflow does not imply gameplay testing
or native GUI launcher testing.
