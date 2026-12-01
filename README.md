# Atlas Boreal

Jogo de estratégia no mapa-múndi.

## Jogar online

Inicie o servidor com `npm start` e abra o endereço exibido no terminal. Para jogar em rede, use um endereço que os convidados também consigam acessar.

Escolha **Online → Criar sala**. O lobby abre com o seu lugar reservado. Compartilhe o convite e use **Adicionar computador** ou **Remover computador** para ajustar a mesa. Cada convidado entra ao confirmar a própria cor. Para entregar o controle da sala, selecione a pessoa em **Novo anfitrião** e clique em **Passar o comando**. Com 3 a 6 participantes, o anfitrião pode clicar em **Começar partida**.

Ao iniciar seu turno, o aviso de reforços mostra quem jogou desde a sua última vez, quais territórios você perdeu e com quais exércitos passou a fazer fronteira.

## Publicar no GitHub

1. Crie um repositório vazio no GitHub, por exemplo `atlas-boreal`.
2. Dentro desta pasta, rode:

```
git init -b main
git add .
git commit -m "Versão inicial"
git remote add origin https://github.com/SEU-USUARIO/atlas-boreal.git
git push -u origin main
```

3. No repositório, vá em **Settings → Pages** e, em *Build and deployment*, escolha **GitHub Actions**.

A cada `git push` na branch `main`, o site é atualizado sozinho.

Observação: o modo online (salas) precisa do `server.js` rodando em um servidor Node. O GitHub Pages só serve arquivos estáticos, então ali funcionam as partidas contra computadores e a partida local.
