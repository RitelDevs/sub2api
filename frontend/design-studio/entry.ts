import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import Studio from './Studio.vue'
import './studio.css'
import { bindSourceDownloads } from './source-downloads'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh: {} } })
createApp(Studio).use(i18n).mount('#studio')
bindSourceDownloads()
