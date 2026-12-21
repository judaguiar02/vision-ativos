# Vision Core · Inventário de Ativos

Sistema próprio da Vision Core para inventário de ativos imobilizados: portal do gestor e coleta pelo celular (PWA, funciona sem internet). Roda no Firebase, no projeto **Vision Core - Inventario**.

## O que o sistema faz

| Módulo | Quem usa | Funções |
|---|---|---|
| Visão geral | Gestor e cliente | Todos os inventários com situação, período e contagens (hoje, novos, conciliados, total), agrupados por grupo de clientes |
| Selecionar inventário | Todos | Cliente → projeto → inventário (o técnico vê só os inventários em que foi escalado; o cliente, só os dele) |
| Painel | Todos | Coletados hoje, conciliados, sobra física e contábil, valores em R$, progresso, produtividade |
| Coleta | Técnico e gestor | Centro de custo → local (com pavimento e processo) → ficha do ativo: descrição simples e completa, marca → modelo, série, TAG, dimensão, conta, estado A–H, idade aparente, quantidade, tipo com campos próprios, foto do bem e da plaqueta, GPS; sub-item, replicar, "salvar e próximo", fechar local; aviso de faixa |
| Base inventariada | Todos (cliente só consulta) | Filtros por centro, local, conciliação e situação; ficha com fotos, mapa, histórico; situação (ativo, em transferência, transferido, baixado); exportar fotos (ZIP); possíveis duplicados; resumo por conta; lixeira com restauração |
| Aprovações | Gestor e cliente | Envio de cada centro de custo para o cliente aprovar ou reprovar |
| Conciliação | Gestor | Motor em 8 níveis (patrimônio, TAG, série, descrição + modelo/marca/dimensão/capacidade, descrição parecida), sugestões para aprovar, lotes desfazíveis, pendências e conciliação manual, aderência por quantidade, valor de aquisição e valor residual, exportações em Excel e PDF (resumo executivo e relatório completo) |
| Importação | Gestor | Base do cliente (com valor de aquisição, residual, TAG, série, marca, modelo, dimensão, capacidade) e centros/locais por planilha |
| Relatórios | Gestor e cliente | Relação de itens, conciliação, faixa de etiquetas, ficha do ativo (PDF) e produtividade com itens por hora |
| Etiquetas | Gestor | PDF de etiquetas com código de barras ou QR no tamanho do rolo |
| Procedimento | Técnico e gestor | Passo a passo da coleta e orientações do inventário |
| Gestão | Gestor | Itens que não serão inventariados (foto, quem informou, PDF para e-mail), ocorrências do projeto (PDF), áreas (responsável, situação, fechar/reabrir, lançar), itens pendentes da base (lançar pelo sistema) e em dúvida, distribuição de plaquetas em lotes (entregar, recolher sobra, transferir, travar por técnico), equipe |
| Cadastros | Gestor | Clientes (com grupo), projetos, inventários (situação, operadores, unidade, fuso, faixa, orientações), centros e locais, tipos de ativo |
| Usuários e acessos | Gestor | O gestor cria o usuário (nome de usuário, e-mail, função, senha provisória, expiração); editar, bloquear, redefinir senha; vinculação de cliente |

## Testar antes de publicar (modo demonstração)

Com o arquivo `public/config.js` vazio, o sistema abre em **modo demonstração**: tudo funciona, mas os dados ficam salvos só no navegador.

```
npm install
npm run local
```

Abra http://localhost:5000. Na primeira tela, crie a conta do gestor.

## Publicar no Firebase (uma vez)

