import { defineConfig } from 'vite';
import { routes } from './src/routes.js';

export default defineConfig({
  plugins: [{
    name: 'portfolio-route-shells',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const shell = bundle['index.html'];
        for (const route of routes) {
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
