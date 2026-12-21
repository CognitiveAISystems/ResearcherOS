#!/usr/bin/env python3
"""Read legacy state and compute check times. Scheduling belongs to ResearcherOS."""
import argparse
import math
from pathlib import Path


def next_due(origin, now):
    minutes = (now - origin) / 60
    offsets = [10, 20, 30, 40, 50, 60, 90, 120, 150, 180]
    for offset in offsets:
        if offset > minutes:
            return origin + offset * 60
    return origin + max(240, (math.floor(minutes / 60) + 1) * 60) * 60


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command')
    parser.add_argument('--state', type=Path, required=True)
    args = parser.parse_args()
    if args.command != 'status':
        parser.error('Use the ResearcherOS workflow graph in the original chat.')
    print(args.state.read_text())


if __name__ == '__main__':
    main()
