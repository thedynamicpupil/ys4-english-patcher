#!/usr/bin/env python3
"""Maintainer-only asset generation; end users need no build dependencies."""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
import subprocess


def find(root, name):
    matches = [p for p in root.rglob('*') if p.is_file() and p.name.lower() == name.lower()]
    if len(matches) != 1:
        raise ValueError(f'Expected one {name} in {root}, found {len(matches)}')
    return matches[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--text-pack', required=True, type=Path)
    parser.add_argument('--dub-pack', required=True, type=Path)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    assets = repo/'assets'
    assets.mkdir(exist_ok=True)
    metadata = {}

    def pack(name, original, decoded=None):
        source = original.read_bytes()
        data = source if decoded is None else decoded
        info = {'length': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                'base64': base64.b64encode(gzip.compress(data, compresslevel=9, mtime=0)).decode('ascii')}
        (assets/(name+'.js')).write_text('globalThis.YsAssets ??= {};\n'
            + 'globalThis.YsAssets['+json.dumps(name)+'] = '
            + json.dumps(info, separators=(',', ':'))+';\n', encoding='utf-8')
        metadata[name] = {k:v for k,v in info.items() if k != 'base64'}
        metadata[name].update(originalFilename=original.name,
                              originalSha256=hashlib.sha256(source).hexdigest())
        print(f'{name}: {len(data):,} recovered bytes', flush=True)

    pack('translation', find(args.text_pack, 'YsIV-ISO.ppf'))
    pack('dub', find(args.dub_pack, 'YsIV.xdelta'))
    for track in [1, 7, 24, 28, 29, 30]:
        original = find(args.dub_pack, f'TRACK{track:02}.ape')
        decoded = subprocess.check_output(['ffmpeg', '-v', 'error', '-nostdin',
            '-i', str(original), '-f', 's16le', '-acodec', 'pcm_s16le',
            '-ar', '44100', '-ac', '2', '-'])
        pack(f'audio{track:02}', original, decoded)
    (assets/'metadata.json').write_text(json.dumps(metadata, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    main()
