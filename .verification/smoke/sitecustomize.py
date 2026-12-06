import os
from pathlib import Path
from koi.adapters import project_mount
project_mount.scan_roots = lambda: (Path(os.environ["RESEARCHOS_SMOKE_ROOT"]).resolve(),)
