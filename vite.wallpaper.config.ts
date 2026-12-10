import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'src/wallpaper',
    emptyOutDir: false,
    lib: {
      entry: 'src/wallpaper/entry.ts',
      name: 'FloraWallpaper',
      formats: ['iife'],
      fileName: () => 'dist.iife.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
