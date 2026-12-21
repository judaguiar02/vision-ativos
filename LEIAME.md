# Vision Core · Inventário de Ativos

Sistema próprio da Vision Core para inventário de ativos imobilizados: portal do gestor e coleta pelo celular (PWA, funciona sem internet). Roda no Firebase, no projeto **Vision Core - Inventario**.

## O que o sistema faz

| Módulo | Quem usa | Funções |
|---|---|---|
| Selecionar inventário | Todos | Cliente → projeto → inventário (o cliente vê só os próprios) |
| Coleta | Técnico e gestor | Centro de custo → local → cadastro do ativo com foto do bem e foto da plaqueta, tipo do ativo com campos próprios, leitura de código de barras/QR, GPS, sub-item, replicar, "salvar e próximo", fechar local; aviso de plaqueta fora da faixa |
| Base inventariada | Todos (cliente só consulta) | Lista paginada com filtros, busca por plaqueta ou nº antigo, detalhes com fotos, atributos, valor contábil e histórico de alterações |
| Painel | Todos | Coletados, conciliados, sobra física e contábil, valores em R$ (base, conciliado, não localizado), progresso, produtividade |
| Aprovações | Gestor e cliente | Gestor envia cada centro de custo para aprovação; o cliente aprova ou reprova com observação; o gestor pode registrar uma aprovação feita fora do sistema |
| Conciliação | Gestor | Conciliação automática pelo nº antigo e manual; desfazer |
| Importação | Gestor | Base do cliente (registro contábil) e centros/locais por planilha, com modelos para baixar |
| Relatórios | Gestor e cliente | Relação de itens, conciliação, faixa de etiquetas, produtividade (Excel) e ficha do ativo com as duas fotos (PDF) |
| Etiquetas | Gestor | PDF de etiquetas com código de barras ou QR code, no tamanho do rolo, para impressora térmica |
| Cadastros | Gestor | Clientes, projetos, inventários (período, faixa de plaquetas, quantidade esperada, fotos obrigatórias), centros e locais, faixas de plaquetas por técnico, tipos de ativo |
| Usuários e acessos | Gestor | Códigos de acesso de uso único para técnicos, gestores e clientes; perfil; desativar acesso |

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

1. **Cadastros** → cliente → projeto → inventário (com a faixa de plaquetas e a quantidade esperada).
2. **Selecionar inventário**.
3. **Importação** → baixar os modelos, preencher e importar a base do cliente e os centros/locais.
4. **Usuários e acessos → Códigos de acesso** → gerar um código por técnico e enviar pelo WhatsApp (o texto pronto aparece na tela).
5. O técnico abre o endereço no celular, toca em **Primeiro acesso**, informa o código e cria a senha. No Chrome do Android, menu ⋮ → **Instalar app** coloca o ícone na tela inicial.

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

- Só entra quem tem conta ativa. Técnicos só se cadastram com código de acesso válido (uso único, com validade).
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
