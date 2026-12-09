"""Run: python3 tests/manual/test_appimage_host.py"""
import pathlib
import runpy
import stat
import unittest
from types import SimpleNamespace
from unittest.mock import patch

mod = runpy.run_path(str(pathlib.Path(__file__).resolve().parents[2] /
                         "scripts/check-appimage-host.py"))


class HostPreflight(unittest.TestCase):
    def test_device_states(self):
        for result, access, expected in [
            (FileNotFoundError(), False, "missing"),
            (PermissionError(), False, "unknown"),
            (SimpleNamespace(st_mode=stat.S_IFREG), True, "not-character-device"),
            (SimpleNamespace(st_mode=stat.S_IFCHR), False, "permission-check-failed"),
            (SimpleNamespace(st_mode=stat.S_IFCHR), True, "character-device-access-check-passed"),
        ]:
            with self.subTest(expected=expected), patch("os.stat", side_effect=[result]), patch("os.access", return_value=access):
                self.assertEqual(mod["device_kind"](), expected)

    def test_favorable_metadata_is_not_acceptance(self):
        r = mod["assess"]("Linux", "x86_64", 1000, "character-device-access-check-passed")
        self.assertEqual(r["status"], "no-listed-blocker")
        for key in ["mountedRuntime", "electronSandbox", "guiFirstRunAndExit"]:
            self.assertEqual(r[key], "not-tested")

    def test_accumulates_blockers_without_guessing(self):
        r = mod["assess"]("Windows", "aarch64", None, "not-applicable")
        self.assertEqual(r["status"], "blocked")
        self.assertEqual(len(r["blockers"]), 4)
        self.assertIn("standard-user-required", mod["assess"]("Linux", "AMD64", 0, "missing")["blockers"])


if __name__ == "__main__":
    unittest.main()
