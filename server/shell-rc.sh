# rcfile dos terminais "Shell" do DevStack Manager: carrega o ~/.bashrc e ativa o Node do .nvmrc da pasta.
[ -f ~/.bashrc ] && . ~/.bashrc
if ! command -v nvm >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; fi

if [ -f .nvmrc ] && command -v nvm >/dev/null 2>&1; then
  nvm use >/dev/null 2>&1 && echo "Node $(node -v) (.nvmrc)"
elif { [ -f .nvmrc ] || [ -f .node-version ]; } && command -v fnm >/dev/null 2>&1; then
  fnm use >/dev/null 2>&1 && echo "Node $(node -v) (fnm)"
fi
