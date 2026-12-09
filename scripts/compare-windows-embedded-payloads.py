"""Offline selected Windows candidate audit on trusted Linux (Python 3.11+, system libarchive.so.13).

Supply the *independently approved* outer ZIP, portable EXE and installer EXE SHA-256 values.
The narrow input shape is intentional. Hashes copied from the ZIP do not establish origin.
Reads only the provided archive; does not execute, mount or extract either EXE. This compares
regular files in embedded 7z data, not wrapper behavior, installed files, signatures or licenses.
"""
import argparse
import ctypes as C
import hashlib
import io
import json
import os
import re
import resource
import signal
import stat
import struct
import sys
import zipfile
import zlib

MIB = 1024**2
ZIP_CAP = 384*MIB
EXE_CAP = 192*MIB
FILE_CAP = 384*MIB
TOTAL_CAP = 900*MIB
ENTRY_CAP = 2048
MAGIC = b"7z\xbc\xaf\x27\x1c"
MANDATORY = {"UniLens.exe", "ffmpeg.dll", "LICENSE.electron.txt", "LICENSES.chromium.html", "resources/app.asar"}
META = {"desktop-candidate-windows.json", "SHA256SUMS-windows", "smoke-windows-nsis.json"}


def need(condition, reason):
    if not condition:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def limits():
    # Bound native 7z dictionary use, ZIP metadata, CPU and wall time; do not generate crash dumps.
    for key, budget in [(resource.RLIMIT_AS, 1536*MIB), (resource.RLIMIT_CPU, 90), (resource.RLIMIT_CORE, 0)]:
        soft, hard = resource.getrlimit(key)
        limit = min([budget] + [v for v in (soft, hard) if v != resource.RLIM_INFINITY])
        resource.setrlimit(key, (limit, limit))
    signal.alarm(120)


def checked_zip(path, digest):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    with os.fdopen(fd, 'rb') as f:
        info = os.fstat(f.fileno())
        need(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= ZIP_CAP, 'invalid ZIP file or size')
        data = f.read(info.st_size + 1)
    need(len(data) == info.st_size and sha(data) == digest, 'ZIP SHA-256 mismatch')
    return data


def embedded(exe):
    need(len(exe) >= 128 and exe[:2] == b'MZ', 'expected PE wrapper')
    pe = struct.unpack_from('<I', exe, 60)[0]
    need(64 <= pe <= 65536 and exe[pe:pe+4] == b'PE\0\0', 'invalid PE marker')
    at = exe.find(MAGIC)
    need(at > pe + 4 and at + 32 <= len(exe) and exe.find(MAGIC, at+1) == -1,
         'expected one embedded 7z header marker')
    view = memoryview(exe)
    crc, off, size, next_crc = struct.unpack_from('<IQQI', exe, at+8)
    start = at+32+off
    end = start+size
    need(exe[at+6] == 0 and 0 < size and end <= len(exe) and
         crc == zlib.crc32(view[at+12:at+32]) and next_crc == zlib.crc32(view[start:end]),
         'invalid embedded 7z bounds or header CRC')
    return at, end


def winpath(raw, directory):
    need(isinstance(raw, bytes) and 0 < len(raw) <= 256, 'invalid member name length')
    name = raw.decode('ascii')
    if directory and name.endswith('/'):
        name = name[:-1]
    parts = name.split('/')
    need(0 < len(parts) <= 20, 'excessive member depth')
    for s in parts:
        need(re.fullmatch(r'[A-Za-z0-9_@+(). -]{1,128}', s) and s[-1] not in ' .' and
             not re.fullmatch(r'(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', s),
             'unsafe Windows member path')
    return name


def native():
    a = C.CDLL('libarchive.so.13')
    p, integer, ll = C.c_void_p, C.c_int, C.c_longlong
    funcs = {
        'archive_read_new': (p, []), 'archive_read_support_format_7zip': (integer, [p]),
        'archive_read_open_memory': (integer, [p,p,C.c_size_t]),
        'archive_read_next_header': (integer, [p,C.POINTER(p)]),
        'archive_entry_pathname_utf8': (C.c_char_p, [p]), 'archive_entry_filetype': (C.c_uint,[p]),
        'archive_entry_symlink': (C.c_char_p,[p]), 'archive_entry_hardlink': (C.c_char_p,[p]),
        'archive_entry_is_encrypted': (integer,[p]), 'archive_entry_size_is_set': (integer,[p]),
        'archive_entry_size': (ll,[p]), 'archive_entry_sparse_count': (integer,[p]),
        'archive_read_data': (C.c_ssize_t,[p,p,C.c_size_t]), 'archive_read_free': (integer,[p]),
        'archive_read_has_encrypted_entries': (integer,[p]),
    }
    for k,(result,args) in funcs.items():
        f=getattr(a,k); f.restype=result; f.argtypes=args
    return a


