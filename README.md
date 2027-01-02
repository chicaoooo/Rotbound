# Rotbound — Preso à Podridão (v0.8)

Sobrevivência cooperativa em 3D, na primeira pessoa, com zombies, construção e crafting, para 1 a 4 jogadores em LAN ou pela internet.
Feito em JavaScript com **three.js** (3D), **Phaser 3** (vista de cima) e **Electron** (app de PC + rede local), como pede o documento de design.

## Como jogar

Precisas do [Node.js](https://nodejs.org) 22.12 ou mais recente. O primeiro `npm start` descarrega o Electron e demora um pouco mais.

```bash
npm install
npm start            # abre a app (Jogar / Entrar num jogo / Configurações)
```

Outras formas:

| Comando | O que faz |
|---|---|
| `npm run server -- --nome "O nosso mundo" --pass segredo` | Anfitrião sem janela (terminal). Joga-se no navegador em `http://IP:7777` |
| `npm run dev` | O mesmo e abre o navegador |
| `npm run dev:4 -- 3` | Abre 3 janelas do jogo ligadas a um anfitrião local (testes de multijogador) |
| `ROTBOUND_LAG=120 npm run dev:4` | Igual, a simular 120 ms de atraso de rede |
| `npm test` | Testes sem ecrã: cavernas, trocas, mapa gravado, voz, internet (com um router a fingir) e uma partida com 2 clientes |
| `npm run dist` | Cria o instalador (Windows/Linux/macOS) com electron-builder |

Opções do servidor: `--nome`, `--seed`, `--dificuldade facil|normal|dificil`, `--pass`, `--porta` (7777), `--max` (4), `--fogo-amigo`, `--hardcore`, `--sem-lan`, `--sem-gravar`, `--saves <pasta>`.

### LAN
- **Jogar**: escolhe ou cria um mundo. Em *Quem pode entrar*, escolhe *Amigos na rede local*. O mundo corre e grava no teu computador.
- **Convidar amigos**: no menu de pausa (Esc) vês o teu endereço, ou abres à rede local um mundo que começaste só para ti.
- **Entrar num jogo**: a lista mostra os jogos da rede local (broadcast UDP na porta 7778). Se não aparecer nada, escreve o endereço.
- Amigos sem a app podem entrar pelo navegador: `http://IP-do-anfitrião:7777`.
- Em LAN não é preciso abrir portas no router. Na primeira vez o Windows pode pedir autorização à firewall: aceita para redes privadas.

### Internet
O mundo continua a correr no teu computador: quando fechas o jogo, fecha para todos.

1. No menu de pausa (Esc), em **Convidar amigos**, escreve uma palavra-passe (pelo menos 4 caracteres) e carrega em **Abrir à internet**.
2. O jogo pede ao router para abrir a porta (UPnP) e mostra o endereço, por exemplo `85.1.2.3:7777`. Envia-o aos amigos com a palavra-passe.
3. Eles escrevem-no em **Entrar num jogo**, ou abrem `http://85.1.2.3:7777` no navegador.

Ao sair do mundo, a porta do router volta a fechar-se. Se o jogo disser que não conseguiu:
- **UPnP desligado**: liga-o no router ou encaminha à mão a porta TCP 7777 para o teu computador.
- **O teu operador partilha o IP (CGNAT)**: abrir portas não resolve. Usem o Radmin VPN ou o Tailscale e entrem com o IP que ele vos der, como se fosse LAN.

A ligação não é cifrada (nem o chat, nem a voz, nem a palavra-passe): não uses uma palavra-passe que tenhas noutro sítio e joga só com pessoas de confiança.

### Chat de voz
Mantém **F** para falar; todos os jogadores do mundo ouvem, como num rádio. Em Configurações → Som e voz escolhes *Premir para falar*, *Sempre ligado* ou *Desligado*, e o volume das vozes. Quem entra pelo navegador, por `http://`, ouve mas não consegue falar, porque o navegador só dá o microfone a páginas seguras: para falar é preciso a app.

### Controlos
Rato olhar · WASD andar · Shift correr · Espaço saltar · C esquivar · Clique esq. atacar/usar/comer · Clique dir. colocar bloco · E interagir (manter = reanimar) · R recarregar · 1–8 / roda barra rápida · B construção · Tab inventário/crafting/habilidades · M mapa · Q largar · G dar a um companheiro · T trocar com um companheiro · F falar (voz) · Enter chat · botão do meio marca um ponto · Z/X/N avisos rápidos · V Grito de Guerra · J missões · Esc pausa (solta o rato) · F11 ecrã inteiro.

As teclas mudam-se em **Configurações → Teclas**.

### Debaixo de água e pesca
- **Nadar e mergulhar**: na água funda nadas à superfície. **E** mergulha até ao fundo do lago; lá em baixo nadas para onde olhas e **Espaço** sobe. Ao chegares ao cimo, voltas à superfície.
- **Ar**: sem equipamento tens cerca de 35 segundos. A máscara deixa ver mais longe, as garrafas dão mais ar e as barbatanas nadam mais depressa. As fendas com bolhas enchem o ar.
- **Ruínas e naufrágios**: os naufrágios têm caixotes; as ruínas têm um enigma (lanternas, estátuas ou símbolos) que abre a câmara do tesouro. Há santuários iguais em algumas grutas.
- **Pescar**: com uma cana na mão, clica para lançar. Quando a boia mergulhar, clica outra vez. O isco e as canas melhores encurtam a espera e trazem peixes mais raros.

### Tempo, acontecimentos e quintas
- **Tempo**: a chuva apaga as fogueiras ao relento (põe-nas debaixo de telha ou entre duas paredes), rega a horta, abafa o barulho e faz o peixe morder mais. Na trovoada os raios procuram as árvores. No nevoeiro vês menos, e os zombies também.
- **Acontecimentos**: de dia, de vez em quando, um avião larga uma caixa, passa um mercador, uma horda atravessa o mapa, um acampamento pede socorro ou cai um meteorito. A bússola e o mapa mostram onde.
- **Horta**: cava a relva com a **enxada**, semeia, rega com o **regador** (enche-se na água) e colhe com **E**. Só cresce com a terra molhada. As sementes vêm dos cultivos abandonados, da erva alta e do mercador.
- **Animais**: com trigo, cenouras ou ração na mão, as galinhas, ovelhas e vacas seguem-te. **E** alimenta: duas vezes domestica. Alimentadas dão ovos, lã e leite, e duas da mesma espécie têm crias. Fecha-as com vedações e uma cancela.
- **Sobreviventes**: quando alguém grita por ajuda, limpa os zombies e fala com **E**. Até quatro juntam-se ao
  grupo. **E** outra vez abre a ficha: seguir, guardar, recolher ou tratar da quinta. Precisam de comida, tua ou do
  baú mais perto. Se caírem, leva-lhes uma ligadura.
- **Cão**: dá carne três vezes a um cão vadio e é teu. Segue-te, morde, avisa de zombies e desenterra coisas.

### Andares e carros
- **Andares**: muitas casas, as bibliotecas e os hospitais têm um ou dois andares por cima. **E** na escada sobe e desce.
  Das janelas dispara-se para a rua, e de um vão aberto **E** salta (dói). Os zombies também sobem as escadas.
- **Construir em altura**: na bancada fazem-se a **escada**, o **soalho** (pousa-se no vazio, encostado a outro soalho)
  e a **janela**.
- **Carros**: nas oficinas e nos postos há carros avariados. Com 4 componentes e 1 combustível, **E** põe-nos a andar.
  **E** entra e sai, **W/S** aceleram e travam, **A/D** viram, **Espaço** é o travão de mão e a tecla do grito a buzina.
  Levam quatro pessoas, e os sobreviventes e o cão que te seguem vão à boleia.
- **Tratar do carro**: por trás abre-se a **bagageira**. Com combustível na mão, **E** abastece; com sucata, repara.
  Atropelar e bater estragam-no, e o barulho do motor atrai zombies.

### Do 3D ao mapa
Afasta o zoom com **Ctrl + roda** ou **−**: a câmara sobe da primeira pessoa para a vista 2D, onde também se joga, e continuando a afastar chega ao mapa do mundo. Aproximar (**+**) faz o caminho inverso. **M** vai direto ao mapa e volta. Em Configurações → Jogo, a roda sozinha também pode fazer o zoom.

### Configurações
No menu principal e na pausa: **Jogo** (sensibilidade, roda, balanço, tremor, bússola, minimapa, tamanho da interface), **Vídeo** (qualidade, sombras, erva, distância de visão, resolução, campo de visão, brilho, ecrã inteiro), **Som e voz** e **Teclas**. Se o jogo estiver lento, começa por Vídeo → Qualidade → Baixa.

Comandos de teste (chat, só o anfitrião): `/noite [n]`, `/dia`, `/dar item n`, `/tp x y`, `/centro`, `/mina`, `/lago`, `/tempo chuva`, `/evento aviao`, `/quinta`, `/cao`, `/sobrevivente`, `/carro`, `/zombie tipo n`, `/xp n`, `/guardar`, `/ajuda`.

## O que está feito (por secção do documento)

- **2. Multijogador** — anfitrião autoritário (WebSocket `ws` no Electron), clientes só enviam inputs numerados; previsão local do movimento com correção e repetição dos inputs; outros jogadores e zombies interpolados; zombies enviados em lote binário 10×/s; procura de jogos por UDP; IP manual; palavra-passe; entrar/sair a qualquer momento; personagem guardada por nome; aparece junto à cama de um companheiro; caído 30 s e reanimação com E (4 s); XP partilhada num raio de 30; saque do chefe para cada jogador; chat, pings, emotes; baús partilhados e cadeados; fogo amigo opcional; equilíbrio por número de jogadores (zombies ×(1+0,6(n−1)), limite 200→320, vida do chefe, recursos voltam a crescer mais depressa).
- **3. Dia e noite** — 18 min (1+10+1+6), aviso no crepúsculo, hordas fora da luz (≥20 blocos), Lua de Sangue de 7 em 7, chefe na noite 21, escala de vida/velocidade por noite, dormir salta a noite se todos estiverem deitados.
- **4–5. Jogador e combate** — vida, fome, estamina, infeção (visão turva acima de 50, transformação a 100); arcos de ataque, knockback, atordoamento, críticos; armas de distância com dispersão, ruído, recarga e munição; molotov; durabilidade e reparação.
- **6. Zombies** — Errante, Corredor, Brutamontes, Cuspidor, Explosivo, Escavador e Rei da Podridão (invoca, espalha Podridão, fase de raiva); elites a partir da noite 15; flow field (Dijkstra) que escolhe o ponto mais fraco da base.
- **Estruturas** — plantas desenhadas no Tiled, com várias divisões e portas interiores, rodadas e espelhadas ao acaso: casas com quintal, casas grandes, quintas com celeiro e cultivos, postos de gasolina, hospitais, bibliotecas, oficinas, bunkers de betão, acampamentos militares, cabanas e cabanas de mineiro.
- **7–8. Mapa e recursos** — 2048×2048 blocos em chunks de 32, gerado por seed (altitude, humidade, distância à cratera); floresta, planície, montanhas, pântano, cidade, cratera; casas, hospitais, postos, bunkers, quintas e cabanas com saque; notas de sobreviventes; animais; minimapa e mapa com marcadores; o mapa revelado de cada jogador fica gravado com o mundo.
- **Cavernas** — segunda profundidade por baixo de todo o mapa. As entradas de mina ficam nas montanhas (E para descer, E na escada para subir). Lá em baixo é sempre escuro: túneis e galerias com mais minério, cogumelos, caixotes de mineiro e o Rastejante, um morto-vivo só das cavernas. Os mundos antigos também as têm.
- **Fundo dos lagos** — terceira profundidade: algas, corais, ostras, naufrágios e ruínas com enigmas, percas, carpas, medusas, lúcios gigantes e Afogados. Equipamento de mergulho, tridente e espingarda de arpões.
- **Pesca** — três canas, isco e oito peixes para apanhar e cozinhar.
- **Meteorologia** — céu limpo, nublado, chuva, trovoada e nevoeiro, com efeito nas fogueiras, no barulho, na pesca, na horta e no que os zombies veem.
- **Acontecimentos** — caixa aérea, mercador com trocas, horda de passagem, acampamento cercado e meteorito.
- **Quintas** — quatro cultivos, rega, galinhas, ovelhas e vacas que se domesticam e se reproduzem, vedações e comida nova.
- **Sobreviventes e cão** — companheiros com nome, tarefas, fome e caminho próprio (abrem e fecham portas), e um
  cão que se ganha com carne (`server/people.js`).
- **Andares** — mais duas camadas do mapa por cima da rua (`server/floors.js`). No Tiled, a 2.ª e a 3.ª camada de blocos
  de um mapa são o 1.º e o 2.º andar.
- **Carros** — condução igual no anfitrião e no cliente, com previsão (`shared/car.js`, `server/cars.js`).
- **Trocas** — T junto de um companheiro abre a janela de troca: cada um põe até 8 itens e a troca só se faz quando os dois confirmam a mesma oferta.
- **Livros e receitas** — quase todas as receitas das bancadas começam bloqueadas; os livros (Carpintaria, Metalurgia, Manual de Armas, Química) estão nas estantes de casas, quintas, cabanas, oficinas, bibliotecas, hospitais e bunkers. Cada livro ensina uma receita a todo o grupo. A bancada seguinte só se pode fazer depois de aprender todas as receitas da atual.
- **Missões** — canto superior direito (J esconde): 25 missões principais em cadeia, do primeiro machado até purificar o Coração, e 2 missões diárias que mudam a cada amanhecer. São do grupo: recompensas para todos.
- **Conquistas** — separador Conquistas (Tab): 58 conquistas do grupo em 5 categorias, com progresso e aviso quando se desbloqueiam.
- **9–10. Crafting e construção** — todas as receitas das 5 estações + fogueira (em `shared/data/recipes.json`), modo de construção com pré-visualização, recolher blocos, martelo, armadilhas, minas, torres automáticas (balas de um baú encostado), geradores, holofotes, luz real à noite.
- **11. Progressão** — XP, níveis e as 20 habilidades das 4 árvores.
- **12. Podridão e vitória** — a Podridão cresce todas as noites, infeta, apodrece paredes; Purificador limpa 30 blocos; levá-lo ao Coração da Podridão inicia o cerco final de 3 min → vitória e modo livre.
- **13. Morte e gravação** — mochila no local da morte (marcada no mapa), renascer na cama, Hardcore; gravação automática ao amanhecer e ao sair (seed + chunks alterados, em JSON).

## Ainda não feito (próximas fases)
- Servidor dedicado (um servidor sempre ligado, sem o computador do anfitrião).
- Arte desenhada à mão e sons gravados: os modelos 3D, as texturas e os sons são gerados por código.
- O mundo é plano: dá para saltar e subir para cima de objetos baixos, mas não há andares nem blocos empilhados.

## Estrutura
```
shared/   regras partilhadas: constantes, mundo/geração, colisões, itens e receitas (JSON), habilidades
server/   simulação do anfitrião (game.js), flow field, rede (server.js), LAN (discovery.js), servidor de terminal (cli.js)
client/   o jogo no ecrã:
          main.js ligação e teclado · menus.js menus e configurações · settings.js opções e teclas · menubg.js fundo dos menus
          view3d.js o 3D · models.js modelos · scene.js previsão, entrada, vista 2D e zoom · overlay.js mira, bússola e nomes
          hud.js barras, inventário e mapa · art.js pixel art · audio.js sons · voice.js voz · fonts/ Barlow (licença OFL)
electron/ janela da app, anfitrião e procura de jogos na LAN
tools/    testes (test-regras.js, test-net.js) e dev:4
```

## Desenhar estruturas no Tiled
Os mapas estão em `shared/data/estruturas/` e abrem no [Tiled](https://www.mapeditor.org) (gratuito).

- **Mudar uma estrutura**: abre o `.tmj`, desenha e grava. Aparece nas zonas do mundo ainda por gerar ou sem alterações; para veres tudo, cria um mundo novo.
- **Estrutura nova**: duplica um `.tmj`, desenha (máximo 30 × 30 blocos, uma só camada) e junta o nome e o peso ao bioma certo em `biomas.json`, por exemplo `["minha_casa", 2]`.
- Cada bloco tem o nome no Tiled. Uma célula vazia limpa árvores e pedras e mantém o terreno. As propriedades do mapa `chao` e `campo` escolhem o terreno do interior e dos cultivos.
- O jogo roda e espelha as plantas ao acaso. Se um mapa tiver um erro, o jogo diz qual é ao abrir o mundo.
- Mudar as estruturas muda o que a mesma seed gera: todos jogam com as do anfitrião.

## Atualizações automáticas
Ao abrir, a app pergunta ao GitHub (`chicaoooo/Rotbound`) qual é o último Release. Se houver uma versão mais recente, o menu mostra um aviso com o botão **Atualizar**, que descarrega o instalador e o abre.

Para publicar uma versão nova:
1. `npm run versao 0.8.0` (muda a versão no jogo e no instalador).
2. `npm run instalador` (como administrador) → `dist/Rotbound Setup 0.8.0.exe`.
3. No GitHub: **Releases → Draft a new release**, tag **`v0.8.0`**, anexa o `Rotbound Setup 0.8.0.exe` e publica.

O repositório tem de ser **público** (com um repositório privado a app não consegue ver os Releases).

## Fazer o .exe (Windows)
Num PC com Windows e Node.js instalado, dentro da pasta do projeto:
```bash
npm install
npm run exe          # dist/Rotbound-0.8.0-portatil.exe  (um só ficheiro, não instala nada)
npm run instalador   # dist/Rotbound Setup 0.8.0.exe       (instalador com atalhos)
```
