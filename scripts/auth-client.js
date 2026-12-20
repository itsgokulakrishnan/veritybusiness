import { createAuthClient } from '@neon/auth';

window.verityAuth = createAuthClient(new URL('/api/auth', window.location.origin).href);
