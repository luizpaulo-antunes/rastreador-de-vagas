import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authErrorInfo,
  isExpiredAuthSession,
  parseAuthCallbackError,
  removeAuthCallbackError,
  validateAuthCredentials,
  validateEmailAddress,
  validatePassword
} from '../auth-utils.js';

test('auth validation reports both empty fields', () => {
  const result = validateAuthCredentials({email: '', password: ''});
  assert.equal(result.isValid, false);
  assert.deepEqual(result.errors, {
    email: 'Informe seu e-mail.',
    password: 'Informe sua senha.'
  });
});

test('auth validation rejects malformed email and short password', () => {
  const result = validateAuthCredentials({email: 'luiz@invalid', password: '123'});
  assert.equal(result.isValid, false);
  assert.equal(result.errors.email, 'Digite um e-mail válido.');
  assert.equal(result.errors.password, 'Use pelo menos 6 caracteres.');
});

test('auth validation trims email without changing password', () => {
  const result = validateAuthCredentials({email: '  luiz@example.com  ', password: ' secret '});
  assert.equal(result.isValid, true);
  assert.deepEqual(result.credentials, {email: 'luiz@example.com', password: ' secret '});
});

test('standalone validators return accessible field messages', () => {
  assert.equal(validateEmailAddress('not-an-email').error, 'Digite um e-mail válido.');
  assert.equal(validatePassword('12345').error, 'Use pelo menos 6 caracteres.');
});

test('Supabase invalid credentials becomes a clear login error', () => {
  assert.deepEqual(authErrorInfo({code: 'invalid_credentials'}), {
    message: 'E-mail ou senha incorretos.',
    field: 'credentials'
  });
});

test('Supabase account and confirmation errors point to email', () => {
  assert.equal(authErrorInfo({code: 'email_not_confirmed'}).field, 'email');
  assert.match(authErrorInfo({code: 'email_not_confirmed'}).message, /Confirme seu e-mail/);
  assert.equal(authErrorInfo({code: 'user_already_exists'}).field, 'email');
});

test('Supabase password errors point to password', () => {
  assert.equal(authErrorInfo({code: 'weak_password'}).field, 'password');
  assert.equal(authErrorInfo({code: 'same_password'}).message, 'A nova senha deve ser diferente da senha atual.');
});

test('rate limits and expired sessions have actionable messages', () => {
  assert.match(authErrorInfo({code: 'over_request_rate_limit'}).message, /Aguarde/);
  assert.match(authErrorInfo({code: 'session_expired'}).message, /sessão expirou/);
  assert.match(authErrorInfo({code: 'otp_expired'}).message, /Solicite um novo link/);
});

test('network failures are translated without leaking raw errors', () => {
  const byName = authErrorInfo({name: 'AuthRetryableFetchError', message: 'opaque details'});
  const byMessage = authErrorInfo(new TypeError('Failed to fetch'));
  assert.equal(byName.message, 'Não foi possível acessar o serviço de conta. Verifique a internet e tente novamente.');
  assert.equal(byMessage.message, byName.message);
});

test('unknown server errors use a safe fallback', () => {
  const result = authErrorInfo({code: 'unknown_code', message: 'sensitive server internals'});
  assert.equal(result.message, 'Não foi possível concluir. Verifique os dados e tente novamente.');
  assert.equal(result.field, null);
});

test('recovery callback errors are parsed from query or hash', () => {
  assert.deepEqual(
    parseAuthCallbackError('https://app.example/?error=access_denied&error_code=otp_expired&error_description=Expired'),
    {code: 'otp_expired', message: 'Expired'}
  );
  assert.deepEqual(
    parseAuthCallbackError('https://app.example/#error=access_denied&error_code=flow_state_expired'),
    {code: 'flow_state_expired', message: ''}
  );
  assert.equal(parseAuthCallbackError('https://app.example/#curriculos'), null);
});

test('recovery callback errors are removed without losing unrelated URL data', () => {
  assert.equal(
    removeAuthCallbackError('https://app.example/app?source=email&error_code=otp_expired#error=access_denied&keep=yes'),
    '/app?source=email#keep=yes'
  );
});

test('expired session errors are identified for an actionable recovery flow', () => {
  assert.equal(isExpiredAuthSession({code: 'session_expired'}), true);
  assert.equal(isExpiredAuthSession({name: 'AuthSessionMissingError'}), true);
  assert.equal(isExpiredAuthSession({code: 'invalid_credentials'}), false);
});
