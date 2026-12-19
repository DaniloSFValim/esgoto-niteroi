import { defineConfig } from 'vite';

// Endereço público do site, para a imagem de compartilhamento (precisa ser absoluto).
// Defina SITE_URL na configuração de build do Cloudflare, ex.: https://esgoto.niteroi.rj.gov.br
const site = (process.env.SITE_URL ?? '').replace(/\/$/, '');

export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  plugins: [{
    name: 'metadados-compartilhamento',
    transformIndexHtml: (html) => html.replaceAll('%SITE%', site),
  }],
});
