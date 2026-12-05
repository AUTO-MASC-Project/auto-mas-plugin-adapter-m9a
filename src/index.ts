import { adapterFeature } from '@auto-mas/plugin-sdk/server/adapters'
import { m9a, m9aAccountTask } from './lib/game-plugins/m9a.ts'
import { registerMaaChoices } from './shared/maa/form-options.ts'

export default function createFeature() {
  return adapterFeature(m9a, { icon: new URL('./assets/m9a.png', import.meta.url), apply(ctx) { registerMaaChoices(ctx, m9a.id, m9aAccountTask) } })
}
