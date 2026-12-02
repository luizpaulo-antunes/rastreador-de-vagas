export const MIN_PASSWORD_LENGTH = 6;

export function validateEmailAddress(value) {
  const email = String(value || '').trim();
  if (!email) return {value: email, error: 'Informe seu e-mail.'};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {value: email, error: 'Digite um e-mail válido.'};
  }
  return {value: email, error: ''};
}

export function validatePassword(value, minimumLength = MIN_PASSWORD_LENGTH) {
  const password = String(value || '');
  if (!password) return {value: password, error: 'Informe sua senha.'};
  if (password.length < minimumLength) {
    return {value: password, error: `Use pelo menos ${minimumLength} caracteres.`};
  }
  return {value: password, error: ''};
}

export function validateAuthCredentials({email, password}) {
  const emailResult = validateEmailAddress(email);
  const passwordResult = validatePassword(password);
  const errors = {};
  if (emailResult.error) errors.email = emailResult.error;
  if (passwordResult.error) errors.password = passwordResult.error;
  return {
    credentials: {email: emailResult.value, password: passwordResult.value},
    errors,
    isValid: Object.keys(errors).length === 0
  };
}

const ERROR_MESSAGES = {
  invalid_credentials: ['E-mail ou senha incorretos.', 'credentials'],
  email_not_confirmed: ['Confirme seu e-mail antes de entrar. Verifique também spam e lixo eletrônico.', 'email'],
  user_already_exists: ['Já existe uma conta com este e-mail. Entre ou recupere sua senha.', 'email'],
  email_exists: ['Já existe uma conta com este e-mail. Entre ou recupere sua senha.', 'email'],
  email_address_invalid: ['Digite um e-mail válido.', 'email'],
  validation_failed: ['Verifique o e-mail e a senha informados.', 'credentials'],
  weak_password: ['A senha não atende aos requisitos de segurança. Use uma senha mais longa e difícil de adivinhar.', 'password'],
  same_password: ['A nova senha deve ser diferente da senha atual.', 'password'],
  signup_disabled: ['O cadastro por e-mail está temporariamente indisponível.', null],
  email_provider_disabled: ['O cadastro por e-mail está temporariamente indisponível.', null],
  email_address_not_authorized: ['O serviço de e-mail ainda não está autorizado a enviar para este endereço.', 'email'],
  over_email_send_rate_limit: ['Muitos e-mails foram solicitados. Aguarde alguns minutos antes de tentar novamente.', null],
  over_request_rate_limit: ['Muitas tentativas neste dispositivo ou rede. Aguarde alguns minutos.', null],
  otp_expired: ['Este link expirou, já foi usado ou é inválido. Solicite um novo link.', null],
  flow_state_expired: ['Este link expirou, já foi usado ou é inválido. Solicite um novo link.', null],
  flow_state_not_found: ['Este link expirou, já foi usado ou é inválido. Solicite um novo link.', null],
  bad_code_verifier: ['Este link expirou, já foi usado ou é inválido. Solicite um novo link.', null],
  access_denied: ['Este link expirou, já foi usado ou é inválido. Solicite um novo link.', null],
  session_not_found: ['Sua sessão expirou. Entre novamente ou solicite um novo link.', null],
  session_expired: ['Sua sessão expirou. Entre novamente ou solicite um novo link.', null],
  refresh_token_not_found: ['Sua sessão expirou. Entre novamente ou solicite um novo link.', null],
  refresh_token_already_used: ['Sua sessão expirou. Entre novamente ou solicite um novo link.', null],
  reauthentication_needed: ['Por segurança, confirme sua conta novamente antes de alterar a senha.', null],
  user_banned: ['Esta conta está temporariamente bloqueada. Tente mais tarde ou procure suporte.', null],
  captcha_failed: ['A verificação de segurança falhou. Recarregue a página e tente novamente.', null],
  request_timeout: ['Não foi possível acessar o serviço de conta. Verifique a internet e tente novamente.', null],
  unexpected_failure: ['O serviço de conta está temporariamente indisponível. Tente novamente em alguns minutos.', null],
  hook_timeout: ['O serviço de conta está temporariamente indisponível. Tente novamente em alguns minutos.', null],
  hook_timeout_after_retry: ['O serviço de conta está temporariamente indisponível. Tente novamente em alguns minutos.', null]
};

