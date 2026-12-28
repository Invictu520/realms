"""Builds the Android app from docs/ and this folder:  python android/build.py

Needs Python 3.9+ and a JDK (17 or 21). The first run downloads the other tools from GitHub: Google's bundletool, and Apktool for its
aapt2. The result goes to docs/realms-scorer.apk, where the website offers it for download.

The app is signed with key.p12 and key.pass from the folder named in the environment variable REALMS_KEY, or else from android/. If there
is no key, a new one is made. Android accepts an update only if it is signed with the same key as the app on the phone.
"""
import hashlib
import os
import re
import secrets
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

VERSION_CODE, VERSION_NAME = 5, '1.4'          # raise both for every new version

HERE = Path(__file__).resolve().parent
OUT, TOOLS, KEY = HERE / 'out', HERE / '.tools', Path(os.environ.get('REALMS_KEY') or HERE)
JARS = {
    'bundletool.jar': ('https://github.com/google/bundletool/releases/download/1.18.1/bundletool-all-1.18.1.jar',
                       '675786493983787ffa11550bdb7c0715679a44e1643f3ff980a529e9c822595c'),
    'apktool.jar': ('https://github.com/iBotPeaches/Apktool/releases/download/v2.12.1/apktool_2.12.1.jar',
                    '66cf4524a4a45a7f56567d08b2c9b6ec237bcdd78cee69fd4a59c8a0243aeafa'),
}
AAPT2 = {'linux': 'linux/aapt2_64', 'darwin': 'macosx/aapt2_64', 'win32': 'windows/aapt2_64.exe'}


def run(*command, cwd=None):
    environment = {k: v for k, v in os.environ.items() if k not in ('JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS')}
    subprocess.run([str(part) for part in command], check=True, cwd=cwd, env=environment)


def tools():
    TOOLS.mkdir(exist_ok=True)
    for name, (address, digest) in JARS.items():
        path = TOOLS / name
        if not path.exists():
            print('downloading', address)
            with urllib.request.urlopen(address) as source:
                path.write_bytes(source.read())
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            path.unlink()
            sys.exit(f'{name}: wrong checksum, file deleted')
    aapt2, framework = TOOLS / Path(AAPT2[sys.platform]).name, TOOLS / 'framework.apk'
    with zipfile.ZipFile(TOOLS / 'apktool.jar') as jar:
        aapt2.write_bytes(jar.read('prebuilt/' + AAPT2[sys.platform]))
        framework.write_bytes(jar.read('prebuilt/android-framework.jar'))
    aapt2.chmod(0o755)
    return TOOLS / 'bundletool.jar', aapt2, framework


def page():
    """The page from docs/, without the parts that only a browser needs."""
    www = OUT / 'assets/www'
    shutil.copytree(HERE.parent / 'docs', www, ignore=shutil.ignore_patterns('icons', 'web.js', 'sw.js', 'manifest.webmanifest', '.nojekyll', '*.apk'))
    index = (www / 'index.html').read_text(encoding='utf8')
    index, blocks = re.subn(r'<!-- web\b.*?<!-- /web -->\n', '', index, flags=re.S)
    assert blocks == 2 and 'web.js' not in index and 'manifest' not in index
    (www / 'index.html').write_bytes(index.encode('utf8'))


def key():
    store, word = KEY / 'key.p12', KEY / 'key.pass'
    if not store.exists():
        word.write_text(secrets.token_urlsafe(24))
        run('keytool', '-genkeypair', '-keystore', store, '-storetype', 'PKCS12', '-storepass:file', word, '-alias', 'realms',
            '-keyalg', 'RSA', '-keysize', '3072', '-validity', '18250', '-dname', 'CN=Realms Scorer')
        print('new signing key:', store, '(keep it safe and out of the repository)')
    return store, word


def main():
    bundletool, aapt2, framework = tools()
    shutil.rmtree(OUT, ignore_errors=True)
    for folder in ('gen', 'classes', 'stubs', 'dex', 'sign'):
        (OUT / folder).mkdir(parents=True)
    page()
    run(aapt2, 'compile', '--dir', HERE / 'res', '-o', OUT / 'res.zip')
    run(aapt2, 'link', '-I', framework, '--manifest', HERE / 'AndroidManifest.xml', '-A', OUT / 'assets', '--java', OUT / 'gen',
        '--min-sdk-version', 26, '--target-sdk-version', 36, '--version-code', VERSION_CODE, '--version-name', VERSION_NAME,
        '--compile-sdk-version-code', 36, '--compile-sdk-version-name', 16, '-o', OUT / 'base.apk', OUT / 'res.zip')
    # stubs/ only tells the compiler which Android classes there are; nothing of it ends up in the app
    run('javac', '-Xlint:-options', '--release', 8, '-d', OUT / 'stubs', *sorted((HERE / 'stubs').rglob('*.java')))
    run('javac', '-parameters', '-Xlint:-options', '--release', 8, '-cp', OUT / 'stubs', '-d', OUT / 'classes',
        *sorted((HERE / 'src').rglob('*.java')), *sorted((OUT / 'gen').rglob('*.java')))
    shutil.make_archive(str(OUT / 'stubs'), 'zip', OUT / 'stubs')
    (OUT / 'stubs.zip').rename(OUT / 'stubs.jar')
    run('java', '-cp', bundletool, 'com.android.tools.r8.D8', '--release', '--min-api', 26, '--lib', OUT / 'stubs.jar', '--output', OUT / 'dex',
        *sorted((OUT / 'classes').rglob('*.class')))
    run(sys.executable, HERE / 'tools/pack.py', OUT / 'base.apk', OUT / 'dex/classes.dex', OUT / 'unsigned.apk')
    store, word = key()
    run('javac', '-cp', bundletool, '-d', OUT / 'sign', HERE / 'tools/Sign.java')
    run('java', '-cp', os.pathsep.join([str(bundletool), str(OUT / 'sign')]), 'Sign', OUT / 'unsigned.apk', OUT / 'realms-scorer.apk', store, word)
    result = HERE.parent / 'docs/realms-scorer.apk'
    shutil.copyfile(OUT / 'realms-scorer.apk', result)
    print('done:', result, f'({result.stat().st_size / 1e6:.1f} MB)')


if __name__ == '__main__':
    main()
