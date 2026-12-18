#!/usr/bin/env python3
"""Session docs: a SQLite index of their YAML frontmatter, and a validator.

The fleet's master copy (sertantai-hub devkit/sessions/session_index.py). Every
repo keeps an identical copy at scripts/maintenance/session_index.py, and
devkit/drift.sh (INDEX) checks it against this one. A repo's differences go in
scripts/maintenance/session-index.conf, never in the code. Merged 2026-11-29
from the hub's, sif's and legal's copies (lineage: fractalaw, legal, sif, hub).

The markdown is the source of truth and is committed. sessions.db is derived,
rebuilt from scratch on every run, and gitignored.

Usage:
    scripts/maintenance/session_index.py                     # rebuild .claude/sessions/sessions.db
    scripts/maintenance/session_index.py --check             # validate every session doc
    scripts/maintenance/session_index.py --check F ...       # validate these files (pre-commit)
    scripts/maintenance/session_index.py --versions          # each version line and its sessions
    scripts/maintenance/session_index.py --root DIR --db F   # another repo, another database
    scripts/maintenance/session_index.py --archive [--archive-days N] [--paths FOLDER ...]
                         # git mv sessions closed over N days ago (or any closed one under
                         # the named folders) to archive/<folder>/, then rebuild

session-index.conf (optional; key=value lines, # comments; an unknown key is an error):
    format_start=YYYY-MM-DD    docs named <date>-<slug>.md from before this date with no
                               frontmatter are legacy: indexed from the filename, not checked
    feedback_registers=PATH... registers (YAML frontmatter: sources, items) loaded into the
                               feedback tables, with commits linked by `Feedback:` trailers
    max_lines=N                warn when an open session doc's body passes N lines

--check rules: `session`, `status` and `opened` are required, and `closed` and
`outcome` once closed; status, outcome and type come from the lists below;
`topics` must be slugs in devkit/knowledge/topics.conf (this repo's devkit/, else
$SERTANTAI_HUB, else ~/Desktop/sertantai-hub; skipped with a note if none is
found). Docs under archive/ are history: indexed, never checked.

Version lines (session `2026-12-01-roadmap-versioning`; devkit/versions/README.md):
the roadmaps in .claude/versions/vX.Y.md are indexed into `versions`, and --check
validates them (`version` quoted "X.Y" matching the file name, `status` from
VERSION_STATUSES, `opened`; at most one `active`). A session's optional
`version: "X.Y"` must name a line that has a file, when the repo has .claude/versions/.

Query, e.g.:
    sqlite3 .claude/sessions/sessions.db "select id, status, outcome from sessions order by opened"
"""

import argparse
import json
import os
import re
import sqlite3
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

try:
    import yaml
except ModuleNotFoundError:
    # Bluefin (and other atomic Fedoras): the image's /usr/bin/python3 ships PyYAML, but a
    # Homebrew python3 earlier on PATH doesn't. Re-run under the image's Python once.
    if Path(sys.executable).resolve() != Path("/usr/bin/python3").resolve() and Path("/usr/bin/python3").exists():
        os.execv("/usr/bin/python3", ["/usr/bin/python3", *sys.argv])
    sys.exit(f"{Path(sys.argv[0]).name}: needs PyYAML (Fedora: python3-pyyaml; Debian/Ubuntu: python3-yaml; "
             f"or pip install pyyaml); {sys.executable} has none")

STATUSES = {"active", "pending", "suspended", "closed"}
OUTCOMES = {"success", "partial", "failed", "deferred"}
TYPES = {"review", "bugfix", "feature", "ops", "meta"}
VERSION_STATUSES = {"planned", "active", "released", "closed"}
VERSION_LINE = re.compile(r"^\d+\.\d+$")
VERSION_FILE = re.compile(r"^v(\d+\.\d+)\.md$")

