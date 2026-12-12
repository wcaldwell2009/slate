"""Keeps the private GitHub copy of this project in step with every device Will works from (his Mac and his Windows
PC), so he can pick up anywhere at any moment without asking Claude to check. Installed by the connect-pc skill.
Claude Code runs it through two hooks in .claude/settings.json, which is in the repo, so every copy of the project
runs them.

    github_sync.py check    on each message Will sends
    github_sync.py push     each time Claude finishes a reply
    github_sync.py setup    once per device: this copy's git uses the repo owner's gh login, whichever is active

`check` looks on GitHub for changes made on another device. New commits on main come in when that's a plain
fast-forward; anything else (main moved on both sides, other branches with new work) is left alone and described to
Claude, which sorts it out and tells Will. It also notices commits that reached this copy some other way since
Claude last looked, such as the Mac pulling on the PC over SSH. `push` sends Claude back once to commit anything left
over, then uploads the commits, unless they hold a value saved in .env, a gh login token, something shaped like a
key, or Will's personal email: those never go up. The secrets are read from the machine as it runs and never
written down or printed.

It only acts on Will's own devices: ones where gh holds a login for the account that owns the repo. On anyone
else's copy it does nothing.

Standard library only, and Python 3.9 or later (a Mac's own python3 is 3.9). It always exits 0 and prints the JSON
Claude Code reads: a GitHub problem never stops Will's message or Claude's reply.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env"                           # this copy's settings; the secret ones must never go up
ENV_EXAMPLE = ROOT / ".env.example"                # in the repo: a value that's also here is a default, not a secret
SECRET_NAME = re.compile(r"KEY|TOKEN|SECRET|PASS|CLIENT_ID|CRED|COOKIE", re.IGNORECASE)
CLAUDE_CONFIG = Path.home() / ".claude.json"       # Claude Code's own settings, with the email it's signed in as
GH_HOSTS = (Path(os.environ["APPDATA"], "GitHub CLI", "hosts.yml") if os.environ.get("APPDATA")
            else Path.home() / ".config" / "gh" / "hosts.yml")
FETCH_TIMEOUT = 30
PUSH_TIMEOUT = 90
LISTED = 8                                         # most commits, files or problems named in one note
OK_MARK = "leak-check: ok"                         # a line with this skips the key-shape test (not the others)
SEEN = "github_sync_seen"                          # in .git: the commit this copy was at when Claude last looked
RULE = ("Will's rule: once this message is handled, if it matters for the project, add a line to "
        "\"Recent messages\" in PICKUP.md (what Will said or asked, what you did or answered; never a password, key "
        "or personal detail). Put anything else new in PICKUP.md (decisions and milestones in CLAUDE.md too) and "
        "commit; the upload to GitHub runs when you finish.")
SHAPES = [                                         # what keys and tokens look like; no pattern matches its own text
    ("an Anthropic key", r"sk-ant-[A-Za-z0-9_-]{20,}"),
    ("a GitHub token", r"\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}"),
    ("an AWS key", r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    ("a Google key or token",
     r"AIza[0-9A-Za-z_-]{35}|\bya29\.[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{20,}|\b1//[0-9A-Za-z_-]{30,}"),
    ("a Cloudflare Access client ID", r"\b[0-9a-f]{32}\.access\b"),
    ("a DigitalOcean token", r"\bdo[opr]_v1_[a-f0-9]{40,}"),
    ("a private key", r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
]


class Repo:
    """Git in one folder, never asking for a password (a prompt would hang the hook)."""

    def __init__(self, root: Path):
        self.root = Path(root)

    def git(self, *args: str, timeout: float = 30) -> tuple[bool, str]:
        """(worked, output); the error instead when git fails or takes too long."""
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
        try:
            p = subprocess.run(["git", "-C", str(self.root), *args], capture_output=True, text=True,
                               encoding="utf-8", errors="replace", timeout=timeout, env=env)
        except (OSError, subprocess.TimeoutExpired) as e:
            return False, f"git {args[0]}: {e}"
        return p.returncode == 0, (p.stdout if p.returncode == 0 else p.stderr or p.stdout).rstrip()

    def out(self, *args: str) -> str:
        worked, text = self.git(*args)
        return text if worked else ""

    def ok(self, *args: str) -> bool:
        return self.git(*args)[0]

    def count(self, commits: str) -> int:
        text = self.out("rev-list", "--count", commits)
        return int(text) if text.isdigit() else 0

    def subjects(self, commits: str) -> str:
        """The commits' first lines, quoted, newest first."""
        lines = self.out("log", "--format=%s", commits).splitlines()
        more = len(lines) - LISTED
        return "; ".join(f'"{s}"' for s in lines[:LISTED]) + (f" and {more} more" if more > 0 else "")

    def ready(self) -> bool:
        """A git repo with an origin to keep in step with (outside a repo this fails too)."""
        return self.ok("remote", "get-url", "origin")

    def owner(self) -> str:
        """The GitHub account origin belongs to ("" when origin isn't on GitHub)."""
        found = re.search(r"github\.com[:/]+([^/\s]+)/", self.out("remote", "get-url", "origin"))
        return found.group(1) if found else ""

    def branch(self) -> str:
        """The branch checked out, or "" when there isn't one."""
        return self.out("symbolic-ref", "--short", "-q", "HEAD")

    def state(self) -> SimpleNamespace:
        """One look at the work tree: the branch ("" when there isn't one), its upstream, how far it's ahead and
        behind that (None when unknown), and the paths with changes not committed."""
        state = SimpleNamespace(branch="", upstream="", ahead=None, behind=None, changes=[])
        for line in self.out("status", "--porcelain=v2", "--branch").splitlines():
            if line.startswith("# branch.head "):
                head = line.removeprefix("# branch.head ")
                state.branch = "" if head == "(detached)" else head
            elif line.startswith("# branch.upstream "):
                state.upstream = line.removeprefix("# branch.upstream ")
            elif line.startswith("# branch.ab "):
                ahead, behind = line.removeprefix("# branch.ab ").split()
                state.ahead, state.behind = int(ahead.lstrip("+")), int(behind.lstrip("-"))
            elif line[:2] in ("1 ", "2 ", "u ", "? "):    # changed, renamed, unmerged, new: the path comes last
                fields = {"1": 8, "2": 9, "u": 10, "?": 1}[line[0]]
                state.changes.append(line.split(" ", fields)[-1].split("\t")[0])
        return state

    def has(self, ref: str) -> bool:
        return self.ok("rev-parse", "--verify", "-q", f"{ref}^{{commit}}")

    def contains(self, ref: str, commit: str) -> bool:
        """Whether ref already has commit in it."""
        return self.ok("merge-base", "--is-ancestor", commit, ref)

    def busy(self) -> bool:
        """A merge, rebase, cherry-pick or revert is half done."""
        git_dir = self.out("rev-parse", "--absolute-git-dir")
        return bool(git_dir) and any(Path(git_dir, name).exists() for name in
                                     ("MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "REVERT_HEAD"))

    def head(self) -> str:
        return self.out("rev-parse", "-q", "--verify", "HEAD")

    def _seen_file(self) -> Path | None:
        git_dir = self.out("rev-parse", "--absolute-git-dir")
        return Path(git_dir, SEEN) if git_dir else None

    def seen(self) -> str:
        """The commit this copy was at when Claude last looked ("" the first time)."""
        path = self._seen_file()
        try:
            return path.read_text(encoding="utf-8").strip() if path else ""
        except OSError:
            return ""

    def mark_seen(self) -> None:
        """Remember where this copy is now, so commits that reach it some other way show up at the next check."""
        path, head = self._seen_file(), self.head()
        if path and head:
            try:
                path.write_text(head + "\n", encoding="utf-8")
            except OSError:
                pass                                     # the next check just can't tell what came in meanwhile


def check(repo: Repo) -> str:
    """A note for Claude on what GitHub has that this copy didn't. There's always one (so Claude knows the check
    ran), except outside a repo with an origin."""
    if not repo.ready():
        return ""
    notes = _arrived(repo)
    worked, error = repo.git("fetch", "--prune", "--quiet", "origin", timeout=FETCH_TIMEOUT)
    if worked:
        notes += _sync_main(repo) + _other_branches(repo)
    else:
        notes.append(f"GitHub check: couldn't reach GitHub ({_first_line(error)}), so changes made on another device "
                     "may be missing here.")
    repo.mark_seen()
    return "\n".join(notes or ["GitHub check: no changes from other devices."]) + "\n" + RULE


def _arrived(repo: Repo) -> list[str]:
    """Commits that reached this copy since Claude last looked, other than through this check: pulled over SSH
    from another device, or made in a reply that was cut short before the upload ran."""
    seen, head = repo.seen(), repo.head()
    if not seen or not head or seen == head:
        return []
    if not repo.has(seen) or not repo.contains(head, seen):
        return [f"GitHub check: this copy's history changed since your last message (it's at {head[:7]} now, not "
                f"{seen[:7]}). Look at `git log` to see what happened, and tell Will if it matters."]
    files = repo.out("diff", "--name-only", seen, head).splitlines()
    return [f"GitHub check: {repo.count(f'{seen}..{head}')} commit(s) reached this copy since your last message "
            "without this check bringing them in (pulled from another device over SSH, perhaps, or made in a reply "
            f"cut short): {repo.subjects(f'{seen}..{head}')}. Files: {_names(files)}. If they're new to you, tell "
            f"Will briefly what came in.{_heads_up(files)}"]


def _heads_up(files: list[str]) -> str:
    note = ""
    if {"CLAUDE.md", "PICKUP.md"} & set(files):
        note += " CLAUDE.md or PICKUP.md changed: read them again before replying."
    if {"package.json", "package-lock.json", "requirements.txt", "pyproject.toml"} & set(files):
        note += " The dependencies changed: install them again in this copy before running the project."
    return note


def _sync_main(repo: Repo) -> list[str]:
    counts = repo.out("rev-list", "--left-right", "--count", "refs/remotes/origin/main...refs/heads/main").split()
    if len(counts) != 2:
        return []                                        # no main here or on GitHub
    new, unsent = int(counts[0]), int(counts[1])
    if not new:
        return ([f"GitHub check: {unsent} commit(s) on this device aren't on GitHub yet; they go up when you finish."]
                if unsent else [])
    came = repo.subjects("refs/heads/main..refs/remotes/origin/main")
    if unsent:
        return [f"GitHub check: main moved on both sides. GitHub has {new} commit(s) from another device ({came}), "
                f"and this device has {unsent} not uploaded yet. Run `git pull --rebase` on main, settle any conflict, "
                "check it, and tell Will what came in."]
    files = repo.out("diff", "--name-only", "refs/heads/main", "refs/remotes/origin/main").splitlines()
    if repo.branch() == "main":
        worked, error = repo.git("merge", "--ff-only", "--quiet", "refs/remotes/origin/main")
    else:
        worked, error = repo.git("update-ref", "-m", "github_sync: fast-forward to GitHub", "refs/heads/main",
                                 repo.out("rev-parse", "refs/remotes/origin/main"),
                                 repo.out("rev-parse", "refs/heads/main"))
    if not worked:
        return [f"GitHub check: GitHub has {new} new commit(s) on main from another device ({came}), but they "
                f"couldn't come in by themselves ({_first_line(error)}). Put aside what's in the way, run "
                "`git pull --ff-only`, and tell Will what came in."]
    return [f"GitHub check: brought in {new} commit(s) made on another device: {came}. Files: {_names(files)}. "
            f"Tell Will briefly what came in.{_heads_up(files)}"]


def _other_branches(repo: Repo) -> list[str]:
    names = [n for n in repo.out("for-each-ref", "--format=%(refname:strip=3)", "refs/remotes/origin").splitlines()
             if n not in ("HEAD", "main")]
    if not names:
        return []
    main = "refs/heads/main" if repo.has("refs/heads/main") else "refs/remotes/origin/main"
    notes = []
    for name in names:
        remote = f"refs/remotes/origin/{name}"
        if repo.contains(main, remote):
            continue
        if repo.has(f"refs/heads/{name}") and repo.contains(f"refs/heads/{name}", remote):
            continue                                     # this device's own branch, already uploaded
        notes.append(f"GitHub check: branch `{name}` on GitHub has work that isn't in main, probably from another "
                     f"device (Claude Code on the web works on `claude/...` branches): "
                     f"{repo.subjects(f'{main}..{remote}')}. Look at it, tell Will, and merge it into main if he "
                     "wants it (run the tests first if it changes code).")
    return notes


def push(repo: Repo, again: bool, guard: Guard | None = None) -> dict:
    """The Stop hook's answer. {} lets Claude finish; a block sends Claude back with the reason, once: when Claude
    is already back (again=True), a problem only goes to Will as a short note. Either way this reply's own commits
    count as seen, so the next check doesn't report them as arrivals."""
    if not repo.ready():
        return {}
    try:
        return _push(repo, again, guard)
    finally:
        repo.mark_seen()


def _push(repo: Repo, again: bool, guard: Guard | None) -> dict:
    state = repo.state()
    if not state.branch:
        return {}
    if state.changes and repo.busy():
        return _stop(again, "A merge or rebase is half done, so nothing can go up to GitHub. Finish it (or abort it), "
                            "then finish your reply.",
                     "GitHub wasn't updated: a merge is half done. Claude will sort it out with your next message.")
    if state.changes and not again:
        return {"decision": "block", "reason": (
            "GitHub isn't up to date yet (Will's rule: update it after every message). Not committed: "
            f"{_names(state.changes)}. If Will told you anything new, put it in PICKUP.md first (decisions in "
            "CLAUDE.md too). Then commit what belongs in the project, with the usual trailer, and git-ignore or "
            "delete anything that doesn't. The upload runs when you finish.")}
    if state.upstream == f"origin/{state.branch}" and state.ahead is not None:
        base = f"refs/remotes/origin/{state.branch}"
        if state.behind:
            return _stop(again, f"GitHub's {state.branch} has {state.behind} commit(s) this device doesn't, probably from "
                                f"another device ({repo.subjects(f'HEAD..{base}')}). Run `git pull --rebase`, settle "
                                "any conflict, check it and tell Will what came in, then finish (the upload runs then).",
                         "GitHub wasn't updated: it has changes from another device that need bringing in first. "
                         "Claude will sort it out with your next message.")
        if not state.ahead:
            return {}
    else:                                                # a branch GitHub doesn't have yet
        base = "refs/remotes/origin/main"
        if not repo.has(base) or not repo.count(f"{base}..HEAD"):
            return {}
    problems = (guard or Guard.from_this_device(repo.owner())).scan(repo, base)
    if problems:
        return _stop(again, "Nothing went up to GitHub: these commits hold something that must never go there: "
                            f"{_names(problems)}. Take it out of every commit that isn't on GitHub yet (for example "
                            f"`git reset --soft {base.removeprefix('refs/remotes/')}`, fix the files and commit "
                            "again), never upload it, and tell Will only what kind of thing it was, never the text.",
                     "GitHub wasn't updated: a change looks like it holds a key or a personal detail. Claude will "
                     "clean it up with your next message.")
    worked, error = repo.git("push", "--quiet", "-u", "origin", "HEAD", timeout=PUSH_TIMEOUT)
    if worked:
        return {}
    if re.search(r"rejected|fetch first|non-fast-forward", error):
        return _stop(again, f"GitHub turned the upload down because it has newer commits ({_first_line(error)}). "
                            "Run `git pull --rebase`, check it and tell Will what came in, then finish.",
                     "GitHub wasn't updated: it has changes from another device that need bringing in first. "
                     "Claude will sort it out with your next message.")
    return {"systemMessage": "Couldn't update GitHub just now (no connection?). It'll try again after your next "
                             "message."}


def _stop(again: bool, reason: str, note: str) -> dict:
    return {"systemMessage": note} if again else {"decision": "block", "reason": reason}


class Guard:
    """What must never go up to GitHub, and how to spot it on a line of text."""

    def __init__(self, values=(), personal=()):
        self.values = [(label, value) for label, value in values if value]     # exact text: saved keys, tokens
        self.personal = [(label, re.compile(rx, re.IGNORECASE)) for label, rx in personal]
        self.shapes = [(label, re.compile(rx)) for label, rx in SHAPES]

    @classmethod
    def from_this_device(cls, owner: str = "") -> Guard:
        values = [(f"the saved {name}", value) for name, value in saved_values()]
        logins = gh_logins()
        values += [("a GitHub login token", token) for token in gh_tokens(logins)]
        return cls(values, personal_patterns(claude_email(), logins, owner))

    def problems(self, line: str) -> list[str]:
        found = [label for label, value in self.values if value in line]
        found += [label for label, rx in self.personal if rx.search(line)]
        if OK_MARK not in line:
            found += [label for label, rx in self.shapes if rx.search(line)]
        return list(dict.fromkeys(found))

    def scan(self, repo: Repo, base: str) -> list[str]:
        """'<where>: <what>' for each problem in the commits after base, each one on its own, so something
        added and then taken out again still counts. Never the text itself."""
        found = []
        for where, line in outgoing(repo, base):
            found += [f"{where}: {what}" for what in self.problems(line) if f"{where}: {what}" not in found]
        return found


def outgoing(repo: Repo, base: str) -> list[tuple[str, str]]:
    """(where, text) for every line the commits after base add, and every line of their messages."""
    log = repo.out("log", "--no-color", "--no-ext-diff", "--unified=0", "-p", "--format=%x1e%h%n%B%x1f",
                   f"{base}..HEAD")
    lines = []
    for chunk in log.split("\x1e")[1:]:
        head, _, diff = chunk.partition("\x1f")
        sha, _, message = head.partition("\n")
        lines += [(f"the message of commit {sha}", text) for text in message.splitlines() if text.strip()]
        path, number = "?", 0
        for text in diff.splitlines():
            if text.startswith("+++ "):
                path = text[6:] if text.startswith("+++ b/") else text[4:]
            elif text.startswith("@@"):
                found = re.search(r"\+(\d+)", text)
                number = int(found.group(1)) if found else 0
            elif text.startswith("+"):
                lines.append((f"{path} line {number}", text[1:]))
                number += 1
    return lines


def saved_values(path: Path = ENV_FILE, example: Path = ENV_EXAMPLE) -> list[tuple[str, str]]:
    """(name, text) for each secret saved in .env: the settings whose name says key, token, secret, password or
    client ID. Short values, and values .env.example also has (defaults), are left out."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []
    try:
        defaults = example.read_text(encoding="utf-8")
    except OSError:
        defaults = ""
    found = []
    for name, value in re.findall(r"(?m)^[ \t]*(?:export[ \t]+)?([A-Za-z0-9_]+)[ \t]*=[ \t]*(.*?)[ \t]*$", text):
        value = value.strip("'\"")
        if SECRET_NAME.search(name) and len(value) >= 8 and not re.search(r"\s", value) and value not in defaults:
            found.append((name, value))
    return found


def gh_logins(path: Path = GH_HOSTS) -> set[str]:
    """The GitHub logins gh holds on this device, from its hosts file (only the names): each host's active `user`
    and every name listed under its `users`."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return set()
    logins, users_at, names_at = set(), None, None
    for line in lines:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        indent = len(line) - len(line.lstrip())
        if users_at is not None and indent > users_at:
            names_at = indent if names_at is None else names_at
            found = re.match(r"\s*([^\s:#]+):", line)
            if found and indent == names_at:
                logins.add(found.group(1))
            continue
        users_at = names_at = None
        if re.match(r"\s+users:\s*$", line):
            users_at = indent
        else:
            found = re.match(r"\s+user:\s*(\S+)\s*$", line)
            if found:
                logins.add(found.group(1))
    return logins


def gh_tokens(logins) -> list[str]:
    """Each login's token, straight from gh (kept in memory only)."""
    tokens = []
    for login in sorted(logins):
        try:
            p = subprocess.run(["gh", "auth", "token", "--user", login], capture_output=True, text=True, timeout=15)
        except (OSError, subprocess.TimeoutExpired):
            continue
        if p.returncode == 0 and p.stdout.strip():
            tokens.append(p.stdout.strip())
    return tokens


def claude_email(path: Path = CLAUDE_CONFIG) -> str:
    """The email Claude Code is signed in with on this device (Will's own), or ""."""
    try:
        account = json.loads(path.read_text(encoding="utf-8")).get("oauthAccount")
    except (OSError, ValueError, AttributeError):
        return ""
    return str(account.get("emailAddress") or "") if isinstance(account, dict) else ""


def personal_patterns(email: str, logins, owner: str = "") -> list[tuple[str, str]]:
    """Will's personal email, and every GitHub login on this device except the repo owner's, as patterns. The
    owner's name is all over the repo already (its own address), so neither it nor a piece of it counts."""
    found, owner = [], owner.lower()
    if "@" in email:
        local = email.split("@")[0]
        found.append(("Will's personal email", re.escape(email)))
        found += [("part of Will's personal email", re.escape(part))
                  for part in dict.fromkeys([local, local.rstrip("0123456789")])
                  if len(part) >= 6 and part.lower() not in owner]
    found += [("another GitHub account's name", rf"(?<![A-Za-z0-9-]){re.escape(login)}(?![A-Za-z0-9-])")
              for login in sorted(logins) if login.lower() != owner]
    return found


def wills_device(repo: Repo) -> bool:
    """Whether this copy is on one of Will's own devices: gh holds a login for the account that owns the repo
    (or it's his Claude Code on the web). Anywhere else, such as a collaborator's copy, the hooks do nothing."""
    owner = repo.owner().lower()
    return bool(owner) and (owner in {login.lower() for login in gh_logins()}
                            or os.environ.get("CLAUDE_CODE_REMOTE") == "true")


def setup(repo: Repo) -> str:
    """Makes this copy's git sign in to GitHub as the repo's owner through gh, whichever gh login is active (set
    only in this copy's .git/config; no token is stored). Returns what it did, in a sentence."""
    owner, gh = repo.owner(), shutil.which("gh")
    if not owner:
        return "No GitHub origin here, so there's nothing to set up."
    if not gh:
        return "gh (the GitHub CLI) isn't installed here; install it and sign in as the repo's owner first."
    if owner.lower() not in {login.lower() for login in gh_logins()}:
        return f"gh has no login for {owner} on this device. Will signs in with `gh auth login`, then run this again."
    helper = ('!f() { test "$1" = get || exit 0; echo username=x-access-token; '
              f"echo \"password=$('{Path(gh).as_posix()}' auth token --user {owner})\"; }}; f")
    key = "credential.https://github.com.helper"
    if not (repo.ok("config", "--local", "--replace-all", key, "") and repo.ok("config", "--local", "--add", key, helper)):
        return "Couldn't write this copy's git settings."
    worked, error = repo.git("ls-remote", "--heads", "origin", timeout=FETCH_TIMEOUT)
    return (f"Set: this copy's git uses gh's {owner} login. GitHub answered." if worked else
            f"Set, but GitHub didn't answer ({_first_line(error)}). Over SSH on Windows that's expected (gh's logins "
            "are locked to the desktop); in a normal session, check `gh auth status`.")


def _names(items: list[str]) -> str:
    return ", ".join(items[:LISTED]) + (f" and {len(items) - LISTED} more" if len(items) > LISTED else "")


def _first_line(text: str) -> str:
    return next((line.strip() for line in text.splitlines() if line.strip()), "no details")[:200]


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    mode = args[0] if args else ""
    if mode == "setup":
        print(setup(Repo(ROOT)))
        return 0
    if mode not in ("check", "push"):
        print("Usage: github_sync.py check|push (Claude Code's hooks run these), or setup (once per device)",
              file=sys.stderr)
        return 0
    try:
        hook = json.loads(sys.stdin.read() or "{}") if sys.stdin and not sys.stdin.isatty() else {}
    except (OSError, ValueError):
        hook = {}
    again = isinstance(hook, dict) and bool(hook.get("stop_hook_active"))
    repo = Repo(ROOT)
    try:
        if not wills_device(repo):
            return 0
    except Exception:  # noqa: BLE001 - when in doubt, stay out of the way
        return 0
    try:
        if mode == "check":
            note = check(repo)
            answer = {"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": note}} if note else {}
        else:
            answer = push(repo, again)
    except Exception as e:  # noqa: BLE001 - a hook must never stop Will's message or Claude's reply
        problem = f"{type(e).__name__}: {e}"
        answer = ({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext":
                                          f"GitHub check failed ({problem}); check GitHub by hand.\n{RULE}"}}
                  if mode == "check" else
                  _stop(again, f"The GitHub upload failed ({problem}). Run scripts/github_sync.py push by hand to "
                               "see why, fix it or tell Will, then finish.",
                        "Couldn't update GitHub just now (the upload hit a snag). Claude will look at it with your "
                        "next message."))
    if answer:
        print(json.dumps(answer))
    return 0


if __name__ == "__main__":
    sys.exit(main())