def inventory(exe):
    at, end = embedded(exe)
    a = native()
    ar = a.archive_read_new()
    need(ar, 'libarchive allocation failed')
    files = {}; dirs = set(); nodes = {}; declared = set(); total = 0
    buf = C.create_string_buffer(256*1024)
    chunk = memoryview(buf).cast('B')
    try:
        # Only the 7z parser is registered, no external filters, filesystem writers or nested parsing.
        addr = C.cast(C.c_char_p(exe), C.c_void_p).value + at
        need(a.archive_read_support_format_7zip(ar) == 0 and
             a.archive_read_open_memory(ar, addr, end-at) == 0, 'unreadable embedded 7z')
        while True:
            ep = C.c_void_p()
            rc = a.archive_read_next_header(ar, C.byref(ep))
            if rc == 1:  # ARCHIVE_EOF
                break
            need(rc == 0 and ep and len(declared) < ENTRY_CAP, 'invalid header or too many members')
            kind = a.archive_entry_filetype(ep)
            is_dir = kind == stat.S_IFDIR
            need((is_dir or kind == stat.S_IFREG) and a.archive_entry_symlink(ep) is None and
                 a.archive_entry_hardlink(ep) is None and not a.archive_entry_sparse_count(ep) and
                 a.archive_entry_is_encrypted(ep) == 0, 'unsupported embedded member type')
            name = winpath(a.archive_entry_pathname_utf8(ep), is_dir)
            need(name not in declared, 'duplicate member')
            declared.add(name)
            parts = name.split('/')
            for n in range(1,len(parts)+1):
                prefix='/'.join(parts[:n])
                identity=(prefix, n < len(parts) or is_dir)
                need(nodes.setdefault(prefix.lower(),identity) == identity, 'path alias or file/directory collision')
            size = a.archive_entry_size(ep)
            need(a.archive_entry_size_is_set(ep) and 0 <= size <= FILE_CAP, 'invalid member size')
            if is_dir:
                need(size == 0, 'unexpected directory data')
                dirs.add(name)
                continue
            total += size
            need(total <= TOTAL_CAP, 'uncompressed byte budget exceeded')
            digest = hashlib.sha256()
            measured = 0
            while True:
                n = a.archive_read_data(ar, buf, len(buf))
                need(0 <= n <= len(buf) and measured+n <= size, 'decompression failed or exceeded declared size')
                if not n:
                    break
                measured += n
                digest.update(chunk[:n])
            need(measured == size, 'member length mismatch')
            files[name] = [measured, digest.hexdigest()]
        need(a.archive_read_has_encrypted_entries(ar) == 0, 'encrypted or unknown payload')
        need(MANDATORY <= files.keys(), 'missing expected desktop member')
    finally:
        need(a.archive_read_free(ar) == 0, 'libarchive close failed')
    return files, dirs, {'offset': at, 'bytes': end-at, 'sha256': sha(memoryview(exe)[at:end])}


def compare(path, version, zip_hash, portable_hash, setup_hash, include_files=False):
    for pin in (zip_hash,portable_hash,setup_hash):
        need(re.fullmatch('[a-f0-9]{64}',pin), 'expected a lower-case SHA-256 pin')
    need(re.fullmatch(r'(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}',version), 'invalid version')
    archives = {}; maps = {}; directory_sets = {}
    wrappers = {f'UniLens-{version}-windows-x64-{target}.exe': (target, pin)
                for target,pin in [('portable', portable_hash),('setup', setup_hash)]}
    with zipfile.ZipFile(io.BytesIO(checked_zip(path,zip_hash))) as z:
        members=z.infolist()
        need(len(members) == len(META)+2 and {i.orig_filename for i in members} == META | wrappers.keys(),
             'unexpected ZIP member set')
        for i in members:
            mode=stat.S_IFMT(i.external_attr>>16)
            need(mode in (0,stat.S_IFREG) and i.orig_filename == i.filename and not (i.external_attr&0x10) and
                 i.flag_bits & ~0x808 == 0 and i.compress_type in (zipfile.ZIP_DEFLATED,zipfile.ZIP_STORED) and
                 0 < i.compress_size <= ZIP_CAP and 0 < i.file_size <= (EXE_CAP if i.filename in wrappers else MIB),
                 'invalid ZIP metadata or size')
            if i.filename not in wrappers: continue
            target, pin = wrappers[i.filename]
            with z.open(i) as f:
                exe = f.read(i.file_size+1)
            need(len(exe) == i.file_size and sha(exe) == pin, 'wrapper SHA-256 mismatch')
            files, dirs, embedded_report = inventory(exe)
            maps[target]=files; directory_sets[target]=dirs
            archives[target] = {'wrapperBytes':len(exe),'wrapperSha256':pin,'embedded7z':embedded_report}
            del exe
    files=maps['portable']
    need(files == maps['setup'] and directory_sets['portable'] == directory_sets['setup'], 'embedded inventories differ')
    canonical = json.dumps(files,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode()
    report={'schema':1,'scope':'embedded-regular-file-comparison','version':version,'zipSha256':zip_hash,
            'wrappers':archives,'regularFiles':len(files),'directories':len(directory_sets['portable']),
            'totalRegularFileBytes':sum(v[0] for v in files.values()),'inventoryMapSha256':sha(canonical)}
    if include_files: report['files']=files
    return report


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip'); parser.add_argument('--version',required=True)
    for target in ('zip','portable','setup'): parser.add_argument('--'+target+'-sha256',required=True)
    parser.add_argument('--include-files', action='store_true',help='include per-path byte counts and SHA-256 values')
    opts=parser.parse_args()
    try:
        limits()
        report=compare(opts.zip,opts.version,opts.zip_sha256,opts.portable_sha256,opts.setup_sha256,opts.include_files)
    except (ValueError,OSError,RuntimeError,zipfile.BadZipFile,MemoryError,struct.error) as error:
        sys.exit(f'Comparison rejected: {error}')
    print(json.dumps(report,sort_keys=True,separators=(',',':')))
