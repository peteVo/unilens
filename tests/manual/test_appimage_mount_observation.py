import pathlib
import runpy
import unittest

m = runpy.run_path(str(pathlib.Path(__file__).resolve().parents[2] /
                        "scripts/observe-candidate-appimage-mount.py"))
p = "/tmp/.mount_UniLenABC"
line = f"122 25 0:44 / {p} ro,nosuid,nodev - fuse.UniLens UniLens ro"


class Evidence(unittest.TestCase):
    def test_exact_printed_new_readonly_fuse(self):
        mounts = m["fuse_mounts"](line)
        self.assertEqual(m["exact_observation"](p + "\n", {}, mounts), p)
        self.assertIsNone(m["exact_observation"](p, mounts, mounts))

    def test_other_path_or_mount_type_is_not_evidence(self):
        self.assertIsNone(m["exact_observation"]("/tmp/app", {}, m["fuse_mounts"](line)))
        for wrong in [line.replace("ro,nosuid", "rw,nosuid"), line.replace("fuse.UniLens", "ext4"), "garbage"]:
            self.assertIsNone(m["exact_observation"](p, {}, m["fuse_mounts"](wrong)))


if __name__ == "__main__":
    unittest.main()
