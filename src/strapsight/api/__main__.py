"""Start the app with `uv run strapsight`."""

import os

import uvicorn

from strapsight.api.app import Mode, create_app, prepare_demo


def mode_from_environment() -> Mode:
    """Return the private mode only if asked for exactly. Anything else is the demo."""
    return "private" if os.environ.get("STRAPSIGHT_MODE") == "private" else "demo"


def main() -> None:
    """Serve the app on this computer only, unless another address is configured."""
    mode = mode_from_environment()
    host = os.environ.get("STRAPSIGHT_HOST", "127.0.0.1")
    port = int(os.environ.get("STRAPSIGHT_PORT", "8000"))
    if mode == "demo":
        prepare_demo()
    print(f"Strapsight, {mode} mode: http://localhost:{port}", flush=True)
    uvicorn.run(create_app(mode), host=host, port=port, access_log=False, log_level="warning")


if __name__ == "__main__":
    main()
