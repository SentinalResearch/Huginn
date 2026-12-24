# Huginn's terminal, step 3 of 3: runs the person's own .zshrc, then adds two small things:
# invisible marks around each command, and a shorter coloured prompt if theirs is the macOS default.
# From here on ZDOTDIR is the person's again, so .zlogin and any zsh they start are untouched.
if [[ -n "$HUGINN_USER_ZDOTDIR" ]]; then ZDOTDIR="$HUGINN_USER_ZDOTDIR"; else unset ZDOTDIR; fi
# macOS's /etc/zshrc ran while ZDOTDIR was Huginn's folder, and put the history file there.
if [[ "$HISTFILE" == "$HUGINN_ZDOTDIR"/* ]]; then HISTFILE="${ZDOTDIR:-$HOME}/.zsh_history"; fi
if [[ -f "${ZDOTDIR:-$HOME}/.zshrc" ]]; then . "${ZDOTDIR:-$HOME}/.zshrc"; fi
unset HUGINN_ZDOTDIR HUGINN_USER_ZDOTDIR

# The marks are "\e]4861;…\a": terminals that don't know the number ignore them. Read by
# src/modules/terminal/screenMarks.ts. "start": a command begins. "end;<exit code>": it finished.
__huginn_running=
__huginn_command_starts() { __huginn_running=1; printf '\e]4861;start\a' }
__huginn_before_prompt() {
  local code=$?
  if [[ -n "$__huginn_running" ]]; then __huginn_running=; printf '\e]4861;end;%s\a' "$code"; fi
  # The macOS default prompt, "you@Your-Mac folder %", becomes "folder %": the folder in blue, and
  # the % red after a command that failed. Checked every time, because conda puts "(env) " before
  # it later on. Any prompt the person chose themselves has other text and is left alone.
  PROMPT="${PROMPT/\%n@\%m \%1~ \%#/%B%F{blue\}%1~%f%b %(?.%F{green\}.%F{red\})%#%f}"
}
autoload -Uz add-zsh-hook
add-zsh-hook preexec __huginn_command_starts
add-zsh-hook precmd __huginn_before_prompt
