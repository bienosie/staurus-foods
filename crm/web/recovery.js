import { Api, validateConfig } from './api.js';

export function recoveryDestination(href) {
  const url = new URL(href);
  if (url.origin !== 'https://preview.staurusfoods.com' ||
      !/^\/crm-[a-f0-9]{40}\/recovery\.html$/.test(url.pathname) || url.username || url.password)
    throw new Error('Password recovery is available only on the protected Buyer desk website.');
  return url.origin + url.pathname;
}

export function takeRecoveryToken(location, history) {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const hasReply = location.hash.length > 1 || location.search.length > 0;
  // Strip tokens before any network request. Never persist refresh or access tokens.
  if (hasReply) history.replaceState(null, '', location.pathname);
  if (!hasReply) return null;
  if (fragment.get('type') !== 'recovery' || fragment.has('error'))
    throw new Error('This reset link is invalid or has expired. Request a new link below.');
  const token = fragment.get('access_token');
  if (!token || token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
    throw new Error('This reset link is invalid or has expired. Request a new link below.');
  return token;
}

export class Recovery {
  constructor(config, fetcher) {
    if (!validateConfig(config)) throw new Error('Password recovery is not configured.');
    this.api = new Api(config, fetcher);
    this.user = null;
    this.expiresAt = 0;
  }
  clear() { this.api.clear(); this.user = null; this.expiresAt = 0; }
  async send(email, destination) {
    this.clear();
    await this.api.request('/auth/v1/recover?redirect_to=' + encodeURIComponent(recoveryDestination(destination)),
      { method: 'POST', body: { email } });
  }
  async open(token) {
    this.clear();
    try {
      const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (claims.iss !== this.api.config.url + '/auth/v1' || claims.role !== 'authenticated' ||
          typeof claims.sub !== 'string' || !Number.isFinite(claims.exp) || claims.exp * 1000 <= Date.now())
        throw new Error('Invalid recovery session');
      this.api.token = token;
      const user = await this.api.request('/auth/v1/user');
      if (user?.id !== claims.sub || typeof user.email !== 'string') throw new Error('Invalid recovery user');
      this.user = user;
      this.expiresAt = Math.min(claims.exp * 1000, Date.now() + 10 * 60 * 1000);
      return user.email;
    } catch {
      this.clear();
      throw new Error('This reset link is invalid or has expired. Request a new link below.');
    }
  }
  async save(password, confirmation) {
    if (!this.user || !this.api.token || Date.now() >= this.expiresAt) {
      this.clear();
      throw new Error('Your reset session has expired. Request a new link below.');
    }
    if (password.length < 12 || password.length > 256 || password !== confirmation)
      throw new Error('Use at least 12 characters and enter the same password in both fields.');
    const userId = this.user.id;
    try {
      const user = await this.api.request('/auth/v1/user', { method: 'PUT', body: { password } });
      if (user?.id !== userId) throw new Error('Password update could not be confirmed. Request a new link.');
      let signedOut = true;
      try { await this.api.request('/auth/v1/logout?scope=global', { method: 'POST' }); }
      catch { signedOut = false; }
      return { signedOut };
    } finally { this.clear(); }
  }
}

export async function mountRecovery(window) {
  const $ = id => window.document.getElementById(id);
  const notice = message => { $('recovery-notice').textContent = message; };
  let token;
  try { token = takeRecoveryToken(window.location, window.history); }
  catch (error) { notice(error.message); }
  let recovery, destination, timer;
  try {
    destination = recoveryDestination(window.location.href);
    recovery = new Recovery(window.SF_CRM_CONFIG, window.fetch.bind(window));
  } catch (error) {
    token = null;
    $('request-recovery').hidden = true;
    notice(error.message);
    return;
  }
  const requestForm = $('request-recovery'), passwordForm = $('set-password');
  const expire = () => {
    recovery.clear();
    passwordForm.reset();
    passwordForm.hidden = true;
    requestForm.hidden = false;
    $('recovery-account').textContent = '';
    notice('Your reset session has ended. Request a new link to continue.');
  };
  if (token) {
    requestForm.hidden = true;
    notice('Checking your reset link…');
    try {
      const email = await recovery.open(token);
      $('recovery-account').textContent = 'Choose a new password for ' + email + '.';
      passwordForm.hidden = false;
      notice('Your reset link is valid.');
      timer = window.setTimeout(expire, Math.max(0, recovery.expiresAt - Date.now()));
    } catch (error) { requestForm.hidden = false; notice(error.message); }
    finally { token = null; }
  }
  requestForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = requestForm.querySelector('button');
    button.disabled = true;
    try {
      await recovery.send(requestForm.elements.email.value.trim(), destination);
      notice('If that email has an account, a reset link has been requested. Check your inbox and junk folder.');
    } catch { notice('The reset email could not be requested. Wait a moment and try again, or contact the administrator.'); }
    finally { window.setTimeout(() => { button.disabled = false; }, 30000); }
  });
  passwordForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = passwordForm.querySelector('button');
    button.disabled = true;
    let password = passwordForm.elements.password.value;
    let confirmation = passwordForm.elements.confirmation.value;
    passwordForm.reset();
    try {
      const result = await recovery.save(password, confirmation);
      window.clearTimeout(timer);
      passwordForm.hidden = true;
      $('recovery-account').textContent = '';
      notice(result.signedOut ? 'Password updated. Return to sign in with your new password.' :
        'Password updated. Session sign-out could not be confirmed. Return to sign in and ask the administrator to review active sessions.');
    } catch (error) {
      notice(error.message);
      if (!recovery.api.token) { passwordForm.hidden = true; requestForm.hidden = false; window.clearTimeout(timer); }
    } finally { password = confirmation = ''; button.disabled = false; }
  });
  window.addEventListener('pagehide', () => { window.clearTimeout(timer); recovery.clear(); passwordForm.reset(); });
}

if (typeof window !== 'undefined' && window.document.getElementById('request-recovery'))
  void mountRecovery(window);