LEGACY_NAME = re.compile(r"^(\d{4}-\d{2}-\d{2})-(.+)\.md$")
FENCE = re.compile(r"^---\s*\n(.*?)\n---\s*\n", re.DOTALL)
CONF_KEYS = {"format_start", "feedback_registers", "max_lines"}

SCHEMA = """
CREATE TABLE sessions (
    id TEXT PRIMARY KEY, path TEXT NOT NULL, subdir TEXT, title TEXT NOT NULL, type TEXT,
    status TEXT NOT NULL, outcome TEXT, opened TEXT, closed TEXT, plan TEXT, issue TEXT,
    topics TEXT, summary TEXT, version TEXT
);
CREATE TABLE versions (
    version TEXT PRIMARY KEY, path TEXT NOT NULL, title TEXT, status TEXT NOT NULL, opened TEXT,
    target TEXT, releases TEXT, milestone TEXT
);
CREATE TABLE decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id),
    what TEXT NOT NULL, why TEXT, result TEXT
);
CREATE TABLE lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id),
    title TEXT NOT NULL, detail TEXT, tag TEXT
);
CREATE TABLE metrics (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id),
    key TEXT NOT NULL, value TEXT NOT NULL
);
CREATE TABLE artifacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id),
    path TEXT NOT NULL
);
CREATE TABLE dependencies (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id),
    direction TEXT NOT NULL, target TEXT NOT NULL
);
CREATE TABLE bugs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id),
    pattern TEXT NOT NULL, category TEXT, module TEXT, affected INTEGER, fix TEXT, step TEXT,
    status TEXT DEFAULT 'open'
);
CREATE TABLE feedback (
    id TEXT PRIMARY KEY, source TEXT, source_from TEXT, received TEXT, kind TEXT, touches TEXT,
    point TEXT, status TEXT, response TEXT, response_doc TEXT
);
CREATE TABLE feedback_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, feedback_id TEXT NOT NULL, commit_hash TEXT NOT NULL,
    date TEXT, subject TEXT, via TEXT NOT NULL, UNIQUE (feedback_id, commit_hash)
);
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_sessions_opened ON sessions(opened);
CREATE INDEX idx_sessions_version ON sessions(version);
CREATE INDEX idx_lessons_tag ON lessons(tag);
CREATE INDEX idx_dependencies_direction ON dependencies(direction);
CREATE INDEX idx_bugs_status ON bugs(status);
CREATE INDEX idx_bugs_module ON bugs(module);
CREATE INDEX idx_bugs_step ON bugs(step);

-- A bug is open only if no session has marked the same pattern "fixed". The pattern
-- text is the bug's identity; a bug moved to another session (status "moved") is
-- listed there, not here.
CREATE VIEW open_bugs AS
SELECT b.* FROM bugs b
WHERE b.status = 'open'
  AND NOT EXISTS (SELECT 1 FROM bugs b2 WHERE b2.pattern = b.pattern AND b2.status = 'fixed');
"""
TABLES = ("sessions", "versions", "decisions", "lessons", "metrics", "artifacts", "dependencies", "bugs",
          "feedback", "feedback_links")


# -- Settings ---------------------------------------------------------------------------------

def load_conf(root: Path, path: Path | None = None) -> dict:
    """The repo's scripts/maintenance/session-index.conf; exits on an unknown key or a bad value."""
    conf = {"format_start": None, "feedback_registers": [], "max_lines": None}
    path = path or root / "scripts" / "maintenance" / "session-index.conf"
    if not path.exists():
        return conf
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = line.split("#", 1)[0].strip()
        if not line:
            continue
        key, sep, value = (s.strip() for s in line.partition("="))
        if not sep or key not in CONF_KEYS:
            sys.exit(f"{path}:{n}: not a setting (known: {', '.join(sorted(CONF_KEYS))}): {line}")
        if key == "format_start":
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                sys.exit(f"{path}:{n}: format_start must be YYYY-MM-DD")
            conf[key] = value
        elif key == "max_lines":
            if not value.isdigit():
                sys.exit(f"{path}:{n}: max_lines must be a number")
            conf[key] = int(value)
        else:
            conf[key] = value.replace(",", " ").split()
    return conf


