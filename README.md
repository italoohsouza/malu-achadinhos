# Achadinhos da Malu — Vitrine Pública (GitHub Pages)

Página pública estática e mobile-first do catálogo **Achadinhos da Malu**. Funciona 100% sem backend tradicional, hospedada gratuitamente no GitHub Pages, consumindo os arquivos JSON publicados pelo sistema administrativo `malu-admin`.

## Funcionalidades

- **Identidade visual da Malu**: amarelo para marca e destaque, laranja para ação (botões de compra), azul-petróleo para texto e estrutura. Títulos em Bricolage Grotesque, textos em Plus Jakarta Sans.
- **Detalhes do produto**: tocar no card abre foto maior, descrição, hashtags e o link direto daquele achadinho.
- **Pesquisa inteligente em tempo real**: ignora acentos e maiúsculas/minúsculas, aceita múltiplas palavras, busca por nome, descrição, categoria, palavras-chave e `#hashtags`, com sugestões instantâneas.
- **Filtros combináveis & URLs compartilháveis**:
  - `?categoria=beleza`
  - `?tag=baratinho`
  - `?busca=fones`
  - `?categoria=casa&tag=organizacao`
  - `?busca=fone&categoria=tecnologia`
  - Atualiza a URL automaticamente, restaura ao recarregar/acessar diretamente, botão **Copiar link** e **Limpar filtros**.
- **Catálogo escalável**: carregamento versionado via `data/manifest.json` (`?v=`), cache HTTP, fallback em `localStorage` quando offline/indisponível e paginação progressiva (12 itens por vez).
- **SEO & Social**: metadados Open Graph, favicon SVG personalizado, lazy loading de imagens e acessibilidade.

## Estrutura

```text
malu-achadinhos/
├── index.html
├── malu-ui.css        # Base visual compartilhada com o malu-admin (cópia idêntica)
├── styles.css         # Layout e componentes só da vitrine
├── js/
│   ├── app.js
│   ├── search.js
│   └── urlState.js
├── assets/
│   ├── malu/          # Ilustrações oficiais da Malu
│   └── products/      # Imagens copiadas/sincronizadas pelo malu-admin
├── data/
│   ├── manifest.json
│   ├── products.json
│   ├── categories.json
│   ├── tags.json
│   └── settings.json
├── scripts/
│   ├── serve.js
│   └── validate-public-data.js
├── test/
│   └── vitrine.test.js
└── .github/workflows/deploy-pages.yml
```

> `malu-ui.css` guarda os tokens (cores, tipografia, espaços, raios) e os componentes comuns. Ao mudar, copie o arquivo para `malu-admin/public/malu-ui.css`: o `npm test` do painel acusa se os dois ficarem diferentes.

> Todos os caminhos são relativos (`./`) para compatibilidade nativa com subcaminhos do GitHub Pages (ex.: `https://usuario.github.io/malu-achadinhos/`).

## Como rodar localmente

Requer apenas Node.js 22 (zero dependências externas):

```bash
npm start
```

Abra `http://localhost:3334`.

## Validação e testes

```bash
npm run validate
npm test
```

O script `scripts/validate-public-data.js` bloqueia o deploy se houver qualquer campo sensível (`commission`, `token`, `secret`, `private_key`), produto não publicado, URL inválida, ID/slug duplicado ou imagem local ausente.

## Como ativar o GitHub Pages

1. Crie o repositório público `malu-achadinhos` no GitHub.
2. Envie esta pasta para a branch `main`:
   ```bash
   git remote add origin https://github.com/<seu-usuario>/malu-achadinhos.git
   git push -u origin main
   ```
3. No GitHub, acesse **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Cada sincronização automática feita pelo `malu-admin` dispara o workflow `.github/workflows/deploy-pages.yml`, que valida os dados, executa os testes e publica a vitrine automaticamente.

## Segurança

Este repositório é **100% público** e nunca deve conter credenciais, tokens, `.env`, arquivos administrativos ou produtos em rascunho.
