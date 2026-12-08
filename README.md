# Minhas Vagas — versão celular + nuvem

Esta versão é uma PWA: abre no navegador, pode ser instalada na tela inicial e continua funcionando offline. Quando conectada ao Supabase, os dados ficam sincronizados e privados em todos os seus aparelhos.

## O que já funciona sem configuração

- Cadastro, edição, filtros, métricas e follow-ups.
- Cache offline neste aparelho.
- Importação do backup JSON da versão anterior.
- Exportação JSON e CSV.
- Onboarding obrigatório por conta: após entrar, cada pessoa envia o próprio currículo antes de usar o rastreador.
- Biblioteca privada de currículos em PDF por conta, com upload, download, substituição, exclusão e versão principal.
- Perfil profissional consolidado a partir de todas as versões enviadas, analisador de aderência local que separa competências atômicas, normaliza variações e agrupa famílias equivalentes (como Jira, Linear e bug tracking) sem enviar o texto da vaga a terceiros, e geração editável de cover letters em português ou inglês usando apenas as evidências do perfil, com exportação para PDF.
- Recuperação de senha por e-mail, incluindo criação da nova senha no celular.
- Instalação como app quando servido por HTTPS.

## Biblioteca de currículos

- Ao entrar pela primeira vez, o app abre automaticamente **Currículos** e solicita o PDF principal.
- Envie PDFs de até 5 MiB e dê um nome para cada versão.
- Os arquivos ficam em um bucket privado do Supabase e só são baixados após autenticação.
- PDFs pessoais não são incluídos no cache público/offline da PWA.
- O texto do PDF é lido no próprio navegador para criar um perfil isolado daquela conta. Em outro aparelho, o app baixa o PDF privado e recria esse perfil localmente.
- O perfil-mestre combina as evidências de todas as versões PT/EN da conta e possui uma única cópia privada em `user_profiles`; o idioma do PDF usado para uma candidatura não limita a análise de aderência.
- PDFs digitalizados somente como imagem não são aceitos para a análise; use uma versão com texto selecionável.
- Substituir um PDF atualiza as evidências daquela versão. Trocar o currículo principal muda apenas o documento padrão para envio; a base de aderência continua consolidando todas as versões.
- A lista “Versão do currículo” das candidaturas inclui as versões da conta e preserva nomes históricos.

## Histórico e balanço da busca

- Em uma vaga aplicada, **Registrar retorno** guarda cada evento e atualiza o status do processo. Convite e entrevista realizada são registros distintos. Confirmações de recebimento ficam fora da taxa de retorno.
- **Resultados** mostra convites de recrutadores, candidaturas enviadas, empresas únicas, currículos enviados, funil e retornos. O período usa a data encontrada para convites e a data de envio para candidaturas.
- No cadastro, **Quem iniciou o contato?** permite registrar um convite mesmo antes de aplicar. A opção automática usa a origem **Recruiter/Headhunter** ou uma indicação explícita de abordagem no detalhe da origem. A escolha explícita tem prioridade. Propostas de contratação continuam no funil por etapa do processo.
- **Para aplicar** fica fora do total de envios. Sem uma data de envio válida, uma vaga marcada **Aplicada** entra no total geral e fica fora dos recortes por período. Editar outros campos preserva essa data como desconhecida.
- O contador e a agenda mostram todos os follow-ups pendentes com data válida. Os prazos usam dias de calendário no fuso local.
- A análise exibe e salva a aderência geral ao reconhecer pelo menos três itens distintos e ao menos 45% dos requisitos considerados. Instruções de candidatura e benefícios ficam fora da análise. O resultado indica quantos itens obrigatórios ficaram sem comparação automática. Uma nota calculada de 0% aparece no cartão da vaga.
- Em **Aderência**, **Importar link** usa o Jina Reader para preencher a vaga a partir de uma página pública. Se o site pedir login ou bloquear a leitura, use **Ler prints** e selecione as capturas na ordem da descrição. O OCR de português e inglês roda no aparelho e pode precisar de internet para carregar o leitor. Revise os campos preenchidos antes de tocar em **Analisar aderência**.
- Vagas antigas salvas ou descartadas com data de envio continuam no balanço. Uma entrevista antiga só conta como realizada quando for registrada no histórico.
- **Baixar CSV** guarda o balanço do período para consulta futura. O backup JSON inclui o histórico detalhado de cada vaga.

## Sincronização configurada

- Aplicativo: https://luizpaulo-antunes.github.io/rastreador-de-vagas/
- Repositório: https://github.com/luizpaulo-antunes/rastreador-de-vagas
- Projeto Supabase: `rastreador-de-vagas`
- O banco, as políticas RLS, a chave publicável e os redirecionamentos de autenticação já estão configurados.

As políticas RLS do `schema.sql` garantem que cada usuário só veja as próprias vagas, metadados e PDFs. Execute a versão atual do arquivo no SQL Editor para criar `user_resumes` e o bucket privado `user-resumes`.

## Estrutura

- `app.js`: orquestra vagas, autenticação e sincronização.
- `user-storage.js`: separa vagas, fila, rascunho e perfil local por ID de usuário.
- `resume-library.js`: estados e interações da biblioteca.
- `resume-service.js`: operações autenticadas com tabela e Storage.
- `profile-service.js`: carrega e salva o perfil-mestre privado da conta no Supabase.
- `resume-utils.js`: validação de PDF, nomes, estados e mensagens seguras.
- `resume-pdf.js`: extração local e validada do texto do PDF.
- `user-profile.js`: transforma evidências do currículo em um perfil estruturado conservador.
- `profile-data.js`: taxonomia de competências e motor local de aderência.
- `cover-letter.js`: geração local e personalizada de cover letters a partir do perfil, dos matches e do contexto da vaga.
- `account-isolation.js`: identifica cópias legadas exatas sem comparar vagas apenas “parecidas”.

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
- Cada usuário possui chaves locais e consultas de nuvem próprias; trocar de conta também troca todo o contexto local.
- Mantenha a confirmação de e-mail ativa no Supabase.
- Faça um backup JSON ocasional, especialmente antes de alterações grandes.
