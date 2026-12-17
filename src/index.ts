import type { FeatureRuntime } from '@auto-mas/plugin-sdk/server/features'
import { adapterFeature } from '@auto-mas/plugin-sdk/server/adapters'
import { createM9a, m9aAccountTask } from './lib/game-plugins/m9a.ts'
import { registerMaaTaskQueue } from './shared/maa/form-options.ts'

export default function createFeature({ files }: FeatureRuntime) {
  const m9a = createM9a(files.forPlugin('m9a'))
  return adapterFeature(m9a, { icon: new URL('./assets/m9a.png', import.meta.url), apply(ctx) { registerMaaTaskQueue(ctx, m9a.id, m9aAccountTask) } })
}