def topics_conf(root: Path) -> Path:
    """The fleet's topic vocabulary: this repo's devkit/ (the hub), else sertantai-hub's."""
    own = root / "devkit" / "knowledge" / "topics.conf"
    if own.exists():
        return own
    hub = os.environ.get("SERTANTAI_HUB") or str(Path.home() / "Desktop" / "sertantai-hub")
    return Path(hub) / "devkit" / "knowledge" / "topics.conf"


_VOCAB: dict[Path, set[str] | None] = {}


def vocabulary(root: Path) -> set[str] | None:
    """The topic slugs, or None when topics.conf can't be found (the topics check is skipped)."""
    conf = topics_conf(root)
    if conf not in _VOCAB:
        _VOCAB[conf] = None if not conf.exists() else {
            ln.split("#", 1)[0].split()[0] for ln in conf.read_text(encoding="utf-8").splitlines()
            if ln.split("#", 1)[0].strip()}
        if _VOCAB[conf] is None:
            print(f"  note: {conf} not found; topics not checked", file=sys.stderr)
    return _VOCAB[conf]


# -- Reading docs -----------------------------------------------------------------------------

class FrontmatterError(Exception):
    pass


def frontmatter(text: str) -> dict:
    """The YAML between the leading --- fences; raises FrontmatterError."""
    match = FENCE.match(text)
    if not match:
        raise FrontmatterError("no --- frontmatter at the top")
    try:
        data = yaml.safe_load(match.group(1))
    except yaml.YAMLError as e:
        raise FrontmatterError(f"YAML does not parse: {' '.join(str(e).split())}") from e
    if not isinstance(data, dict):
        raise FrontmatterError("frontmatter is not a mapping")
    return data


def is_session_doc(path: Path) -> bool:
    return path.suffix == ".md" and path.name != "README.md"


def in_archive(path: Path) -> bool:
    return "/.claude/sessions/archive/" in "/" + path.as_posix()


def legacy_date(path: Path, text: str, conf: dict) -> str | None:
    """The opened date of a pre-format doc with no frontmatter (before format_start), else None."""
    m = LEGACY_NAME.match(path.name)
    if conf["format_start"] and m and m.group(1) < conf["format_start"] and not text.startswith("---"):
        return m.group(1)
    return None


def problems(fm: dict, root: Path) -> list[str]:
    """What's missing or wrong for the session format (.claude/sessions/README.md)."""
    out = [f"missing `{k}`" for k in ("session", "status", "opened") if not fm.get(k)]
    status = fm.get("status")
    if status and status not in STATUSES:
        out.append(f"status `{status}` is not one of {sorted(STATUSES)}")
    if status == "closed":
        out += [f"closed session missing `{k}`" for k in ("closed", "outcome") if not fm.get(k)]
    if fm.get("outcome") and fm["outcome"] not in OUTCOMES:
        out.append(f"outcome `{fm['outcome']}` is not one of {sorted(OUTCOMES)}")
    if fm.get("type") and fm["type"] not in TYPES:
        out.append(f"type `{fm['type']}` is not one of {sorted(TYPES)}")
    out += shape_problems(fm)
    out += session_version_problems(fm, root)
    topics = fm.get("topics")
    if topics is not None:
        if not isinstance(topics, list) or not all(isinstance(t, str) for t in topics):
            out.append("`topics` must be a list of slugs")
        else:
            vocab = vocabulary(root)
            if vocab is not None:
                out += [f"topic `{t}` is not in devkit/knowledge/topics.conf" for t in topics if t not in vocab]
    return out


HINT = " (an unquoted ': ' makes YAML read a mapping: quote the item)"


