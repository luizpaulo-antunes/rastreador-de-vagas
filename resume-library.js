import {
  MAX_RESUME_BATCH_FILES,
  applyResumeFallbackLanguage,
  createResumeMetadataEntries,
  deriveResumeViewState,
  formatResumeDate,
  formatResumeSize,
  resumeErrorInfo,
  resumeLanguageLabel,
  safeResumeFilename,
  shouldMarkUploadAsPrimary,
  sortResumes,
  updateResumeMetadataEntry,
  validateResumeFile
} from './resume-utils.js?v=15';

function triggerBlobDownload(document, blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeResumeFilename(filename);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function actionButton(document, {label, action, resumeId, tone = 'neutral', disabled = false}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `resume-action ${tone === 'danger' ? 'danger-text' : ''}`.trim();
  button.dataset.resumeAction = action;
  button.dataset.resumeId = resumeId;
  button.textContent = label;
  button.disabled = disabled;
  return button;
}

export function createResumeLibrary({
  document,
  service,
  getSession,
  getCloudState,
  openAccount,
  showToast,
  onResumesChanged = () => {},
  onStateChange = () => {},
  prepareProfile = async () => null,
  onProfileReady = async () => {},
  confirmAction = message => globalThis.confirm(message)
}) {
  const $ = selector => document.querySelector(selector);
  const dialog = $('#resumeDialog');
  const form = $('#resumeUploadForm');
  const uploadFile = $('#resumeUploadFile');
  const replaceFile = $('#resumeReplaceFile');
  let resumes = [];
  let currentUserId = null;
  let loading = false;
  let loadError = '';
  let busyAction = '';
  let requestGeneration = 0;
  let formOpen = false;
  let actionFocus = null;
  let loaded = false;
  let onboardingRequired = false;
  let uploadMetadataEntries = [];
  let uploadProgress = '';

  function online() { return navigator.onLine; }
  function session() { return getSession?.() || null; }
  function cloudReady() { return getCloudState?.() === 'ready'; }

  function setStatus(message) {
    const status = $('#resumeStatus');
    status.textContent = '';
    window.setTimeout(() => { status.textContent = message; }, 0);
  }

  function showActionError(error) {
    const box = $('#resumeActionError');
    box.textContent = typeof error === 'string' ? error : resumeErrorInfo(error).message;
    box.hidden = false;
  }

  function clearActionError() {
    $('#resumeActionError').textContent = '';
    $('#resumeActionError').hidden = true;
    $('#resumeFileError').textContent = '';
    $('#resumeFileError').hidden = true;
    uploadFile.removeAttribute('aria-invalid');
    $('#resumeTitle').removeAttribute('aria-invalid');
    for (const control of $('#resumeSelectedFiles').querySelectorAll('[aria-invalid="true"]')) {
      control.removeAttribute('aria-invalid');
    }
  }

  function selectedUploadFiles() {
    return Array.from(uploadFile.files || []);
  }

  function setUploadProgress(message = '') {
    uploadProgress = message;
    const progress = $('#resumeUploadProgress');
    progress.textContent = message;
    progress.hidden = !message;
  }

  function renderSelectedFiles() {
    const files = uploadMetadataEntries;
    const selectedList = $('#resumeSelectedFiles');
    const isBatch = files.length > 1;
    const items = files.map(entry => {
      const {file} = entry;
      const item = document.createElement('li');
      item.className = isBatch ? 'resume-selected-file resume-selected-file-editable' : 'resume-selected-file';
      const head = document.createElement('div');
      head.className = 'resume-selected-file-head';
      const name = document.createElement('strong');
      name.textContent = file.name;
      const size = document.createElement('span');
      size.textContent = formatResumeSize(file.size);
      head.append(name, size);
      item.append(head);

      if (isBatch) {
        const fields = document.createElement('div');
        fields.className = 'resume-selected-file-fields';

        const titleLabel = document.createElement('label');
        const titleId = `resumeBatchTitle${entry.index}`;
        titleLabel.htmlFor = titleId;
        const titleCopy = document.createElement('span');
        titleCopy.textContent = 'Nome da versão';
        const titleInput = document.createElement('input');
        titleInput.id = titleId;
        titleInput.type = 'text';
        titleInput.maxLength = 120;
        titleInput.value = entry.title;
        titleInput.dataset.resumeMetadataIndex = String(entry.index);
        titleInput.dataset.resumeMetadataField = 'title';
        titleLabel.append(titleCopy, titleInput);

        const languageLabel = document.createElement('label');
        const languageId = `resumeBatchLanguage${entry.index}`;
        languageLabel.htmlFor = languageId;
        const languageCopy = document.createElement('span');
        languageCopy.textContent = 'Idioma';
        const languageSelect = document.createElement('select');
        languageSelect.id = languageId;
        languageSelect.dataset.resumeMetadataIndex = String(entry.index);
        languageSelect.dataset.resumeMetadataField = 'languageCode';
        for (const [value, label] of [['pt-BR', 'Português (Brasil)'], ['en', 'English'], ['es', 'Español'], ['other', 'Outro']]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          languageSelect.append(option);
        }
        languageSelect.value = entry.languageCode;
        languageLabel.append(languageCopy, languageSelect);
        fields.append(titleLabel, languageLabel);
        item.append(fields);
      } else {
        const inferred = document.createElement('small');
        inferred.textContent = `${entry.title} · ${resumeLanguageLabel(entry.languageCode)}`;
        item.append(inferred);
      }
      return item;
    });
    selectedList.replaceChildren(...items);
    selectedList.hidden = files.length === 0;
    $('#resumeSelectedFile').textContent = files.length
      ? `${files.length} ${files.length === 1 ? 'PDF selecionado' : 'PDFs selecionados'} · máximo de ${MAX_RESUME_BATCH_FILES}.`
      : `Selecione até ${MAX_RESUME_BATCH_FILES} PDFs de uma vez.`;

    if (files.length > MAX_RESUME_BATCH_FILES) {
      $('#resumeFileError').textContent = `Selecione no máximo ${MAX_RESUME_BATCH_FILES} PDFs por envio.`;
      $('#resumeFileError').hidden = false;
      uploadFile.setAttribute('aria-invalid', 'true');
    }
  }

  function notifyResumeOptions() {
    const readyResumes = sortResumes(resumes.filter(item => item.is_ready !== false));
    onResumesChanged(readyResumes);
    onStateChange({loaded, resumes: readyResumes, userId: currentUserId});
  }

  function createResumeCard(resume) {
    const ready = resume.is_ready !== false;
    const article = document.createElement('article');
    article.className = `resume-card resume-personal-card${resume.is_primary ? ' resume-featured' : ''}${ready ? '' : ' resume-incomplete'}`;
    article.dataset.resumeCardId = resume.id;

    const icon = document.createElement('span');
    icon.className = 'resume-file-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = resume.language_code === 'en' ? 'EN' : resume.language_code === 'es' ? 'ES' : resume.language_code === 'pt-BR' ? 'PT' : 'PDF';

    const copy = document.createElement('div');
    copy.className = 'resume-card-copy';
    const top = document.createElement('div');
    top.className = 'resume-card-top';
    const title = document.createElement('strong');
    title.textContent = resume.title;
    top.append(title);
    if (resume.is_primary) {
      const badge = document.createElement('span');
      badge.className = 'resume-badge';
      badge.textContent = 'Principal';
      top.append(badge);
    }
    const description = document.createElement('span');
    description.textContent = ready
      ? (resume.target_role || `${resumeLanguageLabel(resume.language_code)} · versão geral`)
      : 'Envio incompleto · exclua esta versão para liberar espaço';
    const metadata = document.createElement('small');
    metadata.textContent = `${resumeLanguageLabel(resume.language_code)} · ${formatResumeSize(resume.size_bytes)} · v${resume.version || 1} · ${formatResumeDate(resume.updated_at || resume.uploaded_at)}`;
    copy.append(top, description, metadata);

    const actions = document.createElement('div');
    actions.className = 'resume-card-actions';
    const disabled = Boolean(busyAction) || !online();
    if (ready) {
      actions.append(actionButton(document, {
        label: busyAction === `download:${resume.id}` ? 'Baixando…' : 'Baixar',
        action: 'download', resumeId: resume.id, disabled
      }));
      actions.append(actionButton(document, {
        label: busyAction === `replace:${resume.id}` ? 'Substituindo…' : 'Substituir',
        action: 'replace', resumeId: resume.id, disabled
      }));
      if (!resume.is_primary) {
        actions.append(actionButton(document, {
          label: busyAction === `primary:${resume.id}` ? 'Salvando…' : 'Tornar principal',
          action: 'primary', resumeId: resume.id, disabled
        }));
      }
    }
    actions.append(actionButton(document, {
      label: busyAction === `delete:${resume.id}` ? 'Excluindo…' : 'Excluir',
      action: 'delete', resumeId: resume.id, tone: 'danger', disabled
    }));

    article.append(icon, copy, actions);
    return article;
  }

  function renderList() {
    const list = $('#personalResumeList');
    list.replaceChildren(...sortResumes(resumes).map(createResumeCard));
    $('#resumeEmptyState').hidden = resumes.length > 0;
    list.hidden = resumes.length === 0;
    if (actionFocus) {
      const {resumeId, action} = actionFocus;
      window.setTimeout(() => {
        const card = $(`[data-resume-card-id="${resumeId}"]`);
        if (!card) return;
        if (busyAction) {
          card.tabIndex = -1;
          card.focus();
          return;
        }
        (card.querySelector(`[data-resume-action="${action}"]`) || card.querySelector('button'))?.focus();
        actionFocus = null;
      }, 0);
    }
  }

  function render() {
    const currentSession = session();
    const state = getCloudState?.() === 'loading'
      ? 'loading'
      : deriveResumeViewState({
        session: currentSession,
        loading,
        error: loadError,
        resumes,
        online: online()
      });
    $('#resumeSignedOutState').hidden = state !== 'signed-out';
    $('#resumeLoadingState').hidden = state !== 'loading';
    $('#resumeErrorState').hidden = !['error', 'offline'].includes(state);
    $('#resumeLibraryState').hidden = ['signed-out', 'loading', 'error', 'offline'].includes(state) && !resumes.length;
    if (['error', 'offline'].includes(state)) {
      $('#resumeErrorTitle').textContent = state === 'offline' ? 'Você está offline' : 'Não foi possível carregar';
      $('#resumeErrorMessage').textContent = loadError || resumeErrorInfo({code: 'offline'}).message;
      $('#resumeRetryBtn').hidden = state === 'offline';
    }
    const showLibrary = !$('#resumeLibraryState').hidden;
    dialog.dataset.onboardingRequired = String(onboardingRequired);
    $('#resumeOnboardingIntro').hidden = !onboardingRequired;
    $('#resumeDialogTitle').textContent = onboardingRequired ? 'Configure seu perfil' : 'Meus currículos';
    $('#closeResumeDialog').disabled = onboardingRequired;
    if (showLibrary) {
      const offline = !online();
      $('#resumeLibraryState').setAttribute('aria-busy', String(Boolean(busyAction) || loading));
      $('#resumeOfflineNotice').hidden = !offline;
      $('#addResumeBtn').hidden = formOpen;
      $('#addResumeBtn').disabled = offline || Boolean(busyAction) || !cloudReady();
      form.hidden = !formOpen;
      for (const control of form.elements) control.disabled = Boolean(busyAction) || offline;
      $('#resumeCancelUploadBtn').disabled = Boolean(busyAction);
      $('#resumeCancelUploadBtn').hidden = onboardingRequired;
      const selectedCount = selectedUploadFiles().length;
      $('#resumeUploadSubmit').textContent = busyAction === 'upload'
        ? 'Enviando…'
        : selectedCount > 1 ? `Enviar ${selectedCount} PDFs` : 'Enviar PDF';
      const progress = $('#resumeUploadProgress');
      progress.textContent = uploadProgress;
      progress.hidden = !uploadProgress;
      renderList();
    }
  }

  function resetUploadForm({close = true} = {}) {
    form.reset();
    uploadMetadataEntries = [];
    $('#resumeSelectedFile').textContent = `Selecione até ${MAX_RESUME_BATCH_FILES} PDFs de uma vez.`;
    $('#resumeSelectedFiles').replaceChildren();
    $('#resumeSelectedFiles').hidden = true;
    setUploadProgress();
    formOpen = !close;
    clearActionError();
  }

  function syncUserContext() {
    const nextUserId = session()?.user?.id || null;
    if (nextUserId === currentUserId) return false;
    const inheritedRequiredDialog = onboardingRequired && dialog.open;
    currentUserId = nextUserId;
    requestGeneration += 1;
    resumes = [];
    loading = false;
    loaded = false;
    loadError = '';
    busyAction = '';
    // Onboarding belongs to the account whose library has already been
    // checked. Never carry a required dialog into another account or show it
    // while the new account is still loading.
    onboardingRequired = false;
    if (inheritedRequiredDialog) dialog.close();
    resetUploadForm();
    replaceFile.value = '';
    notifyResumeOptions();
    return true;
  }

  async function refresh({announce = false} = {}) {
    syncUserContext();
    const currentSession = session();
    if (!currentSession) { render(); return; }
    if (!online()) {
      loadError = resumeErrorInfo({code: 'offline'}).message;
      render();
      return;
    }
    const userId = currentSession.user.id;
    const generation = ++requestGeneration;
    loading = true;
    loadError = '';
    render();
    try {
      const loadedResumes = await service.list(userId);
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      resumes = sortResumes(loadedResumes);
      loaded = true;
      notifyResumeOptions();
      if (announce) setStatus(`${resumes.length} ${resumes.length === 1 ? 'currículo carregado' : 'currículos carregados'}.`);
    } catch (error) {
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      loadError = resumeErrorInfo(error).message;
    } finally {
      if (generation === requestGeneration) {
        loading = false;
        render();
      }
    }
  }

  function openUploadForm() {
    clearActionError();
    if (!online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    formOpen = true;
    render();
    window.setTimeout(() => uploadFile.focus(), 0);
  }

  function handleUploadFileSelection() {
    clearActionError();
    setUploadProgress();
    uploadMetadataEntries = createResumeMetadataEntries(selectedUploadFiles(), {
      fallbackLanguage: $('#resumeLanguage').value
    });
    if (uploadMetadataEntries.length === 1) {
      $('#resumeTitle').value = uploadMetadataEntries[0].title;
      $('#resumeLanguage').value = uploadMetadataEntries[0].languageCode;
    } else if (uploadMetadataEntries.length > 1) {
      $('#resumeTitle').value = '';
    }
    renderSelectedFiles();
    render();
  }

  function handleDefaultLanguageChange() {
    if (uploadMetadataEntries.length === 1) {
      uploadMetadataEntries = updateResumeMetadataEntry(uploadMetadataEntries, 0, {
        languageCode: $('#resumeLanguage').value
      });
    } else if (uploadMetadataEntries.length > 1) {
      uploadMetadataEntries = applyResumeFallbackLanguage(uploadMetadataEntries, $('#resumeLanguage').value);
    }
    renderSelectedFiles();
  }

  function handleSingleTitleInput() {
    if (uploadMetadataEntries.length !== 1) return;
    uploadMetadataEntries = updateResumeMetadataEntry(uploadMetadataEntries, 0, {
      title: $('#resumeTitle').value
    });
    renderSelectedFiles();
  }

  function handleBatchMetadataChange(event) {
    const control = event.target.closest('[data-resume-metadata-field]');
    if (!control) return;
    const index = Number(control.dataset.resumeMetadataIndex);
    uploadMetadataEntries = updateResumeMetadataEntry(uploadMetadataEntries, index, {
      [control.dataset.resumeMetadataField]: control.value
    });
    control.removeAttribute('aria-invalid');
    $('#resumeFileError').hidden = true;
  }

  async function submitUpload(event) {
    event.preventDefault();
    if (busyAction) return;
    clearActionError();
    setUploadProgress();
    const currentSession = session();
    if (!currentSession) { render(); return; }
    if (!online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    const files = selectedUploadFiles();
    if (files.length > MAX_RESUME_BATCH_FILES) {
      $('#resumeFileError').textContent = `Selecione no máximo ${MAX_RESUME_BATCH_FILES} PDFs por envio.`;
      $('#resumeFileError').hidden = false;
      uploadFile.setAttribute('aria-invalid', 'true');
      uploadFile.focus();
      return;
    }
    const invalidFiles = [];
    for (const file of files.length ? files : [null]) {
      const validation = await validateResumeFile(file);
      if (!validation.isValid) invalidFiles.push({file, message: validation.error});
    }
    if (invalidFiles.length) {
      $('#resumeFileError').textContent = invalidFiles
        .map(({file, message}) => `${file?.name || 'Arquivo'}: ${message}`)
        .join(' ');
      $('#resumeFileError').hidden = false;
      uploadFile.setAttribute('aria-invalid', 'true');
      uploadFile.focus();
      return;
    }

    const manualTitle = $('#resumeTitle').value.trim();
    if (files.length === 1 && (!manualTitle || manualTitle.length > 120)) {
      $('#resumeTitle').setAttribute('aria-invalid', 'true');
      showActionError('Informe um nome de versão com até 120 caracteres.');
      $('#resumeTitle').focus();
      return;
    }
    const targetRole = $('#resumeTargetRole').value.trim();
    if (targetRole.length > 160) {
      showActionError('O cargo-alvo deve ter até 160 caracteres.');
      $('#resumeTargetRole').focus();
      return;
    }

    let entries = uploadMetadataEntries.map(entry => ({
      file: entry.file,
      title: entry.title.trim(),
      languageCode: entry.languageCode
    }));
    if (files.length === 1 && entries.length === 1) {
      entries = [{...entries[0], title: manualTitle, languageCode: $('#resumeLanguage').value}];
    }
    const invalidMetadataIndex = entries.findIndex(entry => !entry.title || entry.title.length > 120);
    if (invalidMetadataIndex >= 0) {
      const control = $(`[data-resume-metadata-index="${invalidMetadataIndex}"][data-resume-metadata-field="title"]`);
      $('#resumeFileError').textContent = `Informe um nome de versão com até 120 caracteres para ${entries[invalidMetadataIndex].file.name}.`;
      $('#resumeFileError').hidden = false;
      control?.setAttribute('aria-invalid', 'true');
      control?.focus();
      return;
    }
    const userId = currentSession.user.id;
    const generation = requestGeneration;
    busyAction = 'upload';
    const hasReadyResume = resumes.some(item => item.is_ready !== false);
    const uploaded = [];
    const failures = [];
    const profileWarnings = [];
    let refreshAfterCleanup = false;
    render();

    for (const [index, entry] of entries.entries()) {
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      setUploadProgress(`Processando ${index + 1} de ${entries.length}: ${entry.file.name}`);
      render();
      let preparedProfile;
      try {
        preparedProfile = await prepareProfile({...entry, targetRole, userId});
        if (generation !== requestGeneration || session()?.user?.id !== userId) return;
        const created = await service.create({
          userId,
          ...entry,
          targetRole,
          isPrimary: shouldMarkUploadAsPrimary({
            hasReadyResume,
            successfulUploadCount: uploaded.length
          })
        });
        if (generation !== requestGeneration || session()?.user?.id !== userId) return;
        resumes = sortResumes([created, ...resumes]);
        uploaded.push(created);
        try {
          await onProfileReady({profile: preparedProfile, resume: created, userId});
        } catch (error) {
          profileWarnings.push({file: entry.file, error});
        }
      } catch (error) {
        failures.push({file: entry.file, error});
        if (error?.code === 'resume_cleanup_required') refreshAfterCleanup = true;
      }
    }

    if (generation !== requestGeneration || session()?.user?.id !== userId) return;
    busyAction = '';
    setUploadProgress();
    if (uploaded.length) notifyResumeOptions();
    if (uploaded.length) {
      resetUploadForm({close: failures.length === 0});
      const successMessage = `${uploaded.length} de ${entries.length} ${entries.length === 1 ? 'currículo enviado' : 'currículos enviados'}.`;
      showToast(entries.length === 1 ? 'Currículo enviado com segurança.' : `${uploaded.length} currículos enviados com segurança.`);
      setStatus(successMessage);
      const warnings = [];
      if (failures.length) {
        warnings.push(`${successMessage} Não enviados: ${failures.map(({file, error}) => `${file.name} (${resumeErrorInfo(error).message})`).join('; ')} Selecione novamente apenas os arquivos com falha.`);
      }
      if (profileWarnings.length) warnings.push(`Os PDFs correspondentes foram enviados, mas ${profileWarnings.length === 1 ? 'um perfil não pôde' : 'alguns perfis não puderam'} ser atualizado neste aparelho. Atualize a biblioteca para tentar novamente.`);
      if (warnings.length) {
        showActionError(warnings.join(' '));
        if (!dialog.open) dialog.showModal();
      }
      render();
      const lastUploaded = uploaded.at(-1);
      window.setTimeout(() => $(`[data-resume-card-id="${lastUploaded.id}"] button`)?.focus(), 0);
    } else {
      const details = failures.map(({file, error}) => `${file.name}: ${resumeErrorInfo(error).message}`).join(' ');
      showActionError(details || 'Nenhum currículo foi enviado. Tente novamente.');
      render();
    }
    if (refreshAfterCleanup) void refresh();
  }

  async function replaceResume(resume, file) {
    const validation = await validateResumeFile(file);
    if (!validation.isValid) { showActionError(validation.error); return; }
    if (!confirmAction(`Substituir “${resume.title}” pelo PDF “${file.name}”?`)) return;
    const currentSession = session();
    if (!currentSession || !online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    const userId = currentSession.user.id;
    const generation = requestGeneration;
    busyAction = `replace:${resume.id}`;
    clearActionError();
    render();
    try {
      const preparedProfile = await prepareProfile({
        file,
        title: resume.title,
        languageCode: resume.language_code,
        targetRole: resume.target_role || '',
        userId
      });
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      const updated = await service.replace({userId, resume, file});
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      resumes = sortResumes(resumes.map(item => item.id === updated.id ? updated : item));
      let profileWarning = null;
      try {
        await onProfileReady({profile: preparedProfile, resume: updated, userId});
      } catch (error) {
        profileWarning = error;
      }
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      notifyResumeOptions();
      showToast('PDF substituído.');
      setStatus(`Currículo ${updated.title} atualizado para a versão ${updated.version}.`);
      if (profileWarning) showActionError('O PDF foi substituído, mas o perfil não pôde ser atualizado neste aparelho. Atualize a biblioteca para tentar novamente.');
    } catch (error) {
      if (generation === requestGeneration) showActionError(error);
    } finally {
      replaceFile.value = '';
      delete replaceFile.dataset.resumeId;
      if (generation === requestGeneration) {
        busyAction = '';
        render();
      }
    }
  }

  async function downloadResume(resume) {
    if (!online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    const generation = requestGeneration;
    busyAction = `download:${resume.id}`;
    clearActionError();
    render();
    try {
      const blob = await service.download(resume);
      if (generation !== requestGeneration) return;
      triggerBlobDownload(document, blob, resume.original_file_name);
      setStatus(`Download de ${resume.title} iniciado.`);
    } catch (error) {
      if (generation === requestGeneration) showActionError(error);
    } finally {
      if (generation === requestGeneration) {
        busyAction = '';
        render();
      }
    }
  }

  async function deleteResume(resume) {
    if (!confirmAction(`Excluir “${resume.title}”? O PDF será removido da sua conta.`)) return;
    const currentSession = session();
    if (!currentSession || !online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    const userId = currentSession.user.id;
    const generation = requestGeneration;
    const next = resumes.find(item => item.id !== resume.id);
    const nextReady = resumes.find(item => item.id !== resume.id && item.is_ready !== false);
    busyAction = `delete:${resume.id}`;
    clearActionError();
    render();
    try {
      if (resume.is_primary && nextReady) {
        const updatedPrimary = await service.setPrimary({userId, resumeId: nextReady.id});
        if (generation !== requestGeneration || session()?.user?.id !== userId) return;
        resumes = resumes.map(item => ({...item, is_primary: item.id === updatedPrimary.id}));
      }
      await service.remove({userId, resume});
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      resumes = resumes.filter(item => item.id !== resume.id);
      resumes = sortResumes(resumes);
      notifyResumeOptions();
      showToast('Currículo excluído.');
      setStatus(`Currículo ${resume.title} excluído.`);
      render();
      window.setTimeout(() => (next ? $(`[data-resume-card-id="${next.id}"] button`) : $('#addResumeBtn'))?.focus(), 0);
    } catch (error) {
      if (generation === requestGeneration) showActionError(error);
    } finally {
      if (generation === requestGeneration) {
        busyAction = '';
        render();
      }
    }
  }

  async function makePrimary(resume) {
    const currentSession = session();
    if (!currentSession || !online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    const userId = currentSession.user.id;
    const generation = requestGeneration;
    busyAction = `primary:${resume.id}`;
    clearActionError();
    render();
    try {
      await service.setPrimary({userId, resumeId: resume.id});
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      resumes = sortResumes(resumes.map(item => ({...item, is_primary: item.id === resume.id})));
      notifyResumeOptions();
      showToast('Currículo principal atualizado.');
      setStatus(`${resume.title} agora é o currículo principal.`);
    } catch (error) {
      if (generation === requestGeneration) showActionError(error);
    } finally {
      if (generation === requestGeneration) {
        busyAction = '';
        render();
      }
    }
  }

  async function handleListAction(event) {
    const button = event.target.closest('[data-resume-action]');
    if (!button || busyAction) return;
    const resume = resumes.find(item => item.id === button.dataset.resumeId);
    if (!resume) return;
    if (button.dataset.resumeAction !== 'delete') {
      actionFocus = {resumeId: resume.id, action: button.dataset.resumeAction};
    }
    if (button.dataset.resumeAction === 'download') await downloadResume(resume);
    if (button.dataset.resumeAction === 'replace') {
      replaceFile.dataset.resumeId = resume.id;
      replaceFile.click();
    }
    if (button.dataset.resumeAction === 'delete') await deleteResume(resume);
    if (button.dataset.resumeAction === 'primary') await makePrimary(resume);
  }

  function setupEvents() {
    $('#closeResumeDialog').addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', event => {
      if (onboardingRequired) event.preventDefault();
    });
    $('#resumeSignInBtn').addEventListener('click', () => { dialog.close(); openAccount(); });
    $('#resumeOnboardingAccountBtn').addEventListener('click', openAccount);
    $('#resumeRetryBtn').addEventListener('click', () => refresh({announce: true}));
    $('#addResumeBtn').addEventListener('click', openUploadForm);
    $('#resumeCancelUploadBtn').addEventListener('click', () => { resetUploadForm(); render(); $('#addResumeBtn').focus(); });
    uploadFile.addEventListener('change', handleUploadFileSelection);
    $('#resumeLanguage').addEventListener('change', handleDefaultLanguageChange);
    $('#resumeTitle').addEventListener('input', handleSingleTitleInput);
    $('#resumeSelectedFiles').addEventListener('input', handleBatchMetadataChange);
    $('#resumeSelectedFiles').addEventListener('change', handleBatchMetadataChange);
    form.addEventListener('submit', submitUpload);
    $('#personalResumeList').addEventListener('click', handleListAction);
    replaceFile.addEventListener('change', () => {
      const resume = resumes.find(item => item.id === replaceFile.dataset.resumeId);
      const file = replaceFile.files?.[0];
      if (resume && file) void replaceResume(resume, file);
      else {
        replaceFile.value = '';
        actionFocus = null;
      }
    });
  }

  setupEvents();
  render();

  return {
    open({onboarding = false} = {}) {
      syncUserContext();
      if (onboarding) onboardingRequired = loaded && resumes.length === 0;
      if (!dialog.open) dialog.showModal();
      render();
      if (session() && !loading && !busyAction) void refresh();
    },
    setOnboardingRequired(required) {
      const wasRequired = onboardingRequired;
      // A transient empty in-memory list is not an empty account. Only the
      // successful, completed list request may make onboarding mandatory.
      onboardingRequired = Boolean(required) && loaded && resumes.length === 0;
      if (onboardingRequired && loaded && resumes.length === 0 && !formOpen) formOpen = true;
      render();
      if (onboardingRequired && !dialog.open) dialog.showModal();
      if (wasRequired && !onboardingRequired && dialog.open) dialog.close();
    },
    handleAuthChange({refresh: shouldRefresh = true} = {}) {
      syncUserContext();
      render();
      if (shouldRefresh && session() && !loading && !busyAction) void refresh();
    },
    handleConnectivityChange() {
      // Re-check in the background after reconnecting even when the library is
      // closed. This is what resolves onboarding for a session started offline.
      if (online() && session() && !loading && !busyAction) void refresh();
      else render();
    },
    refresh,
    showError(error) { showActionError(error); render(); },
    getResumes() { return [...resumes]; }
  };
}
