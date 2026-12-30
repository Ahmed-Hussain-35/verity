import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

function veritySeoPlugin(env) {
  const siteUrl = (env.VITE_SITE_URL || '').trim().replace(/\/+$/, '')
  const googleVerify = (env.VITE_GOOGLE_SITE_VERIFICATION || '').trim()
  const bingVerify = (env.VITE_BING_VERIFICATION || '').trim()
  const apiUrl = (env.VITE_API_URL || '').trim().replace(/\/+$/, '')

  return {
    name: 'verity-seo',
    transformIndexHtml(html) {
      const tags = []
      if (googleVerify) {
        tags.push({
          tag: 'meta',
          attrs: { name: 'google-site-verification', content: googleVerify },
          injectTo: 'head',
        })
      }
      if (bingVerify) {
        tags.push({
          tag: 'meta',
          attrs: { name: 'msvalidate.01', content: bingVerify },
          injectTo: 'head',
        })
      }
      if (siteUrl) {
        tags.push({
          tag: 'meta',
          attrs: { property: 'og:url', content: `${siteUrl}/` },
          injectTo: 'head',
        })
        tags.push({
          tag: 'link',
          attrs: { rel: 'canonical', href: `${siteUrl}/` },
          injectTo: 'head',
        })
        html = html.replace(/content="\/og-cover-v3\.jpg"/g, `content="${siteUrl}/og-cover-v3.jpg"`)
      }
      return { html, tags }
    },
    generateBundle() {
      if (!siteUrl) return
      const routes = ['/', '/roles', '/platform', '/faq', '/privacy', '/login']
      const today = new Date().toISOString().slice(0, 10)
      const urls = routes
        .map(
          (r) =>
            `  <url>\n    <loc>${siteUrl}${r}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r === '/roles' ? 'daily' : 'weekly'}</changefreq>\n    <priority>${r === '/' ? '1.0' : r === '/roles' ? '0.9' : '0.7'}</priority>\n  </url>`
        )
        .join('\n')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      })
      const extraSitemap = apiUrl ? `\nSitemap: ${apiUrl}/api/jobs/sitemap.xml` : ''
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: [
          'User-agent: *',
          'Allow: /',
          'Allow: /roles',
          'Allow: /platform',
          'Allow: /faq',
          'Allow: /privacy',
          'Allow: /jobs/',
          '',
          'Disallow: /dashboard',
          'Disallow: /profile',
          'Disallow: /lobby/',
          'Disallow: /interview/',
          'Disallow: /applications/',
          'Disallow: /proctor-lab',
          'Disallow: /test-mode',
          'Disallow: /forgot-password',
          'Disallow: /reset-password',
          '',
          `Sitemap: ${siteUrl}/sitemap.xml${extraSitemap}`,
          '',
        ].join('\n'),
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    devtools: {
      apply: 'serve',
    },
    plugins: [react(), veritySeoPlugin(env)],
  }
})
