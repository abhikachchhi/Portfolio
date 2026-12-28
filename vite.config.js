import { defineConfig } from 'vite';
import { pageRoutes } from './src/routes.js';

export default defineConfig({
  plugins: [{
    name: 'portfolio-route-shells',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const shell = bundle['index.html'];
        for (const route of pageRoutes) {
          if (route.path === '/') continue;
          this.emitFile({
            type: 'asset',
            fileName: `${route.path.slice(1)}/index.html`,
            source: shell.source
          });
        }
      }
    }
  }]
});
