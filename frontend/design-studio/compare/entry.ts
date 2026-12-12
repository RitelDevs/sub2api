import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import { bindSourceDownloads } from '../source-downloads'
import CompareStudio from './CompareStudio.vue'
import './studio.css'

const language = createI18n({ legacy: false, locale: 'zh', messages: { zh: {} } })
createApp(CompareStudio).use(language).mount('#studio')
bindSourceDownloads()
