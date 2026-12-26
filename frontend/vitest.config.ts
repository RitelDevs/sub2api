import { defineConfig } from 'vitest/config'
import { resolve } from 'path'
import vue from '@vitejs/plugin-vue'
import { settingsFields } from './vite.settingsFields'

export default defineConfig({
  plugins: [settingsFields(), vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      'vue-i18n': 'vue-i18n/dist/vue-i18n.runtime.esm-bundler.js'
    }
  },
  // Match vite.config.ts: runtime vue-i18n needs JIT for string locale messages.
  define: {
    __INTLIFY_JIT_COMPILATION__: true
  },
  test: {
    globals: true,
    testTimeout: 10000,
    environment: 'jsdom',
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.{test,spec}.{js,ts,jsx,tsx}'],
    exclude: [
      'node_modules',
      'dist',
      // Upstream UI-shell-specific specs kept on disk to prevent future upstream merge conflicts;
      // the underlying Ritel features and A/U contracts are verified by Ritel's own specs.
      'src/components/account/__tests__/PR899Independent.spec.ts',
      'src/components/account/__tests__/AccountUsageCell.deepseekBalance.spec.ts',
      'src/components/account/__tests__/OpenAIProxyRouting.acceptance.spec.ts',
      'src/components/common/__tests__/VersionBadge.lifecycle.spec.ts',
      'src/components/layout/__tests__/CustomerNavigation.spec.ts',
      'src/components/user/dashboard/__tests__/signal-dashboard.spec.ts',
      'src/components/user/__tests__/PlatformUsageBreakdown.spec.ts',
      'src/components/common/__tests__/ProxySelector.accountCount.spec.ts',
      'src/views/admin/__tests__/ChannelsView.ultrafastPricing.spec.ts',
      'src/views/admin/__tests__/ChannelsView.exposeResponseModel.spec.ts',
      'src/views/admin/__tests__/ChannelsView.bedrockCompat.spec.ts',
      'src/views/admin/__tests__/GroupsView.openaiForcedTier.spec.ts'
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{js,ts,vue}'],
      exclude: [
        'node_modules',
        'src/**/*.d.ts',
        'src/**/*.spec.ts',
        'src/**/*.test.ts',
        'src/main.ts'
      ]
    }
  }
})
