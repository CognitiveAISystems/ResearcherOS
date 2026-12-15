"""Run on the training host: python3 track-training.py LOG_DIR COMMAND [ARGS...]."""
import os
from pathlib import Path
import signal
import subprocess
import sys


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    folder = Path(sys.argv[1]).expanduser()
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / ".researcheros-status"

    def write(state):
        tmp = target.with_name(target.name + "." + str(os.getpid()))
        tmp.write_text(state + "\n", encoding="ascii")
        tmp.replace(target)

    try:
        process = subprocess.Popen(sys.argv[2:])
    except OSError:
        write("failed")
        raise
    def forward(sig, frame):
        process.send_signal(sig)
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, forward)
    while True:
        try:
            write("running")
        except OSError:
            print("Cannot update ResearcherOS status", file=sys.stderr)
        try:
            code = process.wait(timeout=30)
            break
        except subprocess.TimeoutExpired:
            continue
    state = "finished" if code == 0 else "cancelled" if code in (-15, -2, 130, 143) else "failed"
    write(state)
    return code if code >= 0 else 128 - code


if __name__ == "__main__":
    sys.exit(main())
