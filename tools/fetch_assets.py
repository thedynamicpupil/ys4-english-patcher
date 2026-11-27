#!/usr/bin/env python3
"""Maintainer-only rebuild from the original project; never run by end users."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile


def main():
    repo = Path(__file__).resolve().parents[1]
    expected = json.loads((repo/'assets/metadata.json').read_text())
    documents = json.loads((repo/'docs/original-sha256.json').read_text())
    urls = {
        'text': 'https://www.ysutopia.net/downloads/ys4/YsIV%28US%29v95.zip',
        'dub': 'https://www.ysutopia.net/downloads/ys4/Ys%20IV%20English%20Dub%20v1.1.zip',
    }
    with tempfile.TemporaryDirectory(prefix='ys4-maintainer-') as tmp:
        work = Path(tmp)
        archives = {}
        for kind,url in urls.items():
            print(f'Downloading original {kind} patch pack for maintainer rebuild...', flush=True)
            archive = work/(kind+'.zip')
            with urllib.request.urlopen(url, timeout=120) as response, archive.open('wb') as output:
                shutil.copyfileobj(response, output)
            archives[kind] = zipfile.ZipFile(archive)
            (work/kind).mkdir()
        for name,info in expected.items():
            kind = 'text' if name == 'translation' else 'dub'
            archive = archives[kind]
            matches = [n for n in archive.namelist()
                       if PurePosixPath(n).name.lower() == info['originalFilename'].lower()]
            if len(matches) != 1:
                raise ValueError(f'Expected exactly one original asset: {name}')
            data = archive.read(matches[0])
            if hashlib.sha256(data).hexdigest() != info['originalSha256']:
                raise ValueError(f'Original patch checksum mismatch: {name}')
            (work/kind/info['originalFilename']).write_bytes(data)
        for relative,sha in documents.items():
            target = repo/relative
            if not target.exists():
                if not relative.startswith('docs/original/dub/'):
                    raise ValueError(f'Missing preserved original document: {relative}')
                name = relative.removeprefix('docs/original/dub/')
                data = archives['dub'].read(name)
                if hashlib.sha256(data).hexdigest() != sha:
                    raise ValueError(f'Credit artwork checksum mismatch: {relative}')
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
            if hashlib.sha256(target.read_bytes()).hexdigest() != sha:
                raise ValueError(f'Original documentation changed: {relative}')
        subprocess.run([sys.executable,str(repo/'tools/build_assets.py'),
                        '--text-pack',str(work/'text'),'--dub-pack',str(work/'dub')],check=True)
        actual = json.loads((repo/'assets/metadata.json').read_text())
        for name,info in expected.items():
            for field in ['length','sha256','originalSha256']:
                if actual[name][field] != info[field]:
                    raise ValueError(f'Rebuilt asset mismatch: {name}, {field}')
    print('All rebuilt patches, voice samples, and original credit files verified.')


if __name__ == '__main__':
    main()
