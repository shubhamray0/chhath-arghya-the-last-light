// Cloudflare Worker entry for Freebuff Sites.
// The game is a static Vite build; every request is served from the assets binding.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
