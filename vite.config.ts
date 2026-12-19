import { defineConfig } from 'vite';

// Endereço público do site, para a imagem de compartilhamento (precisa ser absoluto).
// Defina SITE_URL na configuração de build do Cloudflare, ex.: https://esgoto.niteroi.rj.gov.br
const site = (process.env.SITE_URL ?? '').replace(/\/$/, '');

export default defineConfig({
  appType: 'mpa',
  build: {
    target: 'es2022', chunkSizeWarningLimit: 1200,
    // duas páginas: a home (mapa, sua rua, andamento, 2027) e /numeros (tabelas e notas)
    rollupOptions: { input: { inicio: 'index.html', numeros: 'numeros.html' } },
  },
  plugins: [{
    name: 'metadados-compartilhamento',
    transformIndexHtml: (html) => html.replaceAll('%SITE%', site),
  }],
});
