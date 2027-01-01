import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { getSavedTheme, applyTheme } from './themes.js'

applyTheme(getSavedTheme())
createApp(App).mount('#app')