Pré-requisito: [Node.js](https://nodejs.org) instalado no computador.

1. **Console do Firebase** (console.firebase.google.com) → projeto *Vision Core - Inventario*:
   - **Authentication** → Começar → Método de login → ativar **E-mail/senha**.
   - **Firestore Database** → Criar banco de dados → modo **produção** → local **southamerica-east1 (São Paulo)**.
   - **Configurações do projeto** (engrenagem) → Seus apps → **Web** (`</>`) → registrar o app com o nome "Inventário de Ativos" e marcar **Firebase Hosting**. Copie o bloco `firebaseConfig`.
2. Cole os valores em `public/config.js` (apiKey, authDomain, projectId etc.).
3. Em `.firebaserc`, troque `COLE-AQUI-O-ID-DO-PROJETO` pelo **ID do projeto** (aparece em Configurações do projeto).
4. No terminal, dentro da pasta do sistema:
   ```
   npm install
   npx firebase login
   npm run deploy
   ```
   O deploy publica o site, as regras de segurança e os índices do banco. Os índices podem levar alguns minutos para ficar prontos.
5. Abra o endereço mostrado no final (`https://<id-do-projeto>.web.app`) e crie a conta do **primeiro gestor** (aparece só na primeira vez).

Para atualizar depois de qualquer alteração: `npm run deploy`.

**Domínio próprio (opcional):** Hosting → Adicionar domínio personalizado → por exemplo `ativos.visioncore.com.br`, e criar no Registro.br os registros DNS que o Firebase indicar.

## Primeiro uso

0. **Configuração inicial:** abra o endereço do sistema com `?configurar` no final (ex.: `.../public/?configurar`) e crie a conta do primeiro gestor. Sem isso, a tela mostra só o login.
1. **Cadastros** → cliente → projeto → inventário (com a faixa de plaquetas e a quantidade esperada).
2. **Selecionar inventário**.
3. **Importação** → baixar os modelos, preencher e importar a base do cliente e os centros/locais.
4. **Usuários e acessos → Criar usuário** → preencher os dados do técnico. O sistema mostra a mensagem pronta com usuário e senha provisória para enviar pelo WhatsApp.
5. O técnico abre o endereço no celular, entra com o nome de usuário e a senha provisória e cria a própria senha. No Chrome do Android, menu ⋮ → **Instalar app** coloca o ícone na tela inicial.

## Funcionamento sem internet

- Depois do primeiro acesso com internet, o aplicativo abre e coleta sem conexão.
- O que for coletado offline fica guardado no celular e sobe sozinho quando a conexão voltar. O indicador no menu mostra *Online/Offline*.
- Offline, a checagem de plaqueta repetida usa só o que já está no celular. A conferência final fica na conciliação.

## Capacidade e custos

- As fotos são reduzidas no celular (cerca de 100 KB cada) e gravadas no Firestore, por isso o sistema funciona no plano gratuito **Spark**, sem Cloud Storage.
- O Spark inclui 1 GiB de banco e limites diários de leituras e gravações. Isso cobre aproximadamente **8 a 10 mil ativos com foto**.
- Para volumes maiores (a meta de 100 mil ativos), mude o projeto para o plano **Blaze** (pago por uso) antes de passar desse volume. O sistema não precisa de alteração.

## Perfis

- **Gestor:** acesso a tudo.
- **Técnico:** coleta, consulta e fecha locais. Não vê conciliação, importação, relatórios, etiquetas, cadastros nem usuários.
- **Cliente:** entra com código gerado para o cliente dele; vê só os inventários desse cliente (painel, ativos, relatórios) e aprova os centros de custo. Não altera ativos.

## Segurança

- Só entra quem tem conta ativa. Ninguém cria a própria conta: só o gestor cria acessos. No primeiro login a pessoa troca a senha provisória; o acesso pode ter data de expiração.
- As permissões de cada perfil são aplicadas também no banco de dados, não só nas telas.
- Toda inclusão, edição, exclusão e conciliação fica registrada no histórico do ativo, com nome e horário.
- As regras estão em `firestore.rules` e são publicadas junto com o sistema.

## Estrutura do projeto

```
src/            código-fonte (telas em src/pages, regras de negócio em src/services.js)
public/         site publicado (gerado pelo build em public/js e public/sw.js)
firestore.rules regras de segurança do banco
firestore.indexes.json índices do banco
build.mjs       empacotamento do sistema
```
