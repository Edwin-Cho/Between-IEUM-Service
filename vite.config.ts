import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { assertBuildConfig } from './src/services/config.ts'

export default defineConfig(({ command, mode }) => {
  // Do not add IEUM_DEPLOY_TARGET to the Vite client prefix. This is a build gate.
  if (command === 'build') {
    assertBuildConfig(loadEnv(mode, process.cwd(), ['VITE_', 'IEUM_']))
  }
  return { plugins: [react()] }
})
