# Minhas Vagas — versão celular + nuvem

Esta versão é uma PWA: abre no navegador, pode ser instalada na tela inicial e continua funcionando offline. Quando conectada ao Supabase, os dados ficam sincronizados e privados em todos os seus aparelhos.

## O que já funciona sem configuração

- Cadastro, edição, filtros, métricas e follow-ups.
- Cache offline neste aparelho.
- Importação do backup JSON da versão anterior.
- Exportação JSON e CSV.
- Biblioteca de currículos em PDF, pronta para abrir ou baixar no celular e disponível offline.
- Perfil-base auditável e analisador local de aderência que pontua cada requisito reconhecido, diferencia itens obrigatórios e desejáveis e compara evidências e lacunas sem enviar o texto a terceiros.
- Recuperação de senha por e-mail, incluindo criação da nova senha no celular.
- Instalação como app quando servido por HTTPS.

## Currículos disponíveis

- PT-BR geral — Senior QA Automation Engineer.
- EN geral — Senior QA Automation Engineer.
- EN personalizado — BairesDev / Playwright QA Automation Engineer.

Os PDFs ficam em `resumes/` e são armazenados pelo service worker para acesso offline após a instalação/primeiro carregamento da versão atualizada.

## Sincronização configurada

- Aplicativo: https://luizpaulo-antunes.github.io/rastreador-de-vagas/
- Repositório: https://github.com/luizpaulo-antunes/rastreador-de-vagas
- Projeto Supabase: `rastreador-de-vagas`
- O banco, as políticas RLS, a chave publicável e os redirecionamentos de autenticação já estão configurados.

As políticas RLS do `schema.sql` garantem que cada usuário só veja as próprias vagas.

## Publicação

O GitHub Pages publica automaticamente a branch `main`. Após novos commits, aguarde alguns minutos e recarregue o aplicativo.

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
