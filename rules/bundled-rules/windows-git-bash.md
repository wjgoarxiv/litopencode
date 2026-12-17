---
description: How shell commands differ when OpenCode runs them through Git Bash on Windows.
alwaysApply: true
---

On Windows, shell commands run in Git Bash. Write paths in POSIX form with forward slashes (`/c/work/project`, not `C:\work\project`; your home folder is `~`); quote any path with spaces. `/tmp` is Git Bash's own folder, so put scratch files in the project. Use `NUL`-free redirects (`> /dev/null`), and do not rely on `sudo`, `chmod` modes or symlinks, which Windows ignores or refuses. Windows programs given a path argument may need `cygpath -w <path>`. Line endings may be CRLF: read `git config core.autocrlf` before judging a whole-file diff.
