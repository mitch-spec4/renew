/*
 * Renew settings for services. Everything works on the phone with these defaults.
 * To publish with accounts and cloud backup later, set a provider here (see README.md):
 *   auth:  { provider: 'none' | 'supabase', url: 'https://xxxx.supabase.co', key: 'the publishable key' }
 *   cloud: { provider: 'none' | 'firebase' | 'supabase', url: '', key: '' }
 *   email: { provider: 'mailto' | 'server', endpoint: 'https://your-server/send' }
 */
window.APP_CONFIG = {
  appId: 'renew',
  version: '1.2',
  auth: { provider: 'supabase', url: 'https://eueefsbebudizqytsymv.supabase.co', key: 'sb_publishable_YJF3nZYgPCjzTMWTTGqjrw_-qWbQ7Aj' },
  cloud: { provider: 'none', url: '', key: '' },
  email: { provider: 'mailto', endpoint: '' }
};