def versions_dir(root: Path) -> Path:
    return root / ".claude" / "versions"


def session_version_problems(fm: dict, root: Path) -> list[str]:
    """A session's optional `version`: a quoted "X.Y" naming a line in .claude/versions/."""
    if "version" not in fm or fm["version"] is None:
        return []
    v = fm["version"]
    if not isinstance(v, str):
        return [f"`version` must be a quoted \"X.Y\" string (YAML read {v!r} as a {type(v).__name__})"]
    if not VERSION_LINE.match(v):
        return [f"`version` `{v}` is not X.Y"]
    vdir = versions_dir(root)
    if vdir.is_dir() and not (vdir / f"v{v}.md").exists():
        return [f"`version` {v} has no roadmap .claude/versions/v{v}.md"]
    return []


def version_problems(path: Path, fm: dict) -> list[str]:
    """What's missing or wrong in a roadmap file (devkit/versions/README.md)."""
    out = [f"missing `{k}`" for k in ("version", "status", "opened") if not fm.get(k)]
    m = VERSION_FILE.match(path.name)
    if not m:
        out.append("a roadmap file is named vX.Y.md")
    v = fm.get("version")
    if v is not None and not isinstance(v, str):
        out.append(f"`version` must be a quoted \"X.Y\" string (YAML read {v!r} as a {type(v).__name__})")
    elif v and m and v != m.group(1):
        out.append(f"`version` {v} doesn't match the file name {path.name}")
    status = fm.get("status")
    if status and status not in VERSION_STATUSES:
        out.append(f"status `{status}` is not one of {sorted(VERSION_STATUSES)}")
    if fm.get("releases") is not None and not (
            isinstance(fm["releases"], list) and all(isinstance(r, str) for r in fm["releases"])):
        out.append("`releases` must be a list of tags (e.g. [v0.2.0])")
    return out


def is_version_doc(path: Path) -> bool:
    return path.suffix == ".md" and path.parent.name == "versions" and path.parent.parent.name == ".claude"


def check_versions(paths: list[Path], whole: bool, root: Path) -> int:
    """Validate roadmap files; with `whole`, also that at most one line is active."""
    bad, active = 0, []
    for path in paths:
        try:
            fm = frontmatter(path.read_text(encoding="utf-8"))
            issues = version_problems(path, fm)
            if fm.get("status") == "active":
                active.append(path.name)
        except FrontmatterError as e:
            issues = [str(e)]
        for issue in issues:
            print(f"{path}: {issue}", file=sys.stderr)
        bad += bool(issues)
    if whole and len(active) > 1:
        print(f"{versions_dir(root)}: {len(active)} lines are active ({', '.join(active)}); "
              "a repo has one", file=sys.stderr)
        bad += 1
    return bad


def shape_problems(fm: dict) -> list[str]:
    """Lists whose items YAML read as something else; the index drops those items."""
    out = []
    for key in ("decisions", "lessons", "artifacts", "depends_on", "enables", "bugs"):
        value = fm.get(key)
        if value is None:
            continue
        if not isinstance(value, list):
            out.append(f"`{key}` must be a list")
            continue
        for n, item in enumerate(value, 1):
            if key == "decisions":
                bad = not (isinstance(item, dict) and item.get("what"))
                want = "a mapping with `what`"
            elif key == "bugs":
                bad = not (isinstance(item, dict) and item.get("pattern"))
                want = "a mapping with `pattern`"
            elif key == "lessons":
                bad = not (isinstance(item, str) or (isinstance(item, dict) and item.get("title")))
                want = "a string or a mapping with `title`"
            else:
                bad = not isinstance(item, str)
                want = "a string"
            if bad:
                out.append(f"`{key}` item {n} is not {want}" + (HINT if isinstance(item, dict) else ""))
    return out


