"""Complete the browser version with Python and a copy for offline use.

`npm run build:browser` runs this after Vite.

Everything the page needs ends up in `dist-browser`, so that it never contacts another site.
Downloads are checked against the hashes in `pyodide-lock.json` and `uv.lock`.
"""

import hashlib
import json
import shutil
import tomllib
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

from strapsight.api.browser import answer
from strapsight.api.models import PreferencesIn

WEB = Path(__file__).parents[1]
ROOT = WEB.parent
PYODIDE = WEB / "node_modules" / "pyodide"
CACHE = WEB / "node_modules" / ".cache" / "strapsight"
DIST = WEB / "dist-browser"
ENGINE = DIST / "engine"

RUNTIME = [
    "pyodide.mjs",
    "pyodide.asm.mjs",
    "pyodide.asm.wasm",
    "python_stdlib.zip",
    "pyodide-lock.json",
]
COMPILED = ["numpy", "pandas", "pydantic", "pycryptodome"]
"""Libraries built by Pyodide for the browser. Keep in step with `engine.worker.ts`."""
PURE = ["pyzipper", "tzdata"]
"""Libraries in plain Python, in the same versions as on the server."""


def download(url: str, sha256: str) -> bytes:
    """Return a file with the expected hash, from the cache if possible."""
    cached = CACHE / sha256
    if cached.exists():
        return cached.read_bytes()
    with urlopen(url) as response:
        content: bytes = response.read()
    if hashlib.sha256(content).hexdigest() != sha256:
        raise SystemExit(f"{url} does not have the expected content.")
    CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(content)
    return content


def compiled_libraries() -> None:
    """Copy the runtime, then the compiled libraries with everything they depend on."""
    for name in RUNTIME:
        shutil.copy(PYODIDE / name, ENGINE)
    version = json.loads((PYODIDE / "package.json").read_text("utf-8"))["version"]
    packages = json.loads((PYODIDE / "pyodide-lock.json").read_text("utf-8"))["packages"]
    missing, found = list(COMPILED), set()
    while missing:
        name = missing.pop().lower().replace("_", "-")
        if name in found:
            continue
        found.add(name)
        package = packages[name]
        missing += package["depends"]
        file = package["file_name"]
        url = f"https://cdn.jsdelivr.net/pyodide/v{version}/full/{file}"
        (ENGINE / file).write_bytes(download(url, package["sha256"]))


def python_code() -> None:
    """Pack Strapsight and the libraries in plain Python into one file."""
    lock = tomllib.loads((ROOT / "uv.lock").read_text("utf-8"))
    wheels = {package["name"]: package.get("wheels", []) for package in lock["package"]}
    with ZipFile(ENGINE / "strapsight.zip", "w", ZIP_DEFLATED) as target:
        for name in PURE:
            [wheel] = wheels[name]
            content = download(wheel["url"], wheel["hash"].removeprefix("sha256:"))
            with ZipFile(BytesIO(content)) as source:
                for file in source.namelist():
                    target.writestr(file, source.read(file))
        for path in sorted((ROOT / "src").rglob("*.py")):
            target.write(path, path.relative_to(ROOT / "src"))


def demo_report() -> None:
    """Store the demo with the usual settings: inventing a year of data on a phone is slow."""
    preferences = PreferencesIn().model_dump_json()
    report = answer(preferences)
    (ENGINE / "demo.json").write_text(f'{{"preferences":{preferences},"report":{report}}}', "utf-8")


def offline_copy() -> None:
    """Add the manifest and icons, then tell the service worker which files to keep."""
    source = Path(__file__).parent
    shutil.copy(source / "manifest.webmanifest", DIST)
    shutil.copytree(source / "icons", DIST / "icons")
    files = {
        path.relative_to(DIST).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
        for path in sorted(DIST.rglob("*"))
        if path.is_file()
    }
    version = hashlib.sha256(json.dumps(files).encode()).hexdigest()[:12]
    names = ["./" if name == "index.html" else name for name in files]
    code = (source / "service-worker.js").read_text("utf-8")
    for before, after in (
        ('VERSION = "development"', f'VERSION = "{version}"'),
        ("FILES = []", f"FILES = {json.dumps(names)}"),
    ):
        if before not in code:
            raise SystemExit(f"service-worker.js has no {before}")
        code = code.replace(before, after)
    (DIST / "service-worker.js").write_text(code, "utf-8")


if __name__ == "__main__":
    ENGINE.mkdir(parents=True)
    compiled_libraries()
    python_code()
    demo_report()
    offline_copy()
    size = sum(file.stat().st_size for file in DIST.rglob("*") if file.is_file())
    print(f"{DIST.name}: {size / 1e6:.0f} MB")
