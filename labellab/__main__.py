import argparse
import os
import sys

from labellab import server


def main() -> None:
    # pythonw / windowed .exe have no console: make print() harmless.
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w")
    ap = argparse.ArgumentParser(prog="labellab", description="Label Lab for Phomemo M02")
    ap.add_argument("--port", type=int, default=server.DEFAULT_PORT, help="local HTTP port")
    ap.add_argument("--no-window", action="store_true", help="don't open the app window")
    ap.add_argument("--stay", action="store_true", help="keep running after the window closes")
    a = ap.parse_args()
    server.run(a.port, window=not a.no_window, idle_exit=not a.stay and not a.no_window)


if __name__ == "__main__":
    main()