def check(paths: list[Path], root: Path, conf: dict) -> int:
    """Print `path: problem` lines; return 1 if any doc has a problem."""
    bad = check_versions([p for p in paths if is_version_doc(p)], False, root)
    for path in paths:
        if is_version_doc(path) or not is_session_doc(path) or in_archive(path):
            continue
        text = path.read_text(encoding="utf-8")
        if legacy_date(path, text, conf):
            continue
        try:
            issues = problems(frontmatter(text), root)
        except FrontmatterError as e:
            issues = [str(e)]
        for issue in issues:
            print(f"{path}: {issue}", file=sys.stderr)
        bad += bool(issues)
    return 1 if bad else 0


# -- Building the index -----------------------------------------------------------------------

def as_text(value) -> str | None:
    return None if value is None else " ".join(str(value).split())


def as_list(value) -> list:
    return value if isinstance(value, list) else []


def index_session(conn, path: Path, sessions: Path, root: Path, conf: dict) -> str:
    """Index one doc; returns "indexed", "legacy", "skipped" (no frontmatter) or "error"."""
    sid = path.relative_to(sessions).with_suffix("").as_posix()
    rel = path.relative_to(root).as_posix()
    parts = path.relative_to(sessions).parts
    subdir = parts[0] if len(parts) > 1 else None
    text = path.read_text(encoding="utf-8")
    opened = legacy_date(path, text, conf)
    if opened:
        title = LEGACY_NAME.match(path.name).group(2).replace("-", " ")
        conn.execute("INSERT INTO sessions (id, path, subdir, title, status, opened) VALUES (?,?,?,?,?,?)",
                     (sid, rel, subdir, title, "legacy", opened))
        return "legacy"
    try:
        fm = frontmatter(text)
    except FrontmatterError as e:
        print(f"  WARN: {rel}: {e}", file=sys.stderr)
        return "skipped" if not FENCE.match(text) else "error"
    if not in_archive(path):
        for issue in problems(fm, root):
            print(f"  WARN: {rel}: {issue}", file=sys.stderr)
    topics = fm.get("topics")
    conn.execute(
        "INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (sid, rel, subdir, as_text(fm.get("session")) or sid, as_text(fm.get("type")),
         as_text(fm.get("status")) or "unknown", as_text(fm.get("outcome")), as_text(fm.get("opened")),
         as_text(fm.get("closed")), as_text(fm.get("plan")), as_text(fm.get("issue")),
         json.dumps(topics) if isinstance(topics, list) else None, as_text(fm.get("summary")),
         fm["version"] if isinstance(fm.get("version"), str) else None),
    )
    for d in as_list(fm.get("decisions")):
        if isinstance(d, dict) and d.get("what"):
            conn.execute("INSERT INTO decisions (session_id, what, why, result) VALUES (?,?,?,?)",
                         (sid, as_text(d["what"]), as_text(d.get("why")), as_text(d.get("result"))))
    for item in as_list(fm.get("lessons")):
        if isinstance(item, dict) and item.get("title"):
            row = (as_text(item["title"]), as_text(item.get("detail")), as_text(item.get("tag")))
        elif isinstance(item, str):
            row = (as_text(item), None, None)
        else:
            continue
        conn.execute("INSERT INTO lessons (session_id, title, detail, tag) VALUES (?,?,?,?)", (sid, *row))
    metrics = fm.get("metrics")
    for key, value in (metrics.items() if isinstance(metrics, dict) else []):
        conn.execute("INSERT INTO metrics (session_id, key, value) VALUES (?,?,?)",
                     (sid, str(key), json.dumps(value) if isinstance(value, (dict, list)) else str(value)))
    for a in as_list(fm.get("artifacts")):
        if isinstance(a, str):
            conn.execute("INSERT INTO artifacts (session_id, path) VALUES (?,?)", (sid, as_text(a)))
    for direction in ("depends_on", "enables"):
        for target in as_list(fm.get(direction)):
            if isinstance(target, str):
                conn.execute("INSERT INTO dependencies (session_id, direction, target) VALUES (?,?,?)",
                             (sid, direction, as_text(target)))
    for b in as_list(fm.get("bugs")):
        if isinstance(b, dict) and b.get("pattern"):
            conn.execute(
                "INSERT INTO bugs (session_id, pattern, category, module, affected, fix, step, status) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (sid, b.get("pattern", ""), b.get("category"), b.get("module"), b.get("affected"),
                 b.get("fix"), b.get("step"), b.get("status", "open")))
    return "indexed"


