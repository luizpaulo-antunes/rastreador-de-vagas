import {
  deriveResumeViewState,
  formatResumeDate,
  formatResumeSize,
  resumeErrorInfo,
  resumeLanguageLabel,
  safeResumeFilename,
  sortResumes,
  titleFromFilename,
  validateResumeFile
} from './resume-utils.js?v=11';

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
      $('#resumeUploadSubmit').textContent = busyAction === 'upload' ? 'Enviando…' : 'Enviar PDF';
      renderList();
    }
  }

  function resetUploadForm() {
    form.reset();
    $('#resumeSelectedFile').textContent = 'PDF de até 5 MB.';
    formOpen = false;
    clearActionError();
  }

  function syncUserContext() {
    const nextUserId = session()?.user?.id || null;
    if (nextUserId === currentUserId) return false;
    currentUserId = nextUserId;
    requestGeneration += 1;
    resumes = [];
    loading = false;
    loaded = false;
    loadError = '';
    busyAction = '';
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
    const file = uploadFile.files?.[0];
    $('#resumeSelectedFile').textContent = file ? `${file.name} · ${formatResumeSize(file.size)}` : 'PDF de até 5 MB.';
    if (file && !$('#resumeTitle').value.trim()) $('#resumeTitle').value = titleFromFilename(file.name);
    $('#resumeFileError').hidden = true;
    uploadFile.removeAttribute('aria-invalid');
  }

  async function submitUpload(event) {
    event.preventDefault();
    if (busyAction) return;
    clearActionError();
    const currentSession = session();
    if (!currentSession) { render(); return; }
    if (!online()) { showActionError(resumeErrorInfo({code: 'offline'}).message); return; }
    const file = uploadFile.files?.[0];
    const validation = await validateResumeFile(file);
    if (!validation.isValid) {
      $('#resumeFileError').textContent = validation.error;
      $('#resumeFileError').hidden = false;
      uploadFile.setAttribute('aria-invalid', 'true');
      uploadFile.focus();
      return;
    }
    const title = $('#resumeTitle').value.trim();
    if (!title || title.length > 120) {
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
    const userId = currentSession.user.id;
    const generation = requestGeneration;
    busyAction = 'upload';
    let refreshAfterCleanup = false;
    render();
    try {
      const willBePrimary = !resumes.some(item => item.is_ready !== false);
      const preparedProfile = willBePrimary
        ? await prepareProfile({file, title, languageCode: $('#resumeLanguage').value, targetRole, userId})
        : null;
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      const created = await service.create({
        userId,
        file,
        title,
        languageCode: $('#resumeLanguage').value,
        targetRole,
        isPrimary: willBePrimary
      });
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      resumes = sortResumes([created, ...resumes]);
      if (preparedProfile) await onProfileReady({profile: preparedProfile, resume: created, userId});
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      notifyResumeOptions();
      resetUploadForm();
      showToast('Currículo enviado com segurança.');
      setStatus(`Currículo ${created.title} enviado.`);
      render();
      window.setTimeout(() => $(`[data-resume-card-id="${created.id}"] button`)?.focus(), 0);
    } catch (error) {
      if (generation === requestGeneration) {
        showActionError(error);
        refreshAfterCleanup = error?.code === 'resume_cleanup_required';
      }
    } finally {
      if (generation === requestGeneration) {
        busyAction = '';
        render();
      }
    }
    if (refreshAfterCleanup && generation === requestGeneration) void refresh();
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
      const preparedProfile = resume.is_primary
        ? await prepareProfile({file, title: resume.title, languageCode: resume.language_code, targetRole: resume.target_role || '', userId})
        : null;
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      const updated = await service.replace({userId, resume, file});
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      resumes = sortResumes(resumes.map(item => item.id === updated.id ? updated : item));
      if (preparedProfile) await onProfileReady({profile: preparedProfile, resume: updated, userId});
      if (generation !== requestGeneration || session()?.user?.id !== userId) return;
      notifyResumeOptions();
      showToast('PDF substituído.');
      setStatus(`Currículo ${updated.title} atualizado para a versão ${updated.version}.`);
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
      if (onboarding) onboardingRequired = true;
      if (!dialog.open) dialog.showModal();
      render();
      if (session() && !loading && !busyAction) void refresh();
    },
    setOnboardingRequired(required) {
      const wasRequired = onboardingRequired;
      onboardingRequired = Boolean(required);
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
      if (online() && session() && dialog.open && !loading && !busyAction) void refresh();
      else render();
    },
    refresh,
    showError(error) { showActionError(error); render(); },
    getResumes() { return [...resumes]; }
  };
}
