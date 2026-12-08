<script setup>
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import LoginView from './views/LoginView.vue'
import { auth, expireSession, restoreSession } from './data/auth.js'
import HomeView from './views/HomeView.vue'
import KnowledgeBaseView from './views/KnowledgeBaseView.vue'
import GameWorkflowView from './views/GameWorkflowView.vue'
import ProducedGamesView from './views/ProducedGamesView.vue'

// 只有管理员打开监控时才加载图表、目录和记录表。
const McpMonitorView = defineAsyncComponent(() => import('./views/McpMonitorView.vue'))
const GameReportsView = defineAsyncComponent(() => import('./views/GameReportsView.vue'))

const dashboardPath = '/dashboard'

function viewFromPath() {
  return window.location.pathname.replace(/\/$/, '') === dashboardPath ? 'game-reports' : 'home'
}

const currentView = ref(viewFromPath())

function navigate(view) {
  // 只给数据看板绑定地址，其他模块沿用首页内导航。
  const isDashboard = view === 'game-reports'
  if (isDashboard !== (viewFromPath() === 'game-reports')) {
    window.history.pushState(null, '', isDashboard ? dashboardPath : '/')
  }
  currentView.value = view
}

function syncViewWithPath() {
  currentView.value = viewFromPath()
}

function syncLogout(event) {
  if (event.key === 'game-agent-logout') expireSession()
}
onMounted(() => {
  window.addEventListener('popstate', syncViewWithPath)
  window.addEventListener('auth-expired', expireSession)
  window.addEventListener('storage', syncLogout)
  restoreSession()
})
onBeforeUnmount(() => {
  window.removeEventListener('popstate', syncViewWithPath)
  window.removeEventListener('auth-expired', expireSession)
  window.removeEventListener('storage', syncLogout)
})
</script>

<template>
  <div class="app-container">
    <LoginView v-if="!auth.ready || !auth.user" />
    <HomeView v-else-if="currentView === 'home'" @navigate="navigate" />
    <GameWorkflowView v-else-if="currentView === 'workflow'" @navigate="navigate" />
    <ProducedGamesView v-else-if="currentView === 'produced-games'" @navigate="navigate" />
    <GameReportsView v-else-if="currentView === 'game-reports'" @navigate="navigate" />
    <McpMonitorView v-else-if="currentView === 'mcp-monitor' && auth.user.role === 'admin'" @navigate="navigate" />
    <KnowledgeBaseView
      v-else-if="currentView === 'knowledge'"
      @navigate="navigate"
    />
    <HomeView v-else @navigate="navigate" />
  </div>
</template>

<style scoped>
.app-container {
  width: 100%;
  min-height: 100vh;
}
</style>
