// Copies the browser build of supabase-js into assets/js/vendor so the site
// needs no bundler and no third-party CDN. Run after upgrading the package.
import { copyFileSync, readFileSync } from 'node:fs';

const src = 'node_modules/@supabase/supabase-js/dist/umd/supabase.js';
const { version } = JSON.parse(readFileSync('node_modules/@supabase/supabase-js/package.json', 'utf8'));
copyFileSync(src, 'assets/js/vendor/supabase.js');
console.log(`Vendored @supabase/supabase-js ${version} -> assets/js/vendor/supabase.js`);
