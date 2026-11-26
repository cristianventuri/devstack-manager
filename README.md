# DevStack Manager 🚀

Gerenciador de projetos Node.js e containers Docker no navegador: cards com todos os scripts, terminais de verdade e **stacks**, grupos de projetos, containers e comandos que sobem e descem juntos, na ordem que você definir.

A interface está em português, inglês e espanhol (sem escolha, vale o `LANG` do sistema) e tem tema escuro, claro ou do sistema.

## 🛠️ Instalação

1. **Requisitos:** Node.js **22 ou superior**, `bash` e, para a aba Docker, o `docker` no `PATH`. Linux.
2. **Localização:** coloque a pasta `devstack-manager` dentro da pasta onde estão os projetos que você quer gerenciar.
   - Exemplo: `/home/usuario/projetos/devstack-manager`
3. **Registre o comando global** (uma vez), dentro da pasta do projeto:

   ```bash
   npm link
   ```

4. **Pronto:** de qualquer terminal, rode

   ```bash
   devstack
   ```

   O servidor sobe em segundo plano e abre `http://devstack.localhost:4747` no navegador, listando os projetos da pasta pai do `devstack-manager` (ou de outra pasta: `devstack <pasta>`).

### O que o `devstack` faz antes de subir

- **Dependências:** roda `npm install` na raiz e em `web/` quando falta algum pacote ou quando o `package.json`/lockfile mudou desde a última instalação (por exemplo, depois de um `git pull`).
- **Módulo nativo:** o `node-pty` é compilado para uma versão do Node; se você trocou de versão (nvm), ele é recompilado automaticamente.
- **Interface:** compila a interface web na primeira execução e sempre que o código dela mudou.

Se o DevStack Manager já estiver rodando, o comando pergunta se ele deve **continuar rodando** (abre o navegador; é o padrão, basta Enter) ou **parar** (encerra o servidor e os processos iniciados por ele). Sem terminal interativo, só abre o navegador.
O comando informa o PID do servidor, que pode ser encerrado com `kill <PID>`. O log fica em `~/.cache/devstack-manager/devstack.log` (`tail -f ~/.cache/devstack-manager/devstack.log` para acompanhar).
Os processos vivem no servidor: fechar ou recarregar a aba não derruba nada. Encerrar o servidor encerra os processos iniciados por ele (containers continuam).

Para rodar em primeiro plano, use `npm start` na pasta do projeto; nesse modo, `Ctrl+C` encerra o servidor.

Depois de atualizar o DevStack Manager (`git pull`), reinicie o servidor: a interface avisa quando o servidor em execução está desatualizado.

---

## 🧱 Stacks

- **Criar:** botão `+ Nova` na lateral, ou arraste um card para a área "Solte aqui para criar uma nova stack". A cor pode ser uma das sugeridas ou qualquer outra (seletor de cor ou hex).
- **Ordenar as stacks:** arraste pela alça (⋮⋮) à esquerda do nome da stack; a ordem fica salva.
- **Adicionar projeto:** arraste o card do projeto para a stack e escolha o script (já vem sugerido `start:dev`/`dev`/`start`).
- **Versão do Node por projeto na stack:** se o projeto não tem `.nvmrc`/`.node-version`, o diálogo do item mostra o campo "Versão do Node nesta stack" (ex.: `16`, `22.11.0`, `lts/iron`). Ela é ativada com nvm/fnm quando a stack roda o script, no **Install** da stack e nos comandos da stack na pasta do projeto. Vazio = Node padrão da máquina; se o projeto ganhar um `.nvmrc`, ele tem prioridade. Versão não instalada gera um aviso no terminal e o script roda com o Node padrão.
- **Adicionar container:** na aba Docker, arraste o card. Containers do docker-compose sobem com `docker compose up -d <serviço>` (dependências incluídas).
- **Comandos avulsos:** menu `⋯` da stack → "Adicionar comando" (ex.: `npx prisma generate`).
- **Ordem dos itens e espera:** arraste o item pela alça para reordenar. Cada item pode aguardar uma porta abrir ou um texto aparecer no log antes do próximo.
- **Reiniciar um item:** passe o mouse sobre o item e clique em ↻ para reiniciar só ele (o processo do script/comando ou o container), sem mexer no resto da stack. Se o item caiu ou falhou, ele sobe de novo. Itens compartilhados são reiniciados para todas as stacks que os usam.
- **Parar:** para os processos e containers da stack, exceto o que outra stack **no ar** ainda usa (menu `⋯` → "Parar inclusive compartilhados" força).
- Ficam salvas em `~/.config/devstack-manager/stacks.json`; dá para exportar/importar pelo menu `⋯`.

### Itens compartilhados entre stacks

Itens que aparecem em mais de uma stack ganham o selo 🔗 (violeta quando a outra stack está no ar).

