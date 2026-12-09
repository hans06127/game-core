import { createApp } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import App from './App.vue';
import './style.scss';

const router = createRouter({
  history: createWebHashHistory('/temp/'),
  routes: [{ path: '/', component: App }, { path: '/:pathMatch(.*)*', redirect: '/' }],
});

createApp(App).use(router).use(ElementPlus).mount('#temp-page');
