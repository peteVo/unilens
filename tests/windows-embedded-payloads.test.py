"""Small manufactured archives and PE-shaped inert bytes; never run either fixture as code."""
import importlib.util
import io
import json
from pathlib import Path
import shutil
import stat
import struct
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/compare-windows-embedded-payloads.py'
spec = importlib.util.spec_from_file_location('compare',SCRIPT)
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)


def payload(rows):
    # bsdtar fabricates NEW 7z bytes from a synthetic in-memory TAR; no paths are extracted.
    tar = io.BytesIO()
    with tarfile.open(fileobj=tar,mode='w',format=tarfile.USTAR_FORMAT) as t:
        for name, value in rows:
            i=tarfile.TarInfo(name)
            if value is None:
                i.type=tarfile.DIRTYPE; t.addfile(i)
            else:
                i.size=len(value); t.addfile(i,io.BytesIO(value))
    cmd=[shutil.which('bsdtar') or '/usr/bin/bsdtar','--format','7zip','-cf','-','@-']
    blob=subprocess.run(cmd,input=tar.getvalue(),capture_output=True,check=True,timeout=10).stdout
    off, size = struct.unpack_from('<QQ',blob,12)
    return blob[:32+off+size]  # remove bsdtar stream-block padding; not part of 7z


def wrapper(data,pad=0):
    # Only the markers consumed by the static reader. This is intentionally not an executable.
    pref=bytearray(128+pad); pref[:2]=b'MZ'; struct.pack_into('<I',pref,60,64); pref[64:68]=b'PE\x00\x00'
    return bytes(pref)+data+b'trailing wrapper bytes'


class Comparison(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows=[('resources',None)] + [(n,n.encode()) for n in sorted(v.MANDATORY)]
        cls.inner=payload(cls.rows)

    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'synthetic.zip'

    def bundle(self, portable=None, setup=None, extra=None, skip=None, mode=None):
        p=portable if portable is not None else wrapper(self.inner)
        s=setup if setup is not None else wrapper(self.inner,16)
        with zipfile.ZipFile(self.path,'w') as z:
            for n in sorted(v.META):
                if n != skip: z.writestr(n,b'fixture')
            for n,b in [('portable',p),('setup',s)]:
                i=zipfile.ZipInfo('UniLens-0.2.0-windows-x64-'+n+'.exe'); i.create_system=3
                i.external_attr=((mode or (stat.S_IFREG|0o600)) << 16)
                z.writestr(i,b)
            if extra: z.writestr(extra,b'unexpected')
        return [self.path,'0.2.0',v.sha(self.path.read_bytes()),v.sha(p),v.sha(s)]

    def test_cli_pass_and_fail_closed(self):
        p,version,z,h,s=self.bundle()
        cmd=[sys.executable,'-B',str(SCRIPT),str(p),'--version',version,'--zip-sha256',z,
             '--portable-sha256',h,'--setup-sha256',s,'--include-files']
        ok=subprocess.run(cmd,capture_output=True,timeout=10,check=True)
        report=json.loads(ok.stdout)
        expected={n:[len(b),v.sha(b)] for n,b in self.rows if b is not None}
        self.assertEqual(report['files'],expected)
        self.assertEqual(report['regularFiles'],len(expected))
        self.assertEqual(report['directories'],1)
        self.assertEqual(report['totalRegularFileBytes'],sum(x[0] for x in expected.values()))
        self.assertNotEqual(report['wrappers']['setup']['wrapperSha256'],report['wrappers']['portable']['wrapperSha256'])
        cmd[cmd.index('--setup-sha256')+1]='0'*64
        no=subprocess.run(cmd,capture_output=True,timeout=10)
        self.assertNotEqual(no.returncode,0); self.assertEqual(no.stdout,b'')
        self.assertIn(b'wrapper SHA-256 mismatch',no.stderr)

    def test_all_three_identity_pins(self):
        for i in [2,3,4]:
            with self.subTest(i=i):
                args=self.bundle(); args[i]='0'*64
                with self.assertRaisesRegex(ValueError,'SHA-256 mismatch'): v.compare(*args)
        args=self.bundle(); args[2]=args[2].upper()
        with self.assertRaisesRegex(ValueError,'lower-case SHA-256'): v.compare(*args)

    def test_zip_shape_and_leaf(self):
        for opts in [{'extra':'unexpected'},{'skip':'SHA256SUMS-windows'},{'mode':stat.S_IFLNK|0o777}]:
            with self.subTest(opts=opts):
                with self.assertRaisesRegex(ValueError,'ZIP'): v.compare(*self.bundle(**opts))
        args=self.bundle()
        alias=Path(self.temp.name)/'link'; alias.symlink_to(self.path); args[0]=alias
        with self.assertRaises(OSError): v.compare(*args)

    def test_invalid_embedded_header(self):
        corrupt=bytearray(self.inner); corrupt[8]^=0x40
        for wrong in [b'no PE',wrapper(b'no archive'),wrapper(self.inner+self.inner),wrapper(corrupt),
                      wrapper(self.inner[:-32]),wrapper(self.inner[:-2]+b'zz')]:
            with self.subTest(shape=len(wrong)):
                with self.assertRaises(ValueError): v.compare(*self.bundle(portable=wrong))

    def test_bad_windows_names(self):
        for name in [b'../foo',b'/root',b'C:foo',b'a\\b',b'con.txt',b'a/NUL',b'end.',
                     b'x//y',b'bad\tname',b'f/',b'.',b' '*4,b'x'*129,b'\x90']:
            with self.subTest(name=name):
                with self.assertRaises(ValueError): v.winpath(name,False)
        self.assertEqual(v.winpath(b'resources/app.asar',False),'resources/app.asar')

    def test_incomplete_or_conflicting_inventory(self):
        for rows,reason in [(self.rows[:-1],'missing expected'),(self.rows+[('UNILENS.EXE',b'x')],'alias'),
                            (self.rows+[('resources/CON',b'x')],'unsafe Windows')]:
            with self.subTest(reason=reason):
                with self.assertRaisesRegex(ValueError,reason):
                    v.compare(*self.bundle(portable=wrapper(payload(rows))))

    def test_detect_changed_and_extra_member(self):
        for altered in [[(n,b+b'!') if n=='ffmpeg.dll' else (n,b) for n,b in self.rows],
                        self.rows+[('added',b'bytes')], self.rows+[('empty-directory',None)]]:
            with self.subTest(size=len(altered)):
                with self.assertRaisesRegex(ValueError,'inventories differ'):
                    v.compare(*self.bundle(setup=wrapper(payload(altered))))

    def test_resource_budgets(self):
        args=self.bundle()
        for limit in ['FILE_CAP','TOTAL_CAP','ENTRY_CAP','EXE_CAP','ZIP_CAP']:
            with self.subTest(limit=limit),patch.object(v,limit,1):
                with self.assertRaises(ValueError): v.compare(*args)


if __name__ == '__main__':
    unittest.main()
