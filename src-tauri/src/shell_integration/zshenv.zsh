# Huginn's terminal, step 1 of 3: zsh reads this file first (see shell_integration.rs).
# It runs the person's own .zshenv, exactly as zsh would have, then points zsh back at this folder.
# HUGINN_ZDOTDIR is this folder. HUGINN_USER_ZDOTDIR is where the person's files are ("" = home).
if [[ -n "$HUGINN_USER_ZDOTDIR" ]]; then ZDOTDIR="$HUGINN_USER_ZDOTDIR"; else unset ZDOTDIR; fi
if [[ -f "${ZDOTDIR:-$HOME}/.zshenv" ]]; then . "${ZDOTDIR:-$HOME}/.zshenv"; fi
# Their .zshenv may have moved their other files (ZDOTDIR=~/.config/zsh is common).
HUGINN_USER_ZDOTDIR="$ZDOTDIR"
ZDOTDIR="$HUGINN_ZDOTDIR"