export function authErrorInfo(error) {
  const code = String(error?.code || '').toLowerCase();
  if (ERROR_MESSAGES[code]) {
    const [message, field] = ERROR_MESSAGES[code];
    return {message, field};
  }

  const name = String(error?.name || '');
  const message = String(error?.message || '');
  const status = Number(error?.status || 0);
  if (
    name === 'AuthRetryableFetchError' || name === 'TypeError' ||
    /failed to fetch|network|load failed|internet|timeout|conex[aã]o/i.test(message)
  ) {
    return {message: 'Não foi possível acessar o serviço de conta. Verifique a internet e tente novamente.', field: null};
  }
  if (name === 'AuthSessionMissingError') {
    return {message: 'Sua sessão expirou. Entre novamente ou solicite um novo link.', field: null};
  }
  if (status >= 500) {
    return {message: 'O serviço de conta está temporariamente indisponível. Tente novamente em alguns minutos.', field: null};
  }

  if (/invalid login|invalid credentials/i.test(message)) return {message: 'E-mail ou senha incorretos.', field: 'credentials'};
  if (/already registered|already exists/i.test(message)) return {message: 'Já existe uma conta com este e-mail. Entre ou recupere sua senha.', field: 'email'};
  if (/email not confirmed/i.test(message)) return {message: 'Confirme seu e-mail antes de entrar. Verifique também spam e lixo eletrônico.', field: 'email'};
  if (/rate limit|too many/i.test(message)) return {message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.', field: null};
  if (/password/i.test(message)) return {message: 'Verifique a senha informada e tente novamente.', field: 'password'};
  if (/email/i.test(message)) return {message: 'Verifique o endereço de e-mail informado.', field: 'email'};
  return {message: 'Não foi possível concluir. Verifique os dados e tente novamente.', field: null};
}

const SESSION_ERROR_CODES = new Set([
  'session_not_found',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'reauthentication_needed',
  'bad_jwt',
  'no_authorization'
]);

export function isExpiredAuthSession(error) {
  return SESSION_ERROR_CODES.has(String(error?.code || '').toLowerCase()) || error?.name === 'AuthSessionMissingError';
}

const CALLBACK_ERROR_KEYS = ['error', 'error_code', 'error_description', 'error_uri'];

function callbackParameterSets(url) {
  const sets = [url.searchParams];
  const rawHash = url.hash.replace(/^#/, '');
  if (rawHash.includes('=')) sets.push(new URLSearchParams(rawHash));
  return sets;
}

export function parseAuthCallbackError(value) {
  let url;
  try {
    url = new URL(value, 'https://app.local');
  } catch {
    return null;
  }
  for (const params of callbackParameterSets(url)) {
    const code = params.get('error_code') || params.get('error');
    if (!code) continue;
    return {code, message: params.get('error_description') || ''};
  }
  return null;
}

export function removeAuthCallbackError(value) {
  const url = new URL(value, 'https://app.local');
  for (const key of CALLBACK_ERROR_KEYS) url.searchParams.delete(key);
  const rawHash = url.hash.replace(/^#/, '');
  if (rawHash.includes('=')) {
    const hashParams = new URLSearchParams(rawHash);
    if (CALLBACK_ERROR_KEYS.some(key => hashParams.has(key))) {
      for (const key of CALLBACK_ERROR_KEYS) hashParams.delete(key);
      url.hash = hashParams.toString() ? `#${hashParams}` : '';
    }
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
