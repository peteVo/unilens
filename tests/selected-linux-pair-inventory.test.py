import hashlib
import io
from pathlib import Path
import runpy
import struct
import unittest

m = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/inventory-selected-linux-pair.py"))


def elf(width=64, count=1, endian=1, magic=b"hsqs"):
    h = bytearray(128)
    h[:7] = b"\x7fELF\x02" + bytes([endian, 1])
    struct.pack_into("<Q", h, 40, 64)
    struct.pack_into("<HH", h, 58, width, count)
    return bytes(h) + magic


class LinuxPair(unittest.TestCase):
    def test_exact_hash_length_and_eof(self):
        pin = hashlib.sha256(b"abc").hexdigest()
        f = io.BytesIO(b"abc")
        m["pinned"](f, 3, pin)
        self.assertEqual(f.tell(), 0)
        for data, n in [(b"", 3), (b"abd", 3), (b"abcd", 3)]:
            with self.subTest(data=data), self.assertRaises(ValueError):
                m["pinned"](io.BytesIO(data), n, pin)

    def test_elf_table_end_not_untrusted_marker_search(self):
        body = elf()
        self.assertEqual(m["offset"](io.BytesIO(body), len(body)), 128)
        for bad in [elf(width=4), elf(count=300), elf(endian=2), elf(magic=b"fake"), b"hsqs"]:
            with self.subTest(bad=bad[:8]), self.assertRaises(ValueError):
                m["offset"](io.BytesIO(bad), len(bad))

    def test_named_overlap_and_target_set(self):
        data = {"sha256": "a"*64, "bytes": 1}
        labels = list(m["deb"]["fixed"].values()) + ["bundled-pdf-worker"]
        rows = [dict(data, component=t) for t in labels]
        native = {n: dict(data, name=n) for n in ("unilens", "chrome-sandbox", "chrome_crashpad_handler",
                                                   "libffmpeg.so", "libvk_swiftshader.so", "libvulkan.so.1")}
        self.assertEqual(len(m["members"](rows, native)), 18)
        native["unilens"]["bytes"] = 2
        with self.assertRaises(ValueError):
            m["members"](rows, native)
        del native["chrome-sandbox"]
        with self.assertRaises(ValueError):
            m["members"](rows, native)


if __name__ == "__main__":
    unittest.main()