def git(root: Path, *args: str) -> str:
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True, cwd=root).stdout


def index_feedback(conn, root: Path, registers: list[str]) -> bool:
    """Load the feedback registers and link commits (the register's `changes` lists, and
    `Feedback:` commit trailers). Returns False if a register doesn't parse."""
    ok = True
    register_links = []
    for rel in registers:
        path = root / rel
        if not path.exists():
            print(f"  WARN: feedback register {rel} not found", file=sys.stderr)
            continue
        try:
            fm = frontmatter(path.read_text(encoding="utf-8"))
        except FrontmatterError as e:
            print(f"  WARN: {rel}: {e}", file=sys.stderr)
            ok = False
            continue
        sources = {s["id"]: s for s in as_list(fm.get("sources")) if isinstance(s, dict) and "id" in s}
        for it in as_list(fm.get("items")):
            src = sources.get(it.get("source"), {})
            conn.execute(
                "INSERT INTO feedback VALUES (?,?,?,?,?,?,?,?,?,?)",
                (it["id"], it.get("source"), src.get("from"), str(src.get("received") or ""),
                 it.get("kind"), json.dumps(it.get("touches") or []), as_text(it.get("point")) or "",
                 it.get("status"), as_text(it.get("response")) or None, it.get("response_doc")))
            register_links += [(it["id"], str(h)) for h in as_list(it.get("changes"))]
    try:
        out = git(root, "log", "--all", "--date=short",
                  "--format=%H%x1f%ad%x1f%s%x1f%(trailers:key=Feedback,valueonly,separator=%x2C)%x1e")
    except (subprocess.CalledProcessError, FileNotFoundError):
        out = ""
    for rec in out.split("\x1e"):
        parts = rec.strip().split("\x1f")
        if len(parts) != 4 or not parts[3].strip():
            continue
        h, d, subj, ids = parts
        for fid in filter(None, re.split(r"[,\s]+", ids.strip())):
            conn.execute("INSERT OR IGNORE INTO feedback_links (feedback_id, commit_hash, date, subject, via) "
                         "VALUES (?,?,?,?,?)", (fid, h, d, subj, "trailer"))
    for fid, h in register_links:
        try:
            full, d, subj = git(root, "log", "-1", "--format=%H%x1f%ad%x1f%s", "--date=short", h).strip().split("\x1f")
        except (subprocess.CalledProcessError, ValueError, FileNotFoundError):
            full, d, subj = h, None, None
        cur = conn.execute("UPDATE feedback_links SET via = 'register+trailer' "
                           "WHERE feedback_id = ? AND commit_hash = ?", (fid, full))
        if cur.rowcount == 0:
            conn.execute("INSERT INTO feedback_links (feedback_id, commit_hash, date, subject, via) "
                         "VALUES (?,?,?,?,?)", (fid, full, d, subj, "register"))
    return ok


def warn_if_long(path: Path, sessions: Path, max_lines: int):
    """Warn when an open doc's body (frontmatter excluded) passes max_lines."""
    if in_archive(path):
        return
    text = path.read_text(encoding="utf-8")
    try:
        if frontmatter(text).get("status") == "closed":
            return
    except FrontmatterError:
        pass
    lines = FENCE.sub("", text, count=1).count("\n")
    if lines > max_lines:
        print(f"  WARN: {path.relative_to(sessions)} is {lines} lines (> {max_lines}): "
              "move round logs to report files or split the session", file=sys.stderr)


