# Minhas Vagas — versão celular + nuvem

Esta versão é uma PWA: abre no navegador, pode ser instalada na tela inicial e continua funcionando offline. Quando conectada ao Supabase, os dados ficam sincronizados e privados em todos os seus aparelhos.

## O que já funciona sem configuração

- Cadastro, edição, filtros, métricas e follow-ups.
- Cache offline neste aparelho.
- Importação do backup JSON da versão anterior.
- Exportação JSON e CSV.
- Instalação como app quando servido por HTTPS.

## Ativar sincronização (uma vez)

1. Crie uma conta/projeto gratuito em https://supabase.com.
2. Abra **SQL Editor**, cole o conteúdo de `schema.sql` e execute.
3. Em **Project Settings → API**, copie `Project URL` e a chave pública `anon`/`publishable`.
4. Cole os dois valores em `config.js`. Nunca use a chave `service_role`.
5. Em **Authentication → URL Configuration**, informe a URL publicada do app.

As políticas RLS do `schema.sql` garantem que cada usuário só veja as próprias vagas.

## Publicar no GitHub Pages

1. Crie um repositório público sem dados pessoais e envie os arquivos desta pasta. GitHub Pages em repositório privado depende do seu plano.
2. No GitHub, abra **Settings → Pages**.
3. Em **Build and deployment**, escolha `Deploy from a branch`, branch `main`, pasta `/root`.
4. Abra a URL gerada no celular.

## Instalar no celular

- **Android/Chrome:** menu ⋮ → **Adicionar à tela inicial** ou **Instalar app**.
- **iPhone/Safari:** Compartilhar → **Adicionar à Tela de Início**.

## Migrar o rastreador antigo

1. No rastreador antigo, clique **Backup JSON**.
2. Neste app, abra o ícone de conta → **Importar backup antigo**.
3. Entre na conta e toque **Sincronizar agora**.

## Privacidade e recuperação

- O app usa a chave pública do Supabase; a segurança vem das políticas RLS.
- Mantenha a confirmação de e-mail ativa no Supabase.
- Faça um backup JSON ocasional, especialmente antes de alterações grandes.