- **Mesmo projeto e script** já rodando: é reaproveitado, nunca sobe duas vezes. O "aguardar" do item ainda vale (porta/texto no log).
- **Mesmo projeto com outro script** subido por **outra stack** (ex.: `start:dev` × `start:debug`): não sobe de novo; o item aparece como "rodando com start:dev".
- **Scripts diferentes do mesmo projeto na mesma stack** (ex.: `start:debug` + `start:hook`): sobem os dois.
- Scripts iniciados à mão pelo card (ex.: `test:watch`) nunca bloqueiam nem são derrubados pela stack.
- **Porta já ocupada fora do DevStack Manager** (projeto rodando no VS Code, por exemplo): a stack não sobe outra instância e avisa no log.
- **Containers:** duas stacks subindo o mesmo container ao mesmo tempo executam um único `compose up`.

## 📦 Cards de projeto

Todos os scripts do `package.json` com ▶/■, versão do Node (`.nvmrc`), branch, porta detectada e os botões **Pull**, **Install** (npm/yarn/pnpm conforme o lockfile, já com o Node do `.nvmrc`), **Porta** (mata o processo da porta) e **Shell**.
Projetos sem `.nvmrc` aparecem com o aviso "sem .nvmrc" (filtro no topo); clicando no aviso dá para criar o arquivo.

## 🐳 Docker

A aba Docker lista todos os containers (rodando primeiro), com iniciar/parar, reiniciar, logs, shell e remover, além das ações globais (iniciar todos, parar todos, remover parados).

## ⚙️ Configurações (⚙ no topo)

- **Geral:** tema escuro, claro ou do sistema, e idioma (português, inglês, espanhol). O tema vale também para os terminais.
- **Pastas monitoradas:** adicione/remova pastas; cada subpasta com `package.json` vira um projeto. Com mais de uma pasta, os cards são agrupados por origem. A primeira é a pasta principal: terminais livres e comandos sem projeto abrem nela. Na primeira execução vem sugerida a pasta pai do `devstack-manager` (ou a passada em `devstack <pasta>`).
- **Projetos avulsos:** adicione uma pasta de projeto específica (ex.: `~/trabalho/minha-api`).
- **Visibilidade:** oculte projetos da listagem (também pelo ícone 👁 no card). Projetos ocultos continuam funcionando nas stacks.
- Nomes repetidos entre pastas recebem a pasta pai como prefixo (ex.: `trabalho/api` e `pessoal/api`).
- Pastas, projetos, ocultos, idioma e tema ficam salvos em `~/.config/devstack-manager/config.json`.

## 🖥️ Terminais

- Agrupados por stack na coluna "Terminais" (Todos, uma entrada por stack, Avulsos). Iniciar uma stack já mostra o grupo dela.
- Interativos: digite comandos, responda prompts (inclusive menus com setas/filtro de CLIs interativas), `Ctrl+C` interrompe.
- Consultas que os programas fazem ao terminal (posição do cursor, cor de fundo) são respondidas pelo servidor, uma vez só, mesmo com a aba fechada ou várias abas do navegador abertas.
- `Ctrl+C` com texto selecionado copia; `Ctrl+V` cola; `Ctrl+Shift+F` busca.
- Botão **Copiar** copia a seleção ou o terminal inteiro (sem códigos de cor).
- Painel **Erros**: exceptions, stack traces e erros de build detectados automaticamente, com "Copiar" e "Contexto" (inclui as linhas anteriores).

## ⌨️ Atalhos

`Ctrl+K` busca · `` Ctrl+` `` mostra/esconde os terminais · `Esc` limpa a busca.
As bordas da lateral de stacks, da coluna de grupos, do painel de erros e a altura dos terminais podem ser arrastadas (duplo clique volta ao padrão).

## 🔧 Variáveis de ambiente

| Variável | Padrão | Uso |
|---|---|---|
| `DEVSTACK_PORT` | `4747` | Porta do servidor (sempre só em `127.0.0.1`) |
| `DEVSTACK_HOST` | `devstack.localhost` | Nome aberto no navegador; `localhost` e `127.0.0.1` também funcionam. Nomes `*.localhost` já apontam para a máquina; outros precisam de uma entrada `127.0.0.1` no `/etc/hosts` |
| `DEVSTACK_NO_OPEN` | — | `1` para não abrir o navegador |

Para usar a URL sem porta (`http://devstack.localhost`), rode com `DEVSTACK_PORT=80`. O Linux só deixa usuário comum abrir a porta 80 depois de liberar as portas baixas uma vez:

```bash
echo 'net.ipv4.ip_unprivileged_port_start=80' | sudo tee /etc/sysctl.d/99-devstack-port-80.conf
sudo sysctl --system
```

## 👩‍💻 Desenvolvendo

```bash
npm run dev         # API em :4747, liberada para a interface do Vite
npm run dev:web     # interface com hot reload em http://devstack.localhost:5173
npm run build:web   # gera web/dist (o que o devstack serve)
```

Estrutura: `server/` (API HTTP + WebSocket, sessões de terminal com node-pty, execução das stacks), `src/` (utilitários compartilhados: i18n, leitura de projetos, docker, shell) e `web/` (React + Vite + Tailwind).