def build(root: Path, db: Path, conf: dict) -> int:
    sessions = root / ".claude" / "sessions"
    if not sessions.is_dir():
        print(f"Sessions directory not found: {sessions}", file=sys.stderr)
        return 1
    db.unlink(missing_ok=True)
    conn = sqlite3.connect(db)
    conn.executescript(SCHEMA)
    tally = {"indexed": 0, "legacy": 0, "skipped": 0, "error": 0}
    for path in sorted(sessions.rglob("*.md")):
        if not is_session_doc(path):
            continue
        tally[index_session(conn, path, sessions, root, conf)] += 1
        if conf["max_lines"]:
            warn_if_long(path, sessions, conf["max_lines"])
    nversions = index_versions(conn, root)
    feedback_ok = index_feedback(conn, root, conf["feedback_registers"]) if conf["feedback_registers"] else True
    conn.commit()
    counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in TABLES}
    conn.close()
    print(f"Indexed {tally['indexed'] + tally['legacy']} sessions into {db} ({tally['legacy']} legacy, "
          f"{tally['skipped']} without frontmatter, {tally['error']} that don't parse), "
          f"and {nversions} version lines")
    for table, count in counts.items():
        print(f"  {table}: {count}")
    return 1 if tally["error"] or not feedback_ok else 0


def index_versions(conn, root: Path) -> int:
    """Index .claude/versions/*.md (warning on problems); returns how many were indexed."""
    vdir = versions_dir(root)
    paths = sorted(vdir.glob("*.md")) if vdir.is_dir() else []
    n = 0
    for path in paths:
        rel = path.relative_to(root).as_posix()
        try:
            fm = frontmatter(path.read_text(encoding="utf-8"))
        except FrontmatterError as e:
            print(f"  WARN: {rel}: {e}", file=sys.stderr)
            continue
        for issue in version_problems(path, fm):
            print(f"  WARN: {rel}: {issue}", file=sys.stderr)
        m = VERSION_FILE.match(path.name)
        version = fm["version"] if isinstance(fm.get("version"), str) else (m.group(1) if m else path.stem)
        title = next((ln[2:].strip() for ln in FENCE.sub("", path.read_text(encoding="utf-8"), count=1)
                      .splitlines() if ln.startswith("# ")), None)
        releases = fm.get("releases")
        conn.execute("INSERT OR REPLACE INTO versions VALUES (?,?,?,?,?,?,?,?)",
                     (version, rel, title, as_text(fm.get("status")) or "unknown", as_text(fm.get("opened")),
                      as_text(fm.get("target")), json.dumps(releases) if isinstance(releases, list) else None,
                      as_text(fm.get("milestone"))))
        n += 1
    return n


def show_versions(db: Path) -> int:
    """Print each version line, then its sessions by status (from a built index)."""
    if not db.exists():
        print(f"No index at {db}: run without --versions first", file=sys.stderr)
        return 1
    conn = sqlite3.connect(db)
    lines = conn.execute("SELECT version, status, title, releases FROM versions").fetchall()
    lines.sort(key=lambda r: tuple(int(x) for x in r[0].split(".")) if VERSION_LINE.match(r[0]) else (0,))
    tagged = {r[0] for r in lines}
    if not lines:
        print("No version lines (.claude/versions/ is empty or missing).")
    for version, status, title, releases in lines:
        rel = ", ".join(json.loads(releases)) if releases else ""
        rel = rel or "none"
        print(f"v{version}  {status}  (releases: {rel})  {title or ''}".rstrip())
        rows = conn.execute("SELECT id, status FROM sessions WHERE version = ? ORDER BY opened, id",
                            (version,)).fetchall()
        by: dict[str, list[str]] = {}
        for sid, st in rows:
            by.setdefault(st, []).append(sid)
        for st in ("active", "pending", "suspended", "closed"):
            if by.get(st):
                print(f"  {st} ({len(by[st])}): " + ", ".join(by.pop(st)))
        for st, ids in by.items():
            print(f"  {st} ({len(ids)}): " + ", ".join(ids))
        if not rows:
            print("  no sessions")
    orphans = [r[0] for r in conn.execute("SELECT DISTINCT version FROM sessions WHERE version IS NOT NULL")
               if r[0] not in tagged]
    if orphans:
        print("Sessions name lines with no roadmap: " + ", ".join(sorted(orphans)))
    conn.close()
    return 0


