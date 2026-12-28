"""Adds the compiled code to the package; stored entries start on a 4-byte boundary, as Android requires for resources.arsc."""
import sys, zipfile
base, dex, out = sys.argv[1:4]
src = zipfile.ZipFile(base)
items = [(i.filename, src.read(i), i.compress_type) for i in src.infolist() if not i.is_dir()]
items.insert(1, ('classes.dex', open(dex, 'rb').read(), zipfile.ZIP_DEFLATED))
with zipfile.ZipFile(out, 'w') as z:
    for name, data, how in items:
        if name == 'resources.arsc' or name.endswith('.png'): how = zipfile.ZIP_STORED
        elif name.startswith('assets/') or name.endswith('.xml'): how = zipfile.ZIP_DEFLATED
        i = zipfile.ZipInfo(name, (2026, 12, 28, 0, 0, 0)); i.compress_type = how; i.external_attr = 0o644 << 16
        if how == zipfile.ZIP_STORED:
            pad = -(z.fp.tell() + 30 + len(name.encode())) % 4
            i.extra = b'\0' * pad
        z.writestr(i, data)
