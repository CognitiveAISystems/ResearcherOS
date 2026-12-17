"""Commit messages for Git operations initiated by ResearcherOS."""
import re

KOI_EMAIL = "370163333+koi-research-agent@users.noreply.github.com"
KOI_TRAILER = f"Co-authored-by: Koi-Agent <{KOI_EMAIL}>"


def with_koi_coauthor(message: str) -> str:
    text = message.rstrip()
    _, separator, footer = text.rpartition("\n\n")
    lines = footer.splitlines()
    if separator and lines and all(re.match(r"^[\w-]+:\s+", line) for line in lines):
        if any(line.lower().startswith("co-authored-by:") and
               line.lower().endswith(f"<{KOI_EMAIL}>") for line in lines):
            return message
        return f"{text}\n{KOI_TRAILER}"
    return f"{text}\n\n{KOI_TRAILER}"
