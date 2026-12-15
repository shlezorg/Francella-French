// Public runtime settings for the deployed site (GitHub Pages).
// The anon/publishable key is safe to publish: row level security in
// supabase/migrations decides what each visitor can read or write.
// Leave both values empty to run the public site without a backend
// (the free sample lesson still plays from demo/media).
// Locally, `npm run dev` serves this file from .env instead.
window.FRANCELLA_CONFIG = {
  supabaseUrl: 'https://rqmgrbpjejmeyjtmxwbq.supabase.co',
  supabaseAnonKey: 'sb_publishable_KL4hpNc3nW7CD2BBldD0BA_H6BsK8mm',
  environment: 'production',
};
