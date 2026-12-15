"""Exercise release sync with small, offline fixtures."""

import hashlib
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from sync import generate


CORE = "export const version = 1;\n"
LICENSE = "Example license\n"


def package(slug, version="1.0.0"):
    return {
        f"{slug}/SKILL.md": (
            f"---\nname: {slug}\ndisplay_name: Example {slug}\n"
            "description: Summarize a report.\ndescription_en: Find key results.\n"
            f"version: {version}\n---\n\nSee [billing](references/billing.md).\n"
        ),
        f"{slug}/scripts/cli.mjs": CORE,
        f"{slug}/references/billing.md": "Check usage first.\n",
        f"{slug}/LICENSE": LICENSE,
    }


def snapshot(root):
    return {p.relative_to(root): p.read_bytes() for p in root.rglob("*") if p.is_file()}


class SyncTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.source, self.assets, self.target = root / "source", root / "assets", root / "repo"
        for path in (self.source / "scripts", self.source / "tooling", self.assets, self.target):
            path.mkdir(parents=True)
        (self.source / "scripts/cli.mjs").write_text(CORE)
        (self.source / "LICENSE").write_text(LICENSE)
        self.extras = {"talenlabs": ()}
        self.packages = {
            "talenlabs": package("talenlabs"),
            "talen-agent": {"talen-social-tools/cli.mjs": CORE},
        }
        self.release()

    def release(self):
        (self.source / "tooling/build_skills.py").write_text(
            f"EXTRAS = {self.extras!r}\nraise AssertionError('Do not execute source')\n"
        )
        checksums = []
        for slug, files in sorted(self.packages.items()):
            path = self.assets / f"{slug}.zip"
            with ZipFile(path, "w") as archive:
                for name, data in files.items():
                    archive.writestr(name, data)
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            checksums.append(f"{digest}  {path.name}\n")
        (self.assets / "SHA256SUMS").write_text("".join(checksums))

    def sync(self, commit="a" * 40):
        generate(self.assets, self.source, self.target, commit)

    def test_new_skill_update_and_repeat(self):
        notes = self.target / "docs/notes.md"
        notes.parent.mkdir()
        notes.write_text("Keep this file.\n")
        self.sync()
        self.assertEqual({p.name for p in (self.target / "skills").iterdir()}, {"talenlabs"})

        slug = "talen-example"
        self.extras[slug] = ("scripts/example.mjs",)
        self.packages[slug] = package(slug)
        self.packages[slug][f"{slug}/scripts/example.mjs"] = "export default 1;\n"
        self.packages["talenlabs"] = package("talenlabs", "1.1.0")
        self.release()
        self.sync("b" * 40)
        self.assertIn(f"(skills/{slug}/SKILL.md)", (self.target / "README.md").read_text())
        catalog = json.loads((self.target / "catalog.json").read_text())
        self.assertEqual(catalog["commit"], "b" * 40)
        items = {item["slug"]: item for item in catalog["skills"]}
        self.assertEqual(set(items), set(self.extras))
        self.assertEqual(items["talenlabs"]["version"], "1.1.0")
        for name, item in items.items():
            for path, data in self.packages[name].items():
                content = (self.target / "skills" / path).read_bytes()
                rel = path.split("/", 1)[1]
                self.assertEqual(item["files"][rel], hashlib.sha256(content).hexdigest())
                if rel == "SKILL.md":
                    self.assertIn(f"name: {name}\n", content.decode())
                    self.assertIn(f'version: "{item["version"]}"', content.decode())
                    self.assertEqual(content.split(b"---\n", 2)[2], data.encode().split(b"---\n", 2)[2])
                else:
                    self.assertEqual(content, data.encode())
        self.assertEqual(notes.read_text(), "Keep this file.\n")
        before = snapshot(self.target)
        self.sync("b" * 40)
        self.assertEqual(snapshot(self.target), before)

    def test_retired_file_preserves_unmanaged_neighbor(self):
        self.extras["talenlabs"] = ("scripts/old.mjs",)
        old = "talenlabs/scripts/old.mjs"
        self.packages["talenlabs"][old] = "export default 1;\n"
        self.release()
        self.sync()
        path = self.target / "skills" / old
        self.assertTrue(path.is_file())
        notes = path.with_name("notes.md")
        notes.write_text("Local notes.\n")
        self.extras["talenlabs"] = ()
        del self.packages["talenlabs"][old]
        self.release()
        self.sync("b" * 40)
        self.assertFalse(path.exists())
        self.assertEqual(notes.read_text(), "Local notes.\n")

    def assert_rejected(self):
        before = snapshot(self.target)
        with self.assertRaises(ValueError):
            self.sync("c" * 40)
        self.assertEqual(snapshot(self.target), before)

    def test_path_traversal(self):
        self.sync()
        self.packages["talenlabs"]["talenlabs/../outside.md"] = "Unexpected file\n"
        self.release()
        self.assert_rejected()

    def test_bad_checksum(self):
        self.sync()
        with (self.assets / "talenlabs.zip").open("ab") as archive:
            archive.write(b"tampered")
        self.assert_rejected()

    def test_unlisted_package(self):
        self.sync()
        self.packages["talen-unlisted"] = package("talen-unlisted")
        self.release()
        self.assert_rejected()

    def test_unlisted_file(self):
        self.sync()
        self.packages["talenlabs"]["talenlabs/.env"] = "Unexpected file\n"
        self.release()
        self.assert_rejected()

    def test_incomplete_release(self):
        self.sync()
        self.extras["talen-example"] = ()
        self.release()
        self.assert_rejected()

    def test_no_embedded_secrets(self):
        self.sync()
        self.packages["talenlabs"]["talenlabs/references/billing.md"] = "skh_" + "1" * 32
        self.release()
        self.assert_rejected()

    def test_mixed_cores(self):
        self.sync()
        self.extras["talen-example"] = ()
        self.packages["talen-example"] = package("talen-example")
        self.packages["talen-example"]["talen-example/scripts/cli.mjs"] = "export default 2;\n"
        self.release()
        self.assert_rejected()
