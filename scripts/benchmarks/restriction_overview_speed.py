"""One-off benchmark and identity proof for the faster restriction overview (2026-12-01).

``analyze_restriction`` used to validate the whole sequence for every site it
analyzed (quadratic). This script runs the former code (commit df5f144, checked
out into a temporary Git worktree) and the current code on *E. coli* segments
and on the whole genome, each in its own child process with a time limit, and
compares the SHA-256 of the canonical JSON of the complete output. A former run
that does not finish within the limit is reported as such.

Usage (from the project folder; the genome is the one cached by genome_scale.py)::

    python scripts/benchmarks/restriction_overview_speed.py
    python scripts/benchmarks/restriction_overview_speed.py --sizes 20000 150000 --limit 900

The numbers depend on the machine (docs/BENCHMARKS.md).
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GENOME = ROOT / ".cache" / "benchmarks" / "NC_000913.3.fasta"
FORMER_COMMIT = "df5f144"
START = 1_000_000

CHILD = """
import hashlib, json, sys, time
from pathlib import Path
sys.path.insert(0, ".")
from analyses.restriction import analyze_restriction
lines = Path(sys.argv[1]).read_text().splitlines()
genome = "".join(line.strip() for line in lines if not line.startswith(">"))
size, topology = int(sys.argv[2]), sys.argv[3]
sequence = genome if size >= len(genome) else genome[{start}:{start} + size]
begin = time.time()
result = analyze_restriction(sequence, None, topology)
elapsed = time.time() - begin
digest = hashlib.sha256(json.dumps(result, sort_keys=True, default=str).encode()).hexdigest()
print(json.dumps({{"length": len(sequence), "seconds": round(elapsed, 2), "sha256": digest,
                  "sites": len(result["restriction_map"])}}))
""".format(start=START)


def run(cwd, size, topology, limit):
    try:
        done = subprocess.run([sys.executable, "-c", CHILD, str(GENOME), str(size), topology],
                              cwd=cwd, capture_output=True, text=True, timeout=limit)
    except subprocess.TimeoutExpired:
        return {"seconds": None, "note": f"did not finish within {limit // 60} minutes"}
    if done.returncode != 0:
        return {"seconds": None, "note": done.stderr.strip().splitlines()[-1]}
    return json.loads(done.stdout.strip().splitlines()[-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--sizes", type=int, nargs="+", default=[20_000, 50_000, 150_000, 1_000_000, 10**9],
                        help="segment lengths from E. coli position 1,000,000; 10**9 means the whole genome")
    parser.add_argument("--topologies", nargs="+", default=["linear", "circular"])
    parser.add_argument("--limit", type=int, default=900, help="seconds per former-code run")
    parser.add_argument("--new-limit", type=int, default=1800, help="seconds per current-code run")
    args = parser.parse_args()
    if not GENOME.exists():
        sys.exit(f"{GENOME} is missing: run scripts/benchmarks/genome_scale.py once to cache it")

    with tempfile.TemporaryDirectory() as temp:
        former_tree = Path(temp) / "former"
        subprocess.run(["git", "worktree", "add", "--detach", str(former_tree), FORMER_COMMIT],
                       cwd=ROOT, check=True, capture_output=True)
        try:
            print(f"{'bp':>10} {'topology':<9} {'former':>14} {'current':>9}  result")
            for size in args.sizes:
                for topology in args.topologies:
                    new = run(ROOT, size, topology, args.new_limit)
                    old = run(former_tree, size, topology, args.limit)
                    if old["seconds"] is None:
                        verdict = old["note"]
                    else:
                        verdict = "identical" if old["sha256"] == new.get("sha256") else "DIFFERENT"
                    length = new.get("length", size)
                    former = f"{old['seconds']} s" if old["seconds"] is not None else "-"
                    current = f"{new['seconds']} s" if new.get("seconds") is not None else new.get("note", "-")
                    print(f"{length:>10} {topology:<9} {former:>14} {current:>9}  {verdict}", flush=True)
        finally:
            subprocess.run(["git", "worktree", "remove", "--force", str(former_tree)], cwd=ROOT,
                           capture_output=True)


if __name__ == "__main__":
    start = time.time()
    main()
    print(f"total {time.time() - start:.0f} s")
