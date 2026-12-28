"""Run this after every change in docs/ or reader/:  python update.py

It puts the card reader together (docs/scan/worker.js) and updates the list of files in docs/sw.js, which is how phones notice that there
is a new version.
"""
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
DOCS = HERE / 'docs'
READER = ['scan/find.onnx', 'scan/letters.txt', 'scan/ort.wasm', 'scan/read.onnx', 'scan/worker.js']   # fetched for scanning only
SKIP = {'sw.js', '.nojekyll', 'realms-scorer.apk', 'scan/onnxruntime-notices.txt'}                          # not kept for offline use


def text(path):
    return path.read_text(encoding='utf8')


def write(path, content):
    path.write_bytes(content.encode('utf8'))   # the same line ends everywhere, on Windows too


def sign(names):
    digest = hashlib.sha256()
    for name in names:
        digest.update(name.encode() + (DOCS / name).read_bytes())
    return digest.hexdigest()[:10]


def main():
    library = '\n'.join(line for line in text(HERE / 'reader/ort.js').split('\n') if not line.startswith('//# sourceMappingURL'))
    write(DOCS / 'scan/worker.js', library.rstrip('\n') + '\n\n' + text(HERE / 'reader/reader.js'))
    every = sorted(p.relative_to(DOCS).as_posix() for p in DOCS.rglob('*') if p.is_file())
    core = [name for name in every if name not in SKIP and name not in READER]
    worker = text(DOCS / 'sw.js')
    for pattern, new in ((r"'realms-core-\w*'", f"'realms-core-{sign(core)}'"), (r"'realms-reader-\w*'", f"'realms-reader-{sign(READER)}'"),
                         (r'const FILES = \[.*?\];', f'const FILES = {json.dumps(core)};'), (r'const SCAN = \[.*?\];', f'const SCAN = {json.dumps(READER)};')):
        worker, found = re.subn(pattern, lambda _: new, worker, count=1, flags=re.S)
        assert found == 1, pattern
    write(DOCS / 'sw.js', worker)
    print(len(core), 'files for the app,', len(READER), 'for the card reader')


if __name__ == '__main__':
    main()
