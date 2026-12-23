/*
 * Renew settings for services. Everything works on the phone with these defaults.
 * To publish with accounts and cloud backup later, set a provider here (see README.md):
 *   auth:  { provider: 'none' | 'firebase' | 'supabase', ... }
 *   cloud: { provider: 'none' | 'firebase' | 'supabase', url: '', key: '' }
 *   email: { provider: 'mailto' | 'server', endpoint: 'https://your-server/send' }
 */
window.APP_CONFIG = {
  appId: 'renew',
  version: '1.0',
  auth: { provider: 'none' },
  cloud: { provider: 'none', url: '', key: '' },
  email: { provider: 'mailto', endpoint: '' }
};