def archive_old_sessions(root: Path, days: int, paths: list[str] | None):
    """git mv sessions closed over `days` ago, or closed under a folder named in `paths` at any
    age, to archive/<folder>/<file>, so files of the same name never collide."""
    sessions = root / ".claude" / "sessions"
    cutoff = date.today() - timedelta(days=days)
    moved = []
    for path in sorted(sessions.rglob("*.md")):
        if not is_session_doc(path) or in_archive(path):
            continue
        try:
            fm = frontmatter(path.read_text(encoding="utf-8"))
        except FrontmatterError:
            continue
        if fm.get("status") != "closed":
            continue
        rel = path.relative_to(sessions)
        named = bool(paths) and rel.parts[0] in paths
        closed = fm.get("closed")
        if not named:
            if closed is None:
                continue
            closed_date = closed if isinstance(closed, date) else date.fromisoformat(str(closed))
            if closed_date >= cutoff:
                continue
        target = sessions / "archive" / rel
        if target.exists():
            print(f"  WARN: {target} exists, {rel} not archived", file=sys.stderr)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            subprocess.run(["git", "mv", str(path), str(target)], check=True, capture_output=True, cwd=root)
            moved.append((rel.as_posix(), target.relative_to(sessions).as_posix()))
        except subprocess.CalledProcessError as e:
            print(f"  WARN: git mv failed for {rel}: {e.stderr.decode()}", file=sys.stderr)
    if moved:
        print(f"Archived {len(moved)} sessions (closed before {cutoff}, or under {paths}):")
        for src, dst in moved:
            print(f"  {src} -> {dst}")
    else:
        print(f"No sessions to archive (cutoff: closed before {cutoff})")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2],
                        help="the repo root (default: this script's repo)")
    parser.add_argument("--db", type=Path, help="the database (default: <root>/.claude/sessions/sessions.db)")
    parser.add_argument("--conf", type=Path,
                        help="the settings file (default: <root>/scripts/maintenance/session-index.conf)")
    parser.add_argument("--check", action="store_true", help="validate instead of building (exit 1 on a problem)")
    parser.add_argument("--versions", action="store_true", help="list each version line and its sessions, after a build")
    parser.add_argument("--archive", action="store_true", help="archive old closed sessions via git mv, then build")
    parser.add_argument("--archive-days", type=int, default=30, help="the archive cutoff in days (default 30)")
    parser.add_argument("--paths", nargs="+", help="with --archive: folders whose closed sessions go at any age")
    parser.add_argument("files", nargs="*", type=Path, help="with --check: the files to validate")
    args = parser.parse_args()
    root = args.root.resolve()
    conf = load_conf(root, args.conf)
    if args.check:
        if args.files:
            return check(args.files, root, conf)
        vdir = versions_dir(root)
        bad = check(sorted((root / ".claude" / "sessions").rglob("*.md")), root, conf)
        vbad = check_versions(sorted(vdir.glob("*.md")) if vdir.is_dir() else [], True, root)
        return 1 if bad or vbad else 0
    if args.archive:
        archive_old_sessions(root, args.archive_days, args.paths)
    db = args.db or root / ".claude" / "sessions" / "sessions.db"
    if args.versions:
        rc = build(root, db, conf)
        return show_versions(db) or rc
    return build(root, db, conf)


if __name__ == "__main__":
    sys.exit(main())
