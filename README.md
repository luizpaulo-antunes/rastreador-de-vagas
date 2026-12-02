# Minhas Vagas — versão celular + nuvem

Esta versão é uma PWA: abre no navegador, pode ser instalada na tela inicial e continua funcionando offline. Quando conectada ao Supabase, os dados ficam sincronizados e privados em todos os seus aparelhos.

## O que já funciona sem configuração

- Cadastro, edição, filtros, métricas e follow-ups.
- Cache offline neste aparelho.
- Importação do backup JSON da versão anterior.
- Exportação JSON e CSV.
- Biblioteca privada de currículos em PDF por conta, com upload, download, substituição, exclusão e versão principal.
- Perfil-base legado do Luiz, protegido por conta, e analisador local de aderência que pontua cada requisito reconhecido sem enviar o texto a terceiros.
- Recuperação de senha por e-mail, incluindo criação da nova senha no celular.
- Instalação como app quando servido por HTTPS.

## Biblioteca de currículos

- Entre na conta e abra **Currículos**.
- Envie PDFs de até 5 MiB e dê um nome para cada versão.
- Os arquivos ficam em um bucket privado do Supabase e só são baixados após autenticação.
- PDFs pessoais não são incluídos no cache público/offline da PWA.
- A lista “Currículo usado” das candidaturas inclui as versões da conta e preserva nomes históricos.

O upload organiza os documentos, mas ainda não extrai automaticamente o conteúdo do PDF. O analisador legado é liberado somente para a conta proprietária do perfil-base do Luiz; outras contas não recebem notas calculadas com a carreira dele. A criação de perfis estruturados pessoais é uma etapa separada, porque pontuar diretamente um PDF sem revisão poderia inventar níveis de experiência.

## Sincronização configurada

- Aplicativo: https://luizpaulo-antunes.github.io/rastreador-de-vagas/
- Repositório: https://github.com/luizpaulo-antunes/rastreador-de-vagas
- Projeto Supabase: `rastreador-de-vagas`
- O banco, as políticas RLS, a chave publicável e os redirecionamentos de autenticação já estão configurados.

As políticas RLS do `schema.sql` garantem que cada usuário só veja as próprias vagas, metadados e PDFs. Execute a versão atual do arquivo no SQL Editor para criar `user_resumes` e o bucket privado `user-resumes`.

## Estrutura

- `app.js`: orquestra vagas, autenticação e sincronização.
- `user-storage.js`: separa o cache local e a fila de sincronização por usuário.
- `resume-library.js`: estados e interações da biblioteca.
- `resume-service.js`: operações autenticadas com tabela e Storage.
- `resume-utils.js`: validação de PDF, nomes, estados e mensagens seguras.
- `profile-data.js`: perfil-base legado e motor local de aderência, isolados da biblioteca de PDFs.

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
- Currículos privados nunca usam URL pública permanente e não são salvos em `localStorage`.
- Mantenha a confirmação de e-mail ativa no Supabase.
- Faça um backup JSON ocasional, especialmente antes de alterações grandes.
