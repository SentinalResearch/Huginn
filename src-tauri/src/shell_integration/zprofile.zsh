# Huginn's terminal, step 2 of 3: runs the person's own .zprofile (Homebrew's PATH is usually there).
if [[ -n "$HUGINN_USER_ZDOTDIR" ]]; then ZDOTDIR="$HUGINN_USER_ZDOTDIR"; else unset ZDOTDIR; fi
if [[ -f "${ZDOTDIR:-$HOME}/.zprofile" ]]; then . "${ZDOTDIR:-$HOME}/.zprofile"; fi
HUGINN_USER_ZDOTDIR="$ZDOTDIR"
ZDOTDIR="$HUGINN_ZDOTDIR"
