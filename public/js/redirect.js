// Forward Supabase OAuth / password recovery callbacks straight to login.html
if (location.hash.includes('access_token=') || location.hash.includes('type=recovery') || location.search.includes('type=recovery')) {
  location.replace('login.html' + location.search + location.hash);
} else {
  location.replace('landing.html');
}
